// =============================================================================
// HYDRA-UMC STUDIO - Saving and loading the scene: components/config/SceneFileButtons.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// Shown in Preferences while the file buttons are on. Loading a scene replaces every robot of the controller, so it asks first.
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useFleet } from '../../storeContexts';
import { ConfirmDialog } from '../ConfirmDialog';

const buttonClass = 'px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800';

export function SceneFileButtons() {
  const { t } = useTranslation();
  const { exportScene, importScene } = useFleet();
  const [asking, setAsking] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="flex gap-2" data-testid="scene-file-buttons">
      <button title={t('tips.sf_export')} type="button" data-testid="scene-export" onClick={exportScene} className={buttonClass}>{t('prefs.scene_export')}</button>
      <button title={t('tips.sf_import')} type="button" data-testid="scene-import" onClick={() => setAsking(true)} className={buttonClass}>{t('prefs.scene_import')}</button>
      <input title={t('tips.sf_import')} ref={input} type="file" accept=".json" className="hidden" data-testid="scene-import-file" onChange={importScene} />
      <ConfirmDialog
        open={asking}
        message={t('prefs.scene_import_confirm')}
        onCancel={() => setAsking(false)}
        onConfirm={() => { setAsking(false); input.current?.click(); }}
      />
    </div>
  );
}
