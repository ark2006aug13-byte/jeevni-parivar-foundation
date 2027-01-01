import { api } from '../api.js';
import { roleNames } from '../rbac.js';
import { state } from '../state.js';
import { $, errorView, h, heading, loading } from '../utils.js';
import { askConfirm } from '../components/dialog.js';

const endpoint = '/api/admin/staff-access';
const scope = {
  coordinator: 'Volunteer, enquiry, registration and rescue operations. Operations reports.',
  editor: 'Website content drafts and media.',
  reviewer: 'Website content and publication.',
  finance: 'Offline donations and campaign reference data.',
  analyst: 'Read-only website content, impact and campaigns.'
};

export function setupInvitationForm() {
  const form = $('acceptInvitation');
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button');
    const status = $('inviteAcceptanceStatus');
    const data = Object.fromEntries(new FormData(form));
    button.disabled = true;
    status.textContent = '';
    try {
      await api('/api/admin/accept-invitation', { method: 'POST', body: data });
      form.reset();
      form.parentElement.open = false;
      $('loginEmail').value = data.email;
      $('loginPassword').focus();
      $('invitationAccepted').textContent = 'Invitation accepted. Sign in with your new password.';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      form.elements.password.value = '';
      button.disabled = false;
    }
  });
}

function accountRow(account) {
  return `<tr><td>${h(account.name)}<br>${h(account.email)}</td><td>${h(roleNames[account.role])}</td>
    <td>${account.approved ? 'Active' : 'Invitation required'}</td><td>${h(account.sessions)}</td>
    <td>${account.sessions ? `<button type="button" class="button subtle" data-staff-action="sessions" data-value="${h(account.id)}">End sessions</button>` : ''}
    ${account.approved ? `<button type="button" class="button subtle" data-staff-action="suspend" data-value="${h(account.id)}">Suspend access</button>` : ''}</td></tr>`;
}

export async function staffAccess(invitation) {
  const request = ++state.request;
  const current = () => request === state.request && state.route === 'users' && state.user?.isOwner;
  loading();
  try {
    const { accounts, invitations, roles } = await api(endpoint);
    if (!current()) return;
    $('content').innerHTML = heading('Staff access', 'Manage invitations, permissions and active sessions.') +
      `<div class="settings-layout">
        <section class="panel settings-panel">
          <h2>Invite or reset a staff account</h2>
          <p>Share the one-time code privately with the intended staff member. They have 24 hours to accept it on the staff sign-in page.</p>
          <form id="staffInvitation" class="form-stack">
            <label for="inviteName">Display name</label><input id="inviteName" name="name" maxlength="150" required>
            <label for="inviteEmail">Staff email</label><input id="inviteEmail" name="email" type="email" required>
            <label for="inviteRole">Access role</label><select id="inviteRole" name="role" required>
              ${roles.map(role => `<option value="${h(role)}">${h(roleNames[role])}</option>`).join('')}
            </select>
            <button type="submit" class="button primary">Create invitation</button>
          </form>
          ${invitation ? `<div class="notice"><label for="inviteCode">One-time code for ${h(invitation.email)}</label>
            <input id="inviteCode" readonly value="${h(invitation.code)}">
            <p>Copy the code before leaving this screen.</p></div>` : ''}
          <p id="staffAccessStatus" role="status"></p>
        </section>
        <aside class="panel help-panel">
          <h2>Permission matrix</h2>
          <dl><dt><strong>Foundation owner</strong></dt><dd>All modules, staff access and owner approvals.</dd>
          ${roles.map(role => `<dt><strong>${h(roleNames[role])}</strong></dt><dd>${h(scope[role])}</dd>`).join('')}</dl>
          <a href="#audit">View audit log</a>
        </aside>
      </div>
      <section class="panel settings-panel section-gap-bottom">
        <h2>Pending invitations</h2>
        ${invitations.length ? `<ul>${invitations.map(invite =>
          `<li>${h(invite.email)} · ${h(roleNames[invite.role])} · expires ${h(new Date(invite.expires_at).toLocaleString())}
           <button type="button" class="button subtle" data-staff-action="cancel" data-value="${h(invite.email)}">Cancel invitation</button></li>`).join('')}</ul>`
          : '<p>No pending invitations.</p>'}
      </section>
      <section id="staffAccessAccounts" class="panel settings-panel">
        <h2>Staff accounts</h2>
        ${accounts.length ? `<div class="table-wrap"><table><thead><tr><th scope="col">Staff member</th>
          <th scope="col">Role</th><th scope="col">Access</th><th scope="col">Sessions</th><th scope="col">Actions</th>
        </tr></thead><tbody>${accounts.map(accountRow).join('')}</tbody></table></div>` : '<p>No staff accounts yet.</p>'}
      </section>`;
    if (invitation) $('inviteCode').select();
    const form = $('staffInvitation');
    form.addEventListener('submit', event => {
      event.preventDefault();
      void changeStaff('invite', Object.fromEntries(new FormData(form)), form.querySelector('button'), current);
    });
    const messages = { cancel: 'Cancel this invitation?', sessions: 'End all current sessions for this staff member?',
      suspend: 'Suspend this staff member and end their sessions?' };
    for (const button of $('content').querySelectorAll('[data-staff-action]')) {
      button.addEventListener('click', async () => {
        const action = button.dataset.staffAction;
        if (await askConfirm('Confirm staff action', messages[action])) {
          void changeStaff(action, { [action === 'cancel' ? 'email' : 'id']: button.dataset.value }, button, current);
        }
      });
    }
  } catch (error) {
    if (current()) errorView(error.message);
  }
}

async function changeStaff(action, body, button, current) {
  button.disabled = true;
  const status = $('staffAccessStatus');
  status.textContent = '';
  try {
    const result = await api(endpoint + '/' + action, { method: 'POST', body });
    if (current()) await staffAccess(action === 'invite' ? result : undefined);
  } catch (error) {
    if (current()) status.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}
