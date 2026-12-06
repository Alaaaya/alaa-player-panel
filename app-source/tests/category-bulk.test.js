import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCategoryModel} from '../src/category-model.js';
const seed=(m,p='a',media='live',generation='gen-a')=>m.seed(p,media,[{id:'007',hidden:false,version:4,provider_generation:generation},{id:'8',hidden:true,version:2,provider_generation:generation},{id:'9',hidden:false,version:0,provider_generation:generation}]);
test('group hide preserves opaque IDs, versions, generation and all other scopes',async()=>{
 const calls=[];const m=createCategoryModel(async a=>{calls.push(a);return {status:'saved',hidden:a.hidden,version:a.expected_version+1};});
 seed(m);seed(m,'a','vod');seed(m,'b');
 assert.deepEqual(await m.setHiddenAll('a','live',['007','007','8','not-loaded'],true),{total:1,done:1,failed:0,providerChanged:false});
 assert.deepEqual(calls,[{playlist_id:'a',media_type:'live',category_id:'007',hidden:true,expected_version:4,provider_generation:'gen-a'}]);
 assert.equal(m.get('a','live','9').hidden,false);assert.equal(m.get('a','vod','007').hidden,false);assert.equal(m.get('b','live','007').hidden,false);
 await m.setHiddenAll('a','live',['007','8'],false);assert.equal(calls.length,3);assert.equal(calls[1].expected_version,5);
});
test('group conflicts adopt saved state without overwriting other rows or retrying blindly',async()=>{
 const calls=[];const m=createCategoryModel(async a=>{calls.push(a);return a.category_id==='007'?{status:'conflict',hidden:false,version:11}:{status:'saved',hidden:a.hidden,version:1};});seed(m);
 const out=await m.setHiddenAll('a','live',['007','9'],true);assert.deepEqual(out,{total:2,done:1,failed:1,providerChanged:false});assert.equal(m.get('a','live','007').hidden,false);assert.equal(m.get('a','live','007').version,11);assert.equal(calls.length,2);
});
test('provider replacement stops remaining bulk writes and counts unsaved rows',async()=>{
 const calls=[];const m=createCategoryModel(async a=>{calls.push(a);return {status:'provider_changed'};});seed(m);
 assert.deepEqual(await m.setHiddenAll('a','live',['007','9'],true),{total:2,done:0,failed:2,providerChanged:true});assert.equal(calls.length,1);assert.equal(m.isBulk('a','live'),false);assert.equal(m.get('a','live','007').hidden,false);
});
test('overlapping bulk and single writes cannot race the same scope; other scopes continue',async()=>{
 let release;const m=createCategoryModel(a=>new Promise(r=>release=()=>r({status:'saved',hidden:a.hidden,version:a.expected_version+1})));seed(m);seed(m,'b');
 const first=m.setHiddenAll('a','live',['007'],true);
 assert.equal(await m.toggle('a','live','9'),undefined);assert.deepEqual(await m.setHiddenAll('a','live',['9'],true),{total:0,done:0,failed:0,providerChanged:false});
 assert.equal(m.isBulk('b','live'),false);release();await first;assert.equal(m.isBulk('a','live'),false);
});
test('in-flight row is reported unsaved rather than toggled or silently claimed saved',async()=>{
 let release;const m=createCategoryModel(a=>new Promise(r=>release=()=>r({status:'saved',hidden:a.hidden,version:a.expected_version+1})));seed(m);
 const p=m.toggle('a','live','007');const out=await m.setHiddenAll('a','live',['007'],false);assert.equal(out.failed,1);release();await p;
});
