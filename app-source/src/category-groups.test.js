import test from 'node:test';import assert from 'node:assert/strict';
import {prefixOf,detectGroups,orderByPrefixes,effectiveOrder,toggleChosen,move,payload,normalizeOrder} from './category-groups.js';
const rows=['ART Docs','DE | Kino','AR | News','AR: Sport','DE Serien','xx'].map((name,i)=>({id:String(i),name}));
test('token boundaries',()=>{assert.equal(prefixOf('AR | x'),'AR');assert.equal(prefixOf('ART x'),'ART');assert.equal(prefixOf('|| de-x'),'DE');assert.equal(prefixOf('عربي ١'),'عربي');});
test('groups',()=>{assert.deepEqual(detectGroups(rows).map(g=>g.prefix),['DE','AR','ART','XX']);});
test('click order',()=>{let p=toggleChosen([],'AR');p=toggleChosen(p,'DE');assert.deepEqual(p,['AR','DE']);assert.deepEqual(orderByPrefixes(rows,p).map(r=>r.id),['2','3','1','4','0','5']);assert.deepEqual(toggleChosen(p,'AR'),['DE']);});
test('manual+payload',()=>{const o=normalizeOrder({enabled:true,mode:'manual',ids:['5','9','0']});assert.deepEqual(effectiveOrder(rows,o).map(r=>r.id).slice(0,3),['5','0','1']);assert.deepEqual(move(['a','b'],'a',1),['b','a']);assert.equal(payload(null).enabled,false);assert.deepEqual(effectiveOrder(rows,normalizeOrder({enabled:false})),rows);});
