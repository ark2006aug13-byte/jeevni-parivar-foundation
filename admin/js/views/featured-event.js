import { state } from '../state.js';
import { api } from '../api.js';
import { $, h, heading, loading, errorView } from '../utils.js';
import { notice } from '../components/toast.js';

const localPhoto = value => /^\/uploads\/[a-f0-9-]+\.(?:png|jpg|gif|webp)$/.test(value || '');
const indiaTime = value => value && !Number.isNaN(Date.parse(value))
  ? new Intl.DateTimeFormat('en-IN', {timeZone:'Asia/Kolkata', dateStyle:'medium', timeStyle:'short'}).format(new Date(value)) + ' IST' : 'Not scheduled';
async function publishedRecords(entity) {
  const rows = [];
  for (let offset = 0; ; offset += 100) {
    const result = await api('/api/admin/' + entity + '?published=true&limit=100&offset=' + offset);
    rows.push(...(result.items || []));
    if ((result.items || []).length < 100 || rows.length >= Number(result.total ?? Infinity)) return rows;
  }
}

export async function featuredEvent() {
  const request = ++state.request;
  loading('Loading homepage event settings.');
  try {
    const [featured, events, programs] = await Promise.all([
      api('/api/admin/featured-event'), publishedRecords('events'), publishedRecords('programs')
    ]);
    if (request !== state.request || !state.user) return;
    const config = featured.config || {};
    const programIds = new Set(programs.map(p => String(p.id)));
    const eligible = e => e.published && ['open','closed'].includes(e.status)
      && (!e.program_id || programIds.has(String(e.program_id)))
      && Boolean(e.title && e.summary && e.location && e.image_alt && e.image_consent_confirmed)
      && (!e.registration_until || Date.parse(e.registration_until) <= Date.parse(e.end_at))
      && localPhoto(e.image_url) && Date.parse(e.end_at) > Date.now() && Date.parse(e.end_at) > Date.parse(e.start_at);
    const selected = String(config.event_id || '');
    if (featured.event && !events.some(e => String(e.id) === selected)) events.unshift(featured.event);

    $('content').innerHTML = heading('Homepage event', 'Choose an approved event to feature on the public homepage and control its call to action.', '<a href="#events" class="button secondary">Manage events</a><button class="button subtle" type="button" data-action="refresh">Refresh</button>') +
    `<div class="spotlight-layout">
       <form class="panel spotlight-form" id="featuredForm">
         <h2>Display settings</h2>
         <p class="muted">Create or edit an event first. Add its title, description, venue, start and end dates, approved photo, and consent before publishing.</p>
         <div class="field">
           <label for="featuredSelection">Published event</label>
           <select name="event_id" id="featuredSelection">
             <option value="">No event selected</option>
             ${events.filter(e => eligible(e) || String(e.id) === selected).map(e => `<option value="${h(e.id)}" ${String(e.id)===selected?'selected':''}>${h(e.title)}${eligible(e)?'':' (no longer eligible)'}</option>`).join('')}
           </select>
         </div>
         <label class="spotlight-switch"><span><strong>Show on homepage</strong><small>Turn the public event spotlight on or off.</small></span><input type="checkbox" name="enabled" ${config.enabled?'checked':''}></label>
         <label class="spotlight-switch"><span><strong>Show event button</strong><small>Hide the button independently of the spotlight.</small></span><input type="checkbox" name="cta_enabled" ${config.cta_enabled?'checked':''}></label>
         <div class="field"><label for="featuredMode">Button action</label><select name="cta_mode" id="featuredMode"><option value="details" ${config.cta_mode!=='register'?'selected':''}>View event details</option><option value="register" ${config.cta_mode==='register'?'selected':''}>Register for event</option></select></div>
         <div class="notice">Registration is automatically unavailable for closed, full or expired events. The server checks eligibility before any event is displayed.</div>
         <p class="form-error" id="featuredError" role="alert" hidden></p>
         <button type="submit" class="button primary">Save homepage settings</button>
       </form>
       <section class="panel spotlight-preview"><div class="panel-header"><div><h2>Homepage preview</h2><p>Preview of selected content; final visibility depends on the live event status.</p></div></div><div id="featuredPreview" aria-live="polite"></div></section>
    </div>`;
    const form = $('featuredForm');
    function preview() {
      const event = events.find(e => String(e.id) === form.elements.event_id.value);
      const enabled = form.elements.enabled.checked;
      const showCta = form.elements.cta_enabled.checked;
      const register = form.elements.cta_mode.value === 'register';
      $('featuredPreview').innerHTML = event ? `
        ${localPhoto(event.image_url) ? `<img class="spotlight-photo" src="${h(event.image_url)}" alt="${h(event.image_alt)}">` : ''}
        <div class="spotlight-detail"><span class="status ${enabled && eligible(event) ? 'green':'amber'}">${enabled ? eligible(event) ? 'Selected for display' : 'Not eligible' : 'Spotlight off'}</span>
        <h2>${h(event.title)}</h2><p>${h(event.summary)}</p>
        <dl><dt>Starts</dt><dd>${h(indiaTime(event.start_at))}</dd><dt>Ends</dt><dd>${h(indiaTime(event.end_at))}</dd><dt>Venue</dt><dd>${h(event.location || '-')}</dd></dl>
        ${showCta ? `<span class="preview-cta">${register ? 'Register for event' : 'View event details'}</span>` : '<small>Event button off</small>'}</div>`
        : '<div class="spotlight-detail"><h3>No event selected</h3><p>Choose a published, eligible event above. If the list is empty, use Manage events to publish one with an approved photo, alt text, consent and schedule.</p></div>';
    }
    form.addEventListener('change', preview);
    preview();
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const submit = form.querySelector('button[type=submit]');
      submit.disabled = true;
      $('featuredError').hidden = true;
      try {
        await api('/api/admin/featured-event', {method:'PATCH', body:{
          event_id: form.elements.event_id.value || null, enabled: form.elements.enabled.checked,
          cta_enabled: form.elements.cta_enabled.checked, cta_mode: form.elements.cta_mode.value
        }});
        if (request === state.request) { notice('Homepage event settings saved.'); await featuredEvent(); }
      } catch (error) {
        if (request === state.request && $('featuredError')) { $('featuredError').textContent = error.message; $('featuredError').hidden = false; }
      } finally { submit.disabled = false; }
    });
  } catch (error) { if (request === state.request && state.user) errorView(error.message); }
}
