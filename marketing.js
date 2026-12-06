(() => {
  if (location.pathname !== '/' && location.pathname !== '/alistamento') return;
  const preferenceKey = 'btb-marketing-choice-v1';
  const attributionKey = 'btb-marketing-utm-v1';
  const keys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];
  const params = new URLSearchParams(location.search);
  const current = Object.fromEntries(keys.flatMap(key => {
    const value = params.get(key);
    return typeof value === 'string' && /^[A-Za-z0-9_.-]{1,96}$/.test(value) ? [[key, value]] : [];
  }));
  let choice;
  let pageViewSent = false;
  try {
    const saved = JSON.parse(localStorage.getItem(preferenceKey));
    if (saved?.until > Date.now()) choice = saved.value;
  } catch { /* Consent remains optional when storage is unavailable. */ }

  function attribution() {
    if (choice !== 'allow') return {};
    try { return JSON.parse(sessionStorage.getItem(attributionKey)) ?? {}; }
    catch { return {}; }
  }

  function storeAttribution() {
    if (Object.keys(current).length) {
      try { sessionStorage.setItem(attributionKey, JSON.stringify(current)); }
      catch { /* The form still works without storage. */ }
    }
  }

  function startPixel() {
    if (choice !== 'allow') return;
    storeAttribution();
    if (location.origin !== 'https://bethebossapp.com.br' || pageViewSent) return;
    // Do not pass arbitrary query parameters or fragments to the advertising SDK.
    if (location.search || location.hash) history.replaceState(history.state, '', location.pathname);
    const pixel = window.fbq = function () {
      if (pixel.callMethod) pixel.callMethod.apply(pixel, arguments);
      else pixel.queue.push(arguments);
    };
    window._fbq = pixel;
    pixel.queue = [];
    pixel.push = pixel;
    pixel.loaded = true;
    pixel.version = '2.0';
    const id = '1867583067905086';
    pixel('set', 'autoConfig', false, id);
    pixel('init', id);
    pixel('trackSingle', id, 'PageView');
    pageViewSent = true;
    const script = document.createElement('script');
    script.src = 'https://connect.facebook.net/en_US/fbevents.js';
    script.async = true;
    script.referrerPolicy = 'no-referrer';
    document.head.append(script);
  }

  window.btbMarketing = {
    registration() { return {marketing_consent: choice === 'allow', attribution: attribution()}; },
    lead() {
      if (choice !== 'allow' || !pageViewSent) return;
      try { window.fbq('trackSingle', '1867583067905086', 'Lead'); }
      catch { /* Attribution must not change the registration result. */ }
    },
  };

  const section = document.createElement('section');
  section.className = 'marketing-choice';
  section.setAttribute('aria-label', 'Preferências de rastreamento');
  section.hidden = Boolean(choice);
  section.innerHTML = '<strong>Preferências de rastreamento</strong><p>Com sua permissão, usamos o Meta Pixel e parâmetros de campanha para medir visitas e novas solicitações de alistamento. O formulário funciona sem esse rastreamento. <a href="/privacidade">Política de Privacidade</a></p><div><button type="button" data-choice="deny">Recusar</button> <button type="button" data-choice="allow">Aceitar rastreamento</button></div>';
  const preferences = document.querySelector('#marketing-settings');
  const consentArea = document.querySelector('#beta-consent');
  if (consentArea) {
    consentArea.append(section);
    if (preferences) consentArea.append(preferences);
  } else document.body.prepend(section);
  preferences?.addEventListener('click', event => {
    event.preventDefault();
    section.hidden = false;
    section.scrollIntoView({block:'nearest'});
    section.querySelector('button').focus();
  });
  section.addEventListener('click', event => {
    const selected = event.target.dataset.choice;
    if (!selected) return;
    const wasAllowed = choice === 'allow';
    choice = selected;
    try {
      localStorage.setItem(preferenceKey,JSON.stringify({value:choice,until:Date.now()+180*24*60*60*1000}));
      if (choice === 'deny') sessionStorage.removeItem(attributionKey);
    } catch { /* Respect the decision in memory for this page. */ }
    section.hidden = true;
    if (choice === 'allow') startPixel();
    else if (wasAllowed && pageViewSent) {
      window.fbq('consent','revoke');
      location.reload();
    }
  });
  window.addEventListener('storage', event => {
    if (event.key !== preferenceKey) return;
    if (pageViewSent) window.fbq('consent','revoke');
    try { sessionStorage.removeItem(attributionKey); } catch {}
    location.reload();
  });
  if (choice === 'deny') {
    try { sessionStorage.removeItem(attributionKey); } catch {}
  }
  startPixel();
})();
