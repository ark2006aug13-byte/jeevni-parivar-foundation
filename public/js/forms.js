/**
 * Form templates, client-side validation with aria-invalid feedback, and submission handlers.
 */

import { formatSubmitError, submitJson } from './api.js';
import { t } from './i18n.js';
import { enquiryTypes } from './state.js';
import { $, esc, showToast, text } from './utils.js';

export function field(label, name, opts = {}) {
  const type = opts.type || 'text';
  const req = opts.required !== false;
  const attrs = [
    `name="${esc(name)}"`,
    `type="${esc(type)}"`,
    req ? 'required' : '',
    `maxlength="${opts.max || 120}"`,
    opts.autocomplete ? `autocomplete="${esc(opts.autocomplete)}"` : '',
    opts.value ? `value="${esc(opts.value)}"` : '',
    opts.placeholder ? `placeholder="${esc(opts.placeholder)}"` : ''
  ]
    .filter(Boolean)
    .join(' ');
  return `<label>${esc(label)} ${
    req ? '<span class="sr-only">(required)</span>' : '<span class="field-note">Optional</span>'
  }<input ${attrs}></label>`;
}

export function textarea(label, name, placeholder = '', opts = {}) {
  const req = opts.required !== false;
  const max = opts.max || 2000;
  return `<label>${esc(label)} ${
    req ? '<span class="sr-only">(required)</span>' : '<span class="field-note">Optional</span>'
  }<textarea name="${esc(name)}" maxlength="${max}" ${req ? 'required' : ''} placeholder="${esc(
    placeholder
  )}"></textarea></label>`;
}

export function consent() {
  return `<label class="consent"><input type="checkbox" name="consent" value="true" required><span>I agree that the foundation may process my contact details to respond to this request. <a href="#/policies/privacy">Privacy information.</a></span></label>`;
}

export function formEnd(label) {
  return `${consent()}<div class="bot-trap" aria-hidden="true"><label>Leave empty<input name="website" tabindex="-1" autocomplete="off"></label></div><button type="submit" class="btn primary">${esc(
    label
  )} <span aria-hidden="true">↗</span></button><div class="form-status" role="status" aria-live="polite"></div>`;
}

export function contactFields() {
  return `${field(t('form.name', 'Your name'), 'name', {
    autocomplete: 'name'
  })}<div class="form-row">${field(t('form.email', 'Email address'), 'email', {
    type: 'email',
    autocomplete: 'email',
    max: 180
  })}${field(t('form.phone', 'Phone number'), 'phone', {
    type: 'tel',
    required: false,
    autocomplete: 'tel',
    max: 35
  })}</div>`;
}

export function enquiryForm(defaultType = 'general') {
  return `<form class="form" data-form="enquiry"><h3>${esc(
    t('form.enquiryTitle', 'Send an enquiry')
  )}</h3>${contactFields()}<label>${esc(
    t('form.type', 'Enquiry type')
  )}<select name="type" required>${enquiryTypes
    .map(
      ([val, label]) =>
        `<option value="${val}"${val === defaultType ? ' selected' : ''}>${esc(label)}</option>`
    )
    .join('')}</select></label>${textarea(
    t('form.message', 'Message'),
    'message',
    'How can we help?'
  )}${formEnd(t('form.submitEnquiry', 'Submit enquiry'))}</form>`;
}

export function formStatus(form, msg, error = false) {
  const status = $('.form-status', form);
  if (!status) return;
  status.textContent = msg;
  status.classList.add('visible');
  status.classList.toggle('error', error);
  status.setAttribute('aria-live', error ? 'assertive' : 'polite');
}

function markInvalidFields(form) {
  const controls = [...form.querySelectorAll('input, select, textarea')];
  for (const el of controls) {
    if (el.name === 'website') continue;
    if (!el.checkValidity()) {
      el.setAttribute('aria-invalid', 'true');
    } else {
      el.removeAttribute('aria-invalid');
    }
  }
}

export function clearFieldInvalid(target) {
  if (!(target instanceof HTMLElement)) return;
  if (target.matches('input, select, textarea') && target.hasAttribute('aria-invalid')) {
    if (typeof target.checkValidity === 'function' && target.checkValidity()) {
      target.removeAttribute('aria-invalid');
    }
  }
}

export async function postForm(form) {
  const fields = Object.fromEntries(new FormData(form).entries());
  if (fields.website) return;

  // Validate before disabling the submit button so invalid forms never lock or show "Submitting…".
  if (!form.checkValidity()) {
    markInvalidFields(form);
    form.reportValidity();
    formStatus(form, 'Please complete all required fields.', true);
    return;
  }

  let endpoint;
  let body = {
    name: text(fields.name),
    email: text(fields.email),
    phone: text(fields.phone),
    consent: fields.consent === 'true'
  };

  switch (form.dataset.form) {
    case 'application':
      endpoint = '/api/applications';
      body = {
        ...body,
        role: form.dataset.role,
        program_id: fields.program_id || null,
        message: text(fields.message)
      };
      break;
    case 'enquiry':
      endpoint = '/api/enquiries';
      body = {
        ...body,
        type: fields.type,
        message: text(fields.message)
      };
      break;
    case 'event':
      endpoint = `/api/events/${encodeURIComponent(form.dataset.id)}/register`;
      break;
    case 'rescue':
      endpoint = '/api/rescue-reports';
      body = {
        reporter_name: text(fields.reporter_name),
        reporter_phone: text(fields.reporter_phone),
        reporter_email: text(fields.reporter_email),
        location: text(fields.location),
        species: text(fields.species),
        condition_summary: text(fields.condition_summary),
        urgency: text(fields.urgency) || 'medium',
        consent: fields.consent === 'true'
      };
      if (!body.reporter_phone && !body.reporter_email) {
        const phoneEl = form.querySelector('[name="reporter_phone"]');
        const emailEl = form.querySelector('[name="reporter_email"]');
        phoneEl?.setAttribute('aria-invalid', 'true');
        emailEl?.setAttribute('aria-invalid', 'true');
        formStatus(form, 'Please provide a phone number or email address.', true);
        phoneEl?.focus();
        return;
      }
      break;
    default:
      return;
  }

  const button = $('button[type=submit]', form);
  button.disabled = true;
  const label = button.innerHTML;
  button.textContent = 'Submitting…';

  try {
    const result = await submitJson(endpoint, body);
    form.reset();
    form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
    const refPart = result.case_code
      ? ` Case code: ${result.case_code}.`
      : result.id
      ? ` Reference: ${result.id}.`
      : '';
    const msg = (result.message || 'Thank you. Your submission has been received.') + refPart;
    formStatus(form, msg, false);
    showToast(msg, false);
  } catch (error) {
    const msg = formatSubmitError(error);
    formStatus(form, msg, true);
    showToast(msg, true);
  } finally {
    button.disabled = false;
    button.innerHTML = label;
  }
}
