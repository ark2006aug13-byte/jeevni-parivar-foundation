import { state } from '../state.js';
import { api } from '../api.js';
import { canRead } from '../rbac.js';
import { $, emptyState, errorView, formatDate, h, heading, icon, loading, statusBadge } from '../utils.js';

function recentRows(items, kind) {
  if (!items?.length) {
    return emptyState(`No ${kind} yet`, 'New records appear here when received.', {
      small: true,
      icon: kind === 'applications' ? 'applications' : 'enquiries'
    });
  }
  return items
    .slice(0, 5)
    .map(
      (item) =>
        `<div class="recent-row"><div><strong>${h(item.name || 'Unnamed')}</strong><p>${h(
          item.role || item.type || 'General'
        )} · ${h(formatDate(item.created_at))}</p></div>${statusBadge(item.status)}</div>`
    )
    .join('');
}

function renderMonthlyDonationsChart(rows = []) {
  if (!rows.length) {
    return '<p class="chart-empty">No verified or completed donations recorded yet.</p>';
  }
  const ordered = [...rows].slice(0, 8).reverse();
  const maxVal = Math.max(1, ...ordered.map((r) => Number(r.totalInr || 0)));
  const width = 360;
  const height = 160;
  const padBottom = 26;
  const padTop = 18;
  const chartH = height - padBottom - padTop;
  const barSlot = width / ordered.length;
  const barW = Math.min(34, Math.max(14, barSlot * 0.56));

  const bars = ordered
    .map((r, i) => {
      const val = Number(r.totalInr || 0);
      const barH = Math.max(4, Math.round((val / maxVal) * chartH));
      const x = Math.round(i * barSlot + (barSlot - barW) / 2);
      const y = padTop + chartH - barH;
      const label = String(r.month || '').slice(2);
      return `<g>
        <title>${h(r.month)}: INR ${h(val.toLocaleString('en-IN'))} (${h(r.count)} records)</title>
        <rect x="${x}" y="${y}" width="${barW}" height="${barH}" rx="4" fill="var(--green)" opacity="0.88" />
        <text x="${x + barW / 2}" y="${height - 8}" text-anchor="middle" font-size="10" fill="var(--muted)">${h(label)}</text>
      </g>`;
    })
    .join('');

  return `<svg class="chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Monthly verified donations bar chart">
    <line x1="0" y1="${padTop + chartH}" x2="${width}" y2="${padTop + chartH}" stroke="var(--line)" stroke-width="1" />
    ${bars}
  </svg>`;
}

function renderHorizontalBars(rows = [], ariaLabel = 'Status breakdown chart', palette = {}) {
  if (!rows.length) {
    return '<p class="chart-empty">No records available yet.</p>';
  }
  const sorted = [...rows].sort((a, b) => Number(b.count || 0) - Number(a.count || 0)).slice(0, 6);
  const maxCount = Math.max(1, ...sorted.map((r) => Number(r.count || 0)));
  const rowH = 28;
  const height = sorted.length * rowH + 8;
  const width = 360;
  const labelW = 104;
  const countW = 36;
  const barAreaW = width - labelW - countW - 8;

  const bars = sorted
    .map((r, i) => {
      const statusKey = String(r.status || 'unknown');
      const count = Number(r.count || 0);
      const barW = Math.max(6, Math.round((count / maxCount) * barAreaW));
      const y = i * rowH + 6;
      const fill = palette[statusKey] || 'var(--green)';
      return `<g>
        <title>${h(statusKey.replace(/_/g, ' '))}: ${h(count)}</title>
        <text x="0" y="${y + 14}" font-size="11" fill="var(--ink)" font-weight="600">${h(
          statusKey.replace(/_/g, ' ').slice(0, 14)
        )}</text>
        <rect x="${labelW}" y="${y + 2}" width="${barAreaW}" height="16" rx="4" fill="#eef3ea" />
        <rect x="${labelW}" y="${y + 2}" width="${barW}" height="16" rx="4" fill="${fill}" />
        <text x="${width - 4}" y="${y + 14}" text-anchor="end" font-size="11" fill="var(--muted)" font-weight="700">${h(
          count
        )}</text>
      </g>`;
    })
    .join('');

  return `<svg class="chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${h(ariaLabel)}">${bars}</svg>`;
}

function mergeSubmissions(apps = [], enqs = []) {
  const map = new Map();
  for (const row of [...apps, ...enqs]) {
    const key = String(row.status || 'unknown');
    map.set(key, (map.get(key) || 0) + Number(row.count || 0));
  }
  return [...map.entries()].map(([status, count]) => ({ status, count }));
}

function renderNeedsReviewQueue(overviewData, analyticsData) {
  const items = [];

  if (canRead('applications')) {
    const pendingApps = (overviewData.recentApplications || []).filter((a) => ['new', 'pending'].includes(a.status));
    const totalNewApps = (analyticsData?.applicationsByStatus || [])
      .filter((r) => ['new', 'pending'].includes(r.status))
      .reduce((acc, r) => acc + Number(r.count || 0), 0);
    if (totalNewApps > 0 || pendingApps.length > 0) {
      items.push({
        entity: 'applications',
        title: 'Applications awaiting review',
        detail: pendingApps.length
          ? `Latest: ${pendingApps[0].name || 'Applicant'} (${pendingApps[0].role || 'Volunteer'})`
          : 'Open applications queue',
        count: totalNewApps || pendingApps.length
      });
    }
  }

  if (canRead('enquiries')) {
    const pendingEnqs = (overviewData.recentEnquiries || []).filter((e) => ['new', 'pending'].includes(e.status));
    const totalNewEnqs = (analyticsData?.enquiriesByStatus || [])
      .filter((r) => ['new', 'pending'].includes(r.status))
      .reduce((acc, r) => acc + Number(r.count || 0), 0);
    if (totalNewEnqs > 0 || pendingEnqs.length > 0) {
      items.push({
        entity: 'enquiries',
        title: 'Enquiries needing response',
        detail: pendingEnqs.length
          ? `Latest: ${pendingEnqs[0].name || 'Contact'} (${pendingEnqs[0].type || 'General'})`
          : 'Open enquiries queue',
        count: totalNewEnqs || pendingEnqs.length
      });
    }
  }

  if (canRead('rescue_cases')) {
    const activeCases = (analyticsData?.rescueCasesByStatus || [])
      .filter((r) => ['reported', 'triaged'].includes(r.status))
      .reduce((acc, r) => acc + Number(r.count || 0), 0);
    if (activeCases > 0) {
      items.push({
        entity: 'rescue_cases',
        title: 'Rescue cases needing triage',
        detail: 'Reported or triaged wildlife/animal cases',
        count: activeCases
      });
    }
  }

  if (!items.length) {
    return emptyState('All caught up', 'No pending applications, enquiries or rescue cases need immediate triage.', {
      small: true,
      icon: 'overview'
    });
  }

  return items
    .map(
      (item) => `<a class="recent-row review-queue-row" href="#${h(item.entity)}">
        <div>
          <strong>${h(item.title)}</strong>
          <p>${h(item.detail)}</p>
        </div>
        <span class="status amber">${h(item.count)} pending</span>
      </a>`
    )
    .join('');
}

function renderFollowUps(operations) {
  if (!operations) return '';
  return `<section class="panel section-gap-bottom"><div class="panel-header"><div><h2>Follow-up workload</h2><p>Overdue means before today in India time.</p></div><button type="button" id="operationsReport" class="button subtle">Download summary</button></div>
    ${['applications', 'enquiries'].map(entity => {
      const data = operations[entity];
      return `<a class="recent-row review-queue-row" href="#${entity}"><div><strong>${entity === 'applications' ? 'Applications' : 'Enquiries'}</strong><p>${h(data.open)} open · ${h(data.mine)} mine · ${h(data.unassigned)} unassigned</p></div><span class="status ${data.overdue ? 'red' : 'green'}">${h(data.overdue)} overdue</span></a>`;
    }).join('')}
    <a class="recent-row review-queue-row" href="#rescue_cases"><div><strong>Rescue cases</strong><p>${h(operations.rescue.unassigned)} open, unassigned · ${h(operations.rescue.acknowledgedCount)} measured acknowledgements</p></div><strong>${operations.rescue.meanAcknowledgementHours == null ? 'No timing data' : h(operations.rescue.meanAcknowledgementHours) + ' h average'}</strong></a></section>`;
}

function renderNotificationSummary(counts) {
  if (!counts) return '';
  const states = [['pending_configuration','Awaiting configuration'], ['queued','Queued / retrying'], ['processing','Processing / review if stalled'], ['sent','Sent'], ['failed','Failed']];
  return `<section class="panel section-gap-bottom"><div class="panel-header"><div><h2>Notification delivery</h2><p>Email delivery is not configured. No messages are sent automatically.</p></div></div>${states.map(([key, label]) => `<div class="recent-row"><span>${h(label)}</span><strong>${h(counts[key] || 0)}</strong></div>`).join('')}</section>`;
}

function downloadOperationsReport(operations) {
  const rows = [['Area','Metric','Value']];
  for (const [area, metrics] of Object.entries(operations)) {
    for (const [metric, value] of Object.entries(metrics)) rows.push([area, metric, value ?? 'Not measured']);
  }
  const csv = rows.map(row => row.map(value => '"' + String(value).replaceAll('"', '""') + '"').join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], {type: 'text/csv;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'jpf-operations-summary.csv';
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

/**
 * Render the workspace overview dashboard with stats, SVG analytics charts, and action queue.
 */
export async function overview() {
  const request = ++state.request;
  loading();
  try {
    const [data, analytics] = await Promise.all([
      api('/api/admin/overview'),
      api('/api/admin/analytics').catch(() => null)
    ]);
    if (request !== state.request) return;

    const counts = data.counts || {};
    const cardList = [
      ['projects', 'Projects'],
      ['applications', 'Applications'],
      ['events', 'Events'],
      ['enquiries', 'Enquiries'],
      ['programs', 'Programs'],
      ['media', 'Media items'],
      ['registrations', 'Event registrations'],
      ['donations', 'Donation records']
    ].filter(([key]) => Object.prototype.hasOwnProperty.call(counts, key));

    const stat = cardList
      .map(([key, label]) => {
        const inner = `<div><small>${h(label)}</small><strong>${
          counts[key] === null || counts[key] === undefined ? '—' : h(counts[key])
        }</strong></div>${icon(key, 'stat-icon')}`;
        return canRead(key) ? `<a class="stat" href="#${key}">${inner}</a>` : `<div class="stat">${inner}</div>`;
      })
      .join('');

    const quick = [
      ['rescue_cases', 'Rescue cases', 'Log and triage reported animal rescues.'],
      ['campaigns', 'Campaigns', 'Manage fundraising goals and timelines.'],
      ['projects', 'Manage projects', 'Create an approved campaign record.'],
      ['featured-event', 'Homepage event', 'Choose the public event spotlight and button.'],
      ['events', 'Manage events', 'Plan community activities.'],
      ['media', 'Add media', 'Upload consented activity photos.'],
      ['applications', 'Review applications', 'Respond to interested volunteers.'],
      ['enquiries', 'Review enquiries', 'Manage contact and CSR requests.'],
      ['settings', 'Website settings', 'Manage verified contact and mission copy.']
    ]
      .filter(([key]) => canRead(key))
      .slice(0, 6);

    const recentPanels = [
      ['applications', 'Recent applications', data.recentApplications],
      ['enquiries', 'Recent enquiries', data.recentEnquiries]
    ]
      .filter(([key]) => canRead(key))
      .map(
        ([key, label, items]) =>
          `<section class="panel"><div class="panel-header"><div><h2>${label}</h2><p>Most recent submissions</p></div><a href="#${key}">View all →</a></div>${recentRows(
            items,
            key
          )}</section>`
      )
      .join('');

    const chartsHtml = analytics
      ? `<section class="charts-grid" aria-label="Workspace analytics">
          ${
            canRead('donations')
              ? `<article class="panel chart-card">
                  <div class="panel-header"><div><h2>Monthly donations</h2><p>Verified &amp; completed (INR)</p></div><a href="#donations">Donations →</a></div>
                  <div class="chart-body">${renderMonthlyDonationsChart(analytics.monthlyDonations)}</div>
                </article>`
              : ''
          }
          ${
            canRead('applications') || canRead('enquiries')
              ? `<article class="panel chart-card">
                  <div class="panel-header"><div><h2>Submissions by status</h2><p>Applications &amp; enquiries</p></div></div>
                  <div class="chart-body">${renderHorizontalBars(
                    mergeSubmissions(analytics.applicationsByStatus, analytics.enquiriesByStatus),
                    'Submissions by status',
                    { new: '#b57b17', pending: '#b57b17', accepted: '#487626', resolved: '#487626', rejected: '#9a3d2f' }
                  )}</div>
                </article>`
              : ''
          }
          ${
            canRead('rescue_cases')
              ? `<article class="panel chart-card">
                  <div class="panel-header"><div><h2>Rescue cases by status</h2><p>Field &amp; rehabilitation pipeline</p></div><a href="#rescue_cases">Cases →</a></div>
                  <div class="chart-body">${renderHorizontalBars(
                    analytics.rescueCasesByStatus,
                    'Rescue cases by status',
                    { reported: '#b57b17', triaged: '#b57b17', in_care: '#345e86', rescued: '#487626', rehabilitated: '#487626', released: '#487626' }
                  )}</div>
                </article>`
              : ''
          }
        </section>`
      : '';

    const needsReviewHtml =
      canRead('applications') || canRead('enquiries') || canRead('rescue_cases')
        ? `<section class="panel section-gap-bottom"><div class="panel-header"><div><h2>Needs review</h2><p>Items awaiting staff action or triage</p></div></div>${renderNeedsReviewQueue(
            data,
            analytics
          )}</section>`
        : '';

    const firstName = state.user.name?.split(' ')[0] || 'there';
    $('content').innerHTML =
      heading(
        `Welcome, ${firstName}.`,
        'Review the Foundation’s content and operational records from one workspace.',
        '<button class="button subtle" data-action="refresh">Refresh</button>'
      ) +
      `<section aria-label="Workspace overview" class="stat-grid">${stat}</section>` +
      (canRead('featured-event') ? '<section class="panel spotlight-dashboard section-gap-bottom"><div><h2>Homepage event</h2><p>Select a scheduled event and decide whether its registration or details button appears on the public site.</p></div><a class="button primary" href="#featured-event">Manage homepage event</a></section>' : '') +
      chartsHtml +
      renderFollowUps(analytics?.operations) +
      renderNotificationSummary(data.notificationsByStatus) +
      needsReviewHtml +
      (recentPanels ? `<div class="overview-columns">${recentPanels}</div>` : '') +
      (quick.length
        ? `<section><div class="section-title"><div><h2>Quick actions</h2><p>Manage common tasks directly.</p></div></div><div class="quick-grid">${quick
            .map(([key, t, d]) => `<a class="quick-card" href="#${key}">${icon(key)}<strong>${h(t)}</strong><small>${h(d)}</small></a>`)
            .join('')}</div></section>`
        : '') +
      `<div class="notice section-gap"><strong>Publish only approved content.</strong> Impact figures, official contact details and photographs should be verified and reviewed before publication.</div>`;
    $('operationsReport')?.addEventListener('click', () => downloadOperationsReport(analytics.operations));
  } catch (error) {
    if (request === state.request && state.user) errorView(error.message);
  }
}
