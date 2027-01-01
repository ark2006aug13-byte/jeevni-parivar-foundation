/**
 * Pure utility, formatting, sanitization, and shared UI template helpers.
 */

import { defaultSettings, programConcepts, state } from './state.js';
import { getLang, t } from './i18n.js';

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

export const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (s) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[s]
  );

export const text = (value) => String(value ?? '').trim();
export const stringId = (value) => String(value ?? '');
export const idOf = (item) => String(item?.id ?? item?.slug ?? '');
export const routeId = (item) => encodeURIComponent(item?.slug || idOf(item));
export const sameId = (a, b) => stringId(a) === stringId(b);
export const displayTitle = (item) => text(item?.title || item?.name);

export function safeUrl(value) {
  if (!text(value)) return '';
  try {
    const origin = typeof location !== 'undefined' ? location.origin : 'http://127.0.0.1';
    const url = new URL(String(value), origin);
    if (url.origin === origin && (url.protocol === 'http:' || url.protocol === 'https:')) {
      return url.pathname + url.search + url.hash;
    }
    if (url.protocol === 'https:' && !url.username && !url.password) {
      return url.href;
    }
  } catch {
    return '';
  }
  return '';
}

export function instagramUrl(value, kind) {
  try {
    const u = new URL(String(value || ''));
    if (
      u.protocol !== 'https:' ||
      !['instagram.com', 'www.instagram.com'].includes(u.hostname) ||
      u.username ||
      u.password
    ) {
      return '';
    }
    const path = u.pathname;
    if (kind === 'reel' && !/^\/reel\/[A-Za-z0-9_-]+\/?$/.test(path)) return '';
    if (kind === 'profile' && !/^\/[A-Za-z0-9_.]+(?:\/reels)?\/?$/.test(path)) return '';
    return 'https://www.instagram.com' + path.replace(/\/?$/, '/');
  } catch {
    return '';
  }
}

export function hrefPage(type, item) {
  return `#/${type}/${routeId(item)}`;
}

export function validDate(date) {
  if (!text(date)) return null;
  const d = new Date(date);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatDate(date) {
  const d = validDate(date);
  if (!d) return '';
  return new Intl.DateTimeFormat(getLang() === 'hi' ? 'hi-IN' : 'en-IN', { dateStyle: 'medium' }).format(d);
}

export function formatEventDateTime(date) {
  const d = validDate(date);
  if (!d) return '';
  return new Intl.DateTimeFormat(getLang() === 'hi' ? 'hi-IN' : 'en-IN', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata'
  }).format(d) + ' IST';
}

export function formatEventDate(event) {
  if (event?.start_at) {
    return [formatEventDateTime(event.start_at), formatEventDateTime(event.end_at)]
      .filter(Boolean).join(' – ');
  }
  const d = validDate(event?.date);
  return d ? new Intl.DateTimeFormat(getLang() === 'hi' ? 'hi-IN' : 'en-IN', {
    dateStyle: 'medium', timeZone: 'Asia/Kolkata'
  }).format(d) : '';
}

export function isPast(event) {
  if (event?.end_at) {
    const end = validDate(event.end_at);
    return end ? end.getTime() <= Date.now() : false;
  }
  const raw = text(event?.date);
  const d = validDate(raw);
  if (!d) return false;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const indiaDate = new Intl.DateTimeFormat('en-CA', {
      year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Kolkata'
    }).formatToParts(new Date());
    const part = (name) => indiaDate.find((p) => p.type === name)?.value;
    return raw < `${part('year')}-${part('month')}-${part('day')}`;
  }
  return d.getTime() < Date.now();
}

export function eventUpcoming(event) {
  return (
    Boolean(validDate(event?.start_at || event?.date)) &&
    !isPast(event) &&
    !['cancelled', 'canceled', 'completed'].includes(text(event.status).toLowerCase())
  );
}

export function eventOpen(event) {
  if (!eventUpcoming(event) || text(event.status).toLowerCase() === 'closed') return false;
  // Timed events must honor the API's computed eligibility, including capacity.
  if (typeof event.registration_open === 'boolean' && !event.registration_open) return false;
  if (event.registration_until) {
    const deadline = validDate(event.registration_until);
    if (!deadline || deadline.getTime() <= Date.now()) return false;
  }
  return true;
}

export function shortText(value, n = 146) {
  const str = text(value);
  return str.length > n ? str.slice(0, n - 1).trimEnd() + '…' : str;
}

export function statusLabel(value) {
  return text(value)
    .replace(/[_-]/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function debounce(fn, delay = 180) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

export function getProgram(id) {
  return state.data.programs.find((p) => sameId(p.id, id) || p.slug === String(id));
}

export function findItem(list, id) {
  return list.find((i) => String(i.slug || '') === id || sameId(i.id, id));
}

export function imageMarkup(src, alt) {
  const safe = safeUrl(src);
  return safe
    ? `<img loading="lazy" decoding="async" src="${esc(safe)}" alt="${esc(alt || '')}" data-fallback-image>`
    : '';
}

export function cardImage(item, label = 'Image pending approval', color = '#3a5841') {
  const src = item?.image_url || item?.photo_url || item?.url;
  const image = imageMarkup(src, item?.image_alt || item?.alt || displayTitle(item));
  return `<div class="card-image ${image ? '' : 'placeholder-image'}"${
    image ? '' : ` style="--card-color:${color}"`
  }>${image || `<span class="placeholder-label">${esc(label)}</span>`}</div>`;
}

export function conceptImage(file, description) {
  return `<div class="card-image concept-image">${imageMarkup(
    '/media/' + file,
    'Illustrative concept: ' + description
  )}<span class="concept-label">${esc(t('common.illustrative', 'Illustrative image'))}</span></div>`;
}

export function programImage(program, color = '#3a5841') {
  const approved = safeUrl(program?.image_url || program?.url);
  if (approved) return cardImage(program, 'Program photograph pending', color);
  const concept = programConcepts[program?.slug];
  return concept ? conceptImage(...concept) : cardImage(program, 'Program photograph pending', color);
}

export function communityImage() {
  return `<div class="community-visual">${conceptImage(
    'community-volunteers.jpg',
    'Adult volunteers discussing community work outdoors'
  )}</div>`;
}

export function empty(title, description, link = '', cta = '') {
  return `<div class="empty"><h3>${esc(title)}</h3>${description ? `<p>${esc(description)}</p>` : ''}${
    link && cta
      ? `<a class="btn secondary" href="${esc(link)}">${esc(cta)} <span aria-hidden="true">↗</span></a>`
      : ''
  }</div>`;
}

export function heading(title, intro = '', action = '', href = '') {
  return `<div class="section-heading"><h2>${esc(title)}</h2>${
    action && href
      ? `<a class="text-link" href="${esc(href)}">${esc(action)} <span aria-hidden="true">↗</span></a>`
      : intro
      ? `<p class="intro">${esc(intro)}</p>`
      : ''
  }</div>`;
}

export function section(body, extra = '') {
  return `<section class="section ${extra}"><div class="shell">${body}</div></section>`;
}

export function banner(title, description = '', label = title, parent = '') {
  return `<section class="page-banner"><div class="shell"><div class="page-breadcrumb"><a href="#/">${esc(
    t('common.home', 'Home')
  )}</a><span aria-hidden="true">/</span>${
    parent ? `${parent}<span aria-hidden="true">/</span>` : ''
  }<span>${esc(label)}</span></div><h1>${esc(title)}</h1>${
    description ? `<p>${esc(description)}</p>` : ''
  }</div></section>`;
}

export function metaMarkup(meta) {
  return meta.length
    ? `<div class="small-info">${meta
        .map(([label, val]) => `<p><strong>${esc(label)}</strong>${esc(val)}</p>`)
        .join('')}</div>`
    : '';
}

export function instagramPanel() {
  const profile =
    instagramUrl(state.data.settings.instagramUrl, 'profile') ||
    instagramUrl(defaultSettings.instagramUrl, 'profile');
  const reel =
    instagramUrl(state.data.settings.instagramReelUrl, 'reel') ||
    instagramUrl(defaultSettings.instagramReelUrl, 'reel');
  if (!profile && !reel) return '';
  return `<div class="instagram-panel"><div><p class="eyebrow">${esc(
    t('instagram.eyebrow', 'Instagram')
  )}</p><h3>${esc(t('instagram.title', 'Connect with the foundation.'))}</h3><p>${esc(
    t(
      'instagram.desc',
      'Explore the profile or watch the reel on Instagram. Both links open in a new tab.'
    )
  )}</p></div><div class="instagram-actions">${
    reel
      ? `<a class="btn primary" href="${esc(
          reel
        )}" target="_blank" rel="noopener noreferrer" aria-label="Watch the supplied reel on Instagram (opens a new tab)">${esc(
          t('instagram.watchReel', 'Watch the reel')
        )} <span aria-hidden="true">&#8599;</span></a>`
      : ''
  }${
    profile
      ? `<a class="btn secondary" href="${esc(
          profile
        )}" target="_blank" rel="noopener noreferrer" aria-label="View the foundation's Instagram profile (opens a new tab)">${esc(
          t('instagram.viewProfile', 'View profile')
        )} <span aria-hidden="true">&#8599;</span></a>`
      : ''
  }</div></div>`;
}

export function contactDetails() {
  const s = state.data.settings;
  const email = text(s.email);
  const phone = text(s.phone);
  const address = text(s.address);
  const links = [];
  if (email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    links.push(
      `<p><strong>${esc(t('common.email', 'Email'))}</strong><br><a href="mailto:${esc(
        email
      )}">${esc(email)}</a></p>`
    );
  }
  if (phone) {
    links.push(
      `<p><strong>${esc(t('common.phone', 'Phone'))}</strong><br><a href="tel:${esc(
        phone.replace(/[^+\d]/g, '')
      )}">${esc(phone)}</a></p>`
    );
  }
  if (address) {
    links.push(`<p><strong>${esc(t('common.address', 'Address'))}</strong><br>${esc(address)}</p>`);
  }
  return links.length ? `<div class="contact-details">${links.join('')}</div>` : '';
}

let toastTimer = null;

/**
 * Show an accessible status toast notification at the bottom of the viewport.
 */
export function showToast(message, isError = false) {
  if (typeof document === 'undefined') return;
  const toast = document.getElementById('toast');
  if (!toast) return;
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.classList.toggle('error', Boolean(isError));
  toast.hidden = false;
  toast.classList.add('visible');
  toastTimer = setTimeout(() => {
    toast.classList.remove('visible');
    toast.hidden = true;
  }, 5500);
}
