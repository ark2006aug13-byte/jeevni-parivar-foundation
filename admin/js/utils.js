import { state } from './state.js';
import { CONFIG, labels, navTitles } from './config/collections.js';
import { roleNames } from './rbac.js';

export const $ = (id) => document.getElementById(id);

export const escapeHTML = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const h = escapeHTML;

export const iconPaths = {
  overview:
    '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  cms: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 9v11"/>',
  'featured-event': '<path d="m12 3 2.8 5.8 6.4.9-4.6 4.5 1.1 6.3-5.7-3-5.7 3 1.1-6.3L2.8 9.7l6.4-.9z"/>',
  assistants: '<rect x="8" y="3" width="8" height="6" rx="2"/><path d="M12 9v4M5 17v-4h14v4"/><rect x="2" y="17" width="6" height="4" rx="1"/><rect x="16" y="17" width="6" height="4" rx="1"/>',
  programs:
    '<path d="M12 22c0-6 1-10 6-13"/><path d="M12 13C5 14 2 9 3 3c6-1 12 2 9 10zM15 16c0-8 5-13 8-12 0 7-2 12-8 12z"/>',
  projects: '<path d="M3 7h7l2 2h9v11H3zM3 7V4h7l2 2h9v3"/>',
  campaigns: '<path d="M3 11v2a1 1 0 0 0 1 1h3l5 4V6L7 10H4a1 1 0 0 0-1 1z"/><path d="M16 8.8a5 5 0 0 1 0 6.4M19 6a9 9 0 0 1 0 12"/>',
  events: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18M8 14h2M14 14h2M8 17h2"/>',
  media: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m3 17 6-6 4 4 3-3 5 5"/>',
  stories: '<path d="M5 3h14v18H5zM8 7h8M8 11h8M8 15h5"/>',
  metrics: '<path d="M3 3v18h18M7 17v-5M12 17V8M17 17V5"/>',
  documents: '<path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6M9 16h6"/>',
  team: '<circle cx="9" cy="8" r="3"/><path d="M3 19v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 1 1-1 6M17 14a5 5 0 0 1 4 5"/>',
  policies: '<path d="m12 3 8 3v6c0 5-5 8-8 9-3-1-8-4-8-9V6zM9 12l2 2 4-4"/>',
  rescue_cases: '<path d="M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.5-7 10-7 10z"/><path d="M12 8v6M9 11h6"/>',
  applications: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2M9 10h6M9 14h6M9 18h4"/>',
  enquiries: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  registrations: '<path d="M8 4h12v16H8M4 7h8v4H4zM4 15h8v4H4zM15 8h2M15 16h2"/>',
  donations: '<path d="M12 21s-9-5-9-11a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 6-9 11-9 11z"/>',
  users: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
  audit: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>',
  settings:
    '<circle cx="12" cy="12" r="3"/><path d="m9 3-1 3-3 1v3l-2 2 2 2v3l3 1 1 3h6l1-3 3-1v-3l2-2-2-2V7l-3-1-1-3z"/>',
  empty: '<path d="M4 5h16v14H4zM4 14h5l2 3h2l2-3h5M7 8h10"/>'
};

export function icon(name, cls = 'nav-icon') {
  return `<span class="${cls}" aria-hidden="true"><svg viewBox="0 0 24 24">${iconPaths[name] || iconPaths.empty}</svg></span>`;
}

export function titleOf(route) {
  return navTitles[route] || CONFIG[route]?.label || 'Workspace';
}

export function heading(title, desc, actions = '') {
  return `<div class="page-head"><div><h1>${h(title)}</h1><p>${h(desc)}</p></div>${actions ? `<div class="head-actions">${actions}</div>` : ''}</div>`;
}

export function emptyState(title, desc, options = {}) {
  return `<div class="empty-state${options.small ? ' small' : ''}">${icon(options.icon || 'empty', 'stat-icon')}<h3>${h(title)}</h3><p>${h(desc)}</p>${options.action || ''}</div>`;
}

export function loading(msg = 'Loading records…') {
  $('content').innerHTML = `<div class="loading"><span class="spinner" aria-hidden="true"></span>${h(msg)}</div>`;
}

export function errorView(message) {
  $('content').innerHTML =
    heading(titleOf(state.route), 'The workspace could not load this module.') +
    `<div class="notice error" role="alert">${h(message)}</div><button class="button primary" data-action="refresh">Try again</button>`;
}

export function formatDate(value, withTime = false) {
  if (!value) return '—';
  const str = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [y, m, d] = str.split('-').map(Number);
    return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(y, m - 1, d));
  }
  const parsed = new Date(str.includes('T') || str.endsWith('Z') ? str : str.replace(' ', 'T') + 'Z');
  return Number.isNaN(parsed.getTime())
    ? str
    : new Intl.DateTimeFormat('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {})
      }).format(parsed);
}

export function statusBadge(value) {
  const key = String(value ?? '').replace(/_/g, ' ').toLowerCase();
  const green = [
    'published',
    'accepted',
    'confirmed',
    'completed',
    'attended',
    'active',
    'registered',
    'responded',
    'reviewed',
    'onboarded',
    'paid',
    'closed',
    'verified',
    'rescued',
    'rehabilitated',
    'released',
    'resolved'
  ];
  const amber = ['pending', 'new', 'shortlisted', 'waitlisted', 'planned', 'in progress', 'draft', 'reported', 'triaged', 'paused', 'medium', 'high'];
  const red = ['declined', 'cancelled', 'failed', 'inactive', 'refunded', 'rejected', 'critical', 'urgent', 'archived'];
  const blue = ['ongoing', 'in care', 'reviewing', 'open', 'low'];
  const color = green.includes(key) ? 'green' : amber.includes(key) ? 'amber' : red.includes(key) ? 'red' : blue.includes(key) ? 'blue' : '';
  return `<span class="status ${color}">${h(key || 'Unknown')}</span>`;
}

export function relationName(key, value) {
  const map = { program_id: 'programs', event_id: 'events', campaign_id: 'campaigns', assigned_to: 'rescueAssignees' };
  if (key === 'assigned_to' && !value) return 'Unassigned';
  const type = map[key];
  if (!type || !value) return value;
  const match = state.relations[type]?.find((x) => String(x.id) === String(value));
  return match?.title || match?.name || (key === 'assigned_to' ? 'Assigned (name unavailable)' : value);
}

export function columnLabel(key) {
  return labels[key] || key.replace(/_/g, ' ').replace(/^./, (x) => x.toUpperCase());
}

export function valueOf(row, key) {
  const value = row[key];
  if (key === 'published') return value ? 'Published' : 'Draft';
  if (key === 'active') return value ? 'Active' : 'Inactive';
  if (['program_id', 'event_id', 'campaign_id', 'assigned_to'].includes(key)) return relationName(key, value) || '';
  return value === null || value === undefined ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
}

export function truncate(value, len = 95) {
  const s = String(value ?? '');
  return s.length > len ? s.slice(0, len - 1) + '…' : s;
}

export function safeText(value) {
  return value === undefined || value === null ? '' : String(value);
}

export function slugify(text) {
  return text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/[\s-]+/g, '-')
    .slice(0, 100);
}

export function dateInput(value, type) {
  const s = safeText(value);
  if (type === 'date') return s.slice(0, 10);
  if (type === 'datetime-ist') {
    if (!s) return '';
    if (/Z$|[+-]\d{2}:\d{2}$/.test(s)) {
      const d = new Date(s);
      if (!Number.isNaN(d.valueOf())) return new Date(d.valueOf() + 19800000).toISOString().slice(0, 16);
    }
    return s.replace(' ', 'T').slice(0, 16);
  }
  if (type === 'datetime-local') {
    if (!s) return '';
    if (s.endsWith('Z') || /[+-]\d{2}:\d{2}$/.test(s)) {
      const d = new Date(s);
      if (!Number.isNaN(d.valueOf())) {
        return new Date(d.valueOf() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      }
    }
    return s.replace(' ', 'T').slice(0, 16);
  }
  return s;
}

export function isImagePreviewable(url) {
  if (!url) return false;
  const s = String(url).trim();
  if (!s) return false;
  return /\.(?:jpg|jpeg|png|webp|gif)(?:\?.*)?$/i.test(s) || /^data:image\//i.test(s);
}

export { roleNames };

export const indiaToday = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
}).format(new Date());
