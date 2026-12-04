export function createSeasonCounter(panel) {
  const available = panel.querySelector('[data-season-available]');
  const occupied = panel.querySelector('[data-season-occupied]');
  const meter = panel.querySelector('[role="progressbar"]');
  const capacity = Number(meter.getAttribute('aria-valuemax'));
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let lastCount = meter.hasAttribute('aria-valuenow') ? Number(meter.getAttribute('aria-valuenow')) : null;
  let numberMotion;

  // Pass the confirmed occupied count from the backend, never a client-side estimate.
  return function updateConfirmedOccupancy(count) {
    if (!Number.isSafeInteger(count) || count < 0 || count > capacity) return false;
    if (count === lastCount) return true;

    const percentage = count / capacity * 100;
    available.textContent = capacity - count;
    occupied.textContent = count;
    meter.setAttribute('aria-valuenow', count);
    panel.style.setProperty('--season-fill', percentage + '%');
    panel.style.setProperty('--season-ring-offset', 100 - percentage);

    numberMotion?.cancel();
    if (lastCount !== null && !reducedMotion.matches) {
      numberMotion = available.animate([
        {opacity: .65, transform: 'translateY(.14em)'},
        {opacity: 1, transform: 'translateY(0)'},
      ], {duration: 360, easing: 'ease-out'});
    }
    lastCount = count;
    return true;
  };
}
