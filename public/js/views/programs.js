/**
 * Focus areas (programs) overview and detail views.
 */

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
    banner('Our work', 'Five focus areas for a compassionate, empowered and active society.') +
    section(`<div class="program-grid">${state.data.programs.map(programCard).join('')}</div>`)
  );
}

export function programDetail(p) {
  const projects = state.data.projects.filter((x) => sameId(x.program_id, p.id));
  const events = state.data.events.filter((x) => sameId(x.program_id, p.id));
  const isAnimalWelfare = p.slug === 'animal-welfare';

  return (
    banner(displayTitle(p), text(p.summary), displayTitle(p), '<a href="#/programs">Our work</a>') +
    section(
      `<div class="detail-grid"><article class="detail-body"><div class="detail-image">${programImage(
        p
      )}</div><h2>About this focus area</h2><p class="richtext">${esc(
        p.body || p.summary || 'More information will be published once approved.'
      )}</p></article><aside class="detail-aside"><h3>Contribute to this area</h3><p>Join as a volunteer, member or mentor and tell us your area of interest.</p><a class="btn primary" href="#/apply/volunteer?program=${encodeURIComponent(
        idOf(p)
      )}">Volunteer in ${esc(
        displayTitle(p)
      )} ↗</a><a class="btn secondary" href="#/apply/mentor?program=${encodeURIComponent(
        idOf(p)
      )}">Become a mentor</a>${
        isAnimalWelfare
          ? '<a class="btn dark" href="#/rescue">Animal rescue &amp; adoption ↗</a>'
          : ''
      }</aside></div>`
    ) +
    section(
      `${heading('Related projects')}${
        projects.length
          ? cards(projects, 'projects')
          : empty(
              'No projects published in this area yet',
              'Check back for approved project updates.'
            )
      }`,
      'soft'
    ) +
    section(
      `${heading('Related events')}${
        events.length
          ? cards(events, 'events')
          : empty(
              'No events published in this area yet',
              'Explore all future opportunities.',
              '#/events',
              'View events'
            )
      }`
    )
  );
}
