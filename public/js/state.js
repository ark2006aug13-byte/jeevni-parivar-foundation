/**
 * Shared client-side state and static foundation configuration.
 */

export const basePrograms = [
  {
    id: 'animal-welfare',
    slug: 'animal-welfare',
    title: 'Animal Welfare',
    summary: 'Compassion and care for animals.',
    body: 'Animal welfare is one of Jeevni Parivar Foundation’s focus areas.'
  },
  {
    id: 'women-empowerment',
    slug: 'women-empowerment',
    title: 'Women Empowerment',
    summary: 'Dignity, independence and opportunity.',
    body: 'Women empowerment is one of Jeevni Parivar Foundation’s focus areas.'
  },
  {
    id: 'skill-development',
    slug: 'skill-development',
    title: 'Skill Development',
    summary: 'Practical learning and new opportunities.',
    body: 'Skill development is one of Jeevni Parivar Foundation’s focus areas.'
  },
  {
    id: 'sports-development',
    slug: 'sports-development',
    title: 'Sports Development',
    summary: 'Participation, fitness and teamwork.',
    body: 'Sports development is one of Jeevni Parivar Foundation’s focus areas.'
  },
  {
    id: 'environment-cleanliness',
    slug: 'environment-cleanliness',
    title: 'Environment & Cleanliness',
    summary: 'Plantation, sustainability and cleaner spaces.',
    body: 'Plantation, environmental awareness and cleanliness are part of this focus area.'
  }
];

export const roles = {
  volunteer: {
    title: 'Volunteer',
    heading: 'Give your time.',
    description: 'Take part in community initiatives and contribute your skills and time.',
    icon: '↗',
    button: 'Apply as a volunteer'
  },
  member: {
    title: 'Membership',
    heading: 'Join the JPF family.',
    description: 'Be part of a community working towards shared social goals.',
    icon: '+',
    button: 'Apply for membership'
  },
  mentor: {
    title: 'Mentor',
    heading: 'Share your expertise.',
    description: 'Offer guidance, practical knowledge and support to others.',
    icon: '✦',
    button: 'Apply as a mentor'
  }
};

export const listKeys = [
  'programs',
  'projects',
  'events',
  'media',
  'stories',
  'metrics',
  'documents',
  'team',
  'policies',
  'campaigns',
  'rescue_cases'
];

export const defaultSettings = {
  name: 'Jeevni Parivar Foundation',
  tagline: 'Jaha Jeevan, Wahan Jeevni.',
  mission: '',
  vision: '',
  email: '',
  phone: '',
  address: '',
  donationsEnabled: false,
  instagramUrl: 'https://www.instagram.com/jeevniparivarfoundation/reels/',
  instagramReelUrl: 'https://www.instagram.com/reel/DeZTzViyuI8/'
};

export const programColors = ['#405b43', '#5b5546', '#38584c', '#4b603d', '#31563b'];

export const programConcepts = {
  'animal-welfare': ['animal-welfare.jpg', 'A volunteer offering water to a street dog'],
  'women-empowerment': ['women-empowerment.jpg', 'Women learning sewing skills together'],
  'skill-development': ['skill-development.jpg', 'Young adults practicing electronics skills'],
  'sports-development': ['sports-development.jpg', 'Young adults training on a football field'],
  'environment-cleanliness': ['environment-cleanliness.jpg', 'Volunteers planting a tree and cleaning a green space']
};

export const enquiryTypes = [
  ['general', 'General enquiry'],
  ['volunteer', 'Volunteering'],
  ['member', 'Membership'],
  ['mentor', 'Mentoring'],
  ['csr', 'CSR & partnership'],
  ['project', 'Project information'],
  ['donation', 'Donation enquiries']
];

export const state = {
  data: {
    settings: { ...defaultSettings },
    programs: basePrograms.map((p) => ({ ...p, local: true })),
    projects: [],
    events: [],
    featuredEvent: null,
    homepage: null,
    media: [],
    stories: [],
    metrics: [],
    documents: [],
    team: [],
    policies: [],
    campaigns: [],
    rescue_cases: []
  },
  connected: false,
  loadFinished: false,
  lastFocus: null,
  searchCache: null
};

export function resetSearchCache() {
  state.searchCache = null;
}
