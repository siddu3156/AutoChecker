import React, { useState, useRef, useCallback } from 'react';

interface FileDropZoneProps {
  label: string;
  accept: string;
  maxSizeMB?: number;
  onFileSelected: (file: File) => void;
  currentFileName?: string;
  disabled?: boolean;
}

export default function FileDropZone({
  label,
  accept,
  maxSizeMB = 20,
  onFileSelected,
  currentFileName,
  disabled = false,
}: FileDropZoneProps) {
  const [isDragOver, setIsDragOver] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const acceptedExtensions = accept
    .split(',')
    .map((ext) => ext.trim().toLowerCase().replace(/^\./, ''));

  const validateFile = (file: File): string | null => {
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (!acceptedExtensions.includes(ext)) {
      return `Unsupported file type. Allowed: ${accept}`;
    }
    if (file.size > maxSizeMB * 1024 * 1024) {
      return `File size exceeds ${maxSizeMB} MB.`;
    }
    return null;
  };

  const handleFile = (file: File) => {
    const validationError = validateFile(file);
    if (validationError) {
      setError(validationError);
      setSelectedFile(null);
      return;
    }
    setError('');
    setSelectedFile(file);
    onFileSelected(file);
  };

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setIsDragOver(false);
      if (disabled) return;
      const file = e.dataTransfer.files[0];
      if (file) handleFile(file);
    },
    [disabled]
  );

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
  };

  const handleRemove = () => {
    setSelectedFile(null);
    setError('');
    if (inputRef.current) inputRef.current.value = '';
  };

  const displayName = selectedFile?.name || currentFileName;

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={handleChange}
        disabled={disabled}
      />

      {displayName ? (
        <div className="flex items-center gap-3 border border-ae-border rounded px-4 py-3 bg-white">
          <svg className="h-5 w-5 text-ae-magenta flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
          <span className="text-sm text-ae-text truncate flex-1">{displayName}</span>
          {!disabled && (
            <button
              type="button"
              onClick={handleRemove}
              className="text-ae-muted hover:text-ae-error transition-colors ml-auto"
              aria-label="Remove file"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          )}
          {!disabled && (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="text-xs text-ae-magenta hover:underline ml-1"
            >
              Replace
            </button>
          )}
        </div>
      ) : (
        <div
          className={`border-2 border-dashed rounded-lg min-h-32 flex flex-col items-center justify-center gap-2 p-6 transition-colors cursor-pointer
            ${isDragOver ? 'border-ae-magenta bg-ae-magenta-light' : 'border-ae-border bg-ae-bg hover:border-ae-magenta hover:bg-ae-magenta-light'}
            ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
          onDragOver={(e) => { e.preventDefault(); if (!disabled) setIsDragOver(true); }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDrop}
          onClick={() => !disabled && inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); !disabled && inputRef.current?.click(); } }}
        >
          <svg className="h-8 w-8 text-ae-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
          </svg>
          <p className="text-sm font-medium text-ae-text">{label}</p>
          <p className="text-xs text-ae-muted">Drag and drop or click to select</p>
          <p className="text-xs text-ae-muted">Accepted: {accept} &mdash; Max {maxSizeMB} MB</p>
        </div>
      )}

      {error && <p className="text-ae-error text-xs mt-1">{error}</p>}
    </div>
  );
}
