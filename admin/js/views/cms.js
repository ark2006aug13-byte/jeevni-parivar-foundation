import { state } from '../state.js';
import { canRead } from '../rbac.js';
import { api, uploadMultipart } from '../api.js';
import { $, h, heading, icon, titleOf, formatDate, statusBadge } from '../utils.js';
import { notice } from '../components/toast.js';
import { askConfirm } from '../components/dialog.js';

const endpoint = '/api/admin/homepage';
const textFields = ['title_prefix', 'title_accent', 'description', 'tagline', 'hero_image', 'hero_alt', 'mission'];
const validPhoto = value => /^\/uploads\/[a-f0-9-]+\.(?:jpg|png|webp|gif)$/i.test(String(value || ''));
const normalized = content => Object.fromEntries([
  ...textFields.map(key => [key, String(content?.[key] ?? '')]),
  ['image_consent_confirmed', Boolean(content?.image_consent_confirmed)]
]);
let pending = null;
let saved = null;
let pendingUser = null;
const isDirty = () => pending !== null && JSON.stringify(pending) !== JSON.stringify(saved);

/** Unsaved edits are private, in-memory only, retained across same-session workspace navigation. */
export function leaveCms(clear = false) {
  if (clear) {
    pending = null;
    saved = null;
    pendingUser = null;
  }
}

globalThis.window?.addEventListener('beforeunload', event => {
  if (!isDirty()) return;
  event.preventDefault();
  event.returnValue = '';
});

function links() {
  const pages = [
    ['settings', 'Foundation identity, contact and social links.'],
    ['programs', 'Edit the five focus areas and their descriptions.'],
    ['projects', 'Manage approved field activities and outcomes.'],
    ['events', 'Edit event information and photographs.'],
    ['featured-event', 'Choose the event shown on the homepage.'],
    ['stories', 'Update published community stories.'],
    ['media', 'Manage approved photographs and videos.'],
    ['team', 'Manage approved team names, profiles and photos.'],
    ['policies', 'Update reviewed privacy, terms and donation policies.']
  ].filter(([key]) => canRead(key));
  return '<section class="cms-links"><h2>Other website content</h2><div class="quick-grid cms-grid">' + pages.map(([key,desc]) => `<a class="quick-card" href="#${key}">${icon(key)}<strong>${h(titleOf(key))}</strong><small>${h(desc)}</small></a>`).join('') + '</div></section>';
}

async function programRollup(request) {
  if (!canRead('programs')) return;
  try {
    const result = await api('/api/admin/programs?limit=100');
    const programs = result.items || [];
    const collections = ['projects', 'events'].filter(canRead);
    const results = await Promise.all(programs.map(async program => {
      const counts = await Promise.all(collections.map(async key => {
        try {
          const data = await api(`/api/admin/${key}?program_id=${encodeURIComponent(program.id)}&limit=1`);
          return [key, data.total ?? null];
        } catch { return [key, null]; }
      }));
      return { program, counts };
    }));
    if (request !== state.request || !$('cmsProgramRollup')) return;
    $('cmsProgramRollup').innerHTML = `<div class="panel-head"><div><h2>Program activity</h2><p class="muted">Recorded project and event totals, including drafts you are authorised to see.</p></div><a class="button secondary" href="#programs">Manage programs</a></div>
      ${results.length ? `<div class="cms-program-grid">${results.map(({program, counts}) => `<article class="cms-program-card"><div class="cms-program-title"><h3>${h(program.title)}</h3>${statusBadge(program.published ? 'published' : 'draft')}</div><p>${h(program.summary || 'No summary recorded.')}</p><div class="cms-program-counts">${counts.map(([key, total]) => `<a href="#${key}" title="Open ${h(titleOf(key))} and choose this program from the program filter"><strong>${h(total ?? '—')}</strong><span>${h(titleOf(key))}</span></a>`).join('')}</div></article>`).join('')}</div>` : '<p>No program records available.</p>'}
      ${Number(result.total) > programs.length ? '<p class="muted">Showing the first 100 programs. Open Program Management to see the remaining records.</p>' : ''}`;
  } catch (error) {
    if (request === state.request && $('cmsProgramRollup')) $('cmsProgramRollup').innerHTML = `<p role="alert">Program activity could not be loaded: ${h(error.message)}</p><a href="#programs">Manage programs</a>`;
  }
}

function field(key, label, value, multiline = false, max = 500, required = false) {
  return `<div class="field"><label for="cms-${key}">${h(label)}</label>${multiline
    ? `<textarea id="cms-${key}" name="${key}" rows="3" maxlength="${max}" ${required ? 'required' : ''}>${h(value)}</textarea>`
    : `<input id="cms-${key}" name="${key}" value="${h(value)}" maxlength="${max}" ${required ? 'required' : ''} type="text">`}</div>`;
}

function previewMarkup(content) {
  if (!content) return '<p class="cms-preview-empty">No CMS version has been published yet. The website continues to display its existing content.</p>';
  const photo = validPhoto(content.hero_image) ? content.hero_image : '/public-hero.jpg';
  const approved = validPhoto(content.hero_image);
  return `<div class="cms-preview-nav"><strong>Jeevni Parivar Foundation</strong><span>Home · Our work</span></div>
  <section class="cms-preview-hero"><div class="cms-preview-copy"><small>${h(content.tagline)}</small><h3>${h(content.title_prefix)} <em>${h(content.title_accent)}</em></h3><p>${h(content.description)}</p><div class="cms-preview-cta"><span>Explore our work</span><span>Join our mission</span></div></div>
  <figure><img src="${h(photo)}" alt="${h(approved ? content.hero_alt : 'Illustrative volunteer plantation photograph')}"><figcaption>${approved ? 'Homepage photo' : 'Illustrative concept photograph'}</figcaption></figure></section>
  <section class="cms-preview-mission"><small>About the foundation</small><h3>Our mission</h3><p>${h(content.mission || 'No custom mission text.')}</p></section>`;
}

function renderHistory(history) {
  return history.length ? `<ul class="cms-history-list">${history.map((item, i) => `<li><div><strong>${h(item.content?.title_prefix || 'Homepage version')}</strong><small>${h(formatDate(item.created_at, true))}${i === 0 ? ' · Latest entry' : ''}</small></div><div><button class="button subtle" type="button" data-cms-version="${h(item.id)}">Preview</button><button class="button secondary" type="button" data-cms-restore="${h(item.id)}">Restore</button></div></li>`).join('')}</ul>` : '<p>No CMS publication history yet.</p>';
}

async function renderEditor(request) {
  try {
    const [data, media] = await Promise.all([
      api(endpoint),
      api('/api/admin/media?limit=500').catch(() => ({ items: [] }))
    ]);
    if (request !== state.request || state.route !== 'cms' || !state.user) return;
    const userKey = state.user.id || state.user.email;
    if (pendingUser !== userKey || !isDirty()) {
      pending = normalized(data.draft || data.published);
      saved = normalized(pending);
      pendingUser = userKey;
    }
    const live = data.published ? normalized(data.published) : null;
    const history = Array.isArray(data.history) ? data.history : [];
    const images = (media.items || []).filter(item => item.type === 'image' && validPhoto(item.url));
    $('cmsEditor').innerHTML = `<div class="cms-studio-heading"><div><h2>Homepage editor</h2><p class="muted">Make changes privately, then publish only after reviewing the preview. Once published, this revision controls homepage-specific tagline, mission and hero image; other pages still use Foundation Settings.</p></div><span class="status ${live ? 'green' : 'amber'}">${live ? 'CMS live' : 'Legacy homepage live'}</span></div>
    <div class="cms-studio">
      <form class="panel cms-editor" id="cmsHomepageForm">
        <fieldset id="cmsFields"><legend>Hero section</legend>
          ${field('tagline','Tagline',pending.tagline,false,160)}
          ${field('title_prefix','Heading',pending.title_prefix,false,120,true)}
          ${field('title_accent','Heading accent',pending.title_accent,false,120)}
          ${field('description','Short description',pending.description,true,600,true)}
          <div class="field"><label for="cmsUpload">Hero photo</label>
            <input id="cmsUpload" type="file" accept="image/jpeg,image/png,image/webp,image/gif">
            <input type="hidden" name="hero_image" value="${h(pending.hero_image)}">
            <div class="cms-photo-current"><span id="cmsHeroName"></span><button class="button subtle" id="cmsRemovePhoto" type="button">Clear image</button></div>
            <label for="cmsMedia">Or choose from the media library</label>
            <select id="cmsMedia"><option value="">Select an existing image…</option>${images.map(item => `<option value="${h(item.id)}">${h(item.title || item.url)}${item.consent_confirmed ? '' : ' (permission not recorded)'}</option>`).join('')}</select>
            <p class="muted" id="cmsUploadStatus" role="status"></p>
          </div>
          ${field('hero_alt','Image alternative text',pending.hero_alt,false,240)}
          <label class="checkbox-label"><input name="image_consent_confirmed" type="checkbox" ${pending.image_consent_confirmed ? 'checked' : ''}> I confirm permission to publish this photograph on the website.</label>
        </fieldset>
        <fieldset><legend>About the foundation</legend>
          ${field('mission','Mission statement',pending.mission,true,3000)}
        </fieldset>
        <div class="cms-save-area">
          <p id="cmsStatus" role="status"></p><p id="cmsError" role="alert" class="form-error" hidden></p>
          <div class="cms-actions"><button type="submit" class="button secondary" id="cmsSave">Save draft</button><button type="button" class="button primary" id="cmsPublish">Publish homepage</button><button class="button subtle" type="button" id="cmsDiscard">Discard unsaved edits</button></div>
        </div>
      </form>
      <div class="panel cms-preview-panel">
        <div class="cms-preview-tools"><div><h3>Live preview</h3><small id="cmsPreviewMode">Draft · private</small></div>
          <div class="cms-preview-buttons"><button class="button subtle" type="button" id="cmsDraftPreview" aria-pressed="true">Draft</button><button class="button subtle" type="button" id="cmsPublishedPreview" aria-pressed="false">Published</button></div>
        </div>
        <div class="cms-preview-tools"><small>Layout preview · edited sections</small><div class="cms-preview-buttons"><button class="button subtle" type="button" id="cmsDesktop" aria-pressed="true">Desktop</button><button class="button subtle" type="button" id="cmsMobile" aria-pressed="false">Mobile</button></div></div>
        <div class="cms-preview-scroll"><div class="cms-preview-frame" id="cmsPreview"></div></div>
      </div>
    </div>
    <section class="panel cms-history" id="cmsHistory"><h2>Publication history</h2><p class="muted">Restoring a version publishes it as a new revision and replaces the saved draft.</p>${renderHistory(history)}</section>`;

    const form = $('cmsHomepageForm');
    let previewMode = 'draft';
    let busy = false;
    let selectedVersion = null;
    const active = () => request === state.request && state.user && state.route === 'cms' && $('cmsHomepageForm') === form;
    function capture() {
      pending = normalized(Object.fromEntries([...textFields.map(key => [key, form.elements[key].value]), ['image_consent_confirmed', form.elements.image_consent_confirmed.checked]]));
    }
    function syncControls() {
      for (const key of textFields) form.elements[key].value = pending[key];
      form.elements.image_consent_confirmed.checked = pending.image_consent_confirmed;
    }
    function showPreview() {
      if (!active()) return;
      $('cmsPreview').innerHTML = previewMarkup(previewMode === 'draft' ? pending : previewMode === 'published' ? live : selectedVersion?.content);
      $('cmsPreviewMode').textContent = previewMode === 'draft' ? 'Draft · private' : previewMode === 'published' ? 'Published CMS content' : 'Selected version · private';
      $('cmsDraftPreview').setAttribute('aria-pressed', String(previewMode === 'draft'));
      $('cmsPublishedPreview').setAttribute('aria-pressed', String(previewMode === 'published'));
    }
    function refresh() {
      if (!active()) return;
      $('cmsHeroName').textContent = pending.hero_image ? (validPhoto(pending.hero_image) ? 'Uploaded photo selected' : 'Legacy image — choose a local upload before saving') : 'Illustrative photo (default)';
      $('cmsStatus').textContent = isDirty() ? 'Unsaved changes · save draft before publishing.' : 'Save a private draft before publishing. Publishing changes what visitors see.';
      $('cmsSave').disabled = busy;
      $('cmsPublish').disabled = busy || isDirty();
      $('cmsDiscard').disabled = busy || !isDirty();
      for (const element of form.querySelectorAll('input, textarea, select, #cmsRemovePhoto')) element.disabled = busy;
      for (const button of $('cmsHistory').querySelectorAll('[data-cms-restore]')) button.disabled = busy;
      showPreview();
    }
    function error(message) {
      if (!active()) return;
      $('cmsError').textContent = message;
      $('cmsError').hidden = !message;
    }
    function change() {
      if (!active() || busy) return;
      capture();
      previewMode = 'draft';
      error('');
      refresh();
    }
    function setPhoto(url, alt = '') {
      form.elements.hero_image.value = url;
      form.elements.hero_alt.value = alt;
      form.elements.image_consent_confirmed.checked = false;
      change();
    }
    form.addEventListener('input', change);
    form.addEventListener('change', change);
    $('cmsMedia').addEventListener('change', e => {
      const item = images.find(photo => String(photo.id) === e.currentTarget.value);
      if (item) setPhoto(item.url, item.alt || '');
      e.currentTarget.value = '';
    });
    $('cmsRemovePhoto').addEventListener('click', () => setPhoto(''));
    $('cmsUpload').addEventListener('change', async e => {
      const file = e.currentTarget.files?.[0];
      if (!file) return;
      if (file.size > 16 * 1024 * 1024 || !['image/jpeg','image/png','image/webp','image/gif'].includes(file.type)) {
        error('Choose a JPEG, PNG, WebP or GIF under 16 MB.');
        e.currentTarget.value = '';
        return;
      }
      busy = true;
      refresh();
      $('cmsUploadStatus').textContent = 'Uploading photo privately…';
      try {
        const result = await uploadMultipart(file);
        if (!active()) return;
        if (!validPhoto(result.url)) throw new Error('The uploaded file is not a supported image.');
        busy = false;
        setPhoto(result.url);
        $('cmsUploadStatus').textContent = 'Photo uploaded. Add alternative text and confirm publication permission.';
      } catch (e) {
        error(e.message);
        if (active()) $('cmsUploadStatus').textContent = 'Upload failed.';
      } finally {
        busy = false;
        if (active()) {
          $('cmsUpload').value = '';
          refresh();
        }
      }
    });
    $('cmsDraftPreview').addEventListener('click', () => { previewMode = 'draft'; showPreview(); });
    $('cmsPublishedPreview').addEventListener('click', () => { previewMode = 'published'; showPreview(); });
    function device(mobile) {
      $('cmsPreview').classList.toggle('cms-preview-mobile', mobile);
      $('cmsMobile').setAttribute('aria-pressed', String(mobile));
      $('cmsDesktop').setAttribute('aria-pressed', String(!mobile));
    }
    $('cmsDesktop').addEventListener('click', () => device(false));
    $('cmsMobile').addEventListener('click', () => device(true));
    $('cmsDiscard').addEventListener('click', async () => {
      if (!await askConfirm('Discard unsaved changes?', 'Your last saved draft will be restored. The live homepage will not change.', 'Discard') || !active()) return;
      pending = normalized(saved);
      syncControls();
      previewMode = 'draft';
      error('');
      refresh();
    });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (busy || !active()) return;
      capture();
      if (pending.hero_image && (!validPhoto(pending.hero_image) || !pending.hero_alt.trim() || !pending.image_consent_confirmed)) {
        error('Choose a local image, enter alternative text and confirm publication permission before saving.');
        return;
      }
      if (textFields.some(key => /[<>]/.test(pending[key]))) {
        error('Use plain text; angle brackets and HTML are not supported.');
        return;
      }
      busy = true; error(''); refresh();
      try {
        const submitted = normalized(pending);
        const result = await api(endpoint, { method: 'PATCH', body: submitted });
        if (pendingUser === userKey) {
          const unchanged = JSON.stringify(submitted) === JSON.stringify(pending);
          saved = normalized(result.draft || submitted);
          if (unchanged) pending = normalized(saved);
        }
        if (active()) {
          syncControls();
          notice('Private homepage draft saved.');
        }
      } catch (e) { error(e.message); }
      finally { busy = false; refresh(); }
    });
    async function publishOrRestore(version) {
      if (busy) return;
      const restore = Boolean(version);
      const message = restore
        ? 'This will publish the selected historical version and replace the saved draft' + (isDirty() ? ' and unsaved changes' : '') + '.'
        : 'This will make the saved draft visible to visitors on the public homepage.';
      if (!await askConfirm(restore ? 'Restore this version?' : 'Publish homepage?', message, restore ? 'Restore & publish' : 'Publish') || !active()) return;
      if (!restore && isDirty()) { error('Save unsaved edits before publishing.'); return; }
      const beforePublish = JSON.stringify(pending);
      busy = true; error(''); refresh();
      try {
        await api(endpoint + (restore ? '/rollback' : '/publish'), { method: 'POST', body: restore ? { id: version.id, confirm: true } : { confirm: true } });
        if (pendingUser === userKey && JSON.stringify(pending) === beforePublish) leaveCms(true);
        if (active()) {
          notice(restore ? 'Homepage version restored.' : 'Homepage published.');
          await cms();
        }
      } catch (e) { error(e.message); }
      finally { busy = false; refresh(); }
    }
    $('cmsPublish').addEventListener('click', () => publishOrRestore(null));
    $('cmsHistory').addEventListener('click', event => {
      const button = event.target.closest('[data-cms-version], [data-cms-restore]');
      if (!button || busy) return;
      const version = history.find(item => String(item.id) === (button.dataset.cmsVersion || button.dataset.cmsRestore));
      if (!version) return;
      if (button.dataset.cmsRestore) publishOrRestore(version);
      else {
        selectedVersion = version;
        previewMode = 'history';
        showPreview();
        $('cmsPreview').scrollIntoView({ block: 'nearest' });
      }
    });
    refresh();
  } catch (error) {
    if (request === state.request && $('cmsEditor')) $('cmsEditor').innerHTML = `<div class="notice error" role="alert">${h(error.message)}</div><button class="button secondary" data-action="refresh" type="button">Retry homepage editor</button>`;
  }
}

export async function cms() {
  const request = ++state.request;
  const admin = state.user?.role === 'admin';
  $('content').innerHTML = heading('Website CMS', 'Manage homepage sections and public website content.', '<a class="button secondary" href="/" target="_blank" rel="noopener">Open public website</a>') +
    (admin ? '<section id="cmsEditor" aria-label="Homepage editor"><div class="loading">Loading homepage drafts…</div></section>' : '') +
    (canRead('programs') ? '<section class="panel cms-program-rollup" id="cmsProgramRollup"><p>Loading program activity…</p></section>' : '') +
    links();
  const tasks = [programRollup(request)];
  if (admin) tasks.push(renderEditor(request));
  await Promise.all(tasks);
}

