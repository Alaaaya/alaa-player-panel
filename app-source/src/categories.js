import {createCategoryModel} from './category-model.js';
import {getLang} from './i18n.js';
import {resolveCategoryEndpoint} from './category-endpoint.js';
import {detectGroups,effectiveOrder,toggleChosen,move,payload,normalizeOrder,prefixOf} from './category-groups.js';
import './categories.css';
const esc = s => String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const eye = hidden => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>${hidden?'<path d="m3 3 18 18"/>':''}</svg>`;
const tr = (ar,en) => getLang()==='ar'?ar:en;
export function openCategories({sb,device,playlists,apiBase=import.meta.env.VITE_CATEGORY_API_BASE||'',apiEndpoint=apiBase?(import.meta.env.VITE_CATEGORY_API_ENDPOINT||''):resolveCategoryEndpoint(import.meta.env)}) {
  const prior = document.activeElement;
  const wrap = document.createElement('div'); wrap.className='category-scrim';
  wrap.innerHTML=`<section class="category-dialog" role="dialog" aria-modal="true" aria-labelledby="category-title" dir="ltr">
    <div class="category-header"><button type="button" class="category-order-back" hidden aria-label="${tr('رجوع للفئات','Back to categories')}">‹</button><div><h2 id="category-title">${tr('إخفاء الفئات','Hide categories')}</h2><p class="category-device" dir="auto"><bdi>${esc(device.customer||device.model||'TV')}</bdi> <bdi>${esc(device.device_code)}</bdi></p></div><button class="category-close" aria-label="${tr('إغلاق','Close')}">×</button></div>
    ${import.meta.env.MODE==='e2e'?'<p class="category-preview" dir="auto">معاينة ببيانات تجريبية · ليست فئات اشتراك حقيقي</p>':''}
    <p class="category-help" dir="auto">${tr('اضغط العين لإخفاء الفئة أو إظهارها. الحفظ تلقائي لهالجهاز بس.','Tap the eye to hide or show a category. Changes save automatically for this TV only.')}</p>
    <div class="category-playlists" ${playlists.length<2?'hidden':''}><label for="category-playlist">${tr('الاشتراك','Playlist')}</label><select id="category-playlist" aria-label="${tr('الاشتراك','Playlist')}">${playlists.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select></div>
    <div class="category-tabs" role="tablist" aria-label="${tr('نوع المحتوى','Media type')}">${[['live','مباشر','Live'],['vod','أفلام','Movies'],['series','مسلسلات','Series']].map(([type,ar,en],i)=>`<button id="category-tab-${type}" role="tab" aria-selected="${i===0}" tabindex="${i===0?0:-1}" aria-controls="category-panel" data-media="${type}">${tr(ar,en)}</button>`).join('')}</div>
    <label class="category-search"><span class="sr-only">${tr('بحث بالفئات','Search categories')}</span><input type="search" placeholder="${tr('ابحث عن فئة…','Search categories…')}" autocomplete="off"></label>
    <div class="category-toolbar"><div class="category-filters" role="group" aria-label="${tr('تصفية الفئات','Filter categories')}">${[['all','الكل','All'],['hidden','المخفية','Hidden'],['visible','الظاهرة','Visible']].map(([f,ar,en],i)=>`<button type="button" class="category-chip" data-filter="${f}" aria-pressed="${i===0}">${tr(ar,en)}</button>`).join('')}</div><button type="button" class="category-open-order">${tr('ترتيب','Order')}</button><button type="button" class="category-showall" hidden>${tr('إظهار الكل','Show all')}</button></div><div class="category-summary" aria-live="polite"></div><div class="category-panel" id="category-panel" role="tabpanel" aria-labelledby="category-tab-live" tabindex="0"><div class="category-notice" role="status" dir="auto"></div><div class="category-order" hidden><label class="category-order-switch"><input type="checkbox" class="category-order-toggle"><span>${tr('ترتيب مخصص للفئات','Custom category order')}</span></label><p class="category-order-help" dir="auto">${tr('اختار مجموعات للأعلى أو حرّك الفئات بالأسهم. إطفاء الخيار بيرجّع ترتيب السيرفر.','Pick groups to put first, or move categories with the arrows. Switch off to restore server order.')}</p><details class="category-group-tools"><summary>${tr('مجموعات الفئات','Category groups')}</summary><div class="category-selected" hidden></div><div class="category-groups" role="group" aria-label="${tr('مجموعات','Groups')}" hidden></div></details></div><div class="category-list"></div></div>
    <p class="category-feedback" role="status" aria-live="polite" dir="auto"></p>
    </section>`;
  document.body.append(wrap); const previousOverflow=document.body.style.overflow; document.body.style.overflow='hidden';
  const $=s=>wrap.querySelector(s), list=$('.category-list'), notice=$('.category-notice'), search=$('input[type=search]');
  let ordering=false,showAllGroups=false;const viewScroll=new Map();const orders=new Map(),drafts=new Map(),orderBusy=new Set();
  let filter='all',media='live', playlist=playlists[0]?.id, generation=0, closed=false, data=[], loading=false;
  const cache=new Map(), nodes=new Map();
  const model=createCategoryModel(async args=> {
    const {data:result,error}=await sb.rpc('admin_set_category_hidden',{p_device_id:device.id,p_playlist_id:args.playlist_id,p_media_type:args.media_type,p_category_id:args.category_id,p_hidden:args.hidden,p_expected_version:args.expected_version,p_provider_generation:args.provider_generation});
    if(error) throw new Error('not_saved'); return result;
  });
  const scopeKey=()=>JSON.stringify([playlist,media]);
  const curOrder=()=>orders.get(scopeKey())||normalizeOrder(null);
  const fb=msg=>{$('.category-feedback').textContent=msg;};
  async function saveOrder(next){
    const key=scopeKey(),pid=playlist,type=media,prev=curOrder(),same=()=>!closed&&key===scopeKey();
    if(orderBusy.has(key)||loading)return;
    const gen=cache.get(JSON.stringify([pid,type]))?.[0]?.provider_generation??null;
    orderBusy.add(key);orders.set(key,{...next,version:prev.version});draw();
    let reload=false;
    try{
      const {data:res,error}=await sb.rpc('admin_set_category_order',{p_device_id:device.id,p_playlist_id:pid,p_media_type:type,p_order:payload(next),p_expected_version:prev.version,p_provider_generation:gen});
      if(error||!res)throw new Error('not_saved');
      if(res.status==='saved'&&res.order){orders.set(key,normalizeOrder(res.order));if(same())fb(tr('تم الحفظ تلقائياً','Saved automatically'));}
      else if(res.status==='conflict'){
        if(res.order)orders.set(key,normalizeOrder(res.order));else{orders.set(key,prev);reload=true;}
        if(same())fb(tr('تغيّرت الإعدادات من مكان تاني. عرضنا النسخة المحفوظة.','Settings changed elsewhere. Showing the saved version.'));
      }else if(res.status==='provider_changed'){
        for(const k of [...cache.keys()])if(JSON.parse(k)[0]===pid)cache.delete(k);
        for(const k of [...orders.keys()])if(JSON.parse(k)[0]===pid)orders.delete(k);
        for(const k of [...nodes.keys()])if(JSON.parse(k)[0]===pid){nodes.get(k).remove();nodes.delete(k);}
        reload=true;if(same())fb(tr('تغيّر السيرفر. عم نحدّث.','The server changed. Refreshing.'));
      }else throw new Error('not_saved');
    }catch{orders.set(key,prev);if(same())fb(tr('ما تم الحفظ. رجعنا للترتيب المحفوظ.','Not saved. Restored the saved order.'));}
    orderBusy.delete(key);
    if(!same())return;
    if(reload){cache.delete(JSON.stringify([pid,type]));load();return;}
    draw();
  }
  function setOrdering(next){
    const panel=$('.category-panel'),key=scopeKey();
    viewScroll.set(JSON.stringify([key,ordering]),panel.scrollTop);
    ordering=next;
    $('.category-order').hidden=!next;
    $('.category-order-back').hidden=!next;
    $('.category-open-order').hidden=next;
    $('#category-title').textContent=next?tr('ترتيب الفئات','Category order'):tr('إخفاء الفئات','Hide categories');
    $('.category-help').hidden=next;
    draw();
    panel.scrollTop=viewScroll.get(JSON.stringify([key,next]))||0;
    (next?$('.category-order-back'):$('.category-open-order')).focus({preventScroll:true});
  }
  $('.category-open-order').onclick=()=>setOrdering(true);
  $('.category-order-back').onclick=()=>setOrdering(false);
  const draftOf=()=>drafts.get(scopeKey())||[];
  const modeBase=o=>o.enabled&&o.mode==='groups'?o.prefixes:[];
  const setPrefixes=pf=>saveOrder({enabled:true,mode:'groups',prefixes:pf.slice(0,128),ids:[]});
  function drawGroups(rows){
    const box=$('.category-groups'),o=curOrder(),tg=$('.category-order-toggle'),sel=$('.category-selected');
    const fk=(box.contains(document.activeElement)||sel.contains(document.activeElement))?document.activeElement.dataset.fk:null;
    tg.checked=o.enabled;tg.disabled=loading||orderBusy.has(scopeKey());
    box.replaceChildren();sel.replaceChildren();const off=loading||!rows.length||!o.enabled&&false;box.hidden=loading||!rows.length;sel.hidden=box.hidden||!o.enabled;
    if(box.hidden)return;
    const busy=orderBusy.has(scopeKey())||model.isBulk(playlist,media),chosen=modeBase(o),found=detectGroups(rows),names=new Set(found.map(g=>g.prefix));
    const mk=(cls,text,fkey,label,fn,dis)=>{const x=document.createElement('button');x.type='button';x.className=cls;x.textContent=text;x.dataset.fk=fkey;if(label)x.setAttribute('aria-label',label);x.disabled=!!dis||busy;if(fn)x.onclick=fn;return x;};
    if(o.enabled){
      const hd=document.createElement('p');hd.className='category-order-help';hd.textContent=o.mode==='manual'?tr('الترتيب اليدوي فعّال. اختيار مجموعة بيرجع للترتيب بالمجموعات.','Manual order is active. Picking a group switches to group order.'):chosen.length?tr('ترتيب المجموعات المختارة (الأول بالأعلى)','Chosen group order (first is on top)'):tr('ما اخترت مجموعات بعد. اضغط «للأعلى» على المجموعة.','No groups chosen yet. Tap "To top" on a group.');
      sel.append(hd);
      chosen.forEach((pf,i)=>{
        const c=document.createElement('div');c.className='category-sel';c.setAttribute('role','group');c.setAttribute('aria-label',pf);
        const n=document.createElement('bdi');n.textContent=(i+1)+'. '+pf;
        const mv=(d2,g,ar,en)=>mk('category-sel-btn',g,'m'+d2+':'+pf,tr(ar,en)+' '+pf,()=>{const a=[...chosen],j=i+d2;[a[i],a[j]]=[a[j],a[i]];setPrefixes(a);},i+d2<0||i+d2>=chosen.length);
        c.append(n,mv(-1,'◀',' تقديم','Move earlier'),mv(1,'▶','تأخير','Move later'),mk('category-sel-btn','✕','x:'+pf,tr('إزالة ','Remove ')+pf,()=>setPrefixes(chosen.filter(x=>x!==pf))));
        sel.append(c);
      });
      sel.append(mk('category-suggest',tr('اقتراح: AR ثم DE','Suggest: AR then DE'),'suggest',null,()=>setPrefixes(['AR','DE']),chosen.join()==='AR,DE'));
    }
    const all=[...found,...chosen.filter(p2=>!names.has(p2)).map(p2=>({prefix:p2,ids:[]}))];
    if(!all.length){const n=document.createElement('p');n.className='category-order-help';n.textContent=tr('ما في مجموعات واضحة بهالقسم.','No clear groups in this section.');box.append(n);return;}
    const LIMIT=12,shown=showAllGroups?all:all.filter((g,i)=>i<LIMIT||chosen.includes(g.prefix));
    for(const g of shown){
      const ids=rows.filter(r=>prefixOf(r.name)===g.prefix).map(r=>r.id),hid=ids.filter(id=>rows.find(r=>r.id===id)?.hidden),vis=ids.length-hid.length;
      const rank=chosen.indexOf(g.prefix),row=document.createElement('div');row.className='category-group';row.setAttribute('role','group');row.setAttribute('aria-label',g.prefix);
      const nm=document.createElement('span');nm.className='category-group-name';const bd=document.createElement('bdi');bd.textContent=g.prefix;const ct=document.createElement('small');ct.textContent=String(ids.length);nm.append(bd,ct);
      row.append(nm,
        mk('category-group-top',rank>=0?'✓ '+(rank+1):tr('للأعلى','To top'),'t:'+g.prefix,(rank>=0?tr('مختارة، رقم ','Chosen, position ')+(rank+1)+' ':tr('للأعلى ','Put on top ')+'')+g.prefix,()=>setPrefixes([...modeBase(curOrder()),g.prefix]),rank>=0||chosen.length>=128),
        mk('category-group-hide',tr('إخفاء الكل','Hide all'),'h:'+g.prefix,tr('إخفاء الكل ','Hide all ')+g.prefix,()=>bulkHide(ids,true,g.prefix),!vis),
        mk('category-group-show',tr('إظهار الكل','Show all'),'s:'+g.prefix,tr('إظهار الكل ','Show all ')+g.prefix,()=>bulkHide(ids,false,g.prefix),!hid.length));
      box.append(row);
    }
    if(all.length>shown.length||showAllGroups&&all.length>LIMIT){box.append(mk('category-group-more',showAllGroups?tr('أقل','Show fewer'):tr('كل المجموعات ('+all.length+')','All groups ('+all.length+')'),'more',null,()=>{showAllGroups=!showAllGroups;draw();},false));box.lastChild.disabled=false;box.lastChild.setAttribute('aria-expanded',String(showAllGroups));}
    if(fk){const el=[...wrap.querySelectorAll('.category-order [data-fk]')].find(b=>b.dataset.fk===fk&&!b.disabled)||box.querySelector('button:not(:disabled)');el?.focus({preventScroll:true});}
  }
  async function bulkHide(ids,hidden,label){
    const pid=playlist,type=media;if(model.isBulk(pid,type)||!ids.length)return;
    if(!window.confirm(hidden?tr('إخفاء '+ids.length+' فئة من مجموعة '+label+'؟','Hide '+ids.length+' categories in group '+label+'?'):tr('إظهار '+ids.length+' فئة من مجموعة '+label+'؟','Show '+ids.length+' categories in group '+label+'?')))return;
    fb(tr('عم نحفظ…','Saving…'));
    const res=await model.setHiddenAll(pid,type,ids,hidden,draw);if(closed||!res)return;
    if(res.providerChanged){for(const k of [...cache.keys()])if(JSON.parse(k)[0]===pid)cache.delete(k);for(const k of [...orders.keys()])if(JSON.parse(k)[0]===pid)orders.delete(k);for(const [k,nd] of [...nodes])if(JSON.parse(k)[0]===pid){nd.remove();nodes.delete(k);}if(playlist===pid)load();return;}
    if(pid!==playlist||type!==media)return;
    fb(res.failed?tr('تم '+res.done+' من '+res.total+'. ما انحفظ '+res.failed+'، جرّب مرة تانية.','Done '+res.done+' of '+res.total+'. '+res.failed+' not saved, try again.'):tr('تم حفظ '+res.done+' فئة','Saved '+res.done+' categories'));draw();
  }
  $('.category-order-toggle').onchange=e=>{
    const o=curOrder();
    if(e.target.checked){const d=draftOf();saveOrder({enabled:true,mode:'groups',prefixes:d,ids:[]});}
    else{drafts.set(scopeKey(),o.mode==='groups'?o.prefixes:[]);saveOrder({enabled:false,mode:'server',prefixes:[],ids:[]});}
  };
  function close(){closed=true;generation++;wrap.remove();document.body.style.overflow=previousOverflow;prior?.focus();}
  $('.category-close').onclick=close;
  wrap.onclick=e=>{if(e.target===wrap)close();};
  wrap.onkeydown=e=>{
    if(e.key==='Escape'){e.preventDefault();if(ordering)setOrdering(false);else close();}
    if(e.key==='Tab'){
      const focusables=[...wrap.querySelectorAll('button,input,select,[tabindex="0"]')].filter(el=>!el.closest('[hidden]') && el.offsetParent!==null && el.tabIndex>=0);
      const first=focusables[0],last=focusables.at(-1);
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
    }
  };
  function draw(){
    if(closed)return;
    const focus=document.activeElement,focusMove=focus?.classList?.contains('category-move-btn')?[focus.closest('.category-row')?.dataset.id,focus.dataset.dir]:null;
    const rows=data.map(c=>model.get(playlist,media,c.id)).filter(Boolean);
    const hidden=rows.filter(c=>c.hidden).map(c=>c.id),ord=curOrder(),q=search.value.trim().toLocaleLowerCase();
    const sorted=(ord.enabled?effectiveOrder(rows,ord).filter(r=>r.name.toLocaleLowerCase().includes(q)):rows.filter(r=>r.name.toLocaleLowerCase().includes(q))).filter(r=>filter==='all'||(filter==='hidden')===r.hidden);
    if(ordering)drawGroups(rows);
    const bulk=model.isBulk(playlist,media);
    wrap.querySelectorAll('.category-chip').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.filter===filter)));
    const sa=$('.category-showall');sa.hidden=!ordering||loading||!hidden.length;sa.disabled=bulk;sa.setAttribute('aria-busy',String(bulk));
    const sm=$('.category-summary');sm.textContent='';
    if(!loading){const mk=(n,l)=>{const s=document.createElement('span');const b=document.createElement('bdi');b.className='category-count';b.textContent=String(n);const t=document.createElement('span');t.className='category-label';t.textContent=l;s.append(t,b);return s;};const hs=mk(hidden.length,tr('مخفية','hidden'));const hb=document.createElement('button');hb.type='button';hb.className='category-hidden-link';hb.dataset.filter='hidden';hb.append(...hs.childNodes);hb.onclick=()=>{filter='hidden';draw();};sm.append(mk(rows.length-hidden.length,tr('ظاهرة','visible')),Object.assign(document.createElement('span'),{className:'category-sep',textContent:'·'}),hb);}
    const keep=new Set();
    for(const row of sorted){
      const key=JSON.stringify([playlist,media,row.id]);keep.add(key);
      let node=nodes.get(key);
      if(!node){
        node=document.createElement('div'); node.className='category-row';
        const name=document.createElement('span');name.className='category-name';name.dir='auto';name.textContent=row.name;
        const btn=document.createElement('button'); btn.type='button';btn.className='category-eye';
                const targetPlaylist=playlist,targetMedia=media,id=row.id;
        btn.onclick=async()=>{
          if(model.isBulk(targetPlaylist,targetMedia))return;
          const result=await model.toggle(targetPlaylist,targetMedia,id,draw);
          if(closed||!result)return;
          if(result.providerChanged){cache.clear();nodes.clear();list.replaceChildren();load();return;}
          $('.category-feedback').textContent=result.error?tr('ما تم الحفظ. رجعنا للحالة المحفوظة، جرّب مرة تانية.','Not saved. Restored the saved state. Try again.'):tr('تم الحفظ تلقائياً','Saved automatically');
        };
        const mv=document.createElement('span');mv.className='category-move';
        for(const [dir,glyph,ar,en] of [[-1,'▲','تحريك للأعلى','Move up'],[1,'▼','تحريك للأسفل','Move down']]){
          const b=document.createElement('button');b.type='button';b.className='category-move-btn';b.textContent=glyph;b.dataset.dir=String(dir);b.setAttribute('aria-label',tr(ar,en)+' '+row.name);
          b.onclick=()=>{
            const all=effectiveOrder(data.map(c=>model.get(targetPlaylist,targetMedia,c.id)).filter(Boolean),curOrder()).map(r=>r.id);
            const vis=[...list.querySelectorAll('.category-row')].map(n=>n.dataset.id),i=vis.indexOf(id),nb=vis[i+dir];if(!nb)return;
            const a=[...all],x=a.indexOf(id),y=a.indexOf(nb);if(x<0||y<0)return;[a[x],a[y]]=[a[y],a[x]];
            saveOrder({enabled:true,mode:'manual',prefixes:[],ids:a});
          };mv.append(b);
        }
        node.append(name,mv,btn);nodes.set(key,node);
      }
      node.dataset.id=row.id;{const mvs=node.querySelector('.category-move');mvs.hidden=!ordering;const ob=orderBusy.has(scopeKey()),bs=mvs.querySelectorAll('button'),pos=sorted.indexOf(row);bs[0].disabled=ob||pos===0;bs[1].disabled=ob||pos===sorted.length-1;}
      node.classList.toggle('is-hidden',row.hidden);node.classList.toggle('is-saving',row.saving);
      const btn=node.querySelector('.category-eye');btn.hidden=ordering;btn.setAttribute('aria-label',`${row.hidden?tr('إظهار','Show'):tr('إخفاء','Hide')} ${row.name}`);btn.setAttribute('aria-pressed',String(row.hidden));btn.setAttribute('aria-disabled',String(row.saving));btn.setAttribute('aria-busy',String(row.saving));
      btn.innerHTML=row.saving?'<span class="category-spinner" aria-hidden="true"></span>':eye(row.hidden);
      list.append(node);
    }
    for(const [key,node] of nodes)if(!keep.has(key))node.remove();
    if(!loading&&rows.length&&sorted.length===0){notice.textContent=filter==='hidden'&&!search.value.trim()?tr('ما في فئات مخفية.','No hidden categories.'):tr('ما في نتائج لهالبحث.','No categories match your search.');notice.hidden=false;}
    else if(rows.length){notice.hidden=true;}
    if(focus && list.contains(focus)){if(focusMove&&focus.disabled){const n=list.querySelector(`[data-id="${focusMove[0]}"] .category-move-btn[data-dir="${focusMove[1]==='-1'?'1':'-1'}"]:not(:disabled)`);(n||focus).focus({preventScroll:true});}else focus.focus({preventScroll:true});}
  }
  async function load(){
    const gen=++generation,pid=playlist,type=media;loading=true;data=[];draw();
    notice.hidden=false;notice.textContent=tr('عم نحمّل الفئات…','Loading categories…');$('.category-feedback').textContent='';
    const pl=playlists.find(p=>p.id===pid);
    if(!pl){loading=false;notice.textContent=tr('ما في سيرفر معيّن لهالجهاز. أضف سيرفر أولاً.','No server is assigned to this device. Add a server first.');draw();return;}
    if(pl.type!=='xtream'){loading=false;notice.textContent=tr('قوائم M3U ما إلها أرقام فئات Xtream. إخفاء مجموعات M3U غير متاح حالياً.','M3U has no Xtream category IDs. Hiding M3U groups is not supported yet.');draw();return;}
    const cacheKey=JSON.stringify([pid,type]);
    try{
      if(!cache.has(cacheKey)){
        if(!apiBase&&!apiEndpoint)throw new Error('not_configured');
        const {data:{session}}=await sb.auth.getSession();
        if(!session)throw new Error('not_available');
        const response=await fetch(apiEndpoint||apiBase+'/api/admin/device-categories',{method:'POST',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body:JSON.stringify({device_id:device.id,playlist_id:pid,media_type:type}),signal:AbortSignal.timeout(12000)});
        if(!response.ok)throw new Error('not_available');
        const result=await response.json();
        if(result.status!=='ok'||result.playlist_id!==pid||result.media_type!==type||!Array.isArray(result.categories)||result.categories.length>10000||result.categories.some(c=>typeof c.id!=='string'||!/^\d{1,64}$/.test(c.id)||typeof c.name!=='string'||c.name.length>300))throw new Error('not_available');
        // Superseded/closed requests may never mutate either cache or the model.
        if(closed||gen!==generation)return;
        if(typeof result.provider_generation!=='string'||!result.hidden_category_ids||!result.category_versions)throw new Error('not_available');
        const hidden=new Set(result.hidden_category_ids[type]||[]);
        const cats=result.categories.map(c=>({...c,hidden:hidden.has(c.id),version:result.category_versions[type]?.[c.id]??0,provider_generation:result.provider_generation}));
        cache.set(cacheKey,cats);model.seed(pid,type,cats);orders.set(JSON.stringify([pid,type]),normalizeOrder(result.category_order?.[type]));
      }
      if(closed||gen!==generation)return;
      data=cache.get(cacheKey);loading=false;
      notice.textContent=data.length?'':tr('ما في فئات بهالقسم.','This section has no categories.');notice.hidden=!!data.length;draw();
    }catch{
      if(closed||gen!==generation)return;loading=false;
      notice.replaceChildren(document.createTextNode(tr('تعذّر تحميل الفئات. بيانات الاشتراك ما بتظهر هون.','Could not load categories. Subscription credentials stay private.')));
      const retry=document.createElement('button');retry.className='category-retry';retry.textContent=tr('جرّب مرة تانية','Try again');retry.onclick=load;notice.append(retry);notice.hidden=false;draw();
    }
  }
  function selectTab(button){filter='all';media=button.dataset.media;wrap.querySelectorAll('[role=tab]').forEach(el=>{el.setAttribute('aria-selected',String(el===button));el.tabIndex=el===button?0:-1;});$('#category-panel').setAttribute('aria-labelledby',button.id);load();}
  wrap.querySelectorAll('[role=tab]').forEach(btn=>{
    btn.onclick=()=>selectTab(btn);
    btn.onkeydown=e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const tabs=[...wrap.querySelectorAll('[role=tab]')],i=tabs.indexOf(btn),n=e.key==='Home'?0:e.key==='End'?2:(i+(e.key==='ArrowRight'?1:2))%3;tabs[n].focus();selectTab(tabs[n]);};
  });
  search.oninput=draw;
  wrap.querySelectorAll('.category-chip').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;draw();});
  $('.category-showall').onclick=async()=>{
    const pid=playlist,type=media,ids=data.map(c=>c.id).filter(id=>model.get(pid,type,id)?.hidden);
    if(!ids.length||model.isBulk(pid,type))return;
    if(!window.confirm(tr('إظهار كل الفئات المخفية ('+ids.length+') بهالقسم؟','Show all '+ids.length+' hidden categories in this section?')))return;
    const fb=$('.category-feedback');fb.textContent=tr('عم نظهر الفئات…','Showing categories…');
    const res=await model.unhideAll(pid,type,ids,draw);
    if(closed)return;
    if(res.providerChanged){cache.clear();nodes.clear();list.replaceChildren();load();return;}
    fb.textContent=res.failed?tr('تم إظهار '+res.done+' من '+res.total+'. ما انحفظ '+res.failed+'، جرّب مرة تانية.','Showed '+res.done+' of '+res.total+'. '+res.failed+' not saved, try again.'):tr('تم إظهار '+res.done+' فئة','Showed '+res.done+' categories');
    if(res.failed)filter='hidden';draw();
  };
  $('#category-playlist').onchange=e=>{playlist=e.target.value;load();};
  $('.category-close').focus();load();
  return {close};
}
