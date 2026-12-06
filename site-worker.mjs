import authWorker from './auth/worker.mjs';
import erasureWorker from './excluir-conta/route.mjs';
import { landingAssets, zeroAssets } from './public-assets.mjs';
import { handleZero, runZeroRetention } from './operacao-zero/worker.mjs';

const publicPaths = new Set(landingAssets.map(name => '/' + name));
const zero = new Map([
  ['/admin','/operacao-zero/admin.html'],
  ...zeroAssets.filter(file=>!file.endsWith('.html')).map(file=>['/'+file,'/'+file]),
]);
const landingHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
};

export default {
  scheduled(event,env,context) {
    if (event.cron==='15 6 * * *') context.waitUntil(runZeroRetention(env));
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/zero/')) return handleZero(request,env,url);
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
    const enrollment = path==='/alistamento';
    const centralEnabled = env.BTB_ZERO_ENABLED==='true' ||
      (env.BTB_ZERO_ENABLED==='admin' && path!=='/alistamento');
    if ((enrollment && env.BTB_ZERO_ENABLED!=='true') || (zero.has(path) && !centralEnabled) ||
        (path !== '/' && !enrollment && !publicPaths.has(path) && !legal.has(path) && !zero.has(path))) {
      return new Response(null, {status: 404, headers: landingHeaders});
    }
    const asset = new URL(path === '/' || enrollment ? '/index.html' : legal.get(path) ?? zero.get(path) ?? path, url);
    const response = await env.ASSETS.fetch(new Request(asset, {method: request.method, headers: request.headers}));
    const headers = new Headers(response.headers);
    for (const [name, value] of Object.entries(landingHeaders)) headers.set(name, value);
    if (path==='/' && request.method==='GET' && response.ok && env.BTB_ZERO_ENABLED!=='true') {
      const page=(await response.text()).replace(/<!-- operacao-zero:start -->[\s\S]*?<!-- operacao-zero:end -->/,'')
        .replace(/<!-- beta-cta:start -->[\s\S]*?<!-- beta-cta:end -->/g,'');
      headers.delete('Content-Length');
      headers.delete('ETag');
      return new Response(page,{status:response.status,headers});
    }
    if (path==='/' || enrollment) {
      headers.set('Referrer-Policy', 'no-referrer');
      headers.set('Content-Security-Policy', "default-src 'self'; script-src 'self' https://www.youtube.com https://connect.facebook.net; connect-src 'self' https://www.facebook.com https://connect.facebook.net; img-src 'self' https://www.facebook.com https://connect.facebook.net; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; frame-src https://www.youtube-nocookie.com; form-action 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    }
    if (enrollment) {
      headers.set('Cache-Control','no-store');
      headers.set('X-Robots-Tag','noindex, follow');
      if (request.method==='GET' && response.ok) {
        const page=await response.text();
        const form=page.match(/<!-- operacao-zero:start -->([\s\S]*?)<!-- operacao-zero:end -->/)?.[1];
        if (!form) return new Response(null,{status:503,headers:landingHeaders});
        const capture=page.replace(/(<main id="conteudo">)[\s\S]*?(<\/main>)/,(_match,start,end)=>start+form+end)
          .replace(/<nav aria-label="Navegação principal">[\s\S]*?<\/nav>/,'')
          .replace(/<!-- beta-cta:start -->[\s\S]*?<!-- beta-cta:end -->/g,'')
          .replace('href="#suporte"','href="mailto:murilomcf@hotmail.com"');
        headers.delete('Content-Length');
        headers.delete('ETag');
        return new Response(capture,{status:response.status,headers});
      }
    }
    if (legal.has(path)) {
      headers.set('Referrer-Policy', 'no-referrer');
      headers.set('Content-Security-Policy', "default-src 'self'; connect-src 'self' https://geibmkgqhjrzuarfvlzu.supabase.co; form-action 'none'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'");
    }
    if (zero.has(path)) {
      headers.set('Cache-Control','no-store');
      headers.set('X-Robots-Tag','noindex, nofollow');
      headers.set('Referrer-Policy','no-referrer');
      const qr=path==='/admin' ? ' data:' : '';
      headers.set('Content-Security-Policy', "default-src 'none'; script-src 'self'; connect-src 'self'; img-src 'self'"+qr+
        "; style-src 'self'; font-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'");
    }
    return new Response(response.body, {status: response.status, headers});
  },
};
