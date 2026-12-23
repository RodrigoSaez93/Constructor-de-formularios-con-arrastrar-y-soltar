import { useRef } from 'react';
import type { ChangeEvent } from 'react';
import { Check, Download, Eye, LoaderCircle, Upload } from 'lucide-react';
import { BrandMark } from './BrandMark';

interface HeaderProps {
  saveStatus: 'saved' | 'saving';
  onImportFile: (file: File) => void | Promise<void>;
  onExport: () => void;
  onPreview: () => void;
}

export function Header({ saveStatus, onImportFile, onExport, onPreview }: HeaderProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) void onImportFile(file);
  };

  return (
    <header className="app-header">
      <div className="brand">
        <BrandMark />
        <div className="brand__text">
          <div className="brand__name">
            Forma<span className="brand__dot">.</span>
          </div>
          <div className="brand__tagline">Constructor de formularios</div>
        </div>
      </div>

      <div className="header-save" role="status" aria-live="polite">
        {saveStatus === 'saved' ? (
          <>
            <Check size={13} strokeWidth={2.6} aria-hidden="true" />
            Guardado en este navegador
          </>
        ) : (
          <>
            <LoaderCircle size={13} strokeWidth={2.4} className="spin" aria-hidden="true" />
            Guardando…
          </>
        )}
      </div>

      <div className="header-actions">
        <input
          ref={fileInputRef}
          className="sr-only"
          type="file"
          accept=".json,application/json"
          tabIndex={-1}
          aria-hidden="true"
          onChange={handleFileChange}
          data-testid="import-input"
        />
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload size={16} strokeWidth={2.1} aria-hidden="true" />
          <span>Importar</span>
        </button>
        <button type="button" className="btn btn-ghost" onClick={onExport}>
          <Download size={16} strokeWidth={2.1} aria-hidden="true" />
          <span>Exportar</span>
        </button>
        <span className="header-actions__divider" aria-hidden="true" />
        <button type="button" className="btn btn-primary" onClick={onPreview}>
          <Eye size={16} strokeWidth={2.1} aria-hidden="true" />
          <span>Vista previa</span>
        </button>
      </div>
    </header>
  );
}
