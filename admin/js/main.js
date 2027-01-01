import { state } from './state.js';
import { CONFIG, groupNav, nestedNav } from './config/collections.js';
import { canRead, roleNames } from './rbac.js';
import { api, refreshBadges, setSessionExpiredHandler } from './api.js';
import { $, h, icon, titleOf } from './utils.js';
import { notice } from './components/toast.js';
import { initConfirmDialog } from './components/dialog.js';
import { initEditor, openEditor, setEditorCallbacks } from './components/editor.js';
import { drawTable } from './components/table.js';
import { featuredEvent } from './views/featured-event.js';
import { cms, leaveCms } from './views/cms.js';
import { mediaLibrary, leaveMediaLibrary } from './views/media-library.js';
import { projectWorkspace } from './views/project-workspace.js';
import { volunteerWorkspace } from './views/volunteer-workspace.js';
import { eventWorkspace } from './views/event-workspace.js';
import { operationsReport, leaveOperationsReport } from './views/operations-report.js';
import { operationsAnalytics, leaveOperationsAnalytics } from './views/operations-analytics.js';
import { setupInvitationForm, staffAccess } from './views/staff-access.js';
import { overview } from './views/overview.js';
import { assistants, leaveAssistants } from './views/assistants.js';
import {
  collection,
  deleteRecord,
  exportCsv,
  fetchCollectionPage,
  handleBulkAction,
  setCollectionCallbacks
} from './views/collection.js';
import { downloadBackup, settings } from './views/settings.js';
import { initShortcuts } from './shortcuts.js';

let mediaTableView = false;

function setNavOpen(open) {
  $('sidebar').classList.toggle('open', open);
  $('mobileBackdrop').hidden = !open;
  $('menuToggle').setAttribute('aria-expanded', String(open));
  $('menuToggle').setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
}

function closeNavWithFocus() {
  setNavOpen(false);
  $('menuToggle').focus();
}

function renderNav() {
  const focusedLink = $('navigation').contains(document.activeElement) ? document.activeElement.dataset.nav : null;
  const link = (key, child = false) => {
    const badge = state.badges[key];
    return `<a class="nav-link${child ? ' nav-child' : ''}${key === state.route ? ' active' : ''}" href="#${key}" data-nav="${key}" ${key === state.route ? 'aria-current="page"' : ''}>${child ? '' : icon(key)}<span class="nav-label">${h(titleOf(key))}</span>${badge > 0 ? `<span class="nav-badge" aria-label="${h(badge)} pending">${h(badge)}</span>` : ''}</a>`;
  };
  $('navigation').innerHTML = groupNav.map(([label, entries]) => {
    const links = entries.map(key => (canRead(key) ? link(key) : '') + (nestedNav[key] || []).filter(canRead).map(child => link(child, true)).join('')).join('');
    return links ? `<div class="nav-group"><div class="nav-group-label">${h(label)}</div>${links}</div>` : '';
  }).join('');
  if (focusedLink) $('navigation').querySelector(`[data-nav="${CSS.escape(focusedLink)}"]`)?.focus({ preventScroll: true });
}

function signInView(message = '') {
  leaveAssistants();
  leaveCms(true);
  leaveMediaLibrary();
  leaveOperationsReport();
  leaveOperationsAnalytics();
  $('content').replaceChildren();
  $('editorBody')?.replaceChildren();
  state.user = null;
  state.csrf = null;
  state.items = [];
  state.total = 0;
  state.relations = {};
  state.badges = {};
  state.selected.clear();
  state.request++;
  $('boot').hidden = true;
  $('app').hidden = true;
  $('login').hidden = false;
  setNavOpen(false);
  if ($('editor')?.open) $('editor').close();
  if ($('confirm')?.open) $('confirm').close();
  $('loginError').hidden = !message;
  $('loginError').textContent = message;
  $('loginPassword').value = '';
  $('loginEmail').focus({ preventScroll: true });
}

function showApp(user) {
  if (!user || !user.role) {
    signInView('The server did not return a valid staff session.');
    return;
  }
  state.user = user;
  $('boot').hidden = true;
  $('login').hidden = true;
  $('app').hidden = false;
  const name = user.name || user.email || 'Staff member';
  $('userName').textContent = name;
  $('userRole').textContent = user.isOwner === true ? 'Foundation owner' : roleNames[user.role] || user.role;
  $('avatar').textContent = (name.match(/\b[a-z0-9]/gi) || ['J']).slice(0, 2).join('').toUpperCase();
  renderNav();
  refreshBadges().then(renderNav).catch(() => {});
  route();
}

async function route() {
  if (!state.user) return;
  leaveAssistants();
  leaveMediaLibrary();
  leaveOperationsReport();
  leaveOperationsAnalytics();
  if (['operations-report','operations-analytics','users'].includes(state.route)) $('content').replaceChildren();
  let key;
  try {
    key = decodeURIComponent(location.hash.slice(1) || 'overview');
  } catch {
    key = 'overview';
  }
  mediaTableView = key === 'media?view=table';
  if (mediaTableView) key = 'media';
  const reportId = /^operations-report\/([a-f0-9-]{36})$/.exec(key)?.[1];
  if (reportId) key = 'operations-report';
  if (!canRead(key) || (!['overview', 'settings', 'assistants', 'featured-event', 'cms','projects-workspace','volunteer-workspace','event-workspace','operations-report','operations-analytics'].includes(key) && !CONFIG[key])) {
    key = 'overview';
  }
  state.route = key;
  state.items = [];
  state.total = 0;
  state.selected.clear();
  const focusContent = $('sidebar').contains(document.activeElement);
  setNavOpen(false);
  if (focusContent) $('main').focus({ preventScroll: true });
  $('crumb').textContent = titleOf(key);
  document.title = `${titleOf(key)} · Staff Workspace | JPF`;
  renderNav();

  if (key === 'overview') await overview();
  else if (key === 'assistants') await assistants();
  else if (key === 'settings') await settings();
  else if (key === 'featured-event') await featuredEvent();
  else if (key === 'cms') cms();
  else if (key === 'media' && !mediaTableView) await mediaLibrary();
  else if (key === 'projects-workspace') await projectWorkspace();
  else if (key === 'volunteer-workspace') await volunteerWorkspace();
  else if (key === 'event-workspace') await eventWorkspace();
  else if (key === 'operations-report') await operationsReport(reportId);
  else if (key === 'operations-analytics') await operationsAnalytics();
  else if (key === 'users' && state.user.isOwner) await staffAccess();
  else await collection(key);
}

async function handleClick(event) {
  const button = event.target.closest('[data-action]');
  if (!button || button.disabled) return;
  const action = button.dataset.action;
  const row = state.items.find((x) => String(x.id) === String(button.dataset.id));

  if (action === 'refresh') {
    if (state.route === 'overview') await overview();
    else if (state.route === 'assistants') await assistants();
    else if (state.route === 'settings') await settings();
    else if (state.route === 'featured-event') await featuredEvent();
    else if (state.route === 'cms') cms();
    else if (state.route === 'media' && !mediaTableView) await mediaLibrary();
    else if (state.route === 'projects-workspace') await projectWorkspace();
    else if (state.route === 'volunteer-workspace') await volunteerWorkspace();
    else if (state.route === 'event-workspace') await eventWorkspace();
    else if (['operations-report', 'operations-analytics'].includes(state.route) || (state.route === 'users' && state.user.isOwner)) await route();
    else await collection(state.route, false);
  } else if (action === 'create') {
    await openEditor();
  } else if (action === 'edit' && row) {
    await openEditor(row);
  } else if (action === 'delete') {
    await deleteRecord(row);
  } else if (action === 'export') {
    await exportCsv();
  } else if (action === 'backup') {
    await downloadBackup();
  } else if (action === 'previous') {
    if (state.page > 1) {
      state.page--;
      await fetchCollectionPage(state.route);
    }
  } else if (action === 'next') {
    const pages = Math.max(1, Math.ceil(state.total / state.pageSize));
    if (state.page < pages) {
      state.page++;
      await fetchCollectionPage(state.route);
    }
  } else if (action === 'clear-filters') {
    await collection(state.route, true);
  } else if (action === 'clear-selection') {
    state.selected.clear();
    drawTable();
  } else if (['bulk-status', 'bulk-publish', 'bulk-unpublish', 'bulk-delete'].includes(action)) {
    await handleBulkAction(action);
  }
}

setSessionExpiredHandler(signInView);
initConfirmDialog();
initEditor();
setEditorCallbacks({
  onSaved: (routeName) => fetchCollectionPage(routeName),
  onRefreshNav: renderNav
});
setCollectionCallbacks({ refreshNav: renderNav });
initShortcuts({
  onNewRecord: () => state.route === 'media' && !mediaTableView ? $('mlFiles')?.click() : openEditor(),
  onPrevPage: () => {
    if (state.page > 1) {
      state.page--;
      fetchCollectionPage(state.route);
    }
  },
  onNextPage: () => {
    const pages = Math.max(1, Math.ceil(state.total / state.pageSize));
    if (state.page < pages) {
      state.page++;
      fetchCollectionPage(state.route);
    }
  }
});

setupInvitationForm();

$('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  const button = form.querySelector('[type=submit]');
  button.disabled = true;
  $('loginError').hidden = true;
  try {
    const data = await api('/api/admin/login', {
      method: 'POST',
      body: { email: $('loginEmail').value.trim(), password: $('loginPassword').value }
    });
    $('loginPassword').value = '';
    $('acceptInvitation').reset();
    $('acceptInvitation').parentElement.open = false;
    $('invitationAccepted').textContent = '';
    showApp(data.user || (await api('/api/admin/session')).user);
  } catch (error) {
    $('loginError').textContent = error.message;
    $('loginError').hidden = false;
  } finally {
    button.disabled = false;
  }
});

$('logout').addEventListener('click', async () => {
  try {
    await api('/api/admin/logout', { method: 'POST' });
    signInView();
    notice('Signed out.');
  } catch (error) {
    notice(error.message, 'error');
  }
});

$('showPassword').addEventListener('click', () => {
  const input = $('loginPassword');
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  $('showPassword').textContent = show ? 'Hide' : 'Show';
  $('showPassword').setAttribute('aria-label', show ? 'Hide password' : 'Show password');
});

document.querySelector('.skip').addEventListener('click', (event) => {
  event.preventDefault();
  if (!state.user) {
    $('loginEmail').focus();
    return;
  }
  setNavOpen(false);
  $('main').focus();
  $('main').scrollIntoView({ block: 'start' });
});
$('menuToggle').addEventListener('click', () => {
  if ($('sidebar').classList.contains('open')) {
    closeNavWithFocus();
    return;
  }
  setNavOpen(true);
  ($('navigation').querySelector('[aria-current="page"]') || $('sidebar').querySelector('a'))?.focus();
});
$('mobileBackdrop').addEventListener('click', closeNavWithFocus);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('sidebar').classList.contains('open')) closeNavWithFocus();
});
$('content').addEventListener('click', handleClick);
window.addEventListener('hashchange', route);

async function boot() {
  try {
    const session = await api('/api/admin/session');
    showApp(session.user);
  } catch {
    signInView();
  }
}

boot();
