// =============================================================================
// HYDRA-UMC STUDIO - System Configuration Dialog, updates: components/config/UpdateProof.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// The proof the server asks before it applies, takes up or goes back an update: the password again (with an eye) and the one-time code of the account. The two fields
// show when the switches of the server ask for them, or after the server refused for lack of them. `useUpdateProof` keeps what was typed and signs in again with it
// (src/lib/updateGuard.ts); the fields are shown inside the confirmation of the self-update and of the fleet-update panels.
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PasswordInput } from '../PasswordInput';
import {
  emptyProof, proofNeeds, proofReady, readSwitches, reauthenticate, type Proof, type ProofNeeds, type ReauthResult, type UpdateSwitches,
} from '../../lib/updateGuard';

type Revealed = Partial<ProofNeeds>;

export function useUpdateProof() {
  const [switches, setSwitches] = useState<UpdateSwitches | null>(null);
  const [revealed, setRevealed] = useState<Revealed>({});
  const [proof, setProof] = useState<Proof>(emptyProof);

  useEffect(() => {
    let alive = true;
    void readSwitches().then((value) => { if (alive) setSwitches(value); });
    return () => { alive = false; };
  }, []);

  const needs = proofNeeds(switches, revealed);
  /** What the server said was missing: the fields it asks for show from now on. */
  const reveal = useCallback((reason: 'reauth' | 'second_factor' | 'second_factor_missing') => {
    setRevealed((now) => ({ ...now, password: true, ...(reason === 'second_factor' ? { code: true } : {}) }));
  }, []);
  const clear = useCallback(() => setProof(emptyProof), []);
  /** Signs in again when the password is asked for; nothing to do (ok) when it is not. */
  const prove = async (): Promise<ReauthResult> => (needs.password ? reauthenticate(proof, needs) : { ok: true });
  return { needs, proof, setProof, ready: proofReady(needs, proof), reveal, clear, prove };
}

export function UpdateProofFields({ needs, proof, onChange, prefix }: { needs: ProofNeeds; proof: Proof; onChange: (next: Proof) => void; prefix: string }) {
  const { t } = useTranslation();
  if (!needs.password && !needs.code) return null;
  const field = 'mt-1 block w-48 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200';
  return (
    <div className="space-y-2" data-testid={`${prefix}-proof`}>
      <p className="text-[10px] text-slate-500">{t('guard.hint')}</p>
      {needs.password && (
        <label className="block text-[10px] text-slate-400">{t('guard.password_label')}
          <PasswordInput value={proof.password} autoComplete="current-password" data-testid={`${prefix}-proof-password`} wrapperClassName="w-48" className={field}
            onChange={(event) => onChange({ ...proof, password: event.target.value })} />
        </label>
      )}
      {needs.code && (
        <label className="block text-[10px] text-slate-400">{t('guard.code_label')}
          <input title={t('tips.tp_code')} type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={20} value={proof.code} data-testid={`${prefix}-proof-code`} className={field}
            onChange={(event) => onChange({ ...proof, code: event.target.value.replace(/[^0-9a-zA-Z-]/g, '') })} />
        </label>
      )}
    </div>
  );
}
