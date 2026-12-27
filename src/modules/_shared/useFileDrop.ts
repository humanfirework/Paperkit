import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';

// src/modules/_shared/useFileDrop.ts
// Window-level drag/drop hook. Tracks an `isDragging` flag while the user
// hovers files over the drop target and calls `onFiles` with the dropped
// File[] on release. Paths can be extracted via Tauri's fs plugin (stage 3)
// — for now we surface the standard File objects.

interface UseFileDropOptions {
  onFiles: (files: File[]) => void;
  /** Optional filter — return false to reject a file. */
  accept?: (file: File) => boolean;
}

export interface UseFileDropResult {
  isDragging: boolean;
  /** Spread onto the drop target node. */
  bind: {
    onDragEnter: (e: DragEvent) => void;
    onDragOver: (e: DragEvent) => void;
    onDragLeave: (e: DragEvent) => void;
    onDrop: (e: DragEvent) => void;
  };
}

export const useFileDrop = ({
  onFiles,
  accept,
}: UseFileDropOptions): UseFileDropResult => {
  const [isDragging, setIsDragging] = useState(false);
  const counterRef = useRef(0);

  const acceptRef = useRef(accept);
  useEffect(() => {
    acceptRef.current = accept;
  });

  const handleDragEnter = useCallback((e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    counterRef.current += 1;
    if (e.dataTransfer?.types?.includes('Files')) {
      setIsDragging(true);
    }
  }, []);

  const handleDragOver = useCallback((e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'copy';
    }
  }, []);

  const handleDragLeave = useCallback((e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    counterRef.current -= 1;
    if (counterRef.current <= 0) {
      counterRef.current = 0;
      setIsDragging(false);
    }
  }, []);

  const handleDrop = useCallback(
    (e: DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      counterRef.current = 0;
      setIsDragging(false);
      const fileList = e.dataTransfer?.files;
      if (!fileList || fileList.length === 0) return;
      const all = Array.from(fileList);
      const filtered = acceptRef.current ? all.filter(acceptRef.current) : all;
      if (filtered.length > 0) onFiles(filtered);
    },
    [onFiles],
  );

  return {
    isDragging,
    bind: {
      onDragEnter: handleDragEnter,
      onDragOver: handleDragOver,
      onDragLeave: handleDragLeave,
      onDrop: handleDrop,
    },
  };
};
