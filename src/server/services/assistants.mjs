import { activeAssignee, followUpMetrics, qAll, qGet, todayIstExpr } from '../../../db.mjs';
import { can } from '../middleware/auth.mjs';
import { fail } from '../utils/http.mjs';

const OPS = ['admin', 'coordinator'];
const CONTENT = ['admin', 'editor', 'reviewer'];
const SOURCE_LIMIT = 8;
const AGENTS = Object.freeze([
  { id: 'head', name: 'Head Agent', description: 'Combines permitted specialist reports into one operations briefing.', taskLabel: 'Prepare briefing', roles: OPS, entities: ['applications', 'enquiries', 'rescue_cases'] },
  { id: 'rescue', name: 'Rescue Assistant', description: 'Summarizes active rescue reports and recorded assignment gaps.', taskLabel: 'Review rescue queue', roles: OPS, entities: ['rescue_cases'] },
  { id: 'volunteer', name: 'Volunteer Agent', description: 'Reviews application workload, overdue follow-ups and assignment gaps.', taskLabel: 'Review applications', roles: OPS, entities: ['applications'] },
  { id: 'communication', name: 'Communication Agent', description: 'Reviews enquiry follow-ups and prepares a neutral reply template.', taskLabel: 'Prepare follow-up draft', roles: OPS, entities: ['enquiries'] },
  { id: 'analytics', name: 'Analytics Agent', description: 'Summarizes aggregate operational workload and rescue acknowledgement data.', taskLabel: 'Prepare summary', roles: OPS, entities: ['applications', 'enquiries', 'rescue_cases'] },
  { id: 'content', name: 'Content Agent', description: 'Counts unpublished content and outstanding recorded publication consent.', taskLabel: 'Review content readiness', roles: CONTENT, entities: [] }
]);

const CONTENT_TABLES = Object.freeze([
  ['programs', 'Programs', false],
  ['projects', 'Projects', false],
  ['events', 'Events', false],
  ['media', 'Media', true],
  ['stories', 'Stories', true],
  ['metrics', 'Impact metrics', false],
  ['documents', 'Documents', false],
  ['team', 'Team', true],
  ['policies', 'Policies', false],
  ['campaigns', 'Campaigns', false]
]);

const OPEN = Object.freeze({
  rescue_cases: "status NOT IN ('released','closed','archived')",
  applications: "status NOT IN ('accepted','rejected','declined','completed','archived')",
  enquiries: "status NOT IN ('resolved','closed','archived')"
});

const STATUS_LABELS = Object.freeze({
  reported: 'Reported',
  triaged: 'Triaged',
  in_care: 'In care',
  rescued: 'Rescued',
  rehabilitated: 'Rehabilitated',
  new: 'New',
  pending: 'Pending',
  reviewing: 'Reviewing',
  reviewed: 'Reviewed',
  shortlisted: 'Shortlisted',
  in_progress: 'In progress'
});
const URGENCY_LABELS = Object.freeze({ low: 'Low', medium: 'Medium', high: 'High', critical: 'Critical' });

function overdueSql() {
  return `follow_up_at IS NOT NULL AND follow_up_at < ${todayIstExpr()}`;
}

function allowed(user, agent) {
  return agent.roles.includes(user?.role) && agent.entities.every((entity) => can(user, entity));
}

export function getAssistants(user) {
  return AGENTS.filter((agent) => allowed(user, agent)).map(({ id, name, description, taskLabel }) => ({
    id,
    name,
    description,
    taskLabel
  }));
}

function unassigned(entity) {
  return `NOT ${activeAssignee(entity)}`;
}

const metric = (label, value) => ({ label, value });
const source = (entity, id, label) => ({ entity, id, label });
const labelOf = (status) => (Object.hasOwn(STATUS_LABELS, status) ? STATUS_LABELS[status] : 'Open');

async function rescueSection(user) {
  if (!can(user, 'rescue_cases')) fail(403, 'Rescue report access is restricted.');
  const gap = unassigned('rescue_cases');
  const where = `deleted_at IS NULL AND ${OPEN.rescue_cases}`;
  const counts = await qGet(
    `SELECT COUNT(*) AS open,
      COUNT(CASE WHEN urgency IN ('high','critical') THEN 1 END) AS urgent,
      COUNT(CASE WHEN ${gap} THEN 1 END) AS unassigned
     FROM rescue_cases WHERE ${where}`
  );
  const rows = await qAll(
    `SELECT id,status,urgency,CASE WHEN ${gap} THEN 1 ELSE 0 END AS gap FROM rescue_cases WHERE ${where}
     ORDER BY CASE urgency WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
     created_at ASC,id ASC LIMIT ?`,
    SOURCE_LIMIT
  );
  return {
    title: 'Rescue review queue',
    summary: counts.open
      ? `${counts.open} open rescue reports; ${counts.urgent} recorded as high or critical, ${counts.unassigned} without an active assigned staff member. Review current reports before making any response or dispatch decision.`
      : 'There are no open rescue reports in the current records.',
    metrics: [
      metric('Open rescue reports', counts.open),
      metric('Recorded high or critical urgency', counts.urgent),
      metric('Unassigned rescue reports', counts.unassigned)
    ],
    sources: rows.map((row) =>
      source(
        'rescue_cases',
        row.id,
        `Rescue report · ${labelOf(row.status)} · Recorded urgency: ${URGENCY_LABELS[row.urgency] || 'Unknown'}${row.gap ? ' · Unassigned' : ''}`
      )
    )
  };
}

async function followUpSection(user, entity, counts) {
  if (!can(user, entity)) fail(403, 'Follow-up records are restricted.');
  const noun = entity === 'applications' ? 'application' : 'enquiry';
  const plural = entity === 'applications' ? 'applications' : 'enquiries';
  const title = entity === 'applications' ? 'Volunteer application review' : 'Enquiry follow-up review';
  const gap = unassigned(entity);
  const overdue = overdueSql();
  const rows = await qAll(
    `SELECT id,status,CASE WHEN ${overdue} THEN 1 ELSE 0 END AS overdue,CASE WHEN ${gap} THEN 1 ELSE 0 END AS gap FROM ${entity}
     WHERE deleted_at IS NULL AND ${OPEN[entity]}
     ORDER BY (CASE WHEN ${overdue} THEN 1 ELSE 0 END) DESC,(CASE WHEN ${gap} THEN 1 ELSE 0 END) DESC,follow_up_at IS NULL,follow_up_at ASC,created_at ASC,id ASC LIMIT ?`,
    SOURCE_LIMIT
  );
  return {
    title,
    summary: counts.open
      ? `${counts.open} open ${plural}; ${counts.overdue} overdue follow-ups and ${counts.unassigned} without an active assigned staff member. Overdue means before today in India. Review the listed examples and the full queue before responding.`
      : `There are no open ${plural} in the current records.`,
    metrics: [metric(`Open ${plural}`, counts.open), metric('Overdue follow-ups', counts.overdue), metric('Unassigned records', counts.unassigned)],
    sources: rows.map((row) =>
      source(
        entity,
        row.id,
        `${noun[0].toUpperCase() + noun.slice(1)} · ${labelOf(row.status)}${row.overdue ? ' · Overdue' : ''}${row.gap ? ' · Unassigned' : ''}`
      )
    )
  };
}

async function analyticsSection(user, counts) {
  for (const entity of ['applications', 'enquiries', 'rescue_cases']) {
    if (!can(user, entity)) fail(403, 'Operational analytics are restricted.');
  }
  const examples = [];
  const overdue = overdueSql();
  for (const [entity, label] of [
    ['applications', 'Application'],
    ['enquiries', 'Enquiry']
  ]) {
    const rows = await qAll(
      `SELECT id FROM ${entity} WHERE deleted_at IS NULL AND ${OPEN[entity]} AND ${overdue} ORDER BY follow_up_at ASC,id ASC LIMIT 2`
    );
    examples.push(...rows.map((row) => source(entity, row.id, `${label} · Overdue follow-up sample`)));
  }
  const rescueSamples = await qAll(
    'SELECT id FROM rescue_cases WHERE deleted_at IS NULL AND first_acknowledged_at IS NOT NULL ORDER BY first_acknowledged_at DESC,id ASC LIMIT ?',
    SOURCE_LIMIT - examples.length
  );
  examples.push(...rescueSamples.map((row) => source('rescue_cases', row.id, 'Rescue report · Recorded acknowledgement sample')));
  return {
    title: 'Operational analytics',
    summary: counts.rescue.acknowledgedCount
      ? `Mean acknowledgement time is measured for ${counts.rescue.acknowledgedCount} rescue reports with recorded timestamps. It excludes reports without a recorded first acknowledgement and is not a response or resolution guarantee.`
      : 'There are no recorded first-acknowledgement timestamps available. A mean acknowledgement time cannot be calculated.',
    metrics: [
      metric('Open applications', counts.applications.open),
      metric('Application follow-ups overdue', counts.applications.overdue),
      metric('Open enquiries', counts.enquiries.open),
      metric('Enquiry follow-ups overdue', counts.enquiries.overdue),
      metric('Unassigned rescue reports', counts.rescue.unassigned),
      metric('Rescue acknowledgement samples', counts.rescue.acknowledgedCount),
      metric('Mean first acknowledgement (hours)', counts.rescue.meanAcknowledgementHours ?? 'Not measured')
    ],
    sources: examples
  };
}

async function contentSection(user) {
  const sources = [];
  const metrics = [];
  let totalDrafts = 0;
  let totalMissingConsent = 0;
  for (const [entity, label, requiresConsent] of CONTENT_TABLES) {
    if (!can(user, entity)) continue;
    const count = await qGet(
      `SELECT COUNT(*) AS drafts, ${requiresConsent ? 'COUNT(CASE WHEN consent_confirmed=0 THEN 1 END)' : '0'} AS missing FROM ${entity} WHERE deleted_at IS NULL AND published=0`
    );
    totalDrafts += Number(count.drafts);
    totalMissingConsent += Number(count.missing);
    metrics.push(metric(`${label} unpublished`, Number(count.drafts)));
    if (requiresConsent) metrics.push(metric(`${label} missing publication consent`, Number(count.missing)));
    const remaining = SOURCE_LIMIT - sources.length;
    if (remaining > 0 && count.drafts) {
      const rows = await qAll(
        `SELECT id,${requiresConsent ? 'CASE WHEN consent_confirmed=0 THEN 1 ELSE 0 END' : '0'} AS missing FROM ${entity} WHERE deleted_at IS NULL AND published=0 ORDER BY missing DESC,created_at ASC,id ASC LIMIT ?`,
        remaining
      );
      sources.push(
        ...rows.map((row) =>
          source(entity, row.id, `${label} · Unpublished${row.missing ? ' · Consent not confirmed' : ''}`)
        )
      );
    }
  }
  return {
    title: 'Content readiness',
    summary: `${totalDrafts} unpublished content records; ${totalMissingConsent} have a recorded publication-consent gap. These counts are a review aid, not an approval decision. Rescue reports are excluded from this content check.`,
    metrics: [
      metric('Unpublished content', totalDrafts),
      metric('Unpublished with missing publication consent', totalMissingConsent),
      ...metrics
    ],
    sources
  };
}

const DRAFT =
  'Hello,\n\nThank you for contacting Jeevni Parivar Foundation. Our team will review your message and may get in touch if further details are needed.\n\nKind regards,\nJeevni Parivar Foundation';

const LIMITATIONS = Object.freeze([
  'Local rules and aggregate database queries only; no language model was called for this report and no data leaves this server.',
  'No status, assignment, rescue dispatch, payments, publication or outgoing messages are changed by an assistant run.',
  'The references are bounded examples (up to eight per section); counts cover matching non-deleted records. Review the full current queue before acting.',
  'Drafts require a staff member to verify the recipient, content and context before use.'
]);

export async function runAssistant(user, id) {
  const agent = AGENTS.find((item) => item.id === id);
  if (!agent) fail(400, 'Unknown assistant.');
  if (!allowed(user, agent)) fail(403, 'You do not have permission to run this assistant.');
  const sections = [];
  const counts = id === 'content' || id === 'rescue' ? null : await followUpMetrics();
  const specialists =
    id === 'head'
      ? AGENTS.filter((item) => item.id !== 'head' && allowed(user, item)).map((item) => item.id)
      : [id];
  for (const specialist of specialists) {
    switch (specialist) {
      case 'rescue':
        sections.push(await rescueSection(user));
        break;
      case 'volunteer':
        sections.push(await followUpSection(user, 'applications', counts.applications));
        break;
      case 'communication':
        sections.push(await followUpSection(user, 'enquiries', counts.enquiries));
        break;
      case 'analytics':
        sections.push(await analyticsSection(user, counts));
        break;
      case 'content':
        sections.push(await contentSection(user));
        break;
    }
  }
  return {
    agent: { id: agent.id, name: agent.name },
    selectedAgents: specialists,
    mode: 'local_rules',
    generatedAt: new Date().toISOString(),
    sections,
    ...(specialists.includes('communication') ? { draft: DRAFT } : {}),
    limitations: [...LIMITATIONS]
  };
}
