import { state } from '../state.js';
import { settingsFields } from '../config/collections.js';
import { canWrite } from '../rbac.js';
import { api, apiBlob } from '../api.js';
import { $, errorView, h, heading, loading } from '../utils.js';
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
    const [response, owner, outbox] = await Promise.all([
      api('/api/admin/settings'),
      api('/api/admin/owner').catch(error => ({ error: error.message })),
      state.user?.role === 'admin' ? api('/api/admin/notifications?limit=15').catch(() => null) : Promise.resolve(null)
    ]);
    if (request !== state.request) return;
    const record = response.settings || response.items?.[0] || response;
    const isAdmin = state.user?.role === 'admin';
    $('content').innerHTML =
      heading('Settings', 'Manage foundation identity, staff security and backups.') +
      `<nav id="settingsSections" class="settings-sections" aria-label="Settings sections">
        <button type="button" class="button subtle" data-section="identity" aria-pressed="true">Identity</button>
        <button type="button" class="button subtle" data-section="security" aria-pressed="false">Security</button>
        ${isAdmin ? '<button type="button" class="button subtle" data-section="backup" aria-pressed="false">Backup</button>' : ''}
      </nav>` +
      `<section id="settings-security" class="panel owner-panel section-gap-bottom" hidden>
        <form id="profilePasswordForm" class="form-stack section-gap-bottom">
          <div class="panel-header"><div><h2>My account &amp; password</h2><p>Update your display name or rotate your password (minimum 15 characters).</p></div></div>
          <label for="profileName">Display name</label><input id="profileName" name="name" type="text" value="${h(state.user?.name || '')}" maxlength="120" required>
          <label for="profileCurrentPassword">Current password</label><input id="profileCurrentPassword" name="currentPassword" type="password" autocomplete="current-password" required maxlength="128">
          <label for="profileNewPassword">New password (15+ characters)</label><input id="profileNewPassword" name="newPassword" type="password" autocomplete="new-password" required minlength="15" maxlength="128">
          <p id="profilePasswordError" class="form-error" role="alert" hidden></p>
          <button class="button primary" type="submit">Update my password</button>
        </form>
        ${isAdmin ? `<div class="panel-header"><div><h2>Foundation owner</h2><p>Manage ownership and access to the staff workspace.</p></div></div>
        ${owner.error ? `<div class="notice warning" role="alert">${h(owner.error)}</div>` :
           owner.configured ? `<div class="notice"><strong>Owner access active</strong><p>The owner can <a href="#users">invite staff and manage their sessions</a>.</p></div>
           <form id="ownerPasswordForm" class="form-stack">
             <h3>Change owner password</h3>
             <label for="ownerCurrentPassword">Current password</label><input id="ownerCurrentPassword" name="current" type="password" autocomplete="current-password" required maxlength="128">
             <label for="ownerNewPassword">New password</label><input id="ownerNewPassword" name="password" type="password" autocomplete="new-password" required minlength="15" maxlength="128">
             <p>Changing your password ends all owner sessions. Sign in again with your new password.</p>
             <p id="ownerPasswordError" class="form-error" role="alert" hidden></p>
             <button class="button primary" type="submit">Change password</button>
           </form>` :
           `<form id="ownerClaimForm" class="owner-form">
            <p>Signed-in account: <strong>${h(state.user.email || state.user.name || 'Current administrator')}</strong></p>
            <div class="notice warning">Claiming ownership signs out other staff. They can regain limited access only through an owner invitation. Download a backup from the Backup section before proceeding.</div>
            <div class="field"><label for="ownerPassword">Confirm your current password (at least 15 characters)</label><input id="ownerPassword" name="password" type="password" autocomplete="current-password" minlength="15" required></div>
            <label class="checkbox-label"><input type="checkbox" name="confirm" required> I confirm this account should become the permanent owner.</label>
            <p id="ownerError" class="form-error" role="alert" hidden></p><button type="submit" class="button primary">Claim permanent ownership</button>
           </form>`}
        <div class="panel-header" style="margin-top:20px"><div><h2>Notification outbox</h2><p>Recent queued acknowledgements and status updates.</p></div><button type="button" class="button secondary" id="retryOutboxBtn">Process / Retry outbox</button></div>
        ${outbox?.items?.length ? `<div class="table-wrap"><table><thead><tr><th>Kind</th><th>Entity</th><th>Status</th><th>Attempts</th><th>Last error</th><th>Created</th></tr></thead><tbody>${outbox.items.map(item => `<tr><td>${h(item.kind)}</td><td>${h(item.entity)}</td><td>${h(item.status)}</td><td>${h(item.attempts)}</td><td>${h(item.last_error || '—')}</td><td>${h((item.created_at || '').slice(0, 19).replace('T', ' '))}</td></tr>`).join('')}</tbody></table></div>` : '<p class="notice">No outbox items recorded.</p>'}` : ''}
      </section>` +
      `<div class="settings-layout" id="settings-identity">
        <form class="panel settings-panel" id="settingsForm">
          <h2>Foundation details</h2>
          <p>Only enter approved and verified official information. Saving makes configured brand images publicly accessible.</p>
          <p class="notice">After your first homepage CMS publication, its saved revision controls the homepage tagline, mission and hero image. Settings still controls foundation information on other pages. <a href="#cms">Open Website CMS</a> to edit the homepage privately and publish when ready.</p>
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
        </aside>
      </div>
      ${isAdmin ? `<section class="panel settings-panel" id="settings-backup" hidden>
        <h2>Database backup</h2>
        <p>Download a consistent SQLite snapshot. Keep it in restricted storage with a matching copy of the uploads folder and the application version.</p>
        <p>Restore into a separate directory, verify the records and uploads, and clear restored staff sessions before switching the service.</p>
        <button class="button secondary" type="button" data-action="backup">Download DB Backup</button>
      </section>` : ''}`;

    const sectionButtons = [...$('settingsSections').querySelectorAll('button')];
    for (const button of sectionButtons) {
      button.addEventListener('click', () => {
        for (const item of sectionButtons) {
          const selected = item === button;
          item.setAttribute('aria-pressed', String(selected));
          $(`settings-${item.dataset.section}`).hidden = !selected;
        }
      });
    }
    $('profilePasswordForm')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const button = form.querySelector('button[type="submit"]');
      const errEl = $('profilePasswordError');
      errEl.hidden = true;
      button.disabled = true;
      try {
        const res = await api('/api/admin/profile', {
          method: 'PATCH',
          body: Object.fromEntries(new FormData(form))
        });
        if (res.user) state.user = res.user;
        form.elements.currentPassword.value = '';
        form.elements.newPassword.value = '';
        notice('Password updated.');
      } catch (error) {
        errEl.textContent = error.message;
        errEl.hidden = false;
      } finally {
        button.disabled = false;
      }
    });

    $('retryOutboxBtn')?.addEventListener('click', async (event) => {
      const btn = event.currentTarget;
      btn.disabled = true;
      try {
        const result = await api('/api/admin/notifications/retry', { method: 'POST', body: { resetFailed: true } });
        notice(`Outbox processed: ${result.sent || 0} sent, ${result.retrying || 0} retrying.`);
        await settings();
      } catch (error) {
        notice(error.message || 'Outbox retry failed.', 'error');
      } finally {
        btn.disabled = false;
      }
    });

    $('ownerPasswordForm')?.addEventListener('submit', async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const button = form.querySelector('button');
      const errorView = $('ownerPasswordError');
      errorView.hidden = true;
      button.disabled = true;
      try {
        await api('/api/admin/staff-access/owner-password', { method: 'POST', body: Object.fromEntries(new FormData(form)) });
        location.reload();
      } catch (error) {
        errorView.textContent = error.message;
        errorView.hidden = false;
      } finally {
        form.reset();
        button.disabled = false;
      }
    });

    $('ownerClaimForm')?.addEventListener('submit', async event => {
      event.preventDefault();
      const ownerForm = event.currentTarget;
      const button = ownerForm.querySelector('button[type=submit]');
      button.disabled = true;
      $('ownerError').hidden = true;
      try {
        await api('/api/admin/owner', {method:'POST', body:{password:ownerForm.elements.password.value, confirm:ownerForm.elements.confirm.checked}});
        ownerForm.elements.password.value = '';
        notice('Owner-only access enabled.');
        location.reload();
      } catch (error) {
        ownerForm.elements.password.value = '';
        if ($('ownerError')) { $('ownerError').textContent = error.message; $('ownerError').hidden = false; }
      } finally { button.disabled = false; }
    });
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
