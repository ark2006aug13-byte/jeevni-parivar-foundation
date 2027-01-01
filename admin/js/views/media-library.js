import { state } from '../state.js';
import { api, uploadMultipart } from '../api.js';
import { canPublish, canWrite, canWriteRecord } from '../rbac.js';
import { $, h, heading, loading, errorView, icon } from '../utils.js';
import { notice } from '../components/toast.js';

const localImage = /^\/uploads\/[a-f0-9-]+\.(?:png|jpg|gif|webp)$/;
const localVideo = /^\/uploads\/[a-f0-9-]+\.(?:mp4|webm)$/;
const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm']);
const pageSize = 24;
let generation = 0;

export function leaveMediaLibrary() {
  generation++;
  const dialog = $('mediaDetail');
  if (dialog?.open) dialog.close();
  dialog?.remove();
}

function titleFromFile(name) {
  return name.replace(/\.[^.]+$/, '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/[_-]+/g, ' ').trim().slice(0, 180) || 'New media';
}

function imageAccessible(row) {
  return row.published || ['admin', 'editor', 'reviewer'].includes(state.user?.role);
}

function preview(row, large = false) {
  if (imageAccessible(row) && row.type === 'image' && localImage.test(row.url)) {
    return '<img src="' + h(row.url) + '" alt="' + h(row.alt || row.title) + '" loading="lazy" decoding="async">';
  }
  if (large && imageAccessible(row) && row.type === 'video' && localVideo.test(row.url)) {
    return '<video src="' + h(row.url) + '" controls preload="metadata" playsinline></video>';
  }
  return '<span class="ml-placeholder">' + icon('media') + '<span>' + (row.type === 'video' ? 'Video' : 'Preview unavailable') + '</span></span>';
}

function programOptions(programs, selected = '') {
  return programs.map(p => '<option value="' + h(p.id) + '"' + (String(p.id) === String(selected) ? ' selected' : '') + '>' + h(p.title) + '</option>').join('');
}

function card(row, programs) {
  const program = programs.find(p => String(p.id) === String(row.program_id));
  return '<article class="ml-card">' +
    '<button class="ml-thumb" data-media-id="' + h(row.id) + '" aria-label="Open ' + h(row.title) + '">' + preview(row) + '</button>' +
    '<div class="ml-card-info"><div class="ml-card-status"><span class="ml-status' + (row.published ? ' ml-published' : '') + '">' + (row.published ? 'Published' : 'Draft') + '</span><small>' + h(row.type) + '</small></div>' +
    '<h3>' + h(row.title) + '</h3><p>' + h(program?.title || 'No program') + '</p>' +
    '<div class="ml-card-footer"><span class="ml-consent">' + (row.consent_confirmed && row.alt?.trim() ? 'Consent & caption recorded' : 'Review needed') + '</span><button class="button subtle" data-media-id="' + h(row.id) + '">' + (canWriteRecord('media', row) ? 'Review' : 'View') + '</button></div></div></article>';
}

export async function mediaLibrary() {
  leaveMediaLibrary();
  const token = generation;
  const request = ++state.request;
  const signedInUser = state.user;
  state.page = 1;
  state.total = 0;
  state.items = [];
  const current = () => token === generation && request === state.request && state.route === 'media' && !!state.user;
  loading('Loading media library.');
  try {
    const data = await api('/api/admin/programs?limit=500');
    if (!current()) return;
    const programs = data.items || [];
    $('content').innerHTML =
      heading('Media library', 'Organize approved photos and videos, prepare private drafts, and review media before publishing.',
        '<a class="button secondary" href="#media?view=table">Table view</a><button class="button subtle" data-action="refresh">Refresh</button>') +
      '<section class="ml-root">' +
      (canWrite('media') ? '<div class="panel ml-upload"><div class="ml-upload-copy"><h2>Add media</h2><p>Upload one or more files. New records stay private until reviewed and published separately.</p><label for="mlUploadProgram">Assign uploaded files to a program (optional)</label><select id="mlUploadProgram"><option value="">No program</option>' + programOptions(programs) + '</select></div><div class="ml-drop" id="mlDrop"><span class="ml-upload-icon">' + icon('media') + '</span><strong>Drop photos or videos here</strong><p>JPEG, PNG, WebP, GIF, MP4, WebM · 16 MB per file</p><label class="button primary ml-file-label" for="mlFiles">Choose files</label><input id="mlFiles" class="ml-input-file" type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm" multiple></div><p class="ml-upload-report" id="mlUploadReport" role="status" aria-live="polite"></p></div>' : '<p class="notice">Read-only access. Private file previews may be unavailable for your role.</p>') +
      '<div class="panel ml-browse"><form id="mlFilters" class="ml-filters"><div><label for="search">Search title or caption</label><input id="search" type="search" name="search" placeholder="Search media"></div><div><label for="mlProgram">Program</label><select id="mlProgram" name="program"><option value="">All programs</option>' + programOptions(programs) + '</select></div><div><label for="mlVisibility">Visibility</label><select id="mlVisibility" name="visibility"><option value="">All visibility</option><option value="0">Draft</option><option value="1">Published</option></select></div><button class="button primary" type="submit">Apply filters</button></form><div class="ml-count" id="mlCount" role="status" aria-live="polite"></div><div class="ml-grid" id="mlGrid"></div><div class="ml-pages"><button type="button" id="mlPrev" class="button secondary">Previous</button><span id="mlPage"></span><button type="button" id="mlNext" class="button secondary">Next</button></div></div></section>' +
      '<dialog id="mediaDetail" class="ml-dialog" aria-labelledby="mlDetailTitle"></dialog>';

    let sequence = 0;
    let page = 1;
    let total = 0;
    let rows = [];
    let batchBusy = false;
    let filters = {};
    const form = $('mlFilters');
    async function fetchPage() {
      const seq = ++sequence;
      const params = new URLSearchParams({limit: String(pageSize), offset: String((page - 1) * pageSize)});
      if (filters.search) params.set('q', filters.search);
      if (filters.program) params.set('program_id', filters.program);
      if (filters.visibility !== undefined && filters.visibility !== '') params.set('published', filters.visibility);
      $('mlGrid').innerHTML = '<div class="ml-empty">Loading media...</div>';
      $('mlPrev').disabled = $('mlNext').disabled = true;
      $('mlCount').textContent = '';
      try {
        const response = await api('/api/admin/media?' + params);
        if (!current() || seq !== sequence) return;
        rows = response.items || [];
        total = Number(response.total ?? rows.length);
        if (!rows.length && page > 1) {
          page = Math.max(1, Math.ceil(total / pageSize));
          return fetchPage();
        }
        $('mlCount').textContent = total + ' media record' + (total === 1 ? '' : 's');
        $('mlGrid').innerHTML = rows.length ? rows.map(row => card(row, programs)).join('') :
          '<div class="ml-empty"><h3>No media found</h3><p>Try changing your filters or add an approved file as a draft.</p></div>';
        $('mlPage').textContent = 'Page ' + page + ' of ' + Math.max(1, Math.ceil(total / pageSize));
        $('mlPrev').disabled = page <= 1;
        $('mlNext').disabled = page >= Math.max(1, Math.ceil(total / pageSize));
      } catch (error) {
        if (current() && seq === sequence) {
          $('mlCount').textContent = error.message;
          $('mlGrid').innerHTML = '<div class="ml-empty">Media could not be loaded. Apply filters or refresh to try again.</div>';
        }
      }
    }
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      filters = Object.fromEntries(new FormData(form));
      filters.search = filters.search.trim();
      page = 1;
      fetchPage();
    });
    $('mlPrev').addEventListener('click', () => { if (page > 1) { page--; fetchPage(); } });
    $('mlNext').addEventListener('click', () => { if (page < Math.ceil(total / pageSize)) { page++; fetchPage(); } });
    $('mlGrid').addEventListener('click', async (event) => {
      const button = event.target.closest('[data-media-id]');
      if (!button) return;
      const row = rows.find(x => String(x.id) === button.dataset.mediaId);
      if (row) detailDialog(row, programs, current, fetchPage);
    });

    async function addFiles(list) {
      if (!current() || batchBusy || !canWrite('media')) return;
      const files = Array.from(list);
      if (!files.length) return;
      if (files.length > 20) {
        $('mlUploadReport').textContent = 'Choose up to 20 files per batch.';
        return;
      }
      batchBusy = true;
      const report = $('mlUploadReport');
      const picker = $('mlFiles');
      const program = $('mlUploadProgram');
      const programId = program.value;
      picker.disabled = program.disabled = true;
      $('mlDrop').setAttribute('aria-busy', 'true');
      let success = 0;
      const failed = [];
      try {
        for (const [i, file] of files.entries()) {
          if (!current()) break;
          report.textContent = 'Preparing file ' + (i + 1) + ' of ' + files.length + ': ' + file.name;
          let uploaded;
          try {
            if (!allowedTypes.has(file.type) || file.size === 0 || file.size > 16 * 1024 * 1024) throw new Error('Unsupported file type or size.');
            uploaded = await uploadMultipart(file);
            // Finish an already-started record creation when the session remains valid; never publish.
            if (state.user !== signedInUser) break;
            await api('/api/admin/media', {method: 'POST', body: {
              title: titleFromFile(file.name), url: uploaded.url,
              type: uploaded.type?.startsWith('video/') || file.type.startsWith('video/') ? 'video' : 'image',
              program_id: programId, alt: '', consent_confirmed: false, published: false
            }});
            success++;
          } catch (error) {
            failed.push(file.name + ': ' + error.message + (uploaded ? ' (private upload saved; record creation failed)' : ''));
          }
        }
      } finally {
        batchBusy = false;
        if (current()) {
          picker.disabled = program.disabled = false;
          picker.value = '';
          $('mlDrop').removeAttribute('aria-busy');
          report.textContent = success + ' private draft' + (success === 1 ? '' : 's') + ' created. ' +
            (failed.length ? failed.length + ' failed. ' + failed.join(' • ') : 'Review consent and captions before publishing.');
          if (success) {
            page = 1;
            filters = {};
            form.reset();
            await fetchPage();
          }
        }
      }
    }

    if ($('mlFiles')) {
      $('mlFiles').addEventListener('change', event => addFiles(event.target.files));
      const drop = $('mlDrop');
      for (const type of ['dragenter', 'dragover']) drop.addEventListener(type, event => {
        if (event.dataTransfer?.types.includes('Files')) {
          event.preventDefault();
          drop.classList.add('ml-drag');
        }
      });
      drop.addEventListener('dragleave', event => {
        if (!drop.contains(event.relatedTarget)) drop.classList.remove('ml-drag');
      });
      drop.addEventListener('drop', event => {
        event.preventDefault();
        drop.classList.remove('ml-drag');
        addFiles(event.dataTransfer.files);
      });
    }
    await fetchPage();
  } catch (error) {
    if (current()) errorView(error.message);
  }
}

function detailDialog(row, programs, current, onSaved) {
  const dialog = $('mediaDetail');
  if (!dialog || !current()) return;
  const editable = canWriteRecord('media', row);
  const canCrop = canWrite('media') && imageAccessible(row) && row.type === 'image' && localImage.test(row.url) && !row.url.endsWith('.gif');
  let busy = false;
  const render = () => {
    dialog.innerHTML = '<div class="dialog-head"><div><h2 id="mlDetailTitle">' + h(row.title) + '</h2><p>' + (row.published ? 'Published' : 'Private draft') + '</p></div><button class="icon-button" type="button" data-ml-close aria-label="Close media detail">x</button></div>' +
      '<div class="ml-detail-body"><div class="ml-detail-preview">' + preview(row, true) + (canCrop ? '<button class="button secondary" id="mlCropOpen" type="button">Create cropped copy</button>' : '') + '</div>' +
      '<form id="mlEdit" class="ml-edit"><fieldset ' + (editable ? '' : 'disabled') + '><label for="mlTitle">Title</label><input id="mlTitle" name="title" value="' + h(row.title) + '" required maxlength="500"><label for="mlCaption">Alternative text / caption</label><textarea id="mlCaption" name="alt" maxlength="500" rows="4">' + h(row.alt) + '</textarea><label for="mlEditProgram">Program</label><select id="mlEditProgram" name="program_id"><option value="">No program</option>' + programOptions(programs, row.program_id) + '</select><label class="ml-check"><input type="checkbox" name="consent_confirmed" ' + (row.consent_confirmed ? 'checked' : '') + '> I confirm that publication consent and media rights have been reviewed.</label></fieldset>' +
      (editable ? '<p class="ml-help">Publishing requires a caption and confirmed consent. Drafts are not displayed in the public gallery.</p><div class="ml-edit-actions"><button class="button secondary" type="submit" value="draft">' + (row.published ? 'Unpublish and save draft' : 'Save draft') + '</button>' + (canPublish() ? '<button class="button primary" type="submit" value="publish">' + (row.published ? 'Save published changes' : 'Publish media') + '</button>' : '') + '</div>' : '') + '<p role="alert" id="mlDetailError" class="form-error"></p></form></div>';
    dialog.querySelector('[data-ml-close]').addEventListener('click', () => { if (!busy) dialog.close(); });
    $('mlEdit').addEventListener('submit', async event => {
      event.preventDefault();
      if (busy || !editable || !current()) return;
      const form = event.currentTarget;
      const publish = event.submitter?.value === 'publish';
      if (publish && !canPublish()) return;
      const payload = Object.fromEntries(new FormData(form));
      payload.consent_confirmed = form.elements.consent_confirmed.checked;
      payload.title = payload.title.trim();
      payload.alt = payload.alt.trim();
      payload.published = publish;
      if (publish && (!payload.alt || !payload.consent_confirmed || !row.url)) {
        $('mlDetailError').textContent = 'Add a descriptive caption and confirm consent before publishing.';
        return;
      }
      busy = true;
      for (const button of dialog.querySelectorAll('button')) button.disabled = true;
      try {
        await api('/api/admin/media/' + encodeURIComponent(row.id), {method: 'PATCH', body: payload});
        if (current()) {
          dialog.close();
          notice(publish ? 'Media published.' : 'Private draft saved.');
          await onSaved();
        }
      } catch (error) {
        if (current()) $('mlDetailError').textContent = error.message;
      } finally {
        busy = false;
        for (const button of dialog.querySelectorAll('button')) button.disabled = false;
      }
    });
    $('mlCropOpen')?.addEventListener('click', () => cropDialog(row, dialog, current, onSaved, render));
  };
  dialog.oncancel = event => { if (busy || dialog.dataset.cropBusy === 'true') event.preventDefault(); };
  dialog.onclose = () => { dialog.querySelectorAll('video').forEach(video => video.pause()); };
  render();
  if (!dialog.open) dialog.showModal();
}

function cropDialog(row, dialog, current, onSaved, back) {
  const signedInUser = state.user;
  dialog.innerHTML = '<div class="dialog-head"><div><h2 id="mlDetailTitle">Create cropped copy</h2><p>Original media is retained. The new image will be a separate private draft.</p></div><button type="button" id="mlCropBack" class="button subtle">Back</button></div><div class="ml-crop-body"><div class="ml-crop-stage"><canvas id="mlCropCanvas" aria-label="Cropped preview"></canvas><p id="mlCropSize" role="status"></p></div><div class="ml-crop-controls"><label for="mlAspect">Aspect ratio</label><select id="mlAspect"><option value="1">Square 1:1</option><option value="1.5">Landscape 3:2</option><option value="1.7777777778">Wide 16:9</option><option value="0.8">Portrait 4:5</option><option value="original">Original</option></select><label for="mlZoom">Zoom</label><input id="mlZoom" type="range" min="1" max="4" step="0.05" value="1"><label for="mlPanX">Horizontal position</label><input id="mlPanX" type="range" min="0" max="100" value="50"><label for="mlPanY">Vertical position</label><input id="mlPanY" type="range" min="0" max="100" value="50"><p class="ml-help">Copies are JPEG, up to 1920 px. Transparent areas become white. GIF animation is not supported.</p><button id="mlCropSave" class="button primary" disabled>Create private cropped copy</button><p role="alert" id="mlCropError" class="form-error"></p></div></div>';
  const stage = $('mlCropCanvas');
  const image = new Image();
  const save = $('mlCropSave');
  let ready = false;
  let busy = false;
  $('mlCropBack').addEventListener('click', () => { if (!busy) back(); });
  function draw() {
    if (!ready || !current() || !dialog.open || !$('mlCropCanvas')) return;
    const ratio = $('mlAspect').value === 'original' ? image.naturalWidth / image.naturalHeight : Number($('mlAspect').value);
    const zoom = Number($('mlZoom').value);
    let width = Math.min(image.naturalWidth, image.naturalHeight * ratio) / zoom;
    let height = width / ratio;
    const x = (image.naturalWidth - width) * Number($('mlPanX').value) / 100;
    const y = (image.naturalHeight - height) * Number($('mlPanY').value) / 100;
    const scale = Math.min(1, 1920 / Math.max(width, height));
    stage.width = Math.max(1, Math.round(width * scale));
    stage.height = Math.max(1, Math.round(height * scale));
    const ctx = stage.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, stage.width, stage.height);
    ctx.drawImage(image, x, y, width, height, 0, 0, stage.width, stage.height);
    $('mlCropSize').textContent = stage.width + ' × ' + stage.height + ' px';
    save.disabled = busy;
  }
  image.onload = () => {
    if (!current() || !dialog.open || $('mlCropCanvas') !== stage) return;
    if (image.naturalWidth * image.naturalHeight > 40000000) {
      $('mlCropError').textContent = 'Image is too large to crop safely in the browser.';
      return;
    }
    ready = true; draw();
  };
  image.onerror = () => { if (current() && $('mlCropError')) $('mlCropError').textContent = 'Original photo could not be loaded.'; };
  image.src = row.url;
  for (const id of ['mlAspect','mlZoom','mlPanX','mlPanY']) $(id).addEventListener('input', draw);
  save.addEventListener('click', async () => {
    if (busy || !ready || !current()) return;
    busy = true;
    dialog.dataset.cropBusy = 'true';
    save.disabled = $('mlCropBack').disabled = true;
    try {
      const blob = await new Promise(resolve => stage.toBlob(resolve, 'image/jpeg', 0.92));
      if (!blob) throw new Error('The browser could not create a cropped image.');
      if (!current()) return;
      const name = (row.title || 'media').replace(/[^a-z0-9]+/gi, '-').slice(0, 80) + '-crop.jpg';
      const uploaded = await uploadMultipart(new File([blob], name, {type: 'image/jpeg'}));
      if (state.user !== signedInUser) return;
      await api('/api/admin/media', {method: 'POST', body: {
        title: (row.title || 'Media').slice(0, 450) + ' (cropped copy)',
        url: uploaded.url, type: 'image', program_id: row.program_id || '',
        alt: '', consent_confirmed: false, published: false
      }});
      if (current()) {
        dialog.close();
        notice('Private cropped copy created. Original retained.');
        await onSaved();
      }
    } catch (error) {
      if (current() && $('mlCropError')) $('mlCropError').textContent = error.message;
    } finally {
      busy = false;
      delete dialog.dataset.cropBusy;
      if ($('mlCropBack')) $('mlCropBack').disabled = false;
      save.disabled = false;
    }
  });
}
