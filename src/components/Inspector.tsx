import { useEffect, useRef, useState } from 'react';
import {
  CircleAlert,
  Eye,
  FileText,
  GitBranch,
  Plus,
  Settings2,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_OPERATOR_BY_TYPE,
  FIELD_TYPE_LABELS,
  OPERATOR_LABELS,
  OPERATOR_NEEDS_VALUE,
  OPERATORS_BY_TYPE,
  TEXT_FORMAT_LABELS,
} from '../fieldCatalog';
import {
  createConditionForSource,
  describeCondition,
  getAvailableSources,
  normalizeConditionValue,
} from '../lib/logic';
import { makeId } from '../lib/schema';
import { isValidRegex } from '../lib/validation';
import type {
  ConditionOperator,
  FieldValidation,
  FormField,
  TextFormat,
  VisibilityCondition,
} from '../types';
import { FieldTypeIcon } from './FieldTypeIcon';

interface InspectorProps {
  field: FormField | null;
  fields: FormField[];
  onChange: (next: FormField) => void;
  onDelete: (id: string) => void;
}

/* ------------------------------ utilidades UI ----------------------------- */

function parseDraftNumber(raw: string, integer: boolean, min: number | undefined): number | undefined {
  const trimmed = raw.trim().replace(',', '.');
  if (trimmed === '') return undefined;
  const numeric = Number(trimmed);
  if (!Number.isFinite(numeric)) return undefined;
  const result = integer ? Math.floor(numeric) : numeric;
  return min !== undefined ? Math.max(min, result) : result;
}

interface NumberInputProps {
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  integer?: boolean;
  min?: number;
  placeholder?: string;
}

/**
 * Entrada numérica que conserva un borrador local mientras se escribe,
 * para poder teclear decimales (p. ej. «10.5») sin que el valor controlado
 * se coma el punto o los ceros intermedios.
 */
function NumberInput({
  value,
  onChange,
  integer = false,
  min,
  placeholder,
}: NumberInputProps) {
  const [draft, setDraft] = useState(value === undefined ? '' : String(value));

  useEffect(() => {
    setDraft((current) => {
      const parsed = parseDraftNumber(current, integer, min);
      if (parsed === value) return current;
      return value === undefined ? '' : String(value);
    });
  }, [value, integer, min]);

  return (
    <input
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      autoComplete="off"
      value={draft}
      placeholder={placeholder}
      onChange={(event) => {
        const raw = event.target.value;
        setDraft(raw);
        onChange(parseDraftNumber(raw, integer, min));
      }}
      onBlur={() => setDraft(value === undefined ? '' : String(value))}
    />
  );
}

/** Borrador de texto para el valor numérico de una condición (se guarda como string). */
function ConditionNumberInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const lastEmitted = useRef(value);

  useEffect(() => {
    if (value !== lastEmitted.current) {
      lastEmitted.current = value;
      setDraft(value);
    }
  }, [value]);

  return (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      value={draft}
      placeholder="Ej. 10000"
      onChange={(event) => {
        const raw = event.target.value;
        const normalized = raw.replace(',', '.');
        setDraft(raw);
        lastEmitted.current = normalized;
        onChange(normalized);
      }}
    />
  );
}

/* --------------------------------- panel --------------------------------- */

export function Inspector({ field, fields, onChange, onDelete }: InspectorProps) {
  if (!field) {
    return (
      <aside className="panel inspector" aria-label="Propiedades del campo">
        <div className="inspector-empty">
          <span className="eyebrow">Propiedades</span>
          <div className="inspector-empty__art" aria-hidden="true">
            <Settings2 size={28} strokeWidth={1.6} />
          </div>
          <h2>{fields.length === 0 ? 'Nada que configurar todavía' : 'Selecciona un campo'}</h2>
          <p>
            {fields.length === 0
              ? 'Añade tu primer campo al lienzo y aquí podrás ajustar su etiqueta, validación y visibilidad condicional.'
              : 'Elige un campo del lienzo para editar su etiqueta, reglas de validación y condiciones de visibilidad.'}
          </p>
        </div>
      </aside>
    );
  }

  return (
    <InspectorEditor
      key={field.id}
      field={field}
      fields={fields}
      onChange={onChange}
      onDelete={onDelete}
    />
  );
}

function InspectorEditor({
  field,
  fields,
  onChange,
  onDelete,
}: {
  field: FormField;
  fields: FormField[];
  onChange: (next: FormField) => void;
  onDelete: (id: string) => void;
}) {
  const label = field.label.trim() || 'Campo sin título';
  const v = field.validation;
  const vis = field.visibility;

  const update = (patch: Partial<FormField>) => onChange({ ...field, ...patch });

  const updateValidation = (patch: Partial<FieldValidation>) => {
    const next: FieldValidation = { ...field.validation, ...patch };
    (Object.keys(patch) as (keyof FieldValidation)[]).forEach((key) => {
      if (patch[key] === undefined) delete next[key];
    });
    update({ validation: next });
  };

  const updateVisibility = (patch: Partial<VisibilityCondition>) => {
    update({ visibility: { ...field.visibility, ...patch } });
  };

  const availableSources = getAvailableSources(fields, field.id);
  const source = vis.sourceId ? fields.find((item) => item.id === vis.sourceId) : undefined;
  const sourceOptions = source?.validation.options ?? [];
  const showValueEditor =
    vis.enabled && source !== undefined && OPERATOR_NEEDS_VALUE.includes(vis.operator);
  const selectOptionExists =
    source?.type === 'select' && sourceOptions.some((option) => option.id === vis.value);
  const conditionText = describeCondition(field, fields);

  const hasPlaceholder = field.type === 'text' || field.type === 'number' || field.type === 'select';
  const requiredDescription =
    field.type === 'file'
      ? 'La persona debe adjuntar al menos un archivo para poder enviar.'
      : field.type === 'select'
        ? 'Habrá que elegir una opción para poder enviar.'
        : 'La respuesta será necesaria para poder enviar el formulario.';

  const textRangeInvalid =
    v.minLength !== undefined && v.maxLength !== undefined && v.minLength > v.maxLength;
  const numberRangeInvalid = v.min !== undefined && v.max !== undefined && v.min > v.max;
  const dateRangeInvalid = Boolean(v.minDate && v.maxDate && v.minDate > v.maxDate);

  const textFormat = v.format ?? 'free';
  const pattern = v.pattern ?? '';
  const patternEmpty = pattern.trim() === '';
  const patternInvalid = !patternEmpty && !isValidRegex(pattern);

  /* --------------------------- opciones de select -------------------------- */

  const options = v.options ?? [];

  const addOption = () => {
    const usedLabels = new Set(options.map((option) => option.label.trim().toLowerCase()));
    let number = options.length + 1;
    let optionLabel = `Opción ${number}`;
    while (usedLabels.has(optionLabel.toLowerCase())) {
      number += 1;
      optionLabel = `Opción ${number}`;
    }
    updateValidation({
      options: [...options, { id: makeId('opt'), label: optionLabel }],
    });
  };

  const updateOption = (id: string, optionLabel: string) => {
    updateValidation({
      options: options.map((option) =>
        option.id === id ? { ...option, label: optionLabel } : option,
      ),
    });
  };

  const removeOption = (id: string) => {
    updateValidation({ options: options.filter((option) => option.id !== id) });
  };

  /* ------------------------------ visibilidad ------------------------------ */

  const alignCondition = (
    nextSource: FormField,
    operator: ConditionOperator,
    value: string,
  ): VisibilityCondition => {
    const allowed = OPERATORS_BY_TYPE[nextSource.type];
    const nextOperator = allowed.includes(operator)
      ? operator
      : DEFAULT_OPERATOR_BY_TYPE[nextSource.type];
    const nextValue = normalizeConditionValue(nextSource, nextOperator, value);
    return { enabled: true, sourceId: nextSource.id, operator: nextOperator, value: nextValue };
  };

  const toggleVisibility = () => {
    if (vis.enabled) {
      updateVisibility({ enabled: false });
      return;
    }
    const previousSource =
      vis.sourceId !== null
        ? availableSources.find((item) => item.id === vis.sourceId)
        : undefined;
    if (previousSource) {
      update({ visibility: alignCondition(previousSource, vis.operator, vis.value) });
      return;
    }
    const firstSource = availableSources[0];
    if (firstSource) update({ visibility: createConditionForSource(firstSource) });
  };

  const handleSourceChange = (sourceId: string) => {
    const nextSource = availableSources.find((item) => item.id === sourceId);
    if (!nextSource) return;
    update({ visibility: createConditionForSource(nextSource) });
  };

  const handleOperatorChange = (operator: ConditionOperator) => {
    if (!source) return;
    updateVisibility({
      operator,
      value: normalizeConditionValue(source, operator, vis.value),
    });
  };

  const visibilityDisabled = !vis.enabled && availableSources.length === 0;

  return (
    <aside className="panel inspector" aria-label={`Propiedades de ${label}`}>
      <div className="panel-heading inspector-head">
        <div>
          <span className="eyebrow">Propiedades</span>
          <h2>Configura el campo</h2>
        </div>
        <span className="type-badge">
          <FieldTypeIcon type={field.type} size={14} />
          {FIELD_TYPE_LABELS[field.type]}
        </span>
      </div>

      <div className="inspector-scroll">
        {/* Contenido */}
        <section className="prop-section" aria-labelledby="prop-content">
          <h3 className="prop-section__title" id="prop-content">
            <FileText size={14} strokeWidth={2.1} aria-hidden="true" />
            Contenido
          </h3>

          <label className="control">
            <span className="control__label">Etiqueta</span>
            <input
              type="text"
              value={field.label}
              placeholder="Ej. Nombre completo"
              data-testid="prop-label"
              onChange={(event) => update({ label: event.target.value })}
              onBlur={(event) => {
                if (event.target.value.trim() === '') update({ label: 'Campo sin título' });
              }}
            />
          </label>

          <label className="control">
            <span className="control__label">
              Texto de ayuda <small>Opcional</small>
            </span>
            <input
              type="text"
              value={field.helpText}
              placeholder="Explica para qué sirve este campo"
              data-testid="prop-help"
              onChange={(event) => update({ helpText: event.target.value })}
            />
          </label>

          {hasPlaceholder && (
            <label className="control">
              <span className="control__label">
                {field.type === 'select'
                  ? 'Opción vacía (sin selección)'
                  : 'Texto de ejemplo (placeholder)'}
              </span>
              <input
                type="text"
                value={field.placeholder}
                placeholder={
                  field.type === 'select' ? 'Selecciona una opción' : 'Escribe tu respuesta'
                }
                onChange={(event) => update({ placeholder: event.target.value })}
              />
            </label>
          )}
        </section>

        {/* Validación */}
        <section className="prop-section" aria-labelledby="prop-validation">
          <h3 className="prop-section__title" id="prop-validation">
            <ShieldCheck size={14} strokeWidth={2.1} aria-hidden="true" />
            Validación
          </h3>

          <div className={`switch-row${field.required ? ' is-active' : ''}`}>
            <div className="switch-row__text">
              <span className="switch-row__label" id="required-label">
                Campo obligatorio
              </span>
              <span className="switch-row__desc">{requiredDescription}</span>
            </div>
            <button
              type="button"
              role="switch"
              className="switch"
              aria-checked={field.required}
              aria-labelledby="required-label"
              data-testid="prop-required"
              onClick={() => update({ required: !field.required })}
            >
              <span className="sr-only">Campo obligatorio</span>
            </button>
          </div>

          {field.type === 'text' && (
            <>
              <div className="prop-grid">
                <label className="control">
                  <span className="control__label">Long. mínima</span>
                  <NumberInput
                    value={v.minLength}
                    integer
                    min={0}
                    placeholder="Sin mínimo"
                    onChange={(value) => updateValidation({ minLength: value })}
                  />
                </label>
                <label className="control">
                  <span className="control__label">Long. máxima</span>
                  <NumberInput
                    value={v.maxLength}
                    integer
                    min={0}
                    placeholder="Sin máximo"
                    onChange={(value) => updateValidation({ maxLength: value })}
                  />
                </label>
              </div>
              {textRangeInvalid && (
                <p className="control__hint is-warning">
                  <CircleAlert size={13} aria-hidden="true" />
                  La longitud mínima no puede superar la máxima.
                </p>
              )}

              <label className="control">
                <span className="control__label">Formato del texto</span>
                <select
                  value={textFormat}
                  onChange={(event) => {
                    const format = event.target.value as TextFormat;
                    updateValidation({
                      format,
                      ...(format === 'custom' ? {} : { pattern: undefined }),
                    });
                  }}
                >
                  {(Object.keys(TEXT_FORMAT_LABELS) as TextFormat[]).map((format) => (
                    <option key={format} value={format}>
                      {TEXT_FORMAT_LABELS[format]}
                    </option>
                  ))}
                </select>
              </label>

              {textFormat === 'custom' && (
                <label className="control">
                  <span className="control__label">Expresión regular</span>
                  <input
                    type="text"
                    className="code-input"
                    value={pattern}
                    placeholder="^[A-Z]{3}-[0-9]{3}$"
                    spellCheck={false}
                    autoCapitalize="off"
                    autoCorrect="off"
                    onChange={(event) => updateValidation({ pattern: event.target.value })}
                  />
                  <span
                    className={`control__hint${patternInvalid ? ' is-error' : ''}`}
                  >
                    {patternEmpty
                      ? 'Escribe una expresión regular, por ejemplo ^[A-Z]{3}-[0-9]{3}$.'
                      : patternInvalid
                        ? 'La expresión regular no es válida. Revisa la sintaxis.'
                        : 'Se valida con JavaScript. No incluyas las barras / /.'}
                  </span>
                </label>
              )}
            </>
          )}

          {field.type === 'number' && (
            <>
              <div className="prop-grid">
                <label className="control">
                  <span className="control__label">Valor mínimo</span>
                  <NumberInput
                    value={v.min}
                    placeholder="Sin mínimo"
                    onChange={(value) => updateValidation({ min: value })}
                  />
                </label>
                <label className="control">
                  <span className="control__label">Valor máximo</span>
                  <NumberInput
                    value={v.max}
                    placeholder="Sin máximo"
                    onChange={(value) => updateValidation({ max: value })}
                  />
                </label>
              </div>
              {numberRangeInvalid && (
                <p className="control__hint is-warning">
                  <CircleAlert size={13} aria-hidden="true" />
                  El valor mínimo no puede superar el máximo.
                </p>
              )}
            </>
          )}

          {field.type === 'select' && (
            <div className="options-block">
              <div className="options-head">
                <span className="control__label">Opciones</span>
                <button type="button" className="btn-mini" onClick={addOption}>
                  <Plus size={13} strokeWidth={2.4} aria-hidden="true" />
                  Añadir opción
                </button>
              </div>

              {options.length === 0 ? (
                <p className="control__hint is-warning">
                  <CircleAlert size={13} aria-hidden="true" />
                  Añade al menos una opción para que el campo funcione.
                </p>
              ) : (
                <div className="options-editor">
                  {options.map((option, index) => (
                    <div className="option-row" key={option.id}>
                      <span className="option-row__index" aria-hidden="true">
                        {index + 1}
                      </span>
                      <input
                        type="text"
                        value={option.label}
                        aria-label={`Texto de la opción ${index + 1}`}
                        placeholder={`Opción ${index + 1}`}
                        onChange={(event) => updateOption(option.id, event.target.value)}
                        onBlur={(event) => {
                          if (event.target.value.trim() === '') {
                            updateOption(option.id, `Opción ${index + 1}`);
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="icon-btn is-danger option-row__remove"
                        aria-label={`Eliminar opción ${index + 1}`}
                        title="Eliminar opción"
                        onClick={() => removeOption(option.id)}
                      >
                        <X size={15} strokeWidth={2.2} aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {field.type === 'date' && (
            <>
              <div className="prop-grid">
                <label className="control">
                  <span className="control__label">Fecha mínima</span>
                  <input
                    type="date"
                    value={v.minDate ?? ''}
                    onChange={(event) =>
                      updateValidation({ minDate: event.target.value || undefined })
                    }
                  />
                </label>
                <label className="control">
                  <span className="control__label">Fecha máxima</span>
                  <input
                    type="date"
                    value={v.maxDate ?? ''}
                    onChange={(event) =>
                      updateValidation({ maxDate: event.target.value || undefined })
                    }
                  />
                </label>
              </div>
              {dateRangeInvalid && (
                <p className="control__hint is-warning">
                  <CircleAlert size={13} aria-hidden="true" />
                  La fecha mínima no puede ser posterior a la máxima.
                </p>
              )}
            </>
          )}

          {field.type === 'file' && (
            <>
              <label className="control">
                <span className="control__label">Extensiones permitidas</span>
                <input
                  type="text"
                  value={v.accept ?? ''}
                  placeholder="pdf, jpg, png"
                  onChange={(event) =>
                    updateValidation({ accept: event.target.value || undefined })
                  }
                />
                <span className="control__hint">
                  Sepáralas con comas. Déjalo vacío para aceptar cualquier formato.
                </span>
              </label>
              <label className="control">
                <span className="control__label">Tamaño máximo (MB)</span>
                <NumberInput
                  value={v.maxSizeMb}
                  min={0.1}
                  placeholder="Sin límite"
                  onChange={(value) => updateValidation({ maxSizeMb: value })}
                />
                <span className="control__hint">Déjalo vacío para no limitar el tamaño.</span>
              </label>
            </>
          )}
        </section>

        {/* Visibilidad condicional */}
        <section className="prop-section" aria-labelledby="prop-visibility">
          <h3 className="prop-section__title" id="prop-visibility">
            <GitBranch size={14} strokeWidth={2.1} aria-hidden="true" />
            Visibilidad condicional
          </h3>

          <div className={`switch-row${vis.enabled ? ' is-active' : ''}`}>
            <div className="switch-row__text">
              <span className="switch-row__label" id="visibility-label">
                Mostrar solo bajo una condición
              </span>
              <span className="switch-row__desc">
                {visibilityDisabled
                  ? 'Añade otro campo (o quita dependencias) para poder crear una regla sin ciclos.'
                  : 'Este campo aparecerá únicamente cuando se cumpla la regla.'}
              </span>
            </div>
            <button
              type="button"
              role="switch"
              className="switch"
              aria-checked={vis.enabled}
              aria-labelledby="visibility-label"
              disabled={visibilityDisabled}
              data-testid="prop-visibility-toggle"
              onClick={toggleVisibility}
            >
              <span className="sr-only">Mostrar solo bajo una condición</span>
            </button>
          </div>

          {vis.enabled && (
            <div className="condition-box">
              <label className="control">
                <span className="control__label">Mostrar este campo si…</span>
                <select
                  value={availableSources.some((item) => item.id === vis.sourceId) ? vis.sourceId ?? '' : ''}
                  data-testid="condition-source"
                  onChange={(event) => handleSourceChange(event.target.value)}
                >
                  {!availableSources.some((item) => item.id === vis.sourceId) && (
                    <option value="">Selecciona un campo</option>
                  )}
                  {availableSources.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label.trim() || 'Campo sin título'} ({FIELD_TYPE_LABELS[item.type]})
                    </option>
                  ))}
                </select>
              </label>

              {source && (
                <>
                  <label className="control">
                    <span className="control__label">Se cumple que…</span>
                    <select
                      value={vis.operator}
                      data-testid="condition-operator"
                      onChange={(event) =>
                        handleOperatorChange(event.target.value as ConditionOperator)
                      }
                    >
                      {OPERATORS_BY_TYPE[source.type].map((operator) => (
                        <option key={operator} value={operator}>
                          {OPERATOR_LABELS[operator]}
                        </option>
                      ))}
                    </select>
                  </label>

                  {showValueEditor && source.type === 'select' && (
                    <label className="control">
                      <span className="control__label">Valor</span>
                      <select
                        value={selectOptionExists ? vis.value : ''}
                        data-testid="condition-value"
                        onChange={(event) => updateVisibility({ value: event.target.value })}
                      >
                        <option value="" disabled>
                          Selecciona una opción
                        </option>
                        {sourceOptions.map((option) => (
                          <option key={option.id} value={option.id}>
                            {option.label.trim() || 'Opción sin título'}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  {showValueEditor && source.type === 'text' && (
                    <label className="control">
                      <span className="control__label">Valor</span>
                      <input
                        type="text"
                        value={vis.value}
                        data-testid="condition-value"
                        placeholder={
                          vis.operator === 'contains' ? 'Texto que debe contener' : 'Valor a comparar'
                        }
                        onChange={(event) => updateVisibility({ value: event.target.value })}
                      />
                    </label>
                  )}

                  {showValueEditor && source.type === 'number' && (
                    <label className="control">
                      <span className="control__label">Valor</span>
                      <ConditionNumberInput
                        value={vis.value}
                        onChange={(value) => updateVisibility({ value })}
                      />
                    </label>
                  )}

                  {showValueEditor && source.type === 'date' && (
                    <label className="control">
                      <span className="control__label">Valor</span>
                      <input
                        type="date"
                        value={vis.value}
                        data-testid="condition-value"
                        onChange={(event) => updateVisibility({ value: event.target.value })}
                      />
                    </label>
                  )}

                  {showValueEditor &&
                    source.type === 'select' &&
                    (!selectOptionExists || vis.value === '') && (
                      <p className="control__hint is-warning">
                        <CircleAlert size={13} aria-hidden="true" />
                        {vis.value === ''
                          ? 'Selecciona la opción que activará este campo.'
                          : 'La opción elegida ya no existe en el campo origen. Selecciona otra.'}
                      </p>
                    )}

                  <p className="condition-preview">
                    <Eye size={14} strokeWidth={2.1} aria-hidden="true" />
                    <span>{conditionText}</span>
                  </p>
                </>
              )}

              <p className="condition-box__note">
                Solo se ofrecen campos que no crean dependencias circulares. Las cadenas entre
                varios campos están permitidas.
              </p>
            </div>
          )}
        </section>
      </div>

      <div className="inspector-footer">
        <button
          type="button"
          className="inspector-delete"
          onClick={() => onDelete(field.id)}
        >
          <Trash2 size={15} strokeWidth={2} aria-hidden="true" />
          Eliminar campo
        </button>
      </div>
    </aside>
  );
}
