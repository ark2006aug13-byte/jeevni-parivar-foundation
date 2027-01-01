import { api } from '../api.js';
import { canRead } from '../rbac.js';
import { state } from '../state.js';
import { $, emptyState, errorView, formatDate, h, heading, icon, loading, titleOf } from '../utils.js';

const agentIcons = Object.freeze({
  head: 'assistants', rescue: 'rescue_cases', volunteer: 'applications',
  communication: 'enquiries', analytics: 'metrics', content: 'stories'
});
const sourceEntities = new Set([
  'programs', 'projects', 'events', 'media', 'stories', 'metrics', 'documents',
  'team', 'policies', 'campaigns', 'rescue_cases', 'applications', 'enquiries', 'registrations'
]);
const taskRoot = '/api/admin/assistant-tasks';
const taskStatuses = {
  completed: 'Completed', pending: 'Awaiting approval', approved: 'Approved',
  dismissed: 'Dismissed', expired: 'Expired'
};

let controller;

/** Cancels session-bound reads and drops the workspace result on route changes. */
export function leaveAssistants() {
  controller?.abort();
  controller = undefined;
}

function permittedAgent(id) {
  if (!Object.hasOwn(agentIcons, id)) return false;
  const role = state.user?.role;
  return id === 'content' ? ['admin', 'editor', 'reviewer'].includes(role) : ['admin', 'coordinator'].includes(role);
}

function items(value) {
  return Array.isArray(value) ? value : [];
}

function renderCatalog(catalog) {
  return catalog.map((agent) => `
    <article class="panel agent-card">
      <div class="agent-card-title">${icon(agentIcons[agent.id], 'stat-icon')}<h2>${h(agent.name)}</h2></div>
      <p>${h(agent.description)}</p>
      <button type="button" class="button ${agent.id === 'head' ? 'primary' : 'secondary'}" data-agent-run="${h(agent.id)}" data-assistant-id="${h(agent.id)}">${h(agent.taskLabel || 'Run report')}</button>
    </article>`).join('');
}

function renderSection(section) {
  const metrics = items(section.metrics).map((metric) => `<div class="agent-metric"><dt>${h(metric.label)}</dt><dd>${h(metric.value ?? 'Not available')}</dd></div>`).join('');
  const sources = items(section.sources).filter((source) => sourceEntities.has(source.entity) && canRead(source.entity)).map((source) => `
      <li><span>${h(source.label || 'Record')}</span><code>${h(source.id)}</code> <a href="#${source.entity}">Open ${h(titleOf(source.entity))}</a></li>`).join('');
  return `<article class="agent-result-section"><h3>${h(section.title)}</h3><p>${h(section.summary)}</p>
    ${metrics ? `<dl class="agent-metrics">${metrics}</dl>` : ''}
    ${sources ? `<details class="agent-sources"><summary>Source references</summary><ul>${sources}</ul></details>` : ''}
    </article>`;
}

function renderTaskIntake(tasks, catalog) {
  if (!tasks) return '';
  const choices = items(tasks.intents).filter(intent => catalog.some(agent => agent.id === intent.agent));
  if (!choices.length) return '';
  return `<section class="panel agent-output" aria-labelledby="agentTaskHeading">
    <h2 id="agentTaskHeading">${catalog.some(agent => agent.id === 'head') ? 'Direct a task through the Head Agent' : 'Run an available task'}</h2>
    <form id="agentTaskForm" class="agent-review">
      <label for="agentTaskIntent">Task</label>
      <select id="agentTaskIntent" required><option value="">Choose a task</option>${choices.map(intent =>
        `<option value="${h(intent.id)}">${h(intent.label)}</option>`).join('')}</select>
      <button type="submit" class="button primary" id="agentTaskRun">Run task</button>
    </form>
    <details class="agent-sources"><summary>Your task history</summary><div id="agentTaskHistory"></div></details>
  </section>`;
}

function renderTaskHistory(history, catalog) {
  if (!history.length) return '<p>No recent routed tasks.</p>';
  const names = new Map(catalog.map(agent => [agent.id, agent.name]));
  return `<ul>${history.map(task => {
    const agentNames = items(task.selectedAgents).map(id => names.get(id)).filter(Boolean);
    const metrics = items(task.summary?.sections).flatMap(section => items(section.metrics));
    return `<li><strong>${h(task.label)}</strong> · ${h(taskStatuses[task.status] || task.status)}
      <span> · ${h(formatDate(task.createdAt, true))}</span>${agentNames.length ? `<p>${h(agentNames.join(', '))}</p>` : ''}
      ${metrics.length ? `<details><summary>Saved aggregate summary</summary><dl class="agent-metrics">${metrics.map(metric =>
        `<div class="agent-metric"><dt>${h(metric.label)}</dt><dd>${h(metric.value)}</dd></div>`).join('')}</dl></details>` : ''}
    </li>`;
  }).join('')}</ul>`;
}

function renderResult(result, modelConfigured, proposal) {
  const sectionList = items(result.sections).map(renderSection).join('');
  const limitations = items(result.limitations).map((text) => `<li>${h(text)}</li>`).join('');
  const draft = typeof result.draft === 'string' ? result.draft.trim() : '';
  return `<div class="agent-output-head"><div><h2 tabindex="-1" id="agentOutputHeading">${h(result.agent?.name || 'Assistant')} ${result.agent?.id === 'head' ? 'delegation report' : 'report'}</h2>
    <p>Generated ${h(formatDate(result.generatedAt, true))} · Local rules · Review required</p></div>
    <button type="button" class="button subtle" id="agentDismiss">${proposal ? 'Dismiss proposal' : 'Dismiss report'}</button></div>
    <div class="agent-result-sections">${sectionList || '<p>No report sections were returned.</p>'}</div>
    ${draft ? `<div class="agent-draft"><h3>Draft for staff review</h3><p>Nothing is sent from this workspace. Verify recipients, details and consent separately.</p><label for="agentDraft" class="visually-hidden">Assistant draft</label><textarea id="agentDraft" rows="7" readonly>${h(draft)}</textarea></div>` : ''}
    ${limitations ? `<div class="agent-limitations"><h3>Limitations</h3><ul>${limitations}</ul></div>` : ''}
    ${proposal ? `<div class="agent-limitations"><h3>Proposed action</h3><p>Save the aggregate metrics shown above to your private task history. Source references are for review and are excluded from the saved summary. Review and decide by ${h(formatDate(proposal.expiresAt, true))}.</p></div>` : ''}
    <div class="agent-review"><label><input type="checkbox" id="agentReviewed"> I have checked the report and source references.</label>
    ${proposal ? '<button type="button" class="button primary" id="agentApprove" disabled>Approve and save summary</button>' : ''}
    ${draft ? '<button type="button" id="agentCopy" class="button secondary" disabled>Copy reviewed draft</button>' : ''}
    <p id="agentReviewStatus" role="status" aria-live="polite">Review is local to this screen. No records are changed.</p></div>
    ${modelConfigured ? '<div class="agent-local-model"><h3>Optional local AI draft</h3><p>Use the configured local model to draft text. The rule-based report remains the source of facts.</p><button type="button" class="button secondary" id="agentModelRun">Draft with local AI</button><div id="agentModelOutput" aria-label="Local AI draft"></div></div>' : ''}`;
}

/** Staff-only, on-demand local rule reports. All data is kept in this route's memory. */
export async function assistants() {
  leaveAssistants();
  if (!canRead('assistants')) return;
  const active = new AbortController();
  controller = active;
  const request = ++state.request;
  const user = state.user;
  const current = () => !active.signal.aborted && state.route === 'assistants' &&
    state.user === user && state.request === request && location.hash === '#assistants';

  loading('Loading agents.');
  try {
    const [response, tasks] = await Promise.all([
      api('/api/admin/assistants', { signal: active.signal }),
      api(taskRoot, { signal: active.signal }).catch(() => null)
    ]);
    if (!current()) return;
    if (response.mode !== 'local_rules') throw new Error('The local assistant mode is unavailable.');
    const catalog = items(response.items).filter((agent) => agent && permittedAgent(agent.id));
    $('content').innerHTML = heading('Agents', 'Run staff-only workload summaries, content checks and communication drafts.', '<button type="button" class="button subtle" data-action="refresh">Refresh</button>') +
      `<div class="notice agent-notice"><strong>Local rule-based pilot.</strong> ${response.modelConfigured === true ? 'Optional local AI drafting is available.' : 'No AI model is configured.'}</div>` +
      renderTaskIntake(tasks, catalog) +
      (catalog.length ? `<div class="agent-grid">${renderCatalog(catalog)}</div>` : emptyState('No assistants available', 'Your role has no assigned assistant tasks.')) +
      `<section class="panel agent-output" id="agentOutput" data-assistant-result aria-label="Agent report">${emptyState('Choose an agent', 'Run a report to inspect metrics, source references and suggested next steps.', { small: true, icon: 'assistants' })}</section>`;
    const output = $('agentOutput');
    const runButtons = [...$('content').querySelectorAll('[data-agent-run], #agentTaskRun')];
    const taskSelect = $('agentTaskIntent');
    const history = $('agentTaskHistory');
    if (history) history.innerHTML = renderTaskHistory(items(tasks.history), catalog);
    let historyRequest = 0;
    function setBusy(busy) {
      runButtons.forEach(entry => { entry.disabled = busy; });
      if (taskSelect) taskSelect.disabled = busy;
    }
    async function refreshHistory() {
      if (!history) return;
      const version = ++historyRequest;
      try {
        const updated = await api(taskRoot, { signal: active.signal });
        if (current() && version === historyRequest) history.innerHTML = renderTaskHistory(items(updated.history), catalog);
      } catch {
        if (current() && version === historyRequest) history.innerHTML = '<p>Task history is temporarily unavailable. Refresh to try again.</p>';
      }
    }

    async function run(agentId, button, intent) {
      if (!current() || !catalog.some((agent) => agent.id === agentId) || !permittedAgent(agentId)) return;
      setBusy(true);
      output.setAttribute('aria-busy', 'true');
      output.innerHTML = '<p class="agent-progress" role="status"><span class="spinner" aria-hidden="true"></span> Running local report…</p>';
      try {
        const taskRun = intent ? await api(taskRoot, { method: 'POST', body: { intent }, signal: active.signal }) : null;
        const result = taskRun ? taskRun.report : await api('/api/admin/assistants/run', { method: 'POST', body: { agent: agentId }, signal: active.signal });
        if (!current()) return;
        if (result.mode !== 'local_rules' || result.agent?.id !== agentId) throw new Error('The requested report could not be verified.');
        const proposal = taskRun?.proposal?.action === 'save_operations_summary' ? taskRun.task : null;
        output.innerHTML = renderResult(result, response.modelConfigured === true && !proposal, proposal);
        if (taskRun) void refreshHistory();
        $('agentOutputHeading')?.focus({ preventScroll: true });
        const reviewedField = $('agentReviewed');
        const approveButton = $('agentApprove');
        const dismissButton = $('agentDismiss');
        async function decide(decision) {
          if (!current() || !dismissButton.isConnected || (decision === 'approve' && !reviewedField.checked)) return;
          approveButton.disabled = true;
          dismissButton.disabled = true;
          reviewedField.disabled = true;
          setBusy(true);
          try {
            const { task } = await api(`${taskRoot}/${encodeURIComponent(proposal.id)}/decision`, {
              method: 'POST', body: { decision, confirm: true }, signal: active.signal
            });
            if (!current() || !dismissButton.isConnected) return;
            if (task.id !== proposal.id || task.status !== (decision === 'approve' ? 'approved' : 'dismissed')) {
              throw new Error('The proposal decision could not be verified.');
            }
            const saved = task.status === 'approved';
            output.innerHTML = emptyState(saved ? 'Summary saved' : 'Proposal dismissed',
              saved ? 'The aggregate summary is in your private task history.' : 'No aggregate summary was saved.',
              { small: true, icon: 'assistants' });
            void refreshHistory();
          } catch (error) {
            if (current() && dismissButton.isConnected) $('agentReviewStatus').textContent = error.message;
          } finally {
            if (current()) {
              setBusy(false);
              reviewedField.disabled = false;
              approveButton.disabled = !reviewedField.checked;
              dismissButton.disabled = false;
              if (!dismissButton.isConnected) button.focus();
            }
          }
        }
        approveButton?.addEventListener('click', () => decide('approve'));
        $('agentDismiss').addEventListener('click', () => {
          if (!current()) return;
          if (proposal) { void decide('dismiss'); return; }
          output.innerHTML = emptyState('Report dismissed', 'Run an agent again whenever you need an updated report.', { small: true, icon: 'assistants' });
          button.focus();
        });
        $('agentReviewed').addEventListener('change', (event) => {
          if (!current()) return;
          const reviewed = event.target.checked;
          if ($('agentCopy')) $('agentCopy').disabled = !reviewed;
          if (approveButton) approveButton.disabled = !reviewed;
          $('agentReviewStatus').textContent = reviewed ? 'Marked reviewed on this screen only. No records are changed.' : 'Review is local to this screen. No records are changed.';
        });
        $('agentCopy')?.addEventListener('click', async () => {
          if (!current() || !$('agentReviewed')?.checked) return;
          const draft = $('agentDraft');
          const status = $('agentReviewStatus');
          try {
            await navigator.clipboard.writeText(draft.value);
            if (current() && status.isConnected) status.textContent = 'Draft copied to your clipboard. Nothing has been sent.';
          } catch {
            if (current() && draft.isConnected) {
              draft.focus(); draft.select();
              status.textContent = 'Clipboard unavailable. Copy the selected draft manually.';
            }
          }
        });
        $('agentModelRun')?.addEventListener('click', async (event) => {
          if (!current()) return;
          const modelButton = event.currentTarget;
          const modelOutput = $('agentModelOutput');
          const modelCurrent = () => current() && modelOutput.isConnected;
          modelButton.disabled = true;
          modelOutput.setAttribute('aria-busy', 'true');
          modelOutput.innerHTML = '<p class="agent-progress" role="status"><span class="spinner" aria-hidden="true"></span> Drafting with your configured local model…</p>';
          try {
            const model = await api('/api/admin/assistants/draft', { method: 'POST', body: { agent: agentId }, signal: active.signal });
            if (!modelCurrent()) return;
            if (model.mode !== 'local_model' || model.agent?.id !== agentId || typeof model.draft !== 'string') throw new Error('The local model did not return a verified draft response.');
            const modelLimits = items(model.limitations).map((text) => `<li>${h(text)}</li>`).join('');
            modelOutput.innerHTML = `<div class="agent-draft"><h3>Unverified local AI draft</h3><p>${h(model.model || 'Local model')} · ${h(formatDate(model.generatedAt, true))}. Check every claim against the rule-based report and source records.</p>
              <label for="agentModelDraft" class="visually-hidden">Unverified local AI draft</label><textarea id="agentModelDraft" rows="7" readonly>${h(model.draft)}</textarea>${modelLimits ? `<ul>${modelLimits}</ul>` : ''}
              <div class="agent-review"><label><input type="checkbox" id="agentModelReviewed"> I have checked the AI draft against the source records.</label><button type="button" class="button secondary" id="agentModelCopy" disabled>Copy reviewed AI draft</button><p role="status" id="agentModelStatus">Review is local; nothing is sent.</p></div></div>`;
            $('agentModelReviewed').addEventListener('change', (change) => {
              if (current() && modelOutput.isConnected) $('agentModelCopy').disabled = !change.target.checked;
            });
            $('agentModelCopy').addEventListener('click', async () => {
              if (!current() || !modelOutput.isConnected || !$('agentModelReviewed')?.checked) return;
              const draft = $('agentModelDraft');
              const status = $('agentModelStatus');
              try {
                await navigator.clipboard.writeText(draft.value);
                if (current() && status.isConnected) status.textContent = 'Draft copied. Nothing has been sent.';
              } catch {
                if (current() && draft.isConnected) {
                  draft.focus(); draft.select(); status.textContent = 'Clipboard unavailable. Copy the selected draft manually.';
                }
              }
            });
          } catch (error) {
            if (modelCurrent()) modelOutput.innerHTML = `<div class="notice error" role="alert">${h(error.message)}</div><p>The rule-based report above remains available.</p>`;
          } finally {
            if (current() && modelOutput.isConnected) {
              modelButton.disabled = false;
              modelOutput.removeAttribute('aria-busy');
            }
          }
        });
      } catch (error) {
        if (current()) output.innerHTML = `<div class="notice error" role="alert">${h(error.message)}</div><p>Choose an agent to try again.</p>`;
      } finally {
        if (current()) {
          setBusy(false);
          output.removeAttribute('aria-busy');
        }
      }
    }

    runButtons.filter(button => button.dataset.agentRun).forEach((button) =>
      button.addEventListener('click', () => run(button.dataset.agentRun, button)));
    $('agentTaskForm')?.addEventListener('submit', event => {
      event.preventDefault();
      const intent = items(tasks.intents).find(item => item.id === taskSelect.value);
      if (intent) void run(intent.agent, $('agentTaskRun'), intent.id);
    });
  } catch (error) {
    if (current()) errorView(error.message);
  }
}
