const $ = id => document.getElementById(id);
let signedIn=false, factor='', before=null, next=null, refreshing=false, refreshQueued=false, sessionRevision=0;
let availableMappings=[];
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
  $('classification').reset(); $('campaign-map').reset(); renderMappings([]);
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

const percent = new Intl.NumberFormat('pt-BR',{style:'percent',maximumFractionDigits:1});
const rate = (numerator,denominator) => denominator ? percent.format(numerator/denominator) : 'NÃO MENSURÁVEL';

function renderCampaign(campaign) {
  const row=document.createElement('tr');
  const conversions=[
    'Pedidos → aut. '+rate(campaign.authorized,campaign.requests),
    'Pedidos → contas '+rate(campaign.created,campaign.requests),
    'Contas → confirm. '+rate(campaign.confirmed,campaign.created),
    'Contas → missão '+rate(campaign.first_mission,campaign.created),
    'Retorno 7 dias '+rate(campaign.returned_7d,campaign.measurable_7d),
  ];
  for (const value of [campaign.name ?? campaign.code,campaign.creative_name ??
    (campaign.raw_content ? campaign.raw_content+' · não mapeado' : 'Não identificado'),
    'NÃO MENSURÁVEL',campaign.requests,campaign.authorized,campaign.invited,campaign.created,
    campaign.confirmed,campaign.assessed,campaign.active,campaign.first_mission,
    campaign.measurable_7d ? campaign.returned_7d : 'Sem janela observável',conversions.join(' · ')]) {
    row.insertCell().textContent=typeof value==='number' ? number.format(value) : value;
  }
  row.cells[0].title=campaign.code;
  return row;
}

function renderMappings(mappings) {
  const select=$('saved-mapping'), current=select.value;
  availableMappings=mappings;
  select.replaceChildren(new Option('Novo mapeamento',''),...mappings.map(item=>{
    const raw=[item.utm_campaign,item.utm_content,item.utm_term].filter(Boolean).join(' / ');
    const scope=[item.utm_source,item.utm_medium].filter(Boolean).join(' / ');
    return new Option(item.campaign_name+' · '+raw+(scope ? ' · '+scope : ''),
      JSON.stringify([item.utm_campaign,item.utm_content,item.utm_term]));
  }));
  if ([...select.options].some(option=>option.value===current)) select.value=current;
}

function addStage(list,label,state,value) {
  const stage=document.createElement('div'), key=document.createElement('dt'), detail=document.createElement('dd');
  key.textContent=label;
  detail.className='stage-'+state;
  detail.textContent=value;
  stage.append(key,detail);
  list.append(stage);
  return detail;
}

function timeStage(list,label,at,missing='Pendente') {
  return addStage(list,label,at ? 'done' : 'pending',at ? format(at) : missing);
}

function retentionStage(list,label,at,created,windowEndHours) {
  if (at) return timeStage(list,label,at);
  if (!created) return addStage(list,label,'unknown','NÃO MENSURÁVEL · sem conta');
  if (Date.now()<Date.parse(created)+windowEndHours*3600000) {
    return addStage(list,label,'pending','Janela ainda em observação');
  }
  return addStage(list,label,'unknown','Sem atividade registrada na janela');
}

function renderProgress(item) {
  const row=document.createElement('tr'), cell=row.insertCell(), list=document.createElement('dl');
  row.id='recruit-progress-'+item.id;
  row.className='recruit-progress';
  row.hidden=true;
  cell.colSpan=6;
  list.className='stage-list';
  addStage(list,'Recruta','done',[item.full_name,item.email,item.instagram && '@'+item.instagram].filter(Boolean).join(' · '));
  timeStage(list,'Solicitação recebida',item.created_at);
  addStage(list,'Campanha e criativo',item.campaign_id || item.attribution?.utm_campaign ? 'done' : 'unknown',
    [item.campaign_name ?? item.attribution?.utm_campaign,item.creative_name].filter(Boolean).join(' · ') ||
      'Origem não confirmada');
  addStage(list,'Autorização no Supabase',item.allowed ? 'done' : 'pending',
    item.allowed ? format(item.allowlisted_at ?? item.approved_at) : 'Pendente');
  timeStage(list,'Inclusão confirmada na Google Play',item.play_at);
  timeStage(list,'Convite enviado',item.mail_sent_at,item.mail_attempt_at ? 'Tentativa em '+format(item.mail_attempt_at) : 'Pendente');
  timeStage(list,'Aceite do provedor',item.mail_sent_at);
  const delivery=addStage(list,'Entrega ao servidor de destino',item.mail_sent_at ? 'unknown' : 'pending',
    item.mail_sent_at ? 'NÃO MENSURÁVEL' : 'Aguarda envio');
  for (const label of ['Clique individual no link','Instalação do aplicativo','Primeiro login']) {
    addStage(list,label,'unknown','NÃO MENSURÁVEL');
  }
  timeStage(list,'Conta criada',item.account_created_at);
  timeStage(list,'E-mail confirmado',item.email_confirmed_at);
  const authenticationLabel='ÚLTIMA AUTENTICAÇÃO REGISTRADA';
  if (item.last_sign_in_at) timeStage(list,authenticationLabel,item.last_sign_in_at);
  else addStage(list,authenticationLabel,'unknown','Sem registro');
  addStage(list,'Último acesso ao aplicativo','unknown','NÃO MENSURÁVEL');
  if (item.last_activity_at) timeStage(list,'Última atividade finalizada',item.last_activity_at);
  else addStage(list,'Última atividade finalizada','unknown','Nenhuma atividade registrada');
  addStage(list,'Avaliação inicial concluída',item.plan_created_at ? 'done' : 'pending',
    item.plan_created_at ? 'Confirmada pelo primeiro plano' : 'Sem confirmação de conclusão');
  timeStage(list,'Primeiro plano criado',item.plan_created_at);
  timeStage(list,'Primeira missão concluída',item.first_mission_at);
  addStage(list,'Missões concluídas',item.account_created_at ? (item.total_missions ? 'done' : 'pending') : 'unknown',
    item.account_created_at ? number.format(item.total_missions) : 'NÃO MENSURÁVEL · sem conta');
  retentionStage(list,'Retorno após 24 h · atividade entre 24 e 48 h',item.return_24h_at,item.account_created_at,48);
  retentionStage(list,'Retorno no 7º dia · atividade entre 168 e 192 h',item.return_7d_at,item.account_created_at,192);
  cell.append(list);

  if (item.attribution) {
    const audit=document.createElement('p');
    audit.className='hint attribution-audit';
    audit.textContent=Object.entries(item.attribution).map(([key,value])=>key+'='+value).join(' · ');
    cell.append(audit);
  }
  const classify=document.createElement('button');
  classify.type='button';
  classify.textContent='Classificar registro';
  classify.addEventListener('click',()=>{
    const form=$('classification');
    form.closest('details').open=true;
    form.elements.email.value=item.email;
    form.elements.label.value=item.classification ?? '';
    form.elements.label.focus();
  });
  cell.append(classify);
  let loading=false;
  return {row,async checkDelivery(){
    if (!item.mail_sent_at || loading) return;
    loading=true;
    try {
      const result=await (await call('intelligence/delivery',{id:item.id})).json();
      const states={delivered:['done','Entregue ao servidor de destino'],sent:['pending','Enviado · entrega não confirmada'],
        queued:['pending','Na fila'],delivery_delayed:['pending','Entrega atrasada'],
        bounced:['pending','Devolvido'],failed:['pending','Falha de entrega'],complained:['pending','Reclamação registrada']};
      const state=states[result.status];
      if (state) {
        delivery.className='stage-'+state[0];
        delivery.textContent=state[1]+(result.at ? ' · '+format(result.at) : '');
      }
    } catch { /* Sem evidência autorizada de entrega. */ }
    finally {loading=false;}
  }};
}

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
  $('campaigns').replaceChildren(...campaigns.map(renderCampaign));
  renderMappings(data.mappings ?? []);
  $('unattributed').textContent=number.format(data.unattributed ?? 0)+
    ' solicitação(ões) sem origem de campanha confirmada. Visitas e cliques totais são agregados e não permitem excluir sessões de teste identificadas por conta.';
  $('campaign-table').hidden=!campaigns.length;
  $('campaign-status').textContent=data.campaigns==null ? 'Indicadores de campanha indisponíveis no momento.' :
    campaigns.length ? '' : 'Nenhuma solicitação atribuída a campanhas neste período.';
  const rows=data.applications.slice(0,100);
  const last=rows.at(-1);
  next=data.applications.length>100 ? {created_at:last.created_at,id:last.id} : null;
  $('next').hidden=!next;
  $('select-all').checked=false;
  $('requests').replaceChildren(...rows.flatMap(renderRequest));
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
  const progress=renderProgress(item);
  const expand=document.createElement('button');
  expand.type='button';expand.textContent='Acompanhar';
  expand.setAttribute('aria-expanded','false');
  expand.setAttribute('aria-controls',progress.row.id);
  expand.addEventListener('click',()=>{
    progress.row.hidden=!progress.row.hidden;
    expand.setAttribute('aria-expanded',String(!progress.row.hidden));
    if (!progress.row.hidden) progress.checkDelivery();
  });
  row.cells[0].append(' ',expand);
  const campaign=item.campaign_name ?? item.attribution?.utm_campaign;
  if (campaign) {
    const tag=document.createElement('div');
    tag.className='campaign-label';
    tag.textContent=campaign+(item.creative_name ? ' · '+item.creative_name : '');
    tag.title=tag.textContent;
    request.append(tag);
  }
  if (item.excluded) {
    const tag=document.createElement('span');
    tag.className='stage-unknown';
    tag.textContent=' · '+(item.classification ?? 'Conta técnica');
    email.after(tag);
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
  return [row,progress.row];
}
async function refresh(manual=false) {
  if (!signedIn || $('dashboard').hidden || (!manual && (document.hidden || checked().length || $('requests').querySelector('.recruit-progress:not([hidden])')))) return;
  if (refreshing) { if (manual) refreshQueued=true; return; }
  const requestedSession=sessionRevision;
  refreshing=true;
  try {
    const data=await (await call('intelligence',{period:$('period').value,before,filter:$('recruit-filter').value})).json();
    if (sessionRevision===requestedSession) render(data);
  } catch(problem){info(problem.message);}
  finally{refreshing=false;if(refreshQueued){refreshQueued=false;refresh(true);}}
}
$('period').addEventListener('change',()=>{before=null;refresh(true);});
$('recruit-filter').addEventListener('change',()=>{before=null;refresh(true);});
$('saved-mapping').addEventListener('change',event=>{
  const selected=availableMappings.find(item=>JSON.stringify([item.utm_campaign,item.utm_content,item.utm_term])===event.target.value);
  for (const name of ['utm_campaign','utm_content','utm_term','campaign_id','campaign_name','creative_name']) {
    $('campaign-map').elements[name].value=selected?.[name] ?? '';
  }
});
formHandler('campaign-map',async fields=>{
  await call('intelligence/campaign',Object.fromEntries(fields));
  info('Mapeamento salvo.'); await refresh(true);
});
formHandler('classification',async fields=>{
  const label=fields.get('label');
  const email=fields.get('email');
  if (!window.confirm(label ? 'Confirma que '+email+' é uma conta '+label+'?' : 'Remover a classificação manual de '+email+'?')) return;
  await call('intelligence/classification',{email,label});
  $('classification').reset();info('Classificação atualizada.'); await refresh(true);
});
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
