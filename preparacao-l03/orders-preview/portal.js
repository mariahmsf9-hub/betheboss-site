(() => {
  const homolog = 'https://hmpahntzlqtegfhqmgbq.supabase.co';
  const info = document.querySelector('#status');
  const account = document.querySelector('#account');
  const customer = document.querySelector('#customer');
  const checkoutLink = document.querySelector('#checkout-link');
  const preview = 'https://betheboss-site.murilomcf.workers.dev';
  const safeCheckout = /^https:\/\/www\.mercadopago\.com\.br\/checkout\/v1\/redirect\?order_id=ORDTST[0-9A-Z]{20,40}$/;
  if (location.protocol !== 'https:' || location.origin === preview) return;
  let session;
  let activeAttempt;
  let publishable;

  const set = message => { info.textContent = message; };
  async function post(url, body, headers = {}) {
    const response = await fetch(url, {
      method: 'POST', body: JSON.stringify(body),
      headers: {'content-type': 'application/json', ...headers},
      redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer',
    });
    if (!response.ok) throw new Error('request_failed');
    return response.json();
  }
  function sessionHeaders() {
    if (!session) throw new Error('session_missing');
    return {authorization: 'Bearer ' + session};
  }
  async function run(button, action, errorMessage) {
    if (button.disabled) return;
    button.disabled = true;
    try { await action(); } catch { set(errorMessage); }
    finally { button.disabled = false; }
  }
  account.addEventListener('submit', event => {
    event.preventDefault();
    const form = new FormData(account);
    const signup = event.submitter.value === 'signup';
    void run(event.submitter, async () => {
      const body = {email: String(form.get('email')).trim(), password: String(form.get('password'))};
      const result = await post(homolog + '/auth/v1/' + (signup ? 'signup' : 'token?grant_type=password'), body, {apikey: publishable});
      account.reset();
      if (!result.access_token) { set('Confira seu e-mail para concluir o cadastro.'); return; }
      session = result.access_token;
      activeAttempt = null;
      customer.hidden = false;
      account.hidden = true;
      set('Sessão de homologação iniciada. Consulte o status do seu passe.');
    }, 'Não foi possível acessar a conta de teste. Confira os dados e a confirmação do e-mail.');
  });
  document.querySelector('#refresh').addEventListener('click', event => {
    void run(event.currentTarget, async () => {
      const result = await post('/api/l03/checkout/status', {}, sessionHeaders());
      const payment = {pending:'pendente', approved:'confirmado', declined:'recusado', revoked:'revogado'}[result.payment] ?? 'sem registro';
      const pass = {active:'ativo', scheduled:'programado', expired:'expirado', revoked:'revogado'}[result.pass] ?? 'sem registro';
      set('Último pagamento: '+payment+'. Passe da conta: '+pass+'.');
    }, 'Não foi possível consultar o passe da conta.');
  });
  document.querySelector('#checkout').addEventListener('click', event => {
    void run(event.currentTarget, async () => {
      activeAttempt ??= crypto.randomUUID();
      const result = await post('/api/l03/checkout/orders', {}, {...sessionHeaders(), 'idempotency-key': activeAttempt});
      if (!safeCheckout.test(result.checkout_url ?? '')) throw new Error('untrusted_checkout');
      checkoutLink.href = result.checkout_url;
      checkoutLink.hidden = false;
      set('Checkout de teste disponível. Após retornar, consulte o passe.');
    }, 'O checkout de homologação está indisponível no momento.');
  });
  document.querySelector('#invite').addEventListener('submit', event => {
    event.preventDefault();
    const form = event.currentTarget;
    void run(event.submitter, async () => {
      const code = new FormData(form).get('code');
      const headers = {...sessionHeaders(), apikey: publishable};
      const result = await post(homolog + '/rest/v1/rpc/commercial_redeem_founder', {p_token: code}, headers);
      form.reset();
      set(['redeemed','already_redeemed'].includes(result.status) ?
        'Convite registrado. Consulte o status do passe.' : 'Convite ou ativação indisponível para esta conta.');
    }, 'Não foi possível verificar o convite.');
  });
  document.querySelector('#logout').addEventListener('click', () => {
    if (session) void post(homolog + '/auth/v1/logout', {}, {...sessionHeaders(), apikey: publishable}).catch(() => {});
    session = undefined;
    activeAttempt = undefined;
    checkoutLink.hidden = true;
    checkoutLink.removeAttribute('href');
    account.hidden = false;
    customer.hidden = true;
    set('Sessão encerrada.');
  });
  void fetch('/api/l03/checkout/preview-config', {redirect:'error', cache:'no-store'})
    .then(response => response.ok ? response.json() : null)
    .then(config => {
      if (config?.project !== homolog || !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(config.publishableKey ?? '')) return;
      publishable = config.publishableKey;
      account.hidden = false;
      set('Homologação. Utilize contas isoladas e dados de teste.');
    }).catch(() => {});
})();
