// =============================================================================
// HYDRA-UMC STUDIO - React Component: HeatedBedConfig.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
// =============================================================================

import { bedMaxFor, clampBedTargetTo } from '../lib/safetyLimits';
import { useSafetyState } from '../lib/accessStore';
import { useState } from 'react';
import { ConfirmDialog } from './ConfirmDialog';
import { HEATED_BED_MODELS, heatedBedModel, heatedBedSize, selectHeatedBed, resizeHeatedBed } from '../heatedBeds';
import { useTranslation } from 'react-i18next';
import { RotateCcw, Thermometer, Maximize2, Plus, Power } from 'lucide-react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Shared3DEnvironment } from './3d/Shared3DEnvironment';
import SharedModule3DView from './3d/SharedModule3DView';
import { useFleet } from '../storeContexts';
import { defaultHeatedBed, withModuleEnabled, withModuleField } from '../lib/moduleConfigs';



/**
 * Executes the  heated bed config logic. 
 * This function handles the necessary computations and state updates.
 */
export function HeatedBedConfig() {
  const { t } = useTranslation();
  const { robots, updateRobot } = useFleet();
  const [selectedRobotId, setSelectedRobotId] = useState<number>(() => robots[0]?.id ?? 1);
  // Switching the heater on switches 230 V mains: it asks first. Off never asks.
  const [pendingSsr, setPendingSsr] = useState(false);
  const selectedRobot = robots.find(r => r.id === selectedRobotId);
  const safety = useSafetyState();

  if (!selectedRobot) return null;

  const moduleData = selectedRobot.heatedBed as any;
  const isEnabled = moduleData?.enabled || false;
  const model = heatedBedModel(moduleData?.modelId);
  const size = heatedBedSize(moduleData);
  const previewDistance = Math.max(0.15, Math.max(size.width, size.length) / 1000 * 1.3);

  const handleToggle = () => {
    updateRobot(selectedRobot.id, {
      heatedBed: withModuleEnabled(moduleData, !isEnabled)
    } as any);
  };

  const handleSizeChange = (axis: 'width' | 'length', value: number) => {
    updateRobot(selectedRobot.id, {
      heatedBed: resizeHeatedBed(moduleData, axis, value)
    } as any);
  };

  const handleCustomChange = (field: string, value: any) => {
    updateRobot(selectedRobot.id, {
      heatedBed: withModuleField(moduleData, field, value)
    } as any);
  };

  
  const handleReset = () => {
    updateRobot(selectedRobot.id, {
      heatedBed: defaultHeatedBed()
    } as any);
  };
  
  return (
    <div className="h-full flex flex-col space-y-4 relative">
      <ConfirmDialog
        open={pendingSsr}
        message={t('modules.ssr_confirm')}
        confirmLabel={t('modules.on', 'ON')}
        onConfirm={() => { setPendingSsr(false); handleCustomChange('ssrActive', true); }}
        onCancel={() => setPendingSsr(false)}
      />
      <div className="flex items-center justify-between shrink-0">
        <h2 className="text-lg font-semibold text-slate-100 flex items-center gap-2">
          <Thermometer className="text-sky-400" size={20} /> {t('modules.heated_bed_title', 'Heated Bed')}
        </h2>
        <div className="flex items-center gap-2">
          {isEnabled && (
            <button title={t('tips.hb_reset')} onClick={handleReset} className="px-3 py-2 bg-slate-800 hover:bg-slate-700 rounded text-slate-200 text-sm flex items-center gap-2 transition-colors">
              <RotateCcw size={16} /> {t('modules.reset', 'Reset')}
            </button>
          )}
          <select title={t('tips.mod_robot')} 
          className="bg-slate-900 border border-slate-700 rounded px-3 py-2 min-h-[40px] text-sm font-medium text-slate-200 focus:outline-none focus:border-sky-500"
          value={selectedRobotId}
          onChange={(e) => setSelectedRobotId(Number(e.target.value))}
        >
          {robots.map(r => (
            <option key={r.id} value={r.id}>{r.name} - {r.role}</option>
          ))}
        </select>
        </div>
      </div>

      {!isEnabled ? (
        <div className="bg-slate-900 border border-slate-800 rounded-lg p-8 flex flex-col items-center justify-center text-center flex-1">
          <Thermometer className="text-slate-600 mb-3" size={48} />
          <h3 className="text-slate-200 font-medium mb-2">{t('modules.no_module_assigned', 'No Heated Bed Assigned', { machineType: 'Heated Bed' })}</h3>
          <p className="text-slate-400 text-sm max-w-md mb-6">
            {t('modules.no_module_desc', 'This robot does not currently have this module configured. Add one to enable its features.')}
          </p>
          <button title={t('tips.hb_enable')} 
            onClick={handleToggle}
            className="flex items-center gap-2 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/50 text-sky-400 px-4 py-2 rounded-lg font-medium transition-colors"
          >
            <Plus size={16} /> {t('modules.enable_module', 'Enable Heated Bed', { machineType: 'Heated Bed' })}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 flex-1 min-h-0">
          <div className="space-y-4 overflow-y-auto custom-scrollbar pr-2">
            <div className="bg-slate-900 border border-slate-800 rounded-lg p-4">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-medium text-slate-200">{t('modules.module_settings', 'Module Settings')}</h3>
                <button title={t('tips.mod_remove')} 
                  onClick={handleToggle}
                  className="text-[10px] text-rose-400 hover:text-rose-300 uppercase tracking-wider font-semibold"
                >
                  {t('modules.remove_module', 'Remove Module')}
                </button>
              </div>
              
              <div className="space-y-4">
                <label className="block text-sm text-slate-300">
                  {t('modules.heated_model')}
                  <select title={t('tips.hb_model')} className="mt-2 w-full bg-slate-950 border border-slate-700 rounded px-3 py-2"
                    value={model.id} onChange={e => updateRobot(selectedRobot.id, { heatedBed: selectHeatedBed(moduleData, e.target.value) })}>
                    {HEATED_BED_MODELS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
                  </select>
                </label>
                <p className="text-xs text-slate-400">{t('modules.heated_model_note')}</p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-400 mb-1 flex items-center gap-1">
                      <Maximize2 size={12} /> {t('modules.width_x', 'Width (X mm)')}
                    </label>
                    <input title={t('tips.hb_width')} 
                      type="number"
                      min="25" max="5000" step="5"
                      className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 min-h-[40px] text-xs text-slate-200 focus:outline-none focus:border-sky-500"
                      value={size.width}
                      onChange={(e) => handleSizeChange('width', Number(e.target.value))}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-400 mb-1 flex items-center gap-1">
                      <Maximize2 size={12} className="rotate-90" /> {t('modules.length_y', 'Length (Y mm)')}
                    </label>
                    <input title={t('tips.hb_length')} 
                      type="number"
                      min="25" max="5000" step="5"
                      className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 min-h-[40px] text-xs text-slate-200 focus:outline-none focus:border-sky-500"
                      value={size.length}
                      onChange={(e) => handleSizeChange('length', Number(e.target.value))}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-lg p-4 space-y-4">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-medium text-slate-200">{t('modules.heating_controls', 'Heating Controls')}</h3>
                <button title={t('tips.kb_bed_ssr')} 
                  onClick={() => (moduleData.ssrActive ? handleCustomChange('ssrActive', false) : setPendingSsr(true))}
                  className={`flex items-center justify-center gap-2 px-3 py-1 text-xs border transition-all font-medium rounded ${moduleData.ssrActive ? 'bg-rose-500/20 border-rose-500 text-rose-400' : 'bg-slate-950 border-slate-700 text-slate-400'}`}
                >
                  <Power size={12} /> {t('modules.ssr', 'SSR')} {moduleData.ssrActive ? t('modules.on', 'ON') : t('modules.off', 'OFF')}
                </button>
              </div>
              
              <div className="grid grid-cols-1 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-400 mb-1 flex items-center gap-1">
                    {t('modules.target_temp', 'Target Temp (°C)')}
                  </label>
                  <input title={t('tips.kb_bed_target')} 
                    type="number"
                    min="0" max={bedMaxFor(safety.limits, selectedRobot.model)} step="1"
                    className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 min-h-[40px] text-xs text-slate-200 focus:outline-none focus:border-rose-500"
                    value={moduleData?.targetTemp ?? 60}
                    onChange={(e) => handleCustomChange('targetTemp', clampBedTargetTo(Number(e.target.value), bedMaxFor(safety.limits, selectedRobot.model)))}
                  />
                </div>
              </div>

              <p role="note" data-testid="settings-only" className="text-xs text-amber-400">{t('kbstage.settings_only')}</p>
              <div className="grid grid-cols-2 gap-4">
                <div className="bg-slate-950 border border-slate-800 rounded p-3 flex flex-col items-center gap-1">
                  <div className="text-[10px] font-bold text-slate-500 uppercase">{t('modules.thermistor_1', 'Thermistor 1')}</div>
                  <div className="text-lg font-mono text-orange-400">{t('common.no_reading')}</div>
                </div>
                <div className="bg-slate-950 border border-slate-800 rounded p-3 flex flex-col items-center gap-1">
                  <div className="text-[10px] font-bold text-slate-500 uppercase">{t('modules.thermistor_2', 'Thermistor 2')}</div>
                  <div className="text-lg font-mono text-orange-400">{t('common.no_reading')}</div>
                </div>
              </div>
            </div>

          </div>
          
          <div className="bg-slate-900 border border-slate-800 rounded-lg overflow-hidden relative h-[400px] md:h-auto min-h-[400px]">
            <div className="absolute top-3 left-3 z-10 pointer-events-none">
              <span className="bg-slate-950/80 backdrop-blur text-slate-300 text-[10px] px-2 py-1 rounded border border-slate-800">
                {t('modules.live_view_3d', '3D Live View')}
              </span>
            </div>
            <Canvas camera={{ position: [previewDistance, previewDistance, previewDistance], fov: 50 }} shadows className="w-full h-full outline-none">
              <Shared3DEnvironment />
              
              {moduleData && <SharedModule3DView module={moduleData} type="heatedBed" />}
              
              <OrbitControls makeDefault maxPolarAngle={Math.PI / 2 + 0.1} minDistance={0.02} maxDistance={20} target={[0, 0, 0]} />
            </Canvas>
          </div>
        </div>
      )}
    </div>
  );
}
