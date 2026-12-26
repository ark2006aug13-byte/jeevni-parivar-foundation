/**
 * Public frontend ES module entrypoint.
 * Bootstraps the application in browser environments and re-exports pure template/helper functions.
 */

import { initApp } from './js/main.js';

export * from './js/state.js';
export * from './js/utils.js';
export * from './js/i18n.js';
export * from './js/forms.js';
export * from './js/views/home.js';
export * from './js/views/programs.js';
export * from './js/views/content.js';
export * from './js/views/rescue.js';
export * from './js/views/donate.js';
export * from './js/views/static.js';

if (typeof document !== 'undefined') {
  initApp();
}
