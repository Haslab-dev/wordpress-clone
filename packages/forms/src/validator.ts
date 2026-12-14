import type { FormField } from './types';

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateFormSubmission(
  fields: FormField[],
  data: Record<string, string>,
): ValidationResult {
  const errors: Record<string, string> = {};

  for (const field of fields) {
    // Evaluate conditional logic if configured
    if (field.showIf) {
      const actual = data[field.showIf.field] ?? '';
      if (actual !== field.showIf.equals) {
        continue;
      }
    }

    const value = (data[field.name] ?? '').trim();
    if (field.required && !value && field.type !== 'file') {
      errors[field.name] = `${field.label} is required.`;
      continue;
    }

    if (value && field.type === 'email' && !EMAIL_RE.test(value)) {
      errors[field.name] = `${field.label} must be a valid email address.`;
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}
