export const MEDIA_TYPES = ['live', 'vod', 'series'];
export const emptyHidden = () => ({live: [], vod: [], series: []});
export const categoryKey = (playlist, media, id) => JSON.stringify([playlist, media, String(id)]);
export function sortCategories(rows, hidden, search = '') {
  const ids = new Set(hidden), q = search.trim().toLocaleLowerCase();
  return rows.filter(r => r.name.toLocaleLowerCase().includes(q)).map((r, i) => ({...r, hidden: ids.has(r.id), order: i})).sort((a,b) => Number(b.hidden)-Number(a.hidden) || a.order-b.order);
}
// Independent row writes never replace another row, tab, playlist or device's state.
export function createCategoryModel(write) {
  const rows = new Map(), bulkScopes = new Set();
  return {
    seed(playlist, media, categories) { for(const c of categories) {
      const key = categoryKey(playlist, media, c.id);
      if (!rows.get(key)?.saving) rows.set(key, {...c, version: c.version ?? 0, saving:false});
    }},
    get(playlist, media, id) { return rows.get(categoryKey(playlist,media,id)); },
    isBulk(playlist, media) { return bulkScopes.has(JSON.stringify([playlist,media])); },
    // Each group write remains a canonical versioned leaf delta, never a stale
    // replacement of the hidden-ID object. IDs outside this scope are ignored.
    async setHiddenAll(playlist, media, ids, hidden, changed = () => {}) {
      const scope = JSON.stringify([playlist,media]);
      if(typeof hidden !== 'boolean' || bulkScopes.has(scope)) return {total:0,done:0,failed:0,providerChanged:false};
      const targets = [...new Set(ids.map(String))].filter(id => {
        const r = rows.get(categoryKey(playlist,media,id));
        return r && r.hidden !== hidden;
      });
      const out = {total:targets.length,done:0,failed:0,providerChanged:false};
      bulkScopes.add(scope); changed();
      try {
        for(let i=0;i<targets.length;i++) {
          const id=targets[i], current=rows.get(categoryKey(playlist,media,id));
          if(current?.hidden === hidden && !current.saving) {out.done++;continue;}
          const row = await this.setHidden(playlist,media,id,hidden,changed,true);
          if(row && !row.error && row.hidden === hidden) out.done++;
          else {
            out.failed++;
            if(row?.providerChanged){out.providerChanged=true;out.failed+=targets.length-i-1;break;}
          }
        }
      } finally { bulkScopes.delete(scope); changed(); }
      return out;
    },
    async unhideAll(playlist, media, ids, changed = () => {}) {
      return this.setHiddenAll(playlist,media,ids,false,changed);
    },
    async toggle(playlist, media, id, changed = () => {}, fromBulk = false) {
      const row=rows.get(categoryKey(playlist,media,id));
      if(!row)return;
      return this.setHidden(playlist,media,id,!row.hidden,changed,fromBulk);
    },
    async setHidden(playlist, media, id, hidden, changed = () => {}, fromBulk = false) {
      const key = categoryKey(playlist,media,id), row = rows.get(key);
      if(typeof hidden !== 'boolean' || !row || row.saving || (!fromBulk && bulkScopes.has(JSON.stringify([playlist,media])))) return;
      const previous = {...row}; row.hidden = hidden; row.saving = true; row.error = false; row.providerChanged = false; changed();
      try {
        const result = await write({playlist_id:playlist,media_type:media,category_id:id,hidden:row.hidden,expected_version:row.version,provider_generation:row.provider_generation});
        if(result.status !== 'saved') throw Object.assign(new Error('not_saved'), {result});
        Object.assign(row, {hidden:result.hidden,version:result.version,saving:false});
      } catch(e) {
        Object.assign(row, previous, {saving:false,error:true});
        if(e.result?.status === 'provider_changed') row.providerChanged=true;
        if(e.result?.status === 'conflict') Object.assign(row,{hidden:e.result.hidden,version:e.result.version});
      }
      changed();
      return row;
    },
  };
}
