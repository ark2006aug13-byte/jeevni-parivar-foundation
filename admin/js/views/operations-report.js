import { api } from '../api.js';
import { askConfirm } from '../components/dialog.js';
import { canRead } from '../rbac.js';
import { state } from '../state.js';
import { $, h, heading } from '../utils.js';

const sectionLabels = {
  applications: 'Applications',
  enquiries: 'Enquiries',
  registrations: 'Event registrations',
  rescue_cases: 'Rescue reports'
};
const dayFormat = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
});
const generatedFormat = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short'
});
const rangeFormat = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', dateStyle: 'medium' });
const endpoint = '/api/admin/reports/operations';
let activeRequest;
let historyRequest;

export function leaveOperationsReport() {
  activeRequest?.abort();
  activeRequest = undefined;
  historyRequest?.abort();
  historyRequest = undefined;
}

function todayInIndia() {
  const parts = Object.fromEntries(dayFormat.formatToParts(new Date()).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function statusName(status) {
  const name = String(status ?? '').trim().replaceAll('_', ' ');
  return name ? name[0].toUpperCase() + name.slice(1) : 'Unspecified';
}

function renderPreview(report) {
  return `<div class="operations-report-summary">
    <h2>Jeevni Parivar Foundation · Operations summary</h2>
    <p>${h(rangeFormat.format(new Date(report.from)))} – ${h(rangeFormat.format(new Date(report.to)))} (IST)</p>
    <p>Generated ${h(generatedFormat.format(new Date(report.generatedAt)))} IST</p>
    <p>Counts include submissions received in this period. Status reflects each record at the time the report was generated.</p>
  </div>
  <div class="operations-report-grid">${report.sections.map(section => `<section class="operations-report-section">
    <h3>${h(sectionLabels[section.entity])}</h3>
    <p class="operations-report-total"><strong>${h(section.total)}</strong> total</p>
    ${section.byStatus.length ? `<table aria-label="${h(sectionLabels[section.entity])} by status">
      <thead><tr><th scope="col">Current status</th><th scope="col">Count</th></tr></thead>
      <tbody>${section.byStatus.map(row => `<tr><td>${h(statusName(row.status))}</td><td>${h(row.count)}</td></tr>`).join('')}</tbody>
    </table>` : '<p>No records in this period.</p>'}
  </section>`).join('')}</div>`;
}

function csvCell(value) {
  const text = String(value);
  const safe = /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/u.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

function downloadReport(report) {
  const rows = [['From (IST)', 'Through (IST)', 'Generated at (UTC)', 'Area', 'Metric', 'Current status', 'Count']];
  for (const section of report.sections) {
    const base = [report.from, report.to, report.generatedAt, sectionLabels[section.entity]];
    rows.push([...base, 'Total', '', section.total]);
    for (const row of section.byStatus) rows.push([...base, 'By status', statusName(row.status), row.count]);
  }
  const csv = rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `jpf-operations-${report.from}-to-${report.to}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

export async function operationsReport(reportId) {
  leaveOperationsReport();
  const user = state.user;
  state.page = 1;
  const today = todayInIndia();
  const firstDay = `${today.slice(0, 7)}-01`;
  const documentsLink = canRead('documents') ? '<a class="button subtle" href="#documents">Reports &amp; documents</a>' : '';
  $('content').innerHTML = heading('Operations summary', 'Review submission counts by date and current status.', documentsLink) +
    `<section class="panel operations-report-controls" aria-label="Report date range">
      <form id="operationsReportForm" aria-describedby="operationsReportRangeHint">
        <div class="field"><label for="operationsReportFrom">From</label><input id="operationsReportFrom" type="date" value="${firstDay}" required></div>
        <div class="field"><label for="operationsReportTo">Through</label><input id="operationsReportTo" type="date" value="${today}" required></div>
        <button class="button primary" type="submit">Generate report</button>
      </form>
      <p id="operationsReportRangeHint">Both dates are included and use India Standard Time.</p>
      <div class="operations-report-actions">
        <button id="operationsReportCsv" type="button" class="button secondary" disabled>Download CSV</button>
        <button id="operationsReportPrint" type="button" class="button subtle" disabled>Print / save PDF</button>
        <button id="operationsReportSave" type="button" class="button subtle" disabled>Save to history</button>
        <button id="operationsReportShare" type="button" class="button subtle" hidden>Share staff link</button>
        <button id="operationsReportDelete" type="button" class="button subtle" hidden>Delete saved report</button>
      </div>
      <div class="field" id="operationsReportLinkField" hidden><label for="operationsReportLink">Staff link · sign-in required</label><input id="operationsReportLink" type="text" readonly></div>
      <p id="operationsReportStatus" role="status"></p>
      <p id="operationsReportError" class="form-error" role="alert" hidden></p>
    </section>
    <article class="panel operations-report-preview" id="operationsReportPreview" hidden></article>
    <section class="panel operations-report-controls operations-report-history-panel" aria-label="Saved report history">
      <h2>Saved report history</h2>
      <p>Authorized operations staff can reopen saved summaries.</p>
      <div id="operationsReportHistory" aria-live="polite">Loading history…</div>
    </section>`;

  const form = $('operationsReportForm');
  const from = $('operationsReportFrom');
  const to = $('operationsReportTo');
  const button = form.querySelector('button[type="submit"]');
  const csvButton = $('operationsReportCsv');
  const printButton = $('operationsReportPrint');
  const saveButton = $('operationsReportSave');
  const shareButton = $('operationsReportShare');
  const deleteButton = $('operationsReportDelete');
  const linkField = $('operationsReportLinkField');
  const link = $('operationsReportLink');
  const status = $('operationsReportStatus');
  const error = $('operationsReportError');
  const preview = $('operationsReportPreview');
  const history = $('operationsReportHistory');
  let snapshot;
  let saved;
  let newId;
  const inView = () => form.isConnected && state.user === user && state.route === 'operations-report';

  const historyHash = id => `#operations-report/${encodeURIComponent(id)}`;

  async function loadHistory() {
    historyRequest?.abort();
    const request = new AbortController();
    historyRequest = request;
    try {
      const { items, limit } = await api(`${endpoint}/history`, { signal: request.signal });
      if (!inView() || historyRequest !== request) return;
      history.innerHTML = items.length ? `<p>${h(items.length)} of ${h(limit)} saved reports</p><ul class="operations-report-history">${items.map(item => `<li><a href="${historyHash(item.id)}">${h(rangeFormat.format(new Date(item.from)))} – ${h(rangeFormat.format(new Date(item.to)))}</a> · saved ${h(generatedFormat.format(new Date(item.generatedAt)))} IST</li>`).join('')}</ul>` : '<p>No saved reports yet.</p>';
    } catch (failure) {
      if (inView() && historyRequest === request) history.textContent = failure.message;
    }
  }

  function showReport(report, savedReport) {
    preview.innerHTML = renderPreview(report);
    snapshot = report;
    saved = savedReport;
    preview.hidden = false;
    csvButton.disabled = false;
    printButton.disabled = false;
    saveButton.disabled = Boolean(saved);
    saveButton.hidden = Boolean(saved);
    shareButton.hidden = !saved;
    deleteButton.hidden = !saved?.canDelete;
    status.textContent = saved ? 'Saved report ready.' : 'Report ready.';
  }

  function clearPreview() {
    activeRequest?.abort();
    activeRequest = undefined;
    snapshot = undefined;
    saved = undefined;
    newId = undefined;
    preview.hidden = true;
    preview.replaceChildren();
    csvButton.disabled = true;
    printButton.disabled = true;
    saveButton.disabled = true;
    saveButton.hidden = false;
    shareButton.hidden = true;
    deleteButton.hidden = true;
    linkField.hidden = true;
    link.value = '';
    button.disabled = false;
    form.removeAttribute('aria-busy');
    status.textContent = '';
    error.hidden = true;
  }

  async function generate(savedId) {
    clearPreview();
    if (from.value > to.value) {
      error.textContent = 'The end date must be on or after the start date.';
      error.hidden = false;
      to.focus();
      return;
    }

    const request = new AbortController();
    activeRequest = request;
    const current = () => activeRequest === request && inView();
    const params = new URLSearchParams({ from: from.value, to: to.value });
    status.textContent = 'Generating report…';
    form.setAttribute('aria-busy', 'true');
    button.disabled = true;

    try {
      const report = await api(savedId ? `${endpoint}/history/${encodeURIComponent(savedId)}` : `${endpoint}?${params}`, { signal: request.signal });
      if (!current()) return;
      if (savedId) {
        from.value = report.from;
        to.value = report.to;
        showReport(report.snapshot, report);
      } else showReport(report);
    } catch (failure) {
      if (!current()) return;
      status.textContent = '';
      error.textContent = failure.message;
      error.hidden = false;
    } finally {
      if (current()) {
        activeRequest = undefined;
        button.disabled = false;
        form.removeAttribute('aria-busy');
      }
    }
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    window.history.replaceState(null, '', '#operations-report');
    void generate();
  });
  form.addEventListener('input', clearPreview);
  csvButton.addEventListener('click', () => { if (snapshot) downloadReport(snapshot); });
  printButton.addEventListener('click', () => { if (snapshot) window.print(); });
  saveButton.addEventListener('click', async () => {
    if (!snapshot || saved) return;
    const report = snapshot;
    saveButton.disabled = true;
    error.hidden = true;
    try {
      newId ??= crypto.randomUUID();
      const result = await api(`${endpoint}/history`, { method: 'POST', body: { id: newId, from: report.from, to: report.to } });
      if (!inView()) return;
      void loadHistory();
      if (snapshot !== report) return;
      from.value = result.from;
      to.value = result.to;
      showReport(result.snapshot, result);
      status.textContent = 'Saved a fresh snapshot to report history.';
      window.history.replaceState(null, '', historyHash(result.id));
    } catch (failure) {
      if (!inView() || snapshot !== report) return;
      error.textContent = failure.message;
      error.hidden = false;
      saveButton.disabled = false;
    }
  });
  shareButton.addEventListener('click', () => {
    if (!saved) return;
    const share = new URL(location.href);
    share.hash = historyHash(saved.id);
    link.value = share.href;
    linkField.hidden = false;
    link.focus();
    link.select();
  });
  deleteButton.addEventListener('click', async () => {
    if (!saved?.canDelete) return;
    const { id } = saved;
    if (!await askConfirm('Delete saved report?', 'The staff link will stop working. Source records will remain available.') || !inView() || saved?.id !== id) return;
    deleteButton.disabled = true;
    try {
      await api(`${endpoint}/history/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!inView()) return;
      if (saved?.id === id) {
        clearPreview();
        window.history.replaceState(null, '', '#operations-report');
        status.textContent = 'Saved report deleted.';
      }
      void loadHistory();
    } catch (failure) {
      if (!inView() || saved?.id !== id) return;
      error.textContent = failure.message;
      error.hidden = false;
    } finally {
      deleteButton.disabled = false;
    }
  });
  await Promise.all([generate(reportId), loadHistory()]);
}
