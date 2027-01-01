// =============================================================================
// HYDRA-UMC STUDIO - React Component: NumberInput.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// A box for a number that may be negative or have decimals. A controlled type="number" box cannot be used: while only "-" is typed it reads as
// empty, so the value was replaced by 0 and -90 came out as 90. The text is kept as typed and only a finished number is handed on.
// =============================================================================
import { useState, type InputHTMLAttributes } from 'react';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & { value: number; onValue: (value: number) => void };

export function NumberInput({ value, onValue, onBlur, title, ...rest }: Props) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <input title={title} {...rest} type="text" inputMode="decimal" value={typed ?? String(value)}
      onChange={(e) => {
        const text = e.target.value.replace(',', '.');
        if (!/^-?\d*\.?\d*$/.test(text)) return;
        setTyped(text);
        const number = Number(text);
        if (text !== '' && !text.endsWith('.') && Number.isFinite(number)) onValue(number);
      }}
      onBlur={(e) => { setTyped(null); onBlur?.(e); }} />
  );
}
