let confirmResolve = null;

function settleConfirm(value) {
  const dlg = document.getElementById('confirm');
  if (dlg?.open) dlg.close();
  if (confirmResolve) {
    const resolve = confirmResolve;
    confirmResolve = null;
    resolve(value);
  }
}

/**
 * Wire confirm dialog buttons and cancel event once on startup.
 */
export function initConfirmDialog() {
  document.getElementById('confirmAction')?.addEventListener('click', () => settleConfirm(true));
  document.getElementById('confirmCancel')?.addEventListener('click', () => settleConfirm(false));
  document.getElementById('confirmClose')?.addEventListener('click', () => settleConfirm(false));
  document.getElementById('confirm')?.addEventListener('cancel', (event) => {
    event.preventDefault();
    settleConfirm(false);
  });
}

/**
 * Open the confirmation modal and resolve with true if confirmed, false otherwise.
 * @param {string} title
 * @param {string} message
 * @param {string} [action='Delete']
 * @returns {Promise<boolean>}
 */
export function askConfirm(title, message, action = 'Delete') {
  const dlg = document.getElementById('confirm');
  document.getElementById('confirmTitle').textContent = title;
  document.getElementById('confirmMessage').textContent = message;
  document.getElementById('confirmAction').textContent = action;
  dlg.showModal();
  return new Promise((resolve) => {
    confirmResolve = resolve;
  });
}
