import type { DragEvent, KeyboardEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  GitBranch,
  GripVertical,
  Trash2,
} from 'lucide-react';
import { FIELD_TYPE_LABELS } from '../fieldCatalog';
import { describeCondition } from '../lib/logic';
import { describeValidation } from '../lib/validation';
import type { FormField } from '../types';
import { FieldTypeIcon } from './FieldTypeIcon';

interface FieldCardProps {
  field: FormField;
  allFields: FormField[];
  index: number;
  total: number;
  selected: boolean;
  dragging: boolean;
  onSelect: (id: string) => void;
  onMove: (id: string, direction: -1 | 1) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onFieldDragStart: (id: string) => void;
  onDragEnd: () => void;
}

export function FieldCard({
  field,
  allFields,
  index,
  total,
  selected,
  dragging,
  onSelect,
  onMove,
  onDuplicate,
  onDelete,
  onFieldDragStart,
  onDragEnd,
}: FieldCardProps) {
  const label = field.label.trim() || 'Campo sin título';
  const conditionText = describeCondition(field, allFields);
  const validationText = describeValidation(field.type, field.validation);
  const atTop = index === 0;
  const atBottom = index === total - 1;

  const handleDragStart = (event: DragEvent<HTMLElement>) => {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', `field:${field.id}`);
    onFieldDragStart(field.id);
  };

  const handleListKeyDown = (event: KeyboardEvent<HTMLLIElement>) => {
    if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault();
      event.stopPropagation();
      onMove(field.id, event.key === 'ArrowUp' ? -1 : 1);
    }
  };

  const handleMainKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelect(field.id);
    }
  };

  return (
    <li
      className={`field-card${selected ? ' is-selected' : ''}${dragging ? ' is-dragging' : ''}`}
      data-field-card
      data-field-id={field.id}
      onKeyDown={handleListKeyDown}
    >
      <span
        className="field-card__grip"
        draggable
        aria-hidden="true"
        onDragStart={handleDragStart}
        onDragEnd={onDragEnd}
      >
        <GripVertical size={17} strokeWidth={2} />
      </span>

      <div
        className="field-card__main"
        role="button"
        tabIndex={0}
        draggable
        aria-pressed={selected}
        onClick={() => onSelect(field.id)}
        onKeyDown={handleMainKeyDown}
        onDragStart={handleDragStart}
        onDragEnd={onDragEnd}
      >
        <span className="field-tile field-card__tile" data-type={field.type}>
          <FieldTypeIcon type={field.type} />
        </span>

        <span className="field-card__info">
          <span className="field-card__top">
            <span className="field-card__label">{label}</span>
            {field.required && <span className="badge badge-required">Obligatorio</span>}
          </span>

          <span className="field-card__meta">
            <span>{FIELD_TYPE_LABELS[field.type]}</span>{' '}
            <span aria-hidden="true">·</span>{' '}
            <span>{validationText}</span>
          </span>

          {conditionText && (
            <span className="field-card__condition" title={conditionText}>
              <GitBranch size={13} strokeWidth={2.1} aria-hidden="true" />
              <span className="field-card__condition-text">{conditionText}</span>
            </span>
          )}
        </span>

        <span className="sr-only">
          Seleccionar para editar. Usa Alt y flecha arriba o abajo para reordenar.
        </span>
      </div>

      <div className="field-card__actions" role="group" aria-label={`Acciones para «${label}»`}>
        <button
          type="button"
          className={`icon-btn${atTop ? ' is-disabled' : ''}`}
          aria-label={`Subir «${label}»`}
          aria-disabled={atTop}
          title="Subir"
          onClick={() => {
            if (!atTop) onMove(field.id, -1);
          }}
        >
          <ArrowUp size={16} strokeWidth={2.1} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={`icon-btn${atBottom ? ' is-disabled' : ''}`}
          aria-label={`Bajar «${label}»`}
          aria-disabled={atBottom}
          title="Bajar"
          onClick={() => {
            if (!atBottom) onMove(field.id, 1);
          }}
        >
          <ArrowDown size={16} strokeWidth={2.1} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label={`Duplicar «${label}»`}
          title="Duplicar"
          onClick={() => onDuplicate(field.id)}
        >
          <Copy size={15} strokeWidth={2} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="icon-btn is-danger"
          aria-label={`Eliminar «${label}»`}
          title="Eliminar"
          onClick={() => onDelete(field.id)}
        >
          <Trash2 size={16} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}
