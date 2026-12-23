import { useState, type ChangeEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import type { Language } from '../types';

interface PasswordInputProps {
  id?: string;
  name?: string;
  value: string;
  onChange: (e: ChangeEvent<HTMLInputElement>) => void;
  lang?: Language;
  required?: boolean;
  minLength?: number;
  placeholder?: string;
  autoComplete?: string;
  className?: string;
}

export function PasswordInput({
  id,
  name,
  value,
  onChange,
  lang = 'en',
  required,
  minLength,
  placeholder,
  autoComplete,
  className = 'w-full min-h-[44px] ps-3.5 pe-12 py-2.5 rounded-xl border border-[#E8D5A3] bg-[#FAF9F6] text-sm focus:outline-none focus:border-[#D4AF37]',
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  const toggleLabel =
    lang === 'ur'
      ? visible
        ? 'پاس ورڈ چھپائیں'
        : 'پاس ورڈ دکھائیں'
      : visible
        ? 'Hide password'
        : 'Show password';

  return (
    <div className="relative flex items-center">
      <input
        id={id}
        name={name}
        type={visible ? 'text' : 'password'}
        required={required}
        minLength={minLength}
        placeholder={placeholder}
        autoComplete={autoComplete}
        value={value}
        onChange={onChange}
        className={className}
      />
      <button
        type="button"
        onClick={() => setVisible((prev) => !prev)}
        aria-label={toggleLabel}
        aria-pressed={visible}
        title={toggleLabel}
        className="absolute inset-y-0 end-0 min-w-[44px] min-h-[44px] px-2.5 flex items-center justify-center text-[#252525]/60 hover:text-[#B88E1E] focus-visible:outline-2 focus-visible:outline-[#D4AF37] rounded-e-xl transition-colors cursor-pointer"
      >
        {visible ? <EyeOff className="w-4 h-4 shrink-0" /> : <Eye className="w-4 h-4 shrink-0" />}
      </button>
    </div>
  );
}
