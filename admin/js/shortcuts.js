import { state } from './state.js';
import { CONFIG } from './config/collections.js';
import { canWrite } from './rbac.js';
import { $ } from './utils.js';

/**
 * Initialize global keyboard shortcuts for collection navigation and search.
 * @param {{ onNewRecord: () => void, onPrevPage: () => void, onNextPage: () => void }} handlers
 */
export function initShortcuts({ onNewRecord, onPrevPage, onNextPage }) {
  document.addEventListener('keydown', (event) => {
    if (!state.user) return;
    if (document.querySelector('dialog[open]')) return;

    const isMetaK = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k';
    if (isMetaK) {
      const searchEl = $('search');
      if (searchEl) {
        event.preventDefault();
        searchEl.focus();
        searchEl.select();
      }
      return;
    }

    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target.closest('input, textarea, select, [contenteditable="true"]')) return;

    if (event.key === '/') {
      const searchEl = $('search');
      if (searchEl) {
        event.preventDefault();
        searchEl.focus();
        searchEl.select();
      }
      return;
    }

    if (event.key.toLowerCase() === 'n') {
      const cfg = CONFIG[state.route];
      if (cfg && !cfg.noCreate && canWrite(state.route)) {
        event.preventDefault();
        onNewRecord();
      }
      return;
    }

    if (event.key === 'ArrowLeft') {
      if (CONFIG[state.route] && state.page > 1) {
        event.preventDefault();
        onPrevPage();
      }
      return;
    }

    if (event.key === 'ArrowRight') {
      const pages = Math.max(1, Math.ceil(state.total / state.pageSize));
      if (CONFIG[state.route] && state.page < pages) {
        event.preventDefault();
        onNextPage();
      }
    }
  });
}
