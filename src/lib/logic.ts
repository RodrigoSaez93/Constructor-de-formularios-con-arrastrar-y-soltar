import {
  DEFAULT_OPERATOR_BY_TYPE,
  OPERATOR_LABELS,
  OPERATORS_BY_TYPE,
} from '../fieldCatalog';
import type {
  ConditionOperator,
  FormField,
  FormValues,
  VisibilityCondition,
} from '../types';
import { formatDate, formatNumber, isAnswered, isIsoDate } from './validation';

/**
 * ¿Añadir la dependencia fieldId -> sourceId crearía un ciclo?
 * Recorre las dependencias activas del campo origen: si desde él se llega
 * de vuelta al campo que estamos editando, la regla no es válida.
 */
export function wouldCreateCycle(
  fields: FormField[],
  fieldId: string,
  sourceId: string,
): boolean {
  if (fieldId === sourceId) return true;
  const byId = new Map(fields.map((field) => [field.id, field]));
  const seen = new Set<string>();
  let current: string | null = sourceId;

  while (current) {
    if (current === fieldId) return true;
    if (seen.has(current)) return false;
    seen.add(current);

    const field = byId.get(current);
    if (!field || !field.visibility.enabled) return false;
    current = field.visibility.sourceId;
  }
  return false;
}

/**
 * Campos que pueden usarse como origen de la condición de fieldId.
 * Excluye el propio campo y cualquier campo que (directa o transitivamente)
 * dependa de él, para que el grafo de visibilidad siga siendo acíclico.
 */
export function getAvailableSources(fields: FormField[], fieldId: string): FormField[] {
  return fields.filter(
    (field) => field.id !== fieldId && !wouldCreateCycle(fields, fieldId, field.id),
  );
}

export function createConditionForSource(source: FormField): VisibilityCondition {
  const operator = DEFAULT_OPERATOR_BY_TYPE[source.type];
  const value =
    operator === 'equals' && source.type === 'select'
      ? source.validation.options?.[0]?.id ?? ''
      : '';
  return { enabled: true, sourceId: source.id, operator, value };
}

/** Ajusta el valor cuando cambia el operador para que siga siendo coherente. */
export function normalizeConditionValue(
  source: FormField,
  operator: ConditionOperator,
  value: string,
): string {
  if (operator === 'answered' || operator === 'empty') return '';
  if (source.type === 'select') {
    return source.validation.options?.some((option) => option.id === value)
      ? value
      : source.validation.options?.[0]?.id ?? '';
  }
  return value;
}

/** Comprueba si una condición habilitada es coherente con su campo origen. */
export function isConditionReady(
  condition: VisibilityCondition,
  source: FormField | undefined,
): boolean {
  if (!source) return false;
  if (!OPERATORS_BY_TYPE[source.type].includes(condition.operator)) return false;
  if (condition.operator === 'answered' || condition.operator === 'empty') return true;
  if (condition.value.trim() === '') return false;
  if (source.type === 'select') {
    return (source.validation.options ?? []).some((option) => option.id === condition.value);
  }
  if (source.type === 'number') return Number.isFinite(Number(condition.value));
  if (source.type === 'date') return isIsoDate(condition.value);
  return true;
}

/**
 * Evalúa la condición de un campo asumiendo que su campo origen es visible.
 */
export function evaluateCondition(
  source: FormField,
  condition: VisibilityCondition,
  values: FormValues,
): boolean {
  const rawValue = values[source.id];
  const answered = isAnswered(source, rawValue);
  const { operator, value: expected } = condition;

  if (operator === 'answered') return answered;
  if (operator === 'empty') return !answered;
  if (!answered) return false;

  const raw = typeof rawValue === 'string' ? rawValue : '';
  const wanted = expected.trim();

  // Una regla de comparación sin valor configurado nunca se cumple.
  if (wanted === '') return false;

  switch (operator) {
    case 'equals':
    case 'not_equals': {
      let equal = false;
      if (source.type === 'number') {
        const left = Number(raw);
        const right = Number(wanted);
        equal = Number.isFinite(left) && Number.isFinite(right) && left === right;
      } else if (source.type === 'text') {
        equal = raw.trim() === wanted;
      } else if (source.type === 'select') {
        const optionExists = (source.validation.options ?? []).some(
          (option) => option.id === expected,
        );
        if (!optionExists) return false;
        equal = raw === expected;
      } else if (source.type === 'date') {
        if (!isIsoDate(wanted)) return false;
        equal = raw === wanted;
      }
      return operator === 'equals' ? equal : !equal;
    }

    case 'contains': {
      if (source.type !== 'text') return false;
      return raw.toLowerCase().includes(wanted.toLowerCase());
    }

    case 'gt':
    case 'lt': {
      let comparison = 0;
      if (source.type === 'number') {
        const left = Number(raw);
        const right = Number(wanted);
        if (!Number.isFinite(left) || !Number.isFinite(right)) return false;
        comparison = left - right;
      } else if (source.type === 'date') {
        if (!isIsoDate(raw) || !isIsoDate(wanted)) return false;
        comparison = raw < wanted ? -1 : raw > wanted ? 1 : 0;
      } else {
        return false;
      }
      return operator === 'gt' ? comparison > 0 : comparison < 0;
    }
  }
}

/**
 * Calcula la visibilidad de todos los campos con evaluaciones memoizadas.
 * - Una cadena A -> B -> C se resuelve recursivamente: si A no es visible,
 *   B tampoco lo es aunque su valor siga guardado, y C tampoco.
 * - `visiting` actúa como cortafuegos: si un esquema importado manualmente
 *   contiene un ciclo, la recursión se detiene y los campos implicados
 *   quedan ocultos, sin lanzar errores ni entrar en un bucle infinito.
 */
export function computeVisibility(fields: FormField[], values: FormValues): Record<string, boolean> {
  const byId = new Map(fields.map((field) => [field.id, field]));
  const memo = new Map<string, boolean>();
  const visiting = new Set<string>();

  const resolve = (fieldId: string): boolean => {
    const cached = memo.get(fieldId);
    if (cached !== undefined) return cached;

    const field = byId.get(fieldId);
    if (!field) return false;

    const condition = field.visibility;
    if (!condition.enabled) {
      memo.set(fieldId, true);
      return true;
    }

    if (!condition.sourceId) {
      memo.set(fieldId, false);
      return false;
    }

    const source = byId.get(condition.sourceId);
    if (!source) {
      memo.set(fieldId, false);
      return false;
    }

    if (visiting.has(fieldId)) {
      // Ciclo detectado: cortamos la recursión sin memorizar un valor parcial.
      return false;
    }

    visiting.add(fieldId);
    const sourceVisible = resolve(source.id);
    visiting.delete(fieldId);

    const result = sourceVisible && evaluateCondition(source, condition, values);
    memo.set(fieldId, result);
    return result;
  };

  const visibility: Record<string, boolean> = {};
  for (const field of fields) {
    visibility[field.id] = resolve(field.id);
  }
  return visibility;
}

/** Texto legible de la condición, p. ej. «Visible si "Tipo" es igual a "Empresa"». */
export function describeCondition(field: FormField, fields: FormField[]): string {
  const condition = field.visibility;
  if (!condition.enabled) return '';

  const source = fields.find((item) => item.id === condition.sourceId);
  if (!source) return 'Visible si el campo de origen existe';

  const sourceLabel = source.label.trim() || 'Campo sin título';
  if (condition.operator === 'answered') {
    return `Visible si «${sourceLabel}» tiene respuesta`;
  }
  if (condition.operator === 'empty') {
    return `Visible si «${sourceLabel}» está vacío`;
  }

  let expectedLabel = 'elige un valor';
  if (condition.value.trim() !== '') {
    if (source.type === 'select') {
      const option = (source.validation.options ?? []).find(
        (item) => item.id === condition.value,
      );
      expectedLabel = option?.label.trim() || 'opción no disponible';
    } else if (source.type === 'date') {
      expectedLabel = formatDate(condition.value);
    } else if (source.type === 'number' && Number.isFinite(Number(condition.value))) {
      expectedLabel = formatNumber(Number(condition.value));
    } else {
      expectedLabel = condition.value;
    }
  }

  return `Visible si «${sourceLabel}» ${OPERATOR_LABELS[condition.operator]} «${expectedLabel}»`;
}
