import { state } from '../state.js';
import { api } from '../api.js';
import { $, h, heading, loading, errorView, formatDate, statusBadge } from '../utils.js';
import { notice } from '../components/toast.js';

const endpoint = '/api/admin/volunteer-workspace';
const pageSize = 12;
const statusOptions = ['present','absent','excused'];
const selected = (actual, expected) => actual === expected ? ' selected' : '';
const options = value => statusOptions.map(s => `<option value="${s}"${selected(value,s)}>${s[0].toUpperCase()+s.slice(1)}</option>`).join('');
const indiaToday = () => new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Asia/Kolkata'}).format(new Date());

function profileStatus(row) {
  return row.source_available ? statusBadge(row.status) : '<span class="status amber">Source unavailable</span>';
}

function profileList(rows, selectedId) {
  return rows.length ? rows.map(row => `<button type="button" class="vw-profile-row${row.id === selectedId ? ' vw-selected' : ''}" data-vw-profile="${h(row.id)}" aria-pressed="${String(row.id === selectedId)}">
    <span class="vw-avatar" aria-hidden="true">${h((row.name || '?').trim().slice(0,1).toUpperCase())}</span>
    <span class="vw-person"><strong>${h(row.name)}</strong><small>${h(row.program_title || 'No program assigned')}</small><small>${h(row.present_count)} present / ${h(row.attendance_count)} recorded</small></span>
    ${profileStatus(row)}</button>`).join('') : '<div class="vw-empty">No profiles match this search.</div>';
}

function candidateList(rows) {
  return rows.length ? rows.map(row => `<article class="vw-candidate-row"><div class="vw-person"><strong>${h(row.name)}</strong><small>${h(row.email)}${row.program_title ? ` · ${h(row.program_title)}` : ''}</small></div><button class="button secondary" type="button" data-vw-enroll="${h(row.id)}">Enroll volunteer</button></article>`).join('') : '<div class="vw-empty">No eligible applications match this search. Review and accept volunteer applications first.</div>';
}

function attendanceList(rows) {
  return rows.length ? rows.map(row => `<form class="vw-attendance-row" data-vw-attendance="${h(row.id)}">
    <div class="vw-activity-title"><strong>${h(row.activity)}</strong><small>${h(formatDate(row.activity_date))}</small></div>
    <label class="vw-inline-label">Attendance<select name="status">${options(row.status)}</select></label>
    <label class="vw-inline-label vw-attendance-note">Notes<input name="notes" maxlength="4000" value="${h(row.notes || '')}" placeholder="Optional correction note"></label>
    <button class="button secondary" type="submit">Save correction</button></form>`).join('') : '<div class="vw-empty">No activity attendance recorded.</div>';
}

function renderDetail({profile,attendance}) {
  const available = profile.source_available;
  const active = available && profile.status === 'active';
  return `<div class="vw-detail-title"><div><p class="vw-eyebrow">Volunteer profile</p><h2>${h(profile.name)}</h2><p>${h(profile.program_title || 'No program assigned')}</p></div>${profileStatus(profile)}</div>
    ${available ? `<dl class="vw-contact"><div><dt>Email</dt><dd>${h(profile.email || 'Not provided')}</dd></div><div><dt>Phone</dt><dd>${h(profile.phone || 'Not provided')}</dd></div></dl>` : '<p class="notice">The linked application is no longer accepted, consented or available. Contact information is hidden; historical attendance is retained. New activity cannot be logged.</p>'}
    <form id="vwProfileForm" class="vw-form">
      <label class="vw-field">Availability<select name="status"><option value="active"${selected(profile.status,'active')}${available ? '' : ' disabled'}>Active</option><option value="inactive"${selected(profile.status,'inactive')}>Inactive</option></select></label>
      <label class="vw-field vw-span2">Private staff notes<textarea name="notes" rows="3" maxlength="4000" placeholder="Availability or coordination notes">${h(profile.notes || '')}</textarea></label>
      <div class="vw-span2"><button type="submit" class="button primary">Save profile</button></div>
    </form>
    <section class="vw-record-attendance"><div class="vw-panel-head"><h3>Record activity attendance</h3><p>${active ? 'Record attendance for a specific activity and date.' : 'Activate an eligible profile before recording new attendance.'}</p></div>
      ${active ? `<form id="vwAttendanceForm" class="vw-form"><label class="vw-field">Activity date<input type="date" required name="activity_date" value="${h(indiaToday())}"></label>
      <label class="vw-field">Attendance<select name="status">${options('present')}</select></label>
      <label class="vw-field vw-span2">Activity<input name="activity" required maxlength="200" placeholder="e.g. Community food distribution"></label>
      <label class="vw-field vw-span2">Optional notes<textarea name="notes" rows="2" maxlength="4000"></textarea></label><div class="vw-span2"><button class="button primary" type="submit">Record attendance</button></div></form>` : ''}
    </section>
    <section><div class="vw-panel-head"><h3>Attendance history</h3><p>${h(profile.present_count)} present / ${h(profile.attendance_count)} recorded.</p></div><div class="vw-attendance-list">${attendanceList(attendance)}</div></section>`;
}

export async function volunteerWorkspace() {
  const request = ++state.request;
  const user = state.user;
  const current = () => request === state.request && state.user === user && !!user && state.route === 'volunteer-workspace';
  loading('Loading volunteer workspace.');
  try {
    $('content').innerHTML = heading('Volunteer workspace','Enroll accepted applicants and manage private profiles and activity attendance.', '<a href="#applications" class="button secondary">Review applications</a><button class="button subtle" type="button" data-action="refresh">Refresh</button>') +
      `<div class="vw-workspace"><p class="notice">Private operations · Volunteer details and attendance are visible only to authorized administrators and coordinators. Nothing here is published or sent to volunteers.</p>
      <div id="vwStats" class="vw-stats" aria-live="polite"></div>
      <div class="vw-layout"><section class="panel vw-directory"><div class="vw-panel-head"><h2>Volunteer directory</h2><p>Existing enrolled profiles</p></div>
        <form id="vwSearch" class="vw-search"><label class="vw-field">Search profiles<input name="q" type="search" maxlength="160" placeholder="Name, email or program"></label><label class="vw-field">Availability<select name="status"><option value="all">All</option><option value="active">Active</option><option value="inactive">Inactive</option><option value="unavailable">Source unavailable</option></select></label><button class="button secondary" type="submit">Search</button></form>
        <div id="vwProfiles" class="vw-list" aria-live="polite"></div><div class="vw-pagination"><span id="vwProfileCount"></span><button id="vwPrev" type="button" class="button subtle">Previous</button><button id="vwNext" type="button" class="button subtle">Next</button></div></section>
        <section id="vwDetail" class="panel vw-detail" aria-live="polite"><div class="vw-empty"><h2>Choose a volunteer</h2><p>Open a profile to review contact information, availability and attendance.</p></div></section></div>
      <section class="panel vw-eligible"><div class="vw-panel-head"><h2>Accepted applicants ready to enroll</h2><p>Only accepted, consented volunteer applications not already linked to a profile appear here. Enrollment is explicit and does not send messages.</p></div>
        <form id="vwCandidateSearch" class="vw-candidate-search"><label class="vw-field">Search accepted applications<input type="search" name="q" maxlength="160" placeholder="Name, email or program"></label><button class="button secondary" type="submit">Search</button></form><div id="vwCandidates" class="vw-list" aria-live="polite"></div>
        <div class="vw-pagination"><span id="vwCandidateCount"></span><button id="vwCandidatePrev" type="button" class="button subtle">Previous</button><button id="vwCandidateNext" type="button" class="button subtle">Next</button></div></section>
      </div>`;
    let query = '', candidateQuery = '', filter = 'all', offset = 0, candidateOffset = 0;
    let selectedId = '', profileRows = [], latest = 0, detailSequence = 0;
    let busy = false;
    const range = (from,total) => total ? `${from+1}–${Math.min(from+pageSize,total)} of ${total}` : '0 records';

    async function loadDirectory() {
      const ticket = ++latest;
      const search = new URLSearchParams({q:query,candidate_q:candidateQuery,status:filter,limit:String(pageSize),offset:String(offset),candidate_offset:String(candidateOffset)});
      try {
        const data = await api(`${endpoint}?${search}`);
        if (!current() || ticket !== latest) return;
        if (offset && offset >= data.profile_total) { offset = Math.max(0,Math.floor((data.profile_total-1)/pageSize)*pageSize); return loadDirectory(); }
        if (candidateOffset && candidateOffset >= data.eligible_total) { candidateOffset = Math.max(0,Math.floor((data.eligible_total-1)/pageSize)*pageSize); return loadDirectory(); }
        profileRows = data.profiles || [];
        $('vwStats').innerHTML = [['Enrolled profiles',data.counts.total],['Active',data.counts.active],['Inactive',data.counts.inactive],['Source unavailable',data.counts.unavailable]].map(([label,value])=>`<div class="panel vw-stat"><span>${h(label)}</span><strong>${h(value)}</strong></div>`).join('');
        $('vwProfiles').innerHTML = profileList(profileRows,selectedId);
        $('vwCandidates').innerHTML = candidateList(data.eligible_applications || []);
        $('vwProfileCount').textContent = range(offset,data.profile_total);
        $('vwCandidateCount').textContent = range(candidateOffset,data.eligible_total);
        $('vwPrev').disabled = offset === 0;
        $('vwNext').disabled = offset + pageSize >= data.profile_total;
        $('vwCandidatePrev').disabled = candidateOffset === 0;
        $('vwCandidateNext').disabled = candidateOffset + pageSize >= data.eligible_total;
      } catch (error) { if (current() && ticket === latest) notice(error.message,'error'); }
    }

    async function loadDetail(id, scroll = false) {
      selectedId = id;
      const ticket = ++detailSequence;
      $('vwProfiles').innerHTML = profileList(profileRows,selectedId);
      $('vwDetail').innerHTML = '<p class="vw-empty">Loading volunteer profile…</p>';
      try {
        const data = await api(`${endpoint}/${encodeURIComponent(id)}`);
        if (!current() || ticket !== detailSequence || id !== selectedId) return;
        $('vwDetail').innerHTML = renderDetail(data);
        if (scroll && matchMedia('(max-width: 850px)').matches) $('vwDetail').scrollIntoView({block:'start'});
      } catch (error) { if (current() && ticket === detailSequence) $('vwDetail').innerHTML = `<p class="notice error" role="alert">${h(error.message)}</p>`; }
    }

    async function submit(button, action) {
      if (busy || !current()) return;
      busy = true;
      if (button) button.disabled = true;
      try { await action(); }
      catch (error) { if (current()) notice(error.message,'error'); }
      finally { busy = false; if (current() && button?.isConnected) button.disabled = false; }
    }

    $('vwSearch').addEventListener('submit', event => { event.preventDefault(); query = event.target.elements.q.value.trim(); filter = event.target.elements.status.value; offset = 0; loadDirectory(); });
    $('vwCandidateSearch').addEventListener('submit', event => { event.preventDefault(); candidateQuery = event.target.elements.q.value.trim(); candidateOffset = 0; loadDirectory(); });
    $('vwPrev').addEventListener('click', () => { offset = Math.max(0,offset-pageSize); loadDirectory(); });
    $('vwNext').addEventListener('click', () => { offset += pageSize; loadDirectory(); });
    $('vwCandidatePrev').addEventListener('click', () => { candidateOffset = Math.max(0,candidateOffset-pageSize); loadDirectory(); });
    $('vwCandidateNext').addEventListener('click', () => { candidateOffset += pageSize; loadDirectory(); });
    $('vwProfiles').addEventListener('click', event => { const button = event.target.closest('[data-vw-profile]'); if (button && !busy) loadDetail(button.dataset.vwProfile,true); });
    $('vwCandidates').addEventListener('click', event => {
      const button = event.target.closest('[data-vw-enroll]');
      if (!button) return;
      submit(button, async () => {
        const result = await api(endpoint,{method:'POST',body:{application_id:button.dataset.vwEnroll}});
        if (!current()) return;
        notice('Volunteer enrolled.');
        await loadDirectory();
        if (current()) await loadDetail(result.profile.id,true);
      });
    });
    $('vwDetail').addEventListener('submit', event => {
      event.preventDefault();
      const form = event.target;
      const id = selectedId;
      if (!id) return;
      const values = Object.fromEntries(new FormData(form));
      const button = event.submitter || form.querySelector('button[type="submit"]');
      let url = `${endpoint}/${encodeURIComponent(id)}`, method = 'PATCH', success = 'Volunteer profile saved.';
      if (form.id === 'vwAttendanceForm') { url += '/attendance'; method = 'POST'; success = 'Attendance recorded.'; }
      else if (form.dataset.vwAttendance) { url += `/attendance/${encodeURIComponent(form.dataset.vwAttendance)}`; success = 'Attendance updated.'; }
      else if (form.id !== 'vwProfileForm') return;
      submit(button,async () => {
        await api(url,{method,body:values});
        if (!current()) return;
        notice(success);
        await loadDirectory();
        if (current() && selectedId === id) await loadDetail(id);
      });
    });
    await loadDirectory();
  } catch (error) { if (current()) errorView(error.message); }
}
