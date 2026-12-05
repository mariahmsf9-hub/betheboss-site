const flows = {
  '/auth/confirmacao': { type: 'signup', title: 'Confirmar cadastro', button: 'Confirmar cadastro' },
  '/auth/recuperacao': { type: 'recovery', title: 'Recuperar senha', button: 'Validar link de recuperação', password: true },
  '/auth/alteracao-email': { type: 'email_change', title: 'Confirmar alteração de e-mail', button: 'Confirmar alteração' },
  '/auth/convite': { type: 'invite', title: 'Aceitar convite', button: 'Validar convite', password: true },
};

const flow = flows[location.pathname];
const status = document.querySelector('#status');
const verify = document.querySelector('#verify');
const form = document.querySelector('#password-form');
const recovery = flow?.type === 'recovery';
const passwordRules = document.querySelector('#password-rules');
const specialCharacters = new Set("!@#$%^&*()_+-=[]{};'\\:\"|<>?,./`~");
const requirements = 'Use pelo menos 8 caracteres, incluindo uma letra minúscula, uma maiúscula, um número e um caractere especial, como ! ou @.';
const returnLink = document.querySelector('#return');
const help = document.querySelector('#app-help');

let fragment = new URLSearchParams(location.hash.slice(1));
let proof = fragment.get('token_hash') ?? '';
const validHash = fragment.getAll('token_hash').length === 1 && /^(?:pkce_)?[a-f0-9]{32,128}$/i.test(proof);
const priorError = fragment.get('error_code');
fragment = undefined;
history.replaceState(null, '', location.pathname);
// A mail client may reuse the current tab with a fresh fragment.
window.addEventListener('hashchange', () => {
  if (location.hash) location.reload();
});
let provider;
let token;

function message(text) { status.textContent = text; }

function appHelp() {
  help.hidden = false;
  if (/Android/i.test(navigator.userAgent)) {
    returnLink.href = 'intent://auth/return#Intent;scheme=betheboss-commercial;package=com.betheboss.app;end';
    returnLink.hidden = false;
  }
}

function expired() {
  message('Este link expirou, já foi utilizado ou é inválido. Solicite um link novo no aplicativo ou com quem enviou o convite.');
  if (recovery) document.querySelector('#return-admin').hidden = false;
  appHelp();
}

async function auth(path, method, body, session) {
  const headers = { apikey: provider.key, 'Content-Type': 'application/json' };
  if (session) headers.Authorization = 'Bearer ' + session;
  const response = await fetch(provider.url + '/auth/v1/' + path, {
    method, body: body === undefined ? undefined : JSON.stringify(body), headers,
    cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000),
  });
  let data = {};
  try { data = await response.json(); } catch { /* Logout can have an empty response. */ }
  return { response, data };
}

function endSession() {
  const session = token;
  token = undefined;
  if (session) void auth('logout?scope=local', 'POST', undefined, session).catch(() => {});
}

async function checkProof() {
  verify.disabled = true;
  message('Validando com o BETHEBOSS…');
  try {
    const { response, data } = await auth('verify', 'POST', { type: flow.type, token_hash: proof });
    if (response.status === 429 || response.status >= 500) {
      message('Serviço temporariamente indisponível. Aguarde e tente novamente.');
      return;
    }
    proof = '';
    verify.hidden = true;
    if (!response.ok) { expired(); return; }
    token = typeof data.access_token === 'string' ? data.access_token : undefined;
    if (flow.type === 'email_change' && !token && typeof (data.msg ?? data.message) === 'string') {
      message('Link aceito. Se o BETHEBOSS enviou uma confirmação ao outro endereço de e-mail, siga também as instruções dessa mensagem.');
      appHelp();
      return;
    }
    if (!token) {
      message('O serviço não retornou uma confirmação completa. Solicite um novo link.');
      appHelp();
      return;
    }
    if (flow.password) {
      message(recovery ? 'Link aceito. Defina sua nova senha.' : 'Link aceito. Defina sua nova senha para entrar pelo aplicativo.');
      if (recovery) {
        passwordRules.textContent = requirements;
        passwordRules.hidden = false;
        form.elements.password.minLength = 8;
        form.elements.confirmation.minLength = 8;
      }
      form.hidden = false;
      form.elements.password.focus();
      return;
    }
    endSession();
    message(flow.type === 'signup'
      ? 'Cadastro confirmado. Você já pode entrar no aplicativo.'
      : 'Alteração confirmada. Use seu novo e-mail para entrar no aplicativo.');
    appHelp();
  } catch {
    message('Não foi possível concluir a consulta. Confira sua conexão e tente novamente.');
  } finally {
    verify.disabled = false;
  }
}

async function savePassword(event) {
  event.preventDefault();
  const button = form.querySelector('button');
  if (button.disabled || !token) return;
  const password = form.elements.password.value;
  if (password !== form.elements.confirmation.value) {
    message('As senhas precisam ser iguais.');
    return;
  }
  if (recovery && (password.length < 8 || !/[a-z]/.test(password) ||
      !/[A-Z]/.test(password) || !/[0-9]/.test(password) ||
      ![...password].some(character => specialCharacters.has(character)))) {
    message(requirements);
    form.elements.password.focus();
    return;
  }
  form.reset();
  button.disabled = true;
  message('Salvando a nova senha…');
  try {
    const { response, data } = await auth('user', 'PUT', { password }, token);
    if (response.ok && typeof data.id === 'string') {
      form.hidden = true;
      endSession();
      if (recovery) {
        document.querySelector('#return-admin').hidden = false;
        message('Senha salva. Entre com a nova senha. Na Central de Comando, o código do autenticador continua obrigatório.');
      } else {
        message('Senha salva. Abra o aplicativo e entre com a nova senha.');
      }
      appHelp();
    } else if (recovery && (data.error_code ?? data.code) === 'same_password') {
      message('Escolha uma senha diferente da anterior.');
    } else if (recovery && (data.error_code ?? data.code) === 'weak_password') {
      message('Escolha outra senha forte. ' + requirements);
    } else if (response.status === 401 || response.status === 403) {
      endSession();
      form.hidden = true;
      expired();
    } else {
      message('A senha não foi confirmada. Escolha uma senha forte e diferente da anterior, ou tente novamente mais tarde.');
    }
  } catch {
    message('Não foi possível confirmar se a senha foi salva. Confira sua conexão e tente entrar no aplicativo antes de repetir.');
  } finally {
    button.disabled = false;
  }
}

async function ready() {
  if (!flow) {
    proof = '';
    message('Abra o link enviado pelo BETHEBOSS para confirmar seu cadastro, recuperar a senha, alterar o e-mail ou aceitar um convite.');
    appHelp();
    return;
  }
  document.title = flow.title + ' | BETHEBOSS';
  document.querySelector('h1').textContent = flow.title;
  if (priorError || !validHash) { proof = ''; expired(); return; }
  try {
    const response = await fetch('/auth/config', { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error();
    provider = await response.json();
    const project = location.hostname === 'bethebossapp.com.br' ? 'geibmkgqhjrzuarfvlzu' : 'hmpahntzlqtegfhqmgbq';
    if (provider.url !== `https://${project}.supabase.co` || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(provider.key)) throw new Error();
  } catch {
    proof = '';
    message('A confirmação está indisponível neste endereço. Abra novamente o link original mais tarde.');
    appHelp();
    return;
  }
  verify.textContent = flow.button;
  verify.hidden = false;
  message('Confirme para usar o link recebido por e-mail.');
  verify.addEventListener('click', checkProof);
  form.addEventListener('submit', savePassword);
}

void ready();
