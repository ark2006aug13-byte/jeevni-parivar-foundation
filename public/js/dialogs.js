/**
 * Search dialog (with cached index and 180ms debounced input), lightbox modal, and mobile menu.
 */

import { t } from './i18n.js';
import { state } from './state.js';
import {
  $,
  $$,
  debounce,
  displayTitle,
  esc,
  hrefPage,
  idOf,
  safeUrl,
  sameId,
  shortText,
  text
} from './utils.js';

export function searchIndex() {
  if (state.searchCache) return state.searchCache;

  const d = state.data;
  const index = [
    ['Program', 'programs', d.programs],
    ['Project', 'projects', d.projects],
    ['Event', 'events', d.events],
    ['Story', 'stories', d.stories],
    ['Campaign', 'donate', d.campaigns || []]
  ]
    .flatMap(([label, kind, items]) =>
      items.map((x) => ({
        label,
        href: kind === 'donate' ? '#/donate' : hrefPage(kind, x),
        name: displayTitle(x),
        summary: x.summary || x.body || ''
      }))
    )
    .concat(
      (d.rescue_cases || []).map((c) => ({
        label: 'Rescue',
        href: '#/rescue',
        name: `${c.case_code || 'Case'} — ${c.species || 'Animal'}`,
        summary: `${c.public_area || c.location || ''} ${c.public_summary || c.condition_summary || ''}`
      }))
    )
    .concat(
      (d.campaigns || []).map((c) => ({
        label: 'Campaign',
        href: '#/donate',
        name: displayTitle(c),
        summary: c.summary || c.body || ''
      })),
      (d.rescue_cases || []).map((r) => ({
        label: 'Rescue case',
        href: '#/rescue',
        name: `${text(r.species) || 'Animal'}${r.case_code ? ` (${r.case_code})` : ''}`,
        summary: [r.location, r.condition_summary || r.summary].filter(Boolean).join(' · ')
      }))
    )
    .concat([
      {
        label: 'Page',
        href: '#/about',
        name: 'About the foundation',
        summary: 'Mission, vision, leadership and organisation information'
      },
      {
        label: 'Page',
        href: '#/rescue',
        name: 'Animal rescue & adoption',
        summary: 'Report an injured animal or browse active rescue cases'
      },
      {
        label: 'Page',
        href: '#/impact',
        name: 'Our impact',
        summary: 'Impact metrics, calculator and reports'
      },
      { label: 'Page', href: '#/gallery', name: 'Gallery', summary: 'Photos and videos' },
      {
        label: 'Page',
        href: '#/get-involved',
        name: 'Get involved',
        summary: 'Volunteer, membership and mentor applications'
      },
      {
        label: 'Page',
        href: '#/partnerships',
        name: 'CSR partnerships',
        summary: 'Institutional and corporate partnerships'
      },
      {
        label: 'Page',
        href: '#/donate',
        name: 'Donations & impact calculator',
        summary: 'Support our mission and estimate your contribution impact'
      },
      { label: 'Page', href: '#/contact', name: 'Contact us', summary: 'General enquiries' }
    ]);

  if (state.loadFinished) {
    state.searchCache = index;
  }
  return index;
}

export function runSearch() {
  const input = $('#siteSearch');
  const container = $('#searchResults');
  if (!input || !container) return;

  const value = text(input.value).toLowerCase();
  const source = searchIndex();
  const results = (
    value
      ? source.filter((x) => [x.name, x.summary, x.label].join(' ').toLowerCase().includes(value))
      : source
  ).slice(0, 10);

  container.innerHTML = results.length
    ? results
        .map(
          (x) =>
            `<a href="${esc(x.href)}"><strong>${esc(x.name)}</strong><small>${esc(x.label)}${
              x.summary ? ' · ' + esc(shortText(x.summary, 85)) : ''
            }</small></a>`
        )
        .join('')
    : `<p>${esc(t('dialog.searchEmpty', 'No matches. Try searching for a focus area or activity.'))}</p>`;
}

export function openDialog(dialog) {
  if (!dialog) return;
  const searchDialog = $('#searchDialog');
  state.lastFocus = document.activeElement;
  dialog.showModal();
  if (dialog === searchDialog) {
    $('#siteSearch')?.focus();
  } else {
    $('.icon-close', dialog)?.focus();
  }
}

export function showMedia(id) {
  const lightbox = $('#lightbox');
  const m = state.data.media.find((x) => sameId(idOf(x), id));
  if (!m || !safeUrl(m.url) || !lightbox) return;

  $('#lightboxTitle').textContent = displayTitle(m) || t('common.galleryItem', 'Gallery item');
  const isVideo = text(m.type).toLowerCase().includes('video');
  $('#lightboxContent').innerHTML = `${
    isVideo
      ? `<video controls preload="metadata" src="${esc(safeUrl(m.url))}" aria-label="${esc(
          m.alt || displayTitle(m) || 'Video'
        )}"></video>`
      : `<img src="${esc(safeUrl(m.url))}" alt="${esc(m.alt || displayTitle(m))}" data-fallback-image>`
  }${m.alt ? `<p>${esc(m.alt)}</p>` : ''}`;
  openDialog(lightbox);
}

export function closeMenu() {
  const menu = $('.menu-toggle');
  if (!menu) return;
  menu.setAttribute('aria-expanded', 'false');
  menu.setAttribute('aria-label', 'Open navigation');
  $('#primaryNav')?.classList.remove('open');
}

export function initMenu() {
  const menu = $('.menu-toggle');
  if (!menu) return;

  menu.addEventListener('click', () => {
    const open = menu.getAttribute('aria-expanded') !== 'true';
    menu.setAttribute('aria-expanded', String(open));
    menu.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
    $('#primaryNav')?.classList.toggle('open', open);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
      closeMenu();
      menu.focus();
    }
  });
}

export function initDialogs() {
  const searchDialog = $('#searchDialog');
  const lightbox = $('#lightbox');

  $('.search-toggle')?.addEventListener('click', () => {
    closeMenu();
    const input = $('#siteSearch');
    if (input) input.value = '';
    runSearch();
    openDialog(searchDialog);
  });

  $('#siteSearch')?.addEventListener('input', debounce(runSearch, 180));

  [searchDialog, lightbox].filter(Boolean).forEach((dialog) => {
    dialog.querySelector('.icon-close')?.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => {
      if (dialog === lightbox) {
        $('#lightboxContent')?.replaceChildren();
      }
      if (state.lastFocus?.isConnected) {
        state.lastFocus.focus?.();
      }
    });
  });

  searchDialog?.addEventListener('click', (e) => {
    if (e.target.closest('a')) searchDialog.close();
  });
}
