import { api } from '../api.js';
import { canRead } from '../rbac.js';
import { state } from '../state.js';
import { $, h, heading, indiaToday } from '../utils.js';

const sections = {
  applications: ['Applications', 'Accepted or completed'],
  enquiries: ['Enquiries', 'Resolved'],
  registrations: ['Event registrations', 'Attended'],
  rescue_cases: ['Rescue reports', 'Released']
};
const months = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', month: 'short', year: 'numeric' });
let activeRequest;

export function leaveOperationsAnalytics() {
  activeRequest?.abort();
  activeRequest = undefined;
}

function render(data) {
  const cards = Object.entries(sections).map(([entity, [label, outcome]], index) => {
    const results = data.series.map(({ month, sections: values }) => {
      const row = values.find(row => row.entity === entity);
      return { month, submitted: row.submitted, outcome: row.outcome };
    });
    const total = results.reduce((sum, row) => sum + row.submitted, 0);
    return `<section class="panel operations-report-section" aria-labelledby="analyticsArea${index}">
      <h2 id="analyticsArea${index}">${h(label)}</h2>
      <p class="operations-report-total"><strong>${h(total)}</strong> submitted in this range</p>
      <table aria-labelledby="analyticsArea${index}">
        <thead><tr><th scope="col">Month (IST)</th><th scope="col">Submitted</th><th scope="col">${h(outcome)}</th></tr></thead>
        <tbody>${results.map(row => `<tr><th scope="row">${h(months.format(new Date(`${row.month}-01T00:00:00Z`)))}</th><td>${h(row.submitted)}</td><td>${h(row.outcome)}</td></tr>`).join('')}</tbody>
      </table>
    </section>`;
  });
  return `<div class="operations-analytics-grid">${cards.join('')}</div>`;
}

export async function operationsAnalytics() {
  leaveOperationsAnalytics();
  const user = state.user;
  const today = indiaToday();
  const firstMonth = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
  firstMonth.setUTCMonth(firstMonth.getUTCMonth() - 5);
  const fromDate = firstMonth.toISOString().slice(0, 10);
  const impact = canRead('metrics') ? '<a class="button subtle" href="#metrics">Impact metrics</a>' : '';
  $('content').innerHTML = heading('Operations analytics', 'Review how many submissions came in and their current recorded outcomes.', impact) +
    `<section class="panel operations-report-controls" aria-label="Analytics date range">
      <form id="operationsAnalyticsForm" aria-describedby="operationsAnalyticsRangeHint">
        <div class="field"><label for="operationsAnalyticsFrom">From</label><input id="operationsAnalyticsFrom" type="date" value="${h(fromDate)}" required></div>
        <div class="field"><label for="operationsAnalyticsTo">Through</label><input id="operationsAnalyticsTo" type="date" value="${h(today)}" required></div>
        <button class="button primary" type="submit">Apply dates</button>
      </form>
      <p id="operationsAnalyticsRangeHint">Choose up to 366 days. Both dates are included in IST. Outcomes reflect current statuses of records submitted in each month.</p>
      <p id="operationsAnalyticsStatus" role="status"></p>
      <p class="form-error" id="operationsAnalyticsError" role="alert" hidden></p>
    </section>
    <div id="operationsAnalyticsResults"></div>
    <section class="panel operations-report-controls operations-report-history-panel">
      <h2>Website measurement</h2>
      <p>Traffic and performance measurement are not configured.</p>
    </section>`;

  const form = $('operationsAnalyticsForm');
  const from = $('operationsAnalyticsFrom');
  const to = $('operationsAnalyticsTo');
  const status = $('operationsAnalyticsStatus');
  const error = $('operationsAnalyticsError');
  const results = $('operationsAnalyticsResults');
  const submit = form.querySelector('button');

  function clear() {
    leaveOperationsAnalytics();
    results.replaceChildren();
    form.removeAttribute('aria-busy');
    status.textContent = '';
    error.hidden = true;
    submit.disabled = false;
  }

  async function load() {
    clear();
    const request = new AbortController();
    activeRequest = request;
    const current = () => request === activeRequest && form.isConnected && state.user === user && state.route === 'operations-analytics';
    form.setAttribute('aria-busy', 'true');
    submit.disabled = true;
    status.textContent = 'Loading analytics…';
    try {
      const params = new URLSearchParams({ from: from.value, to: to.value });
      const data = await api(`/api/admin/reports/analytics?${params}`, { signal: request.signal });
      if (!current()) return;
      results.innerHTML = render(data);
      status.textContent = 'Analytics ready.';
    } catch (failure) {
      if (!current()) return;
      error.textContent = failure.message;
      error.hidden = false;
      status.textContent = '';
    } finally {
      if (current()) {
        activeRequest = undefined;
        form.removeAttribute('aria-busy');
        submit.disabled = false;
      }
    }
  }

  form.addEventListener('input', clear);
  form.addEventListener('submit', event => {
    event.preventDefault();
    void load();
  });
  await load();
}
