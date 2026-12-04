
const form = document.querySelector('#erasure-form');
const feedback = document.querySelector('#erasure-status');
const stagingHost = 'hmpahntzlqtegfhqmgbq.supabase.co';
const productionHost = 'geibmkgqhjrzuarfvlzu.supabase.co';

async function enableForm() {
  const response = await fetch('/api/account-erasure/config', {cache:'no-store', redirect:'error'});
  if (!response.ok) throw new Error('config_unavailable');
  const config = await response.json();
  const expected = location.hostname === 'bethebossapp.com.br' ? productionHost : stagingHost;
  const origin = new URL(config.url);
  if (origin.origin !== 'https://' + expected ||
      !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(config.publishableKey) ||
      !(location.protocol === 'https:' || ['127.0.0.1','localhost'].includes(location.hostname))) {
    throw new Error('invalid_config');
  }
  const headers = {apikey:config.publishableKey, 'Content-Type':'application/json'};
  form.hidden = false;
  feedback.textContent = '';
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button');
    if (button.disabled || !form.elements.confirm.checked) return;
    button.disabled = true;
    const password = form.elements.password.value;
    form.elements.password.value = '';
    feedback.textContent = 'Confirmando sua identidade…';
    let token;
    try {
      const signIn = await fetch(origin.origin + '/auth/v1/token?grant_type=password', {
        method:'POST', headers, redirect:'error', cache:'no-store', referrerPolicy:'no-referrer',
        body:JSON.stringify({email:form.elements.email.value.trim(),password}),
      });
      if (!signIn.ok) throw new Error('identity_unavailable');
      token = (await signIn.json()).access_token;
      if (typeof token !== 'string' || !token) throw new Error('identity_unavailable');
      const request = await fetch(origin.origin + '/rest/v1/rpc/btb_request_account_erasure', {
        method:'POST', headers:{...headers, Authorization:'Bearer ' + token},
        redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',body:JSON.stringify({p_confirm:true}),
      });
      if (!request.ok) throw new Error('request_rejected');
      const receipt = await request.json();
      if (typeof receipt.request_id !== 'string') throw new Error('invalid_receipt');
      feedback.textContent = 'Solicitação recebida. Protocolo: ' + receipt.request_id +
        '. O recebimento não confirma a exclusão nem um reembolso.';
      form.reset();
      form.hidden = true;
    } catch {
      feedback.textContent = 'Não foi possível confirmar sua identidade ou registrar o pedido. Confira seus dados e tente novamente.';
    } finally {
      // End this short-lived web session without signing out other devices.
      if (token) await fetch(origin.origin + '/auth/v1/logout?scope=local', {
        method:'POST', headers:{...headers,Authorization:'Bearer ' + token},
        redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',
      }).catch(() => {});
      button.disabled = false;
    }
  });
}
enableForm().catch(() => {
  feedback.textContent = 'O formulário está indisponível. Use o canal de suporte.';
});
