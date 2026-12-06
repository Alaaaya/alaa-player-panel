import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolveCategoryEndpoint} from '../src/category-endpoint.js';
test('normal production config uses same-project secured Edge gateway', () => {
  assert.equal(resolveCategoryEndpoint({VITE_SUPABASE_URL:'https://project.supabase.co/'}), 'https://project.supabase.co/functions/v1/device-categories');
});
test('explicit endpoint takes precedence', () => {
  assert.equal(resolveCategoryEndpoint({VITE_SUPABASE_URL:'https://project.supabase.co',VITE_CATEGORY_API_ENDPOINT:'https://gateway.example/categories',VITE_CATEGORY_API_BASE:'https://legacy.example'}), 'https://gateway.example/categories');
});
test('explicit base retains legacy gateway contract', () => {
  assert.equal(resolveCategoryEndpoint({VITE_SUPABASE_URL:'https://project.supabase.co',VITE_CATEGORY_API_BASE:'https://legacy.example'}), '');
});
test('missing config fails closed without direct provider requests', () => {
  assert.equal(resolveCategoryEndpoint({}), '');
});
