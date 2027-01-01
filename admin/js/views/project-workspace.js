import { state } from '../state.js';
import { api } from '../api.js';
import { $, h, heading, loading, errorView, statusBadge } from '../utils.js';
import { notice } from '../components/toast.js';
import { askConfirm } from '../components/dialog.js';

const endpoint = '/api/admin/project-workspace';
const pageSize = 30;
const clean = value => value ?? '';
const dateToday = () => new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Kolkata', year:'numeric', month:'2-digit', day:'2-digit'}).format(new Date());
const overdue = item => item.deadline && item.deadline < dateToday() && !['completed','archived'].includes(item.status);
const progressLabel = item => item.progress === null ? 'Not recorded' : `${item.progress}%`;

function card(item, activeId) {
  return `<button type="button" class="pw-project${item.id === activeId ? ' pw-selected' : ''}" aria-pressed="${item.id === activeId}" data-pw-project="${h(item.id)}">
    <span class="pw-card-heading"><strong>${h(item.title)}</strong>${statusBadge(item.status)}</span>
    <span class="pw-program">${h(item.program_title || 'No program')}</span>
    <span class="pw-progress-caption"><span>Recorded progress</span><strong>${h(progressLabel(item))}</strong></span>
    ${item.progress === null ? '<span class="pw-progress-unrecorded"></span>' : `<progress max="100" value="${h(item.progress)}" aria-label="Recorded progress ${h(item.progress)} percent"></progress>`}
    <span class="pw-card-footer"><span>${h(item.completed_count)} of ${h(item.milestone_count)} milestones</span><span class="${overdue(item) ? 'pw-overdue' : ''}">${item.deadline ? h(item.deadline) + (overdue(item) ? ' · overdue' : '') : 'No deadline'}</span></span>
    <span class="pw-card-assignee">${h(item.assignee_name || 'Unassigned')}${item.assignee_name && !item.assignee_active ? ' (inactive)' : ''}</span>
  </button>`;
}

function staffOptions(assignees, item) {
  const exists = assignees.some(a => a.id === item.assigned_to);
  return '<option value="">Unassigned</option>' + (item.assigned_to && !exists ? `<option selected value="${h(item.assigned_to)}">${h(item.assignee_name || 'Former assignee')} (not currently assignable)</option>` : '') + assignees.map(a => `<option value="${h(a.id)}"${a.id === item.assigned_to ? ' selected' : ''}>${h(a.name)} · ${h(a.role)}</option>`).join('');
}

function milestoneForm(m) {
  return `<form class="pw-milestone${m.completed ? ' pw-milestone-done' : ''}" data-pw-milestone="${h(m.id)}">
    <label class="pw-check"><input type="checkbox" name="completed"${m.completed ? ' checked' : ''}> Completed</label>
    <label>Milestone <input name="title" required maxlength="200" value="${h(m.title)}"></label>
    <label>Due date <input name="due_date" type="date" value="${h(clean(m.due_date))}"></label>
    <div class="pw-milestone-actions"><button class="button secondary" type="submit">Save</button><button class="button subtle" type="button" data-pw-remove="${h(m.id)}">Remove</button></div>
    <p class="pw-form-error" role="alert"></p>
  </form>`;
}

function detailHTML(data) {
  const item = data.item;
  return `<section class="panel pw-detail" aria-label="Project details">
    <div class="pw-detail-header"><div><p class="pw-program">${h(item.program_title || 'No program')}</p><h2>${h(item.title)}</h2>${item.location ? `<p>${h(item.location)}</p>` : ''}</div>${statusBadge(item.status)}</div>
    <p class="pw-hint">Tracking is private. Project publication and public information are managed in <a href="#projects">Projects</a>.</p>
    <form id="pwTracking" class="pw-tracking">
      <h3>Project tracking</h3>
      <div class="pw-field-grid"><label>Recorded progress (%) <input type="number" name="progress" min="0" max="100" step="1" value="${h(clean(item.progress))}" placeholder="Not recorded"></label>
      <label>Deadline <input name="deadline" type="date" value="${h(clean(item.deadline))}"></label>
      <label class="pw-full">Assigned staff <select name="assigned_to">${staffOptions(data.assignees,item)}</select></label></div>
      <p class="pw-hint">Leave progress blank if it has not been measured. Milestone completion is tracked separately.</p>
      <p class="pw-form-error" role="alert"></p><button type="submit" class="button primary">Save tracking</button>
    </form>
    <div class="pw-milestones-heading"><div><h3>Milestones</h3><p>${h(item.completed_count)} completed of ${h(item.milestone_count)} recorded.</p></div></div>
    <div class="pw-milestone-list">${data.milestones.length ? data.milestones.map(milestoneForm).join('') : '<p class="pw-hint">No milestones recorded. Add an agreed project milestone below.</p>'}</div>
    <form id="pwNewMilestone" class="pw-new-milestone"><h3>Add milestone</h3><label>Milestone title <input name="title" required maxlength="200" placeholder="Enter the agreed milestone"></label><label>Due date (optional) <input type="date" name="due_date"></label><p class="pw-form-error" role="alert"></p><button type="submit" class="button secondary">Add milestone</button></form>
  </section>`;
}

export async function projectWorkspace() {
  const request = ++state.request;
  const signedInUser = state.user;
  const current = () => state.request === request && state.user === signedInUser && signedInUser?.role === 'admin' && state.route === 'projects-workspace';
  loading('Loading project workspace.');
  if (!current()) return;
  $('content').innerHTML = heading('Project workspace','Record progress, deadlines, staff assignments and milestones.', '<a class="button secondary" href="#projects">Project records</a><button type="button" class="button subtle" data-action="refresh">Refresh</button>') + `<div class="pw-workspace">
    <section class="panel pw-project-list" aria-label="Projects"><form id="pwFilter" class="pw-filter"><label>Search projects <input name="search" type="search" maxlength="150" placeholder="Project title"></label><label>Status <select name="status"><option value="">All statuses</option><option value="planned">Planned</option><option value="ongoing">Ongoing</option><option value="completed">Completed</option><option value="archived">Archived</option></select></label><button class="button secondary" type="submit">Filter</button></form><p id="pwCount" class="pw-hint" role="status"></p><div id="pwProjects" class="pw-project-cards"></div><div class="pw-pagination"><button type="button" class="button subtle" id="pwPrev">Previous</button><span id="pwPage"></span><button type="button" class="button subtle" id="pwNext">Next</button></div></section>
    <section class="pw-detail-shell" id="pwDetail" aria-label="Selected project"><div class="panel pw-empty"><h2>Select a project</h2><p>Choose an existing record to manage its tracking.</p></div></section></div>`;
  const filter = $('pwFilter');
  let page = 1, total = 0, list = [], activeId = null, listToken = 0, detailToken = 0, working = false;
  let filters = {search:'',status:''};

  function drawList() {
    if (!current()) return;
    $('pwProjects').innerHTML = list.length ? list.map(item => card(item,activeId)).join('') : '<div class="pw-empty"><p>No projects match these filters. Create a project in Project records.</p></div>';
    $('pwCount').textContent = `${total} project${total === 1 ? '' : 's'}`;
    $('pwPage').textContent = `Page ${page} of ${Math.max(1,Math.ceil(total/pageSize))}`;
    $('pwPrev').disabled = page <= 1 || working;
    $('pwNext').disabled = page >= Math.ceil(total/pageSize) || working;
  }

  async function loadList() {
    const token = ++listToken;
    const query = new URLSearchParams({...filters,limit:String(pageSize),offset:String((page-1)*pageSize)});
    $('pwCount').textContent = 'Loading projects.';
    $('pwPrev').disabled = $('pwNext').disabled = true;
    try {
      const data = await api(`${endpoint}?${query}`);
      if (!current() || token !== listToken) return;
      list = data.items || []; total = data.total || 0;
      if (!list.length && page > 1) {page = Math.max(1,Math.ceil(total/pageSize)); return loadList();}
      drawList();
    } catch(error) {
      if (current() && token === listToken) $('pwCount').textContent = error.message;
    }
  }

  function renderDetail(data) {
    if (!current()) return;
    const shell = $('pwDetail');
    shell.innerHTML = detailHTML(data);
    for (const form of shell.querySelectorAll('form')) form.dataset.pwInitial = JSON.stringify(Object.fromEntries(new FormData(form)));
  }

  function dirtyForms(except = null) {
    return [...$('pwDetail').querySelectorAll('form')].some(form => form !== except && form.dataset.pwInitial !== JSON.stringify(Object.fromEntries(new FormData(form))));
  }

  async function select(id) {
    if (!current() || working || id === activeId) return;
    if (dirtyForms() && !await askConfirm('Discard unsaved edits?', 'The current project has changes that were not saved.', 'Switch project')) return;
    if (!current() || working) return;
    activeId = id;
    const token = ++detailToken;
    drawList();
    $('pwDetail').innerHTML = '<div class="panel pw-empty"><p>Loading project details.</p></div>';
    try {
      const data = await api(`${endpoint}/${encodeURIComponent(id)}`);
      if (!current() || token !== detailToken) return;
      renderDetail(data);
    } catch (error) {
      if (current() && token === detailToken) {
        activeId = null;
        drawList();
        $('pwDetail').innerHTML = `<div class="panel pw-empty" role="alert">${h(error.message)}</div>`;
      }
    }
  }

  async function mutate(path, method, payload, form, success) {
    if (!current() || working || !activeId) return;
    if (dirtyForms(form) && !await askConfirm('Discard other unsaved changes?', 'Save the other changed forms first if you want to keep those changes.', 'Continue')) return;
    if (!current() || working) return;
    working = true;
    const token = detailToken;
    const error = form?.querySelector('.pw-form-error');
    if (error) error.textContent = '';
    const controls = [...$('pwDetail').querySelectorAll('button,input,select')];
    for (const control of controls) control.disabled = true;
    try {
      const result = await api(path,{method,...(payload === undefined ? {} : {body:payload})});
      if (!current() || token !== detailToken) return;
      renderDetail(result);
      notice(success);
      await loadList();
    } catch (err) {
      if (current() && token === detailToken) {
        if (error) error.textContent = err.message;
        else notice(err.message,'error');
      }
    } finally {
      working = false;
      if (current() && token === detailToken) {for (const control of controls) control.disabled = false; drawList();}
    }
  }

  filter.addEventListener('submit',event => {event.preventDefault(); if (!working) {filters = Object.fromEntries(new FormData(filter)); page = 1; loadList();}});
  $('pwPrev').addEventListener('click',() => {if (!working && page > 1) {page--; loadList();}});
  $('pwNext').addEventListener('click',() => {if (!working && page < Math.ceil(total/pageSize)) {page++; loadList();}});
  $('pwProjects').addEventListener('click',event => {const button = event.target.closest('[data-pw-project]'); if (button) select(button.dataset.pwProject);});
  $('pwDetail').addEventListener('submit',event => {
    event.preventDefault();
    const form = event.target;
    const prefix = `${endpoint}/${encodeURIComponent(activeId)}`;
    const f = form.elements;
    if (form.id === 'pwTracking') mutate(prefix,'PATCH',{progress:f.progress.value === '' ? null : Number(f.progress.value),deadline:f.deadline.value || null,assigned_to:f.assigned_to.value || null},form,'Project tracking saved.');
    else if (form.id === 'pwNewMilestone') mutate(`${prefix}/milestones`,'POST',{title:f.title.value,due_date:f.due_date.value || null,completed:false},form,'Milestone added.');
    else if (form.dataset.pwMilestone) mutate(`${prefix}/milestones/${encodeURIComponent(form.dataset.pwMilestone)}`,'PATCH',{title:f.title.value,due_date:f.due_date.value || null,completed:f.completed.checked},form,'Milestone saved.');
  });
  $('pwDetail').addEventListener('click',async event => {
    const button = event.target.closest('[data-pw-remove]');
    if (!button || working || !current()) return;
    if (!await askConfirm('Remove this milestone?', 'This removes only this private milestone record.', 'Remove') || !current()) return;
    mutate(`${endpoint}/${encodeURIComponent(activeId)}/milestones/${encodeURIComponent(button.dataset.pwRemove)}`,'DELETE',undefined,button.closest('form'),'Milestone removed.');
  });
  await loadList();
}
