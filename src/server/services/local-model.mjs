import { fail } from '../utils/http.mjs';

// An optional, explicitly configured Ollama model. Fixed loopback address;
// never accept an endpoint, credentials, or free-text instructions from staff.
export function configuredModel(env = process.env) {
  const value = (env.JPF_LOCAL_MODEL || '').trim();
  return /^[a-z0-9][a-z0-9_.-]{0,64}:[a-z0-9][a-z0-9_.-]{0,64}$/i.test(value) && !/cloud/i.test(value) ? value : null;
}

export function aggregateModelInput(report) {
  // Project from the trusted rule result, excluding sources, IDs, summaries,
  // record text, contacts and drafts. Only server-defined labels and finite
  // numeric values (or the fixed missing-measurement marker) are included.
  return { task: report.agent.id, sections: report.sections.map(section => ({
    title: section.title,
    metrics: section.metrics.filter(({value}) => Number.isFinite(value) || value === 'Not measured').map(({label,value}) => ({label,value}))
  })) };
}

let busy = false;
export async function generateLocalDraft(report, { fetcher = fetch, env = process.env } = {}) {
  const model = configuredModel(env);
  if (!model) fail(503, 'Local AI is not configured. The rule-based assistants remain available.');
  if (busy) fail(429, 'A local AI draft is already running. Try again when it finishes.');
  busy = true;
  try {
    const options = { redirect: 'error', signal: AbortSignal.timeout(45_000) };
    const tags = await fetcher('http://127.0.0.1:11434/api/tags', options);
    if (!tags.ok) fail(503, 'The local model service is unavailable.');
    const data = await tags.json();
    const installed = Array.isArray(data.models) && data.models.some(item =>
      (item.name === model || item.model === model) && Number.isFinite(item.size) && item.size > 0 && item.details?.format === 'gguf' && !item.remote_model && !item.remote_host);
    if (!installed) fail(503, 'The configured local GGUF model is not installed. No model was downloaded or called.');
    const facts = aggregateModelInput(report);
    const response = await fetcher('http://127.0.0.1:11434/api/generate', {
      ...options, method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ model, stream: false, keep_alive: 0,
        system: 'You draft notes for an NGO staff member. Use only the supplied aggregate figures. Do not invent facts, individual cases, promises, names, contacts, outcomes, or directions. Do not make triage, dispatch, publication, payment, eligibility or sending decisions. Suggest only human verification of queues and records. If a measurement is absent say so. Write a short, plain-text draft, not an approved decision.',
        prompt: JSON.stringify(facts), options: {temperature: 0.1, num_predict: 240, num_ctx: 2048} })
    });
    if (!response.ok) fail(503, 'The local model could not produce a draft.');
    const output = await response.json();
    if (output.done !== true || typeof output.response !== 'string' || !output.response.trim() || output.response.length > 6000) {
      fail(503, 'The local model returned an incomplete or invalid draft.');
    }
    return { agent: report.agent, mode: 'local_model', generatedAt: new Date().toISOString(), model,
      basedOn: { generatedAt: report.generatedAt, sections: facts.sections },
      draft: output.response.trim(), limitations: [
        'Unverified local AI draft. Check every statement against the rule-based report and source records.',
        'Only aggregate metrics were supplied. No individual records, contacts or tracking credentials were provided.',
        'No records were changed and no messages were sent. Human review is required.'
      ] };
  } catch (error) {
    if (error?.status === 503) throw error;
    fail(503, 'Local AI is unavailable or timed out. The rule-based report is still available.');
  } finally { busy = false; }
}
