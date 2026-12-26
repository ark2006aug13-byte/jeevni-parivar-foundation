import { randomBytes } from 'node:crypto';
import { basename } from 'node:path';
import {
  db,
  fields,
  roles,
  contentEntities,
  ngoEntities,
  passwordHash,
  getOne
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

export function safeUrl(value, label = 'URL') {
  const v = str(value, label, 2000);
  if (!v) return '';
  if (/^\/uploads\/[a-f0-9-]+\.(?:png|jpg|gif|webp|mp4|webm|pdf)$/.test(v)) {
    if (!db.prepare('SELECT id FROM uploads WHERE id=?').get(basename(v))) {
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

export function reference(table, id, required = false, publicOnly = false) {
  if (!id) {
    if (required) fail(400, `${table === 'events' ? 'Event' : 'Program'} is required.`);
    return null;
  }
  const valid = str(id, 'Referenced record', 80, true);
  const record = getOne(table, valid);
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

export function applicationData(input, publicOnly = true) {
  const personData = ensureConsent(person(input));
  return {
    ...personData,
    role: choice(input.role, 'Role', ['volunteer', 'member', 'mentor', 'membership', 'intern', 'internship']),
    program_id: reference('programs', input.program_id, false, publicOnly),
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

export function registrationData(input, eventId) {
  return {
    ...ensureConsent(person(input)),
    event_id: reference('events', eventId, true)
  };
}

export function generateRescueCaseCode() {
  for (let i = 0; i < 8; i++) {
    const code = `JPF-RES-${randomBytes(2).toString('hex').toUpperCase()}`;
    const existing = db.prepare('SELECT id FROM rescue_cases WHERE case_code=?').get(code);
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
  const photoUrl = safeUrl(input.photo_url, 'Photo URL');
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
    image_url: photoUrl,
    consent_confirmed: 1,
    published: 0
  };
}

export function validateContent(entity, input, old, user) {
  const result = {};
  const tableFields = fields[entity];

  for (const key of tableFields) {
    if (!(key in input)) continue;
    let value = input[key];

    if (key === 'published' || key === 'consent_confirmed' || key === 'active' || key === 'consent') {
      value = flag(value, key);
    } else if (key === 'program_id') {
      value = reference('programs', value);
    } else if (key === 'event_id') {
      value = reference('events', value, true);
    } else if (key === 'campaign_id') {
      value = reference('campaigns', value);
    } else if (key === 'assigned_to') {
      value = reference('users', value);
    } else if (key === 'email') {
      value = email(value, entity !== 'donations');
    } else if (key === 'phone' || key === 'reporter_phone') {
      value = phone(value);
    } else if (['image_url', 'url'].includes(key)) {
      value = safeUrl(value, key);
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
      const maxLen = key === 'body' ? 30000 : ['message', 'notes', 'description', 'summary', 'bio', 'donor_address'].includes(key) ? 5000 : 500;
      const isRequired = ['title', 'name', 'label', 'reference'].includes(key);
      value = str(value, key.replaceAll('_', ' '), maxLen, isRequired);
    }

    result[key] = value;
  }

  if (entity === 'users' && 'password' in input) {
    const p = passwordInput(input.password, true);
    result.password_hash = passwordHash(p);
  }

  const merged = { ...(old || {}), ...result };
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
    result.case_code = merged.case_code = generateRescueCaseCode();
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
      if (merged.program_id && !getOne('programs', merged.program_id)?.published) {
        fail(400, 'Publish the linked program first.');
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

export function settingsPatch(input) {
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
      out[key] = safeUrl(input[key], key);
      if (out[key].startsWith('/uploads/') && !/\.(?:png|jpg|webp|gif)$/.test(out[key])) {
        fail(400, 'Brand images must use a supported image format.');
      }
    } else if (key === 'instagramUrl' || key === 'instagramReelUrl') {
      const u = safeUrl(input[key], 'Instagram URL');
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

  const merged = { ...getOne('settings', 'main'), ...out };
  if (merged.hero_image && !merged.hero_alt) {
    fail(400, 'Please describe the approved hero photograph using alternative text.');
  }
  return out;
}
