const tabs = Array.from(document.querySelectorAll('[role="tab"]'));

function selectTab(active) {
  for (const tab of tabs) {
    const selected = tab === active;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    document.getElementById(tab.getAttribute('aria-controls')).hidden = !selected;
  }
}

tabs.forEach((tab, index) => {
  tab.addEventListener('click', () => selectTab(tab));
  tab.addEventListener('keydown', event => {
    let next;
    switch (event.key) {
      case 'ArrowRight': next = (index + 1) % tabs.length; break;
      case 'ArrowLeft': next = (index - 1 + tabs.length) % tabs.length; break;
      case 'Home': next = 0; break;
      case 'End': next = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    selectTab(tabs[next]);
    tabs[next].focus();
  });
});

const form = document.querySelector('#solicitacao');
const confirmation = document.querySelector('#confirmacao');
const submit = form.querySelector('button[type="submit"]');
let session = crypto.randomUUID();
try {
  session = sessionStorage.getItem('btb-zero-session') || session;
  sessionStorage.setItem('btb-zero-session',session);
} catch { /* The page can still work without browser storage. */ }

function record(kind, data={}) {
  return fetch('/api/zero/'+kind,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({session,...data}),keepalive:true});
}
const challengeBox = document.querySelector('#challenge');
let challengeId;
let challengeToken;
let preview = false;
async function configureForm() {
  const result=await fetch('/api/zero/config');
  if (!result.ok) throw new Error('O formulário está indisponível no momento.');
  const config=await result.json();
  preview=config.preview;
  if (preview) {
    document.querySelector('#preview-label').hidden=false;
    document.querySelector('#request-hint').textContent='Homologação conectada. Use um endereço fictício @example.invalid.';
    submit.disabled=false;
    return;
  }
  if (!config.siteKey) throw new Error('O formulário está indisponível no momento.');
  const script=document.createElement('script');
  script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  script.onerror=()=>{confirmation.textContent='A verificação de segurança não carregou. Reabra a página.';};
  script.onload=()=>{
    challengeBox.hidden=false;
    challengeId=window.turnstile.render(challengeBox,{sitekey:config.siteKey,action:'alistamento',
      callback(token){challengeToken=token;submit.disabled=false;},
      'expired-callback'(){challengeToken=null;submit.disabled=true;},
      'error-callback'(){challengeToken=null;submit.disabled=true;
        confirmation.textContent='A verificação de segurança falhou. Tente novamente.';},
    });
  };
  document.head.append(script);
}
configureForm().catch(error=>{confirmation.textContent=error.message;});
record('visit').catch(()=>{});
document.querySelector('#autorizado .action').addEventListener('click',()=>{record('play').catch(()=>{});});

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (submit.disabled) return;
  const fields=new FormData(form);
  submit.disabled=true;
  confirmation.textContent='Registrando solicitação…';
  try {
    const result=await record('request',{email:fields.get('email'),instagram:fields.get('instagram'),
      adult:fields.has('adult'),privacy:fields.has('privacy'),website:fields.get('website'),
      challenge:challengeToken});
    const data=await result.json();
    if (!result.ok) throw new Error(data.error);
    form.reset();
    confirmation.textContent=preview ? 'Solicitação de teste registrada em homologação.' :
      'Solicitação recebida. Se aprovada, a autorização será enviada por e-mail.';
  } catch(error) {
    confirmation.textContent=error.message || 'Tente novamente.';
  } finally {
    if (preview) submit.disabled=false;
    else {
      challengeToken=null;
      window.turnstile.reset(challengeId);
    }
  }
});
form.addEventListener('change', () => { confirmation.textContent = ''; });
