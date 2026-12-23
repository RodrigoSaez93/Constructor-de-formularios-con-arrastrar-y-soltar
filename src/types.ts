export const FIELD_TYPES = ['text', 'number', 'select', 'date', 'file'] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export const OPERATORS = [
  'equals',
  'not_equals',
  'contains',
  'gt',
  'lt',
  'answered',
  'empty',
] as const;
export type ConditionOperator = (typeof OPERATORS)[number];

export const TEXT_FORMATS = ['free', 'email', 'letters', 'digits', 'url', 'custom'] as const;
export type TextFormat = (typeof TEXT_FORMATS)[number];

export interface SelectOption {
  id: string;
  label: string;
}

export interface FieldValidation {
  /** Texto */
  format?: TextFormat;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  /** Número */
  min?: number;
  max?: number;
  /** Selección */
  options?: SelectOption[];
  /** Fecha */
  minDate?: string;
  maxDate?: string;
  /** Archivo */
  accept?: string;
  maxSizeMb?: number;
}

export interface VisibilityCondition {
  enabled: boolean;
  sourceId: string | null;
  operator: ConditionOperator;
  value: string;
}

export interface FormField {
  id: string;
  type: FieldType;
  label: string;
  helpText: string;
  placeholder: string;
  required: boolean;
  validation: FieldValidation;
  visibility: VisibilityCondition;
}

export interface FormSchema {
  version: 1;
  id: string;
  title: string;
  description: string;
  fields: FormField[];
  updatedAt: string;
}

export type FieldValue = string | File[];
export type FormValues = Record<string, FieldValue | undefined>;

export type DragPayload =
  | { source: 'palette'; fieldType: FieldType }
  | { source: 'canvas'; fieldId: string };
