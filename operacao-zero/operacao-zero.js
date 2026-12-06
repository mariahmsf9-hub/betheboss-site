const form = document.querySelector('#solicitacao');

if (form) {
  const dialog=document.querySelector('#alistamento');
  const status=document.querySelector('#confirmacao');
  const confirmation=document.querySelector('#solicitacao-recebida');
  const confirmationTitle=document.querySelector('#solicitacao-titulo');
  const submit=form.querySelector('button[type="submit"]');
  const entryKey='btb-zero-entry-state';
  let session=crypto.randomUUID(), entryState;
  try {
    session=sessionStorage.getItem('btb-zero-session') || session;
    sessionStorage.setItem('btb-zero-session',session);
    entryState=sessionStorage.getItem(entryKey);
  } catch { /* Enrollment can work without browser storage. */ }

  function rememberEntryState(state) {
    entryState=state;
    try { sessionStorage.setItem(entryKey,state); } catch {}
  }

  function showConfirmation() {
    form.hidden=true;
    document.querySelector('#preview-label').hidden=true;
    status.textContent='';
    confirmation.hidden=false;
    dialog.setAttribute('aria-labelledby',confirmationTitle.id);
    if (dialog.open) confirmationTitle.focus();
  }

  dialog.addEventListener('cancel',event=>event.preventDefault());
  document.querySelector('#acessar-site').addEventListener('click',()=>{
    if (!dialog.open || confirmation.hidden) return;
    const firstAccess=entryState!=='browsing';
    rememberEntryState('browsing');
    dialog.close();
    if (firstAccess) {
      const main=document.querySelector('#conteudo');
      main.tabIndex=-1;
      main.focus({preventScroll:true});
    }
  });
  for (const link of document.querySelectorAll('a[href="#alistamento"]')) {
    link.addEventListener('click',event=>{
      if (entryState!=='browsing' || dialog.open) return;
      event.preventDefault();
      dialog.showModal();
      confirmationTitle.focus();
    });
  }

  window.addEventListener('pageshow',event=>{
    if (!event.persisted) return;
    let restored;
    try { restored=sessionStorage.getItem(entryKey); } catch { return; }
    if (restored===entryState) return;
    if (restored==='browsing' || restored==='received') {
      entryState=restored;
      showConfirmation();
      if (entryState==='browsing' && dialog.open) dialog.close();
    }
  });

  function record(kind,data={}) {
    return fetch('/api/zero/'+kind,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({session,...data}),keepalive:true});
  }
  let closed=false;
  const closedMessage='Todas as vagas desta turma do Beta já foram preenchidas.';

  async function configureForm() {
    const result=await fetch('/api/zero/config');
    if (!result.ok) throw new Error('O formulário está indisponível no momento.');
    const config=await result.json();
    if (entryState) return;
    if (config.preview) document.querySelector('#preview-label').hidden=false;
    closed=config.open!==true;
    if (closed) status.textContent=closedMessage;
    submit.disabled=closed;
  }

  if (entryState==='received' || entryState==='browsing') {
    showConfirmation();
    if (entryState==='received') {
      dialog.showModal();
      confirmationTitle.focus();
    }
  } else {
    dialog.showModal();
    configureForm().catch(()=>{
      if (!entryState) status.textContent='O formulário está indisponível no momento.';
    });
  }

  let visitRecorded=false;
  function recordConsentedVisit() {
    if (visitRecorded || !window.btbMarketing?.registration().marketing_consent) return;
    visitRecorded=true;
    record('visit').catch(()=>{});
  }
  recordConsentedVisit();
  window.addEventListener('btb:cookie-choice',recordConsentedVisit);

  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if (submit.disabled || entryState) return;
    const fields=new FormData(form);
    submit.disabled=true;
    status.textContent='Registrando solicitação…';
    try {
      const result=await record('request',{full_name:fields.get('full_name'),email:fields.get('email'),
        instagram:fields.get('instagram'),adult:fields.has('adult'),privacy:fields.has('privacy'),
        website:fields.get('website'),...window.btbMarketing?.registration()});
      const data=await result.json();
      if (result.status===409) closed=true;
      if (!result.ok || data.ok!==true) throw new Error(data.error);
      rememberEntryState('received');
      if (data.created===true) window.btbMarketing?.lead();
      form.reset();
      showConfirmation();
    } catch(error) {
      status.textContent=closed ? closedMessage : error.message || 'Tente novamente.';
    } finally {
      submit.disabled=closed || Boolean(entryState);
    }
  });
}
