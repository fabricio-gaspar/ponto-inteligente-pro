import React from 'react';
import { Loader2, X } from 'lucide-react';
import './face-capture.css';

interface FaceCapturePreviewProps {
  videoRef: React.RefObject<HTMLVideoElement>;
  label: string;
  status: string;
  busy?: boolean;
  onCancel: () => void;
  children?: React.ReactNode;
}

/** The camera is unobstructed; all instructions live outside the image. */
export function FaceCapturePreview({ videoRef, label, status, busy, onCancel, children }: FaceCapturePreviewProps) {
  return (
    <section className="face-capture" aria-label="Captura facial">
      <header className="face-capture__header">
        <div>
          <h2>Posicione seu rosto</h2>
          <p>Enquadre o rosto inteiro na câmera.</p>
        </div>
        <button type="button" className="face-capture__close" onClick={onCancel} aria-label="Cancelar">
          <X size={22} aria-hidden="true" />
        </button>
      </header>
      <div className="face-capture__preview">
        <video ref={videoRef} playsInline muted autoPlay aria-label={label} />
      </div>
      <div className="face-capture__guidance" role="status" aria-live="polite">
        <p className="face-capture__status">{busy && <Loader2 size={17} className="face-capture__spinner" aria-hidden="true" />}{status}</p>
        <p className="face-capture__hint">Mantenha o rosto visível e procure um local bem iluminado.</p>
      </div>
      {children}
    </section>
  );
}
