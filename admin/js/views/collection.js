import { state } from '../state.js';
import { CONFIG, statusLists, followUpEntities, donationStatusLabels } from '../config/collections.js';
import { canDelete, canExport, canRead, canWrite } from '../rbac.js';
import { api, apiBlob, getRelation, refreshBadges } from '../api.js';
import { $, errorView, h, heading, loading } from '../utils.js';
import { askConfirm } from '../components/dialog.js';
import { notice } from '../components/toast.js';
import { drawTable, renderBulkBar } from '../components/table.js';

let searchDebounceTimer = null;
let onRefreshNav = () => {};

export function setCollectionCallbacks({ refreshNav }) {
  if (refreshNav) onRefreshNav = refreshNav;
}

function entityHasField(route, fieldKey) {
  const cfg = CONFIG[route];
  return Boolean(cfg?.fields?.some((f) => f.key === fieldKey) || cfg?.cols?.includes(fieldKey));
}

function buildSortParam(route) {
  const cfg = CONFIG[route];
  const firstCol = cfg?.cols?.[0] || 'created_at';
  if (state.sort === 'new') return '-created_at';
  if (state.sort === 'old') return 'created_at';
  if (state.sort === 'az') return firstCol;
  if (state.sort === 'za') return `-${firstCol}`;
  return '';
}

function buildQueryParams(route) {
  const params = new URLSearchParams();
  params.set('limit', String(state.pageSize));
  params.set('offset', String((state.page - 1) * state.pageSize));

  const q = state.search.trim();
  if (q) params.set('q', q);
  if (route === 'rescue_cases' && state.rescueQueue !== 'all') params.set('queue', state.rescueQueue);
  if (followUpEntities.includes(route) && state.followUpQueue !== 'all') params.set('queue', state.followUpQueue);

  if (state.filterStatus !== 'all' && statusLists[route]) {
    params.set('status', state.filterStatus);
  }
  if (route === 'enquiries' && state.filterPriority !== 'all') params.set('priority', state.filterPriority);
  if (route === 'rescue_cases' && state.filterUrgency !== 'all') params.set('urgency', state.filterUrgency);
  if (route === 'registrations' && state.filterEvent !== 'all') params.set('event_id', state.filterEvent);
  if (state.filterPublished !== 'all' && entityHasField(route, 'published')) {
    params.set('published', state.filterPublished);
  }
  if (state.filterProgram !== 'all' && entityHasField(route, 'program_id')) {
    params.set('program_id', state.filterProgram);
  }

  const sort = buildSortParam(route);
  if (sort) params.set('sort', sort);
  return params.toString();
}

function drawCollectionShell() {
  const route = state.route;
  const config = CONFIG[route];
  const reportLink = route === 'documents' && canRead('operations-report')
    ? '<a class="button secondary" href="#operations-report">Operations summary</a>'
    : '';
  const actions = `${reportLink}${canExport(route) ? '<button class="button subtle" data-action="export">Export redacted CSV</button>' : ''}<button class="button subtle" data-action="refresh">Refresh</button>${
    canWrite(route) && !config.noCreate ? `<button class="button primary" data-action="create">+ Add ${h(config.singular)}</button>` : ''
  }`;

  const warning =
    route === 'users' && state.user.isOwner === true
      ? '<div class="notice"><strong>Owner-only access active.</strong> Other staff accounts are retained for history and assignments but cannot sign in.</div>'
      : route === 'donations'
      ? '<div class="notice"><strong>Offline reconciliation.</strong> Match the amount and reference to approved evidence, then add notes and mark the record Verified. Verified and completed records can generate a non-tax acknowledgment.</div>'
      : !canWrite(route)
        ? '<div class="notice">Your current staff role has read-only access to this module.</div>'
        : state.user.role === 'editor'
          ? '<div class="notice">You can create and edit draft content. Published content requires a reviewer or administrator.</div>'
          : '';

  const hasStatus = Boolean(statusLists[route]);
  const hasProgram = entityHasField(route, 'program_id');
  const hasPublished = entityHasField(route, 'published');
  const programs = state.relations.programs || [];

  $('content').innerHTML =
    heading(config.label, config.desc, (route === 'events' && state.user.role === 'admin' ? '<a class="button secondary" href="#featured-event">Homepage event</a>' : route === 'media' ? '<a class="button secondary" href="#media">Gallery view</a>' : '') + (route === 'events' && ['admin','coordinator'].includes(state.user.role) ? '<a class="button secondary" href="#event-workspace">Calendar & check-in</a>' : route === 'projects' && state.user.role === 'admin' ? '<a class="button secondary" href="#projects-workspace">Progress & milestones</a>' : route === 'applications' ? '<a class="button secondary" href="#volunteer-workspace">Profiles & attendance</a>' : '') + actions) +
    warning +
    ((route === 'rescue_cases' || followUpEntities.includes(route)) && !state.relations.rescueAssignees
      ? '<div class="notice warning" role="alert">Staff list unavailable. Existing assignments will be kept. Select Refresh to retry.</div>'
      : '') +
    `<section class="table-shell">
      <div class="table-tools">
        <div class="table-tools-left">
          <label for="search" class="visually-hidden">Search records</label>
          <input id="search" value="${h(state.search)}" placeholder="Search records… ( / )" type="search" aria-label="Search records">
          ${route === 'rescue_cases' ? `<select id="rescueQueue" aria-label="Rescue queue">
            <option value="all">All rescue cases</option>
            <option value="urgent">Urgent · high or critical, open</option>
            <option value="unassigned">Unassigned · open</option>
          </select>` : ''}
          ${followUpEntities.includes(route) ? `<select id="followUpQueue" aria-label="Follow-up queue">
            <option value="all">All records</option><option value="mine">My open records</option>
            <option value="unassigned">Unassigned</option><option value="overdue">Overdue</option>
          </select>` : ''}
          ${route === 'enquiries' ? `<select id="filterPriority" aria-label="Filter by priority"><option value="all">All priorities</option>${['low','normal','high','urgent'].map(value=>`<option value="${value}" ${state.filterPriority===value?'selected':''}>${h(value)}</option>`).join('')}</select>` : ''}
          ${route === 'rescue_cases' ? `<select id="filterUrgency" aria-label="Filter by urgency"><option value="all">All urgencies</option>${['low','medium','high','critical'].map(value=>`<option value="${value}" ${state.filterUrgency===value?'selected':''}>${h(value)}</option>`).join('')}</select>` : ''}
          ${route === 'registrations' ? `<select id="filterEvent" aria-label="Filter by event"><option value="all">All events</option>${(state.relations.events || []).map(ev => `<option value="${h(ev.id)}" ${String(state.filterEvent)===String(ev.id)?'selected':''}>${h(ev.title || ev.id)}</option>`).join('')}</select>` : ''}
          ${
            hasStatus
              ? `<select id="filterStatus" aria-label="Filter by status">
                  <option value="all">All statuses</option>
                  ${statusLists[route]
                    .map(
                      (s) =>
                        `<option value="${h(s)}" ${state.filterStatus === s ? 'selected' : ''}>${h(
                          route === 'donations' ? donationStatusLabels[s] : s.replace(/_/g, ' ')
                        )}</option>`
                    )
                    .join('')}
                </select>`
              : ''
          }
          ${
            hasProgram
              ? `<select id="filterProgram" aria-label="Filter by program">
                  <option value="all">All programs</option>
                  ${programs
                    .map(
                      (p) =>
                        `<option value="${h(p.id)}" ${String(state.filterProgram) === String(p.id) ? 'selected' : ''}>${h(
                          p.title || p.name || p.id
                        )}</option>`
                    )
                    .join('')}
                </select>`
              : ''
          }
          ${
            hasPublished
              ? `<select id="filterPublished" aria-label="Filter by publication">
                  <option value="all" ${state.filterPublished === 'all' ? 'selected' : ''}>All visibility</option>
                  <option value="1" ${state.filterPublished === '1' ? 'selected' : ''}>Published</option>
                  <option value="0" ${state.filterPublished === '0' ? 'selected' : ''}>Draft</option>
                </select>`
              : ''
          }
        </div>
        <div class="table-tools-right">
          <select id="sort" aria-label="Sort records">
            <option value="default">Default order</option>
            <option value="new">Newest first</option>
            <option value="old">Oldest first</option>
            <option value="az">A–Z</option>
            <option value="za">Z–A</option>
          </select>
        </div>
      </div>
      <div id="bulkBar" class="bulk-bar" hidden></div>
      <div id="records"></div>
      <div class="table-footer" id="recordFooter"></div>
    </section>`;

  $('sort').value = state.sort;
  if (followUpEntities.includes(route)) {
    $('followUpQueue').value = state.followUpQueue;
    $('followUpQueue').addEventListener('change', event => {
      state.followUpQueue = event.target.value;
      state.selected.clear();
      state.page = 1;
      renderBulkBar();
      fetchCollectionPage(route);
    });
  }
  if (route === 'rescue_cases') {
    $('rescueQueue').value = state.rescueQueue;
    $('rescueQueue').addEventListener('change', (event) => {
      state.rescueQueue = event.target.value;
      state.selected.clear();
      renderBulkBar();
      state.page = 1;
      fetchCollectionPage(route);
    });
  }

  $('search')?.addEventListener('input', (e) => {
    state.search = e.target.value;
    state.page = 1;
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = setTimeout(() => {
      fetchCollectionPage(route);
    }, 240);
  });

  $('filterStatus')?.addEventListener('change', (e) => {
    state.filterStatus = e.target.value;
    state.page = 1;
    fetchCollectionPage(route);
  });
  $('filterPriority')?.addEventListener('change', e => {
    state.filterPriority=e.target.value; state.page=1; state.selected.clear(); renderBulkBar(); fetchCollectionPage(route);
  });
  $('filterUrgency')?.addEventListener('change', e => {
    state.filterUrgency = e.target.value; state.page = 1; state.selected.clear(); renderBulkBar(); fetchCollectionPage(route);
  });
  $('filterEvent')?.addEventListener('change', e => {
    state.filterEvent = e.target.value; state.page = 1; state.selected.clear(); renderBulkBar(); fetchCollectionPage(route);
  });

  $('filterProgram')?.addEventListener('change', (e) => {
    state.filterProgram = e.target.value;
    state.page = 1;
    fetchCollectionPage(route);
  });

  $('filterPublished')?.addEventListener('change', (e) => {
    state.filterPublished = e.target.value;
    state.page = 1;
    fetchCollectionPage(route);
  });

  $('sort')?.addEventListener('change', (e) => {
    state.sort = e.target.value;
    state.page = 1;
    fetchCollectionPage(route);
  });

  $('content').querySelector('.table-shell')?.addEventListener('change', handleTableChange);
}

function handleTableChange(event) {
  const target = event.target;
  if (target.id === 'pageSizeSelect') {
    state.pageSize = Number(target.value) || 12;
    state.page = 1;
    fetchCollectionPage(state.route);
    return;
  }
  if (target.id === 'selectAllRows') {
    for (const row of state.items) {
      const id = String(row.id);
      if (target.checked) state.selected.add(id);
      else state.selected.delete(id);
    }
    drawTable();
    return;
  }
  if (target.dataset.rowSelect) {
    const id = String(target.dataset.rowSelect);
    if (target.checked) state.selected.add(id);
    else state.selected.delete(id);
    drawTable();
  }
}

/**
 * Fetch only the current page of records using server-side query params without re-rendering toolbar inputs.
 */
export async function fetchCollectionPage(routeName = state.route) {
  const request = ++state.request;
  try {
    const query = buildQueryParams(routeName);
    const response = await api(`/api/admin/${routeName}?${query}`);
    if (request !== state.request) return;
    state.items = Array.isArray(response) ? response : response.items || [];
    state.total = Number(response.total ?? state.items.length);
    drawTable();
  } catch (error) {
    if (request === state.request && state.user) errorView(error.message);
  }
}

/**
 * Load a collection view (resets filters when switching routes, preserves when refreshing).
 */
export async function collection(routeName, reset = true) {
  const request = ++state.request;
  if (reset) {
    state.rescueQueue = 'all';
    state.followUpQueue = 'all';
    state.search = '';
    state.filterStatus = 'all';
    state.filterPriority = 'all';
    state.filterUrgency = 'all';
    state.filterEvent = 'all';
    state.filterPublished = 'all';
    state.filterProgram = 'all';
    state.sort = 'default';
    state.page = 1;
    state.selected.clear();
  }
  loading();
  try {
    const cfg = CONFIG[routeName];
    const relationLoads = [];
    if (cfg.fields.some((f) => f.collection === 'programs')) relationLoads.push(getRelation('programs'));
    if (cfg.fields.some((f) => f.collection === 'events')) relationLoads.push(getRelation('events'));
    if (cfg.fields.some((f) => f.collection === 'campaigns')) relationLoads.push(getRelation('campaigns'));
    if (cfg.fields.some((f) => f.collection === 'users')) relationLoads.push(getRelation('users'));

    const query = buildQueryParams(routeName);
    const staff = routeName === 'rescue_cases' || followUpEntities.includes(routeName)
      ? api('/api/admin/rescue-assignees').then((r) => Array.isArray(r.items) ? r.items : null).catch(() => null)
      : null;
    const [response, assignees] = await Promise.all([api(`/api/admin/${routeName}?${query}`), staff, ...relationLoads]);
    if (request !== state.request) return;
    if (routeName === 'rescue_cases' || followUpEntities.includes(routeName)) state.relations.rescueAssignees = assignees;

    state.items = Array.isArray(response) ? response : response.items || [];
    state.total = Number(response.total ?? state.items.length);
    drawCollectionShell();
    drawTable();
  } catch (error) {
    if (request === state.request && state.user) errorView(error.message);
  }
}

export async function deleteRecord(row) {
  const route = state.route;
  if (!canDelete(route) || !row) return;
  const name = row.title || row.name || row.label || CONFIG[route].singular;
  if (
    !(await askConfirm(
      `Delete ${CONFIG[route].singular}?`,
      `This will remove “${name}” from the workspace. Confirm only if this is intended.`
    ))
  ) {
    return;
  }
  try {
    await api(`/api/admin/${route}/${encodeURIComponent(row.id)}`, { method: 'DELETE' });
    delete state.relations[route];
    state.selected.delete(String(row.id));
    notice('Record deleted.');
    await refreshBadges();
    onRefreshNav();
    await fetchCollectionPage(route);
  } catch (error) {
    notice(error.message, 'error');
  }
}

export async function exportCsv() {
  const entity = state.route;
  if (!canExport(entity)) return;
  const rows = state.items;
  if (!rows.length) {
    notice('There are no matching records to export.');
    return;
  }
  if (
    !(await askConfirm(
      'Export a redacted report?',
      `Export ${rows.length} visible records. Contact details, internal notes and other confidential fields are intentionally excluded. Keep downloaded reports private.`,
      'Export CSV'
    ))
  ) {
    return;
  }
  try {
    const { blob, headers } = await apiBlob(`/api/admin/export/${entity}`, {
      method: 'POST',
      headers: { Accept: 'text/csv' },
      body: { ids: rows.map((row) => String(row.id)) }
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jpf-${entity}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
    notice(`Exported ${headers.get('X-Export-Rows') || rows.length} records with confidential fields removed.`);
  } catch (error) {
    notice(error.message, 'error');
  }
}

export async function handleBulkAction(action) {
  const route = state.route;
  const ids = [...state.selected];
  if (!ids.length) return;

  let payload = null;
  if (action === 'bulk-status') {
    const nextStatus = $('bulkStatusSelect')?.value;
    if (!nextStatus) {
      notice('Choose a status first.', 'error');
      return;
    }
    payload = { action: 'status', ids, status: nextStatus };
  } else if (action === 'bulk-publish') {
    payload = { action: 'published', ids, published: true };
  } else if (action === 'bulk-unpublish') {
    payload = { action: 'published', ids, published: false };
  } else if (action === 'bulk-delete') {
    const ok = await askConfirm(
      `Delete ${ids.length} selected ${ids.length === 1 ? 'record' : 'records'}?`,
      `This will soft-delete ${ids.length} selected ${CONFIG[route]?.label?.toLowerCase() || 'records'}.`,
      'Delete selected'
    );
    if (!ok) return;
    payload = { action: 'soft_delete', ids };
  }

  if (!payload) return;

  try {
    const res = await api(`/api/admin/bulk/${route}`, { method: 'POST', body: payload });
    state.selected.clear();
    renderBulkBar();
    delete state.relations[route];
    notice(`Updated ${res.updated ?? ids.length} ${res.updated === 1 ? 'record' : 'records'}.`);
    await refreshBadges();
    onRefreshNav();
    await fetchCollectionPage(route);
  } catch (error) {
    notice(error.message, 'error');
  }
}
