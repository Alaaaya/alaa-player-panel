import test from 'node:test';import assert from 'node:assert/strict';
import {prefixOf,detectGroups,orderByPrefixes,effectiveOrder,toggleChosen,move,payload,normalizeOrder} from './category-groups.js';
const rows=['ART Docs','DE | Kino','AR | News','AR: Sport','DE Serien','xx'].map((name,i)=>({id:String(i),name}));
test('token boundaries',()=>{assert.equal(prefixOf('AR | x'),'AR');assert.equal(prefixOf('ART x'),'ART');assert.equal(prefixOf('|| de-x'),'DE');assert.equal(prefixOf('عربي ١'),'عربي');});
test('groups',()=>{assert.deepEqual(detectGroups(rows).map(g=>g.prefix),['DE','AR','ART','XX']);});
test('click order',()=>{let p=toggleChosen([],'AR');p=toggleChosen(p,'DE');assert.deepEqual(p,['AR','DE']);assert.deepEqual(orderByPrefixes(rows,p).map(r=>r.id),['2','3','1','4','0','5']);assert.deepEqual(toggleChosen(p,'AR'),['DE']);});
test('manual+payload',()=>{const o=normalizeOrder({enabled:true,mode:'manual',ids:['5','9','0']});assert.deepEqual(effectiveOrder(rows,o).map(r=>r.id).slice(0,3),['5','0','1']);assert.deepEqual(move(['a','b'],'a',1),['b','a']);assert.equal(payload(null).enabled,false);assert.deepEqual(effectiveOrder(rows,normalizeOrder({enabled:false})),rows);});
test('Unicode normalization is invariant and AL is a real singleton group',()=>{
 assert.equal(prefixOf('［ＡＲ］ News'),'AR');assert.equal(prefixOf('...al / Sport'),'AL');assert.equal(prefixOf('ARAB News'),'ARAB');assert.equal(prefixOf('Türkçe | Haber'),'TÜRKÇE');assert.equal(prefixOf('١٢ قناة'),'١٢');assert.equal(prefixOf('💜 '),'');
 const r=[{id:'007',name:'AL Sport'},{id:'7',name:'ART Films'},{id:'8',name:'AR News'}];
 assert.deepEqual(detectGroups(r).map(g=>g.prefix),['AL','ART','AR']);assert.deepEqual(orderByPrefixes(r,['AR']).map(x=>x.id),['8','007','7']);
});
test('group order is stable inside each prefix and never changes unmatched relative order',()=>{
 const r=['X one','DE one','AR one','X two','AR two','DE two','AL one'].map((name,i)=>({id:String(i),name}));
 assert.deepEqual(orderByPrefixes(r,['AR','DE']).map(x=>x.id),['2','4','1','5','0','3','6']);
 assert.deepEqual(orderByPrefixes(r,['DE','AR']).map(x=>x.id),['1','5','2','4','0','3','6']);
});
test('manual IDs stay opaque, duplicates and vanished ids ignored, new IDs append',()=>{
 const r=[{id:'7',name:'AR A'},{id:'007',name:'DE B'},{id:'42',name:'AL new'}];
 assert.deepEqual(effectiveOrder(r,{enabled:true,mode:'manual',ids:['007','vanished','007','7']}).map(x=>x.id),['007','7','42']);
 assert.deepEqual(effectiveOrder(r,{enabled:false,mode:'manual',ids:['007','7']}).map(x=>x.id),['7','007','42']);
});
test('unknown modes and malformed loaded settings fall back to original server order',()=>{
 const variants=[null,{},[],{enabled:'true',mode:'groups',prefixes:['AR'],ids:[]},{enabled:true,mode:'future',prefixes:['AR'],ids:[]},{enabled:true,mode:'groups',prefixes:['AR','AR'],ids:[]},{enabled:true,mode:'groups',prefixes:['AR NEWS'],ids:[]},{enabled:true,mode:'manual',prefixes:[],ids:[7]},{enabled:true,mode:'manual',prefixes:[],ids:['7','7']},{enabled:true,mode:'manual',prefixes:['AR'],ids:['7']},{enabled:true,mode:'groups',prefixes:['AR'],ids:['7']}];
 for(const v of variants)assert.deepEqual(effectiveOrder(rows,normalizeOrder(v)),rows);
});
test('prefix and ID limits reject oversized settings and preserve version needed for CAS recovery',()=>{
 const prefixes=Array.from({length:128},(_,i)=>'A'+i);
 assert.equal(normalizeOrder({enabled:true,mode:'groups',prefixes,ids:[],version:42}).enabled,true);
 assert.deepEqual(normalizeOrder({enabled:true,mode:'groups',prefixes:[...prefixes,'A128'],ids:[],version:42}),{enabled:false,mode:'server',prefixes:[],ids:[],version:42});
 assert.equal(normalizeOrder({enabled:true,mode:'manual',prefixes:[],ids:['0'.repeat(65)]}).enabled,false);
});

test('provider pipe prefixes include digits without whitespace and keep boundaries',()=>{
 const rows=[{id:'1',name:'4K|SPORT'},{id:'2',name:'8K|SPORT ON AIR ⁸ᴷ'},{id:'3',name:'UK|PRIME ᴿᴬᵂ'},{id:'4',name:'AL|News'},{id:'5',name:'AR|News'},{id:'6',name:'DE|Sport'},{id:'7',name:'ART|Films'}];
 assert.deepEqual(rows.map(r=>prefixOf(r.name)),['4K','8K','UK','AL','AR','DE','ART']);
 assert.deepEqual(detectGroups(rows).map(g=>g.prefix),['4K','8K','UK','AL','AR','DE','ART']);
 assert.deepEqual(orderByPrefixes(rows,['AR','DE']).map(r=>r.id),['5','6','1','2','3','4','7']);
});
