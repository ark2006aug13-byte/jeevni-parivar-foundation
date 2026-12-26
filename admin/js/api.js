import { state } from './state.js';
import { canRead } from './rbac.js';

let onSessionExpired = () => {};

/**
 * Register a callback invoked when an authenticated API call returns 401.
 * @param {(message: string) => void} handler
 */
export function setSessionExpiredHandler(handler) {
  onSessionExpired = handler;
}

function buildHeaders(extra = {}, isJson = false) {
  const headers = { ...extra };
  if (isJson && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (state.csrf) {
    headers['X-CSRF-Token'] = state.csrf;
  }
  return headers;
}

async function rawFetch(path, options = {}) {
  const response = await fetch(path, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...options
  });
  if (response.status === 401 && !path.endsWith('/session') && !path.endsWith('/login')) {
    onSessionExpired('Your session expired. Please sign in again.');
  }
  return response;
}

/**
 * Perform a JSON API request against the admin backend.
 * @param {string} path
 * @param {RequestInit & { body?: unknown }} [options]
 */
export async function api(path, options = {}) {
  const hasBody = options.body !== undefined;
  const response = await rawFetch(path, {
    ...options,
    headers: buildHeaders({ Accept: 'application/json', ...options.headers }, hasBody),
    body: hasBody ? JSON.stringify(options.body) : undefined
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(
      typeof data.error === 'string' ? data.error : data.message || `Request failed (${response.status}).`
    );
    error.status = response.status;
    throw error;
  }
  if (data.csrf) state.csrf = data.csrf;
  return data;
}

/**
 * Perform a binary/CSV/SQLite download request with CSRF and session handling.
 * @param {string} path
 * @param {RequestInit & { body?: unknown }} [options]
 */
export async function apiBlob(path, options = {}) {
  const hasBody = options.body !== undefined;
  const response = await rawFetch(path, {
    ...options,
    headers: buildHeaders(options.headers, hasBody),
    body: hasBody ? JSON.stringify(options.body) : undefined
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const error = new Error(
      typeof data.error === 'string' ? data.error : data.message || `Request failed (${response.status}).`
    );
    error.status = response.status;
    throw error;
  }
  return { blob: await response.blob(), headers: response.headers };
}

/**
 * Upload a file using multipart/form-data.
 * @param {File} file
 */
export async function uploadMultipart(file) {
  const formData = new FormData();
  formData.append('file', file, file.name);
  const response = await rawFetch('/api/admin/upload', {
    method: 'POST',
    headers: buildHeaders({ Accept: 'application/json' }, false),
    body: formData
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(
      typeof data.error === 'string' ? data.error : data.message || `Upload failed (${response.status}).`
    );
    error.status = response.status;
    throw error;
  }
  if (data.csrf) state.csrf = data.csrf;
  return data;
}

/**
 * Fetch and cache relation options for select controls.
 * @param {string} collection
 */
export async function getRelation(collection) {
  if (state.relations[collection]) return state.relations[collection];
  try {
    const response = await api(`/api/admin/${collection}?limit=500`);
    return (state.relations[collection] = response.items || []);
  } catch {
    return [];
  }
}

/**
 * Refresh unread/new item counts for sidebar badges.
 */
export async function refreshBadges() {
  const targets = [
    ['applications', 'new'],
    ['enquiries', 'new'],
    ['rescue_cases', 'reported']
  ].filter(([entity]) => canRead(entity));

  const results = await Promise.allSettled(
    targets.map(async ([entity, statusValue]) => {
      const res = await api(`/api/admin/${entity}?status=${encodeURIComponent(statusValue)}&limit=1`);
      return [entity, Number(res.total || 0)];
    })
  );

  for (const res of results) {
    if (res.status === 'fulfilled') {
      const [entity, count] = res.value;
      state.badges[entity] = count;
    }
  }
}
