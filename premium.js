const ranks = ['Recruta', 'Soldado', 'Cabo', '3º Sargento', '2º Sargento', '1º Sargento', 'Subtenente', 'Tenente', 'BOSS'];
const rankImage = document.querySelector('#rank-image');
const rankSource = document.querySelector('#rank-source');
const rankName = document.querySelector('#rank-name');
const rankCount = document.querySelector('#rank-count');
const controls = document.querySelector('#rank-control');
const galleryButtons = Array.from(document.querySelectorAll('[data-gallery]'));
let gallery = 'm';
let rank = 0;

const rankButtons = ranks.map((name, index) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = name;
  button.addEventListener('click', () => {
    rank = index;
    updateRank();
  });
  controls.append(button);
  return button;
});

function updateRank() {
  const index = String(rank + 1).padStart(2, '0');
  const folder = gallery === 'f' ? 'avatares-femininos' : 'avatares-masculinos';
  rankSource.srcset = 'comercial-media/v2/' + gallery + '-' + index + '.webp';
  rankImage.src = folder + '/' + encodeURIComponent(index + ' - ' + ranks[rank] + '.png');
  rankImage.alt = (gallery === 'f' ? 'Operadora ' : 'Operador ') + ranks[rank];
  rankName.textContent = ranks[rank];
  rankCount.textContent = 'Patente ' + (rank + 1) + ' de ' + ranks.length;
  rankButtons.forEach((button, index) => button.setAttribute('aria-pressed', String(rank === index)));
  galleryButtons.forEach(button => button.setAttribute('aria-pressed', String(gallery === button.dataset.gallery)));
}
galleryButtons.forEach(button => button.addEventListener('click', () => {
  gallery = button.dataset.gallery;
  updateRank();
}));
updateRank();
rankImage.addEventListener('error', () => {
  if (rankSource.hasAttribute('srcset')) rankSource.removeAttribute('srcset');
});

document.querySelectorAll('a[href="#compra-direta"]').forEach(link => {
  link.addEventListener('click', () => {
    document.querySelector(link.hash).open = true;
  });
});

const storeStatus = document.querySelector('#disponibilidade-lojas');
if (['127.0.0.1', 'localhost', '[::1]'].includes(window.location.hostname)) {
  document.querySelectorAll('[data-preview-installments]').forEach(element => {
    element.hidden = false;
  });
}
const storeMessages = {
  'google-play': 'O alistamento pela Google Play ainda não está aberto ao público.',
  'app-store': 'O BETHEBOSS ainda não está disponível na App Store.',
};
document.querySelectorAll('.pass-actions button[data-store]').forEach(button => {
  button.addEventListener('click', () => {
    storeStatus.textContent = storeMessages[button.dataset.store];
  });
});

const floatingOffer = document.querySelector('.offer-floating');
if (floatingOffer && 'IntersectionObserver' in window) {
  const observed = document.querySelectorAll('.offer-cta:not(.offer-floating), .pass-commercial, .trailer-button, .rank-control, .footer');
  const visible = new Set();
  const updateFloatingOffer = () => {
    floatingOffer.hidden = window.scrollY < 72 || visible.size > 0;
  };
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) visible.add(entry.target);
      else visible.delete(entry.target);
    });
    updateFloatingOffer();
  });
  observed.forEach(element => observer.observe(element));
  window.addEventListener('scroll', updateFloatingOffer, {passive:true});
}

const container = document.querySelector('#trailer-player');
const sound = document.querySelector('#trailer-sound');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
let player;
let ready = false;
let introduced = false;
let visible = false;
let audible = false;

function togglePlayback() {
  if (!ready) return;
  if (visible && !document.hidden) player.playVideo();
  else player.pauseVideo();
}

function prepareTrailer() {
  if (introduced) return;
  introduced = true;
  sound.textContent = 'Carregando trailer…';
  window.onYouTubeIframeAPIReady = () => {
    const parameters = new URLSearchParams({enablejsapi: '1', playsinline: '1', rel: '0', mute: '1'});
    if (location.protocol === 'https:' || location.protocol === 'http:') parameters.set('origin', location.origin);
    const iframe = document.createElement('iframe');
    iframe.src = 'https://www.youtube-nocookie.com/embed/jI9aWtDB6Bk?' + parameters;
    iframe.title = 'Trailer oficial do BETHEBOSS';
    iframe.allow = 'autoplay; encrypted-media; picture-in-picture';
    iframe.allowFullscreen = true;
    container.replaceChildren(iframe);
    player = new window.YT.Player(iframe, {
      events: {
        onReady() {
          ready = true;
          player.mute();
          sound.textContent = 'Ativar áudio';
          if (!reducedMotion) togglePlayback();
        },
        onError() { sound.textContent = 'Assistir no YouTube'; },
      },
    });
  };
  const script = document.createElement('script');
  script.src = 'https://www.youtube.com/iframe_api';
  script.async = true;
  script.onerror = () => { sound.textContent = 'Assistir no YouTube'; };
  document.head.append(script);
}

sound.addEventListener('click', () => {
  if (!introduced) {
    prepareTrailer();
    return;
  }
  if (!ready || sound.textContent === 'Assistir no YouTube') {
    if (sound.textContent === 'Assistir no YouTube') window.open('https://www.youtube.com/shorts/jI9aWtDB6Bk', '_blank', 'noopener,noreferrer');
    return;
  }
  audible = !audible;
  if (audible) { player.unMute(); player.playVideo(); }
  else player.mute();
  sound.setAttribute('aria-pressed', String(audible));
  sound.textContent = audible ? 'Silenciar áudio' : 'Ativar áudio';
});
if ('IntersectionObserver' in window) {
  new IntersectionObserver(entries => {
    visible = entries[0].intersectionRatio >= .5;
    if (visible && !reducedMotion) prepareTrailer();
    if (!reducedMotion || audible) togglePlayback();
  }, {threshold: [.5]}).observe(container);
}
document.addEventListener('visibilitychange', () => {
  if (!reducedMotion || audible) togglePlayback();
});
