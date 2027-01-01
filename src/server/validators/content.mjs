import { randomBytes } from 'node:crypto';
import { basename } from 'node:path';
import {
  fields,
  roles,
  contentEntities,
  ngoEntities,
  passwordHash,
  ownerAccessAllowed,
  getOne,
  qGet
} from '../../../db.mjs';
import { HttpError, fail } from '../utils/http.mjs';

const STATE_CHOICES = {
  projects: ['planned', 'ongoing', 'completed', 'archived'],
  events: ['open', 'closed', 'cancelled', 'completed'],
  applications: ['new', 'pending', 'reviewing', 'reviewed', 'shortlisted', 'accepted', 'rejected', 'declined', 'completed', 'archived'],
  enquiries: ['new', 'pending', 'reviewing', 'in_progress', 'reviewed', 'resolved', 'closed', 'archived'],
  registrations: ['registered', 'pending', 'confirmed', 'cancelled', 'completed', 'attended', 'waitlisted'],
  donations: ['pending', 'verified', 'completed', 'refunded', 'failed', 'cancelled'],
  rescue_cases: ['reported', 'triaged', 'in_care', 'rescued', 'rehabilitated', 'released', 'closed', 'archived'],
  campaigns: ['draft', 'active', 'paused', 'completed', 'archived']
};

export function str(value, label, max = 1000, required = false) {
  if (value === undefined || value === null) value = '';
  if (typeof value !== 'string') fail(400, `${label} must be text.`);
  const out = value.trim();
  if (required && !out) fail(400, `${label} is required.`);
  if (out.length > max) fail(400, `${label} must be ${max} characters or fewer.`);
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(out)) {
    fail(400, `${label} contains invalid characters.`);
  }
  return out;
}

export function passwordInput(value, creating = false) {
  if (typeof value !== 'string' || value.length > 128 || value.length < (creating ? 12 : 1)) {
    fail(400, creating ? 'Passwords must be 12–128 characters.' : 'Enter your password.');
  }
  return value;
}

export function email(value, required = true) {
  const v = str(value, 'Email', 254, required).toLowerCase();
  if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) {
    fail(400, 'Enter a valid email address.');
  }
  return v;
}

export function phone(value) {
  const v = str(value, 'Phone', 32);
  if (v && !/^[+\d][\d\s()+-]{3,31}$/.test(v)) {
    fail(400, 'Enter a valid phone number.');
  }
  return v;
}

export function flag(value, label) {
  if (value === true || value === 1 || value === 'true' || value === '1') return 1;
  if (value === false || value === 0 || value === 'false' || value === '0') return 0;
  fail(400, `${label} must be true or false.`);
}

export function choice(value, label, choices) {
  const v = str(value, label, 80, true).toLowerCase().replace(/\s+/g, '_');
  if (!choices.includes(v)) fail(400, `Invalid ${label.toLowerCase()}.`);
  return v;
}

export async function safeUrl(value, label = 'URL') {
  const v = str(value, label, 2000);
  if (!v) return '';
  if (/^\/uploads\/[a-f0-9-]+\.(?:png|jpg|gif|webp|mp4|webm|pdf)$/.test(v)) {
    if (!(await qGet('SELECT id FROM uploads WHERE id=?', basename(v)))) {
      fail(400, `${label} upload does not exist.`);
    }
    return v;
  }
  try {
    const parsed = new URL(v);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      fail(400, `${label} must be an HTTPS link or approved upload.`);
    }
    return parsed.href;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    fail(400, `${label} must be an HTTPS link or approved upload.`);
  }
}

async function rejectPrivateRescueUpload(url) {
  if (url.startsWith('/uploads/') && (await qGet('SELECT 1 AS ok FROM rescue_cases WHERE image_url=? LIMIT 1', url))) {
    fail(400, 'Use an approved upload that is separate from private rescue images.');
  }
}

export async function reference(table, id, required = false, publicOnly = false) {
  if (!id) {
    if (required) fail(400, `${table === 'events' ? 'Event' : 'Program'} is required.`);
    return null;
  }
  const valid = str(id, 'Referenced record', 80, true);
  const record = await getOne(table, valid);
  if (!record || record.deleted_at || (publicOnly && !record.published)) {
    fail(400, 'Referenced record was not found.');
  }
  return valid;
}

export function numeric(value, label, { min = 0, max = 1e9, integer = false } = {}) {
  if (typeof value === 'string' && value.trim() === '') fail(400, `${label} is required.`);
  if (typeof value !== 'number' && typeof value !== 'string') fail(400, `${label} must be a number.`);
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n))) {
    fail(400, `Invalid ${label.toLowerCase()}.`);
  }
  return n;
}

export function state(value, entity) {
  return choice(value, 'Status', STATE_CHOICES[entity] || []);
}

export function eventTimestamp(value, label) {
  if (value === null || value === '') return null;
  const v = str(value, label, 40, true);
  const parts =
    /^(?!0000)(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(
      v
    );
  const calendarDay = parts && Date.parse(parts[1] + 'T00:00:00Z');
  if (!parts || !Number.isFinite(calendarDay) || new Date(calendarDay).toISOString().slice(0, 10) !== parts[1] || !Number.isFinite(Date.parse(v))) {
    fail(400, `${label} must be a valid date and time with a time zone.`);
  }
  return new Date(v).toISOString();
}

export function eventScheduleValid(event) {
  const start = Date.parse(event.start_at);
  const end = Date.parse(event.end_at);
  const deadline = Date.parse(event.registration_until);
  return (
    Number.isFinite(start) &&
    Number.isFinite(end) &&
    end > start &&
    (!event.registration_until || (Number.isFinite(deadline) && deadline <= end))
  );
}

export async function eventVisible(event) {
  if (!event || event.deleted_at || !event.published) return false;
  if (!event.program_id) return true;
  const program = await getOne('programs', event.program_id);
  return !!program?.published && !program.deleted_at;
}

export async function registrationUnavailableReason(event, now = Date.now()) {
  if (!(await eventVisible(event)) || event.status !== 'open') return 'Registration is not available for this event.';
  if (event.start_at || event.end_at || event.registration_until) {
    if (!eventScheduleValid(event)) return 'Registration is not available for this event.';
    if (Date.parse(event.end_at) <= now) return 'Registration is closed for this past event.';
    if (event.registration_until && Date.parse(event.registration_until) <= now) return 'The registration deadline has passed.';
  } else if (event.date) {
    const end = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(event.date) ? `${event.date}T23:59:59+05:30` : event.date);
    if (Number.isFinite(end) && end < now) return 'Registration is closed for this past event.';
  }
  return null;
}

export async function eventHasCapacity(event) {
  if (!(event.capacity > 0)) return false;
  const row = await qGet(
    "SELECT COUNT(*) AS n FROM registrations WHERE event_id=? AND deleted_at IS NULL AND status NOT IN ('cancelled','waitlisted')",
    event.id
  );
  return (row?.n || 0) < event.capacity;
}

export async function featuredEventIneligibility(event, now = Date.now()) {
  if (!(await eventVisible(event))) return 'Choose a published event and published linked program.';
  if (!['open', 'closed'].includes(event.status) || !eventScheduleValid(event) || Date.parse(event.end_at) <= now) {
    return 'Choose an upcoming or ongoing event with a valid start and end time.';
  }
  if (!event.title?.trim() || !event.summary?.trim() || !event.location?.trim()) return 'A title, summary and location are required.';
  if (!event.image_alt?.trim() || !event.image_consent_confirmed || !/^\/uploads\/[a-f0-9-]+\.(?:png|jpg|gif|webp)$/.test(event.image_url || '')) {
    return 'Upload an approved event photo and confirm consent and alternative text.';
  }
  const upload = await qGet('SELECT mime FROM uploads WHERE id=?', basename(event.image_url));
  if (!upload || !['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(upload.mime)) {
    return 'The approved event photo is not available.';
  }
  return null;
}

const FOLLOW_UP_TERMINAL = {
  applications: ['accepted', 'rejected', 'declined', 'completed', 'archived'],
  enquiries: ['resolved', 'closed', 'archived']
};

async function staffAssignment(value) {
  if (value === null || value === '') return null;
  const id = str(value, 'Assigned staff', 80, true);
  const staff = await getOne('users', id);
  if (!staff?.active || staff.deleted_at || !['admin', 'coordinator'].includes(staff.role) || !(await ownerAccessAllowed(staff))) {
    fail(400, 'Choose an active coordinator or administrator.');
  }
  return id;
}

function followUpDate(value) {
  if (value === null || value === '') return null;
  if (typeof value !== 'string' || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) {
    fail(400, 'Enter a valid follow-up date (YYYY-MM-DD).');
  }
  const time = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== value) {
    fail(400, 'Enter a valid follow-up date (YYYY-MM-DD).');
  }
  return value;
}

export function person(data) {
  return {
    name: str(data.name, 'Name', 120, true),
    email: email(data.email),
    phone: phone(data.phone),
    consent: flag(data.consent ?? false, 'Consent')
  };
}

export function ensureConsent(p) {
  if (!p.consent) fail(400, 'Please provide consent before submitting.');
  return p;
}

export async function applicationData(input, publicOnly = true) {
  const personData = ensureConsent(person(input));
  return {
    ...personData,
    role: choice(input.role, 'Role', ['volunteer', 'member', 'mentor', 'membership', 'intern', 'internship']),
    program_id: await reference('programs', input.program_id, false, publicOnly),
    message: str(input.message, 'Message', 4000)
  };
}

export function enquiryData(input) {
  const personData = ensureConsent(person(input));
  return {
    ...personData,
    type: str(input.type || 'general', 'Enquiry type', 80, true),
    message: str(input.message, 'Message', 4000, true)
  };
}

export async function registrationData(input, eventId) {
  return {
    ...ensureConsent(person(input)),
    event_id: await reference('events', eventId, true)
  };
}

export async function generateRescueCaseCode() {
  for (let i = 0; i < 8; i++) {
    const code = `JPF-RES-${randomBytes(2).toString('hex').toUpperCase()}`;
    const existing = await qGet('SELECT id FROM rescue_cases WHERE case_code=?', code);
    if (!existing) return code;
  }
  return `JPF-RES-${randomBytes(4).toString('hex').toUpperCase()}`;
}

export function rescueReportData(input) {
  const reporterName = str(input.reporter_name, 'Reporter name', 120, true);
  const reporterPhone = phone(input.reporter_phone);
  const reporterEmail = email(input.reporter_email, false);
  if (!reporterPhone && !reporterEmail) {
    fail(400, 'Please provide a phone number or email address.');
  }
  const location = str(input.location, 'Location', 300, true);
  const species = str(input.species, 'Species', 120, true);
  const conditionSummary = str(input.condition_summary, 'Condition summary', 2000, true);
  const urgency = choice(input.urgency || 'medium', 'Urgency', ['low', 'medium', 'high', 'critical']);
  const consent = flag(input.consent ?? false, 'Consent');
  if (!consent) {
    fail(400, 'Please provide consent before submitting.');
  }

  return {
    title: `${species} — ${location}`.slice(0, 120),
    species,
    location,
    urgency,
    status: 'reported',
    reported_by: reporterName,
    reporter_phone: reporterPhone,
    summary: conditionSummary,
    notes: reporterEmail ? `Reporter email: ${reporterEmail}` : '',
    image_url: '',
    consent_confirmed: 0,
    published: 0
  };
}

function validateRescueUpdate(input, result, old, user) {
  const merged = { ...old, ...result };
  if (old && 'case_code' in result && result.case_code !== old.case_code) {
    fail(400, 'A rescue case reference cannot be changed.');
  }
  if (user.role !== 'admin') {
    if ('image_url' in result && result.image_url !== (old?.image_url || '')) {
      fail(403, 'Only administrators can change private rescue images.');
    }
    if (['published', 'consent_confirmed', 'public_area', 'public_summary'].some((key) => Object.hasOwn(input, key))) {
      fail(403, 'Only administrators can approve or change public rescue details.');
    }
    if (old?.published && merged.species !== old.species) {
      fail(403, 'Only administrators can edit a published species.');
    }
  }
  delete result.resolved_at;
  if ('status' in result) {
    if (result.status === 'closed') {
      result.resolved_at = old?.status === 'closed' && old.resolved_at ? old.resolved_at : new Date().toISOString();
    } else if (result.status !== 'archived') {
      result.resolved_at = null;
    }
  }
  if (!merged.published) return;
  const area = str(merged.public_area, 'Public area', 100, true);
  const summary = str(merged.public_summary, 'Public summary', 500, true);
  const species = str(merged.species, 'Species', 120, true);
  const normalize = (value) => String(value || '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  const privateText = [merged.location, merged.summary, merged.notes, merged.reported_by, merged.reporter_phone]
    .map(normalize)
    .filter(Boolean);
  for (const value of [area, summary, species]) {
    const clean = normalize(value);
    if (
      privateText.some((raw) => clean === raw || (raw.length >= 5 && clean.includes(raw))) ||
      /@|https?:|www\.|(?:\d[\s()+.-]*){7,}/iu.test(clean)
    ) {
      fail(400, 'Use a reviewed general area, species and summary without private details or contact information.');
    }
  }
  if (!/^[\p{L}\p{M} '\u2019-]+$/u.test(species)) {
    fail(400, 'Use a species name without addresses, links or numbers before publishing.');
  }
}

export async function validateContent(entity, input, old, user) {
  const result = {};
  const tableFields = fields[entity];

  for (const key of tableFields) {
    if (!(key in input)) continue;
    let value = input[key];

    if (key === 'published' || key === 'consent_confirmed' || key === 'active' || key === 'consent' || key === 'image_consent_confirmed') {
      value = flag(value, key);
    } else if (key === 'program_id') {
      value = await reference('programs', value);
    } else if (key === 'event_id') {
      value = await reference('events', value, true);
    } else if (key === 'campaign_id') {
      value = await reference('campaigns', value);
    } else if (key === 'assigned_to') {
      if (value !== old?.assigned_to) value = await staffAssignment(value);
    } else if (['start_at', 'end_at', 'registration_until'].includes(key)) {
      value = eventTimestamp(value, key.replaceAll('_', ' '));
    } else if (key === 'follow_up_at') {
      value = followUpDate(value);
    } else if (key === 'public_area' || key === 'public_summary') {
      value = str(value, key.replaceAll('_', ' '), key === 'public_area' ? 100 : 500);
    } else if (key === 'email') {
      value = email(value, entity !== 'donations');
    } else if (key === 'phone' || key === 'reporter_phone') {
      value = phone(value);
    } else if (['image_url', 'url'].includes(key)) {
      value = await safeUrl(value, key);
      if (entity !== 'rescue_cases' && value !== old?.[key]) await rejectPrivateRescueUpload(value);
    } else if (key === 'capacity') {
      value = numeric(value, key, { min: 0, max: 100000, integer: true });
    } else if (key === 'value') {
      value = numeric(value, 'Impact value', { min: 0, max: 1e12 });
    } else if (key === 'goal_amount' || key === 'raised_amount') {
      value = numeric(value, key.replaceAll('_', ' '), { min: 0, max: 1e10, integer: true });
    } else if (key === 'amount') {
      const n = numeric(value, 'Amount', { min: 0.01, max: 1e8 });
      if (Math.abs(n * 100 - Math.round(n * 100)) > 1e-6) {
        fail(400, 'Amount can have at most two decimal places.');
      }
      value = Math.round(n * 100);
    } else if (key === 'status') {
      value = state(value, entity);
    } else if (key === 'urgency') {
      value = choice(value, 'Urgency', ['low', 'medium', 'high', 'critical']);
    } else if (key === 'priority' && entity === 'enquiries') {
      value = choice(value, 'Priority', ['low', 'normal', 'high', 'urgent']);
    } else if (key === 'tag' && entity === 'enquiries') {
      value = str(value, 'Tag', 80);
    } else if (key === 'role' && entity === 'users') {
      value = choice(value, 'Role', roles);
    } else if (key === 'role' && entity === 'applications') {
      value = choice(value, 'Role', ['volunteer', 'member', 'mentor', 'membership', 'intern', 'internship']);
    } else if (key === 'currency') {
      value = str(value, 'Currency', 3, true).toUpperCase();
    } else if (key === 'type' && entity === 'media') {
      value = choice(value, 'Media type', ['image', 'video']);
    } else if (key === 'slug') {
      value = str(value, 'Slug', 120, true).toLowerCase();
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) {
        fail(400, 'Slug must contain lowercase words separated by hyphens.');
      }
    } else if (['date', 'start_date', 'end_date', 'resolved_at'].includes(key)) {
      value = str(value, key.replaceAll('_', ' '), 80);
      if (value && !Number.isFinite(Date.parse(value))) {
        fail(400, 'Enter a valid date.');
      }
      if (key === 'resolved_at' && !value) value = null;
    } else if (key === 'password_hash') {
      continue;
    } else {
      const maxLen =
        key === 'body' ? 30000 : ['message', 'notes', 'description', 'summary', 'bio', 'donor_address'].includes(key) ? 5000 : 500;
      const isRequired = ['title', 'name', 'label', 'reference'].includes(key);
      value = str(value, key.replaceAll('_', ' '), maxLen, isRequired);
    }

    result[key] = value;
  }

  if (entity === 'users' && 'password' in input) {
    const p = passwordInput(input.password, true);
    result.password_hash = passwordHash(p);
  }

  if (entity === 'rescue_cases') validateRescueUpdate(input, result, old, user);
  if (entity === 'events' && 'image_url' in result && result.image_url !== (old?.image_url || '') && !('image_consent_confirmed' in result)) {
    result.image_consent_confirmed = 0;
  }
  if (FOLLOW_UP_TERMINAL[entity]?.includes(result.status ?? old?.status)) {
    result.follow_up_at = null;
  }
  const merged = { ...(old || {}), ...result };
  if (entity === 'events' && (merged.start_at || merged.end_at || merged.registration_until)) {
    if (!eventScheduleValid(merged)) {
      fail(400, 'Provide both start and end times, with the end after the start and registration deadline no later than the end.');
    }
    result.date = merged.date = new Date(Date.parse(merged.start_at) + 330 * 60000).toISOString().slice(0, 10);
    if (merged.published && merged.image_url && (!merged.image_consent_confirmed || !merged.image_alt?.trim())) {
      fail(400, 'Published scheduled event photos require confirmed consent and descriptive alternative text.');
    }
  }
  const required =
    {
      programs: ['title'],
      projects: ['title'],
      events: ['title'],
      media: ['title'],
      stories: ['title'],
      metrics: ['label', 'value'],
      documents: ['title'],
      team: ['name', 'role'],
      policies: ['title'],
      rescue_cases: ['title'],
      campaigns: ['title'],
      users: ['name', 'email', 'role', 'password_hash'],
      applications: ['name', 'email', 'role', 'consent'],
      enquiries: ['name', 'email', 'type', 'message', 'consent'],
      registrations: ['event_id', 'name', 'email', 'consent'],
      donations: ['amount', 'reference']
    }[entity] || [];

  if (!old && tableFields.includes('slug') && !merged.slug) {
    const slug = (merged.title || '')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (!slug) fail(400, 'A valid slug is required.');
    result.slug = merged.slug = slug;
  }

  if (!old && entity === 'rescue_cases' && !merged.case_code) {
    result.case_code = merged.case_code = await generateRescueCaseCode();
  }

  for (const key of required) {
    if (merged[key] === undefined || merged[key] === null || merged[key] === '' || (key === 'consent' && !merged[key])) {
      fail(400, `${key.replaceAll('_', ' ')} is required.`);
    }
  }

  if (contentEntities.includes(entity) || ngoEntities.includes(entity)) {
    if (user.role === 'editor' && (old?.published || result.published === 1)) {
      fail(403, 'Editors cannot modify published records or publish. Ask a reviewer to unpublish or approve.');
    }
    if (merged.published) {
      if (['media', 'team', 'stories', 'rescue_cases'].includes(entity) && !merged.consent_confirmed) {
        fail(400, 'Publishing requires confirmed media or personal consent.');
      }
      if (entity === 'media' && (!merged.url || (merged.type === 'image' && !merged.alt))) {
        fail(400, 'A media URL and descriptive alternative text are required.');
      }
      if (entity === 'metrics' && (!merged.source || !merged.period)) {
        fail(400, 'Published metrics require a verified source and reporting period.');
      }
      if (entity === 'documents' && !merged.url) {
        fail(400, 'Published documents require a URL.');
      }
      if (entity === 'policies' && !merged.body) {
        fail(400, 'Approved policy content is required before publishing.');
      }
      if (entity === 'events' && (!merged.date || !merged.location || !merged.capacity)) {
        fail(400, 'Published events require date, location and a positive capacity.');
      }
      if (merged.program_id) {
        const prog = await getOne('programs', merged.program_id);
        if (!prog?.published || prog?.deleted_at) {
          fail(400, 'Publish the linked program first.');
        }
      }
    }
  }

  if (entity === 'donations' && merged.currency && merged.currency !== 'INR') {
    fail(400, 'Only INR manual records are supported.');
  }
  if (entity === 'donations' && ['verified', 'completed', 'refunded'].includes(merged.status) && !merged.notes) {
    fail(400, 'Verified or refunded manual records require supporting reconciliation notes.');
  }

  return result;
}

export async function settingsPatch(input) {
  const allowed = [
    'name',
    'tagline',
    'mission',
    'vision',
    'email',
    'phone',
    'address',
    'instagramUrl',
    'instagramReelUrl',
    'logo_url',
    'hero_image',
    'hero_alt',
    'donationsEnabled'
  ];
  const out = {};

  for (const key of allowed) {
    if (!(key in input)) continue;
    if (key === 'donationsEnabled') {
      if (flag(input[key], key)) {
        fail(409, 'Online donations cannot be enabled until the foundation approves and configures a verified payment provider.');
      }
      out[key] = 0;
    } else if (key === 'email') {
      out[key] = email(input[key], false);
    } else if (key === 'phone') {
      out[key] = phone(input[key]);
    } else if (['logo_url', 'hero_image'].includes(key)) {
      out[key] = await safeUrl(input[key], key);
      await rejectPrivateRescueUpload(out[key]);
      if (out[key].startsWith('/uploads/') && !/\.(?:png|jpg|webp|gif)$/.test(out[key])) {
        fail(400, 'Brand images must use a supported image format.');
      }
    } else if (key === 'instagramUrl' || key === 'instagramReelUrl') {
      const u = await safeUrl(input[key], 'Instagram URL');
      if (u) {
        if (!u.startsWith('https://')) fail(400, 'Enter an official Instagram HTTPS URL.');
        const parsed = new URL(u);
        if (!['instagram.com', 'www.instagram.com'].includes(parsed.hostname.toLowerCase()) || parsed.port) {
          fail(400, 'Enter an official Instagram HTTPS URL.');
        }
        if (key === 'instagramReelUrl' && !/^\/reel\/[A-Za-z0-9_-]+\/?$/.test(parsed.pathname)) {
          fail(400, 'Enter a direct Instagram reel permalink.');
        }
        parsed.search = '';
        parsed.hash = '';
        out[key] = parsed.href;
      } else {
        out[key] = '';
      }
    } else {
      out[key] = str(
        input[key],
        key,
        key === 'name' ? 150 : ['mission', 'vision'].includes(key) ? 4000 : 500,
        key === 'name'
      );
    }
  }

  const merged = { ...(await getOne('settings', 'main')), ...out };
  if (merged.hero_image && !merged.hero_alt) {
    fail(400, 'Please describe the approved hero photograph using alternative text.');
  }
  return out;
}
