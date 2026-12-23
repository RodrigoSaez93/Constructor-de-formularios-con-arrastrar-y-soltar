import {
  DEFAULT_OPERATOR_BY_TYPE,
  FIELD_META,
  OPERATORS_BY_TYPE,
} from '../fieldCatalog';
import {
  FIELD_TYPES,
  OPERATORS,
  TEXT_FORMATS,
  type ConditionOperator,
  type FieldType,
  type FieldValidation,
  type FormField,
  type FormSchema,
  type SelectOption,
  type TextFormat,
  type VisibilityCondition,
} from '../types';
import { isIsoDate } from './validation';

export const SCHEMA_VERSION = 1 as const;
export const MAX_FIELDS = 150;

let idCounter = 0;

export function makeId(prefix: string): string {
  idCounter += 1;
  const random =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 6)
      : Math.random().toString(36).slice(2, 8);
  return `${prefix}_${random}${idCounter.toString(36)}`;
}

export function noCondition(): VisibilityCondition {
  return { enabled: false, sourceId: null, operator: 'equals', value: '' };
}

function uniqueLabel(base: string, existing: FormField[]): string {
  const used = new Set(existing.map((field) => field.label.trim().toLowerCase()));
  let candidate = base;
  let suffix = 2;
  while (used.has(candidate.toLowerCase())) {
    candidate = `${base} ${suffix}`;
    suffix += 1;
  }
  return candidate;
}

export function createField(type: FieldType, existing: FormField[] = []): FormField {
  const label = uniqueLabel(FIELD_META[type].defaultLabel, existing);
  const field: FormField = {
    id: makeId('field'),
    type,
    label,
    helpText: '',
    placeholder: '',
    required: false,
    validation: {},
    visibility: noCondition(),
  };

  switch (type) {
    case 'text':
      field.placeholder = 'Escribe tu respuesta';
      field.validation = { format: 'free' };
      break;
    case 'number':
      field.placeholder = 'Ej. 0';
      break;
    case 'select':
      field.placeholder = 'Selecciona una opción';
      field.validation = {
        options: [
          { id: makeId('opt'), label: 'Opción 1' },
          { id: makeId('opt'), label: 'Opción 2' },
        ],
      };
      break;
    case 'date':
      break;
    case 'file':
      field.validation = { accept: 'pdf, png, jpg', maxSizeMb: 5 };
      field.helpText = 'Formatos permitidos: PDF, PNG o JPG. Máximo 5 MB.';
      break;
  }

  return field;
}

export function duplicateField(field: FormField, existing: FormField[]): FormField {
  const base = `${field.label.trim() || 'Campo'} (copia)`;
  const options = field.validation.options?.map((option) => ({
    ...option,
    id: makeId('opt'),
  }));

  return {
    ...field,
    id: makeId('field'),
    label: uniqueLabel(base, existing),
    validation: {
      ...field.validation,
      ...(options ? { options } : {}),
    },
    visibility: { ...field.visibility },
  };
}

export function createSeedSchema(): FormSchema {
  const fields: FormField[] = [
    {
      id: 'nombre',
      type: 'text',
      label: 'Nombre completo',
      helpText: '',
      placeholder: 'Ej. Ana García',
      required: true,
      validation: { format: 'free', minLength: 2, maxLength: 80 },
      visibility: noCondition(),
    },
    {
      id: 'tipo',
      type: 'select',
      label: 'Tipo de solicitante',
      helpText: 'Elige cómo quieres tramitar tu solicitud.',
      placeholder: 'Selecciona una opción',
      required: true,
      validation: {
        options: [
          { id: 'persona-fisica', label: 'Persona física' },
          { id: 'empresa', label: 'Empresa' },
        ],
      },
      visibility: noCondition(),
    },
    {
      id: 'razon-social',
      type: 'text',
      label: 'Razón social',
      helpText: 'Tal como aparece en el CIF.',
      placeholder: 'Ej. Estudio Norte S.L.',
      required: true,
      validation: { format: 'free', minLength: 2, maxLength: 120 },
      visibility: { enabled: true, sourceId: 'tipo', operator: 'equals', value: 'empresa' },
    },
    {
      id: 'cif',
      type: 'text',
      label: 'CIF',
      helpText: 'Solo lo pedimos cuando indicas una razón social.',
      placeholder: 'Ej. B12345678',
      required: true,
      validation: { format: 'free', maxLength: 20 },
      visibility: { enabled: true, sourceId: 'razon-social', operator: 'answered', value: '' },
    },
    {
      id: 'presupuesto',
      type: 'number',
      label: 'Presupuesto estimado (€)',
      helpText: 'Una cifra aproximada nos ayuda a preparar la propuesta.',
      placeholder: 'Ej. 12000',
      required: false,
      validation: { min: 100, max: 500000 },
      visibility: { enabled: true, sourceId: 'tipo', operator: 'equals', value: 'empresa' },
    },
    {
      id: 'fecha-inicio',
      type: 'date',
      label: 'Fecha de inicio prevista',
      helpText: 'Puedes cambiarla más adelante.',
      placeholder: '',
      required: false,
      validation: {},
      visibility: { enabled: true, sourceId: 'presupuesto', operator: 'answered', value: '' },
    },
    {
      id: 'documento',
      type: 'file',
      label: 'Documento adjunto',
      helpText: 'Adjunta el pliego de condiciones o cualquier documento que ayude a entender tu proyecto.',
      placeholder: '',
      required: false,
      validation: { accept: 'pdf, png, jpg', maxSizeMb: 5 },
      visibility: { enabled: true, sourceId: 'presupuesto', operator: 'gt', value: '10000' },
    },
  ];

  return {
    version: SCHEMA_VERSION,
    id: 'solicitud-de-proyecto',
    title: 'Solicitud de proyecto',
    description:
      'Cuéntanos qué necesitas y te enviaremos una propuesta a medida en menos de 48 horas.',
    fields,
    updatedAt: new Date().toISOString(),
  };
}

export function createEmptySchema(): FormSchema {
  return {
    version: SCHEMA_VERSION,
    id: makeId('form'),
    title: 'Formulario sin título',
    description: '',
    fields: [],
    updatedAt: new Date().toISOString(),
  };
}

/* -------------------------------------------------------------------------- */
/*                             Importación segura                             */
/* -------------------------------------------------------------------------- */

type Dict = Record<string, unknown>;

export type ImportResult =
  | { ok: true; schema: FormSchema; warnings: string[] }
  | { ok: false; error: string };

function isDict(value: unknown): value is Dict {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function nonNegativeInteger(value: unknown): number | undefined {
  const numeric = finiteNumber(value);
  return numeric === undefined ? undefined : Math.max(0, Math.floor(numeric));
}

function cleanText(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function parseOptions(raw: unknown): SelectOption[] {
  if (!Array.isArray(raw)) return [];
  const options: SelectOption[] = [];
  const usedIds = new Set<string>();

  raw.forEach((entry, index) => {
    let id: string;
    let label: string;

    if (typeof entry === 'string') {
      id = makeId('opt');
      label = entry.trim() || `Opción ${index + 1}`;
    } else if (isDict(entry)) {
      id =
        typeof entry.id === 'string' && entry.id.trim() !== ''
          ? entry.id.trim()
          : makeId('opt');
      label = cleanText(entry.label).trim() || `Opción ${index + 1}`;
    } else {
      return;
    }

    while (usedIds.has(id)) id = makeId('opt');
    usedIds.add(id);
    options.push({ id, label });
  });

  return options;
}

function parseValidation(type: FieldType, raw: unknown): FieldValidation {
  const source = isDict(raw) ? raw : {};
  const validation: FieldValidation = {};

  switch (type) {
    case 'text': {
      const format = TEXT_FORMATS.includes(source.format as TextFormat)
        ? (source.format as TextFormat)
        : 'free';
      validation.format = format;
      const minLength = nonNegativeInteger(source.minLength);
      const maxLength = nonNegativeInteger(source.maxLength);
      if (minLength !== undefined) validation.minLength = minLength;
      if (maxLength !== undefined) validation.maxLength = maxLength;
      if (typeof source.pattern === 'string' && source.pattern !== '') {
        validation.pattern = source.pattern;
      }
      break;
    }
    case 'number': {
      const min = finiteNumber(source.min);
      const max = finiteNumber(source.max);
      if (min !== undefined) validation.min = min;
      if (max !== undefined) validation.max = max;
      break;
    }
    case 'select':
      validation.options = parseOptions(source.options);
      break;
    case 'date': {
      if (typeof source.minDate === 'string' && isIsoDate(source.minDate)) {
        validation.minDate = source.minDate;
      }
      if (typeof source.maxDate === 'string' && isIsoDate(source.maxDate)) {
        validation.maxDate = source.maxDate;
      }
      break;
    }
    case 'file': {
      if (typeof source.accept === 'string' && source.accept.trim() !== '') {
        validation.accept = source.accept.trim();
      }
      const maxSizeMb = finiteNumber(source.maxSizeMb);
      if (maxSizeMb !== undefined && maxSizeMb > 0) validation.maxSizeMb = maxSizeMb;
      break;
    }
  }

  return validation;
}

function parseVisibility(raw: unknown): VisibilityCondition {
  const source = isDict(raw) ? raw : {};
  const operator = OPERATORS.includes(source.operator as ConditionOperator)
    ? (source.operator as ConditionOperator)
    : 'equals';
  const value =
    typeof source.value === 'string'
      ? source.value
      : typeof source.value === 'number'
        ? String(source.value)
        : '';

  return {
    enabled: source.enabled === true,
    sourceId:
      typeof source.sourceId === 'string' && source.sourceId.trim() !== ''
        ? source.sourceId.trim()
        : null,
    operator,
    value,
  };
}

/** ¿Existe un camino desde `from` hasta `target` siguiendo dependencias activas? */
function hasPath(edges: Map<string, string>, from: string, target: string): boolean {
  const seen = new Set<string>();
  let current: string | undefined = from;
  while (current !== undefined && !seen.has(current)) {
    if (current === target) return true;
    seen.add(current);
    current = edges.get(current);
  }
  return false;
}

/**
 * Normaliza las condiciones importadas y elimina cualquier ciclo.
 * Las aristas se aceptan en orden; si una regla cerrase un ciclo se desactiva
 * (el campo pasa a ser siempre visible) y se añade un aviso comprensible.
 */
function sanitizeConditions(fields: FormField[], warnings: string[]): void {
  const byId = new Map(fields.map((field) => [field.id, field]));
  const acceptedEdges = new Map<string, string>();

  for (const field of fields) {
    const label = field.label.trim() || 'Campo sin título';
    const vis = field.visibility;

    if (!vis.enabled) {
      if (vis.sourceId === field.id || (vis.sourceId && !byId.has(vis.sourceId))) {
        vis.sourceId = null;
      }
      continue;
    }

    const source = vis.sourceId ? byId.get(vis.sourceId) : undefined;
    if (!source) {
      vis.enabled = false;
      warnings.push(`«${label}» tenía una condición sin campo de origen válido; se desactivó.`);
      continue;
    }
    if (source.id === field.id) {
      vis.enabled = false;
      vis.sourceId = null;
      warnings.push(`«${label}» no puede depender de sí mismo; se desactivó su condición.`);
      continue;
    }

    if (!OPERATORS_BY_TYPE[source.type].includes(vis.operator)) {
      vis.operator = DEFAULT_OPERATOR_BY_TYPE[source.type];
      vis.value = '';
      warnings.push(`Se ajustó el operador de la condición de «${label}».`);
    }

    if (vis.operator === 'answered' || vis.operator === 'empty') {
      vis.value = '';
    } else {
      const wanted = vis.value.trim();
      if (wanted === '') {
        // El campo se queda con la condición activa pero pendiente de valor.
      } else if (source.type === 'select') {
        const exists = (source.validation.options ?? []).some(
          (option) => option.id === vis.value,
        );
        if (!exists) {
          vis.value = '';
          warnings.push(
            `La condición de «${label}» apuntaba a una opción que ya no existe; elige un valor nuevo.`,
          );
        }
      } else if (source.type === 'number' && !Number.isFinite(Number(wanted))) {
        vis.value = '';
        warnings.push(`La condición de «${label}» tenía un valor numérico no válido.`);
      } else if (source.type === 'date' && !isIsoDate(wanted)) {
        vis.value = '';
        warnings.push(`La condición de «${label}» tenía una fecha no válida.`);
      }
    }

    if (hasPath(acceptedEdges, source.id, field.id)) {
      vis.enabled = false;
      warnings.push(
        `Se desactivó la condición de «${label}» porque creaba una dependencia circular.`,
      );
      continue;
    }
    acceptedEdges.set(field.id, source.id);
  }
}

export function importSchema(raw: unknown): ImportResult {
  if (!isDict(raw)) {
    return { ok: false, error: 'El archivo debe contener un objeto JSON con el esquema del formulario.' };
  }
  if (!Array.isArray(raw.fields)) {
    return {
      ok: false,
      error: 'El esquema no es válido: falta la lista «fields» con los campos del formulario.',
    };
  }
  if (raw.fields.length > MAX_FIELDS) {
    return {
      ok: false,
      error: `El esquema tiene demasiados campos (${raw.fields.length}). El máximo es ${MAX_FIELDS}.`,
    };
  }

  const fields: FormField[] = [];
  const usedIds = new Set<string>();

  for (let index = 0; index < raw.fields.length; index += 1) {
    const item = raw.fields[index];
    if (!isDict(item)) {
      return { ok: false, error: `El campo ${index + 1} no es un objeto válido.` };
    }

    const type = item.type;
    if (typeof type !== 'string' || !FIELD_TYPES.includes(type as FieldType)) {
      const shown = typeof type === 'string' ? `«${type}»` : 'desconocido';
      return {
        ok: false,
        error: `El campo ${index + 1} tiene un tipo no admitido (${shown}). Usa: text, number, select, date o file.`,
      };
    }

    let id =
      typeof item.id === 'string' && item.id.trim() !== '' ? item.id.trim() : makeId('field');
    while (usedIds.has(id)) id = makeId('field');
    usedIds.add(id);

    fields.push({
      id,
      type: type as FieldType,
      label: cleanText(item.label).trim() || 'Campo sin título',
      helpText: cleanText(item.helpText),
      placeholder: cleanText(item.placeholder),
      required: item.required === true,
      validation: parseValidation(type as FieldType, item.validation),
      visibility: parseVisibility(item.visibility),
    });
  }

  const warnings: string[] = [];
  sanitizeConditions(fields, warnings);

  const schema: FormSchema = {
    version: SCHEMA_VERSION,
    id:
      typeof raw.id === 'string' && raw.id.trim() !== '' ? raw.id.trim() : makeId('form'),
    title: cleanText(raw.title).trim() || 'Formulario sin título',
    description: cleanText(raw.description),
    fields,
    updatedAt: new Date().toISOString(),
  };

  return { ok: true, schema, warnings };
}

export function serializeSchema(schema: FormSchema): string {
  return JSON.stringify(schema, null, 2);
}

export function schemaFileName(title: string): string {
  const slug = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${slug || 'formulario'}.schema.json`;
}
