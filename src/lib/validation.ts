import { TEXT_FORMAT_PATTERNS } from '../fieldCatalog';
import type { FieldType, FieldValidation, FieldValue, FormField } from '../types';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function getEmptyValue(type: FieldType): FieldValue {
  return type === 'file' ? [] : '';
}

export function isAnswered(_field: FormField, value: FieldValue | undefined): boolean {
  if (Array.isArray(value)) return value.length > 0;
  return typeof value === 'string' && value.trim() !== '';
}

export function isIsoDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function isValidRegex(pattern: string | undefined): boolean {
  if (!pattern || pattern.trim() === '') return false;
  try {
    new RegExp(pattern);
    return true;
  } catch {
    return false;
  }
}

export function parseAcceptList(accept: string | undefined): string[] {
  return (accept ?? '')
    .split(/[,\s;]+/)
    .map((token) => token.trim().toLowerCase().replace(/^\./, ''))
    .filter(Boolean);
}

function isValidHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function fileMatchesTokens(file: File, tokens: string[]): boolean {
  if (tokens.length === 0) return true;
  const name = file.name.toLowerCase();
  const extension = name.includes('.') ? name.split('.').pop() ?? '' : '';
  const mime = (file.type || '').toLowerCase();

  return tokens.some((token) => {
    if (token === '*' || token === '*/*') return true;
    if (token.includes('/')) {
      if (token.endsWith('/*')) return mime.startsWith(token.slice(0, -1));
      return mime === token;
    }
    return extension === token;
  });
}

/**
 * Valida un campo visible y devuelve el primer mensaje de error, o null si es válido.
 * Las reglas de formato personalizadas con una expresión regular inválida se omiten
 * (el editor avisa de que la expresión no es válida).
 */
export function validateField(field: FormField, value: FieldValue | undefined): string | null {
  const v = field.validation;
  const raw = typeof value === 'string' ? value : '';
  const answered = isAnswered(field, value);

  if (!answered) {
    if (!field.required) return null;
    switch (field.type) {
      case 'file':
        return 'Adjunta al menos un archivo.';
      case 'select':
        return 'Selecciona una opción.';
      case 'date':
        return 'Indica una fecha.';
      case 'number':
        return 'Introduce un número.';
      default:
        return 'Este campo es obligatorio.';
    }
  }

  switch (field.type) {
    case 'text': {
      const text = raw.trim();
      if (v.minLength !== undefined && text.length < v.minLength) {
        return `Escribe al menos ${v.minLength} ${v.minLength === 1 ? 'carácter' : 'caracteres'}.`;
      }
      if (v.maxLength !== undefined && text.length > v.maxLength) {
        return `No superes los ${v.maxLength} caracteres.`;
      }

      const format = v.format ?? 'free';
      if (format === 'free') return null;
      if (format === 'email') {
        return new RegExp(TEXT_FORMAT_PATTERNS.email).test(text)
          ? null
          : 'Introduce un correo electrónico válido.';
      }
      if (format === 'letters') {
        return new RegExp(TEXT_FORMAT_PATTERNS.letters).test(text)
          ? null
          : 'Usa solo letras.';
      }
      if (format === 'digits') {
        return new RegExp(TEXT_FORMAT_PATTERNS.digits).test(text) ? null : 'Usa solo números.';
      }
      if (format === 'url') {
        return isValidHttpUrl(text)
          ? null
          : 'Introduce una URL válida que empiece por http:// o https://.';
      }
      if (format === 'custom') {
        if (!isValidRegex(v.pattern)) return null;
        return new RegExp(v.pattern as string).test(text)
          ? null
          : 'El valor no coincide con el formato esperado.';
      }
      return null;
    }

    case 'number': {
      const numeric = Number(raw);
      if (raw.trim() === '' || !Number.isFinite(numeric)) {
        return 'Introduce un número válido.';
      }
      if (v.min !== undefined && numeric < v.min) {
        return `El valor debe ser mayor o igual que ${formatNumber(v.min)}.`;
      }
      if (v.max !== undefined && numeric > v.max) {
        return `El valor debe ser menor o igual que ${formatNumber(v.max)}.`;
      }
      return null;
    }

    case 'select': {
      const options = v.options ?? [];
      if (options.length === 0) return 'Este campo aún no tiene opciones configuradas.';
      if (!options.some((option) => option.id === raw)) {
        return 'Selecciona una opción válida.';
      }
      return null;
    }

    case 'date': {
      if (!isIsoDate(raw)) return 'Introduce una fecha válida.';
      if (v.minDate && raw < v.minDate) {
        return `La fecha debe ser ${formatDate(v.minDate)} o posterior.`;
      }
      if (v.maxDate && raw > v.maxDate) {
        return `La fecha debe ser ${formatDate(v.maxDate)} o anterior.`;
      }
      return null;
    }

    case 'file': {
      const files = Array.isArray(value) ? value : [];
      const tokens = parseAcceptList(v.accept);
      if (tokens.length > 0) {
        const invalid = files.find((file) => !fileMatchesTokens(file, tokens));
        if (invalid) {
          return `El archivo «${invalid.name}» no tiene un formato permitido. Usa: ${tokens.join(', ')}.`;
        }
      }
      if (v.maxSizeMb !== undefined) {
        const limit = v.maxSizeMb * 1024 * 1024;
        const tooLarge = files.find((file) => file.size > limit);
        if (tooLarge) {
          return `El archivo «${tooLarge.name}» supera el máximo de ${formatNumber(v.maxSizeMb)} MB.`;
        }
      }
      return null;
    }
  }
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('es-ES', { maximumFractionDigits: 4 }).format(value);
}

export function formatDate(value: string): string {
  if (!isIsoDate(value)) return value;
  const [year, month, day] = value.split('-');
  return `${day}/${month}/${year}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

/** Resumen corto de las restricciones para mostrar en el lienzo. */
export function describeValidation(type: FieldType, v: FieldValidation): string {
  switch (type) {
    case 'text': {
      const parts: string[] = [];
      if (v.minLength !== undefined && v.maxLength !== undefined) {
        parts.push(`Entre ${v.minLength} y ${v.maxLength} caracteres`);
      } else if (v.minLength !== undefined) {
        parts.push(`Mínimo ${v.minLength} caracteres`);
      } else if (v.maxLength !== undefined) {
        parts.push(`Máximo ${v.maxLength} caracteres`);
      }
      if (v.format && v.format !== 'free') {
        const labels: Record<string, string> = {
          email: 'Formato correo',
          letters: 'Solo letras',
          digits: 'Solo números',
          url: 'Formato URL',
          custom: 'Patrón personalizado',
        };
        parts.push(labels[v.format] ?? 'Formato');
      }
      return parts.join(' · ') || 'Sin restricciones';
    }
    case 'number': {
      if (v.min !== undefined && v.max !== undefined) {
        return `Entre ${formatNumber(v.min)} y ${formatNumber(v.max)}`;
      }
      if (v.min !== undefined) return `Mínimo ${formatNumber(v.min)}`;
      if (v.max !== undefined) return `Máximo ${formatNumber(v.max)}`;
      return 'Sin restricciones';
    }
    case 'select': {
      const count = v.options?.length ?? 0;
      return count === 1 ? '1 opción' : `${count} opciones`;
    }
    case 'date': {
      if (v.minDate && v.maxDate) return `Entre ${formatDate(v.minDate)} y ${formatDate(v.maxDate)}`;
      if (v.minDate) return `Desde ${formatDate(v.minDate)}`;
      if (v.maxDate) return `Hasta ${formatDate(v.maxDate)}`;
      return 'Sin restricciones';
    }
    case 'file': {
      const tokens = parseAcceptList(v.accept).map((token) => token.toUpperCase());
      const size = v.maxSizeMb !== undefined ? `Máx. ${formatNumber(v.maxSizeMb)} MB` : '';
      const formats = tokens.length > 0 ? tokens.join(', ') : '';
      return [formats, size].filter(Boolean).join(' · ') || 'Cualquier archivo';
    }
  }
}
