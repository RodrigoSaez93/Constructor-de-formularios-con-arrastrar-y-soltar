import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, FormEvent } from 'react';
import {
  ArrowRight,
  Check,
  CircleAlert,
  FileText,
  RotateCcw,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { computeVisibility } from '../lib/logic';
import {
  formatDate,
  formatFileSize,
  formatNumber,
  isAnswered,
  parseAcceptList,
  validateField,
} from '../lib/validation';
import type { FormField, FormSchema, FormValues } from '../types';
import { BrandMark } from './BrandMark';

interface PreviewProps {
  schema: FormSchema;
  onClose: () => void;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function describedBy(field: FormField, error: string | undefined): string | undefined {
  const ids: string[] = [];
  if (field.helpText.trim() !== '') ids.push(`preview-help-${field.id}`);
  if (error) ids.push(`preview-error-${field.id}`);
  return ids.length > 0 ? ids.join(' ') : undefined;
}

function displayValue(field: FormField, value: FormValues[string]): string {
  if (!isAnswered(field, value)) return '—';

  if (field.type === 'file') {
    const files = Array.isArray(value) ? value : [];
    return files.map((file) => `${file.name} (${formatFileSize(file.size)})`).join(', ');
  }

  const raw = typeof value === 'string' ? value : '';
  if (field.type === 'select') {
    const option = (field.validation.options ?? []).find((item) => item.id === raw);
    return option?.label.trim() || 'Opción sin título';
  }
  if (field.type === 'date') return formatDate(raw);
  if (field.type === 'number' && Number.isFinite(Number(raw))) {
    return formatNumber(Number(raw));
  }
  return raw;
}

export function Preview({ schema, onClose }: PreviewProps) {
  const [values, setValues] = useState<FormValues>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const [dragOverFileId, setDragOverFileId] = useState<string | null>(null);

  const overlayRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const heroHeadingRef = useRef<HTMLHeadingElement>(null);
  const successHeadingRef = useRef<HTMLHeadingElement>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);

  const visibility = useMemo(
    () => computeVisibility(schema.fields, values),
    [schema.fields, values],
  );
  const visibleFields = useMemo(
    () => schema.fields.filter((field) => visibility[field.id]),
    [schema.fields, visibility],
  );
  const visibleErrors = visibleFields.filter((field) => errors[field.id]);

  const answeredCount = visibleFields.filter((field) =>
    isAnswered(field, values[field.id]),
  ).length;
  const progress =
    visibleFields.length === 0 ? 0 : Math.round((answeredCount / visibleFields.length) * 100);

  /* Cierre con Escape, foco atrapado dentro del diálogo y restauración del foco. */
  useEffect(() => {
    // Guardamos el elemento que abrió la vista previa una sola vez: en StrictMode
    // el efecto se monta, se limpia y se vuelve a montar, y el botón de origen
    // queda temporalmente inerte durante la limpieza simulada.
    if (previouslyFocusedRef.current === null) {
      previouslyFocusedRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;

      const root = overlayRef.current;
      if (!root) return;
      const focusable = Array.from(
        root.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.getClientRects().length > 0);

      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (event.shiftKey) {
        if (active === first || !root.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !root.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      const origin = previouslyFocusedRef.current;
      if (origin?.isConnected) origin.focus({ preventScroll: true });
    };
  }, [onClose]);

  useEffect(() => {
    if (submitted) successHeadingRef.current?.focus({ preventScroll: true });
  }, [submitted]);

  const handleValueChange = (field: FormField, value: FormValues[string]) => {
    setValues((previous) => ({ ...previous, [field.id]: value }));
    setErrors((previous) => {
      if (!(field.id in previous)) return previous;
      const next = { ...previous };
      const error = validateField(field, value);
      if (error) next[field.id] = error;
      else delete next[field.id];
      return next;
    });
  };

  const handleBlur = (field: FormField) => {
    const value = values[field.id];
    if (!isAnswered(field, value)) return;
    setErrors((previous) => {
      const next = { ...previous };
      const error = validateField(field, value);
      if (error) next[field.id] = error;
      else delete next[field.id];
      return next;
    });
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    for (const field of visibleFields) {
      const error = validateField(field, values[field.id]);
      if (error) nextErrors[field.id] = error;
    }
    setErrors(nextErrors);

    const firstInvalid = visibleFields.find((field) => nextErrors[field.id]);
    if (firstInvalid) {
      requestAnimationFrame(() => {
        const element = document.getElementById(`preview-${firstInvalid.id}`);
        if (!element) return;
        element.focus({ preventScroll: true });
        element.scrollIntoView({
          block: 'center',
          behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        });
      });
      return;
    }

    scrollRef.current?.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    setSubmitted(true);
  };

  const handleClose = () => {
    onClose();
  };

  const resetForm = () => {
    setValues({});
    setErrors({});
    setDragOverFileId(null);
    setSubmitted(false);
    scrollRef.current?.scrollTo({ top: 0 });
    requestAnimationFrame(() => heroHeadingRef.current?.focus({ preventScroll: true }));
  };

  const addFiles = (field: FormField, fileList: FileList | File[] | null) => {
    const incoming = fileList ? Array.from(fileList) : [];
    if (incoming.length === 0) return;
    const current = Array.isArray(values[field.id]) ? (values[field.id] as File[]) : [];
    handleValueChange(field, [...current, ...incoming]);
  };

  const handleFileDrop = (event: DragEvent<HTMLDivElement>, field: FormField) => {
    event.preventDefault();
    setDragOverFileId(null);
    addFiles(field, event.dataTransfer.files);
  };

  const renderControl = (field: FormField, error: string | undefined) => {
    const id = `preview-${field.id}`;
    const described = describedBy(field, error);
    const raw = typeof values[field.id] === 'string' ? (values[field.id] as string) : '';
    const invalid = Boolean(error);
    const common = {
      id,
      'aria-invalid': invalid || undefined,
      'aria-describedby': described,
      'aria-required': field.required || undefined,
    };

    switch (field.type) {
      case 'text':
        return (
          <input
            {...common}
            className="pfield__control"
            type="text"
            autoComplete="off"
            value={raw}
            placeholder={field.placeholder}
            onChange={(event) => handleValueChange(field, event.target.value)}
            onBlur={() => handleBlur(field)}
          />
        );

      case 'number':
        return (
          <input
            {...common}
            className="pfield__control"
            type="number"
            inputMode="decimal"
            step="any"
            autoComplete="off"
            value={raw}
            placeholder={field.placeholder}
            min={field.validation.min}
            max={field.validation.max}
            onChange={(event) => handleValueChange(field, event.target.value)}
            onBlur={() => handleBlur(field)}
          />
        );

      case 'date':
        return (
          <input
            {...common}
            className="pfield__control"
            type="date"
            value={raw}
            min={field.validation.minDate}
            max={field.validation.maxDate}
            onChange={(event) => handleValueChange(field, event.target.value)}
            onBlur={() => handleBlur(field)}
          />
        );

      case 'select': {
        const options = field.validation.options ?? [];
        return (
          <>
            <select
              {...common}
              className="pfield__control"
              value={raw}
              disabled={options.length === 0}
              onChange={(event) => handleValueChange(field, event.target.value)}
              onBlur={() => handleBlur(field)}
            >
              <option value="">
                {options.length === 0
                  ? 'Sin opciones disponibles'
                  : field.placeholder.trim() || 'Selecciona una opción'}
              </option>
              {options.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label.trim() || 'Opción sin título'}
                </option>
              ))}
            </select>
            {options.length === 0 && (
              <p className="pfield__notice">
                Este campo aún no tiene opciones configuradas en el editor.
              </p>
            )}
          </>
        );
      }

      case 'file': {
        const files = Array.isArray(values[field.id]) ? (values[field.id] as File[]) : [];
        const tokens = parseAcceptList(field.validation.accept);
        const acceptAttr =
          tokens.length > 0
            ? tokens
                .map((token) => (token.includes('/') || token === '*' ? token : `.${token}`))
                .join(',')
            : undefined;
        const constraints: string[] = [];
        if (tokens.length > 0) {
          constraints.push(`Formatos: ${tokens.map((token) => token.toUpperCase()).join(', ')}`);
        }
        if (field.validation.maxSizeMb !== undefined) {
          constraints.push(`Máximo ${formatNumber(field.validation.maxSizeMb)} MB`);
        }
        const isOver = dragOverFileId === field.id;

        return (
          <>
            <div
              className={`file-drop${isOver ? ' is-over' : ''}${invalid ? ' has-error' : ''}`}
              onDragOver={(event) => {
                event.preventDefault();
                event.dataTransfer.dropEffect = 'copy';
                if (dragOverFileId !== field.id) setDragOverFileId(field.id);
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                  setDragOverFileId((current) => (current === field.id ? null : current));
                }
              }}
              onDrop={(event) => handleFileDrop(event, field)}
            >
              <input
                {...common}
                className="file-input"
                type="file"
                multiple
                accept={acceptAttr}
                onChange={(event: ChangeEvent<HTMLInputElement>) => {
                  addFiles(field, event.target.files);
                  event.target.value = '';
                }}
                onBlur={() => handleBlur(field)}
              />
              <label htmlFor={id} className="file-drop__label">
                <span className="file-drop__icon" aria-hidden="true">
                  <Upload size={20} strokeWidth={2} />
                </span>
                <span className="file-drop__copy">
                  <strong>{files.length > 0 ? 'Añadir más archivos' : 'Haz clic para adjuntar'}</strong>
                  <span>o arrastra y suelta aquí</span>
                  {constraints.length > 0 && <small>{constraints.join(' · ')}</small>}
                </span>
              </label>
            </div>

            {files.length > 0 && (
              <ul className="file-list" aria-label="Archivos adjuntos">
                {files.map((file, index) => (
                  <li className="file-chip" key={`${file.name}-${file.size}-${index}`}>
                    <FileText size={15} strokeWidth={1.9} aria-hidden="true" />
                    <span className="file-chip__name" title={file.name}>
                      {file.name}
                    </span>
                    <span className="file-chip__size">{formatFileSize(file.size)}</span>
                    <button
                      type="button"
                      aria-label={`Quitar ${file.name}`}
                      title="Quitar archivo"
                      onClick={() =>
                        handleValueChange(
                          field,
                          files.filter((_, fileIndex) => fileIndex !== index),
                        )
                      }
                    >
                      <X size={14} strokeWidth={2.2} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        );
      }
    }
  };

  const title = schema.title.trim() || 'Formulario sin título';
  const hasFields = schema.fields.length > 0;

  return (
    <div
      className="preview-overlay"
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label="Vista previa del formulario"
    >
      <header className="preview-bar">
        <div className="preview-bar__left">
          <BrandMark small />
          <div>
            <span className="eyebrow">Modo vista previa</span>
            <div className="preview-bar__title">{title}</div>
          </div>
        </div>
        <button
          ref={closeButtonRef}
          type="button"
          className="btn btn-dark"
          data-testid="close-preview"
          onClick={handleClose}
        >
          <X size={16} strokeWidth={2.2} aria-hidden="true" />
          <span>Volver al editor</span>
          <kbd>Esc</kbd>
        </button>
      </header>

      <div className="preview-scroll" ref={scrollRef}>
        {submitted ? (
          <div className="preview-card preview-card--success">
            <div className="preview-success">
              <div className="preview-success__icon" aria-hidden="true">
                <Check size={36} strokeWidth={2.4} />
              </div>
              <span className="preview-pill">Envío completado</span>
              <h1 id="preview-success-heading" ref={successHeadingRef} tabIndex={-1}>
                ¡Respuesta enviada!
              </h1>
              <p>
                El formulario pasó todas las validaciones. Estos son los datos que se
                enviarían:
              </p>

              {visibleFields.length > 0 ? (
                <dl className="response-summary">
                  {visibleFields.map((field) => (
                    <div className="response-row" key={field.id}>
                      <dt>{field.label.trim() || 'Campo sin título'}</dt>
                      <dd>{displayValue(field, values[field.id])}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="response-empty">No había campos visibles en el momento del envío.</p>
              )}

              <div className="preview-success__actions">
                <button type="button" className="btn btn-primary btn-submit" onClick={resetForm}>
                  <RotateCcw size={16} strokeWidth={2.1} aria-hidden="true" />
                  Probar de nuevo
                </button>
                <button type="button" className="btn btn-ghost btn-submit" onClick={handleClose}>
                  Volver al editor
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="preview-card">
            <div className="preview-hero">
              <span className="preview-pill">
                <Sparkles size={13} strokeWidth={2.1} aria-hidden="true" />
                Formulario interactivo
              </span>
              <h1 id="preview-heading" ref={heroHeadingRef} tabIndex={-1}>
                {title}
              </h1>
              {schema.description.trim() !== '' && <p>{schema.description}</p>}

              {visibleFields.length > 0 && (
                <div className="preview-progress">
                  <div className="preview-progress__meta">
                    <span>
                      {answeredCount} de {visibleFields.length}{' '}
                      {visibleFields.length === 1 ? 'campo completado' : 'campos completados'}
                    </span>
                    <span>{progress}%</span>
                  </div>
                  <div
                    className="preview-progress__track"
                    role="progressbar"
                    aria-label="Progreso del formulario"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={progress}
                  >
                    <div className="preview-progress__bar" style={{ width: `${progress}%` }} />
                  </div>
                </div>
              )}
            </div>

            {!hasFields ? (
              <div className="preview-empty">
                <div className="preview-empty__art" aria-hidden="true">
                  <FileText size={30} strokeWidth={1.6} />
                </div>
                <h2>Aún no hay campos que mostrar</h2>
                <p>
                  Vuelve al editor, añade al menos un campo al lienzo y pulsa «Vista previa» para
                  probar el formulario.
                </p>
                <button type="button" className="btn btn-primary" onClick={handleClose}>
                  Volver al editor
                </button>
              </div>
            ) : (
              <form className="preview-form-wrap" onSubmit={handleSubmit} noValidate>
                <div className="preview-form">
                  {visibleFields.map((field) => {
                    const error = errors[field.id];
                    const label = field.label.trim() || 'Campo sin título';
                    return (
                      <div
                        key={field.id}
                        className={`pfield${error ? ' has-error' : ''}`}
                        data-preview-field={field.id}
                      >
                        <div className="pfield__label-row">
                          <label className="pfield__label" htmlFor={`preview-${field.id}`}>
                            {label}
                          </label>
                          {field.required ? (
                            <span className="pfield__req" aria-hidden="true">
                              *
                            </span>
                          ) : (
                            <span className="pfield__optional">Opcional</span>
                          )}
                        </div>

                        {field.helpText.trim() !== '' && (
                          <p className="pfield__help" id={`preview-help-${field.id}`}>
                            {field.helpText}
                          </p>
                        )}

                        {renderControl(field, error)}

                        {error && (
                          <p
                            className="pfield__error"
                            id={`preview-error-${field.id}`}
                            role="alert"
                          >
                            <CircleAlert size={14} strokeWidth={2.2} aria-hidden="true" />
                            <span>{error}</span>
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>

                {visibleErrors.length > 0 && (
                  <div className="form-error-summary" role="alert">
                    <CircleAlert size={16} strokeWidth={2.2} aria-hidden="true" />
                    <span>
                      Revisa {visibleErrors.length === 1 ? 'el campo marcado' : `los ${visibleErrors.length} campos marcados`}{' '}
                      antes de enviar.
                    </span>
                  </div>
                )}

                <div className="preview-footer">
                  <p className="preview-footer__note">
                    Los campos marcados con <span aria-hidden="true">*</span>
                    <span className="sr-only">asterisco</span> son obligatorios. Los campos
                    condicionales aparecen según tus respuestas.
                  </p>
                  <button type="submit" className="btn btn-primary btn-submit">
                    Enviar formulario
                    <ArrowRight size={17} strokeWidth={2.2} aria-hidden="true" />
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
