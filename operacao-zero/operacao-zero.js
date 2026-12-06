const form = document.querySelector('#solicitacao');

if (form) {
  const section=document.querySelector('#alistamento');
  const confirmation=document.querySelector('#confirmacao');
  const submit=form.querySelector('button[type="submit"]');
  let session=crypto.randomUUID();
  try {
    session=sessionStorage.getItem('btb-zero-session') || session;
    sessionStorage.setItem('btb-zero-session',session);
  } catch { /* Enrollment can work without browser storage. */ }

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
    if (config.preview) {
      document.querySelector('#preview-label').hidden=false;
      document.querySelector('#request-hint').append(' Na homologação, use um endereço fictício @example.invalid.');
    }
    closed=config.open!==true;
    if (closed) confirmation.textContent=closedMessage;
    submit.disabled=closed;
  }
  configureForm().catch(()=>{confirmation.textContent='O formulário está indisponível no momento.';});

  if (location.pathname==='/alistamento') section.scrollIntoView({behavior:'instant'});
  if ('IntersectionObserver' in window) {
    const observer=new IntersectionObserver(entries=>{
      if (!entries.some(entry=>entry.isIntersecting)) return;
      observer.disconnect();
      record('visit').catch(()=>{});
    },{threshold:.15});
    observer.observe(section);
  } else record('visit').catch(()=>{});

  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if (submit.disabled) return;
    const fields=new FormData(form);
    submit.disabled=true;
    confirmation.textContent='Registrando solicitação…';
    try {
      const result=await record('request',{full_name:fields.get('full_name'),email:fields.get('email'),
        instagram:fields.get('instagram'),adult:fields.has('adult'),privacy:fields.has('privacy'),
        website:fields.get('website'),...window.btbMarketing?.registration()});
      const data=await result.json();
      if (result.status===409) closed=true;
      if (!result.ok) throw new Error(data.error);
      if (data.created===true) window.btbMarketing?.lead();
      form.reset();
      form.hidden=true;
      confirmation.textContent='Dados recebidos. Aguarde as instruções de acesso por e-mail. Se você informou seu Instagram, a equipe também poderá falar com você pelo Direct.';
      confirmation.focus({preventScroll:true});
    } catch(error) {
      confirmation.textContent=closed ? closedMessage : error.message || 'Tente novamente.';
    } finally {
      submit.disabled=closed;
    }
  });
}
