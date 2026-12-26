/**
 * Collection schemas, field definitions, navigation groups, and display labels.
 */

export const field = (key, label, type = 'text', options = {}) => ({ key, label, type, ...options });
const published = () =>
  field('published', 'Publish publicly', 'checkbox', {
    wide: true,
    hint: 'Only publish information verified and approved by the Foundation.'
  });
const title = () => field('title', 'Title', 'text', { required: true, wide: true });
const slug = () =>
  field('slug', 'URL slug', 'text', {
    hint: 'Lowercase words separated by hyphens. Leave blank to generate from title.'
  });
const summary = () => field('summary', 'Summary', 'textarea', { wide: true });
const body = () => field('body', 'Full description', 'textarea', { wide: true });
const program = () => field('program_id', 'Program', 'relation', { collection: 'programs' });
const image = () =>
  field('image_url', 'Image URL / file', 'upload', {
    wide: true,
    accept: 'image/jpeg,image/png,image/webp,image/gif',
    hint: 'Use an approved Foundation photo. Uploading does not publish the record.'
  });
const contactFields = () => [
  field('name', 'Name', 'text', { required: true, readOnly: true }),
  field('email', 'Email', 'email', { readOnly: true }),
  field('phone', 'Phone', 'tel', { readOnly: true })
];
const status = (values) => field('status', 'Review status', 'select', { values, required: true, default: values[0] });
const consent = () =>
  field('consent_confirmed', 'Permission to publish confirmed', 'checkbox', {
    wide: true,
    hint: 'Confirm approved rights, consent and protection of beneficiary information before publication.'
  });
const notes = () =>
  field('notes', 'Internal review notes', 'textarea', {
    wide: true,
    hint: 'Keep notes relevant and avoid unnecessary sensitive information.'
  });

export const statusLists = {
  applications: ['new', 'pending', 'reviewing', 'reviewed', 'shortlisted', 'accepted', 'rejected', 'declined', 'completed', 'archived'],
  enquiries: ['new', 'pending', 'reviewing', 'in_progress', 'reviewed', 'resolved', 'closed', 'archived'],
  registrations: ['registered', 'pending', 'confirmed', 'cancelled', 'completed', 'attended', 'waitlisted'],
  projects: ['planned', 'ongoing', 'completed', 'archived'],
  events: ['open', 'closed', 'cancelled', 'completed'],
  campaigns: ['draft', 'active', 'paused', 'completed', 'archived'],
  rescue_cases: ['reported', 'triaged', 'in_care', 'rescued', 'rehabilitated', 'released', 'closed', 'archived'],
  donations: ['pending', 'verified', 'completed', 'refunded', 'failed', 'cancelled']
};

export const labels = {
  id: 'ID',
  title: 'Title',
  name: 'Name',
  summary: 'Summary',
  role: 'Role',
  status: 'Status',
  email: 'Email',
  phone: 'Phone',
  location: 'Location',
  date: 'Date',
  published: 'Publication',
  program_id: 'Program',
  event_id: 'Event',
  campaign_id: 'Campaign',
  type: 'Type',
  value: 'Value',
  unit: 'Unit',
  period: 'Period',
  source: 'Source',
  amount: 'Amount',
  currency: 'Currency',
  reference: 'Reference',
  created_at: 'Received',
  active: 'Access',
  action: 'Action',
  actor_id: 'Actor ID',
  entity: 'Entity',
  entity_id: 'Record',
  user_id: 'User',
  url: 'File',
  slug: 'Page',
  message: 'Message',
  case_code: 'Case code',
  species: 'Species',
  urgency: 'Urgency',
  reported_by: 'Reported by',
  reporter_phone: 'Reporter phone',
  assigned_to: 'Assigned to',
  resolved_at: 'Resolved at',
  goal_amount: 'Goal (INR)',
  raised_amount: 'Raised (INR)',
  start_date: 'Start date',
  end_date: 'End date',
  receipt_number: 'Receipt no.',
  fy_year: 'FY year',
  payment_mode: 'Payment mode',
  donor_pan: 'Donor PAN',
  donor_address: 'Donor address'
};

export const CONFIG = {
  programs: {
    label: 'Programs',
    singular: 'program',
    desc: 'Maintain the five focus areas and approved program descriptions.',
    cols: ['title', 'slug', 'summary', 'published'],
    fields: [title(), slug(), summary(), body(), image(), published()]
  },
  projects: {
    label: 'Projects',
    singular: 'project',
    desc: 'Manage campaigns, field activities and documented outcomes.',
    cols: ['title', 'program_id', 'location', 'date', 'status', 'published'],
    fields: [
      title(),
      slug(),
      program(),
      field('date', 'Project date', 'date'),
      field('location', 'Location'),
      status(statusLists.projects),
      summary(),
      body(),
      image(),
      published()
    ]
  },
  campaigns: {
    label: 'Campaigns',
    singular: 'campaign',
    desc: 'Manage fundraising and awareness campaigns with verified goals and timelines.',
    cols: ['title', 'program_id', 'goal_amount', 'raised_amount', 'status', 'published'],
    fields: [
      title(),
      slug(),
      program(),
      field('status', 'Campaign status', 'select', { values: statusLists.campaigns, default: 'draft', required: true }),
      field('goal_amount', 'Goal amount (INR)', 'number', { min: 0, step: 1, default: 0 }),
      field('raised_amount', 'Raised amount (INR)', 'number', { min: 0, step: 1, default: 0 }),
      field('start_date', 'Start date', 'date'),
      field('end_date', 'End date', 'date'),
      summary(),
      body(),
      image(),
      published()
    ]
  },
  events: {
    label: 'Events',
    singular: 'event',
    desc: 'Create events, set the registration capacity and publish approved details.',
    cols: ['title', 'program_id', 'date', 'location', 'capacity', 'status', 'published'],
    fields: [
      title(),
      program(),
      field('date', 'Event date & time', 'datetime-local'),
      field('location', 'Venue or online location'),
      field('capacity', 'Maximum participants', 'number', { min: 0, max: 100000, default: 0 }),
      field('status', 'Registration status', 'select', { values: statusLists.events, default: 'open', required: true }),
      summary(),
      body(),
      image(),
      published()
    ]
  },
  media: {
    label: 'Media',
    singular: 'media item',
    desc: 'Manage authorised photographs and videos with meaningful alternative text.',
    cols: ['title', 'type', 'program_id', 'alt', 'published'],
    fields: [
      title(),
      field('type', 'Media type', 'select', { values: ['image', 'video'], required: true, default: 'image' }),
      program(),
      field('url', 'Media URL / file', 'upload', {
        wide: true,
        accept: 'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm'
      }),
      field('alt', 'Alternative text / caption', 'textarea', { wide: true }),
      consent(),
      published()
    ]
  },
  stories: {
    label: 'Stories',
    singular: 'story',
    desc: 'Publish approved community stories with consent.',
    cols: ['title', 'summary', 'published'],
    fields: [title(), summary(), body(), image(), consent(), published()]
  },
  metrics: {
    label: 'Impact metrics',
    singular: 'impact metric',
    desc: 'Publish verified impact figures with a reporting period and supporting evidence.',
    cols: ['label', 'value', 'unit', 'period', 'source', 'published'],
    fields: [
      field('label', 'Metric label', 'text', { wide: true, required: true }),
      field('value', 'Verified value', 'number', { min: 0, step: 'any', required: true }),
      field('unit', 'Unit'),
      field('period', 'Reporting period', 'text', { required: true }),
      field('source', 'Evidence / source', 'text', { required: true, wide: true }),
      published()
    ]
  },
  documents: {
    label: 'Reports & documents',
    singular: 'document',
    desc: 'Manage approved annual reports, registrations and public transparency material.',
    cols: ['title', 'description', 'url', 'published'],
    fields: [
      title(),
      field('url', 'Document URL / file', 'upload', { wide: true, required: true, accept: '.pdf,application/pdf' }),
      field('description', 'Description', 'textarea', { wide: true }),
      published()
    ]
  },
  team: {
    label: 'Team',
    singular: 'team member',
    desc: 'Manage approved names, bios, roles and photographs.',
    cols: ['name', 'role', 'bio', 'published'],
    fields: [
      field('name', 'Full name', 'text', { required: true }),
      field('role', 'Role / title', 'text', { required: true }),
      field('bio', 'Approved biography', 'textarea', { wide: true }),
      image(),
      consent(),
      published()
    ]
  },
  policies: {
    label: 'Policies',
    singular: 'policy',
    desc: 'Maintain reviewed privacy, terms and donation policy content.',
    cols: ['title', 'slug', 'published'],
    fields: [title(), slug(), body(), published()]
  },
  rescue_cases: {
    label: 'Rescue cases',
    singular: 'rescue case',
    desc: 'Track reported animal and wildlife rescue cases, triage urgency, and rehabilitation status.',
    cols: ['case_code', 'title', 'species', 'location', 'urgency', 'status', 'published'],
    unreadStatus: 'reported',
    fields: [
      field('case_code', 'Case code', 'text', { hint: 'Leave blank to auto-generate (e.g. JPF-RES-...).' }),
      title(),
      field('species', 'Species'),
      field('location', 'Location'),
      field('urgency', 'Urgency', 'select', { values: ['low', 'medium', 'high', 'critical'], default: 'medium', required: true }),
      status(statusLists.rescue_cases),
      field('reported_by', 'Reported by'),
      field('reporter_phone', 'Reporter phone', 'tel'),
      field('assigned_to', 'Assigned staff', 'relation', { collection: 'users' }),
      field('resolved_at', 'Resolved at', 'datetime-local'),
      summary(),
      notes(),
      image(),
      consent(),
      published()
    ]
  },
  applications: {
    label: 'Applications',
    singular: 'application',
    desc: 'Review volunteer, member and mentor applications. Treat contact details as confidential.',
    cols: ['name', 'role', 'program_id', 'email', 'status', 'created_at'],
    unreadStatus: 'new',
    fields: [
      ...contactFields(),
      field('role', 'Application type', 'text', { readOnly: true }),
      field('program_id', 'Program', 'relation', { collection: 'programs', readOnly: true }),
      field('message', 'Applicant message', 'textarea', { wide: true, readOnly: true }),
      field('consent', 'Consent recorded', 'checkbox', { readOnly: true }),
      status(statusLists.applications),
      notes()
    ],
    noCreate: true,
    operations: true
  },
  enquiries: {
    label: 'Enquiries',
    singular: 'enquiry',
    desc: 'Review general, partnership and project messages from the public.',
    cols: ['name', 'type', 'email', 'status', 'created_at'],
    unreadStatus: 'new',
    fields: [
      ...contactFields(),
      field('type', 'Enquiry category', 'text', { readOnly: true }),
      field('message', 'Message', 'textarea', { wide: true, readOnly: true }),
      field('consent', 'Consent recorded', 'checkbox', { readOnly: true }),
      status(statusLists.enquiries),
      notes()
    ],
    noCreate: true,
    operations: true
  },
  registrations: {
    label: 'Registrations',
    singular: 'registration',
    desc: 'Manage event participation and registration status.',
    cols: ['name', 'event_id', 'email', 'status', 'created_at'],
    fields: [
      ...contactFields(),
      field('event_id', 'Event', 'relation', { collection: 'events', readOnly: true }),
      field('consent', 'Consent recorded', 'checkbox', { readOnly: true }),
      status(statusLists.registrations),
      notes()
    ],
    noCreate: true,
    operations: true
  },
  donations: {
    label: 'Offline donation records',
    singular: 'offline donation record',
    desc: 'Record or reconcile donations received through approved offline processes. Generate 80G receipts only for verified or completed records.',
    cols: ['name', 'amount', 'currency', 'status', 'receipt_number', 'reference', 'created_at'],
    fields: [
      field('name', 'Donor name', 'text', { required: true }),
      field('email', 'Donor email', 'email'),
      field('amount', 'Amount (INR)', 'number', { min: 0.01, max: 100000000, step: 0.01, required: true }),
      field('currency', 'Currency', 'select', { values: ['INR'], default: 'INR', required: true }),
      field('status', 'Reconciliation status', 'select', {
        values: statusLists.donations,
        default: 'pending',
        required: true
      }),
      field('reference', 'Unique offline transaction reference', 'text', { required: true }),
      field('campaign_id', 'Campaign', 'relation', { collection: 'campaigns' }),
      field('receipt_number', '80G Receipt number', 'text', { hint: 'Optional. Auto-formatted if left blank when printing receipt.' }),
      field('fy_year', 'Financial year', 'text', { hint: 'e.g. 2025-26' }),
      field('payment_mode', 'Payment mode', 'text', { hint: 'e.g. NEFT, UPI, Cheque, Cash' }),
      field('donor_pan', 'Donor PAN', 'text'),
      field('donor_address', 'Donor address', 'textarea', { wide: true }),
      field('notes', 'Verification / reconciliation notes', 'textarea', {
        wide: true,
        hint: 'Required for verified, completed and refunded records. Do not include card, account or sensitive payment details.'
      })
    ],
    noExport: false
  },
  users: {
    label: 'Staff accounts',
    singular: 'staff account',
    desc: 'Manage authorised staff accounts and permissions. Passwords are never displayed or exported.',
    cols: ['name', 'email', 'role', 'active', 'created_at'],
    fields: [
      field('name', 'Display name', 'text', { required: true }),
      field('email', 'Staff email', 'email', { required: true }),
      field('role', 'Access role', 'select', {
        values: ['admin', 'editor', 'reviewer', 'coordinator', 'finance', 'analyst'],
        required: true
      }),
      field('password', 'New password', 'password', {
        hint: 'Set a strong password. Leave blank to keep an existing password.',
        minLength: 12,
        wide: true
      }),
      field('active', 'Enable account', 'checkbox', { wide: true, default: true })
    ],
    noExport: true
  },
  audit: {
    label: 'Audit log',
    singular: 'audit entry',
    desc: 'Review administrative changes. Logs are read-only.',
    cols: ['action', 'actor_id', 'entity', 'entity_id', 'created_at'],
    fields: [],
    readOnly: true,
    noExport: true
  }
};

export const groupNav = [
  ['Workspace', ['overview']],
  ['Content', ['programs', 'projects', 'campaigns', 'events', 'media', 'stories', 'metrics', 'documents', 'team', 'policies']],
  ['Operations', ['rescue_cases', 'applications', 'enquiries', 'registrations', 'donations']],
  ['Administration', ['users', 'audit', 'settings']]
];

export const settingsFields = [
  field('name', 'Foundation name', 'text', { required: true }),
  field('tagline', 'Tagline'),
  field('mission', 'Mission', 'textarea', { wide: true }),
  field('vision', 'Vision', 'textarea', { wide: true }),
  field('email', 'Official email', 'email'),
  field('phone', 'Official phone', 'tel'),
  field('address', 'Approved public address', 'textarea', { wide: true }),
  field('instagramUrl', 'Official Instagram URL', 'url', { wide: true }),
  field('instagramReelUrl', 'Featured Instagram reel permalink', 'url', {
    wide: true,
    hint: 'Public link to the official reel. Visitors open Instagram directly; no video or soundtrack is copied or embedded.'
  }),
  field('logo_url', 'Official logo / file', 'upload', {
    wide: true,
    accept: 'image/jpeg,image/png,image/webp,image/gif',
    hint: 'Upload an approved raster logo (PNG, JPEG, WebP or GIF).'
  }),
  field('hero_image', 'Homepage hero image / file', 'upload', {
    wide: true,
    accept: 'image/jpeg,image/png,image/webp,image/gif',
    hint: 'Use an authorised Foundation photograph or approved public image.'
  }),
  field('hero_alt', 'Homepage hero alternative text', 'text', {
    wide: true,
    hint: 'Describe the approved hero image for visitors who cannot see it.'
  }),
  field('donationsEnabled', 'Online donations enabled', 'checkbox', {
    wide: true,
    readOnly: true,
    hint: 'This local build cannot activate real payments. Merchant approval and a secure gateway integration are required.'
  })
];
