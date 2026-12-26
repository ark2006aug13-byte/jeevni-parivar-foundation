/**
 * Application bootstrap: wires global events, dialogs, i18n, and initial data load.
 */

import { loadPublicData } from './api.js';
import { closeMenu, initDialogs, initMenu, showMedia } from './dialogs.js';
import { clearFieldInvalid, postForm } from './forms.js';
import { applyStaticTranslations, toggleLang } from './i18n.js';
import { render } from './router.js';
import { $ } from './utils.js';

export function initApp() {
  const main = $('#main');
  const searchDialog = $('#searchDialog');
  const lightbox = $('#lightbox');

  initMenu();
  initDialogs();
  applyStaticTranslations();

  $('#langToggle')?.addEventListener('click', () => {
    toggleLang();
    render();
  });

  document.addEventListener('submit', (e) => {
    const form = e.target.closest('form[data-form]');
    if (!form) return;
    e.preventDefault();
    postForm(form);
  });

  document.addEventListener('input', (e) => clearFieldInvalid(e.target));
  document.addEventListener('change', (e) => clearFieldInvalid(e.target));

  document.addEventListener('click', (e) => {
    const item = e.target.closest('[data-media-id]');
    if (item) showMedia(item.dataset.mediaId);
    if (
      e.target.closest('#primaryNav a') ||
      (!e.target.closest('#primaryNav') && !e.target.closest('.menu-toggle'))
    ) {
      closeMenu();
    }
  });

  document.addEventListener(
    'error',
    (e) => {
      const image = e.target;
      if (image instanceof HTMLImageElement && image.hasAttribute('data-fallback-image')) {
        const parent = image.parentElement;
        image.remove();
        if (parent) {
          parent.classList.add('placeholder-image');
          if (!parent.querySelector('.placeholder-label')) {
            const label = document.createElement('span');
            label.className = 'placeholder-label';
            label.textContent = 'Image unavailable';
            parent.append(label);
          }
        }
      }
    },
    true
  );

  $('.skip-link')?.addEventListener('click', (e) => {
    e.preventDefault();
    main?.focus();
    main?.scrollIntoView({ block: 'start' });
  });

  window.addEventListener('hashchange', () => {
    if (location.hash === '#main') {
      main?.focus();
      return;
    }
    closeMenu();
    if (searchDialog?.open) searchDialog.close();
    if (lightbox?.open) lightbox.close();
    render({ scroll: true });
  });

  const yearEl = $('#copyrightYear');
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  loadPublicData().finally(() => render());
}
