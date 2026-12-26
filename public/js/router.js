/**
 * Hash-based SPA router, metadata updater, hero image lifecycle, and footer hydration.
 */

import { applyStaticTranslations } from './i18n.js';
import { defaultSettings, enquiryTypes, state } from './state.js';
import { $, $$, esc, findItem, instagramUrl, safeUrl, shortText, text } from './utils.js';
import { bindContentFilters, detailPage, gallery, listPage } from './views/content.js';
import { bindDonateCalculator, donate } from './views/donate.js';
import { home } from './views/home.js';
import { programDetail, programs } from './views/programs.js';
import { bindRescueFilters, rescue } from './views/rescue.js';
import {
  about,
  apply,
  contact,
  getInvolved,
  impact,
  notFound,
  policy,
  register,
  reports
} from './views/static.js';

export function route() {
  const raw = location.hash.startsWith('#/') ? location.hash.slice(1) : '/';
  const [path, query = ''] = raw.split('?');
  let segments = [];
  try {
    segments = path.split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    return { segments: ['404'], params: new URLSearchParams() };
  }
  return { segments, params: new URLSearchParams(query) };
}

export function updatePageMetadata(first, title) {
  const main = $('#main');
  const name = state.data.settings.name || defaultSettings.name;
  const desc = first
    ? text(main?.querySelector('.page-banner p')?.textContent || main?.querySelector('h1')?.textContent)
    : 'Explore the foundation and its focus areas: animal welfare, women empowerment, skill development, sports and environmental responsibility.';
  document.title = first ? `${title || 'JPF'} | ${name}` : name;
  $('meta[name=description]')?.setAttribute('content', shortText(desc, 160));
  $('meta[property="og:title"]')?.setAttribute('content', document.title);
  $('meta[property="og:description"]')?.setAttribute('content', shortText(desc, 160));
  $('meta[property="og:site_name"]')?.setAttribute('content', name);
}

export function bindHero() {
  const image = $('#heroImage');
  if (!image) return;
  const art = $('#heroArt');
  const caption = $('#heroCaption');

  const show = () => {
    if (image.naturalWidth < 1) return;
    image.hidden = false;
    art?.classList.add('with-media');
    if (image.hasAttribute('data-concept-image') && caption) {
      caption.innerHTML =
        '<strong>Illustrative concept photograph</strong><span>Not a photograph of JPF activity.</span>';
    }
  };

  const fail = () => {
    if (!image.hasAttribute('data-concept-image')) {
      image.setAttribute('data-concept-image', '');
      image.alt = 'Illustrative planting volunteers; not a photograph of JPF activity';
      if (caption) {
        caption.innerHTML =
          '<strong>Illustrative concept photograph</strong><span>Not a photograph of JPF activity.</span>';
      }
      image.src = '/public-hero.jpg';
      return;
    }
    image.remove();
    art?.classList.remove('with-media');
    if (caption) {
      caption.innerHTML =
        '<strong>Jeevni Parivar Foundation</strong><span>Field photograph not yet available.</span>';
    }
  };

  image.addEventListener('load', show);
  image.addEventListener('error', fail);
  if (image.complete) {
    if (image.naturalWidth) show();
    else fail();
  }
}

export function updateFooter() {
  const s = state.data.settings;
  const logo = safeUrl(s.logo_url);

  document.querySelectorAll('.brand').forEach((brand) => {
    const mark = brand.querySelector('.brand-mark');
    const previous = brand.querySelector('.brand-logo');
    if (previous) previous.remove();
    if (mark) mark.hidden = false;
    if (!logo || !mark) return;

    const image = document.createElement('img');
    image.className = 'brand-logo';
    image.alt = '';
    image.hidden = true;
    image.onload = () => {
      image.hidden = false;
      mark.hidden = true;
    };
    image.onerror = () => {
      image.remove();
      mark.hidden = false;
    };
    image.src = logo;
    brand.insertBefore(image, mark);
  });

  const contactEl = $('#footerContact');
  if (contactEl) {
    let html = '';
    if (s.email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s.email)) {
      html += `<a href="mailto:${esc(s.email)}">${esc(s.email)}</a>`;
    }
    if (s.phone) {
      html += `<a href="tel:${esc(String(s.phone).replace(/[^+\d]/g, ''))}">${esc(s.phone)}</a>`;
    }
    contactEl.innerHTML = html;
  }

  const tagline = $('#footerTagline');
  if (tagline) tagline.textContent = s.tagline || defaultSettings.tagline;

  const instagram =
    instagramUrl(s.instagramUrl, 'profile') ||
    instagramUrl(defaultSettings.instagramUrl, 'profile');
  const igEl = $('#footerInstagram');
  if (igEl) {
    igEl.innerHTML = instagram
      ? `<a href="${esc(instagram)}" target="_blank" rel="noopener noreferrer">Instagram ↗</a>`
      : '';
  }
}

export function render({ scroll = false } = {}) {
  const main = $('#main');
  if (!main) return;

  const { segments: s, params } = route();
  const first = s[0] || '';
  const id = s[1];
  let html = '';

  switch (first) {
    case '':
      html = home();
      break;
    case 'about':
      html = about();
      break;
    case 'programs':
      html = id
        ? findItem(state.data.programs, id)
          ? programDetail(findItem(state.data.programs, id))
          : notFound()
        : programs();
      break;
    case 'rescue':
      html = rescue();
      break;
    case 'projects':
    case 'events':
    case 'stories':
      html = id
        ? findItem(state.data[first], id)
          ? detailPage(findItem(state.data[first], id), first)
          : notFound()
        : listPage(first);
      break;
    case 'gallery':
      html = gallery();
      break;
    case 'impact':
      html = impact();
      break;
    case 'reports':
      html = reports();
      break;
    case 'get-involved':
      html = getInvolved();
      break;
    case 'apply':
      html = apply(id, params);
      break;
    case 'register':
      html = register(findItem(state.data.events, id));
      break;
    case 'partnerships':
      html = contact('csr');
      break;
    case 'contact':
      html = contact(
        enquiryTypes.some(([key]) => key === params.get('type')) ? params.get('type') : 'general'
      );
      break;
    case 'donate':
      html = donate();
      break;
    case 'policies':
      html = policy(id);
      break;
    default:
      html = notFound();
  }

  main.innerHTML =
    (!state.connected && state.loadFinished
      ? '<div class="offline-banner" role="status">Connection to the content service is unavailable. Published content may be incomplete.</div>'
      : '') + html;
  main.setAttribute('aria-busy', 'false');

  const title = main.querySelector('h1')?.textContent?.trim();
  updatePageMetadata(first, title);

  $$('#primaryNav a').forEach((a) =>
    a.dataset.nav === first
      ? a.setAttribute('aria-current', 'page')
      : a.removeAttribute('aria-current')
  );

  bindContentFilters(first, id);
  if (first === 'rescue') bindRescueFilters();
  if (first === 'donate' || first === 'impact') bindDonateCalculator();
  bindHero();
  updateFooter();
  applyStaticTranslations();

  if (scroll) {
    window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
  }
}
