/**
 * Network API helpers for loading public foundation data and submitting forms.
 */

import { basePrograms, defaultSettings, listKeys, resetSearchCache, state } from './state.js';
import { text } from './utils.js';

export async function loadPublicData() {
  try {
    const response = await fetch('/api/public', {
      headers: { Accept: 'application/json' },
      cache: 'no-store'
    });
    if (!response.ok) throw new Error('Could not load website');
    const result = await response.json();
    if (!result || typeof result !== 'object') throw new Error('Invalid content');
    const payload = result.data && typeof result.data === 'object' ? result.data : result;

    state.data.settings = { ...defaultSettings, ...(payload.settings || {}) };
    for (const key of listKeys) {
      state.data[key] = Array.isArray(payload[key]) ? payload[key] : [];
    }
    state.data.featuredEvent = payload.featuredEvent && typeof payload.featuredEvent === 'object' && !Array.isArray(payload.featuredEvent)
      ? payload.featuredEvent : null;
    state.data.homepage = payload.homepage && typeof payload.homepage === 'object' && !Array.isArray(payload.homepage)
      ? payload.homepage : null;
    if (!state.data.programs.length) {
      state.data.programs = basePrograms.map((p) => ({ ...p, local: true }));
    }
    state.connected = true;
  } catch {
    state.connected = false;
    state.data.featuredEvent = null;
    state.data.homepage = null;
  } finally {
    state.loadFinished = true;
    resetSearchCache();
  }
}

async function parseSubmitResponse(response) {
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error('The service did not return a confirmation. Please try again.');
  }

  if (!response.ok || result.error || result.ok === false) {
    throw new Error(
      typeof result.error === 'string' ? result.error : 'Unable to submit. Please try again.'
    );
  }
  if (result.ok !== true && !result.id) {
    throw new Error('No submission confirmation received. Please try again.');
  }
  return result;
}

export async function submitJson(endpoint, body) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body)
  });
  return parseSubmitResponse(response);
}

/**
 * Submit a multipart/form-data payload without manually setting Content-Type so the browser sets the boundary.
 */
export async function submitFormData(endpoint, formData) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { Accept: 'application/json' },
    body: formData
  });
  return parseSubmitResponse(response);
}

export function formatSubmitError(error) {
  if (error?.message === 'Failed to fetch') {
    return 'The server is currently unavailable. Please try again later.';
  }
  return text(error?.message) || 'Could not submit your request.';
}
