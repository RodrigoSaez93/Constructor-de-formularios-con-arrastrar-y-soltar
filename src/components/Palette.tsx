import type { DragEvent } from 'react';
import { MousePointerClick, Plus } from 'lucide-react';
import { FIELD_META } from '../fieldCatalog';
import { FIELD_TYPES } from '../types';
import type { FieldType } from '../types';
import { FieldTypeIcon } from './FieldTypeIcon';

interface PaletteProps {
  draggedType: FieldType | null;
  onAdd: (type: FieldType) => void;
  onDragStart: (type: FieldType) => void;
  onDragEnd: () => void;
}

export function Palette({ draggedType, onAdd, onDragStart, onDragEnd }: PaletteProps) {
  const handleDragStart = (event: DragEvent<HTMLButtonElement>, type: FieldType) => {
    event.dataTransfer.effectAllowed = 'copy';
    event.dataTransfer.setData('text/plain', `palette:${type}`);
    onDragStart(type);
  };

  return (
    <aside className="panel palette" aria-label="Paleta de campos">
      <div className="panel-heading">
        <span className="eyebrow">Paleta</span>
        <h2>Campos disponibles</h2>
        <p>Arrastra un campo al lienzo o haz clic para añadirlo al final.</p>
      </div>

      <div className="palette-body">
        {FIELD_TYPES.map((type) => {
          const meta = FIELD_META[type];
          return (
            <button
              key={type}
              type="button"
              className={`palette-item${draggedType === type ? ' is-dragging' : ''}`}
              draggable
              data-testid={`palette-${type}`}
              onClick={() => onAdd(type)}
              onDragStart={(event) => handleDragStart(event, type)}
              onDragEnd={onDragEnd}
            >
              <span className="field-tile" data-type={type}>
                <FieldTypeIcon type={type} />
              </span>
              <span className="palette-item__text">
                <strong>{meta.label}</strong>
                <small>{meta.description}</small>
              </span>
              <span className="palette-item__add" aria-hidden="true">
                <Plus size={15} strokeWidth={2.4} />
              </span>
              <span className="sr-only">. Arrastra al lienzo o pulsa para añadirlo.</span>
            </button>
          );
        })}
      </div>

      <div className="palette-foot">
        <MousePointerClick size={15} strokeWidth={1.9} aria-hidden="true" />
        <span>
          Los campos se insertan donde sueltes el cursor. También puedes reordenarlos con el
          teclado.
        </span>
      </div>
    </aside>
  );
}
