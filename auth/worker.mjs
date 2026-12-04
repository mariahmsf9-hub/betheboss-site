const production = { host: 'bethebossapp.com.br', ref: 'geibmkgqhjrzuarfvlzu' };
const stagingRef = 'hmpahntzlqtegfhqmgbq';
const pages = new Set(['/auth', '/auth/', '/auth/confirmacao', '/auth/recuperacao', '/auth/alteracao-email', '/auth/convite']);
const assets = new Set(['/auth/auth.css', '/auth/auth.mjs', '/auth/logo-oficial.png']);

function backend(url, env) {
  const isLoopback = ['127.0.0.1', 'localhost'].includes(url.hostname);
  const stagingHost = env.BTB_AUTH_STAGING_HOST;
  const prodHost = url.hostname === production.host;
  const authorizedHost = prodHost || isLoopback ||
    (Boolean(stagingHost) && url.hostname === stagingHost && stagingHost !== 'www.bethebossapp.com.br');
  if (!authorizedHost || (!isLoopback && url.protocol !== 'https:')) return null;
  const expected = prodHost ? production.ref : stagingRef;
  const expectedOrigin = `https://${expected}.supabase.co`;
  if (env.BTB_AUTH_SUPABASE_URL !== expectedOrigin ||
      !/^sb_publishable_[A-Za-z0-9_-]+$/.test(env.BTB_AUTH_PUBLISHABLE_KEY ?? '')) return null;
  return { url: expectedOrigin, key: env.BTB_AUTH_PUBLISHABLE_KEY };
}

function headersFor(origin) {
  return {
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'X-Robots-Tag': 'noindex, nofollow',
    'Content-Security-Policy': `default-src 'none'; img-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'${origin ? ' ' + origin : ''}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const config = backend(url, env);
    const headers = headersFor(config?.url);
    if (request.method !== 'GET') return new Response(null, { status: 405, headers });
    if (url.pathname === '/auth/config') {
      return config ? Response.json(config, { headers }) : new Response(null, { status: 503, headers });
    }
    if (!pages.has(url.pathname) && !assets.has(url.pathname)) return new Response(null, { status: 404, headers });
    const assetPath = pages.has(url.pathname) ? '/auth/index.html' :
      url.pathname === '/auth/logo-oficial.png' ? '/comercial-media/logo-oficial.png' : url.pathname;
    const assetURL = new URL(assetPath, url);
    const asset = await env.ASSETS.fetch(new Request(assetURL));
    const responseHeaders = new Headers(asset.headers);
    for (const [name, value] of Object.entries(headers)) responseHeaders.set(name, value);
    return new Response(asset.body, { status: asset.status, headers: responseHeaders });
  },
};
