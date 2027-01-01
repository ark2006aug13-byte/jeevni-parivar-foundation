import { state } from '../state.js';
import { CONFIG } from '../config/collections.js';
import { canPublish, canWriteRecord, roleNames } from '../rbac.js';
import { api, refreshBadges, uploadMultipart } from '../api.js';
import { $, columnLabel, dateInput, formatDate, h, isImagePreviewable, slugify } from '../utils.js';
import { notice } from './toast.js';

let dialogState = null;
let afterSaveCallback = async () => {};
let refreshNavCallback = () => {};

/**
 * Register callbacks invoked after a record is saved (refresh collection + sidebar badges).
 */
export function setEditorCallbacks({ onSaved, onRefreshNav }) {
  if (onSaved) afterSaveCallback = onSaved;
  if (onRefreshNav) refreshNavCallback = onRefreshNav;
}

function updateUploadPreview(fieldName, url) {
  const wrap = $(`preview-wrap-${fieldName}`);
  const img = $(`preview-${fieldName}`);
  const clearBtn = document.querySelector(`[data-clear-upload="${CSS.escape(fieldName)}"]`);
  if (clearBtn) clearBtn.hidden = !url;
  if (!wrap || !img) return;
  if (isImagePreviewable(url)) {
    img.src = url;
    wrap.hidden = false;
  } else {
    img.removeAttribute('src');
    wrap.hidden = true;
  }
}

/**
 * Render a single form field control for the editor modal or settings view.
 */
export function renderField(f, value, readonly = false) {
  const isRead = readonly || f.readOnly || (f.key === 'published' && !canPublish());
  const name = h(f.key);
  const id = `field-${name}`;
  const hint = f.hint ? `<small id="hint-${name}">${h(f.hint)}</small>` : '';
  const required = f.required && !isRead ? ' required' : '';
  const disabled = isRead ? ' disabled' : '';
  const hintAttr = f.hint ? ` aria-describedby="hint-${name}"` : '';
  let control;

  if (f.type === 'checkbox') {
    control = `<label class="checkbox-label" for="${id}"><input id="${id}" name="${name}" type="checkbox" ${
      value ?? f.default ? 'checked' : ''
    }${disabled}${hintAttr}>${h(f.label)}</label>`;
  } else if (f.type === 'textarea') {
    control = `<textarea id="${id}" name="${name}"${required}${disabled}${hintAttr}>${h(value)}</textarea>`;
  } else if (f.type === 'select' || f.type === 'relation') {
    const options =
      f.type === 'relation'
        ? (state.relations[f.collection] || []).map((item) => ({
            value: item.id,
            label: item.title || item.name || item.email || item.id
          }))
        : f.values.map((v) => ({ value: v, label: f.optionLabels?.[v] || roleNames[v] || v.replace(/_/g, ' ') }));
    if (value && !options.some((v) => String(v.value) === String(value))) {
      options.unshift({ value, label: f.key === 'assigned_to' ? 'Current assignment (name unavailable)' : value });
    }
    control = `<select id="${id}" name="${name}"${required}${disabled}${hintAttr}><option value="">${f.key === 'assigned_to' ? 'Unassigned' : 'Choose ' + h(
      f.label.toLowerCase()
    )}</option>${options
      .map(
        (opt) =>
          `<option value="${h(opt.value)}" ${String(value ?? '') === String(opt.value) ? 'selected' : ''}>${h(
            opt.label
          )}</option>`
      )
      .join('')}</select>`;
  } else if (f.type === 'upload') {
    const strVal = value ? String(value) : '';
    const showPreview = isImagePreviewable(strVal);
    control = `
      <div class="upload-control">
        <input id="${id}" name="${name}" type="text" value="${h(strVal)}" placeholder="/uploads/file or approved URL" data-upload-text="${name}"${required}${disabled}${hintAttr}>
        ${
          isRead
            ? ''
            : `<input type="file" id="upload-${name}" data-upload-for="${name}" accept="${h(f.accept || '*/*')}">
               <label class="button secondary" for="upload-${name}">Upload file</label>
               <button class="button subtle clear-upload" type="button" data-clear-upload="${name}" ${strVal ? '' : 'hidden'}>Clear</button>`
        }
      </div>
      <div class="image-preview-wrap" id="preview-wrap-${name}" ${showPreview ? '' : 'hidden'}>
        <img class="image-preview" id="preview-${name}" src="${showPreview ? h(strVal) : ''}" alt="Uploaded preview">
      </div>
      <span class="file-status" id="upload-status-${name}"></span>`;
  } else {
    const type = f.type === 'datetime-ist' ? 'datetime-local' : f.type;
    const inputValue = type === 'password' ? '' : dateInput(value, f.type);
    control = `<input id="${id}" name="${name}" type="${type}" value="${h(inputValue)}"${required}${disabled}${hintAttr}${
      f.min !== undefined ? ` min="${f.min}"` : ''
    }${f.max !== undefined ? ` max="${f.max}"` : ''}${f.step ? ` step="${f.step}"` : ''}${
      f.minLength ? ` minlength="${f.minLength}"` : ''
    }${type === 'password' ? ' autocomplete="new-password"' : ''}>`;
  }

  return `<div class="field${f.wide ? ' wide' : ''}">${
    f.type === 'checkbox' ? '' : `<label for="${id}">${h(f.label)}${required ? ' *' : ''}</label>`
  }${control}${hint}</div>`;
}

/**
 * Collect and normalize field values from a form element.
 */
export function collectForm(form, fields) {
  const result = {};
  for (const f of fields) {
    const el = form.elements.namedItem(f.key);
    if (!el || el.disabled || el.type === 'file') continue;
    if (f.type === 'checkbox') {
      result[f.key] = el.checked;
    } else if (f.type === 'number') {
      if (el.value !== '' || f.required) result[f.key] = el.value === '' ? 0 : Number(el.value);
    } else if (f.type === 'relation') {
      result[f.key] = el.value || null;
    } else if (f.type === 'datetime-ist') {
      result[f.key] = el.value ? new Date(el.value + '+05:30').toISOString() : (f.key === 'date' ? '' : null);
    } else if (f.type === 'datetime-local') {
      result[f.key] = el.value ? new Date(el.value).toISOString() : '';
    } else if (f.type === 'password') {
      if (el.value) result[f.key] = el.value;
    } else {
      result[f.key] = el.value.trim();
    }
  }
  return result;
}

function formatDiffCell(val) {
  if (val === undefined) return '<span class="muted">—</span>';
  if (val === null) return '<span class="muted">null</span>';
  if (typeof val === 'object') return h(JSON.stringify(val));
  return h(String(val));
}

function renderAuditDetails(raw) {
  if (raw === null || raw === undefined || raw === '') return '<div class="preview-value">—</div>';
  let parsed = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return `<div class="preview-value">${h(raw)}</div>`;
    }
  }
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    if (parsed.before && parsed.after && typeof parsed.before === 'object' && typeof parsed.after === 'object') {
      const keys = [...new Set([...Object.keys(parsed.before), ...Object.keys(parsed.after)])];
      return `
        <table class="audit-diff">
          <thead><tr><th>Field</th><th>Before</th><th>After</th></tr></thead>
          <tbody>
            ${keys
              .map((k) => {
                const b = parsed.before[k];
                const a = parsed.after[k];
                const changed = JSON.stringify(b) !== JSON.stringify(a);
                return `<tr class="${changed ? 'diff-changed' : ''}">
                  <td><strong>${h(columnLabel(k))}</strong></td>
                  <td class="diff-before">${formatDiffCell(b)}</td>
                  <td class="diff-after">${formatDiffCell(a)}</td>
                </tr>`;
              })
              .join('')}
          </tbody>
        </table>`;
    }
    const entries = Object.entries(parsed);
    if (entries.length) {
      return `
        <table class="audit-diff">
          <thead><tr><th>Property</th><th>Value</th></tr></thead>
          <tbody>
            ${entries
              .map(([k, v]) => `<tr><td><strong>${h(columnLabel(k))}</strong></td><td>${formatDiffCell(v)}</td></tr>`)
              .join('')}
          </tbody>
        </table>`;
    }
  }
  return `<div class="preview-value">${h(typeof parsed === 'string' ? parsed : JSON.stringify(parsed, null, 2))}</div>`;
}

/**
 * Open the record editor/viewer modal for creating or editing a record.
 */
export async function openEditor(row = null) {
  const route = state.route;
  const config = CONFIG[route];
  if (!config) return;
  const readOnly = !canWriteRecord(route, row);
  if (!row && (readOnly || config.noCreate)) return;

  dialogState = { route, row, readOnly };

  $('editorTitle').textContent = row ? `${readOnly ? 'View' : 'Edit'} ${config.singular}` : `Add ${config.singular}`;
  $('editorSubtitle').textContent = readOnly
    ? 'Read-only access.'
    : config.operations
      ? 'Update review status, notes and follow-up where available.'
      : 'Use verified, approved information.';
  $('editorError').hidden = true;
  $('saveRecord').hidden = readOnly;
  $('cancelEditor').textContent = readOnly ? 'Close' : 'Cancel';
  $('saveRecord').textContent = row ? 'Save changes' : 'Create record';

  const canSaveNext = Boolean(row && !readOnly && ['applications', 'enquiries', 'rescue_cases'].includes(route));
  const nextBtn = $('saveAndNext');
  if (nextBtn) nextBtn.hidden = !canSaveNext;

  if (route === 'rescue_cases') {
    const admin = state.user?.role === 'admin';
    const publicFields = ['public_area', 'public_summary', 'consent_confirmed', 'published'];
    const privateFields = config.fields.filter(f => !publicFields.includes(f.key));
    const renderCaseField = f => {
      const locked = (f.key === 'case_code' && (row || !admin)) || f.key === 'resolved_at'
        || (f.key === 'species' && row?.published && !admin)
        || (f.key === 'assigned_to' && !state.relations.rescueAssignees);
      return renderField(f, row?.[f.key] ?? f.default, readOnly || locked);
    };
    $('editorBody').innerHTML = `<h3>Case management</h3>
      <p class="notice">Reporter details, location, title, notes and case summary stay private. Species and status appear on published cases.</p>
      ${!state.relations.rescueAssignees ? '<p role="alert" class="notice warning">Staff list unavailable. Saving will preserve the current assignment. Refresh the queue to retry.</p>' : ''}
      <div class="field-grid">${privateFields.map(renderCaseField).join('')}</div>
      ${admin ? `<h3>Public update</h3>
        <p class="notice">Review species, area and public summary for identifying details before confirming permission. No case photographs will be published.</p>
        <div class="field-grid">${config.fields.filter(f => publicFields.includes(f.key)).map(renderCaseField).join('')}</div>` : ''}`;
    if (admin) {
      $('field-public_area').maxLength = 100;
      $('field-public_summary').maxLength = 500;
    }
  } else if (!config.fields.length) {
    $('editorBody').innerHTML = `<div class="field-grid">${Object.entries(row || {})
      .filter(([key]) => !['password', 'password_hash', 'token', 'secret'].includes(key))
      .map(([key, val]) => {
        if (key === 'details') {
          return `<div class="field wide"><label>${h(columnLabel(key))}</label>${renderAuditDetails(val)}</div>`;
        }
        return `<div class="field wide"><label>${h(columnLabel(key))}</label><div class="preview-value">${h(
          typeof val === 'object' ? JSON.stringify(val) : val ?? '—'
        )}</div></div>`;
      })
      .join('')}</div>`;
  } else {
    $('editorBody').innerHTML = `${['applications', 'enquiries'].includes(route) && !state.relations.rescueAssignees ? '<p class="notice warning" role="alert">Staff list unavailable. Current assignment will be preserved.</p>' : ''}<div class="field-grid">${config.fields
      .map((f) => renderField(f, row?.[f.key] ?? f.default, readOnly || (f.key === 'assigned_to' && !state.relations.rescueAssignees)))
      .join('')}</div>`;
  }

  if (route === 'users' && state.user?.isOwner === true && row && String(row.id) === String(state.user.id)) {
    for (const name of ['email', 'role', 'active']) $('editorForm').elements[name].disabled = true;
    $('editorForm').elements.password.minLength = 15;
  }
  if (!row && route === 'users') {
    $('editorForm').elements.password.required = true;
  }

  $('editor').showModal();
  $('editorClose').focus();
  if (route === 'enquiries' && row) {
    const session = state.user;
    const context = dialogState;
    const section = document.createElement('section');
    section.className = 'enquiry-history panel';
    section.innerHTML = '<h3>Activity history</h3><p role="status">Loading recent updates...</p>';
    $('editorBody').append(section);
    try {
      const result = await api('/api/admin/enquiries/'+encodeURIComponent(row.id)+'/history');
      if (state.user !== session || dialogState !== context || !$('editor').open || !section.isConnected) return;
      const display = (key,value) => key === 'assigned_to' ? value ? (state.relations.rescueAssignees || []).find(u=>u.id===value)?.name || 'Assigned staff' : 'Unassigned' : value || 'Not set';
      section.innerHTML = '<h3>Activity history</h3><p class="muted">Last 100 recorded changes; earlier legacy history may not be available.</p>' + (result.items?.length ? `<ol>${result.items.map(item=>`<li><strong>${h(item.actor_name || 'Staff member')}</strong> <small>${h(formatDate(item.created_at,true))}</small><ul>${Object.entries(item.changes || {}).map(([key,value])=>`<li>${h(columnLabel(key))}: ${value.changed?'updated':`${h(display(key,value.from))} → ${h(display(key,value.to))}`}</li>`).join('')}</ul></li>`).join('')}</ol>` : '<p>No changes recorded yet.</p>');
    } catch (error) {
      if (state.user===session && dialogState===context && section.isConnected) section.querySelector('[role="status"]').textContent='History unavailable: '+error.message;
    }
  }
}

export function closeEditor() {
  if ($('editor')?.open) $('editor').close();
  dialogState = null;
}

async function persistEditorForm(form) {
  const { route, row } = dialogState;
  let payload = collectForm(form, CONFIG[route].fields);
  if (['applications', 'enquiries'].includes(route) && row && (payload.assigned_to || null) === (row.assigned_to || null)) delete payload.assigned_to;
  if (route === 'rescue_cases') {
    if (row && (payload.assigned_to || null) === (row.assigned_to || null)) delete payload.assigned_to;
    if (payload.published && (!payload.species || !payload.public_area || !payload.public_summary)) {
      throw new Error('Enter the species, a broad public area and a public summary before publishing.');
    }
  }
  if ('slug' in payload && !payload.slug && payload.title) {
    payload.slug = slugify(payload.title);
  }
  if (row && route === 'users') {
    for (const key of ['name', 'email', 'role', 'active']) {
      if (payload[key] === row[key]) delete payload[key];
    }
  }
  if (payload.published && ['media', 'stories', 'team', 'rescue_cases'].includes(route) && !payload.consent_confirmed) {
    throw new Error('Confirm permission to publish before making this record public.');
  }
  if (route === 'events' && row && payload.date === dateInput(row.date, 'date')) delete payload.date;
  if (route === 'events' && Boolean(payload.start_at) !== Boolean(payload.end_at)) {
    throw new Error('Enter both start and end dates, or leave both blank.');
  }
  if (route === 'events' && payload.start_at && payload.end_at && payload.end_at <= payload.start_at) {
    throw new Error('End time must be after start time.');
  }
  if (route === 'donations' && ['verified', 'completed', 'refunded'].includes(payload.status) && !payload.notes) {
    throw new Error('Enter verification or reconciliation notes for this status.');
  }
  await api(`/api/admin/${route}${row ? `/${encodeURIComponent(row.id)}` : ''}`, {
    method: row ? 'PATCH' : 'POST',
    body: payload
  });
  delete state.relations[route];
}

export async function saveEditor(event) {
  event.preventDefault();
  if (!dialogState || dialogState.readOnly) return;
  const { route, row } = dialogState;
  const form = event.currentTarget;
  const button = $('saveRecord');
  const nextBtn = $('saveAndNext');

  button.disabled = true;
  if (nextBtn) nextBtn.disabled = true;
  $('editorError').hidden = true;

  try {
    await persistEditorForm(form);
    closeEditor();
    notice(row ? 'Changes saved.' : 'Record created.');
    await refreshBadges();
    refreshNavCallback();
    await afterSaveCallback(route, false);
  } catch (error) {
    $('editorError').textContent = error.message;
    $('editorError').hidden = false;
  } finally {
    button.disabled = false;
    if (nextBtn) nextBtn.disabled = false;
  }
}

async function saveAndNextUnread() {
  if (!dialogState || dialogState.readOnly) return;
  const { route, row } = dialogState;
  const form = $('editorForm');
  if (!form.reportValidity()) return;

  const unreadStatus = CONFIG[route]?.unreadStatus;
  if (!unreadStatus) return;

  const button = $('saveRecord');
  const nextBtn = $('saveAndNext');
  button.disabled = true;
  nextBtn.disabled = true;
  $('editorError').hidden = true;

  try {
    await persistEditorForm(form);
    await refreshBadges();
    refreshNavCallback();

    const activeQueue = route === 'rescue_cases' ? state.rescueQueue : state.followUpQueue;
    const queue = activeQueue && activeQueue !== 'all' ? '&queue=' + encodeURIComponent(activeQueue) : '';
    const res = await api(`/api/admin/${route}?status=${encodeURIComponent(unreadStatus)}&limit=5${queue}`);
    const nextRow = (res.items || []).find((item) => String(item.id) !== String(row?.id));

    await afterSaveCallback(route, false);
    if (nextRow) {
      notice('Saved. Opened next unread record.');
      await openEditor(nextRow);
    } else {
      closeEditor();
      notice('Saved. All caught up — no more unread records.');
    }
  } catch (error) {
    $('editorError').textContent = error.message;
    $('editorError').hidden = false;
  } finally {
    button.disabled = false;
    nextBtn.disabled = false;
  }
}

/**
 * Upload a file from an `<input type="file" data-upload-for="...">` using multipart/form-data.
 */
export async function uploadFile(input) {
  const file = input.files?.[0];
  if (!file) return;
  const fieldName = input.dataset.uploadFor;
  const statusEl = $(`upload-status-${fieldName}`);
  const destination = $(`field-${fieldName}`);
  const button = input.closest('form')?.querySelector('button[type=submit]');

  if (file.size > 16 * 1024 * 1024) {
    statusEl.textContent = 'File exceeds the 16 MB local upload limit.';
    input.value = '';
    return;
  }

  statusEl.textContent = 'Uploading…';
  if (button) button.disabled = true;

  try {
    const result = await uploadMultipart(file);
    destination.value = result.url;
    updateUploadPreview(fieldName, result.url);
    statusEl.textContent = `Uploaded ${file.name}. Save the record to link it.`;
    notice('File uploaded.');
  } catch (error) {
    statusEl.textContent = error.message || 'Upload failed.';
    notice('Upload failed.', 'error');
  } finally {
    if (button) button.disabled = false;
    input.value = '';
  }
}

/**
 * Bind editor dialog event listeners once on startup.
 */
export function initEditor() {
  $('editorForm')?.addEventListener('submit', saveEditor);
  $('saveAndNext')?.addEventListener('click', saveAndNextUnread);
  $('editorBody')?.addEventListener('change', (event) => {
    if (event.target.dataset.uploadFor) uploadFile(event.target);
    if (event.target.dataset.uploadText) updateUploadPreview(event.target.dataset.uploadText, event.target.value.trim());
  });
  $('editorBody')?.addEventListener('input', (event) => {
    if (event.target.dataset.uploadText) updateUploadPreview(event.target.dataset.uploadText, event.target.value.trim());
  });
  $('editorBody')?.addEventListener('click', (event) => {
    const clearBtn = event.target.closest('[data-clear-upload]');
    if (!clearBtn) return;
    const fieldName = clearBtn.dataset.clearUpload;
    const input = $(`field-${fieldName}`);
    const statusEl = $(`upload-status-${fieldName}`);
    if (input) input.value = '';
    if (statusEl) statusEl.textContent = '';
    updateUploadPreview(fieldName, '');
  });
  $('editorClose')?.addEventListener('click', closeEditor);
  $('cancelEditor')?.addEventListener('click', closeEditor);
  $('editor')?.addEventListener('close', () => {
    dialogState = null;
  });
}
