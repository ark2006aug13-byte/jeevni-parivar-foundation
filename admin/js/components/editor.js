import { state } from '../state.js';
import { CONFIG } from '../config/collections.js';
import { canPublish, canWriteRecord, roleNames } from '../rbac.js';
import { api, refreshBadges, uploadMultipart } from '../api.js';
import { $, columnLabel, dateInput, h, isImagePreviewable, slugify } from '../utils.js';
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
        : f.values.map((v) => ({ value: v, label: roleNames[v] || v.replace(/_/g, ' ') }));
    if (value && !options.some((v) => String(v.value) === String(value))) {
      options.unshift({ value, label: value });
    }
    control = `<select id="${id}" name="${name}"${required}${disabled}${hintAttr}><option value="">Choose ${h(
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
    const type = f.type === 'password' ? 'password' : f.type;
    const inputValue = type === 'password' ? '' : dateInput(value, type);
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
      ? 'Only change the review status.'
      : 'Use verified, approved information.';
  $('editorError').hidden = true;
  $('saveRecord').hidden = readOnly;
  $('cancelEditor').textContent = readOnly ? 'Close' : 'Cancel';
  $('saveRecord').textContent = row ? 'Save changes' : 'Create record';

  const canSaveNext = Boolean(row && !readOnly && ['applications', 'enquiries', 'rescue_cases'].includes(route));
  const nextBtn = $('saveAndNext');
  if (nextBtn) nextBtn.hidden = !canSaveNext;

  if (!config.fields.length) {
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
    $('editorBody').innerHTML = `<div class="field-grid">${config.fields
      .map((f) => renderField(f, row?.[f.key] ?? f.default, readOnly))
      .join('')}</div>`;
  }

  if (!row && route === 'users') {
    $('editorForm').elements.password.required = true;
  }

  $('editor').showModal();
  $('editorClose').focus();
}

export function closeEditor() {
  if ($('editor')?.open) $('editor').close();
  dialogState = null;
}

async function persistEditorForm(form) {
  const { route, row } = dialogState;
  let payload = collectForm(form, CONFIG[route].fields);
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

    const res = await api(`/api/admin/${route}?status=${encodeURIComponent(unreadStatus)}&limit=5`);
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
