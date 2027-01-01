/**
 * Animal Rescue & Adoption view (#/rescue): emergency report form and filterable published rescue cases.
 */

import { field, formEnd, textarea } from '../forms.js';
import { t } from '../i18n.js';
import { state } from '../state.js';
import {
  $,
  banner,
  cardImage,
  debounce,
  empty,
  esc,
  formatDate,
  heading,
  section,
  statusLabel,
  text
} from '../utils.js';

const URGENCY_OPTIONS = [
  ['medium', 'Medium — Needs attention today'],
  ['high', 'High — Injured or immobile'],
  ['critical', 'Critical — Life-threatening emergency'],
  ['low', 'Low — Stray feeding / non-urgent check']
];

const STATUS_FILTERS = [
  ['all', 'All statuses'],
  ['reported', 'Reported'],
  ['triaged', 'Triaged'],
  ['in_care', 'In care'],
  ['rescued', 'Rescued'],
  ['rehabilitated', 'Rehabilitated'],
  ['released', 'Released'],
  ['closed', 'Closed'],
  ['archived', 'Archived']
];

function rescueForm() {
  return `<form class="form" data-form="rescue"><h3>${esc(
    t('rescue.formTitle', 'Report an animal in distress')
  )}</h3>${field(t('form.name', 'Your name'), 'reporter_name', { autocomplete: 'name' })}<div class="form-row">${field(
    t('form.phone', 'Phone number'),
    'reporter_phone',
    {
      type: 'tel',
      required: false,
      autocomplete: 'tel',
      max: 35,
      placeholder: t('rescue.phoneOrEmail', 'Phone or email required')
    }
  )}${field(t('form.email', 'Email address'), 'reporter_email', {
    type: 'email',
    required: false,
    autocomplete: 'email',
    max: 180
  })}</div><div class="form-row">${field(t('rescue.species', 'Species'), 'species', {
    max: 120,
    placeholder: t('rescue.speciesPh', 'e.g. Dog, Cat, Cow, Bird')
  })}<label>${esc(t('rescue.urgency', 'Urgency'))}<select name="urgency" required>${URGENCY_OPTIONS.map(
    ([val, label]) => `<option value="${val}">${esc(t(`rescue.urgency.${val}`, label))}</option>`
  ).join('')}</select></label></div>${field(
    t('rescue.location', 'Exact location / landmark'),
    'location',
    {
      max: 300,
      placeholder: t('rescue.locationPh', 'Street, neighbourhood, city or pin code')
    }
  )}${textarea(
    t('rescue.condition', 'Condition summary'),
    'condition_summary',
    t(
      'rescue.conditionPh',
      'Describe visible injuries, behaviour, and whether the animal is in a safe spot.'
    )
  )}<label>${esc(
    t('rescue.photoLabel', 'Photo of the animal (PNG, JPEG, WebP, max 5 MB)')
  )} <span class="field-note">${esc(
    t('common.optional', 'Optional')
  )}</span><input type="file" name="photo" accept="image/png,image/jpeg,image/webp"></label>${formEnd(
    t('rescue.submit', 'Submit rescue report')
  )}</form>`;
}

export function rescueCaseCard(item) {
  const urgency = text(item.urgency || 'medium').toLowerCase();
  const status = text(item.status || 'reported').toLowerCase();
  const code = text(item.case_code) || 'CASE';
  const species = text(item.species) || 'Animal';
  const location = text(item.location);
  const summary = text(item.condition_summary || item.summary);
  const dateText = formatDate(item.created_at);

  return `<article class="content-card rescue-card">${cardImage(
    { ...item, title: `${species} — ${location}` },
    'Rescue case update'
  )}<div class="card-copy"><div class="badge-row"><span class="badge badge-code">${esc(
    code
  )}</span><span class="badge badge-urgency badge-urgency-${esc(urgency)}">${esc(
    t(`rescue.urgencyFilter.${urgency}`, statusLabel(urgency))
  )}</span><span class="badge badge-status badge-status-${esc(status)}">${esc(
    t(`rescue.filter.${status}`, statusLabel(status))
  )}</span></div><h3>${esc(species)}${location ? ` · ${esc(location)}` : ''}</h3>${
    summary ? `<p>${esc(summary)}</p>` : ''
  }${
    dateText
      ? `<div class="meta">${esc(t('rescue.reportedOn', 'Reported'))} ${esc(dateText)}</div>`
      : ''
  }</div></article>`;
}

export function rescueCasesGrid(cases) {
  return cases.length
    ? `<div class="content-grid rescue-grid">${cases.map(rescueCaseCard).join('')}</div>`
    : empty(
        t('rescue.noCasesTitle', 'No published rescue cases yet'),
        t(
          'rescue.noCasesDesc',
          'Verified rescue, treatment, foster and adoption updates will appear here once published by our team.'
        )
      );
}

export function rescue() {
  const cases = state.data.rescue_cases || [];
  return (
    banner(
      t('rescue.title', 'Animal rescue & adoption'),
      t(
        'rescue.desc',
        'Report an injured or distressed animal in your neighbourhood or follow active recovery and adoption cases.'
      ),
      t('rescue.breadcrumb', 'Rescue'),
      `<a href="#/programs/animal-welfare">${esc(
        t('rescue.programLink', 'Animal Welfare')
      )}</a>`
    ) +
    section(
      `<div class="form-layout"><div class="form-copy"><h2>${esc(
        t('rescue.formTitle', 'Report an animal in distress')
      )}</h2><p>${esc(
        t('rescue.infoText', 'Share the location and a phone number or email so staff can follow up.')
      )}</p><div class="notice">${esc(
        t(
          'rescue.notice',
          'This form records a report. It does not dispatch emergency help or guarantee a response time. For urgent help, contact a local animal rescue service directly.'
        )
      )}</div><p>${esc(
        t(
          'rescue.receiptNote',
          'Keep your case code and private tracking token. You can check the status below even if your case is not published.'
        )
      )}</p></div>${rescueForm()}</div>`
    ) +
    section(
      `<div class="form-layout"><div class="form-copy"><h2>${esc(
        t('rescue.trackTitle', 'Track a rescue report')
      )}</h2><p>${esc(
        t(
          'rescue.trackIntro',
          'Use both details from your original receipt to see the case status and last update.'
        )
      )}</p></div>
      <form class="form" data-form="rescue-track" method="post" autocomplete="off">
        ${field(t('rescue.code', 'Case code'), 'case_code', { autocomplete: 'off' })}
        ${field(t('rescue.token', 'Private tracking token'), 'tracking_token', {
          type: 'password',
          autocomplete: 'off',
          max: 256
        })}
        <button class="btn primary" type="submit">${esc(
          t('rescue.trackSubmit', 'Check status')
        )}</button>
        <div class="form-status" role="status" aria-live="polite"></div>
      </form></div>`
    ) +
    section(
      `${heading(t('rescue.casesTitle', 'Active & recent rescue cases'))}<div class="list-tools"><label class="sr-only" for="rescueSearch">${esc(
        t('rescue.searchPh', 'Search rescue cases')
      )}</label><input id="rescueSearch" type="search" placeholder="${esc(
        t('rescue.searchPh', 'Search by case code, species or location…')
      )}" autocomplete="off"><label class="sr-only" for="rescueStatusFilter">${esc(
        t('common.status', 'Case status')
      )}</label><select id="rescueStatusFilter">${STATUS_FILTERS.map(
        ([val, label]) => `<option value="${val}">${esc(t(`rescue.filter.${val}`, label))}</option>`
      ).join('')}</select><label class="sr-only" for="rescueUrgencyFilter">${esc(
        t('rescue.urgency', 'Urgency')
      )}</label><select id="rescueUrgencyFilter"><option value="all">${esc(
        t('rescue.urgencyFilter.all', 'All urgencies')
      )}</option><option value="critical">${esc(
        t('rescue.urgencyFilter.critical', 'Critical')
      )}</option><option value="high">${esc(
        t('rescue.urgencyFilter.high', 'High')
      )}</option><option value="medium">${esc(
        t('rescue.urgencyFilter.medium', 'Medium')
      )}</option><option value="low">${esc(
        t('rescue.urgencyFilter.low', 'Low')
      )}</option></select><p id="rescueSummary" class="result-summary" role="status"></p></div><div id="rescueResults">${rescueCasesGrid(
        cases
      )}</div>`,
      'soft'
    )
  );
}

export function bindRescueFilters() {
  const input = $('#rescueSearch');
  const statusEl = $('#rescueStatusFilter');
  const urgencyEl = $('#rescueUrgencyFilter');
  const resultsEl = $('#rescueResults');
  const summaryEl = $('#rescueSummary');
  if (!input || !resultsEl) return;

  const allCases = state.data.rescue_cases || [];
  const update = () => {
    const term = text(input.value).toLowerCase();
    const status = statusEl?.value || 'all';
    const urgency = urgencyEl?.value || 'all';
    const filtered = allCases.filter((c) => {
      const matchesTerm =
        !term ||
        [c.case_code, c.species, c.location, c.condition_summary, c.summary]
          .join(' ')
          .toLowerCase()
          .includes(term);
      const matchesStatus = status === 'all' || text(c.status).toLowerCase() === status;
      const matchesUrgency = urgency === 'all' || text(c.urgency).toLowerCase() === urgency;
      return matchesTerm && matchesStatus && matchesUrgency;
    });

    resultsEl.innerHTML = filtered.length
      ? `<div class="content-grid rescue-grid">${filtered.map(rescueCaseCard).join('')}</div>`
      : `<div class="empty-results"><h3>${esc(
          t('rescue.noMatchTitle', 'No rescue cases match these filters.')
        )}</h3><p>${esc(
          t('rescue.noMatchDesc', 'Try clearing the status or search filter.')
        )}</p></div>`;
    if (summaryEl) {
      summaryEl.textContent = `${filtered.length} ${
        filtered.length === 1
          ? t('rescue.caseWord', 'case')
          : t('rescue.casesWord', 'cases')
      }`;
    }
  };

  input.addEventListener('input', debounce(update, 180));
  statusEl?.addEventListener('change', update);
  urgencyEl?.addEventListener('change', update);
  if (summaryEl) {
    summaryEl.textContent = `${allCases.length} ${
      allCases.length === 1
        ? t('rescue.caseWord', 'case')
        : t('rescue.casesWord', 'cases')
    }`;
  }
}
