export type FormFieldType =
  | 'text'
  | 'email'
  | 'textarea'
  | 'select'
  | 'radio'
  | 'checkbox'
  | 'file'
  | 'date';

export interface FormField {
  id: string;
  name: string;
  label: string;
  type: FormFieldType;
  required?: boolean;
  placeholder?: string;
  options?: string[];
  step?: number;
  showIf?: {
    field: string;
    equals: string;
  };
}

export interface FormSettings {
  submitLabel?: string;
  successMessage?: string;
  enableTurnstile?: boolean;
}

export interface FormDefinition {
  id: string;
  slug: string;
  title: string;
  fields: FormField[];
  settings: FormSettings;
}
