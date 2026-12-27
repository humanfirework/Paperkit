import { useState, forwardRef } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { checkPasswordStrength } from '../../lib/passwordStrength';

// src/components/ui/PasswordInput.tsx
// Reusable password input for the Archive module. Supports an eye toggle for
// visibility, an optional strength bar, and an optional confirm-password
// field with mismatch warning. Used by compress (strength + confirm) and
// extract (plain) flows.

interface PasswordInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  showStrength?: boolean;
  showConfirm?: boolean;
  confirmPassword?: string;
  onConfirmChange?: (value: string) => void;
  disabled?: boolean;
}

export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(
  ({ value, onChange, placeholder, showStrength = false, showConfirm = false, confirmPassword = '', onConfirmChange, disabled = false }, ref) => {
    const { t } = useTranslation();
    const [visible, setVisible] = useState(false);

    const strength = showStrength ? checkPasswordStrength(value) : null;
    const mismatch = showConfirm && value && confirmPassword && value !== confirmPassword;

    return (
      <div className="space-y-2" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
        {/* Main password input */}
        <div style={{ position: 'relative' }}>
          <input
            ref={ref}
            type={visible ? 'text' : 'password'}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder || t('archive.enterPassword')}
            disabled={disabled}
            style={{
              width: '100%',
              padding: 'var(--space-3) var(--space-4)',
              paddingRight: '40px',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--color-border)',
              backgroundColor: 'var(--color-surface)',
              color: 'var(--color-text)',
              fontSize: 'var(--text-base)',
              opacity: disabled ? 0.5 : 1,
            }}
          />
          <button
            type="button"
            onClick={() => setVisible(!visible)}
            disabled={disabled}
            style={{ position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-subtle)' }}
            title={visible ? t('archive.hidePassword') : t('archive.showPassword')}
          >
            {visible ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>

        {/* Strength indicator */}
        {showStrength && value && strength && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
            <div style={{ flex: 1, height: '4px', borderRadius: 'var(--radius-full)', backgroundColor: 'var(--color-surface-2)', overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${strength.score}%`, backgroundColor: strength.color, transition: 'width 0.3s ease, background-color 0.3s ease' }} />
            </div>
            <span style={{ fontSize: 'var(--text-xs)', color: strength.color, fontVariantNumeric: 'tabular-nums' }}>
              {t(`archive.strength${strength.level.charAt(0).toUpperCase() + strength.level.slice(1)}`)}
            </span>
          </div>
        )}

        {/* Confirm password */}
        {showConfirm && (
          <input
            type={visible ? 'text' : 'password'}
            value={confirmPassword}
            onChange={(e) => onConfirmChange?.(e.target.value)}
            placeholder={t('archive.confirmPassword')}
            style={{
              width: '100%',
              padding: 'var(--space-3) var(--space-4)',
              borderRadius: 'var(--radius-md)',
              border: `1px solid ${mismatch ? 'var(--color-error)' : 'var(--color-border)'}`,
              backgroundColor: 'var(--color-surface)',
              color: 'var(--color-text)',
              fontSize: 'var(--text-base)',
            }}
          />
        )}

        {/* Mismatch warning */}
        {mismatch && (
          <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-error)' }}>
            {t('archive.passwordMismatch')}
          </p>
        )}
      </div>
    );
  }
);
PasswordInput.displayName = 'PasswordInput';

export default PasswordInput;
