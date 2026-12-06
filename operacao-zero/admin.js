const $ = id => document.getElementById(id);
let signedIn=false, factor='', before=null, next=null, refreshing=false, sessionRevision=0;
const authorizationMessage=[
  'Recruta, seu alistamento no BETHEBOSS foi autorizado!',
  '',
  '1. Aceite a participação no teste fechado com a conta Google informada no alistamento:',
  'https://play.google.com/apps/testing/com.betheboss.app',
  '2. Instale o aplicativo pela Google Play.',
  '3. Faça o cadastro no BETHEBOSS usando o e-mail autorizado.',
  '',
  'Sua evolução começa agora.',
  'BE THE BOSS — Central de Comando',
].join('\n');
const checked = () => [...$('requests').querySelectorAll('input:checked')].map(input=>input.value);
const info = message => {$('admin-status').textContent=message;};
const dateTime = new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Bahia',dateStyle:'short',timeStyle:'short'});
const number = new Intl.NumberFormat('pt-BR');
const format = value => value ? dateTime.format(new Date(value)) : '—';

async function call(route,data) {
  const response=await fetch('/api/zero/'+route,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(data)});
  if (!response.ok) {
    const body=await response.json();
    if (response.status===401 && signedIn) signOut();
    throw new Error(body.error);
  }
  return response;
}
function signOut() {
  signedIn=false; factor=''; before=null; next=null; sessionRevision++;
  for (const id of ['metrics','requests','recent','campaigns']) $(id).replaceChildren();
  $('access').hidden=false; $('entrar').hidden=false; $('mfa').hidden=true; $('dashboard').hidden=true;
  clearEnrollment(); $('mfa-setup').hidden=true;
  $('mfa-info').textContent='Informe o código de seis dígitos do autenticador.';
  $('recuperar-senha').hidden=true; $('recuperar-senha').reset();
  $('manual').reset(); $('export').reset(); $('mfa').reset(); $('entrar').reset();
}
function clearEnrollment() {
  $('mfa-secret').textContent='';
  $('mfa-qr').removeAttribute('src'); $('mfa-qr').hidden=true;
  $('mfa-manual').open=false; $('mfa-manual').hidden=true;
}
async function setupAuthenticator(restart) {
  if (restart && !confirm('Gerar uma nova chave? Remova do Google Authenticator a entrada criada na tentativa anterior.')) return;
  const start=$('mfa-start'), reset=$('mfa-restart'), verify=$('mfa').querySelector('button');
  start.disabled=true; reset.disabled=true; verify.disabled=true;
  clearEnrollment(); factor=''; $('mfa').hidden=true; $('mfa').reset(); info('');
  try {
    const setup=await (await call(restart ? 'auth/restart' : 'auth/enroll',{})).json();
    factor=setup.factor;
    $('mfa-setup-info').textContent='No Google Authenticator, toque em + e em Ler código QR. Depois, digite o código de seis dígitos que aparecer. Se estiver prestes a mudar, aguarde o próximo.';
    const qr=typeof setup.qr==='string' ? setup.qr.match(/<svg\b[\s\S]*<\/svg>/i)?.[0] : null;
    if (qr) {
      $('mfa-qr').src='data:image/svg+xml,'+encodeURIComponent(qr);
      $('mfa-qr').hidden=false;
    }
    $('mfa-secret').textContent=setup.secret; $('mfa-manual').hidden=false;
    start.hidden=true; reset.hidden=false; $('mfa').hidden=false;
    $('mfa').elements.code.focus();
  } catch (problem) {
    info(problem.message);
    reset.hidden=false;
  } finally {start.disabled=false; reset.disabled=false; verify.disabled=false;}
}
$('mfa-start').addEventListener('click',()=>setupAuthenticator(false));
$('mfa-restart').addEventListener('click',()=>setupAuthenticator(true));
function formHandler(id,handler) {
  $(id).addEventListener('submit',async event=>{
    event.preventDefault();
    const button=event.currentTarget.querySelector('button');
    button.disabled=true; info('');
    try {await handler(new FormData(event.currentTarget));}
    catch (problem) {info(problem.message || 'Tente novamente.');}
    finally {button.disabled=false;}
  });
}
$('forgot-password').addEventListener('click',event=>{
  event.preventDefault();
  const login=$('entrar'), recovery=$('recuperar-senha');
  if (login.querySelector('button').disabled) return;
  recovery.elements.email.value=login.elements.email.value;
  login.elements.password.value='';
  login.hidden=true; recovery.hidden=false; info('');
  recovery.elements.email.focus();
});
$('back-to-login').addEventListener('click',event=>{
  event.preventDefault();
  const recovery=$('recuperar-senha');
  if (recovery.querySelector('button').disabled) return;
  recovery.hidden=true; $('entrar').hidden=false;
  $('entrar').elements.email.focus();
});
formHandler('recuperar-senha',async fields=>{
  await call('auth/recover',Object.fromEntries(fields));
  info('Se o endereço puder receber a recuperação, enviaremos um link. Aguarde alguns minutos e confira também a pasta de spam.');
});
formHandler('entrar',async fields=>{
  try {
    const session=await (await call('auth/login',Object.fromEntries(fields))).json();
    factor=session.factor;
    $('entrar').hidden=true;
    if (factor) {
      $('mfa').hidden=false; $('mfa').elements.code.focus();
    } else {
      $('mfa-setup').hidden=false;
      $('mfa-setup-info').textContent=session.pending
        ? 'Há uma configuração pendente. Reinicie para gerar uma chave nova.'
        : 'Configure o Google Authenticator para proteger seu acesso à Central.';
      $('mfa-start').hidden=session.pending; $('mfa-restart').hidden=!session.pending;
      $(session.pending ? 'mfa-restart' : 'mfa-start').focus();
    }
  } finally {$('entrar').reset();}
});
formHandler('mfa',async fields=>{
  $('mfa-restart').disabled=true;
  try { await call('auth/verify',{factor,code:fields.get('code')}); }
  finally { $('mfa-restart').disabled=false; $('mfa').elements.code.value=''; }
  signedIn=true; sessionRevision++;
  $('mfa').reset(); clearEnrollment(); $('mfa-setup').hidden=true;
  $('access').hidden=true; $('dashboard').hidden=false;
  await refresh(true);
});

function render(data) {
  const labels={requests:'Solicitações de alistamento',pending:'Solicitações pendentes',
    allowed:'E-mails autorizados no Supabase',created:'Contas criadas no período',total:'Contas criadas no total',
    confirmed:'E-mails confirmados',assessed:'Avaliações concluídas · primeiro plano criado',
    active:'Usuários com atividade registrada',missions:'Missões concluídas',visits:'Visitas · sessões por dia',
    clicks:'Cliques na Play · sessões por dia',submissions:'Solicitações únicas pelo site'};
  const cards=Object.entries(labels).map(([key,label])=>{
    const card=document.createElement('div'), title=document.createElement('dt'), value=document.createElement('dd');
    title.textContent=label; value.textContent=number.format(data[key]); card.append(title,value); return card;
  });
  $('metrics').replaceChildren(...cards);
  const campaigns=data.campaigns ?? [];
  $('campaigns').replaceChildren(...campaigns.map(campaign=>{
    const row=document.createElement('tr');
    for (const value of [campaign.campaign ?? 'Sem campanha', [campaign.source,campaign.medium].filter(Boolean).join(' · ') || '—',
      campaign.requests,campaign.authorized,campaign.created,campaign.confirmed,campaign.assessed,campaign.players]) {
      row.insertCell().textContent=typeof value==='number' ? number.format(value) : value;
    }
    return row;
  }));
  $('campaign-table').hidden=!campaigns.length;
  $('campaign-status').textContent=data.campaigns==null ? 'Indicadores de campanha indisponíveis no momento.' :
    campaigns.length ? '' : 'Nenhuma solicitação atribuída a campanhas neste período.';
  const rows=data.applications.slice(0,100);
  next=data.applications.length>100 ? rows.at(-1).created_at : null;
  $('next').hidden=!next;
  $('select-all').checked=false;
  $('requests').replaceChildren(...rows.map(renderRequest));
  if (!rows.length) {
    const row=$('requests').insertRow(), cell=row.insertCell();
    cell.colSpan=6; cell.textContent='Nenhuma solicitação no período.';
  }
  $('recent').replaceChildren(...data.recent.map(item=>{
    const entry=document.createElement('li');
    entry.textContent=format(item.created_at)+' · '+item.email+' · '+(item.confirmed ? 'e-mail confirmado' : 'aguardando confirmação');
    return entry;
  }));
  if (!data.recent.length) $('recent').textContent='Nenhum cadastro no período.';
  $('synced').textContent='Atualizado '+format(new Date())+' (America/Bahia). Visitas e cliques não representam instalações ou cadastros.';
}
function renderRequest(item) {
  const row=document.createElement('tr'), selection=document.createElement('input');
  selection.type='checkbox'; selection.value=item.id; selection.setAttribute('aria-label','Selecionar '+item.email);
  row.insertCell().append(selection);
  const recruit=row.insertCell();
  const identity=document.createElement('div');
  identity.className='recruit-identity';
  const email=document.createElement('span');
  email.textContent=item.email;
  if (item.full_name) {
    const fullName=document.createElement('strong');
    fullName.className='recruit-name';
    fullName.textContent=item.full_name;
    identity.append(fullName);
  }
  identity.append(email);
  const instagram=(item.instagram ?? '').trim().replace(/^@/,'');
  const contact=document.createElement('div');
  contact.className='recruit-contact';
  const hasInstagram=instagram.length<=30 && /^[a-z0-9_]+(?:\.[a-z0-9_]+)*$/i.test(instagram);
  if (hasInstagram) {
    const profile='https://www.instagram.com/'+instagram.toLowerCase()+'/';
    for (const label of ['@'+instagram,'Abrir Instagram']) {
      const link=document.createElement('a');
      if (label==='Abrir Instagram') link.className='open-instagram';
      link.href=profile; link.target='_blank'; link.rel='noopener noreferrer'; link.textContent=label;
      contact.append(link);
    }
  } else {
    contact.append(instagram ? '@'+instagram : 'Instagram não informado');
  }
  if (hasInstagram && item.allowed && item.approved_at && item.play_at) {
    const copy=document.createElement('button');
    copy.type='button'; copy.textContent='Copiar mensagem';
    copy.addEventListener('click',async()=>{
      try {
        await navigator.clipboard.writeText(authorizationMessage);
        info('Mensagem copiada. Cole-a na conversa do recruta no Instagram.');
      } catch {
        info('Não foi possível copiar. Permita o acesso à área de transferência no navegador e tente de novo.');
      }
    });
    contact.append(copy);
  }
  identity.append(contact);
  recruit.append(identity);
  const request=row.insertCell();
  request.textContent=format(item.created_at)+(item.origin==='site' ? ' · Site' : ' · Instagram (manual)');
  if (item.attribution) {
    const details=document.createElement('details');
    details.className='request-attribution';
    const summary=document.createElement('summary');
    summary.textContent='UTMs';
    summary.setAttribute('aria-label','Origem e campanha');
    details.append(summary);
    const fields=[['utm_source','Origem'],['utm_medium','Meio'],['utm_campaign','Campanha'],['utm_content','Conteúdo'],['utm_term','Termo']];
    for (const [key,label] of fields) {
      if (!item.attribution[key]) continue;
      const line=document.createElement('div');
      line.textContent=label+' · '+item.attribution[key];
      details.append(line);
    }
    request.append(details);
  }
  row.insertCell().textContent=item.allowed ? 'Autorizado' : 'Pendente';
  row.insertCell().textContent=item.play_at ? 'Confirmado' : 'Pendente';
  const mail=row.insertCell();
  if (item.mail_sent_at) mail.textContent='Aceito pelo provedor '+format(item.mail_sent_at);
  else if (item.allowed && item.approved_at && item.play_at) {
    const button=document.createElement('button');
    button.type='button'; button.textContent='Enviar autorização';
    button.addEventListener('click',async()=>{
      button.disabled=true;
      try {await call('send',{id:item.id});info('Mensagem aceita pelo provedor.');await refresh(true);}
      catch(problem){info(problem.message);}
      finally{button.disabled=false;}
    });
    mail.append(button);
  } else mail.textContent='Aguarda autorização nos dois sistemas';
  return row;
}
async function refresh(manual=false) {
  if (!signedIn || $('dashboard').hidden || refreshing || (!manual && (document.hidden || checked().length))) return;
  const requestedSession=sessionRevision;
  refreshing=true;
  try {
    const data=await (await call('overview',{period:$('period').value,before})).json();
    if (sessionRevision===requestedSession) render(data);
  } catch(problem){info(problem.message);}
  finally{refreshing=false;}
}
$('period').addEventListener('change',()=>{before=null;refresh(true);});
$('refresh').addEventListener('click',()=>refresh(true));
$('next').addEventListener('click',()=>{before=next;refresh(true);});
$('logout').addEventListener('click',async()=>{
  try {await call('auth/logout',{});signOut();info('Sessão local encerrada.');}
  catch(problem){info(problem.message);}
});
$('select-all').addEventListener('change',()=>{
  $('requests').querySelectorAll('input[type="checkbox"]').forEach(input=>{input.checked=$('select-all').checked;});
});
for (const [id,action] of [['approve','approve'],['confirm-play','play']]) {
  $(id).addEventListener('click',async()=>{
    const ids=checked();
    if (!ids.length) {info('Selecione pelo menos uma solicitação.');return;}
    if (action==='play' && !window.confirm('Você já verificou estes endereços na lista da faixa fechada da Google Play?')) return;
    try {
      const result=await (await call('manage',{action,ids})).json();
      info(result.updated+' solicitação(ões) atualizada(s).');
      await refresh(true);
    } catch(problem){info(problem.message);}
  });
}
formHandler('manual',async fields=>{
  await call('manage',{action:'manual',...Object.fromEntries(fields)});
  $('manual').reset(); info('Endereço registrado para aprovação.'); await refresh(true);
});
formHandler('export',async fields=>{
  const csv=await (await call('export',{existing:fields.get('existing'),newList:fields.has('newList')})).blob();
  const url=URL.createObjectURL(csv), link=document.createElement('a');
  link.href=url; link.download='betheboss-play-testadores.csv'; link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
});
setInterval(()=>refresh(),90000);
