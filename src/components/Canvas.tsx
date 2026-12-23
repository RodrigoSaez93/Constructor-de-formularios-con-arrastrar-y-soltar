import { useEffect, useRef, useState } from 'react';
import type { DragEvent } from 'react';
import { Keyboard, LayoutTemplate, Plus, Trash2 } from 'lucide-react';
import type { DragPayload, FieldType, FormField } from '../types';
import { FieldCard } from './FieldCard';

interface CanvasProps {
  title: string;
  description: string;
  fields: FormField[];
  selectedId: string | null;
  dragged: DragPayload | null;
  onMetaChange: (patch: { title?: string; description?: string }) => void;
  onSelect: (id: string) => void;
  onAdd: (type: FieldType) => void;
  onMove: (id: string, direction: -1 | 1) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onClear: () => void;
  onDropAt: (index: number) => void;
  onFieldDragStart: (id: string) => void;
  onDragEnd: () => void;
}

interface DropPosition {
  index: number;
  top: number;
}

export function Canvas({
  title,
  description,
  fields,
  selectedId,
  dragged,
  onMetaChange,
  onSelect,
  onAdd,
  onMove,
  onDuplicate,
  onDelete,
  onClear,
  onDropAt,
  onFieldDragStart,
  onDragEnd,
}: CanvasProps) {
  const listRef = useRef<HTMLUListElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const [indicatorTop, setIndicatorTop] = useState(0);

  useEffect(() => {
    if (!dragged) setDropIndex(null);
  }, [dragged]);

  const computeDropPosition = (clientY: number): DropPosition => {
    const list = listRef.current;
    if (!list) return { index: 0, top: 0 };

    const cards = Array.from(list.querySelectorAll<HTMLElement>('[data-field-card]'));
    if (cards.length === 0) return { index: 0, top: 0 };

    let index = cards.length;
    for (let i = 0; i < cards.length; i += 1) {
      const rect = cards[i].getBoundingClientRect();
      if (clientY < rect.top + rect.height / 2) {
        index = i;
        break;
      }
    }

    // Los indicadores se sitúan en el punto medio del hueco entre tarjetas (10px).
    const top =
      index === 0
        ? cards[0].offsetTop - 5
        : cards[index - 1].offsetTop + cards[index - 1].offsetHeight + 5;

    return { index, top: Math.max(0, top) };
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!dragged) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = dragged.source === 'palette' ? 'copy' : 'move';

    // Desplazamiento automático del lienzo al arrastrar cerca de los bordes.
    const scroller = scrollRef.current;
    if (scroller && scroller.scrollHeight > scroller.clientHeight) {
      const rect = scroller.getBoundingClientRect();
      const edge = 56;
      if (event.clientY < rect.top + edge) scroller.scrollTop -= 16;
      else if (event.clientY > rect.bottom - edge) scroller.scrollTop += 16;
    }

    const position = computeDropPosition(event.clientY);
    setDropIndex(position.index);
    setIndicatorTop(position.top);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    if (!dragged) return;
    event.preventDefault();
    event.stopPropagation();
    const position = computeDropPosition(event.clientY);
    setDropIndex(null);
    onDropAt(position.index);
  };

  const countLabel = fields.length === 1 ? '1 campo' : `${fields.length} campos`;
  const isReceiving = dragged !== null;

  return (
    <section className="panel canvas" aria-label="Lienzo del formulario">
      <div className="canvas-head">
        <div className="canvas-toolbar">
          <span className="eyebrow">
            <LayoutTemplate size={14} strokeWidth={2.2} aria-hidden="true" />
            Lienzo
          </span>
          <span className="count-chip">{countLabel}</span>
        </div>

        <input
          className="form-title-input"
          type="text"
          value={title}
          onChange={(event) => onMetaChange({ title: event.target.value })}
          aria-label="Título del formulario"
          placeholder="Título del formulario"
        />
        <textarea
          className="form-description-input"
          value={description}
          onChange={(event) => onMetaChange({ description: event.target.value })}
          aria-label="Descripción del formulario"
          placeholder="Añade una breve descripción para quien rellene el formulario…"
          rows={2}
        />
      </div>

      <div className="canvas-scroll" ref={scrollRef}>
        <div
          className={`dropzone${isReceiving ? ' is-receiving' : ''}`}
          data-testid="canvas-dropzone"
          onDragOver={handleDragOver}
          onDrop={handleDrop}
        >
          {fields.length === 0 ? (
            <div className={`canvas-empty${isReceiving ? ' is-receiving' : ''}`}>
              <div className="canvas-empty__art" aria-hidden="true">
                <LayoutTemplate size={34} strokeWidth={1.6} />
              </div>
              <h3>{isReceiving ? 'Suelta aquí tu campo' : 'Tu formulario empieza aquí'}</h3>
              <p>
                {isReceiving
                  ? 'Lo colocaremos en esta posición y podrás configurarlo enseguida.'
                  : 'Arrastra un campo desde la paleta o pulsa uno para añadirlo. Después ajusta su etiqueta, validación y visibilidad.'}
              </p>
              <button type="button" className="btn btn-ghost" onClick={() => onAdd('text')}>
                <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
                Añadir un campo de texto
              </button>
            </div>
          ) : (
            <ul className="field-list" ref={listRef} aria-label="Campos del formulario">
              {fields.map((field, index) => (
                <FieldCard
                  key={field.id}
                  field={field}
                  allFields={fields}
                  index={index}
                  total={fields.length}
                  selected={field.id === selectedId}
                  dragging={dragged?.source === 'canvas' && dragged.fieldId === field.id}
                  onSelect={onSelect}
                  onMove={onMove}
                  onDuplicate={onDuplicate}
                  onDelete={onDelete}
                  onFieldDragStart={onFieldDragStart}
                  onDragEnd={onDragEnd}
                />
              ))}

              {dragged && dropIndex !== null && (
                <div
                  className="drop-indicator"
                  style={{ top: indicatorTop }}
                  aria-hidden="true"
                >
                  <span>{dragged.source === 'palette' ? 'Suelta aquí' : 'Mueve aquí'}</span>
                </div>
              )}
            </ul>
          )}
        </div>
      </div>

      <div className="canvas-foot">
        <p className="keyboard-hint" id="canvas-reorder-help">
          <Keyboard size={15} strokeWidth={1.9} aria-hidden="true" />
          <span>
            Reordena con el teclado: enfoca un campo y pulsa <kbd>Alt</kbd> + <kbd>↑</kbd> o{' '}
            <kbd>↓</kbd>.
          </span>
        </p>
        {fields.length > 0 && (
          <button type="button" className="link-danger" onClick={onClear}>
            <Trash2 size={14} strokeWidth={2} aria-hidden="true" />
            Vaciar lienzo
          </button>
        )}
      </div>
    </section>
  );
}
