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
let preview = false;
async function configureForm() {
  const result=await fetch('/api/zero/config');
  if (!result.ok) throw new Error('O formulário está indisponível no momento.');
  const config=await result.json();
  preview=config.preview;
  if (preview) {
    document.querySelector('#preview-label').hidden=false;
    const hint = document.querySelector('#request-hint');
    hint.append(' Na homologação, use um endereço fictício @example.invalid.');
  }
  submit.disabled=false;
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
      ...window.btbMarketing?.registration()});
    const data=await result.json();
    if (!result.ok) throw new Error(data.error);
    if (data.created===true) window.btbMarketing?.lead();
    form.reset();
    confirmation.textContent=preview ? 'Solicitação de teste registrada em homologação.' :
      'Solicitação recebida. Se aprovada, você poderá receber a autorização por e-mail ou Instagram.';
  } catch(error) {
    confirmation.textContent=error.message || 'Tente novamente.';
  } finally {
    submit.disabled=false;
  }
});
form.addEventListener('change', () => { confirmation.textContent = ''; });
