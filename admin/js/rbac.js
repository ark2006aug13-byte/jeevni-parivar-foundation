import { state } from './state.js';
import { CONFIG } from './config/collections.js';

export const contentEntities = [
  'programs',
  'projects',
  'events',
  'media',
  'stories',
  'metrics',
  'documents',
  'team',
  'policies'
];

export const operations = ['applications', 'enquiries', 'registrations'];

export const roleNames = {
  admin: 'Administrator',
  editor: 'Content editor',
  reviewer: 'Reviewer',
  coordinator: 'Operations coordinator',
  finance: 'Finance manager',
  analyst: 'Read-only analyst'
};

/**
 * Check if the current user can read a given workspace route/entity.
 * Mirrors backend `src/server/middleware/auth.mjs#can`.
 */
export function canRead(entity) {
  if (entity === 'overview') return true;
  const r = state.user?.role;
  if (!r) return false;
  if (r === 'admin') return true;
  if (['settings', 'users', 'audit'].includes(entity)) return false;

  if (contentEntities.includes(entity)) {
    if (['editor', 'reviewer', 'analyst'].includes(r)) return true;
    return r === 'coordinator' && ['programs', 'events'].includes(entity);
  }

  if (entity === 'campaigns') {
    return ['editor', 'reviewer', 'coordinator', 'finance', 'analyst'].includes(r);
  }

  if (entity === 'rescue_cases') {
    return ['coordinator', 'editor', 'reviewer'].includes(r);
  }

  if (operations.includes(entity)) {
    return r === 'coordinator';
  }

  if (entity === 'donations') {
    return r === 'finance';
  }

  return false;
}

/**
 * Check if the current user can create/update records in an entity.
 */
export function canWrite(entity) {
  const r = state.user?.role;
  if (!r || CONFIG[entity]?.readOnly) return false;
  if (r === 'admin') return true;
  if (['editor', 'reviewer'].includes(r)) {
    return contentEntities.includes(entity) || entity === 'campaigns' || entity === 'rescue_cases';
  }
  if (r === 'coordinator') {
    return operations.includes(entity) || entity === 'rescue_cases';
  }
  if (r === 'finance') {
    return entity === 'donations';
  }
  return false;
}

/**
 * Editors cannot modify already-published records; they require a reviewer or admin.
 */
export function canWriteRecord(entity, row) {
  if (!canWrite(entity)) return false;
  if (state.user?.role === 'editor' && row?.published) return false;
  return true;
}

export function canDelete(entity) {
  return state.user?.role === 'admin' && !CONFIG[entity]?.readOnly;
}

export function canPublish() {
  return ['admin', 'reviewer'].includes(state.user?.role);
}

export function canExport(entity) {
  return canRead(entity) && !CONFIG[entity]?.noExport && state.user?.role !== 'analyst';
}
