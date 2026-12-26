/**
 * Static and form-centric foundation views: about, impact, reports, get-involved, apply, register, contact, policy, 404.
 */

import { contactFields, enquiryForm, formEnd, textarea } from '../forms.js';
import { roles, state } from '../state.js';
import {
  banner,
  cardImage,
  communityImage,
  contactDetails,
  displayTitle,
  empty,
  esc,
  eventOpen,
  formatDate,
  heading,
  hrefPage,
  idOf,
  metaMarkup,
  sameId,
  section,
  text
} from '../utils.js';
import { fundTransparencyHtml, impactCalculatorHtml } from './donate.js';
import { docsList, impactMetrics, roleCards } from './home.js';

export function about() {
  const d = state.data;
  return (
    banner('About the foundation', 'Jaha Jeevan, Wahan Jeevni.') +
    section(
      `<div class="split align-start"><div class="copy"><h2>Our purpose</h2><p>${esc(
        text(d.settings.mission) ||
          'Jeevni Parivar Foundation focuses on social welfare, community development and environmental responsibility.'
      )}</p>${
        d.settings.vision ? `<h3>Our vision</h3><p>${esc(d.settings.vision)}</p>` : ''
      }<a class="text-link" href="#/programs">Explore our focus areas ↗</a></div><div class="about-values">${communityImage()}<div><h3>Compassion</h3><p>Caring for life and community.</p></div><div><h3>Dignity</h3><p>Valuing individuals and their potential.</p></div><div><h3>Opportunity</h3><p>Supporting learning, empowerment and participation.</p></div><div><h3>Action</h3><p>Advancing environmental and social responsibility.</p></div></div></div>`
    ) +
    section(
      `${heading('Our team')}${
        d.team.length
          ? `<div class="team-grid">${d.team
              .map(
                (t) =>
                  `<article class="content-card">${cardImage(
                    t,
                    'Profile photograph pending'
                  )}<div class="card-copy"><h3>${esc(t.name)}</h3><p>${esc(t.role)}</p>${
                    t.bio ? `<p>${esc(t.bio)}</p>` : ''
                  }</div></article>`
              )
              .join('')}</div>`
          : empty(
              'Leadership & team',
              'Verified team information will appear here after approval.'
            )
      }`,
      'soft'
    ) +
    section(`${heading('Transparency & documents')}${docsList()}`)
  );
}

export function impact() {
  return (
    banner('Our impact', 'Transparent, documented reporting on approved foundation activities.') +
    section(impactMetrics()) +
    section(
      `${heading('Impact estimator & fund transparency', 'Understand how community support translates into programmes.')}<div class="calc-grid">${impactCalculatorHtml()}${fundTransparencyHtml()}</div>`,
      'soft'
    ) +
    section(`${heading('Reports and evidence')}${docsList()}`)
  );
}

export function reports() {
  return banner('Reports & transparency', 'Public documents approved by the foundation.') + section(docsList());
}

export function getInvolved() {
  return (
    banner('Get involved', 'Give your time, contribute your expertise or support community initiatives.') +
    section(roleCards()) +
    section(
      `<div class="cta-band"><div><h2>Collaborate with the foundation.</h2><p>Institutions, businesses and community organisations can contact us for collaboration.</p></div><a class="btn dark" href="#/partnerships">CSR & partnership enquiries ↗</a></div>`,
      'soft'
    )
  );
}

export function apply(role, params) {
  const r = roles[role];
  if (!r) return notFound();
  const wanted = params.get('program');
  const livePrograms = state.data.programs.filter((p) => !p.local);

  return (
    banner(r.button, r.description, r.title, '<a href="#/get-involved">Get involved</a>') +
    section(
      `<div class="form-layout"><div class="form-copy"><h2>${esc(
        r.heading
      )}</h2><p>${esc(
        r.description
      )}</p><p>Your application will be sent to the foundation for review. Submission does not guarantee selection.</p><a class="text-link" href="#/programs">Explore the focus areas ↗</a></div><form class="form" data-form="application" data-role="${esc(
        role
      )}"><h3>${esc(r.title)} application</h3>${contactFields()}<label>Area of interest<select name="program_id"><option value="">Any focus area / no preference</option>${livePrograms
        .map(
          (p) =>
            `<option value="${esc(idOf(p))}"${
              sameId(p.id, wanted) ? ' selected' : ''
            }>${esc(displayTitle(p))}</option>`
        )
        .join('')}</select></label>${textarea(
        'Tell us about your interests, experience or availability',
        'message',
        'Tell us how you would like to contribute.'
      )}${formEnd('Submit application')}</form></div>`
    )
  );
}

export function register(event) {
  if (!event) return notFound();
  if (!eventOpen(event)) {
    return (
      banner('Registration closed') +
      section(
        empty(
          'This event is not accepting registrations',
          'Browse other available opportunities.',
          '#/events',
          'View events'
        )
      )
    );
  }

  return (
    banner(
      'Register for ' + displayTitle(event),
      [formatDate(event.date), event.location].filter(Boolean).join(' · '),
      'Register',
      `<a href="${hrefPage('events', event)}">Event details</a>`
    ) +
    section(
      `<div class="form-layout"><div class="form-copy"><h2>${esc(
        displayTitle(event)
      )}</h2><p>${esc(
        event.summary || 'Submit your details to request participation.'
      )}</p><p>Registration is subject to any applicable capacity and eligibility requirements.</p>${metaMarkup(
        [
          ['Date', formatDate(event.date)],
          ['Location', event.location]
        ].filter((x) => x[1])
      )}</div><form class="form" data-form="event" data-id="${esc(
        idOf(event)
      )}"><h3>Event registration</h3>${contactFields()}${formEnd('Register')}</form></div>`
    )
  );
}

export function contact(type = 'general') {
  const csr = type === 'csr';
  return (
    banner(
      csr ? 'Partner with us' : 'Contact us',
      csr
        ? 'Share a proposed collaboration or CSR enquiry.'
        : 'For general enquiries, volunteering, partnerships and project information.'
    ) +
    section(
      `<div class="form-layout"><div class="form-copy"><h2>${
        csr ? 'Meaningful collaboration.' : 'Let’s start a conversation.'
      }</h2><p>${
        csr
          ? 'We welcome enquiries from organisations interested in exploring community initiatives and responsible partnerships.'
          : 'Send a message to connect with the foundation.'
      }</p>${contactDetails()}</div>${enquiryForm(type)}</div>`
    )
  );
}

export function policy(slug) {
  const aliases = {
    privacy: ['privacy', 'privacy-policy'],
    terms: ['terms', 'terms-conditions', 'terms-and-conditions'],
    'donation-policy': ['donation-policy', 'donation']
  };
  const approved = state.data.policies.find((p) =>
    (aliases[slug] || [slug]).includes(text(p.slug))
  );
  const title = approved
    ? displayTitle(approved)
    : {
        privacy: 'Privacy policy',
        terms: 'Terms & conditions',
        'donation-policy': 'Donation policy'
      }[slug] || 'Policy';

  return (
    banner(title) +
    section(
      approved
        ? `<p class="richtext policy-body">${esc(approved.body)}</p>`
        : empty(
            'Policy pending approval',
            'The foundation has not yet published an approved policy for this page. Please contact the foundation for information.',
            '#/contact',
            'Contact us'
          )
    )
  );
}

export function notFound() {
  return (
    banner(
      'This page is unavailable',
      'The page may have moved or the content may not be published.'
    ) +
    section(
      empty('Find your way back', 'Explore the foundation’s areas of work.', '#/', 'Back to homepage')
    )
  );
}
