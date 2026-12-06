// Use the authenticated gateway from the same Supabase project by default.
// Keep explicit gateway overrides for self-hosted installations and tests.
export function resolveCategoryEndpoint(env = {}) {
  if (env.VITE_CATEGORY_API_ENDPOINT) return env.VITE_CATEGORY_API_ENDPOINT;
  if (env.VITE_CATEGORY_API_BASE) return '';
  const url = env.VITE_SUPABASE_URL?.replace(/\/+$/, '');
  return url ? url + '/functions/v1/device-categories' : '';
}
