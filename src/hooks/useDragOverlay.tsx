import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Upload } from 'lucide-react';
import { useTranslation } from 'react-i18next';

// src/hooks/useDragOverlay.tsx
// Global file-drag overlay. Listens at the window level for dragenter/over/
// leave/drop of *files* and renders a full-screen accent-bordered hint while
// the user is dragging. The actual drop handling is delegated to per-module
// drop zones — this hook is purely a visual affordance so the user knows a
// drop target exists anywhere on screen.
//
// Usage: `const overlay = useDragOverlay();` then render `{overlay}` at the
// root of the app (it manages its own AnimatePresence + portal-free fixed
// positioning).

const EASE: [number, number, number, number] = [0.4, 0, 0.2, 1];

export const useDragOverlay = () => {
  const [isDragging, setIsDragging] = useState(false);
  const { t } = useTranslation();

  // Use a counter to handle nested dragenter/leave events correctly — the
  // browser fires enter/leave for every element boundary crossed.
  useEffect(() => {
    let counter = 0;

    const hasFiles = (e: DragEvent): boolean =>
      Boolean(e.dataTransfer?.types?.includes('Files'));

    const onDragEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      counter += 1;
      setIsDragging(true);
    };

    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    };

    const onDragLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      counter -= 1;
      if (counter <= 0) {
        counter = 0;
        setIsDragging(false);
      }
    };

    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      counter = 0;
      setIsDragging(false);
      // Intentionally do NOT consume the file list here — module-level drop
      // zones own the actual file ingestion. Preventing the default just
      // stops the browser from opening the file.
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  // Suppress the overlay when a native Tauri file-drop is in progress —
  // Tauri dispatches its own events and the OS draws its own feedback.
  const overlay = (
    <AnimatePresence>
      {isDragging && (
        <motion.div
          className="pointer-events-none fixed inset-0 z-[9500] flex items-center justify-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18, ease: EASE }}
        >
          {/* Dim backdrop */}
          <div
            className="absolute inset-0"
            style={{ backgroundColor: 'rgba(0, 0, 0, 0.35)' }}
          />
          {/* Dashed accent border with pulsing scale */}
          <motion.div
            className="relative flex flex-col items-center gap-3 rounded-[var(--radius-xl)] border-2 border-dashed px-12 py-10"
            style={{
              borderColor: 'var(--color-accent)',
              backgroundColor: 'var(--color-surface)',
            }}
            animate={{ scale: [1, 1.02, 1] }}
            transition={{
              duration: 1.4,
              ease: 'easeInOut',
              repeat: Infinity,
            }}
          >
            <motion.div
              className="flex h-14 w-14 items-center justify-center rounded-full"
              style={{ backgroundColor: 'var(--color-accent-soft)' }}
              animate={{ y: [0, -3, 0] }}
              transition={{
                duration: 1.4,
                ease: 'easeInOut',
                repeat: Infinity,
              }}
            >
              <Upload size={28} color="var(--color-accent)" />
            </motion.div>
            <span
              className="text-[15px] font-semibold"
              style={{ color: 'var(--color-text)' }}
            >
              {t('common.dragDropAdd')}
            </span>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return overlay;
};

export default useDragOverlay;
