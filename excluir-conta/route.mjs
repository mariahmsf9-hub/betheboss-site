const origin = 'https://geibmkgqhjrzuarfvlzu.supabase.co';
const headers = {'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname !== 'bethebossapp.com.br' || request.method !== 'GET' ||
        env.BTB_AUTH_SUPABASE_URL !== origin ||
        !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(env.BTB_AUTH_PUBLISHABLE_KEY ?? '')) {
      return new Response(null,{status:503,headers});
    }
    return Response.json({url:origin,publishableKey:env.BTB_AUTH_PUBLISHABLE_KEY},{headers});
  },
};
