/**
 * Static and form-centric foundation views: about, impact, reports, get-involved, apply, register, contact, policy, 404.
 */

import { contactFields, enquiryForm, formEnd, textarea } from '../forms.js';
import { t } from '../i18n.js';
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
  formatEventDate,
  heading,
  hrefPage,
  idOf,
  metaMarkup,
  sameId,
  section,
  text
} from '../utils.js';
import { campaignsSectionHtml, fundTransparencyHtml, impactCalculatorHtml } from './donate.js';
import { docsList, impactMetrics, roleCards } from './home.js';

export function about() {
  const d = state.data;
  return (
    banner(t('about.title', 'About the foundation'), 'Jaha Jeevan, Wahan Jeevni.') +
    section(
      `<div class="split align-start"><div class="copy"><h2>${esc(
        t('about.purposeTitle', 'Our purpose')
      )}</h2><p>${esc(
        text(d.settings.mission) ||
          t(
            'about.purposeFallback',
            'Jeevni Parivar Foundation focuses on social welfare, community development and environmental responsibility.'
          )
      )}</p>${
        d.settings.vision
          ? `<h3>${esc(t('about.visionTitle', 'Our vision'))}</h3><p>${esc(d.settings.vision)}</p>`
          : ''
      }<a class="text-link" href="#/programs">${esc(
        t('about.exploreCta', 'Explore our focus areas')
      )} ↗</a></div><div class="about-values">${communityImage()}<div><h3>${esc(
        t('about.v1Title', 'Compassion')
      )}</h3><p>${esc(t('about.v1Desc', 'Caring for life and community.'))}</p></div><div><h3>${esc(
        t('about.v2Title', 'Dignity')
      )}</h3><p>${esc(
        t('about.v2Desc', 'Valuing individuals and their potential.')
      )}</p></div><div><h3>${esc(t('about.v3Title', 'Opportunity'))}</h3><p>${esc(
        t('about.v3Desc', 'Supporting learning, empowerment and participation.')
      )}</p></div><div><h3>${esc(t('about.v4Title', 'Action'))}</h3><p>${esc(
        t('about.v4Desc', 'Advancing environmental and social responsibility.')
      )}</p></div></div></div>`
    ) +
    section(
      `${heading(t('about.teamTitle', 'Our team'))}${
        d.team.length
          ? `<div class="team-grid">${d.team
              .map(
                (member) =>
                  `<article class="content-card">${cardImage(
                    member,
                    t('common.photoPending', 'Profile photograph pending')
                  )}<div class="card-copy"><h3>${esc(member.name)}</h3><p>${esc(
                    member.role
                  )}</p>${member.bio ? `<p>${esc(member.bio)}</p>` : ''}</div></article>`
              )
              .join('')}</div>`
          : empty(
              t('about.teamEmptyTitle', 'Leadership & team'),
              t('about.teamEmptyDesc', 'Verified team information will appear here after approval.')
            )
      }`,
      'soft'
    ) +
    section(`${heading(t('about.docsTitle', 'Transparency & documents'))}${docsList()}`)
  );
}

export function impact() {
  return (
    banner(
      t('impact.title', 'Our impact'),
      t('impact.desc', 'Transparent, documented reporting on approved foundation activities.')
    ) +
    section(impactMetrics()) +
    campaignsSectionHtml() +
    section(
      `${heading(
        t('impact.calcHeading', 'Impact estimator & fund transparency'),
        t('impact.calcIntro', 'Understand how community support translates into programmes.')
      )}<div class="calc-grid">${impactCalculatorHtml()}${fundTransparencyHtml()}</div>`,
      'soft'
    ) +
    section(`${heading(t('impact.reportsHeading', 'Reports and evidence'))}${docsList()}`)
  );
}

export function reports() {
  return (
    banner(
      t('reports.title', 'Reports & transparency'),
      t('reports.desc', 'Public documents approved by the foundation.')
    ) + section(docsList())
  );
}

export function getInvolved() {
  return (
    banner(
      t('involved.title', 'Get involved'),
      t(
        'involved.desc',
        'Give your time, contribute your expertise or support community initiatives.'
      )
    ) +
    section(roleCards()) +
    section(
      `<div class="cta-band"><div><h2>${esc(
        t('involved.collabTitle', 'Collaborate with the foundation.')
      )}</h2><p>${esc(
        t(
          'involved.collabDesc',
          'Institutions, businesses and community organisations can contact us for collaboration.'
        )
      )}</p></div><a class="btn dark" href="#/partnerships">${esc(
        t('involved.collabCta', 'CSR & partnership enquiries')
      )} ↗</a></div>`,
      'soft'
    )
  );
}

export function apply(role, params) {
  const r = roles[role];
  if (!r) return notFound();
  const wanted = params.get('program');
  const livePrograms = state.data.programs.filter((p) => !p.local);
  const roleTitle = t(`roles.${role}.title`, r.title);
  const roleHeading = t(`roles.${role}.heading`, r.heading);
  const roleDesc = t(`roles.${role}.description`, r.description);
  const roleButton = t(`roles.${role}.button`, r.button);

  return (
    banner(
      roleButton,
      roleDesc,
      roleTitle,
      `<a href="#/get-involved">${esc(t('involved.title', 'Get involved'))}</a>`
    ) +
    section(
      `<div class="form-layout"><div class="form-copy"><h2>${esc(
        roleHeading
      )}</h2><p>${esc(
        roleDesc
      )}</p><p>${esc(
        t(
          'apply.reviewNote',
          'Your application will be sent to the foundation for review. Submission does not guarantee selection.'
        )
      )}</p><a class="text-link" href="#/programs">${esc(
        t('about.exploreCta', 'Explore the focus areas')
      )} ↗</a></div><form class="form" data-form="application" data-role="${esc(
        role
      )}"><h3>${esc(roleTitle)} ${esc(
        t('apply.appSuffix', 'application')
      )}</h3>${contactFields()}<label>${esc(
        t('apply.interestLabel', 'Area of interest')
      )}<select name="program_id"><option value="">${esc(
        t('apply.anyArea', 'Any focus area / no preference')
      )}</option>${livePrograms
        .map(
          (p) =>
            `<option value="${esc(idOf(p))}"${
              sameId(p.id, wanted) ? ' selected' : ''
            }>${esc(displayTitle(p))}</option>`
        )
        .join('')}</select></label>${textarea(
        t('apply.msgLabel', 'Tell us about your interests, experience or availability'),
        'message',
        t('apply.msgPh', 'Tell us how you would like to contribute.')
      )}${formEnd(t('apply.submit', 'Submit application'))}</form></div>`
    )
  );
}

export function register(event) {
  if (!event) return notFound();
  if (!eventOpen(event)) {
    return (
      banner(t('register.closedTitle', 'Registration closed')) +
      section(
        empty(
          t('register.closedEmptyTitle', 'This event is not accepting registrations'),
          t('register.closedEmptyDesc', 'Browse other available opportunities.'),
          '#/events',
          t('programs.viewEvents', 'View events')
        )
      )
    );
  }

  return (
    banner(
      `${t('register.prefix', 'Register for')} ${displayTitle(event)}`,
      [formatEventDate(event), event.location].filter(Boolean).join(' · '),
      t('register.breadcrumb', 'Register'),
      `<a href="${hrefPage('events', event)}">${esc(
        t('register.eventDetails', 'Event details')
      )}</a>`
    ) +
    section(
      `<div class="form-layout"><div class="form-copy"><h2>${esc(
        displayTitle(event)
      )}</h2><p>${esc(
        event.summary || t('register.defaultSummary', 'Submit your details to request participation.')
      )}</p><p>${esc(
        t(
          'register.eligibility',
          'Registration is subject to any applicable capacity and eligibility requirements.'
        )
      )}</p>${metaMarkup(
        [
          [t('common.date', 'Date'), formatEventDate(event)],
          [t('common.location', 'Location'), event.location]
        ].filter((x) => x[1])
      )}</div><form class="form" data-form="event" data-id="${esc(
        idOf(event)
      )}"><h3>${esc(
        t('register.formTitle', 'Event registration')
      )}</h3>${contactFields()}${formEnd(t('register.submit', 'Register'))}</form></div>`
    )
  );
}

export function contact(type = 'general') {
  const csr = type === 'csr';
  return (
    banner(
      csr ? t('contact.csrTitle', 'Partner with us') : t('contact.title', 'Contact us'),
      csr
        ? t('contact.csrDesc', 'Share a proposed collaboration or CSR enquiry.')
        : t(
            'contact.desc',
            'For general enquiries, volunteering, partnerships and project information.'
          )
    ) +
    section(
      `<div class="form-layout"><div class="form-copy"><h2>${esc(
        csr
          ? t('contact.csrHeading', 'Meaningful collaboration.')
          : t('home.contactTitle', 'Let’s start a conversation.')
      )}</h2><p>${esc(
        csr
          ? t(
              'contact.csrBody',
              'We welcome enquiries from organisations interested in exploring community initiatives and responsible partnerships.'
            )
          : t('contact.body', 'Send a message to connect with the foundation.')
      )}</p>${contactDetails()}</div>${enquiryForm(type)}</div>`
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
        privacy: t('policy.privacy', 'Privacy policy'),
        terms: t('policy.terms', 'Terms & conditions'),
        'donation-policy': t('policy.donation', 'Donation policy')
      }[slug] || t('policy.fallback', 'Policy');

  return (
    banner(title) +
    section(
      approved
        ? `<p class="richtext policy-body">${esc(approved.body)}</p>`
        : empty(
            t('policy.pendingTitle', 'Policy pending approval'),
            t(
              'policy.pendingDesc',
              'The foundation has not yet published an approved policy for this page. Please contact the foundation for information.'
            ),
            '#/contact',
            t('footer.contactUs', 'Contact us')
          )
    )
  );
}

export function notFound() {
  return (
    banner(
      t('notFound.title', 'This page is unavailable'),
      t('notFound.desc', 'The page may have moved or the content may not be published.')
    ) +
    section(
      empty(
        t('notFound.emptyTitle', 'Find your way back'),
        t('notFound.emptyDesc', 'Explore the foundation’s areas of work.'),
        '#/',
        t('notFound.emptyCta', 'Back to homepage')
      )
    )
  );
}
