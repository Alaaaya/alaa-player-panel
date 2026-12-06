// Pure helpers for category prefix groups and ordering. No DOM, no network.
const TOKEN=/^[^\p{L}\p{N}]*([\p{L}\p{N}]+)/u;
export const prefixOf=name=>{const m=TOKEN.exec(String(name??'').normalize('NFKC'));return m?m[1].toUpperCase():'';};
// Groups of minSize+ categories sharing an initial token, biggest first (ties by first appearance).
export function detectGroups(rows,minSize=1){
  const map=new Map();rows.forEach((r,i)=>{const p=prefixOf(r.name);if(!p)return;const g=map.get(p)||{prefix:p,ids:[],first:i};g.ids.push(r.id);map.set(p,g);});
  return [...map.values()].filter(g=>g.ids.length>=minSize).sort((a,b)=>b.ids.length-a.ids.length||a.first-b.first);
}
// Chosen prefixes first in chosen order, unmatched keep original relative order.
export function orderByPrefixes(rows,prefixes){
  const rank=new Map(prefixes.map((p,i)=>[p,i])),n=prefixes.length;
  return rows.map((r,i)=>({r,i,k:rank.get(prefixOf(r.name))??n})).sort((a,b)=>a.k-b.k||a.i-b.i).map(x=>x.r);
}
// Known ids first, unknown ids ignored, new rows appended in original order.
export function orderByIds(rows,ids){
  const by=new Map(rows.map(r=>[r.id,r])),seen=new Set(),out=[];
  for(const id of ids||[]){const r=by.get(id);if(r&&!seen.has(id)){seen.add(id);out.push(r);}}
  for(const r of rows)if(!seen.has(r.id))out.push(r);return out;
}
export function effectiveOrder(rows,order){
  if(!order||!order.enabled)return rows;
  return order.mode==='manual'?orderByIds(rows,order.ids):orderByPrefixes(rows,order.prefixes||[]);
}
export const toggleChosen=(prefixes,p)=>prefixes.includes(p)?prefixes.filter(x=>x!==p):[...prefixes,p];
export function move(ids,id,delta){const i=ids.indexOf(id),j=i+delta;if(i<0||j<0||j>=ids.length)return ids;const a=[...ids];[a[i],a[j]]=[a[j],a[i]];return a;}
export const payload=o=>o&&o.enabled?{enabled:true,mode:o.mode==='manual'?'manual':'groups',prefixes:o.mode==='manual'?[]:[...o.prefixes],ids:o.mode==='manual'?[...o.ids]:[]}:{enabled:false,mode:'server',prefixes:[],ids:[]};
// Normalize server value; anything invalid or unknown means server order.
const canon=x=>typeof x==='string'&&x.length<=32&&x!==''&&prefixOf(x)===x;
export function normalizeOrder(v){
  const off={enabled:false,mode:'server',prefixes:[],ids:[],version:Number.isSafeInteger(v?.version)&&v.version>=0?v.version:0};
  if(!v||typeof v!=='object'||v.enabled!==true||(v.mode!=='groups'&&v.mode!=='manual'))return off;
  const prefixes=Array.isArray(v.prefixes)?v.prefixes:[],ids=Array.isArray(v.ids)?v.ids:[];
  if(prefixes.length>128||ids.length>10000||!prefixes.every(canon)||new Set(prefixes).size!==prefixes.length)return off;
  if(!ids.every(x=>typeof x==='string'&&/^\d{1,64}$/.test(x))||new Set(ids).size!==ids.length)return off;
  if(v.mode==='groups'?ids.length>0:prefixes.length>0)return off;
  return {enabled:true,mode:v.mode,prefixes,ids,version:off.version};
}
