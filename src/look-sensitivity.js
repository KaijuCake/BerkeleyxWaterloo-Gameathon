const storageKey = 'flip-side.look-sensitivity';

export function initLookSensitivity() {
  const slider = document.getElementById('look-sensitivity');
  const output = document.getElementById('look-sensitivity-value');
  try {
    const saved = Number(localStorage.getItem(storageKey));
    if (saved >= Number(slider.min) && saved <= Number(slider.max)) slider.value = String(saved);
  } catch {
    // Storage can be unavailable in embedded previews.
  }

  let multiplier;
  function update() {
    multiplier = slider.valueAsNumber / 100;
    output.value = slider.value + '%';
    slider.setAttribute('aria-valuetext', output.value);
  }
  update();
  slider.addEventListener('input', update);
  slider.addEventListener('change', () => {
    try {
      localStorage.setItem(storageKey, slider.value);
    } catch {
      // The setting still applies for this session.
    }
  });
  return () => multiplier;
}
