import { describe, expect, it } from 'vitest';
import {
  createEmptySchema,
  createField,
  createSeedSchema,
  duplicateField,
  importSchema,
  schemaFileName,
  serializeSchema,
} from './schema';
import { computeVisibility } from './logic';
import { FIELD_TYPES, type FormField } from '../types';

function rawField(overrides: Record<string, unknown>): Record<string, unknown> {
  return {
    id: 'campo',
    type: 'text',
    label: 'Campo',
    helpText: '',
    placeholder: '',
    required: false,
    validation: {},
    visibility: { enabled: false, sourceId: null, operator: 'equals', value: '' },
    ...overrides,
  };
}

function importFields(fields: unknown[]) {
  return importSchema({ version: 1, title: 'Prueba', description: '', fields });
}

describe('creación de campos y esquema', () => {
  it('el esquema de ejemplo incluye los cinco tipos y cadenas condicionales válidas', () => {
    const schema = createSeedSchema();
    expect(schema.fields).toHaveLength(7);
    expect(new Set(schema.fields.map((field) => field.type))).toEqual(new Set(FIELD_TYPES));
    expect(schema.fields.filter((field) => field.visibility.enabled)).toHaveLength(5);

    // Con «Empresa» y presupuesto 12000 se muestran también los eslabones encadenados.
    const visibility = computeVisibility(schema.fields, {
      tipo: 'empresa',
      'razon-social': 'Estudio Norte S.L.',
      presupuesto: '12000',
    });
    expect(visibility).toEqual({
      nombre: true,
      tipo: true,
      'razon-social': true,
      cif: true,
      presupuesto: true,
      'fecha-inicio': true,
      documento: true,
    });

    // Con «Persona física» toda la cadena queda oculta aunque hubiera valores previos.
    const persona = computeVisibility(schema.fields, {
      tipo: 'persona-fisica',
      'razon-social': 'Estudio Norte S.L.',
      presupuesto: '12000',
    });
    expect(persona).toEqual({
      nombre: true,
      tipo: true,
      'razon-social': false,
      cif: false,
      presupuesto: false,
      'fecha-inicio': false,
      documento: false,
    });
  });

  it('genera etiquetas únicas al añadir campos del mismo tipo', () => {
    const first = createField('text', []);
    const second = createField('text', [first]);
    const third = createField('text', [first, second]);
    expect([first.label, second.label, third.label]).toEqual([
      'Campo de texto',
      'Campo de texto 2',
      'Campo de texto 3',
    ]);
    expect(new Set([first.id, second.id, third.id]).size).toBe(3);
  });

  it('crea valores por defecto coherentes para cada tipo', () => {
    const number = createField('number');
    expect(number.validation).toEqual({});
    expect(number.placeholder).toBe('Ej. 0');

    const select = createField('select');
    expect(select.validation.options).toHaveLength(2);
    expect(select.validation.options?.[0].id).toBeTruthy();

    const date = createField('date');
    expect(date.validation).toEqual({});
    expect(date.placeholder).toBe('');

    const file = createField('file');
    expect(file.validation).toEqual({ accept: 'pdf, png, jpg', maxSizeMb: 5 });
    expect(file.helpText).toContain('Máximo 5 MB');
  });

  it('duplica un campo con id, opciones y etiqueta nuevos sin mutar el original', () => {
    const select = createField('select');
    const copy = duplicateField(select, [select]);
    expect(copy.id).not.toBe(select.id);
    expect(copy.label).toBe('Campo de selección (copia)');
    expect(copy.validation.options).not.toBe(select.validation.options);
    expect(copy.validation.options?.[0].id).not.toBe(select.validation.options?.[0].id);
    expect(copy.validation.options?.[0].label).toBe(select.validation.options?.[0].label);

    const secondCopy = duplicateField(select, [select, copy]);
    expect(secondCopy.label).toBe('Campo de selección (copia) 2');
  });

  it('crea un esquema vacío válido', () => {
    const empty = createEmptySchema();
    expect(empty.fields).toEqual([]);
    expect(empty.title).toBe('Formulario sin título');
    expect(empty.version).toBe(1);
  });

  it('genera nombres de archivo seguros a partir del título', () => {
    expect(schemaFileName('Solicitud de proyecto')).toBe('solicitud-de-proyecto.schema.json');
    expect(schemaFileName('  ¡Encuesta de satisfacción 2026!  ')).toBe(
      'encuesta-de-satisfaccion-2026.schema.json',
    );
    expect(schemaFileName('***')).toBe('formulario.schema.json');
  });
});

describe('exportar e importar JSON', () => {
  it('exporta un JSON legible y lo reimporta sin perder información', () => {
    const original = createSeedSchema();
    const json = serializeSchema(original);
    expect(json).toContain('\n  "fields": [');

    const result = importSchema(JSON.parse(json) as unknown);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.warnings).toEqual([]);
    expect(result.schema.title).toBe(original.title);
    expect(result.schema.description).toBe(original.description);
    expect(result.schema.fields).toEqual(original.fields);
  });

  it('rechaza entradas que no son un esquema válido con mensajes claros', () => {
    expect(importSchema(null)).toMatchObject({ ok: false });
    expect(importSchema([])).toMatchObject({ ok: false });
    expect(importSchema({ title: 'Sin campos' })).toMatchObject({
      ok: false,
      error: expect.stringContaining('fields'),
    });
    expect(importSchema({ fields: {} })).toMatchObject({ ok: false });

    const badType = importFields([rawField({ type: 'color' })]);
    expect(badType).toMatchObject({
      ok: false,
      error: expect.stringContaining('«color»'),
    });

    const notObject = importFields([rawField({}), 'hola']);
    expect(notObject).toMatchObject({ ok: false, error: expect.stringContaining('campo 2') });

    const tooMany = importFields(Array.from({ length: 151 }, (_, i) => rawField({ id: `f${i}` })));
    expect(tooMany).toMatchObject({ ok: false, error: expect.stringContaining('151') });
  });

  it('normaliza tipos, opciones, valores por defecto e ids duplicados', () => {
    const result = importFields([
      rawField({
        id: 'mismo',
        label: '  ',
        type: 'select',
        required: 'sí',
        validation: { options: ['Primera', { id: 'b', label: 'Segunda' }, { label: 'Tercera' }] },
      }),
      rawField({ id: 'mismo', type: 'date', validation: { minDate: '2026-01-01', maxDate: 'no' } }),
      rawField({
        type: 'file',
        validation: { accept: ' pdf , .png ', maxSizeMb: -3 },
        visibility: { enabled: true, sourceId: null, operator: 'inventado', value: 123 },
      }),
    ]);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const [select, date, file] = result.schema.fields;

    expect(select.label).toBe('Campo sin título');
    expect(select.required).toBe(false);
    expect(select.validation.options).toEqual([
      { id: expect.any(String), label: 'Primera' },
      { id: 'b', label: 'Segunda' },
      { id: expect.any(String), label: 'Tercera' },
    ]);
    expect(date.id).not.toBe('mismo');
    expect(date.validation).toEqual({ minDate: '2026-01-01' });
    expect(file.validation).toEqual({ accept: 'pdf , .png' });
    expect(file.visibility.enabled).toBe(false);
    expect(result.warnings.some((warning) => warning.includes('sin campo de origen'))).toBe(true);
  });
});

describe('importación · condiciones y ciclos', () => {
  it('desactiva la regla que cierra un ciclo y conserva el resto de la cadena', () => {
    const result = importFields([
      rawField({
        id: 'A',
        label: 'A',
        visibility: { enabled: true, sourceId: 'B', operator: 'equals', value: 'x' },
      }),
      rawField({
        id: 'B',
        label: 'B',
        visibility: { enabled: true, sourceId: 'A', operator: 'equals', value: 'y' },
      }),
      rawField({
        id: 'C',
        label: 'C',
        visibility: { enabled: true, sourceId: 'B', operator: 'answered', value: '' },
      }),
      rawField({ id: 'D', label: 'D' }),
    ]);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const [A, B, C] = result.schema.fields;

    expect(B.visibility.enabled).toBe(false);
    expect(A.visibility.enabled).toBe(true);
    expect(C.visibility.enabled).toBe(true);
    expect(result.warnings).toEqual([
      expect.stringContaining('dependencia circular'),
    ]);

    // El grafo saneado ya es acíclico y se evalúa sin bucles.
    const values = { B: 'x' };
    expect(computeVisibility(result.schema.fields, values)).toEqual({
      A: true,
      B: true,
      C: true,
      D: true,
    });
    expect(computeVisibility(result.schema.fields, {})).toEqual({
      A: false,
      B: true,
      C: false,
      D: true,
    });
  });

  it('desactiva autodependencias y referencias a campos inexistentes', () => {
    const result = importFields([
      rawField({
        id: 'self',
        label: 'Auto',
        visibility: { enabled: true, sourceId: 'self', operator: 'answered', value: '' },
      }),
      rawField({
        id: 'huerfano',
        label: 'Huérfano',
        visibility: { enabled: true, sourceId: 'fantasma', operator: 'answered', value: '' },
      }),
      rawField({
        id: 'normal',
        label: 'Normal',
        visibility: { enabled: true, sourceId: 'fantasma', operator: 'answered', value: '' },
      }),
    ]);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.schema.fields.every((field) => !field.visibility.enabled)).toBe(true);
    expect(result.warnings.filter((w) => w.includes('desactivó'))).toHaveLength(3);
  });

  it('corrige operadores incompatibles con el tipo del campo origen', () => {
    const result = importFields([
      rawField({ id: 'adjunto', type: 'file', label: 'Adjunto' }),
      rawField({
        id: 'dependiente',
        label: 'Dependiente',
        visibility: { enabled: true, sourceId: 'adjunto', operator: 'gt', value: '10' },
      }),
    ]);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const dependiente = result.schema.fields[1];
    expect(dependiente.visibility).toEqual({
      enabled: true,
      sourceId: 'adjunto',
      operator: 'answered',
      value: '',
    });
    expect(result.warnings.some((warning) => warning.includes('operador'))).toBe(true);

    const fileValue = [new File(['x'], 'a.pdf', { type: 'application/pdf' })];
    expect(
      computeVisibility(result.schema.fields, { adjunto: fileValue }).dependiente,
    ).toBe(true);
    expect(computeVisibility(result.schema.fields, { adjunto: [] }).dependiente).toBe(false);
  });

  it('limpia valores de condición que ya no son válidos pero mantiene la regla activa', () => {
    const result = importFields([
      rawField({
        id: 'tipo',
        type: 'select',
        label: 'Tipo',
        validation: {
          options: [
            { id: 'a', label: 'A' },
            { id: 'b', label: 'B' },
          ],
        },
      }),
      rawField({
        id: 'dependiente',
        label: 'Dependiente',
        visibility: { enabled: true, sourceId: 'tipo', operator: 'equals', value: 'borrada' },
      }),
    ]);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const dependiente = result.schema.fields[1];
    expect(dependiente.visibility.enabled).toBe(true);
    expect(dependiente.visibility.value).toBe('');
    expect(result.warnings.some((warning) => warning.includes('opción'))).toBe(true);
    expect(
      computeVisibility(result.schema.fields, { tipo: 'a' }).dependiente,
    ).toBe(false);
  });

  it('elimina un segundo ciclo encadenado sin dejar de aceptar las aristas válidas', () => {
    const make = (id: string, sourceId: string): FormField =>
      rawField({
        id,
        label: id,
        visibility: { enabled: true, sourceId, operator: 'answered', value: '' },
      }) as unknown as FormField;

    // 1 -> 2 -> 3 -> 1 es un ciclo de tres; 4 -> 2 es una cadena válida.
    const result = importFields([
      make('1', '2'),
      make('2', '3'),
      make('3', '1'),
      make('4', '2'),
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const enabled = result.schema.fields.filter((field) => field.visibility.enabled);
    expect(enabled.map((field) => field.id)).toEqual(['1', '2', '4']);
    expect(result.warnings).toHaveLength(1);
    expect(computeVisibility(result.schema.fields, {})).toEqual({
      '1': false,
      '2': false,
      '3': true,
      '4': false,
    });
  });
});
