import { state } from './state.js';
import { CONFIG, groupNav } from './config/collections.js';
import { canRead, roleNames } from './rbac.js';
import { api, refreshBadges, setSessionExpiredHandler } from './api.js';
import { $, h, icon, titleOf } from './utils.js';
import { notice } from './components/toast.js';
import { initConfirmDialog } from './components/dialog.js';
import { initEditor, openEditor, setEditorCallbacks } from './components/editor.js';
import { drawTable } from './components/table.js';
import { overview } from './views/overview.js';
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

function setNavOpen(open) {
  $('sidebar').classList.toggle('open', open);
  $('mobileBackdrop').hidden = !open;
  $('menuToggle').setAttribute('aria-expanded', String(open));
  $('menuToggle').setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
}

function renderNav() {
  $('navigation').innerHTML = groupNav
    .map(([label, entries]) => {
      const visible = entries.filter(canRead);
      if (!visible.length) return '';
      return `<div class="nav-group">${label === 'Workspace' ? '' : `<div class="nav-group-label">${h(label)}</div>`}${visible
        .map((key) => {
          const badge = state.badges[key];
          const badgeHtml = badge > 0 ? `<span class="nav-badge" aria-label="${h(badge)} pending">${h(badge)}</span>` : '';
          return `<a class="nav-link${key === state.route ? ' active' : ''}" href="#${key}" data-nav="${key}" ${
            key === state.route ? 'aria-current="page"' : ''
          }>${icon(key)}<span class="nav-label">${h(titleOf(key))}</span>${badgeHtml}</a>`;
        })
        .join('')}</div>`;
    })
    .join('');
}

function signInView(message = '') {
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
  $('userRole').textContent = roleNames[user.role] || user.role;
  $('avatar').textContent = (name.match(/\b[a-z0-9]/gi) || ['J']).slice(0, 2).join('').toUpperCase();
  renderNav();
  refreshBadges().then(renderNav).catch(() => {});
  route();
}

async function route() {
  if (!state.user) return;
  let key;
  try {
    key = decodeURIComponent(location.hash.slice(1) || 'overview');
  } catch {
    key = 'overview';
  }
  if (!canRead(key) || (!['overview', 'settings'].includes(key) && !CONFIG[key])) {
    key = 'overview';
  }
  state.route = key;
  state.items = [];
  state.total = 0;
  state.selected.clear();
  setNavOpen(false);
  $('crumb').textContent = titleOf(key);
  document.title = `${titleOf(key)} · Staff Workspace | JPF`;
  renderNav();

  if (key === 'overview') await overview();
  else if (key === 'settings') await settings();
  else await collection(key);
}

async function handleClick(event) {
  const button = event.target.closest('[data-action]');
  if (!button || button.disabled) return;
  const action = button.dataset.action;
  const row = state.items.find((x) => String(x.id) === String(button.dataset.id));

  if (action === 'refresh') {
    if (state.route === 'overview') await overview();
    else if (state.route === 'settings') await settings();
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
  onNewRecord: () => openEditor(),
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

$('menuToggle').addEventListener('click', () => setNavOpen(!$('sidebar').classList.contains('open')));
$('mobileBackdrop').addEventListener('click', () => setNavOpen(false));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('sidebar').classList.contains('open')) setNavOpen(false);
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
