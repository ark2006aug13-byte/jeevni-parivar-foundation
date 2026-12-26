# Jeevni Parivar Foundation — Master Development Blueprint

**Revision:** 0.1 · **Date:** 26 December 2026 · **Status:** Design and architecture proposal; not production approval

## Executive intent

Build a modern, trustworthy, accessible digital presence for Jeevni Parivar Foundation (JPF). The platform should communicate verified work, recruit participants, organise enquiries, showcase authentic media and provide authorised staff with a content and operations workspace. It is not merely a landing page. The platform must remain usable for a small NGO team and on slower mobile networks.

### Inputs and assumptions

- Foundation name and reference branding: Jeevni Parivar Foundation, tagline “Jaha Jeevan, Wahan Jeevni.” Original logo required before launch.
- Five navigation pillars: Animal Welfare, Women Empowerment, Skill Development, Sports Development, Environment & Cleanliness. Plantation and cleanliness remain individually filterable subtopics. These are focus areas, not claims that specific events have occurred.
- Reference screenshots establish green/white branding, volunteer/member/mentor routes, CSR enquiry and contact. Redesign with stronger documentary storytelling, not a pixel clone.
- Instagram reel supplied, but its media could not be retrieved. Staff must upload authorised originals or supply an eligible official integration. Generated photos are concepts only; never describe them as real JPF work.
- Registration, founder names, statistics, tax eligibility, contact information, donation bank account and beneficiary stories require foundation approval and evidence. No fabricated numbers, certificates, testimonials or urgency.

## 1. Goals, audiences and success criteria

| Audience | Need | Primary journey |
|---|---|---|
| Public | Understand mission and see proof | Homepage → programs → projects → impact reports |
| Volunteers | Find a convenient opportunity | Events → role & eligibility → volunteer form → acknowledgement |
| Members / mentors | Join or share expertise | Get involved → role-specific form → review |
| Donors | Support an approved cause transparently | Campaign → donation details → secure checkout → receipt |
| CSR partners | Evaluate institutional credibility | Partnerships → verified documents → tailored enquiry |
| Media / institutions | Official story and assets | About → press / reports → contact |
| Staff | Publish accurate content and process applications | Login → dashboard → edit/review/publish → audit |

Success measures: visitors reaching a program or project, valid application conversion, event registrations, enquiry response rate, donation completion and refund reconciliation (if enabled), accessibility and speed, staff publishing time. Track aggregate measures, not intrusive visitor profiling. Establish baseline after launch; no invented targets as historical results.

## 2. Sitemap and content architecture

| Route | Purpose and content |
|---|---|
| `/` | Editorial hero, latest verified projects, five pillars, mission, impact, recent events, stories, get involved, CSR, contact |
| `/about` | Mission, vision, values, foundation timeline, governance and team with consent |
| `/our-work` | Program index, filters and taxonomy |
| `/our-work/[slug]` | Each pillar and associated projects, campaigns, volunteer CTA |
| `/projects`, `/projects/[slug]` | Ongoing/completed projects; verified date, location, description, objectives, gallery, documented results |
| `/impact` | Verified metrics, methodology, reporting period, reports and outcomes; hide missing metrics |
| `/events`, `/events/[slug]` | Upcoming/past events, capacity, eligibility, location and registration policy |
| `/gallery` | Photos/videos with program, year, project filters, lightbox and accessible captions |
| `/stories`, `/stories/[slug]` | Consented human stories, updates and field reports |
| `/get-involved` | Volunteer, member, mentor, internship (optional), institutional participation |
| `/apply/[role]` | Role-specific application forms and confirmation |
| `/partnerships` | CSR and collaboration process, verified credentials and enquiry |
| `/donate` | Only enable actual payments after authorised payment onboarding; campaign, amount, details, consent, receipt |
| `/contact` | Approved email/phone/address, enquiry categories and contact form |
| `/reports` | Approved annual reports, registration and other public documents |
| `/privacy`, `/terms`, `/donation-policy`, `/accessibility` | Reviewed policies, publication/version dates, support contact |
| `/admin` | Private CMS and operational dashboard; role-protected |
| `/admin/...` | Programs/projects, events, media, stories, impact, applications, enquiries, donations, reports, users, settings, audit |

Optional later: public Hindi content, newsletter, location-based opportunities, donor history, partner portal, recurring giving. Do not require public accounts for basic forms.

## 3. User experience and design system

### Visual direction

- Brand palette: forest #14281D, leaf #82C629 (use dark text when on bright green), warm ivory #F5F5ED, charcoal #18201B; neutral borders and muted accessible text.
- Manrope-inspired headings, Inter-style body; font licensing and local serving considered. Responsive type scale: body 16–18px, display 44–72px desktop / 32–46px mobile.
- Editorial grid: 12 desktop columns, 8 tablet, 4 mobile. Generous whitespace, strong image crops, restrained rounded corners, subtle motion; no heavy glass effects or intrusive popups.
- Homepage: compact header → hero with documentary image + mission → program paths → featured campaign/story → evidence/impact → recent work/ gallery → opportunities → CSR → contact/footer. Distinct call to action hierarchy. Donate only displayed when enabled.
- Mobile: touch-friendly header/menu, stacked hero, meaningful image cropping, accessible forms, no horizontal scroll, no overloaded floating actions.
- Admin: quieter neutral dashboard, clear sidebar, action labels, review queues, real counts only, tables and mobile-friendly forms. No fake graphs.

### Component inventory

Header, mobile menu, breadcrumbs, CTA buttons, program cards, editorial hero, project card, tabs/filters, event card, date/location labels, photo grid, video player with captions, lightbox, story block, impact metric, report file list, enquiry form, role application form, FAQ accordion, notices, form status, footer, admin sidebar, data table, search/filter, detail drawer, status chips, pagination, editor, upload manager, publish dialog.

### UX safeguards

- Keyboard focus, semantic headings, alt text, labeled inputs, reduced motion, sufficient contrast, screen-reader announcements and error messages. Target WCAG 2.2 AA.
- Clear distinction between draft/concept and published content; don't imply donation or application success until server confirms.
- Consent separate from marketing; no prechecked promotional consent. Photographing minors or sensitive beneficiaries requires specific approved handling; avoid identifying details.

## 4. Feature specifications

### Programs, projects, stories and impact

Editors can manage category, subtopics, slug, summary, body, featured media, status, SEO fields and related entities. Projects record location/date, objectives, narrative, associated program(s), outcome, and source evidence. Metrics have units, reporting dates, source documents, assigned verifier and approval status. Public rendering includes only verified published entries. Missing values are not zero and are omitted rather than made up.

### Events and participation

Events contain capacity, date/time with timezone, venue or online link, registration deadline, eligibility/age restrictions, organiser and participation requirements. Server-side spot allocation is transactional; prevent duplicate active registrations, optionally waitlist. Staff may cancel, reschedule or close registration with an authorised notification. Workflows: submitted → reviewed → shortlisted/accepted/declined → onboarding/completed. Applications include role, contact details, preferred program, availability and experience only when relevant. Avoid collecting Aadhaar, medical data or sensitive identity documents by default.

### Enquiries and CSR

Public form captures name, email, category, subject and message; phone optional. CSR captures organisation, contact, proposed collaboration and region. Admin queues support owner, priority, status, notes and response tracking, with consent-aware export and role controls. Enquiry confirmation and staff notification through transactional email.

### Donations (conditional, production gated)

Campaigns have cause, enabled status, transparent intended use and approved terms. Choose an India-compatible payment provider after merchant onboarding and foundation authorisation. Create orders server-side; hosted checkout; verify signatures/webhooks server-side, deduplicate event IDs and reconcile payments. Never store raw card details, never trust client success state, never place secrets in browser code. Support acknowledgements, receipts, refunds/reconciliation and finance-only access. Tax-benefit wording and receipt contents require verification of applicable registration and professional review. Do not solicit foreign contributions unless applicable authorisation and processor support are verified. If payments are not approved, omit checkout and show a general contact option instead. No live payment tests with real money during prototype.

### Media and Instagram

Primary path: admins upload owned/authorised photos and videos; attach captions, descriptive alt text, dates, program tags and permission status; image variants compressed and resized; videos use streaming/hosted files with captions/poster. Secondary path: official Instagram embeds or eligible official API integration after account type, permissions, provider terms and token lifecycle are confirmed. Do not scrape private feeds, bypass restrictions or hotlink unauthorised files. Cache metadata allowed by platform policy, show graceful fallback if a post is removed, and track attribution. Final website uses reviewed original assets.

### Content and transparency

CMS handles reports/documents, team, mission, contact details, social links, SEO, featured content and policy pages. Reviewers approve before publish. Keep revision history and publish/unpublish controls, public reports download link, and a designated policy owner. Approved registration information appears in About/Reports only after verification; do not publicise private identity or account details.

## 5. Proposed production architecture

```text
Public visitors / authorised staff
          │ HTTPS
          ▼
Next.js + TypeScript (public SSR/SSG + admin UI)
          │ server route handlers / server actions
          ▼
Service layer: content / applications / events / payments / media / notifications
          ├── Supabase PostgreSQL (constraints, RLS, transaction boundary)
          ├── Supabase Auth (staff sessions, MFA, roles)
          ├── Object storage (approved public media / private documents)
          ├── Transactional email service (outbox/retry)
          └── Optional approved payment gateway (signed webhook)

CI checks → staging → approved production deployment → monitoring/backups
```

Recommended stack: Next.js App Router + TypeScript + Tailwind CSS + accessible component primitives; PostgreSQL through Supabase, managed authentication, object storage and RLS; server-side schema validation with Zod; React Hook Form; transactional email provider; hosted checkout payment gateway only if needed; deployment on Vercel or equivalent service with staging/production separation. Use a single modular codebase initially to minimise operating overhead, with explicit service boundaries. Pin compatible dependency versions during setup and verify official integration docs then. No service is provisioned yet.

Alternatives: traditional Next.js + dedicated Node backend and managed PostgreSQL if custom integration complexity grows; self-hosting only if staff can maintain backups/security. Do not prematurely split into microservices. Start English-first; add Hindi localisation after approved copy and translations.

### Proposed repository

```text
src/app/(public)/         Public routes and SEO
src/app/admin/            Staff-only routes
src/app/api/              Validated server endpoints/webhooks
src/components/           Shared accessible UI
src/features/             Programs, projects, events, forms, donations, media
src/lib/                  Auth, database client, validation, logging, mail
supabase/migrations/      Versioned database and RLS migrations
supabase/seed.sql         Clearly marked development-only seed data
tests/unit/               Validation, policies, payment parsing
tests/integration/        Database and service tests
tests/e2e/                Visitor and admin journeys
docs/                     Setup, operations, security, deployment, content guide
```

## 6. Data model and security policies

| Entity | Key fields / relationship |
|---|---|
| profiles / staff_roles | auth user ID, display name, role, enabled status |
| programs | slug, name, description, featured media, publication status |
| projects / project_programs | program associations, title, location, dates, status, outcomes, evidence |
| media_assets / media_links | storage key, type, consent status, attribution, alt text, related entity, visibility |
| stories | title, body, consent status, author, published timestamp |
| impact_metrics | project/program, unit, value, period, source, verified_by, approval |
| events | project, scheduling, venue, capacity, registration rules and status |
| applications | role, contact, preferences, consent version, reviewer and stage |
| event_registrations | event ID, contact, status, confirmation, unique active registration |
| enquiries | type, contact, message, assignee, stage, consent |
| campaigns | program/project, title, purpose, enabled, goal only if approved |
| donations | campaign, private donor reference, amount in integer minor units, currency, status, reference |
| payment_events | provider event ID unique, type, processing status, timestamp |
| receipts / refunds | donation relation, immutable references, authorised actions, status |
| pages / content_revisions | content key, version, author, approval, publish date |
| team_members / documents | public permission, effective dates, media link |
| notification_outbox | recipient, template, minimal payload, retries, status |
| audit_logs | actor, action, target type/ID, timestamp, redacted metadata |
| settings | public approved contact/brand fields; feature flags; no secrets |

Constraints: unique slugs and external payment references, foreign keys, checks for valid states and amounts, timezone-aware timestamps, pagination indexes, transactional event capacity, consistent publication constraints and soft-delete or retention-aware archive. IDs are UUIDs. Secrets stay in server environment/secret store, never settings tables accessible to browsers.

RLS design: anonymous can read published/approved public records only; private forms go through validated/rate-limited server endpoints; applicants and donors cannot enumerate others; program editors can manage content but not sensitive donor data; reviewers see relevant queues; finance sees donations/refunds; only super admins can allocate roles. Private media/document access through gated short-lived URLs. No public raw database access to applications, enquiries or donor data. Service-role credentials only server-side, explicit authorization checks even on privileged routes. Audit logs append-only for tenant staff and redact sensitive values.

## 7. Endpoint contract (illustrative)

| Method and path | Authorization and behavior |
|---|---|
| GET `/api/programs`, `/api/projects`, `/api/events` | Published content only, validated pagination/filters |
| POST `/api/applications` | Public form, consent, validation, rate limiting, acknowledgement |
| POST `/api/events/:id/register` | Validate eligibility and capacity atomically; duplicate protection |
| POST `/api/enquiries` | Form category, spam mitigation, acknowledgement |
| POST `/api/donations/order` | Disabled by default; server amount validation and gateway order |
| POST `/api/payments/webhook` | Verified signature, unique event processing, retry-safe |
| GET/POST/PATCH `/api/admin/content/...` | Staff role and review state; audit actions |
| GET/PATCH `/api/admin/applications/:id` | Assigned reviewers or super admin; valid status transition |
| POST `/api/admin/media/upload` | Staff permission, signed upload, type/size checks, consent review |
| POST `/api/admin/content/:id/publish` | Reviewer permission, required verified fields/asset consent |
| GET `/api/admin/reports/export` | Role-filtered protected export, audit and redaction |

Use consistent HTTP statuses, structured error responses, request correlation ID, redacted logs, schema validation and idempotency where needed. Never return internal errors or user lists publicly.

## 8. Privacy, security, governance

- Staff authentication: strong passwords or secure magic links, MFA, revocation/expiration, no shared admin credentials; least privilege and periodic access review.
- Protect against XSS, CSRF where applicable, broken access control, SQL injection, abuse and webhook forgery. Sanitize rich HTML, parameterize queries, enforce size/type limits and rate limits, configure CSP/HSTS and secure cookies, keep dependencies scanned and patched.
- Object storage: separate protected originals/docs from public processed media; restrict upload and public access; check MIME and file contents, strip sensitive metadata where appropriate.
- Privacy: collect minimal data for declared purpose; clear consent and privacy notice, retention/deletion workflow, review third-party processors and obtain appropriate authorisations before publishing sensitive images or data.
- Production donation/registration/tax language and policies need foundation/legal review; legal and tax details should be confirmed from official documents at launch. Do not treat proposed policies as legal certification.
- Operational controls: encrypted transport, managed encryption at rest, backups and restore drill, least-privilege secrets, error monitoring without sensitive payloads, incident contact and response plan. Define retention and deletion for applications, enquiries, media, payment records and audit logs with approved policy/legal needs.

## 9. Performance, SEO, accessibility and analytics

- Prefer server-rendered/ISR public content, cache only public assets, lazy-load lower imagery, responsive AVIF/WebP, lightweight fonts, captioned video loaded on interaction. No autoplay audio.
- Validate target Core Web Vitals (LCP ≤ 2.5s, INP ≤ 200ms, CLS ≤ 0.1 at 75th percentile) using real deployment data; targets, not measured achievements.
- Titles/descriptions, canonical URLs, XML sitemap, robots, Open Graph cards, structured data only for truthful organisation and event information, redirects for changed slugs, proper 404, no indexing admin/private pages.
- Test keyboard and screen reader journeys, contrast, reflow, mobile 360px to desktop, form errors and reduced motion. Captions/alt text required.
- Optional privacy-conscious analytics: event signup starts/completions, project reads, CTA clicks and donation verified conversions. Consent where required; avoid logging names, emails or payments into analytics. Verify analytics implementation with privacy review.

## 10. Admin workflows and role matrix

| Role | Permissions |
|---|---|
| Super admin | Staff lifecycle, settings, all operational oversight |
| Content editor | Edit programs/projects/events/stories/media; submit for review |
| Publisher / reviewer | Validate evidence/assets; approve/unpublish public content |
| Operations coordinator | Assigned volunteer/member/mentor/event applications and enquiries |
| Finance manager | Payment reconciliation, receipts/refunds and financial exports; no unnecessary applicant access |
| Read-only analyst | Approved aggregate reports only |

Draft → review requested → approved → published → archived. Revision history available with rollback to approved versions. Media consent and truthful metrics are checked before publish. Applications have review notes and history; avoid exposing them in public. Avoid making registration mandatory for casual browsing.

## 11. Delivery roadmap and acceptance gates

| Phase | Work | Exit gate |
|---|---|---|
| 0 Discovery | Content audit, brand, media permissions, sitemap, wireframe, data inventory | NGO approves direction and scope |
| 1 Design foundation | Design tokens, responsive homepage, program/detail, gallery, forms, admin concept | Desktop/mobile approval, accessible contrast |
| 2 Frontend MVP | Public routes, navigation, responsive cards, filters, consent-aware forms, correct empty states | All routes work and no false claims |
| 3 Backend foundation | Auth, migrations, RLS, services, validation, storage, staging config | Automated permission and data tests |
| 4 CMS + operations | CRUD/review, uploads, project/event management, queues, email, audit, exports | Staff can complete key workflows securely |
| 5 Donations (optional gate) | Merchant readiness, test checkout, webhooks, receipts, reconciliation | Approved policy, documented sandbox E2E; no live without authorisation |
| 6 Launch readiness | Content signoff, device/accessibility tests, SEO, backups, monitoring, DNS and SSL | Signed off acceptance checklist |
| 7 Maintenance | Training, content schedule, incident response, metrics review, dependency updates | Named operational owners and review cadence |

Priorities: P0 accurate public website, media + programs/projects/events, enquiry/application forms, roles, content CMS, verified contact. P1 impact reporting, gallery filtering, email templates, audit and operational export, CSR. P2 payment activation, Hindi, newsletters, donor/partner portal, official Instagram sync if eligible. Critical security controls are P0 irrespective of feature stage.

## 12. Test plan

- Unit: validation, date/capacity checks, state transitions, permissions, sanitisation, amount handling, duplicate webhooks.
- Integration: RLS access across roles/anonymous, storage visibility, publication workflow, email retry, transactions, webhook replay, payment mismatch handling, backup restoration.
- End-to-end: homepage → program → project → gallery, event signup and capacity, volunteer/mentor/CSR enquiry flows, admin draft/review/publish, login/logout, mobile nav, keyboard forms, error/empty/success states, payment sandbox (if enabled).
- Security: role-escalation attempts, IDOR, malicious payloads, auth/session, upload verification, spam, public route caching, secrets scan, dependency reports.
- Content: compare claims, dates, links, alt text, consent, policy versions and registration docs with approved source. No sample content reaches production.
- Launch: SSL/domain, redirects, backups, smoke tests, monitoring alert, support/contact ownership, roll-back procedure and accessibility review.

## 13. Deployment & operations

Create distinct local/development, staging and production environments; database migrations and environment variables documented (example file has placeholders only). Connect Git CI for lint, type check, unit/permission tests and build. Deploy staging, review real mobile/desktop, run migrations with backup/rollback plan, then release after approval. Keep security alerts, uptime monitoring, scrubbed error reporting, backups and restoration steps. Domain/hosting/payment/email/storage costs depend on approved providers, volume and plan; estimate after provider selection, not invented now. Keep credentials in the organisation's ownership.

## 14. Source and content intake checklist

- [x] NGO name and stated focus areas
- [ ] Original high-resolution logo/mark in SVG/PNG and brand rules
- [ ] Official Instagram handle and authorised original photos/reels (organised by program, event and date)
- [ ] Approved About Us, mission, vision, tagline and foundation story
- [ ] Approved founder/team names, biographies, photographs and public permissions
- [ ] Official phone, email, address, service regions and social links
- [ ] Project/event list, actual dates, locations, activities, outcomes and source evidence
- [ ] Verified metrics and reporting period; approved annual reports
- [ ] Volunteer/member/mentor eligibility, data fields and operational contact
- [ ] Donation decision, eligible campaign, authorised merchant/bank and receipt requirements
- [ ] CSR partnership contact and approved collaboration wording
- [ ] Official registration documents, current eligibility and tax/foreign-contribution status where relevant
- [ ] Privacy, terms, donation and content-consent policies approved by foundation
- [ ] Admin role owners and named staff reviewers; transactional email sender
- [ ] Preferred domain, hosting budget, English/Hindi and go-live approval

### First iteration deliverables and limitations

This revision delivers the design/architecture plan and begins a local interactive public-site/admin preview. The preview uses conceptual layouts and clearly labelled placeholders; there is no production backend, live form submission, real database, authentication, payment gateway, Instagram sync or hosting. Production stack, visual treatment, database schema and integration providers remain recommendations pending the foundation's approval. Continue with real assets and approved content before any public release.
