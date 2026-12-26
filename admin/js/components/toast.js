let toastTimer;

/**
 * Display a non-blocking status toast in the bottom-right corner.
 * @param {string} message
 * @param {'info'|'error'|''} [kind]
 */
export function notice(message, kind = '') {
  clearTimeout(toastTimer);
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.toggle('error', kind === 'error');
  el.hidden = false;
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 4400);
}
