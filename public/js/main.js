/**
 * Application bootstrap: wires global events, dialogs, i18n, and initial data load.
 */

import { loadPublicData } from './api.js';
import { closeMenu, initDialogs, initMenu, showMedia } from './dialogs.js';
import { clearFieldInvalid, postForm } from './forms.js';
import { applyStaticTranslations, toggleLang } from './i18n.js';
import { render } from './router.js';
import { $ } from './utils.js';
import { state } from './state.js';

// Limit drafts to the synchronous language switch. Never retain data across routes.
export function changeLanguage(main, redraw = render) {
  const drafts = [...main.querySelectorAll('form[data-form]')].map((form) => ({
    kind: form.dataset.form,
    controls: [...form.elements].filter(el => el.name && el.type !== 'file').map(el =>
      [el.name, el.value, el.checked, el.getAttribute('aria-invalid')]),
    status: form.querySelector('.form-status')
  }));
  toggleLang();
  redraw();
  for (const form of main.querySelectorAll('form[data-form]')) {
    const draft = drafts.find(item => item.kind === form.dataset.form);
    if (!draft) continue;
    for (const [name, value, checked, invalid] of draft.controls) {
      const control = form.elements.namedItem(name);
      if (!control) continue;
      if (control.type === 'checkbox') control.checked = checked;
      else control.value = value;
      if (invalid) control.setAttribute('aria-invalid', invalid);
    }
    if (draft.status) form.querySelector('.form-status')?.replaceWith(draft.status);
  }
}

function showPrivacy(link) {
  const policy = state.data.policies.find(item => ['privacy', 'privacy-policy'].includes(item.slug));
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-labelledby', 'privacyTitle');
  dialog.innerHTML = '<div class="dialog-head"><h2 id="privacyTitle">Privacy information</h2><button class="icon-close" type="button" aria-label="Close privacy information">×</button></div><div class="dialog-body"><p class="richtext policy-body"></p></div>';
  dialog.querySelector('p').textContent = policy?.body || 'The foundation has not yet published an approved privacy policy. Please contact the foundation before sharing information if you have questions.';
  dialog.querySelector('button').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (link.isConnected) link.focus();
  }, { once: true });
  document.body.append(dialog);
  dialog.showModal();
}

export function initApp() {
  const main = $('#main');
  const searchDialog = $('#searchDialog');
  const lightbox = $('#lightbox');

  initMenu();
  initDialogs();
  applyStaticTranslations();

  $('#langToggle')?.addEventListener('click', () => {
    changeLanguage(main);
  });

  document.addEventListener('submit', (e) => {
    const form = e.target.closest('form[data-form]');
    if (!form) return;
    e.preventDefault();
    if (form.getAttribute('aria-busy') === 'true') return;
    const language = $('#langToggle');
    form.setAttribute('aria-busy', 'true');
    if (language) language.disabled = true;
    postForm(form).finally(() => {
      form.removeAttribute('aria-busy');
      if (language) language.disabled = Boolean(main.querySelector('form[aria-busy="true"]'));
    });
  });

  document.addEventListener('input', (e) => clearFieldInvalid(e.target));
  document.addEventListener('change', (e) => clearFieldInvalid(e.target));

  document.addEventListener('click', (e) => {
    const privacy = e.target.closest('form[data-form] a[href="#/policies/privacy"]');
    if (privacy && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      showPrivacy(privacy);
      return;
    }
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
