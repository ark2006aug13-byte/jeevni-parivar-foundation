/**
 * Shared client-side workspace state.
 * Kept as a single mutable object so modules can read and update active view state consistently.
 */
export const state = {
  user: null,
  route: 'overview',
  items: [],
  total: 0,
  search: '',
  filterStatus: 'all',
  filterPriority: 'all',
  filterUrgency: 'all',
  filterEvent: 'all',
  filterPublished: 'all',
  filterProgram: 'all',
  rescueQueue: 'all',
  followUpQueue: 'all',
  sort: 'default',
  page: 1,
  pageSize: 12,
  request: 0,
  relations: {},
  badges: {},
  selected: new Set(),
  csrf: null
};
