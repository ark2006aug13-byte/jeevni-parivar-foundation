/**
 * Content listing, detail, and gallery views with debounced search and filter bindings.
 */

import { t } from '../i18n.js';
import { state } from '../state.js';
import {
  $,
  $$,
  banner,
  cardImage,
  debounce,
  displayTitle,
  empty,
  esc,
  eventOpen,
  eventUpcoming,
  formatDate,
  formatEventDate,
  getProgram,
  heading,
  hrefPage,
  idOf,
  instagramPanel,
  isPast,
  metaMarkup,
  sameId,
  section,
  statusLabel,
  text
} from '../utils.js';
import { cards, galleryCards } from './home.js';

export function listPage(kind) {
  const labels = {
    projects: [
      t('list.projectsTitle', 'Projects'),
      t('list.projectsDesc', 'Explore work published by the foundation.'),
      t('list.searchProjects', 'Search projects…'),
      t('list.noProjects', 'No projects published yet')
    ],
    events: [
      t('list.eventsTitle', 'Events'),
      t('list.eventsDesc', 'Find opportunities to participate and see previous activities.'),
      t('list.searchEvents', 'Search events…'),
      t('list.noEvents', 'No events published yet')
    ],
    stories: [
      t('list.storiesTitle', 'Stories of change'),
      t('list.storiesDesc', 'Updates and stories from the foundation.'),
      t('list.searchStories', 'Search stories…'),
      t('list.noStories', 'No stories published yet')
    ]
  };
  const [title, desc, searchPh, emptyTitle] = labels[kind];
  const typeFilter =
    kind === 'events'
      ? `<label class="sr-only" for="eventFilter">Event timing</label><select id="eventFilter"><option value="all">${esc(
          t('list.allEvents', 'All events')
        )}</option><option value="upcoming">${esc(
          t('list.upcomingOngoing', 'Upcoming & ongoing')
        )}</option><option value="past">${esc(t('list.past', 'Past'))}</option></select>`
      : '';
  const programFilter =
    kind !== 'stories'
      ? `<label class="sr-only" for="contentProgram">${esc(
          t('common.focusArea', 'Focus area')
        )}</label><select id="contentProgram"><option value="all">${esc(
          t('list.allFocusAreas', 'All focus areas')
        )}</option>${state.data.programs
          .map((p) => `<option value="${esc(idOf(p))}">${esc(displayTitle(p))}</option>`)
          .join('')}</select>`
      : '';

  return (
    banner(title, desc) +
    section(
      `<div class="list-tools"><label class="sr-only" for="contentSearch">${esc(
        searchPh
      )}</label><input id="contentSearch" type="search" placeholder="${esc(
        searchPh
      )}" autocomplete="off">${programFilter}${typeFilter}<p id="resultSummary" class="result-summary" role="status"></p></div><div id="contentResults">${
        state.data[kind].length
          ? cards(state.data[kind], kind)
          : empty(emptyTitle, t('list.approvedWait', 'Approved updates will appear here.'))
      }</div>`
    )
  );
}

export function detailPage(item, kind) {
  const headingText = displayTitle(item);
  const program = getProgram(item.program_id);
  const meta = [];
  if (program) meta.push([t('common.focusArea', 'Focus area'), displayTitle(program)]);
  const date = kind === 'events' ? formatEventDate(item) : formatDate(item.date);
  if (date) meta.push([t('common.date', 'Date'), date]);
  if (item.location) meta.push([t('common.location', 'Location'), item.location]);
  if (kind === 'events' && item.capacity !== undefined && item.capacity !== null && item.capacity !== '') {
    meta.push([t('common.capacity', 'Capacity'), item.capacity]);
  }
  if (item.status) meta.push([t('common.status', 'Status'), statusLabel(item.status)]);

  const related = program
    ? state.data.projects
        .filter((p) => sameId(p.program_id, program.id) && !sameId(p.id, item.id))
        .slice(0, 3)
    : [];

  let aside = '';
  if (kind === 'events') {
    const closed = !eventOpen(item);
    aside = `<aside class="detail-aside"><h3>${esc(
      t('detail.eventInfo', 'Event information')
    )}</h3>${meta.length ? metaMarkup(meta) : ''}${
      closed
        ? `<div class="notice">${esc(
            t('detail.regClosedNotice', 'Registrations are closed for this event.')
          )}</div>`
        : `<a class="btn primary" href="#/register/${encodeURIComponent(
            idOf(item)
          )}">${esc(t('detail.regBtn', 'Register for this event'))} ↗</a>`
    }</aside>`;
  } else {
    aside = `<aside class="detail-aside"><h3>${esc(
      kind === 'projects'
        ? t('detail.projectInfo', 'Project information')
        : t('detail.getInvolved', 'Get involved')
    )}</h3>${metaMarkup(meta)}<p>${esc(
      t('detail.discoverOpp', 'Discover opportunities to contribute to our mission.')
    )}</p><a class="btn primary" href="#/get-involved">${esc(
      t('detail.getInvolved', 'Get involved')
    )} ↗</a>${
      program
        ? `<a class="text-link" href="${hrefPage('programs', program)}">${esc(
            t('detail.explore', 'Explore')
          )} ${esc(displayTitle(program))} ↗</a>`
        : ''
    }</aside>`;
  }

  const parentLabel =
    kind === 'events'
      ? t('list.eventsTitle', 'Events')
      : kind === 'stories'
      ? t('list.storiesTitle', 'Stories')
      : t('list.projectsTitle', 'Projects');

  return (
    banner(
      headingText,
      text(item.summary),
      headingText,
      `<a href="#/${kind}">${esc(parentLabel)}</a>`
    ) +
    section(
      `<div class="detail-grid"><article class="detail-body"><div class="detail-image">${cardImage(
        item,
        t('common.photoPending', 'Activity photo pending approval')
      )}</div><h2>${esc(
        kind === 'events'
          ? t('detail.aboutEvent', 'About the event')
          : kind === 'stories'
          ? t('detail.theStory', 'The story')
          : t('detail.aboutProject', 'About the project')
      )}</h2><p class="richtext">${esc(
        item.body || item.summary || t('programs.moreSoon', 'More information will be published once approved.')
      )}</p></article>${aside}</div>`
    ) +
    (related.length
      ? section(`${heading(t('detail.moreArea', 'More from this focus area'))}${cards(related, 'projects')}`, 'soft')
      : '')
  );
}

export function gallery() {
  return (
    banner(
      t('gallery.title', 'Photo & video gallery'),
      t('gallery.desc', 'Approved field photographs and activity videos from the foundation.')
    ) +
    section(
      `<div class="filters" id="galleryFilters" role="group" aria-label="Filter by focus area"><button class="chip" type="button" data-program="all" aria-pressed="true">${esc(
        t('list.allFocusAreas', 'All focus areas')
      )}</button>${state.data.programs
        .map(
          (p) =>
            `<button class="chip" type="button" data-program="${esc(
              idOf(p)
            )}" aria-pressed="false">${esc(displayTitle(p))}</button>`
        )
        .join(
          ''
        )}</div><div class="filters" id="mediaTypeFilters" role="group" aria-label="Filter media type"><button class="chip" type="button" data-type="all" aria-pressed="true">${esc(
        t('gallery.allMedia', 'All media')
      )}</button><button class="chip" type="button" data-type="image" aria-pressed="false">${esc(
        t('gallery.photos', 'Photos')
      )}</button><button class="chip" type="button" data-type="video" aria-pressed="false">${esc(
        t('gallery.videos', 'Videos')
      )}</button></div><p class="sr-only" id="galleryStatus" role="status"></p><div id="galleryResults">${galleryCards(
        state.data.media
      )}</div>${instagramPanel()}`
    )
  );
}

export function bindContentFilters(kind, id) {
  if (id) return;

  const input = $('#contentSearch');
  if (input && ['projects', 'events', 'stories'].includes(kind)) {
    const update = () => {
      const term = text(input.value).toLowerCase();
      const program = $('#contentProgram')?.value || 'all';
      const timing = $('#eventFilter')?.value || 'all';
      const filtered = state.data[kind].filter(
        (x) =>
          (!term ||
            [x.title, x.summary, x.body, x.location].join(' ').toLowerCase().includes(term)) &&
          (program === 'all' || sameId(x.program_id, program)) &&
          (timing === 'all' || (timing === 'past' ? isPast(x) : eventUpcoming(x)))
      );
      $('#contentResults').innerHTML = filtered.length
        ? cards(filtered, kind)
        : `<div class="empty-results"><h3>${esc(
            t('list.noMatch', 'No items match these filters.')
          )}</h3><p>${esc(
            t('list.tryDifferent', 'Try a different search or focus area.')
          )}</p></div>`;
      $('#resultSummary').textContent = `${filtered.length} ${kind}${
        filtered.length === 1 ? ' result' : ' results'
      }`;
    };

    input.addEventListener('input', debounce(update, 180));
    $('#contentProgram')?.addEventListener('change', update);
    $('#eventFilter')?.addEventListener('change', update);
    $('#resultSummary').textContent = `${state.data[kind].length} ${kind}`;
  }

  if (kind === 'gallery') {
    let program = 'all';
    let type = 'all';
    const update = () => {
      const filtered = state.data.media.filter(
        (m) =>
          (program === 'all' || sameId(m.program_id, program)) &&
          (type === 'all' ||
            (type === 'video'
              ? text(m.type).toLowerCase().includes('video')
              : !text(m.type).toLowerCase().includes('video')))
      );
      $('#galleryResults').innerHTML = galleryCards(filtered);
      $('#galleryStatus').textContent = `${filtered.length} media items`;
    };

    $('#galleryFilters')?.addEventListener('click', (e) => {
      const b = e.target.closest('[data-program]');
      if (!b) return;
      program = b.dataset.program;
      $$('#galleryFilters button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      update();
    });

    $('#mediaTypeFilters')?.addEventListener('click', (e) => {
      const b = e.target.closest('[data-type]');
      if (!b) return;
      type = b.dataset.type;
      $$('#mediaTypeFilters button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      update();
    });
  }
}
