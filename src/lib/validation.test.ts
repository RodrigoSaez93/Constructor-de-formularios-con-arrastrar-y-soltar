import { describe, expect, it } from 'vitest';
import {
  describeValidation,
  formatDate,
  formatFileSize,
  formatNumber,
  isIsoDate,
  isValidRegex,
  parseAcceptList,
  validateField,
} from './validation';
import { createField } from './schema';
import type { FieldType, FieldValidation, FormField } from '../types';

function field(
  type: FieldType,
  validation: FieldValidation = {},
  overrides: Partial<FormField> = {},
): FormField {
  return { ...createField(type), validation, ...overrides };
}

describe('validación de campos de texto', () => {
  const required = { required: true };

  it('aplica obligatoriedad tratando los espacios como vacío', () => {
    const text = field('text', { format: 'free' }, required);
    expect(validateField(text, '')).toBe('Este campo es obligatorio.');
    expect(validateField(text, '   ')).toBe('Este campo es obligatorio.');
    expect(validateField(field('text', { format: 'free' }), '')).toBeNull();
    expect(validateField(text, 'Ana')).toBeNull();
  });

  it('valida longitudes mínima y máxima', () => {
    const min = field('text', { minLength: 3 });
    expect(validateField(min, 'ab')).toBe('Escribe al menos 3 caracteres.');
    expect(validateField(min, 'abc')).toBeNull();

    const max = field('text', { maxLength: 5 });
    expect(validateField(max, 'abcdef')).toBe('No superes los 5 caracteres.');
    expect(validateField(max, '  abc  ')).toBeNull();

    const single = field('text', { minLength: 1 });
    expect(validateField(single, '')).toBeNull();
    expect(validateField({ ...single, required: true }, ' ')).toBe(
      'Este campo es obligatorio.',
    );
  });

  it('valida los formatos predefinidos', () => {
    const email = field('text', { format: 'email' });
    expect(validateField(email, 'ana@ejemplo.com')).toBeNull();
    expect(validateField(email, 'ana@ejemplo')).toBe(
      'Introduce un correo electrónico válido.',
    );
    expect(validateField(email, 'ana ejemplo@com')).toBe(
      'Introduce un correo electrónico válido.',
    );

    const letters = field('text', { format: 'letters' });
    expect(validateField(letters, 'José Núñez')).toBeNull();
    expect(validateField(letters, 'Ana 2')).toBe('Usa solo letras.');

    const digits = field('text', { format: 'digits' });
    expect(validateField(digits, '123456')).toBeNull();
    expect(validateField(digits, '12a')).toBe('Usa solo números.');

    const url = field('text', { format: 'url' });
    expect(validateField(url, 'https://ejemplo.com/ruta?x=1')).toBeNull();
    expect(validateField(url, 'http://localhost:3000')).toBeNull();
    expect(validateField(url, 'ejemplo.com')).toBe(
      'Introduce una URL válida que empiece por http:// o https://.',
    );
    expect(validateField(url, 'ftp://ejemplo.com')).toBe(
      'Introduce una URL válida que empiece por http:// o https://.',
    );
  });

  it('valida patrones personalizados e ignora expresiones regulares inválidas', () => {
    const custom = field('text', { format: 'custom', pattern: '^[A-Z]{3}-[0-9]{3}$' });
    expect(validateField(custom, 'ABC-123')).toBeNull();
    expect(validateField(custom, 'abc-123')).toBe(
      'El valor no coincide con el formato esperado.',
    );

    expect(isValidRegex('^[A-Z]+$')).toBe(true);
    expect(isValidRegex('[sin cerrar')).toBe(false);
    expect(isValidRegex('')).toBe(false);
    expect(isValidRegex(undefined)).toBe(false);

    const broken = field('text', { format: 'custom', pattern: '[sin cerrar' }, required);
    expect(validateField(broken, 'lo que sea')).toBeNull();
  });
});

describe('validación de campos numéricos', () => {
  it('rechaza valores no numéricos y respeta los límites inclusive', () => {
    const number = field('number', { min: 100, max: 500 });
    expect(validateField(number, '')).toBeNull();
    expect(validateField({ ...number, required: true }, '')).toBe('Introduce un número.');
    expect(validateField(number, 'abc')).toBe('Introduce un número válido.');
    expect(validateField(number, '99.99')).toBe('El valor debe ser mayor o igual que 100.');
    expect(validateField(number, '100')).toBeNull();
    expect(validateField(number, '500')).toBeNull();
    expect(validateField(number, '500.01')).toBe('El valor debe ser menor o igual que 500.');
    expect(validateField(number, '0')).toBe('El valor debe ser mayor o igual que 100.');
  });

  it('acepta notación decimal y negativa cuando no hay mínimo', () => {
    const number = field('number', { max: 10 });
    expect(validateField(number, '-3.5')).toBeNull();
    expect(validateField(number, '-3,5')).toBe('Introduce un número válido.');
    expect(validateField(number, '10.1')).toBe('El valor debe ser menor o igual que 10.');
  });
});

describe('validación de campos de selección', () => {
  const options = [
    { id: 'a', label: 'Opción A' },
    { id: 'b', label: 'Opción B' },
  ];

  it('exige una opción válida cuando es obligatorio', () => {
    const select = field('select', { options }, { required: true });
    expect(validateField(select, '')).toBe('Selecciona una opción.');
    expect(validateField(select, 'a')).toBeNull();
    expect(validateField(select, 'otra')).toBe('Selecciona una opción válida.');
  });

  it('avisa si el campo no tiene opciones configuradas', () => {
    const empty = field('select', { options: [] }, { required: true });
    expect(validateField(empty, '')).toBe('Selecciona una opción.');
    expect(validateField(empty, 'a')).toBe('Este campo aún no tiene opciones configuradas.');
  });
});

describe('validación de fechas', () => {
  it('comprueba fechas reales y límites inclusives', () => {
    const date = field('date', { minDate: '2026-01-01', maxDate: '2026-12-31' });
    expect(isIsoDate('2026-02-28')).toBe(true);
    expect(isIsoDate('2028-02-29')).toBe(true);
    expect(isIsoDate('2026-02-29')).toBe(false);
    expect(isIsoDate('01/02/2026')).toBe(false);

    expect(validateField(date, '')).toBeNull();
    expect(validateField({ ...date, required: true }, '')).toBe('Indica una fecha.');
    expect(validateField(date, '2026-02-30')).toBe('Introduce una fecha válida.');
    expect(validateField(date, '2025-12-31')).toBe(
      'La fecha debe ser 01/01/2026 o posterior.',
    );
    expect(validateField(date, '2027-01-01')).toBe(
      'La fecha debe ser 31/12/2026 o anterior.',
    );
    expect(validateField(date, '2026-01-01')).toBeNull();
    expect(validateField(date, '2026-12-31')).toBeNull();
    expect(formatDate('2026-03-05')).toBe('05/03/2026');
  });
});

describe('validación de archivos', () => {
  const pdf = (name = 'pliego.pdf', size = 4) =>
    new File([new Uint8Array(size)], name, { type: 'application/pdf' });

  it('valida obligatoriedad, extensión y tamaño', () => {
    const file = field('file', { accept: 'pdf, png, jpg', maxSizeMb: 1 }, { required: true });
    expect(validateField(file, [])).toBe('Adjunta al menos un archivo.');
    expect(validateField({ ...file, required: false }, [])).toBeNull();
    expect(validateField(file, [pdf()])).toBeNull();
    expect(validateField(file, [pdf('foto.png')])).toBeNull();
    expect(validateField(file, [pdf('script.exe')])).toBe(
      'El archivo «script.exe» no tiene un formato permitido. Usa: pdf, png, jpg.',
    );
    expect(validateField(file, [pdf('grande.pdf', 1024 * 1024 + 1)])).toBe(
      'El archivo «grande.pdf» supera el máximo de 1 MB.',
    );
    expect(validateField(file, [pdf('justo.pdf', 1024 * 1024)])).toBeNull();
  });

  it('admite tipos MIME y comodines, y acepta cualquier archivo sin filtros', () => {
    const byMime = field('file', { accept: 'application/pdf, image/*' });
    const image = new File(['x'], 'foto.sin-extension', { type: 'image/webp' });
    expect(validateField(byMime, [image])).toBeNull();
    expect(
      validateField(byMime, [new File(['x'], 'notas.txt', { type: 'text/plain' })]),
    ).toContain('no tiene un formato permitido');

    const any = field('file', {});
    expect(validateField(any, [new File(['x'], 'cualquiera.bin')])).toBeNull();
  });

  it('normaliza listas de extensiones y formatea tamaños', () => {
    expect(parseAcceptList(' .PDF, png ; jpg  ')).toEqual(['pdf', 'png', 'jpg']);
    expect(parseAcceptList('')).toEqual([]);
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(2048)).toBe('2 KB');
    expect(formatFileSize(5 * 1024 * 1024)).toBe('5,0 MB');
  });
});

describe('resúmenes legibles de validación', () => {
  it('resume las restricciones según el tipo', () => {
    expect(describeValidation('text', { minLength: 2, maxLength: 80 })).toBe(
      'Entre 2 y 80 caracteres',
    );
    expect(describeValidation('text', { maxLength: 20 })).toBe('Máximo 20 caracteres');
    expect(describeValidation('text', { format: 'email' })).toBe('Formato correo');
    expect(describeValidation('text', { format: 'free' })).toBe('Sin restricciones');

    expect(describeValidation('number', { min: 100, max: 500000 })).toBe(
      'Entre 100 y 500.000',
    );
    expect(describeValidation('number', { min: 10 })).toBe('Mínimo 10');
    expect(describeValidation('number', {})).toBe('Sin restricciones');

    expect(describeValidation('select', { options: [{ id: 'a', label: 'A' }] })).toBe(
      '1 opción',
    );
    expect(describeValidation('select', { options: [] })).toBe('0 opciones');

    expect(describeValidation('date', { minDate: '2026-01-01' })).toBe('Desde 01/01/2026');
    expect(describeValidation('date', { maxDate: '2026-12-31' })).toBe('Hasta 31/12/2026');
    expect(describeValidation('date', {})).toBe('Sin restricciones');

    expect(describeValidation('file', { accept: 'pdf, jpg', maxSizeMb: 5 })).toBe(
      'PDF, JPG · Máx. 5 MB',
    );
    expect(describeValidation('file', {})).toBe('Cualquier archivo');
    expect(formatNumber(12000)).toBe('12.000');
  });
});
