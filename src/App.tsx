import { useCallback, useEffect, useRef, useState } from 'react';
import { CircleAlert, CircleCheck, X } from 'lucide-react';
import { Canvas } from './components/Canvas';
import { Header } from './components/Header';
import { Inspector } from './components/Inspector';
import { Palette } from './components/Palette';
import { Preview } from './components/Preview';
import { wouldCreateCycle } from './lib/logic';
import {
  createField,
  createSeedSchema,
  duplicateField,
  importSchema,
  schemaFileName,
  serializeSchema,
} from './lib/schema';
import type { DragPayload, FieldType, FormField, FormSchema } from './types';

const STORAGE_KEY = 'forma-builder-schema-v1';

type ToastTone = 'success' | 'error' | 'info';

interface ToastState {
  id: number;
  tone: ToastTone;
  message: string;
}

function loadInitialSchema(): FormSchema {
  if (typeof window === 'undefined') return createSeedSchema();
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const parsed: unknown = JSON.parse(stored);
      const result = importSchema(parsed);
      if (result.ok) return result.schema;
    }
  } catch {
    // Si el almacenamiento no está disponible o está corrupto, usamos el ejemplo.
  }
  return createSeedSchema();
}

function bootstrap(): { schema: FormSchema; selectedId: string | null } {
  const schema = loadInitialSchema();
  const preferred =
    schema.fields.find((field) => field.id === 'razon-social') ??
    schema.fields.find((field) => field.visibility.enabled) ??
    schema.fields[0];
  return { schema, selectedId: preferred?.id ?? null };
}

export default function App() {
  const [initial] = useState(bootstrap);
  const [schema, setSchema] = useState<FormSchema>(initial.schema);
  const [selectedId, setSelectedId] = useState<string | null>(initial.selectedId);
  const [dragged, setDragged] = useState<DragPayload | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving'>('saved');
  const [toast, setToast] = useState<ToastState | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const toastIdRef = useRef(0);

  const selectedField = schema.fields.find((field) => field.id === selectedId) ?? null;

  /* Autoguardado en localStorage con un pequeño retardo. */
  useEffect(() => {
    setSaveStatus('saving');
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(schema));
      } catch {
        // Sin persistencia disponible: el editor sigue funcionando en memoria.
      }
      setSaveStatus('saved');
    }, 350);
    return () => window.clearTimeout(timer);
  }, [schema]);

  /* Mantiene una selección válida si el campo seleccionado desaparece. */
  useEffect(() => {
    if (selectedId !== null && schema.fields.some((field) => field.id === selectedId)) return;
    const fallback = schema.fields[0]?.id ?? null;
    if (fallback !== selectedId) setSelectedId(fallback);
  }, [schema.fields, selectedId]);

  /* Las notificaciones desaparecen solas. */
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(
      () => setToast((current) => (current?.id === toast.id ? null : current)),
      toast.tone === 'error' ? 6500 : 4200,
    );
    return () => window.clearTimeout(timer);
  }, [toast]);

  const showToast = useCallback((tone: ToastTone, message: string) => {
    toastIdRef.current += 1;
    setToast({ id: toastIdRef.current, tone, message });
  }, []);

  const closePreview = useCallback(() => setPreviewOpen(false), []);

  /* ------------------------------- metadatos ------------------------------- */

  const handleMetaChange = (patch: { title?: string; description?: string }) => {
    setSchema((previous) => ({
      ...previous,
      ...patch,
      updatedAt: new Date().toISOString(),
    }));
  };

  /* --------------------------------- campos -------------------------------- */

  const addField = (type: FieldType, index: number = schema.fields.length) => {
    const field = createField(type, schema.fields);
    const target = Math.max(0, Math.min(index, schema.fields.length));
    setSchema((previous) => {
      const fields = [...previous.fields];
      fields.splice(Math.min(target, fields.length), 0, field);
      return { ...previous, fields, updatedAt: new Date().toISOString() };
    });
    setSelectedId(field.id);
    setAnnouncement(
      `Campo «${field.label}» añadido en la posición ${target + 1} de ${schema.fields.length + 1}.`,
    );
  };

  const updateField = (next: FormField) => {
    if (next.visibility.enabled && next.visibility.sourceId) {
      const others = schema.fields.filter((field) => field.id !== next.id);
      if (wouldCreateCycle(others, next.id, next.visibility.sourceId)) return;
    }
    setSchema((previous) => ({
      ...previous,
      fields: previous.fields.map((field) => (field.id === next.id ? next : field)),
      updatedAt: new Date().toISOString(),
    }));
  };

  const moveField = (id: string, direction: -1 | 1) => {
    const from = schema.fields.findIndex((field) => field.id === id);
    if (from < 0) return;
    const field = schema.fields[from];
    const label = field.label.trim() || 'Campo sin título';
    const to = from + direction;

    if (to < 0 || to >= schema.fields.length) {
      setAnnouncement(
        direction < 0
          ? `«${label}» ya está en la primera posición.`
          : `«${label}» ya está en la última posición.`,
      );
      return;
    }

    setSchema((previous) => {
      const fields = [...previous.fields];
      const [moved] = fields.splice(from, 1);
      fields.splice(to, 0, moved);
      return { ...previous, fields, updatedAt: new Date().toISOString() };
    });
    setAnnouncement(`«${label}» movido a la posición ${to + 1} de ${schema.fields.length}.`);
  };

  const moveFieldToIndex = (id: string, targetIndex: number) => {
    const from = schema.fields.findIndex((field) => field.id === id);
    if (from < 0) return;

    const field = schema.fields[from];
    const label = field.label.trim() || 'Campo sin título';
    const clampedTarget = Math.max(0, Math.min(targetIndex, schema.fields.length));
    let to = from < clampedTarget ? clampedTarget - 1 : clampedTarget;
    to = Math.max(0, Math.min(to, schema.fields.length - 1));

    if (to === from) return;

    setSchema((previous) => {
      const fields = [...previous.fields];
      const [moved] = fields.splice(from, 1);
      fields.splice(to, 0, moved);
      return { ...previous, fields, updatedAt: new Date().toISOString() };
    });
    setAnnouncement(`«${label}» movido a la posición ${to + 1} de ${schema.fields.length}.`);
  };

  const duplicateFieldById = (id: string) => {
    const index = schema.fields.findIndex((field) => field.id === id);
    if (index < 0) return;
    const original = schema.fields[index];
    const copy = duplicateField(original, schema.fields);

    setSchema((previous) => {
      const fields = [...previous.fields];
      fields.splice(index + 1, 0, copy);
      return { ...previous, fields, updatedAt: new Date().toISOString() };
    });
    setSelectedId(copy.id);
    setAnnouncement(
      `Copia de «${original.label.trim() || 'Campo sin título'}» añadida en la posición ${
        index + 2
      } de ${schema.fields.length + 1}.`,
    );
  };

  const deleteField = (id: string) => {
    const index = schema.fields.findIndex((field) => field.id === id);
    if (index < 0) return;
    const removed = schema.fields[index];
    const removedLabel = removed.label.trim() || 'Campo sin título';

    let disabledRules = 0;
    const fields = schema.fields
      .filter((field) => field.id !== id)
      .map((field) => {
        if (field.visibility.enabled && field.visibility.sourceId === id) {
          disabledRules += 1;
          return {
            ...field,
            visibility: {
              ...field.visibility,
              enabled: false,
              sourceId: null,
              operator: 'equals' as const,
              value: '',
            },
          };
        }
        return field;
      });

    setSchema((previous) => ({ ...previous, fields, updatedAt: new Date().toISOString() }));

    if (selectedId === id) {
      const nextSelected = fields[index] ?? fields[index - 1] ?? null;
      setSelectedId(nextSelected?.id ?? null);
    }

    const ruleNote =
      disabledRules === 1
        ? ' Se desactivó 1 regla de visibilidad que dependía de él.'
        : disabledRules > 1
          ? ` Se desactivaron ${disabledRules} reglas de visibilidad que dependían de él.`
          : '';
    setAnnouncement(`Campo «${removedLabel}» eliminado.${ruleNote}`);
    if (disabledRules > 0) {
      showToast(
        'info',
        disabledRules === 1
          ? 'Se desactivó 1 regla de visibilidad porque dependía del campo eliminado.'
          : `Se desactivaron ${disabledRules} reglas de visibilidad porque dependían del campo eliminado.`,
      );
    }
  };

  const clearCanvas = () => {
    if (schema.fields.length === 0) return;
    const confirmed = window.confirm(
      '¿Vaciar el lienzo? Se eliminarán todos los campos de este formulario.',
    );
    if (!confirmed) return;

    setSchema((previous) => ({ ...previous, fields: [], updatedAt: new Date().toISOString() }));
    setSelectedId(null);
    setDragged(null);
    setAnnouncement('Lienzo vaciado. Se eliminaron todos los campos.');
    showToast('info', 'Lienzo vaciado. Puedes empezar de nuevo desde la paleta.');
  };

  /* ---------------------------- arrastrar y soltar -------------------------- */

  const handleDropAt = (index: number) => {
    const payload = dragged;
    setDragged(null);
    if (!payload) return;
    if (payload.source === 'palette') addField(payload.fieldType, index);
    else moveFieldToIndex(payload.fieldId, index);
  };

  /* -------------------------- importar / exportar --------------------------- */

  const handleExport = () => {
    try {
      const json = serializeSchema({ ...schema, updatedAt: new Date().toISOString() });
      const fileName = schemaFileName(schema.title);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      setAnnouncement(`Esquema exportado como ${fileName}.`);
      showToast('success', `Esquema exportado como «${fileName}».`);
    } catch {
      showToast('error', 'No se pudo exportar el esquema. Inténtalo de nuevo.');
    }
  };

  const handleImportFile = async (file: File) => {
    if (file.size > 2 * 1024 * 1024) {
      showToast('error', 'El archivo supera los 2 MB permitidos para un esquema JSON.');
      return;
    }

    let text: string;
    try {
      text = await file.text();
    } catch {
      showToast('error', 'No se pudo leer el archivo. Comprueba que sea accesible e inténtalo de nuevo.');
      return;
    }

    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      showToast('error', 'El archivo no contiene JSON válido. Revisa la sintaxis e inténtalo de nuevo.');
      return;
    }

    const result = importSchema(raw);
    if (!result.ok) {
      showToast('error', result.error);
      return;
    }

    setSchema(result.schema);
    setDragged(null);
    setSelectedId(
      result.schema.fields.find((field) => field.visibility.enabled)?.id ??
        result.schema.fields[0]?.id ??
        null,
    );

    const count = result.schema.fields.length;
    const countLabel = count === 1 ? '1 campo' : `${count} campos`;
    setAnnouncement(`Esquema importado con ${countLabel}.`);

    if (result.warnings.length > 0) {
      const total = result.warnings.length;
      showToast(
        'info',
        `Esquema importado con ${total} ${total === 1 ? 'ajuste' : 'ajustes'}: ${result.warnings[0]}`,
      );
    } else {
      showToast('success', `Esquema importado correctamente (${countLabel}).`);
    }
  };

  /* --------------------------------- render -------------------------------- */

  return (
    <div className="app">
      <div className="app-shell" inert={previewOpen ? true : undefined}>
        <Header
          saveStatus={saveStatus}
          onImportFile={handleImportFile}
          onExport={handleExport}
          onPreview={() => setPreviewOpen(true)}
        />

        <main className="workspace">
          <Palette
            draggedType={dragged?.source === 'palette' ? dragged.fieldType : null}
            onAdd={(type) => addField(type)}
            onDragStart={(type) => setDragged({ source: 'palette', fieldType: type })}
            onDragEnd={() => setDragged(null)}
          />

          <Canvas
            title={schema.title}
            description={schema.description}
            fields={schema.fields}
            selectedId={selectedId}
            dragged={dragged}
            onMetaChange={handleMetaChange}
            onSelect={setSelectedId}
            onAdd={(type) => addField(type)}
            onMove={moveField}
            onDuplicate={duplicateFieldById}
            onDelete={deleteField}
            onClear={clearCanvas}
            onDropAt={handleDropAt}
            onFieldDragStart={(id) => setDragged({ source: 'canvas', fieldId: id })}
            onDragEnd={() => setDragged(null)}
          />

          <Inspector
            field={selectedField}
            fields={schema.fields}
            onChange={updateField}
            onDelete={deleteField}
          />
        </main>
      </div>

      {previewOpen && <Preview schema={schema} onClose={closePreview} />}

      {toast && (
        <div
          key={toast.id}
          className={`toast is-${toast.tone}`}
          role={toast.tone === 'error' ? 'alert' : 'status'}
          aria-live={toast.tone === 'error' ? 'assertive' : 'polite'}
        >
          <span className="toast__icon" aria-hidden="true">
            {toast.tone === 'error' ? (
              <CircleAlert size={14} strokeWidth={2.3} />
            ) : (
              <CircleCheck size={14} strokeWidth={2.3} />
            )}
          </span>
          <p>{toast.message}</p>
          <button
            type="button"
            aria-label="Cerrar notificación"
            onClick={() => setToast(null)}
          >
            <X size={15} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>
      )}

      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>
    </div>
  );
}
