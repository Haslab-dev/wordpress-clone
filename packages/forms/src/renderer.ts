import type { FormDefinition } from './types';

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Renders a progressive-enhancement HTML form (CF7 / WPForms SSR parity).
 */
export function renderFormHtml(
  form: FormDefinition,
  opts: { turnstileSiteKey?: string; redirectUrl?: string } = {},
): string {
  const submitLabel = form.settings.submitLabel || 'Submit';
  const hasFile = form.fields.some((f) => f.type === 'file');
  const enctype = hasFile ? ' enctype="multipart/form-data"' : '';

  const fieldsHtml = form.fields
    .map((field) => {
      const req = field.required ? ' required' : '';
      const id = `wpc-f-${esc(form.slug)}-${esc(field.name)}`;
      let control = '';

      if (field.type === 'textarea') {
        control = `<textarea id="${id}" name="${esc(field.name)}" rows="4" placeholder="${esc(field.placeholder)}"${req} style="width:100%;padding:0.55rem;border:1px solid #cbd5e1;border-radius:6px;box-sizing:border-box;"></textarea>`;
      } else if (field.type === 'select') {
        const options = (field.options ?? [])
          .map((opt) => `<option value="${esc(opt)}">${esc(opt)}</option>`)
          .join('');
        control = `<select id="${id}" name="${esc(field.name)}"${req} style="width:100%;padding:0.55rem;border:1px solid #cbd5e1;border-radius:6px;box-sizing:border-box;">${options}</select>`;
      } else if (field.type === 'radio' || field.type === 'checkbox') {
        control = (field.options ?? ['Yes'])
          .map(
            (opt) =>
              `<label style="display:flex;align-items:center;gap:0.4rem;font-size:0.9rem;"><input type="${field.type}" name="${esc(field.name)}" value="${esc(opt)}" /> ${esc(opt)}</label>`,
          )
          .join('');
      } else {
        control = `<input id="${id}" type="${esc(field.type)}" name="${esc(field.name)}" placeholder="${esc(field.placeholder)}"${req} style="width:100%;padding:0.55rem;border:1px solid #cbd5e1;border-radius:6px;box-sizing:border-box;" />`;
      }

      return `<div style="margin-bottom:0.9rem;"><label for="${id}" style="display:block;font-weight:600;font-size:0.9rem;margin-bottom:0.35rem;">${esc(field.label)}${field.required ? ' <span style="color:#dc2626;">*</span>' : ''}</label>${control}</div>`;
    })
    .join('\n');

  const turnstileHtml =
    form.settings.enableTurnstile && opts.turnstileSiteKey
      ? `<div class="cf-turnstile" data-sitekey="${esc(opts.turnstileSiteKey)}" style="margin-bottom:0.9rem;"></div>`
      : '';

  const redirectInput = opts.redirectUrl
    ? `<input type="hidden" name="_redirect" value="${esc(opts.redirectUrl)}" />`
    : '';

  return `<form class="wpc-form" action="/api/forms/${esc(form.slug)}/submit" method="post"${enctype} style="border:1px solid #e2e8f0;border-radius:10px;padding:1.25rem;margin:1rem 0;">
  ${form.title ? `<h3 style="margin:0 0 1rem;">${esc(form.title)}</h3>` : ''}
  ${redirectInput}
  <div style="display:none;" aria-hidden="true">
    <input type="text" name="_wpc_hp" tabindex="-1" autocomplete="off" />
  </div>
  ${fieldsHtml}
  ${turnstileHtml}
  <button type="submit" style="padding:0.6rem 1.25rem;border:0;border-radius:6px;background:#2271b1;color:#fff;font-weight:600;cursor:pointer;">${esc(submitLabel)}</button>
</form>`;
}
