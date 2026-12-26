import { state } from '../state.js';
import { settingsFields } from '../config/collections.js';
import { canWrite } from '../rbac.js';
import { api, apiBlob } from '../api.js';
import { $, errorView, heading, loading } from '../utils.js';
import { collectForm, renderField, uploadFile } from '../components/editor.js';
import { notice } from '../components/toast.js';

/**
 * Download a consistent SQLite database backup (admin only).
 */
export async function downloadBackup() {
  if (state.user?.role !== 'admin') return;
  try {
    notice('Preparing database backup…');
    const { blob } = await apiBlob('/api/admin/backup', { method: 'POST' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jpf-backup-${new Date().toISOString().slice(0, 10)}.sqlite`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
    notice('Database backup downloaded.');
  } catch (error) {
    notice(error.message || 'Backup failed.', 'error');
  }
}

/**
 * Render the Website Settings & Administration view.
 */
export async function settings() {
  const request = ++state.request;
  loading();
  try {
    const response = await api('/api/admin/settings');
    if (request !== state.request) return;
    const record = response.settings || response.items?.[0] || response;
    const isAdmin = state.user?.role === 'admin';
    const headerActions = isAdmin
      ? '<button class="button secondary" type="button" data-action="backup">Download DB Backup</button>'
      : '';

    $('content').innerHTML =
      heading('Website settings', 'Manage the information displayed on the public website.', headerActions) +
      `<div class="settings-layout">
        <form class="panel settings-panel" id="settingsForm">
          <h2>Foundation details</h2>
          <p>Only enter approved and verified official information. Saving makes configured brand images publicly accessible.</p>
          <div class="field-grid">${settingsFields
            .map((f) => renderField(f, record[f.key], !canWrite('settings')))
            .join('')}</div>
          <div class="settings-save">
            <p class="form-error" id="settingsError" hidden role="alert"></p>
            ${canWrite('settings') ? '<button class="button primary" type="submit">Save settings</button>' : ''}
          </div>
        </form>
        <aside class="panel help-panel">
          <h3>Verified information</h3>
          <p>Unverified contact fields should stay blank until an authorised person confirms them.</p>
          <p>Donation processing remains disabled in this local environment. Do not enter bank details or card information in content fields.</p>
          <p>Media permissions and transparent policies must be reviewed before publishing.</p>
          ${
            isAdmin
              ? `<hr class="help-divider">
                 <h3>Database backup</h3>
                 <p>Download a point-in-time SQLite snapshot for offline archival before major updates.</p>
                 <button class="button subtle" type="button" data-action="backup">Download DB Backup</button>`
              : ''
          }
        </aside>
      </div>`;

    const form = $('settingsForm');
    form.addEventListener('change', (event) => {
      if (event.target.dataset.uploadFor) uploadFile(event.target);
      if (event.target.dataset.uploadText) {
        const name = event.target.dataset.uploadText;
        const val = event.target.value.trim();
        const wrap = $(`preview-wrap-${name}`);
        const img = $(`preview-${name}`);
        const clearBtn = form.querySelector(`[data-clear-upload="${CSS.escape(name)}"]`);
        if (clearBtn) clearBtn.hidden = !val;
        if (wrap && img) {
          if (/\.(?:jpg|jpeg|png|webp|gif)(?:\?.*)?$/i.test(val) || /^data:image\//i.test(val)) {
            img.src = val;
            wrap.hidden = false;
          } else {
            img.removeAttribute('src');
            wrap.hidden = true;
          }
        }
      }
    });

    form.addEventListener('click', (event) => {
      const clearBtn = event.target.closest('[data-clear-upload]');
      if (!clearBtn) return;
      const name = clearBtn.dataset.clearUpload;
      const input = $(`field-${name}`);
      const wrap = $(`preview-wrap-${name}`);
      const img = $(`preview-${name}`);
      const statusEl = $(`upload-status-${name}`);
      if (input) input.value = '';
      if (statusEl) statusEl.textContent = '';
      clearBtn.hidden = true;
      if (wrap && img) {
        img.removeAttribute('src');
        wrap.hidden = true;
      }
    });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const targetForm = event.currentTarget;
      const button = targetForm.querySelector('button[type=submit]');
      button.disabled = true;
      $('settingsError').hidden = true;
      try {
        const payload = collectForm(targetForm, settingsFields);
        await api('/api/admin/settings', { method: 'PATCH', body: payload });
        notice('Settings saved.');
        await settings();
      } catch (error) {
        $('settingsError').textContent = error.message;
        $('settingsError').hidden = false;
      } finally {
        button.disabled = false;
      }
    });
  } catch (error) {
    if (request === state.request && state.user) errorView(error.message);
  }
}
