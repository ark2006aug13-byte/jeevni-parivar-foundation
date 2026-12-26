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
  ['in_treatment', 'In Treatment'],
  ['foster', 'Foster'],
  ['adopted', 'Adopted'],
  ['released', 'Released']
];

function rescueForm() {
  return `<form class="form" data-form="rescue"><h3>${esc(
    t('rescue.formTitle', 'Report an animal in distress')
  )}</h3>${field('Your name', 'reporter_name', { autocomplete: 'name' })}<div class="form-row">${field(
    'Phone number',
    'reporter_phone',
    { type: 'tel', required: false, autocomplete: 'tel', max: 35, placeholder: 'Phone or email required' }
  )}${field('Email address', 'reporter_email', {
    type: 'email',
    required: false,
    autocomplete: 'email',
    max: 180
  })}</div><div class="form-row">${field('Species', 'species', {
    max: 120,
    placeholder: 'e.g. Dog, Cat, Cow, Bird'
  })}<label>Urgency<select name="urgency" required>${URGENCY_OPTIONS.map(
    ([val, label]) => `<option value="${val}">${esc(label)}</option>`
  ).join('')}</select></label></div>${field('Exact location / landmark', 'location', {
    max: 300,
    placeholder: 'Street, neighbourhood, city or pin code'
  })}${textarea(
    'Condition summary',
    'condition_summary',
    'Describe visible injuries, behaviour, and whether the animal is in a safe spot.'
  )}${formEnd(t('rescue.submit', 'Submit rescue report'))}</form>`;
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
    statusLabel(urgency)
  )}</span><span class="badge badge-status badge-status-${esc(status)}">${esc(
    statusLabel(status)
  )}</span></div><h3>${esc(species)}${location ? ` · ${esc(location)}` : ''}</h3>${
    summary ? `<p>${esc(summary)}</p>` : ''
  }${dateText ? `<div class="meta">Reported ${esc(dateText)}</div>` : ''}</div></article>`;
}

export function rescueCasesGrid(cases) {
  return cases.length
    ? `<div class="content-grid rescue-grid">${cases.map(rescueCaseCard).join('')}</div>`
    : empty(
        'No published rescue cases yet',
        'Verified rescue, treatment, foster and adoption updates will appear here once published by our team.'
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
      'Rescue',
      '<a href="#/programs/animal-welfare">Animal Welfare</a>'
    ) +
    section(
      `<div class="form-layout"><div class="form-copy"><h2>Every life deserves timely care.</h2><p>Share accurate location details and a phone number or email so our rescue volunteers can coordinate triage and veterinary care.</p><div class="notice"><strong>Emergency note:</strong> If an animal is in immediate traffic danger, please move them to a safe roadside spot only if it is safe for you to do so.</div><div class="small-info"><p><strong>What happens next</strong>Your report generates a tracking case code and is routed to our animal welfare coordinators.</p><p><strong>Adoption &amp; foster</strong>Published cases marked <em>Foster</em> or <em>Adopted</em> show ongoing community care outcomes.</p></div></div>${rescueForm()}</div>`
    ) +
    section(
      `${heading(t('rescue.casesTitle', 'Active & recent rescue cases'))}<div class="list-tools"><label class="sr-only" for="rescueSearch">Search rescue cases</label><input id="rescueSearch" type="search" placeholder="Search by case code, species or location…" autocomplete="off"><label class="sr-only" for="rescueStatusFilter">Case status</label><select id="rescueStatusFilter">${STATUS_FILTERS.map(
        ([val, label]) => `<option value="${val}">${esc(label)}</option>`
      ).join('')}</select><label class="sr-only" for="rescueUrgencyFilter">Urgency</label><select id="rescueUrgencyFilter"><option value="all">All urgencies</option><option value="critical">Critical</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select><p id="rescueSummary" class="result-summary" role="status"></p></div><div id="rescueResults">${rescueCasesGrid(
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
      : '<div class="empty-results"><h3>No rescue cases match these filters.</h3><p>Try clearing the status or search filter.</p></div>';
    if (summaryEl) {
      summaryEl.textContent = `${filtered.length} ${
        filtered.length === 1 ? 'case' : 'cases'
      }`;
    }
  };

  input.addEventListener('input', debounce(update, 180));
  statusEl?.addEventListener('change', update);
  urgencyEl?.addEventListener('change', update);
  if (summaryEl) {
    summaryEl.textContent = `${allCases.length} ${allCases.length === 1 ? 'case' : 'cases'}`;
  }
}
