import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const js=readFileSync(new URL('../src/categories.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../src/categories.css',import.meta.url),'utf8');
test('no-playlist message says no server assigned',()=>{
  assert.match(js,/ما في سيرفر معيّن لهالجهاز\. أضف سيرفر أولاً\./);
  assert.match(js,/No server is assigned to this device\. Add a server first\./);
});
test('notice, feedback and device text are bidi-isolated',()=>{
  for(const c of ['category-device','category-notice','category-feedback'])assert.match(js,new RegExp('class="'+c+'"[^>]*dir="auto"'));
  assert.match(css,/unicode-bidi:plaintext/);
});
test('dialog layout stays LTR',()=>assert.match(js,/category-dialog[^>]*dir="ltr"/));
