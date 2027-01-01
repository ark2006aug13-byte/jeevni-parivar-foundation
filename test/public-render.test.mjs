import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Provide minimal browser globals before importing the modular public entrypoints.
globalThis.location = { origin: 'http://127.0.0.1:4173', hash: '#/' };

const {
  home,
  gallery,
  safeUrl,
  instagramUrl,
  programDetail,
  basePrograms,
  programImage,
  eventOpen,
  register,
  rescue,
  donate,
  state
} = await import('../public/site.js');

test('language redraw preserves in-memory drafts and receipts, including two forms on one page', async () => {
  const { changeLanguage } = await import('../public/js/main.js');
  function makeForm(kind) {
    const controls = ['contact','consent','program_id'].map((name,i) => ({
      name, type:['text','checkbox','select-one'][i], value:'', checked:false,
      getAttribute:()=>null
    }));
    controls.namedItem = name => controls.find(c => c.name === name);
    const form = {dataset:{form:kind},elements:controls};
    form.status = {replaceWith:node => {form.status=node}};
    form.querySelector = () => form.status;
    return form;
  }
  const kinds = ['application','event','enquiry','rescue','rescue-track'];
  let forms = kinds.map(makeForm);
  const main = {querySelectorAll:()=>forms};
  for (const f of forms) {
    f.elements[0].value=f.dataset.form;
    f.elements[1].checked=true;
    f.elements[2].value='choice';
  }
  const receipt = forms[3].status;
  const redraw = () => { forms=kinds.map(makeForm); };
  changeLanguage(main,redraw);
  for (const f of forms) {
    assert.equal(f.elements[0].value,f.dataset.form);
    assert.equal(f.elements[1].checked,true);
    assert.equal(f.elements[2].value,'choice');
  }
  assert.equal(forms[3].status,receipt);
  forms[0].elements[0].value='';
  changeLanguage(main,redraw);
  assert.equal(forms[0].elements[0].value,'');
});

test('homepage and gallery use external Instagram links, not video embeds or streams', () => {
  for (const html of [home(), gallery()]) {
    assert.match(html, /https:\/\/www\.instagram\.com\/jeevniparivarfoundation\/reels\//);
    assert.match(html, /https:\/\/www\.instagram\.com\/reel\/DeZTzViyuI8\//);
    assert.match(html, /target="_blank" rel="noopener noreferrer"/);
    assert.doesNotMatch(html, /<iframe\b|<video\b/);
  }
});

test('site rejects unsafe and non-Instagram external links', () => {
  for (const value of ['javascript:alert(1)', 'http://example.com/photo.jpg', 'https://user@example.com/photo.jpg']) {
    assert.equal(safeUrl(value), '');
  }
  assert.equal(instagramUrl('https://evil.example/reel/Abc/', 'reel'), '');
  assert.equal(
    instagramUrl('https://www.instagram.com/reel/DeZTzViyuI8/?utm_source=ig_web_copy_link', 'reel'),
    'https://www.instagram.com/reel/DeZTzViyuI8/'
  );
});

test('homepage features only eligible events and independently hides the action button', async () => {
  const { featuredEvent } = await import('../public/js/views/home.js');
  const event = { id:'test-feature', title:'Event <script>', summary:'A test event', location:'Delhi', image_url:'/uploads/test.jpg', image_alt:'Approved image', start_at:'2099-02-03T04:30:00Z', end_at:'2099-02-03T07:30:00Z', status_label:'Upcoming', cta_mode:'details' };
  const html = featuredEvent(event);
  assert.match(html,/Event &lt;script&gt;/);
  assert.match(html,/#\/events\/test-feature/);
  assert.match(html,/\/uploads\/test\.jpg/);
  assert.doesNotMatch(featuredEvent({...event,cta_mode:null}),/#\/events\/test-feature|#\/register\/test-feature/);
  assert.equal(featuredEvent({...event,enabled:false}),'');
  assert.equal(featuredEvent({...event,end_at:'2000-01-01T00:00:00Z'}),'');
  assert.equal(featuredEvent({...event,image_url:'javascript:alert(1)'}),'');
  assert.equal(featuredEvent(null),'');
});

test('published homepage CMS content overrides only homepage sections, with safe text and image fallback', () => {
  const prior=state.data.homepage;
  const priorSettings=state.data.settings;
  try {
    state.data.settings={...priorSettings,hero_image:'/uploads/old.jpg'};
    state.data.homepage={title_prefix:'New <headline>',title_accent:'today',description:'Published copy',tagline:'New tagline',mission:'New mission',hero_image:'/uploads/1234abcd.jpg',hero_alt:'Approved photo'};
    let html=home();
    assert.match(html,/New &lt;headline&gt;/);
    assert.match(html,/Published copy/);
    assert.match(html,/New mission/);
    assert.match(html,/\/uploads\/1234abcd\.jpg/);
    assert.doesNotMatch(html,/\/uploads\/old\.jpg/);
    state.data.homepage={...state.data.homepage,hero_image:'javascript:alert(1)'};
    html=home();
    assert.match(html,/\/public-hero\.jpg/);
    assert.doesNotMatch(html,/javascript:alert\(1\)/);
  } finally { state.data.homepage=prior; state.data.settings=priorSettings; }
});

test('all five program concepts use distinct local photographs and approved photos override them', () => {
  const homeHtml = home();
  for (const slug of ['animal-welfare', 'women-empowerment', 'skill-development', 'sports-development', 'environment-cleanliness']) {
    const file = new URL(`../public/media/${slug}.jpg`, import.meta.url);
    const bytes = readFileSync(file);
    assert.equal(bytes[0], 0xff);
    assert.equal(bytes[1], 0xd8);
    assert.ok(homeHtml.includes(`/media/${slug}.jpg`));
    const detail = programDetail(basePrograms.find(p => p.slug === slug));
    assert.ok(detail.includes(`/media/${slug}.jpg`));
    assert.match(detail, /Illustrative image/);
  }
  assert.match(homeHtml, /\/media\/community-volunteers\.jpg/);
  const approved = programImage({ ...basePrograms[0], image_url: 'https://example.com/approved.jpg' });
  assert.match(approved, /https:\/\/example\.com\/approved\.jpg/);
  assert.doesNotMatch(approved, /Illustrative image/);
});

test('concept hero is distinct from approved media, and user content is escaped', () => {
  const originalSettings = state.data.settings;
  try {
    const concept = home();
    assert.match(concept, /data-concept-image/);
    assert.match(concept, /Illustrative volunteer plantation photograph/);
    assert.match(concept, /\/public-hero\.jpg/);

    state.data.settings = {
      ...originalSettings,
      hero_image: '/uploads/approved.jpg',
      hero_alt: 'Approved <field> photo'
    };
    const approved = home();
    assert.match(approved, /src="\/uploads\/approved\.jpg"/);
    assert.match(approved, /Approved &lt;field&gt; photo/);
    assert.doesNotMatch(approved, /data-concept-image/);
  } finally {
    state.data.settings = originalSettings;
  }
});

test('closed events cannot use the public registration route', () => {
  assert.equal(eventOpen({ date: '2099-01-01', status: 'closed' }), false);
  assert.equal(eventOpen({ date: '2099-01-01', status: 'open' }), true);
  assert.match(register({ id: 'test', title: 'Test event', date: '2099-01-01', status: 'cancelled' }), /Registration closed/);
});

test('rescue and donate views render expected NGO workflows safely', () => {
  const rescueHtml = rescue();
  assert.match(rescueHtml, /data-form="rescue"/);
  const donateHtml = donate();
  assert.match(donateHtml, /Online donations are not enabled/);
  assert.match(donateHtml, /impactCalculator/);
});

test('rescue tracking is a separate private POST form and filters match operational statuses', () => {
  const html = rescue();
  const track = html.match(/<form[^>]+data-form="rescue-track"[^>]*>[\s\S]*?<\/form>/)?.[0];
  assert.ok(track);
  assert.match(track,/method="post"/);
  assert.match(track,/name="case_code"/);
  assert.match(track,/name="tracking_token" type="password"/);
  assert.match(track,/autocomplete="off"/);
  assert.match(html,/does not dispatch emergency help/i);
  assert.match(html,/href="#\/policies\/privacy"/);
  const options = html.match(/<select id="rescueStatusFilter">([\s\S]+?)<\/select>/)?.[1];
  assert.ok(options);
  assert.deepEqual([...options.matchAll(/value="([^"]+)"/g)].map(match => match[1]),
    ['all','reported','triaged','in_care','rescued','rehabilitated','released','closed','archived']);
});
