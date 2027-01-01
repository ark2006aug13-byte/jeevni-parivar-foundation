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
  eventUpcoming,
  formatDate,
  formatEventDate,
  formatEventDateTime,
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
    kind === 'events' ? formatEventDate(item) : formatDate(item.date),
    item.location,
    item.status ? statusLabel(item.status) : ''
  ]
    .filter(Boolean)
    .map(esc)
    .join(' · ');

  const viewLabel =
    kind === 'stories'
      ? t('common.viewStory', 'View story')
      : kind === 'events'
      ? t('common.viewEvent', 'View event')
      : t('common.viewProject', 'View project');

  return `<article class="content-card">${cardImage(
    item,
    t('common.photoPending', 'Photo pending approval')
  )}<div class="card-copy">${meta ? `<div class="meta">${meta}</div>` : ''}<h3><a class="card-title-link" href="${hrefPage(
    kind,
    item
  )}">${esc(displayTitle(item))}</a></h3>${
    item.summary || item.body ? `<p>${esc(shortText(item.summary || item.body))}</p>` : ''
  }<span class="text-link" aria-hidden="true">${esc(viewLabel)} ↗</span></div></article>`;
}

export function cards(items, kind) {
  return `<div class="content-grid">${items.map((i) => contentCard(i, kind)).join('')}</div>`;
}

export function roleCards() {
  return `<div class="involved-grid">${Object.entries(roles)
    .map(
      ([key, r]) =>
        `<article class="role-card"><span class="role-symbol" aria-hidden="true">${r.icon}</span><h3>${esc(
          t(`roles.${key}.heading`, r.heading)
        )}</h3><p>${esc(t(`roles.${key}.description`, r.description))}</p><a class="btn secondary" href="#/apply/${key}">${esc(
          t(`roles.${key}.button`, r.button)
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
              m.source ? `<p class="metric-source">${esc(t('common.source', 'Source'))}: ${esc(m.source)}</p>` : ''
            }</article>`
        )
        .join('')}</div>`
    : empty(
        t('impact.emptyTitle', 'Impact reports are being prepared'),
        t('impact.emptyDesc', 'Published results, reporting periods and supporting evidence will appear here when approved.'),
        '#/reports',
        t('impact.emptyCta', 'Explore reports')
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
            )}" target="_blank" rel="noopener noreferrer">${esc(
              t('common.openDoc', 'Open document')
            )} ↗</a></article>`
        )
        .join('')}</div>`
    : empty(
        t('reports.emptyTitle', 'No reports published yet'),
        t('reports.emptyDesc', 'Approved documents and annual reports will be made available here.')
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
              displayTitle(m) || t('common.galleryItem', 'gallery item')
            )}"><div class="media-file">${
              text(m.type).toLowerCase().includes('video')
                ? `<video preload="metadata" aria-hidden="true" muted src="${esc(
                    safeUrl(m.url)
                  )}"></video>`
                : imageMarkup(m.url, m.alt || displayTitle(m))
            }</div><div class="gallery-copy"><span><strong>${esc(
              displayTitle(m) || t('common.galleryItem', 'Gallery item')
            )}</strong><span class="media-type">${esc(
              text(m.type).toLowerCase().includes('video')
                ? t('common.video', 'Video')
                : t('common.photo', 'Photo')
            )}</span></span><span class="card-arrow" aria-hidden="true">↗</span></div></button>`
        )
        .join('')}</div>`
    : empty(
        t('gallery.emptyTitle', 'No media available yet'),
        t('gallery.emptyDesc', 'Approved photos and videos will appear here.')
      );
}

/** A published, eligible event curated by the admin; no placeholder activity. */
export function featuredEvent(event) {
  if (!event || typeof event !== 'object' || event.enabled === false ||
      !['Upcoming', 'Ongoing'].includes(event.status_label)) return '';
  const start = validDate(event.start_at);
  const end = validDate(event.end_at);
  const id = (typeof event.id === 'string' || typeof event.id === 'number') && text(event.id);
  const image = typeof event.image_url === 'string' && safeUrl(event.image_url);
  const content = [event.title, event.summary, event.location, event.image_alt];
  if (!start || !end || start >= end || end.getTime() <= Date.now() || !id || !image ||
      !content.every((value) => typeof value === 'string' && text(value))) return '';
  const ongoing = start.getTime() <= Date.now();
  const label = ongoing ? t('featured.ongoing', 'Ongoing') : t('featured.upcoming', 'Upcoming');
  const matchingEvent = state.data.events.find((item) => idOf(item) === id);
  const canRegister = event.cta_mode === 'register' && (!matchingEvent || eventOpen(matchingEvent));
  const cta = event.cta_mode === 'details' || canRegister
    ? `<a class="btn primary" href="#/${canRegister ? 'register' : 'events'}/${encodeURIComponent(id)}">${esc(
        canRegister ? t('featured.register', 'Register for event') : t('featured.details', 'View event details')
      )}</a>`
    : '';
  return `<section class="featured-event-section section" aria-labelledby="featured-event-title"><div class="shell"><div class="featured-event"><div class="featured-event-photo">${imageMarkup(
    image, event.image_alt
  )}</div><div class="featured-event-copy"><div class="featured-event-heading"><p class="eyebrow">${esc(
    t('featured.label', 'Featured event')
  )}</p><span class="featured-event-status">${esc(label)}</span></div><h2 id="featured-event-title">${esc(event.title)}</h2><p class="featured-event-summary">${esc(
    event.summary
  )}</p><dl class="featured-event-meta"><div><dt>${esc(
    t('featured.starts', 'Starts')
  )}</dt><dd><time datetime="${esc(start.toISOString())}">${esc(formatEventDateTime(start))}</time></dd></div><div><dt>${esc(
    t('featured.ends', 'Ends')
  )}</dt><dd><time datetime="${esc(end.toISOString())}">${esc(formatEventDateTime(end))}</time></dd></div><div><dt>${esc(
    t('featured.location', 'Location')
  )}</dt><dd>${esc(event.location)}</dd></div></dl>${cta}</div></div></div></section>`;
}

export function home() {
  const d = state.data;
  // The CMS only exposes the active published version; drafts never reach this view.
  const cms = d.homepage;
  const approvedHero = cms ? (cms.hero_alt && /^\/uploads\/[a-f0-9-]+\.(?:jpg|png|gif|webp)$/i.test(cms.hero_image || '') ? safeUrl(cms.hero_image) : '') :
    safeUrl(d.settings.hero_image || d.settings.heroImage) ||
    safeUrl(d.projects.find((x) => x.image_url)?.image_url);
  const heroLabel = approvedHero
    ? t('hero.approvedSub', 'Foundation project photograph')
    : 'Illustrative concept photo — replace with approved JPF image';
  const heroFile = approvedHero || '/public-hero.jpg';
  const latestProjects = d.projects.slice(0, 3);
  const latestEvents = d.events
    .filter(eventUpcoming)
    .sort((a, b) => validDate(a.start_at || a.date) - validDate(b.start_at || b.date))
    .slice(0, 3);
  const gallery = d.media.slice(0, 3);
  const mission = text(cms ? cms.mission : d.settings.mission);
  const aboutContent =
    mission ||
    t(
      'home.aboutFallback',
      'Our areas of focus are animal welfare, women empowerment, skills, sports and a cleaner environment.'
    );

  return (
    `<section class="hero"><div class="shell hero-grid"><div class="hero-copy"><p class="eyebrow">${esc(
      cms ? cms.tagline : d.settings.tagline || defaultSettings.tagline
    )}</p><h1>${esc(cms ? cms.title_prefix : t('hero.titlePrefix', 'Together, we create'))} <em>${esc(
      cms ? cms.title_accent : t('hero.titleAccent', 'a better tomorrow.')
    )}</em></h1><p class="hero-description">${esc(
      cms ? cms.description : t(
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
        ? esc(cms ? cms.hero_alt : d.settings.hero_alt || t('hero.approvedAlt', 'Foundation project photograph'))
        : esc(t('hero.conceptAlt', 'Illustrative volunteer plantation photograph'))
    }" ${
      approvedHero ? '' : 'data-concept-image'
    }><div class="media-caption" id="heroCaption"><strong>${esc(
      approvedHero
        ? t('hero.approvedStrong', 'Foundation in action')
        : t('hero.conceptStrong', 'Illustrative concept photograph')
    )}</strong><span>${esc(
      approvedHero ? heroLabel : t('hero.conceptSub', 'Not a photograph of JPF activity.')
    )}</span></div></div></div></section>` +
    featuredEvent(d.featuredEvent) +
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
              t('home.projectsEmptyTitle', 'Projects are being prepared for publication'),
              t(
                'home.projectsEmptyDesc',
                'Approved project stories, activity dates and photographs will be added as they are available.'
              ),
              '#/programs',
              t('home.projectsEmptyCta', 'Explore our focus areas')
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
              t('home.galleryEmptyTitle', 'Photo & video gallery'),
              t('home.galleryEmptyDesc', 'Reviewed original photographs and videos will appear here.'),
              '#/gallery',
              t('home.galleryEmptyCta', 'Explore gallery')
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
          : empty(
              t('home.eventsEmptyTitle', 'Upcoming events'),
              t('home.eventsEmptyDesc', 'No upcoming events have been published yet.')
            )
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
