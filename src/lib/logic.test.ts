import { describe, expect, it } from 'vitest';
import {
  computeVisibility,
  createConditionForSource,
  describeCondition,
  evaluateCondition,
  getAvailableSources,
  normalizeConditionValue,
  wouldCreateCycle,
} from './logic';
import { createSeedSchema, noCondition } from './schema';
import type {
  ConditionOperator,
  FieldType,
  FieldValidation,
  FormField,
  FormValues,
  VisibilityCondition,
} from '../types';

function makeField(
  id: string,
  type: FieldType,
  visibility: VisibilityCondition = noCondition(),
  validation: FieldValidation = {},
): FormField {
  return {
    id,
    type,
    label: id,
    helpText: '',
    placeholder: '',
    required: false,
    validation:
      type === 'select' && !validation.options
        ? {
            ...validation,
            options: [
              { id: 'empresa', label: 'Empresa' },
              { id: 'persona', label: 'Persona física' },
            ],
          }
        : validation,
    visibility,
  };
}

function dependsOn(
  sourceId: string,
  operator: ConditionOperator = 'equals',
  value = '',
): VisibilityCondition {
  return { enabled: true, sourceId, operator, value };
}

describe('computeVisibility · dependencias encadenadas', () => {
  // A (select) -> B (texto) -> C (número) -> D (fecha)
  const fields: FormField[] = [
    makeField('A', 'select'),
    makeField('B', 'text', dependsOn('A', 'equals', 'empresa')),
    makeField('C', 'number', dependsOn('B', 'answered')),
    makeField('D', 'date', dependsOn('C', 'gt', '100')),
  ];

  it('oculta los dependientes cuando el primer campo aún no cumple la condición', () => {
    expect(computeVisibility(fields, {})).toEqual({
      A: true,
      B: false,
      C: false,
      D: false,
    });
  });

  it('activa cada eslabón a medida que se completan los anteriores', () => {
    expect(computeVisibility(fields, { A: 'empresa' })).toEqual({
      A: true,
      B: true,
      C: false,
      D: false,
    });

    expect(computeVisibility(fields, { A: 'empresa', B: 'Estudio Norte' })).toEqual({
      A: true,
      B: true,
      C: true,
      D: false,
    });

    expect(
      computeVisibility(fields, { A: 'empresa', B: 'Estudio Norte', C: '150' }),
    ).toEqual({
      A: true,
      B: true,
      C: true,
      D: true,
    });
  });

  it('oculta toda la cadena si un eslabón intermedio deja de ser visible aunque conserve su valor', () => {
    const visibility = computeVisibility(fields, {
      A: 'persona',
      B: 'Estudio Norte',
      C: '150',
      D: '2027-01-01',
    });
    expect(visibility).toEqual({ A: true, B: false, C: false, D: false });
  });

  it('un campo con espacios en blanco no cuenta como respondido', () => {
    const visibility = computeVisibility(fields, { A: 'empresa', B: '   ', C: '150' });
    expect(visibility.B).toBe(true);
    expect(visibility.C).toBe(false);
    expect(visibility.D).toBe(false);
  });

  it('evalúa correctamente el umbral numérico del último eslabón', () => {
    expect(
      computeVisibility(fields, { A: 'empresa', B: 'Estudio', C: '100' }).D,
    ).toBe(false);
    expect(
      computeVisibility(fields, { A: 'empresa', B: 'Estudio', C: '100.01' }).D,
    ).toBe(true);
    expect(
      computeVisibility(fields, { A: 'empresa', B: 'Estudio', C: '9' }).D,
    ).toBe(false);
  });
});

describe('computeVisibility · seguridad ante ciclos', () => {
  it('no entra en bucle infinito con un ciclo de dos campos', () => {
    const fields: FormField[] = [
      makeField('A', 'text', dependsOn('B', 'answered')),
      makeField('B', 'text', dependsOn('A', 'answered')),
      makeField('C', 'text', dependsOn('B', 'answered')),
      makeField('D', 'text'),
    ];

    const visibility = computeVisibility(fields, { A: 'hola', B: 'mundo' });
    expect(visibility.A).toBe(false);
    expect(visibility.B).toBe(false);
    expect(visibility.C).toBe(false);
    expect(visibility.D).toBe(true);
  });

  it('corta también autodependencias y ciclos de tres nodos', () => {
    const fields: FormField[] = [
      makeField('self', 'text', dependsOn('self', 'answered')),
      makeField('x', 'text', dependsOn('z', 'answered')),
      makeField('y', 'text', dependsOn('x', 'answered')),
      makeField('z', 'text', dependsOn('y', 'answered')),
      makeField('free', 'text'),
    ];

    const visibility = computeVisibility(fields, { self: 'a', x: 'b', y: 'c', z: 'd' });
    expect(visibility).toEqual({
      self: false,
      x: false,
      y: false,
      z: false,
      free: true,
    });
  });

  it('resuelve sin problemas las cadenas válidas que conviven con un ciclo', () => {
    const fields: FormField[] = [
      makeField('A', 'text', dependsOn('B', 'answered')),
      makeField('B', 'text', dependsOn('A', 'answered')),
      makeField('raiz', 'text'),
      makeField('hijo', 'text', dependsOn('raiz', 'answered')),
      makeField('nieto', 'text', dependsOn('hijo', 'answered')),
    ];

    const visibility = computeVisibility(fields, {
      A: 'x',
      B: 'y',
      raiz: 'ok',
      hijo: 'ok',
    });
    expect(visibility.A).toBe(false);
    expect(visibility.B).toBe(false);
    expect(visibility.raiz).toBe(true);
    expect(visibility.hijo).toBe(true);
    expect(visibility.nieto).toBe(true);
  });
});

describe('evaluateCondition · operadores', () => {
  const values: FormValues = {};

  it('select: igual, distinto, respondido y vacío', () => {
    const select = makeField('tipo', 'select');
    values.tipo = 'empresa';
    expect(evaluateCondition(select, dependsOn('tipo', 'equals', 'empresa'), values)).toBe(true);
    expect(evaluateCondition(select, dependsOn('tipo', 'not_equals', 'persona'), values)).toBe(true);
    expect(evaluateCondition(select, dependsOn('tipo', 'answered'), values)).toBe(true);
    expect(evaluateCondition(select, dependsOn('tipo', 'empty'), values)).toBe(false);

    values.tipo = '';
    expect(evaluateCondition(select, dependsOn('tipo', 'equals', 'empresa'), values)).toBe(false);
    expect(evaluateCondition(select, dependsOn('tipo', 'empty'), values)).toBe(true);
  });

  it('select: una opción inexistente o un valor vacío nunca activan la regla', () => {
    const select = makeField('tipo', 'select');
    values.tipo = 'empresa';
    expect(evaluateCondition(select, dependsOn('tipo', 'equals', 'borrada'), values)).toBe(false);
    expect(evaluateCondition(select, dependsOn('tipo', 'not_equals', 'borrada'), values)).toBe(false);
    expect(evaluateCondition(select, dependsOn('tipo', 'equals', ''), values)).toBe(false);
  });

  it('texto: igual, distinto y contiene sin distinguir mayúsculas', () => {
    const text = makeField('nombre', 'text');
    values.nombre = 'Estudio Norte';
    expect(evaluateCondition(text, dependsOn('nombre', 'equals', 'Estudio Norte'), values)).toBe(true);
    expect(evaluateCondition(text, dependsOn('nombre', 'equals', '  Estudio Norte  '), values)).toBe(true);
    expect(evaluateCondition(text, dependsOn('nombre', 'equals', 'estudio norte'), values)).toBe(false);
    expect(evaluateCondition(text, dependsOn('nombre', 'not_equals', 'Otro'), values)).toBe(true);
    expect(evaluateCondition(text, dependsOn('nombre', 'not_equals', 'Estudio Norte'), values)).toBe(false);
    expect(evaluateCondition(text, dependsOn('nombre', 'contains', 'NORTE'), values)).toBe(true);
    expect(evaluateCondition(text, dependsOn('nombre', 'contains', 'sur'), values)).toBe(false);
    values.nombre = '';
    expect(evaluateCondition(text, dependsOn('nombre', 'not_equals', 'Otro'), values)).toBe(false);
  });

  it('número: comparaciones numéricas reales, no alfabéticas', () => {
    const number = makeField('presupuesto', 'number');
    values.presupuesto = '9';
    expect(evaluateCondition(number, dependsOn('presupuesto', 'gt', '10'), values)).toBe(false);
    values.presupuesto = '10.5';
    expect(evaluateCondition(number, dependsOn('presupuesto', 'gt', '10'), values)).toBe(true);
    expect(evaluateCondition(number, dependsOn('presupuesto', 'lt', '10'), values)).toBe(false);
    expect(evaluateCondition(number, dependsOn('presupuesto', 'equals', '10.50'), values)).toBe(true);
    expect(evaluateCondition(number, dependsOn('presupuesto', 'gt', 'abc'), values)).toBe(false);
  });

  it('fecha: comparaciones cronológicas ISO', () => {
    const date = makeField('inicio', 'date');
    values.inicio = '2027-02-01';
    expect(evaluateCondition(date, dependsOn('inicio', 'gt', '2027-01-15'), values)).toBe(true);
    expect(evaluateCondition(date, dependsOn('inicio', 'lt', '2027-12-31'), values)).toBe(true);
    expect(evaluateCondition(date, dependsOn('inicio', 'equals', '2027-02-01'), values)).toBe(true);
    expect(evaluateCondition(date, dependsOn('inicio', 'gt', 'no-es-fecha'), values)).toBe(false);
  });

  it('archivo: solo respondido o vacío', () => {
    const file = makeField('adjunto', 'file');
    values.adjunto = [];
    expect(evaluateCondition(file, dependsOn('adjunto', 'empty'), values)).toBe(true);
    values.adjunto = [new File(['x'], 'a.pdf', { type: 'application/pdf' })];
    expect(evaluateCondition(file, dependsOn('adjunto', 'answered'), values)).toBe(true);
    expect(evaluateCondition(file, dependsOn('adjunto', 'empty'), values)).toBe(false);
  });
});

describe('prevención de ciclos en el editor', () => {
  const seed = createSeedSchema();

  it('detecta qué dependencias cerrarían un ciclo', () => {
    expect(wouldCreateCycle(seed.fields, 'razon-social', 'razon-social')).toBe(true);
    expect(wouldCreateCycle(seed.fields, 'razon-social', 'cif')).toBe(true);
    expect(wouldCreateCycle(seed.fields, 'tipo', 'razon-social')).toBe(true);
    expect(wouldCreateCycle(seed.fields, 'tipo', 'cif')).toBe(true);
    expect(wouldCreateCycle(seed.fields, 'tipo', 'documento')).toBe(true);
    expect(wouldCreateCycle(seed.fields, 'razon-social', 'presupuesto')).toBe(false);
    expect(wouldCreateCycle(seed.fields, 'tipo', 'nombre')).toBe(false);
    expect(wouldCreateCycle(seed.fields, 'documento', 'razon-social')).toBe(false);
  });

  it('solo ofrece campos origen que no crean dependencias circulares', () => {
    const forRazon = getAvailableSources(seed.fields, 'razon-social').map((field) => field.id);
    expect(forRazon).not.toContain('razon-social');
    expect(forRazon).not.toContain('cif');
    expect(forRazon).toEqual(
      expect.arrayContaining(['nombre', 'tipo', 'presupuesto', 'fecha-inicio', 'documento']),
    );

    // «tipo» es la raíz de la cadena: todos dependen de él salvo «nombre».
    const forTipo = getAvailableSources(seed.fields, 'tipo').map((field) => field.id);
    expect(forTipo).toEqual(['nombre']);
  });
});

describe('utilidades de condiciones', () => {
  const seed = createSeedSchema();

  it('describe las condiciones en lenguaje natural', () => {
    const [nombre, tipo, razon, cif, presupuesto, fecha, documento] = seed.fields;
    expect(describeCondition(nombre, seed.fields)).toBe('');
    expect(describeCondition(tipo, seed.fields)).toBe('');
    expect(describeCondition(razon, seed.fields)).toBe(
      'Visible si «Tipo de solicitante» es igual a «Empresa»',
    );
    expect(describeCondition(cif, seed.fields)).toBe(
      'Visible si «Razón social» tiene respuesta',
    );
    expect(describeCondition(presupuesto, seed.fields)).toBe(
      'Visible si «Tipo de solicitante» es igual a «Empresa»',
    );
    expect(describeCondition(fecha, seed.fields)).toBe(
      'Visible si «Presupuesto estimado (€)» tiene respuesta',
    );
    expect(describeCondition(documento, seed.fields)).toBe(
      'Visible si «Presupuesto estimado (€)» es mayor que «10.000»',
    );
  });

  it('crea condiciones coherentes con el tipo del campo origen', () => {
    const select = makeField('tipo', 'select');
    expect(createConditionForSource(select)).toEqual({
      enabled: true,
      sourceId: 'tipo',
      operator: 'equals',
      value: 'empresa',
    });

    const file = makeField('adjunto', 'file');
    expect(createConditionForSource(file)).toEqual({
      enabled: true,
      sourceId: 'adjunto',
      operator: 'answered',
      value: '',
    });

    expect(normalizeConditionValue(select, 'answered', 'empresa')).toBe('');
    expect(normalizeConditionValue(select, 'not_equals', 'empresa')).toBe('empresa');
    expect(normalizeConditionValue(select, 'equals', 'ya-no-existe')).toBe('empresa');
    expect(normalizeConditionValue(file, 'answered', 'x')).toBe('');
  });

  it('describe una condición sin valor como pendiente', () => {
    const fields = [
      makeField('origen', 'text'),
      makeField('destino', 'text', dependsOn('origen', 'equals', '')),
    ];
    fields[0].label = 'Origen';
    fields[1].label = 'Destino';
    expect(describeCondition(fields[1], fields)).toBe(
      'Visible si «Origen» es igual a «elige un valor»',
    );
  });
});
