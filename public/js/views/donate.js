/**
 * Donations, active campaign progress cards, interactive Impact Calculator, and Fund Transparency views.
 */

import { t } from '../i18n.js';
import { state } from '../state.js';
import {
  $,
  $$,
  banner,
  cardImage,
  displayTitle,
  empty,
  esc,
  formatDate,
  heading,
  section,
  shortText,
  text
} from '../utils.js';

const PRESET_TIERS = [500, 1500, 5000, 10000];

const FUND_ALLOCATION = [
  { key: 'donate.fund1', label: 'Direct Program Delivery (Welfare, Women, Skills, Sports)', pct: 82 },
  { key: 'donate.fund2', label: 'Emergency Animal Rescue & Veterinary Care', pct: 12 },
  { key: 'donate.fund3', label: 'Governance, Compliance & Operations', pct: 6 }
];

function formatInr(amount) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0
  }).format(amount);
}

function calculateImpact(amount) {
  const value = Math.max(500, Number(amount) || 500);
  return {
    meals: Math.floor(value / 50),
    vaccinations: Math.floor(value / 350),
    skillKits: Math.floor(value / 750),
    saplings: Math.floor(value / 100)
  };
}

/**
 * Render active published fundraising campaigns with INR progress bars.
 */
export function campaignsSectionHtml(extra = '') {
  const active = (state.data.campaigns || []).filter(
    (c) =>
      text(c.status).toLowerCase() === 'active' &&
      c.published !== 0 &&
      c.published !== false
  );
  if (!active.length) return '';

  const cards = active
    .map((c) => {
      const raised = Math.max(0, Number(c.raised_amount) || 0);
      const goal = Math.max(0, Number(c.goal_amount) || 0);
      const pct = goal > 0 ? Math.min(100, Math.round((raised / goal) * 100)) : 0;
      const title = displayTitle(c);
      const summary = shortText(c.summary || c.body || '', 140);
      const endText = formatDate(c.end_date);

      return `<article class="calc-card campaign-card">${
        c.image_url ? cardImage(c, title) : ''
      }<h3>${esc(title)}</h3>${summary ? `<p>${esc(summary)}</p>` : ''}<div class="fund-bar-item"><div class="fund-bar-head"><span>${esc(
        formatInr(raised)
      )} ${esc(t('campaigns.raisedOf', 'raised of'))} ${esc(
        formatInr(goal)
      )}</span><strong>${pct}%</strong></div><div class="fund-bar-track" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(
        title
      )}"><div class="fund-bar-fill" style="width:${pct}%"></div></div></div>${
        endText
          ? `<p class="calc-note">${esc(t('campaigns.endsOn', 'Ends'))} ${esc(endText)}</p>`
          : ''
      }</article>`;
    })
    .join('');

  return section(
    `${heading(
      t('campaigns.title', 'Active fundraising campaigns'),
      t('campaigns.intro', 'Track progress toward approved community and animal welfare goals.')
    )}<div class="content-grid">${cards}</div>`,
    extra
  );
}

export function impactCalculatorHtml() {
  const initial = 1500;
  const stats = calculateImpact(initial);

  return `<div class="calc-card" id="impactCalculator">
    <div class="calc-header">
      <div>
        <p class="eyebrow">${esc(t('donate.calcEyebrow', 'Illustrative estimator'))}</p>
        <h3>${esc(t('donate.calcTitle', 'Estimate your impact'))}</h3>
      </div>
      <strong class="calc-amount" id="calcAmountDisplay">${esc(formatInr(initial))}</strong>
    </div>
    <div class="tier-pills" role="group" aria-label="Contribution amount presets">
      ${PRESET_TIERS.map(
        (tier) =>
          `<button type="button" class="chip" data-tier="${tier}" aria-pressed="${String(
            tier === initial
          )}">${esc(formatInr(tier))}</button>`
      ).join('')}
    </div>
    <label class="calc-slider-label" for="impactSlider">
      <span>${esc(
        t('donate.sliderLabel', 'Customise monthly or one-time contribution (₹500 – ₹25,000)')
      )}</span>
      <input id="impactSlider" class="calc-slider" type="range" min="500" max="25000" step="500" value="${initial}">
    </label>
    <div class="calc-breakdown" aria-live="polite">
      <div class="calc-stat"><strong id="calcMeals">${stats.meals}</strong><span>${esc(
    t('donate.statMeals', 'Nutritious animal meals')
  )}</span></div>
      <div class="calc-stat"><strong id="calcVaccinations">${stats.vaccinations}</strong><span>${esc(
    t('donate.statVaccinations', 'Anti-rabies / basic vaccinations')
  )}</span></div>
      <div class="calc-stat"><strong id="calcKits">${stats.skillKits}</strong><span>${esc(
    t('donate.statKits', 'Skill & learning kits')
  )}</span></div>
      <div class="calc-stat"><strong id="calcSaplings">${stats.saplings}</strong><span>${esc(
    t('donate.statSaplings', 'Native saplings planted & cared')
  )}</span></div>
    </div>
    <p class="calc-note">${esc(
      t(
        'donate.calcNote',
        'Illustrative unit estimates based on community programme benchmarks; actual allocation depends on approved project needs.'
      )
    )}</p>
  </div>`;
}

export function fundTransparencyHtml() {
  return `<div class="calc-card">
    <p class="eyebrow">${esc(t('donate.fundEyebrow', 'Accountability'))}</p>
    <h3>${esc(t('donate.fundTitle', 'Illustrative fund allocation'))}</h3>
    <p class="calc-note">${esc(
      t(
        'donate.fundNote',
        'Target allocation framework guiding approved foundation programmes and rescue operations.'
      )
    )}</p>
    <div class="fund-bars">
      ${FUND_ALLOCATION.map((item) => {
        const label = t(item.key, item.label);
        return `<div class="fund-bar-item">
          <div class="fund-bar-head"><span>${esc(label)}</span><strong>${item.pct}%</strong></div>
          <div class="fund-bar-track" role="progressbar" aria-valuenow="${item.pct}" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(
          label
        )}">
            <div class="fund-bar-fill" style="width:${item.pct}%"></div>
          </div>
        </div>`;
      }).join('')}
    </div>
  </div>`;
}

export function bindDonateCalculator() {
  const slider = $('#impactSlider');
  const display = $('#calcAmountDisplay');
  const mealsEl = $('#calcMeals');
  const vaccEl = $('#calcVaccinations');
  const kitsEl = $('#calcKits');
  const saplingsEl = $('#calcSaplings');
  const root = $('#impactCalculator');
  if (!slider || !root) return;

  const sync = (amount) => {
    const val = Math.min(25000, Math.max(500, Number(amount) || 500));
    slider.value = String(val);
    if (display) display.textContent = formatInr(val);
    const stats = calculateImpact(val);
    if (mealsEl) mealsEl.textContent = String(stats.meals);
    if (vaccEl) vaccEl.textContent = String(stats.vaccinations);
    if (kitsEl) kitsEl.textContent = String(stats.skillKits);
    if (saplingsEl) saplingsEl.textContent = String(stats.saplings);
    $$('[data-tier]', root).forEach((btn) =>
      btn.setAttribute('aria-pressed', String(Number(btn.dataset.tier) === val))
    );
  };

  slider.addEventListener('input', () => sync(slider.value));
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tier]');
    if (btn) sync(btn.dataset.tier);
  });
}

export function donate() {
  const enabled = Boolean(state.data.settings.donationsEnabled);
  return (
    banner(
      t('donate.title', 'Support our mission'),
      t('donate.desc', 'Donation, impact estimation and fund transparency information.')
    ) +
    section(
      `<div class="split align-start"><div class="copy"><h2>${esc(
        t('donate.giveTitle', 'Give with confidence.')
      )}</h2><p>${esc(
        t(
          'donate.giveDesc',
          'Online giving must use the foundation’s approved payment process and approved donation policy.'
        )
      )}</p><a class="btn dark align-start-btn" href="#/contact?type=donation">${esc(
        t('donate.contactCta', 'Contact the foundation')
      )} ↗</a></div>${empty(
        enabled
          ? t('donate.notConfigured', 'Payment service not configured')
          : t('donate.notEnabled', 'Online donations are not enabled'),
        t('donate.noPayment', 'No payment is being collected by this website at this time.')
      )}</div>`
    ) +
    campaignsSectionHtml('soft') +
    section(
      `${heading(
        t('donate.seeSupportTitle', 'See what support can enable'),
        t('donate.seeSupportDesc', 'Explore our illustrative impact calculator and target fund allocation.')
      )}<div class="calc-grid">${impactCalculatorHtml()}${fundTransparencyHtml()}</div>`,
      state.data.campaigns?.some((c) => text(c.status).toLowerCase() === 'active' && c.published !== 0 && c.published !== false)
        ? ''
        : 'soft'
    )
  );
}
