import { state } from '../state.js';
import { CONFIG, statusLists, followUpEntities, terminalStatuses } from '../config/collections.js';
import { canDelete, canPublish, canWrite, canWriteRecord, roleNames } from '../rbac.js';
import { $, columnLabel, emptyState, formatDate, h, icon, indiaToday, statusBadge, truncate, valueOf } from '../utils.js';

/**
 * Format a single table cell value based on column semantics.
 */
export function cell(row, key, primary = false) {
  const value = valueOf(row, key);
  if (primary && state.route === 'media') {
    const localImage = row.type === 'image' && /^\/uploads\/[a-f0-9-]+\.(?:jpg|png|webp|gif)$/.test(row.url || '');
    return `<div class="media-cell">${
      localImage ? `<img class="media-thumb" src="${h(row.url)}" alt="" loading="lazy">` : icon('media', 'stat-icon')
    }<span>${h(truncate(value, 100) || '—')}</span></div>`;
  }
  if (state.route === 'users' && key === 'active' && state.user?.isOwner === true) return String(row.id) === String(state.user.id) ? '<span class="status green">Owner login</span>' : '<span class="status amber">Sign-in blocked</span>';
  if (state.route === 'donations' && key === 'status' && value === 'pending') return '<span class="status amber">Recorded · awaiting review</span>';
  if (['status', 'published', 'active', 'urgency', 'priority'].includes(key)) return statusBadge(value);
  if (key === 'follow_up_at') {
    const overdue = value && value < indiaToday() && !terminalStatuses[state.route]?.includes(row.status);
    return `${h(formatDate(value))}${overdue ? ' <span class="status red">Overdue</span>' : ''}`;
  }
  if (state.route === 'events' && key === 'start_at') {
    const raw = row.start_at || row.date;
    if (!raw) return '-';
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return h(formatDate(raw));
    const parsed = new Date(raw);
    return Number.isNaN(parsed.valueOf()) ? h(raw) : h(new Intl.DateTimeFormat('en-IN', {timeZone:'Asia/Kolkata', dateStyle:'medium', timeStyle:'short'}).format(parsed));
  }
  if (key === 'date' || key === 'start_date' || key === 'end_date' || key === 'created_at' || key === 'updated_at') {
    return h(formatDate(value, key === 'created_at' || String(value).includes('T')));
  }
  if (key === 'role') return h(roleNames[value] || value || '—');
  if (key === 'url') {
    return /^\/uploads\//.test(value)
      ? `<a href="${h(value)}" target="_blank" rel="noopener">Open file ↗</a>`
      : h(truncate(value) || '—');
  }
  if (['amount', 'goal_amount', 'raised_amount'].includes(key) && value !== '') {
    const num = Number(value);
    if (Number.isFinite(num)) {
      const formatted = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(num);
      if (state.route === 'campaigns' && key === 'raised_amount') {
        const goal = Number(row.goal_amount) || 0;
        const pct = goal > 0 ? Math.min(100, Math.round((num / goal) * 100)) : 0;
        return `<div class="campaign-progress-cell"><span>${h(formatted)} (${pct}%)</span><progress max="100" value="${pct}" aria-label="${pct}% of goal"></progress></div>`;
      }
      return h(formatted);
    }
  }
  if (['summary', 'description', 'bio', 'source', 'alt'].includes(key)) return h(truncate(value) || '—');
  return h(truncate(value, 120) || '—');
}

export function canBulkOperate(route) {
  const config = CONFIG[route];
  if (!config || config.readOnly) return false;
  return canWrite(route) || canDelete(route);
}

/**
 * Render the bulk action toolbar when one or more rows are selected.
 */
export function renderBulkBar() {
  const bar = $('bulkBar');
  if (!bar) return;
  const route = state.route;
  const count = state.selected.size;
  if (!count || !canBulkOperate(route)) {
    bar.hidden = true;
    bar.innerHTML = '';
    return;
  }

  const config = CONFIG[route];
  const hasStatus = Boolean(statusLists[route]) && canWrite(route);
  const hasPublished = route !== 'rescue_cases' && config.fields.some((f) => f.key === 'published') && canPublish();
  const statuses = statusLists[route] || [];

  bar.hidden = false;
  bar.innerHTML = `
    <div class="bulk-bar-info">
      <strong>${count}</strong> ${count === 1 ? 'record' : 'records'} selected
      <button class="text-button" type="button" data-action="clear-selection">Clear</button>
    </div>
    <div class="bulk-bar-actions">
      ${
        hasStatus
          ? `<select id="bulkStatusSelect" aria-label="Bulk status">
              <option value="">Set status…</option>
              ${statuses.map((s) => `<option value="${h(s)}">${h(s.replace(/_/g, ' '))}</option>`).join('')}
            </select>
            <button class="button subtle" type="button" data-action="bulk-status">Apply</button>`
          : ''
      }
      ${
        hasPublished
          ? `<button class="button subtle" type="button" data-action="bulk-publish">Publish</button>
             <button class="button subtle" type="button" data-action="bulk-unpublish">Unpublish</button>`
          : ''
      }
      ${canDelete(route) ? '<button class="button danger" type="button" data-action="bulk-delete">Delete</button>' : ''}
    </div>
  `;
}

/**
 * Render the collection table and pagination footer from server-paginated `state.items`.
 */
export function drawTable() {
  const route = state.route;
  const config = CONFIG[route];
  if (!config || !$('records')) return;

  const visible = state.items;
  const total = state.total;
  const pages = Math.max(1, Math.ceil(total / state.pageSize));
  state.page = Math.min(state.page, pages);
  const first = (state.page - 1) * state.pageSize;
  const showChecks = canBulkOperate(route);

  const hasActiveFilters =
    (route === 'rescue_cases' && state.rescueQueue !== 'all') ||
    (followUpEntities.includes(route) && state.followUpQueue !== 'all') ||
    Boolean(state.search.trim()) ||
    state.filterStatus !== 'all' ||
    (route === 'enquiries' && state.filterPriority !== 'all') ||
    state.filterPublished !== 'all' ||
    state.filterProgram !== 'all';

  if (!visible.length) {
    $('records').innerHTML = emptyState(
      hasActiveFilters ? 'No matching records' : `No ${config.label.toLowerCase()} yet`,
      hasActiveFilters
        ? 'Try changing your search or filter.'
        : 'Records will appear here after you add approved content or receive public submissions.',
      {
        icon: route,
        action: hasActiveFilters
          ? '<button class="button subtle" data-action="clear-filters">Clear filters</button>'
          : canWrite(route) && !config.noCreate
            ? `<button class="button primary" data-action="create">Add ${h(config.singular)}</button>`
            : ''
      }
    );
  } else {
    const allSelected = visible.length > 0 && visible.every((row) => state.selected.has(String(row.id)));
    $('records').innerHTML = `
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              ${
                showChecks
                  ? `<th scope="col" class="col-check"><input type="checkbox" class="row-check" id="selectAllRows" aria-label="Select all visible rows" ${
                      allSelected ? 'checked' : ''
                    }></th>`
                  : ''
              }
              ${config.cols.map((key) => `<th scope="col">${h(columnLabel(key))}</th>`).join('')}
              <th scope="col" class="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${visible
              .map((row) => {
                const rowId = String(row.id);
                const checked = state.selected.has(rowId);
                const showAcknowledgment = route === 'donations' && ['verified', 'completed'].includes(row.status) &&
                  row.notes?.trim() && row.currency === 'INR' && row.amount > 0 && row.reference?.trim();
                const showDelete =
                  canDelete(route) &&
                  !(route === 'users' && rowId === String(state.user.id)) &&
                  !(route === 'donations' && ['verified', 'completed', 'refunded'].includes(row.status));

                return `<tr class="${checked ? 'row-selected' : ''}">
                  ${
                    showChecks
                      ? `<td class="col-check" data-label="Select"><input type="checkbox" class="row-check" data-row-select="${h(rowId)}" aria-label="Select record" ${
                          checked ? 'checked' : ''
                        }></td>`
                      : ''
                  }
                  ${config.cols
                    .map(
                      (key, i) =>
                        `<td${i === 0 ? ' class="title-cell"' : ''} data-label="${h(columnLabel(key))}">${cell(row, key, i === 0)}</td>`
                    )
                    .join('')}
                  <td data-label="Actions">
                    <div class="record-actions">
                      ${
                        showAcknowledgment
                          ? `<a class="button subtle" href="/api/admin/donations/${h(rowId)}/receipt" target="_blank" rel="noopener">Acknowledgment</a>`
                          : ''
                      }
                      <button class="button subtle" data-action="edit" data-id="${h(rowId)}">${
                        canWriteRecord(route, row) ? (route === 'donations' && row.status === 'pending' ? 'Reconcile' : 'Edit') : 'View'
                      }</button>
                      ${
                        showDelete
                          ? `<button class="button subtle delete-button" data-action="delete" data-id="${h(rowId)}">Delete</button>`
                          : ''
                      }
                    </div>
                  </td>
                </tr>`;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  renderBulkBar();

  $('recordFooter').innerHTML = `
    <span>${total ? `${first + 1}–${first + visible.length} of ${total} ${total === 1 ? 'record' : 'records'}` : '0 records'}</span>
    <div class="pager">
      <label class="visually-hidden" for="pageSizeSelect">Rows per page</label>
      <select id="pageSizeSelect" aria-label="Rows per page" class="page-size-select">
        ${[12, 25, 50, 100]
          .map((size) => `<option value="${size}" ${state.pageSize === size ? 'selected' : ''}>${size} / page</option>`)
          .join('')}
      </select>
      <button class="button subtle" data-action="previous" ${state.page <= 1 ? 'disabled' : ''}>Previous</button>
      <span>Page ${state.page} / ${pages}</span>
      <button class="button subtle" data-action="next" ${state.page >= pages ? 'disabled' : ''}>Next</button>
    </div>
  `;
}
