import type { ConditionOperator, FieldType, TextFormat } from './types';

export interface FieldMeta {
  /** Nombre en la paleta y en las etiquetas de tipo. */
  label: string;
  defaultLabel: string;
  description: string;
}

export const FIELD_META: Record<FieldType, FieldMeta> = {
  text: {
    label: 'Texto',
    defaultLabel: 'Campo de texto',
    description: 'Respuesta breve',
  },
  number: {
    label: 'Número',
    defaultLabel: 'Campo numérico',
    description: 'Cifras y medidas',
  },
  select: {
    label: 'Selección',
    defaultLabel: 'Campo de selección',
    description: 'Lista de opciones',
  },
  date: {
    label: 'Fecha',
    defaultLabel: 'Campo de fecha',
    description: 'Día, mes y año',
  },
  file: {
    label: 'Archivo',
    defaultLabel: 'Campo de archivo',
    description: 'Archivos adjuntos',
  },
};

export const FIELD_TYPE_LABELS: Record<FieldType, string> = {
  text: 'Texto',
  number: 'Número',
  select: 'Selección',
  date: 'Fecha',
  file: 'Archivo',
};

export const TEXT_FORMAT_LABELS: Record<TextFormat, string> = {
  free: 'Texto libre',
  email: 'Correo electrónico',
  letters: 'Solo letras',
  digits: 'Solo números',
  url: 'Dirección web (URL)',
  custom: 'Patrón personalizado',
};

export const TEXT_FORMAT_PATTERNS: Record<Exclude<TextFormat, 'free' | 'custom'>, string> = {
  email: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$',
  letters: '^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ\\s]+$',
  digits: '^[0-9]+$',
  url: '^https?:\\/\\/[^\\s/$.?#].[^\\s]*$',
};

export const OPERATOR_LABELS: Record<ConditionOperator, string> = {
  equals: 'es igual a',
  not_equals: 'es distinto de',
  contains: 'contiene',
  gt: 'es mayor que',
  lt: 'es menor que',
  answered: 'tiene respuesta',
  empty: 'está vacío',
};

/** Operadores que tienen sentido según el tipo de campo origen. */
export const OPERATORS_BY_TYPE: Record<FieldType, ConditionOperator[]> = {
  text: ['equals', 'not_equals', 'contains', 'answered', 'empty'],
  number: ['equals', 'not_equals', 'gt', 'lt', 'answered', 'empty'],
  select: ['equals', 'not_equals', 'answered', 'empty'],
  date: ['equals', 'not_equals', 'gt', 'lt', 'answered', 'empty'],
  file: ['answered', 'empty'],
};

export const DEFAULT_OPERATOR_BY_TYPE: Record<FieldType, ConditionOperator> = {
  text: 'equals',
  number: 'equals',
  select: 'equals',
  date: 'equals',
  file: 'answered',
};

export const OPERATOR_NEEDS_VALUE: ConditionOperator[] = [
  'equals',
  'not_equals',
  'contains',
  'gt',
  'lt',
];
