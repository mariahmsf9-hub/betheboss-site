import authWorker from './auth/worker.mjs';
import erasureWorker from './excluir-conta/route.mjs';
import { landingAssets } from './public-assets.mjs';

const publicPaths = new Set(landingAssets.map(name => '/' + name));
const landingHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/auth' || url.pathname.startsWith('/auth/')) {
      return authWorker.fetch(request, env);
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, {status: 405, headers: landingHeaders});
    }
    let path;
    try { path = decodeURIComponent(url.pathname); }
    catch { return new Response(null, {status: 400, headers: landingHeaders}); }
    if (path === '/api/account-erasure/config') return erasureWorker.fetch(request, env);
    const legal = new Map([['/privacidade', '/privacidade/index.html'],
      ['/excluir-conta', '/excluir-conta/index.html'],
      ['/excluir-conta/exclusao.js', '/excluir-conta/exclusao.js'],
      ['/excluir-conta/exclusao.css', '/excluir-conta/exclusao.css']]);
    if (path !== '/' && !publicPaths.has(path) && !legal.has(path)) {
      return new Response(null, {status: 404, headers: landingHeaders});
    }
    const asset = new URL(path === '/' ? '/index.html' : legal.get(path) ?? path, url);
    const response = await env.ASSETS.fetch(new Request(asset, {method: request.method, headers: request.headers}));
    const headers = new Headers(response.headers);
    for (const [name, value] of Object.entries(landingHeaders)) headers.set(name, value);
    if (legal.has(path)) {
      headers.set('Referrer-Policy', 'no-referrer');
      headers.set('Content-Security-Policy', "default-src 'self'; connect-src 'self' https://geibmkgqhjrzuarfvlzu.supabase.co; form-action 'none'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'");
    }
    return new Response(response.body, {status: response.status, headers});
  },
};
