
const staging = 'https://hmpahntzlqtegfhqmgbq.supabase.co';
const publicHosts = new Set(['bethebossapp.com.br', 'www.bethebossapp.com.br', 'betheboss-site.murilomcf.workers.dev']);

// Bind this Worker only to the two erasure routes. Do not route the landing through it.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/account-erasure/config') {
      const key = env.BTB_ERASURE_PUBLISHABLE_KEY;
      const available = env.BTB_ERASURE_URL === staging &&
        !publicHosts.has(url.hostname) && /^sb_publishable_[a-zA-Z0-9_-]+$/.test(key ?? '');
      return available && request.method === 'GET'
        ? Response.json({url:staging,publishableKey:key}, {headers:{'Cache-Control':'no-store'}})
        : new Response(null,{status:503});
    }
    return env.ASSETS.fetch(request);
  },
};
