-- 003_seed_defaults.sql — Baseline settings and 5 core NGO focus areas.

INSERT INTO settings (id, name, tagline, instagramUrl, instagramReelUrl, donationsEnabled)
VALUES (
  'main',
  'Jeevni Parivar Foundation',
  'Jaha Jeevan, Wahan Jeevni.',
  'https://www.instagram.com/jeevniparivarfoundation/reels/',
  'https://www.instagram.com/reel/DeZTzViyuI8/',
  0
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO programs (slug, title, summary, body, published)
VALUES
  ('animal-welfare', 'Animal Welfare', 'Care and compassion for animals.', 'Approved activity details will be added when available.', 1),
  ('women-empowerment', 'Women Empowerment', 'Dignity and opportunities for women.', 'Approved activity details will be added when available.', 1),
  ('skill-development', 'Skill Development', 'Practical learning and growth.', 'Approved activity details will be added when available.', 1),
  ('sports-development', 'Sports Development', 'Participation, fitness and teamwork.', 'Approved activity details will be added when available.', 1),
  ('environment-cleanliness', 'Environment & Cleanliness', 'Plantation, environmental protection and cleaner surroundings.', 'Approved activity details will be added when available.', 1)
ON CONFLICT (slug) DO NOTHING;
