import { motion } from 'framer-motion';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

// src/modules/_shared/ModuleLoadingFallback.tsx
// Suspense fallback shown while a lazy-loaded module's page chunk is being
// fetched. Keeps the layout stable (avoids CLS) and gives the user a clear
// "loading" affordance so the page never looks blank.

const ModuleLoadingFallback = () => {
  const { t } = useTranslation();
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      className="flex h-full w-full items-center justify-center p-8"
    >
      <div
        className="flex flex-col items-center gap-3"
        style={{ color: 'var(--color-text-muted)' }}
      >
        <Loader2
          size={22}
          className="animate-spin"
          style={{ color: 'var(--color-accent)' }}
        />
        <div className="text-[12px]">{t('common.loadingModule', { defaultValue: 'Loading…' })}</div>
      </div>
    </motion.div>
  );
};

export default ModuleLoadingFallback;
