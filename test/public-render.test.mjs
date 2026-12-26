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
