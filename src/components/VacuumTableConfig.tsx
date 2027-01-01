// =============================================================================
// HYDRA-UMC STUDIO - React Component: VacuumTableConfig.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
// =============================================================================

import { useState } from 'react';
import { VACUUM_TABLE_MODELS, vacuumTableModel, selectVacuumTable, vacuumTableSize, resizeVacuumTable } from '../vacuumTables';
import { useTranslation } from 'react-i18next';
import { RotateCcw, Wind, Maximize2, Plus, Power } from 'lucide-react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Shared3DEnvironment } from './3d/Shared3DEnvironment';
import SharedModule3DView from './3d/SharedModule3DView';
import { useFleet } from '../storeContexts';
import { defaultVacuumTable, withModuleEnabled, withModuleField } from '../lib/moduleConfigs';



/**
 * Executes the  vacuum table config logic. 
 * This function handles the necessary computations and state updates.
 */
export function VacuumTableConfig() {
  const { t } = useTranslation();
  const { robots, updateRobot } = useFleet();
  const [selectedRobotId, setSelectedRobotId] = useState<number>(() => robots[0]?.id ?? 1);
  const selectedRobot = robots.find(r => r.id === selectedRobotId);

  if (!selectedRobot) return null;

  const moduleData = selectedRobot.vacuumTable;
  const model = vacuumTableModel(moduleData?.modelId);
  const size = vacuumTableSize(moduleData);
  const previewDistance = Math.max(0.15, Math.max(size.width, size.length) / 1000 * 1.3);
  const isEnabled = moduleData?.enabled || false;

  const handleToggle = () => {
    updateRobot(selectedRobot.id, {
      vacuumTable: withModuleEnabled(moduleData?.customSize === true ? moduleData : selectVacuumTable(moduleData, model.id), !isEnabled)
    } as any);
  };

  const handleModelChange = (id: string) => {
    updateRobot(selectedRobot.id, { vacuumTable: selectVacuumTable(moduleData, id) });
  };

  const handleCustomChange = (field: string, value: any) => {
    updateRobot(selectedRobot.id, {
      vacuumTable: withModuleField(moduleData, field, value)
    } as any);
  };

  
  const handleReset = () => {
    updateRobot(selectedRobot.id, {
      vacuumTable: defaultVacuumTable(VACUUM_TABLE_MODELS[0].id)
    } as any);
  };
  
  return (
    <div className="h-full flex flex-col space-y-4">
      <div className="flex items-center justify-between shrink-0">
        <h2 className="text-lg font-semibold text-slate-100 flex items-center gap-2">
          <Wind className="text-sky-400" size={20} /> {t('modules.vacuum_table_title', 'Vacuum Table')}
        </h2>
        <div className="flex items-center gap-2">
          {isEnabled && (
            <button title={t('tips.vt_reset')} onClick={handleReset} className="px-3 py-2 bg-slate-800 hover:bg-slate-700 rounded text-slate-200 text-sm flex items-center gap-2 transition-colors">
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
          <Wind className="text-slate-600 mb-3" size={48} />
          <h3 className="text-slate-200 font-medium mb-2">{t('modules.no_module_assigned', 'No Vacuum Table Assigned', { machineType: 'Vacuum Table' })}</h3>
          <p className="text-slate-400 text-sm max-w-md mb-6">
            {t('modules.no_module_desc', 'This robot does not currently have this module configured. Add one to enable its features.')}
          </p>
          <button title={t('tips.vt_enable')} 
            onClick={handleToggle}
            className="flex items-center gap-2 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/50 text-sky-400 px-4 py-2 rounded-lg font-medium transition-colors"
          >
            <Plus size={16} /> {t('modules.enable_module', 'Enable Vacuum Table', { machineType: 'Vacuum Table' })}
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
                  {t('modules.vacuum_model')}
                  <select title={t('tips.vt_model')} className="mt-2 w-full bg-slate-950 border border-slate-700 rounded px-3 py-2"
                    value={model.id} onChange={e => handleModelChange(e.target.value)}>
                    {VACUUM_TABLE_MODELS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
                  </select>
                </label>
                <p className="text-xs text-slate-400">{t('modules.vacuum_model_note')}</p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-400 mb-1 flex items-center gap-1">
                      <Maximize2 size={12} /> {t('modules.width_x', 'Width (X mm)')}
                    </label>
                    <input title={t('tips.vt_width')} 
                      type="number"
                      min="10" max="5000" step="5"
                      className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 min-h-[40px] text-xs text-slate-200 focus:outline-none focus:border-sky-500"
                      value={size.width}
                      onChange={e => { if (e.target.value !== '') updateRobot(selectedRobot.id, { vacuumTable: resizeVacuumTable(moduleData, 'width', Number(e.target.value)) }); }}
                      
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-400 mb-1 flex items-center gap-1">
                      <Maximize2 size={12} className="rotate-90" /> {t('modules.length_y', 'Length (Y mm)')}
                    </label>
                    <input title={t('tips.vt_length')} 
                      type="number"
                      min="10" max="5000" step="5"
                      className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 min-h-[40px] text-xs text-slate-200 focus:outline-none focus:border-sky-500"
                      value={size.length}
                      onChange={e => { if (e.target.value !== '') updateRobot(selectedRobot.id, { vacuumTable: resizeVacuumTable(moduleData, 'length', Number(e.target.value)) }); }}
                      
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-lg p-4">
              <h3 className="text-sm font-medium text-slate-200 mb-4">{t('modules.vacuum_controls', 'Vacuum Controls')}</h3>
              <div className="grid grid-cols-2 gap-4">
                <button title={t('tips.vt_pump')} 
                  onClick={() => handleCustomChange('pumpActive', !moduleData.pumpActive)}
                  className={`flex items-center justify-center gap-2 min-h-[44px] border transition-all text-sm font-medium rounded ${moduleData.pumpActive ? 'bg-sky-500/20 border-sky-500 text-sky-400' : 'bg-slate-950 border-slate-700 text-slate-400'}`}
                >
                  <Power size={16} /> {t('modules.pump', 'Pump')} {moduleData.pumpActive ? t('modules.on', 'ON') : t('modules.off', 'OFF')}
                </button>
                <button title={t('tips.vt_valve')} 
                  onClick={() => handleCustomChange('valveActive', !moduleData.valveActive)}
                  className={`flex items-center justify-center gap-2 min-h-[44px] border transition-all text-sm font-medium rounded ${moduleData.valveActive ? 'bg-sky-500/20 border-sky-500 text-sky-400' : 'bg-slate-950 border-slate-700 text-slate-400'}`}
                >
                  <Wind size={16} /> {t('modules.valve', 'Valve')} {moduleData.valveActive ? t('modules.open', 'OPEN') : t('modules.closed', 'CLOSED')}
                </button>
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
              
              {moduleData && <SharedModule3DView module={moduleData} type="vacuumTable" />}
              
              <OrbitControls makeDefault maxPolarAngle={Math.PI / 2 + 0.1} minDistance={0.02} maxDistance={20} target={[0, 0, 0]} />
            </Canvas>
          </div>
        </div>
      )}
    </div>
  );
}
