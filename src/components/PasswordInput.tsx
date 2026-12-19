// =============================================================================
// HYDRA-UMC STUDIO - React Component: PasswordInput.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// A password, token or key field with an eye: hidden at first, one press shows what was typed and the next hides it again. The label of the button always says
// what the next press does and is translated in the eight languages. It takes the attributes of an input (the type is its own); every field that hides what is typed
// uses it (tools/check_password_eye.py fails the build when one does not).
// =============================================================================

import { useState, type InputHTMLAttributes } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { wrapperClassName?: string };

export function PasswordInput({ wrapperClassName, className, ...input }: Props) {
  const { t } = useTranslation();
  const [shown, setShown] = useState(false);
  const label = t(shown ? 'common.hide_password' : 'common.show_password');
  return (
    <span className={`relative flex items-center ${wrapperClassName ?? ''}`}>
      <input title={t('tips.pw_input')} {...input} type={shown ? 'text' : 'password'} className={`${className ?? ''} pr-9`} />
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-pressed={shown}
        onClick={() => setShown(value => !value)}
        className="absolute right-2 text-slate-500 hover:text-slate-200"
      >
        {shown ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
      </button>
    </span>
  );
}
