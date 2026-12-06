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
    if (saved?.until > Date.now() && ['allow','deny'].includes(saved.value)) choice = saved.value;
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
  section.setAttribute('aria-labelledby', 'cookie-title');
  section.hidden = Boolean(choice);
  section.innerHTML = '<div class="marketing-copy"><strong id="cookie-title">Utilizamos cookies</strong><p>Utilizamos cookies para melhorar sua experiência e medir o desempenho de nossas campanhas. <a href="/privacidade" target="_blank" rel="noopener noreferrer">Política de Privacidade</a></p></div><div class="marketing-actions"><button type="button" data-choice="allow">Aceitar</button><button type="button" data-choice="deny">Recusar</button></div>';
  const preferences = document.querySelector('#marketing-settings');
  const preferencesHome = preferences?.parentElement;
  const preferencesNext = preferences?.nextElementSibling;
  const cookieSlot = document.querySelector('#beta-cookie-slot');
  const entryDialog = document.querySelector('#alistamento');
  function placeCookieControls() {
    const inDialog = cookieSlot && entryDialog?.open;
    section.classList.toggle('marketing-fixed', !inDialog);
    if (inDialog) {
      cookieSlot.append(section);
      if (preferences) cookieSlot.append(preferences);
    } else {
      document.body.append(section);
      if (preferences) preferencesHome.insertBefore(preferences,preferencesNext);
    }
  }
  placeCookieControls();
  if (entryDialog) new MutationObserver(placeCookieControls).observe(entryDialog,{
    attributes:true,attributeFilter:['open'],
  });
  preferences?.addEventListener('click', event => {
    event.preventDefault();
    section.hidden = false;
    section.querySelector('button').focus({preventScroll:true});
  });
  function applyChoice(selected) {
    const previous = choice;
    choice = selected;
    section.hidden = Boolean(choice);
    if (choice === 'allow') {
      if (pageViewSent && previous !== 'allow') window.fbq('consent','grant');
      startPixel();
    } else {
      try { sessionStorage.removeItem(attributionKey); } catch {}
      if (previous === 'allow' && pageViewSent) window.fbq('consent','revoke');
    }
    window.dispatchEvent(new Event('btb:cookie-choice'));
  }

  section.addEventListener('click', event => {
    const selected = event.target.dataset.choice;
    if (!selected) return;
    try {
      localStorage.setItem(preferenceKey,JSON.stringify({value:selected,until:Date.now()+180*24*60*60*1000}));
    } catch { /* Respect the decision in memory for this page. */ }
    applyChoice(selected);
    preferences?.focus({preventScroll:true});
  });
  window.addEventListener('storage', event => {
    if (event.key !== preferenceKey && event.key !== null) return;
    let saved;
    try { saved = JSON.parse(event.newValue); } catch {}
    applyChoice(saved?.until > Date.now() && ['allow','deny'].includes(saved.value) ? saved.value : undefined);
  });
  if (choice === 'deny') {
    try { sessionStorage.removeItem(attributionKey); } catch {}
  }
  startPixel();
})();
