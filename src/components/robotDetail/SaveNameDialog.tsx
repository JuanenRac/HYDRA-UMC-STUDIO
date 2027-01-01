// =============================================================================
// HYDRA-UMC STUDIO - Robot Control Component: robotDetail/SaveNameDialog.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
//
// Asks for the name of the trajectory file to save, inside the page: window.prompt() would freeze it, with the STOP button in it.
// =============================================================================
import { useTranslation } from 'react-i18next';
import { useEffect, useRef } from 'react';
import { ConfirmDialog } from '../ConfirmDialog';

export function SaveNameDialog({ label, name, note, onChange, onConfirm, onCancel }: {
  label: string;
  /** null while the dialog is closed. */
  name: string | null;
  /** What went wrong, or what saving will replace. */
  note?: string;
  onChange: (name: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const open = name !== null;
  // runs after the effect of the dialog, which focuses Cancel
  useEffect(() => { if (open) input.current?.select(); if (open) input.current?.focus(); }, [open]);
  return (
    <ConfirmDialog
      open={open}
      message={label}
      danger={false}
      details={<><input title={t('tips.sn_name')} ref={input} type="text" value={name ?? ''} aria-label={label} data-testid="save-name" autoComplete="off" spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onConfirm(); } }}
        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm font-mono text-slate-200" />{note && <p role="alert" data-testid="save-problem" className="text-xs text-amber-400">{note}</p>}</>}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}
