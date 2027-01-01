import { randomUUID } from 'node:crypto';
import { basename } from 'node:path';
import { audit, getOne, isPg, qAll, qGet, qRun, trans, uploadExists } from '../../../db.mjs';
import { body, fail, json } from '../utils/http.mjs';
import { requireUser } from '../middleware/auth.mjs';
import { str } from '../validators/content.mjs';

const imagePath = /^\/uploads\/[a-f0-9-]+\.(?:png|jpg|gif|webp)$/;
const imageTypes = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
const fieldSpecs = {
  title_prefix: ['Title', 120, true],
  title_accent: ['Title accent', 120, false],
  description: ['Description', 600, true],
  tagline: ['Tagline', 160, false],
  hero_image: ['Hero image', 200, false],
  hero_alt: ['Image alternative text', 240, false],
  mission: ['Mission', 3000, false]
};
const keys = [...Object.keys(fieldSpecs), 'image_consent_confirmed'];

async function existingImage(path) {
  if (!imagePath.test(path)) return false;
  const id = basename(path);
  const record = await qGet('SELECT mime FROM uploads WHERE id=?', id);
  return !!record && imageTypes.includes(record.mime) && (await uploadExists(id));
}

async function initialDraft() {
  const settings = await getOne('settings', 'main');
  const image = settings?.hero_image || '';
  const selectable = (await existingImage(image)) && !(await qGet('SELECT 1 AS ok FROM rescue_cases WHERE image_url=?', image));
  return {
    title_prefix: 'Together, we create',
    title_accent: 'a better tomorrow.',
    description:
      'Compassion, opportunity and community action across animal welfare, women empowerment, skill development, sports and the environment.',
    tagline: settings?.tagline || '',
    hero_image: selectable ? image : '',
    hero_alt: selectable ? settings?.hero_alt || '' : '',
    mission: settings?.mission || '',
    image_consent_confirmed: false
  };
}

async function validateHomepage(input) {
  if (!input || typeof input !== 'object' || Object.keys(input).length !== keys.length || keys.some((key) => !Object.hasOwn(input, key))) {
    fail(400, 'Provide all homepage draft fields.');
  }
  const out = {};
  for (const [k, [label, max, required]] of Object.entries(fieldSpecs)) {
    if (typeof input[k] !== 'string') fail(400, `${label} must be text.`);
    out[k] = str(input[k], label, max, required);
    if (/[<>]/.test(out[k])) fail(400, `${label} must be plain text.`);
  }
  if (typeof input.image_consent_confirmed !== 'boolean') fail(400, 'Image consent must be true or false.');
  out.image_consent_confirmed = input.image_consent_confirmed;
  if (out.hero_image) {
    if (!(await existingImage(out.hero_image))) fail(400, 'Choose an existing uploaded image (JPEG, PNG, WebP or GIF).');
    if (await qGet('SELECT 1 AS ok FROM rescue_cases WHERE image_url=?', out.hero_image)) {
      fail(400, 'Private rescue images cannot be used in the homepage editor.');
    }
    if (!out.hero_alt || !out.image_consent_confirmed) {
      fail(400, 'Add alternative text and confirm permission to publish the selected image.');
    }
  } else {
    out.hero_alt = '';
    out.image_consent_confirmed = false;
  }
  return out;
}

async function stateRecord() {
  return qGet("SELECT draft_json,published_revision_id FROM homepage_state WHERE id='main'");
}

async function draft() {
  const row = await stateRecord();
  return row.draft_json ? JSON.parse(row.draft_json) : initialDraft();
}

export async function publishedHomepage() {
  const row = await qGet('SELECT r.content_json FROM homepage_state s JOIN homepage_revisions r ON r.id=s.published_revision_id WHERE s.id=?', 'main');
  return row ? JSON.parse(row.content_json) : null;
}

export async function homepageReferencesUpload(uploadPath, publishedOnly = false) {
  if (publishedOnly) {
    const sql = isPg()
      ? `SELECT 1 AS ok FROM homepage_state s JOIN homepage_revisions r ON r.id=s.published_revision_id
         WHERE s.id='main' AND (r.content_json::jsonb ->> 'hero_image')=? AND (r.content_json::jsonb ->> 'image_consent_confirmed')='true'`
      : `SELECT 1 AS ok FROM homepage_state s JOIN homepage_revisions r ON r.id=s.published_revision_id
         WHERE s.id='main' AND json_extract(r.content_json,'$.hero_image')=? AND json_extract(r.content_json,'$.image_consent_confirmed')=1`;
    return Boolean(await qGet(sql, uploadPath));
  }
  const sql = isPg()
    ? `SELECT 1 AS ok FROM homepage_state WHERE (draft_json::jsonb ->> 'hero_image')=?
       UNION ALL SELECT 1 AS ok FROM homepage_revisions WHERE (content_json::jsonb ->> 'hero_image')=? LIMIT 1`
    : `SELECT 1 AS ok FROM homepage_state WHERE json_extract(draft_json,'$.hero_image')=?
       UNION ALL SELECT 1 AS ok FROM homepage_revisions WHERE json_extract(content_json,'$.hero_image')=? LIMIT 1`;
  return Boolean(await qGet(sql, uploadPath, uploadPath));
}

async function adminHomepage() {
  const row = await stateRecord();
  const historyRows = await qAll(
    `SELECT id,created_at,content_json FROM homepage_revisions ORDER BY ${isPg() ? 'created_at DESC, id DESC' : 'rowid DESC'}`
  );
  return {
    draft: await draft(),
    published: await publishedHomepage(),
    published_revision_id: row.published_revision_id,
    history: historyRows.map(({ id, created_at, content_json }) => ({ id, created_at, content: JSON.parse(content_json) }))
  };
}

async function publish(content, user, action) {
  const id = randomUUID();
  const value = JSON.stringify(await validateHomepage(content));
  await qRun('INSERT INTO homepage_revisions(id,content_json) VALUES(?,?)', id, value);
  await qRun("UPDATE homepage_state SET draft_json=?,published_revision_id=? WHERE id='main'", value, id);
  await audit(user, action, 'homepage', id);
}

export async function handleHomepageRoutes(req, res, path, method) {
  const user = await requireUser(req);
  if (user.role !== 'admin') fail(403, 'Administrator access required.');
  if (path === '/api/admin/homepage') {
    if (method === 'GET') return json(res, 200, await adminHomepage());
    if (method === 'PATCH') {
      const content = await validateHomepage(await body(req));
      await trans(async () => {
        await qRun("UPDATE homepage_state SET draft_json=? WHERE id='main'", JSON.stringify(content));
        await audit(user, 'save_draft', 'homepage', 'main');
      });
      return json(res, 200, await adminHomepage());
    }
    fail(405, 'Method not allowed.');
  }
  if (method !== 'POST') fail(405, 'Method not allowed.');
  const input = await body(req);
  const rollback = path === '/api/admin/homepage/rollback';
  if (input.confirm !== true || Object.keys(input).length !== (rollback ? 2 : 1) || (rollback && typeof input.id !== 'string')) {
    fail(400, 'Explicit publication confirmation is required.');
  }
  await trans(async () => {
    if (rollback) {
      const revision = await qGet('SELECT content_json FROM homepage_revisions WHERE id=?', input.id);
      if (!revision) fail(404, 'Homepage revision not found.');
      await publish(JSON.parse(revision.content_json), user, 'rollback');
    } else {
      if (!(await stateRecord()).draft_json) fail(409, 'Save the homepage draft before publishing.');
      await publish(await draft(), user, 'publish');
    }
  });
  return json(res, 200, await adminHomepage());
}
