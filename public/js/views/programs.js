/**
 * Focus areas (programs) overview and detail views.
 */

import { t } from '../i18n.js';
import { state } from '../state.js';
import {
  banner,
  displayTitle,
  empty,
  esc,
  heading,
  idOf,
  programImage,
  sameId,
  section,
  text
} from '../utils.js';
import { cards, programCard } from './home.js';

export function programs() {
  return (
    banner(
      t('programs.title', 'Our work'),
      t('programs.desc', 'Five focus areas for a compassionate, empowered and active society.')
    ) + section(`<div class="program-grid">${state.data.programs.map(programCard).join('')}</div>`)
  );
}

export function programDetail(p) {
  const projects = state.data.projects.filter((x) => sameId(x.program_id, p.id));
  const events = state.data.events.filter((x) => sameId(x.program_id, p.id));
  const isAnimalWelfare = p.slug === 'animal-welfare';

  return (
    banner(
      displayTitle(p),
      text(p.summary),
      displayTitle(p),
      `<a href="#/programs">${esc(t('programs.title', 'Our work'))}</a>`
    ) +
    section(
      `<div class="detail-grid"><article class="detail-body"><div class="detail-image">${programImage(
        p
      )}</div><h2>${esc(t('programs.aboutArea', 'About this focus area'))}</h2><p class="richtext">${esc(
        p.body || p.summary || t('programs.moreSoon', 'More information will be published once approved.')
      )}</p></article><aside class="detail-aside"><h3>${esc(
        t('programs.contributeTitle', 'Contribute to this area')
      )}</h3><p>${esc(
        t('programs.contributeDesc', 'Join as a volunteer, member or mentor and tell us your area of interest.')
      )}</p><a class="btn primary" href="#/apply/volunteer?program=${encodeURIComponent(
        idOf(p)
      )}">${esc(t('programs.volunteerIn', 'Volunteer in'))} ${esc(
        displayTitle(p)
      )} ↗</a><a class="btn secondary" href="#/apply/mentor?program=${encodeURIComponent(
        idOf(p)
      )}">${esc(t('programs.becomeMentor', 'Become a mentor'))}</a>${
        isAnimalWelfare
          ? `<a class="btn dark" href="#/rescue">${esc(t('programs.rescueLink', 'Animal rescue & adoption'))} ↗</a>`
          : ''
      }</aside></div>`
    ) +
    section(
      `${heading(t('programs.relatedProjects', 'Related projects'))}${
        projects.length
          ? cards(projects, 'projects')
          : empty(
              t('programs.noProjectsTitle', 'No projects published in this area yet'),
              t('programs.noProjectsDesc', 'Check back for approved project updates.')
            )
      }`,
      'soft'
    ) +
    section(
      `${heading(t('programs.relatedEvents', 'Related events'))}${
        events.length
          ? cards(events, 'events')
          : empty(
              t('programs.noEventsTitle', 'No events published in this area yet'),
              t('programs.noEventsDesc', 'Explore all future opportunities.'),
              '#/events',
              t('programs.viewEvents', 'View events')
            )
      }`
    )
  );
}
