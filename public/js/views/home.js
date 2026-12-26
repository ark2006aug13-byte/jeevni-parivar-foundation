/**
 * Homepage view and shared card/metric/role templates.
 */

import { enquiryForm } from '../forms.js';
import { t } from '../i18n.js';
import { defaultSettings, programColors, roles, state } from '../state.js';
import {
  cardImage,
  communityImage,
  contactDetails,
  displayTitle,
  empty,
  esc,
  eventOpen,
  formatDate,
  getProgram,
  heading,
  hrefPage,
  idOf,
  imageMarkup,
  instagramPanel,
  programImage,
  safeUrl,
  section,
  shortText,
  statusLabel,
  text,
  validDate
} from '../utils.js';

export function programCard(p, index = 0) {
  return `<article class="program-card">${programImage(
    p,
    programColors[index % programColors.length]
  )}<div class="card-copy"><h3><a class="card-title-link" href="${hrefPage('programs', p)}">${esc(
    displayTitle(p)
  )}</a></h3>${
    p.summary ? `<p>${esc(shortText(p.summary, 120))}</p>` : ''
  }<span class="card-arrow" aria-hidden="true">↗</span></div></article>`;
}

export function contentCard(item, kind) {
  const program = getProgram(item.program_id);
  const meta = [
    program ? displayTitle(program) : '',
    formatDate(item.date),
    item.location,
    item.status ? statusLabel(item.status) : ''
  ]
    .filter(Boolean)
    .map(esc)
    .join(' · ');

  return `<article class="content-card">${cardImage(
    item,
    'Photo pending approval'
  )}<div class="card-copy">${meta ? `<div class="meta">${meta}</div>` : ''}<h3><a class="card-title-link" href="${hrefPage(
    kind,
    item
  )}">${esc(displayTitle(item))}</a></h3>${
    item.summary || item.body ? `<p>${esc(shortText(item.summary || item.body))}</p>` : ''
  }<span class="text-link" aria-hidden="true">View ${
    kind === 'stories' ? 'story' : kind === 'events' ? 'event' : 'project'
  } ↗</span></div></article>`;
}

export function cards(items, kind) {
  return `<div class="content-grid">${items.map((i) => contentCard(i, kind)).join('')}</div>`;
}

export function roleCards() {
  return `<div class="involved-grid">${Object.entries(roles)
    .map(
      ([key, r]) =>
        `<article class="role-card"><span class="role-symbol" aria-hidden="true">${r.icon}</span><h3>${esc(
          r.heading
        )}</h3><p>${esc(r.description)}</p><a class="btn secondary" href="#/apply/${key}">${esc(
          r.button
        )} <span aria-hidden="true">↗</span></a></article>`
    )
    .join('')}</div>`;
}

export function impactMetrics() {
  const metrics = state.data.metrics;
  return metrics.length
    ? `<div class="metric-grid">${metrics
        .map(
          (m) =>
            `<article class="metric"><strong>${esc(m.value)}${
              m.unit ? ` <span class="metric-unit">${esc(m.unit)}</span>` : ''
            }</strong><h3>${esc(m.label || m.title)}</h3>${
              m.period ? `<p>${esc(m.period)}</p>` : ''
            }${
              m.source ? `<p class="metric-source">Source: ${esc(m.source)}</p>` : ''
            }</article>`
        )
        .join('')}</div>`
    : empty(
        'Impact reports are being prepared',
        'Published results, reporting periods and supporting evidence will appear here when approved.',
        '#/reports',
        'Explore reports'
      );
}

export function docsList() {
  const documents = state.data.documents.filter((d) => safeUrl(d.url));
  return documents.length
    ? `<div class="reports-list">${documents
        .map(
          (d) =>
            `<article class="report-file"><div><h3>${esc(displayTitle(d))}</h3>${
              d.description ? `<p>${esc(d.description)}</p>` : ''
            }</div><a class="btn secondary" href="${esc(
              safeUrl(d.url)
            )}" target="_blank" rel="noopener noreferrer">Open document ↗</a></article>`
        )
        .join('')}</div>`
    : empty(
        'No reports published yet',
        'Approved documents and annual reports will be made available here.'
      );
}

export function galleryCards(items) {
  const safe = items.filter((m) => safeUrl(m.url));
  return safe.length
    ? `<div class="gallery-grid">${safe
        .map(
          (m) =>
            `<button class="gallery-item" type="button" data-media-id="${esc(
              idOf(m)
            )}" aria-label="View ${esc(
              displayTitle(m) || 'gallery item'
            )}"><div class="media-file">${
              text(m.type).toLowerCase().includes('video')
                ? `<video preload="metadata" aria-hidden="true" muted src="${esc(
                    safeUrl(m.url)
                  )}"></video>`
                : imageMarkup(m.url, m.alt || displayTitle(m))
            }</div><div class="gallery-copy"><span><strong>${esc(
              displayTitle(m) || 'Gallery item'
            )}</strong><span class="media-type">${
              text(m.type).toLowerCase().includes('video') ? 'Video' : 'Photo'
            }</span></span><span class="card-arrow" aria-hidden="true">↗</span></div></button>`
        )
        .join('')}</div>`
    : empty('No media available yet', 'Approved photos and videos will appear here.');
}

export function home() {
  const d = state.data;
  const approvedHero =
    safeUrl(d.settings.hero_image || d.settings.heroImage) ||
    safeUrl(d.projects.find((x) => x.image_url)?.image_url);
  const heroLabel = approvedHero
    ? 'Foundation project photograph'
    : 'Illustrative concept photo — replace with approved JPF image';
  const heroFile = approvedHero || '/public-hero.jpg';
  const latestProjects = d.projects.slice(0, 3);
  const latestEvents = d.events
    .filter(eventOpen)
    .sort((a, b) => validDate(a.date) - validDate(b.date))
    .slice(0, 3);
  const gallery = d.media.slice(0, 3);
  const mission = text(d.settings.mission);
  const aboutContent =
    mission ||
    'Our areas of focus are animal welfare, women empowerment, skills, sports and a cleaner environment.';

  return (
    `<section class="hero"><div class="shell hero-grid"><div class="hero-copy"><p class="eyebrow">${esc(
      d.settings.tagline || defaultSettings.tagline
    )}</p><h1>${esc(t('hero.titlePrefix', 'Together, we create'))} <em>${esc(
      t('hero.titleAccent', 'a better tomorrow.')
    )}</em></h1><p class="hero-description">${esc(
      t(
        'hero.description',
        'Compassion, opportunity and community action across animal welfare, women empowerment, skill development, sports and the environment.'
      )
    )}</p><div class="btn-row"><a class="btn primary" href="#/programs">${esc(
      t('hero.exploreWork', 'Explore our work')
    )} <span aria-hidden="true">↗</span></a><a class="btn secondary" href="#/get-involved">${esc(
      t('hero.joinMission', 'Join our mission')
    )}</a></div></div><div class="hero-art with-media" id="heroArt"><span aria-hidden="true">JPF</span><img id="heroImage" src="${esc(
      heroFile
    )}" fetchpriority="high" decoding="async" alt="${
      approvedHero
        ? esc(d.settings.hero_alt || 'Foundation project photograph')
        : 'Illustrative volunteer plantation photograph'
    }" ${
      approvedHero ? '' : 'data-concept-image'
    }><div class="media-caption" id="heroCaption"><strong>${
      approvedHero ? 'Foundation in action' : 'Illustrative concept photograph'
    }</strong><span>${esc(
      approvedHero ? heroLabel : 'Not a photograph of JPF activity.'
    )}</span></div></div></div></section>` +
    section(
      `${heading(
        t('home.programsTitle', 'Five ways to create change.'),
        t('home.programsIntro', 'Explore our five core areas of focus.')
      )}<div class="program-grid">${d.programs.map(programCard).join('')}</div>`
    ) +
    section(
      `<div class="split"><div class="copy"><p class="eyebrow">${esc(
        t('home.aboutEyebrow', 'About the foundation')
      )}</p><h2>${esc(
        t('home.aboutTitle', 'Compassion. Dignity. Opportunity. Action.')
      )}</h2><p>${esc(
        shortText(aboutContent, 420)
      )}</p><a class="btn dark align-start-btn" href="#/about">${esc(
        t('home.aboutCta', 'About us')
      )} ↗</a></div>${communityImage()}</div>`,
      'soft'
    ) +
    section(
      `${heading(
        t('home.projectsTitle', 'Work on the ground.'),
        '',
        t('home.projectsCta', 'View all projects'),
        '#/projects'
      )}${
        latestProjects.length
          ? cards(latestProjects, 'projects')
          : empty(
              'Projects are being prepared for publication',
              'Approved project stories, activity dates and photographs will be added as they are available.',
              '#/programs',
              'Explore our focus areas'
            )
      }`
    ) +
    section(
      `${heading(
        t('home.impactTitle', 'Impact, backed by evidence.'),
        '',
        t('home.impactCta', 'View impact'),
        '#/impact'
      )}${impactMetrics()}`,
      'soft'
    ) +
    section(
      `${heading(
        t('home.galleryTitle', 'Moments that matter.'),
        '',
        t('home.galleryCta', 'View gallery'),
        '#/gallery'
      )}${gallery.length ? galleryCards(gallery) : ''}${
        instagramPanel() ||
        (!gallery.length
          ? empty(
              'Photo & video gallery',
              'Reviewed original photographs and videos will appear here.',
              '#/gallery',
              'Explore gallery'
            )
          : '')
      }`
    ) +
    section(
      `${heading(
        t('home.eventsTitle', 'Meet us in the community.'),
        '',
        t('home.eventsCta', 'All events'),
        '#/events'
      )}${
        latestEvents.length
          ? cards(latestEvents, 'events')
          : empty('Upcoming events', 'No upcoming events have been published yet.')
      }`,
      'soft'
    ) +
    section(
      `${heading(
        t('home.involvedTitle', 'Be a part of the change.'),
        t('home.involvedIntro', 'Give your time, knowledge or expertise.')
      )}${roleCards()}`
    ) +
    section(
      `<div class="cta-band"><div><h2>${esc(
        t('home.partnerTitle', 'Partner with us to create meaningful impact.')
      )}</h2><p>${esc(
        t(
          'home.partnerDesc',
          'We welcome enquiries from institutions, businesses and community organisations.'
        )
      )}</p></div><a class="btn dark" href="#/partnerships">${esc(
        t('home.partnerCta', 'CSR & partnership enquiries')
      )} ↗</a></div>`,
      'compact'
    ) +
    section(
      `<div class="split align-start"><div class="copy"><h2>${esc(
        t('home.contactTitle', 'Let’s start a conversation.')
      )}</h2><p>${esc(
        t(
          'home.contactDesc',
          'Contact us to learn more about participation, projects and partnerships.'
        )
      )}</p>${contactDetails()}</div>${enquiryForm('general')}</div>`,
      'soft'
    )
  );
}
