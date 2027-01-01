// =============================================================================
// HYDRA-UMC STUDIO - React Component: PickAndPlace.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
// =============================================================================

import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RotateCcw, Cpu, Maximize2, Plus } from 'lucide-react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Shared3DEnvironment } from './3d/Shared3DEnvironment';
import SharedModule3DView from './3d/SharedModule3DView';
import { useFleet, useSettingsStore } from '../storeContexts';

/**
 * Executes the  pick and place logic. 
 * This function handles the necessary computations and state updates.
 */
export function PickAndPlace() {
  const { t } = useTranslation();
  const { settings, updateSettings } = useSettingsStore();
  const { robots, updateRobot } = useFleet();
  const [selectedRobotId, setSelectedRobotId] = useState<number>(() => robots[0]?.id ?? 1);
  const [machineType, setMachineType] = useState<'juanenPnP' | 'lumenPnP'>('juanenPnP');

  // Resizable split between Module Settings and the 3D viewer - default
  // 40/60 (viewer 1.5x the settings panel's own width) - matches
  // RobotDetail.tsx's own pointer-drag pattern for its right panel, same
  // persisted-to-uiLayout convention, applied here between these two
  // panels instead.
  const containerRef = useRef<HTMLDivElement>(null);
  const [settingsWidthPercent, setSettingsWidthPercent] = useState(settings.uiLayout?.pickAndPlaceSettingsWidthPercent ?? 40);
  const [isResizingSplit, setIsResizingSplit] = useState(false);
  const resizeStartRef = useRef({ percent: 0, x: 0 });
  const settingsWidthPercentRef = useRef(settingsWidthPercent);
  const uiLayoutRef = useRef(settings.uiLayout);

  useEffect(() => {
    settingsWidthPercentRef.current = settingsWidthPercent;
    uiLayoutRef.current = settings.uiLayout;
  }, [settingsWidthPercent, settings.uiLayout]);

  useEffect(() => {
    const handleMove = (e: PointerEvent) => {
      if (!isResizingSplit || !containerRef.current) return;
      const containerWidth = containerRef.current.getBoundingClientRect().width;
      if (containerWidth <= 0) return;
      const deltaPercent = ((e.clientX - resizeStartRef.current.x) / containerWidth) * 100;
      const newPercent = Math.max(20, Math.min(70, resizeStartRef.current.percent + deltaPercent));
      setSettingsWidthPercent(newPercent);
    };
    const handleUp = () => {
      if (!isResizingSplit) return;
      document.body.classList.remove('select-none');
      setIsResizingSplit(false);
      updateSettings({
        uiLayout: {
          ...uiLayoutRef.current,
          pickAndPlaceSettingsWidthPercent: settingsWidthPercentRef.current,
        }
      });
    };

    if (isResizingSplit) {
      window.addEventListener('pointermove', handleMove);
      window.addEventListener('pointerup', handleUp);
    }
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [isResizingSplit, updateSettings]);

  const selectedRobot = robots.find(r => r.id === selectedRobotId);
  if (!selectedRobot) return null;
  
  const moduleData = selectedRobot[machineType] as any;
  const isEnabled = moduleData?.enabled || false;
  
  const handleToggle = () => {
    updateRobot(selectedRobot.id, {
      [machineType]: { ...moduleData, enabled: !isEnabled }
    } as any);
  };
  
  const handleSizeChange = (axis: 'width' | 'length', value: number) => {
    updateRobot(selectedRobot.id, {
      [machineType]: { ...moduleData, size: { ...moduleData.size, [axis]: value } }
    } as any);
  };

  const isPnpMachine = machineType === 'juanenPnP' || machineType === 'lumenPnP';

  const handleAxisChange = (axis: 'axisX' | 'axisY' | 'axisZ' | 'nozzle1Rotation' | 'nozzle2Rotation', value: number) => {
    updateRobot(selectedRobot.id, {
      [machineType]: { ...moduleData, [axis]: value }
    } as any);
  };

  const handleReset = () => {
    updateRobot(selectedRobot.id, {
      [machineType]: {
        enabled: true, size: { width: 500, length: 500 }, worldPos: { x: 0, y: 0 }, worldRot: 0, renderScale: 1,
        ...(isPnpMachine ? { axisX: 0, axisY: 0, axisZ: 0, nozzle1Rotation: 0, nozzle2Rotation: 0 } : {}),
      }
    } as any);
  };
  
  return (
    <div className="h-full flex flex-col space-y-4">
      <div className="flex items-center justify-between shrink-0">
        <h2 className="text-lg font-semibold text-slate-100 flex items-center gap-2">
          <Cpu className="text-sky-400" size={20} /> {t('modules.pick_and_place_title', 'Pick & Place')}
        </h2>
        <div className="flex items-center gap-2">
          <select title={t('tips.pnp_type')} 
            className="bg-slate-900 border border-slate-700 rounded px-3 py-2 min-h-[40px] text-sm font-medium text-slate-200 focus:outline-none focus:border-sky-500"
            value={machineType}
            onChange={(e) => setMachineType(e.target.value as 'juanenPnP' | 'lumenPnP')}
          >
            <option value="juanenPnP">{t('modules.machine', 'Machine')}: JuanenPnP</option>
            <option value="lumenPnP">{t('modules.machine', 'Machine')}: LumenPnP</option>
          </select>

          {isEnabled && (
            <button title={t('tips.pnp_reset')} onClick={handleReset} className="px-3 py-2 bg-slate-800 hover:bg-slate-700 rounded text-slate-200 text-sm flex items-center gap-2 transition-colors">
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
          <Cpu className="text-slate-600 mb-3" size={48} />
          <h3 className="text-slate-200 font-medium mb-2">{t('modules.no_module_assigned', `No ${machineType === 'juanenPnP' ? 'JuanenPnP' : 'LumenPnP'} Assigned`, { machineType: machineType === 'juanenPnP' ? 'JuanenPnP' : 'LumenPnP' })}</h3>
          <p className="text-slate-400 text-sm max-w-md mb-6">
            {t('modules.no_module_desc', 'This robot does not currently have this module configured. Add one to enable its features.')}
          </p>
          <button title={t('tips.pnp_enable')} 
            onClick={handleToggle}
            className="flex items-center gap-2 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/50 text-sky-400 px-4 py-2 rounded-lg font-medium transition-colors"
          >
            <Plus size={16} /> {t('modules.enable_module', `Enable ${machineType === 'juanenPnP' ? 'JuanenPnP' : 'LumenPnP'}`, { machineType: machineType === 'juanenPnP' ? 'JuanenPnP' : 'LumenPnP' })}
          </button>
        </div>
      ) : (
        <div ref={containerRef} className="flex flex-col md:flex-row gap-4 flex-1 min-h-0">
          <div
            className="space-y-4 overflow-y-auto custom-scrollbar pr-2 md:shrink-0"
            style={{ width: '100%', ...(typeof window === 'undefined' || window.innerWidth >= 768 ? { width: `${settingsWidthPercent}%` } : {}) }}
          >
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
              
              {isPnpMachine ? (
                // Real machine, real fixed footprint (see LumenPnPRig.tsx) -
                // width/length don't apply here. These sliders pose the
                // real rig for preview - there's no live firmware feed for
                // this machine anywhere in the ecosystem yet (see
                // PnPModule's own comment in store.tsx), so this is a
                // manual jog, not a telemetry readout.
                <div className="space-y-3">
                  <p className="text-xs text-slate-400">{t('modules.machine_assets_note')}</p>
                  <p className="text-[10px] text-slate-500 uppercase tracking-wider">{t('modules.pnp_pose_preview', 'Pose preview (manual - no live feed yet)')}</p>
                  {([
                    ['axisX', t('modules.pnp_axis_x', 'X axis (mm)'), 0, 433],
                    ['axisY', t('modules.pnp_axis_y', 'Y axis (mm)'), 0, 487],
                    ['axisZ', t('modules.pnp_axis_z', 'Z axis, both nozzles (mm)'), 0, 90],
                    ['nozzle1Rotation', t('modules.pnp_nozzle1', 'Nozzle 1 rotation (deg)'), -180, 180],
                    ['nozzle2Rotation', t('modules.pnp_nozzle2', 'Nozzle 2 rotation (deg)'), -180, 180],
                  ] as const).map(([key, label, min, max]) => (
                    <div key={key}>
                      <label className="flex items-center justify-between text-[11px] font-medium text-slate-400 mb-1">
                        <span>{label}</span>
                        <span className="text-slate-300 font-mono">{Math.round((moduleData as any)?.[key] ?? 0)}</span>
                      </label>
                      <input title={t('tips.pnp_axis')}
                        type="range"
                        min={min} max={max} step={1}
                        className="w-full accent-sky-500"
                        value={(moduleData as any)?.[key] ?? 0}
                        onChange={(e) => handleAxisChange(key, Number(e.target.value))}
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-400 mb-1 flex items-center gap-1">
                        <Maximize2 size={12} /> {t('modules.width_x', 'Width (X mm)')}
                      </label>
                      <input title={t('tips.pnp_width')}
                        type="number"
                        min="10" max="5000" step="10"
                        className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 min-h-[40px] text-xs text-slate-200 focus:outline-none focus:border-sky-500"
                        value={moduleData?.size?.width || 500}
                        onChange={(e) => handleSizeChange('width', Number(e.target.value))}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-400 mb-1 flex items-center gap-1">
                        <Maximize2 size={12} className="rotate-90" /> {t('modules.length_y', 'Length (Y mm)')}
                      </label>
                      <input title={t('tips.pnp_length')}
                        type="number"
                        min="10" max="5000" step="10"
                        className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 min-h-[40px] text-xs text-slate-200 focus:outline-none focus:border-sky-500"
                        value={moduleData?.size?.length || 500}
                        onChange={(e) => handleSizeChange('length', Number(e.target.value))}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div title={t('tips.pnp_split')}
            className="hidden md:flex w-2 cursor-col-resize hover:bg-slate-700/50 rounded shrink-0 items-center justify-center transition-colors touch-none"
            onPointerDown={(e) => {
              e.preventDefault();
              document.body.classList.add('select-none');
              setIsResizingSplit(true);
              resizeStartRef.current = { percent: settingsWidthPercent, x: e.clientX };
            }}
          >
            <div className="w-0.5 h-12 bg-slate-600 rounded-full" />
          </div>

          <div className="flex-1 min-w-0 bg-slate-900 border border-slate-800 rounded-lg overflow-hidden relative h-[400px] md:h-auto min-h-[400px]">
            <div className="absolute top-3 left-3 z-10 pointer-events-none">
              <span className="bg-slate-950/80 backdrop-blur text-slate-300 text-[10px] px-2 py-1 rounded border border-slate-800">
                {t('modules.live_view_3d', '3D Live View')}
              </span>
            </div>
            <Canvas camera={{ position: [0.6, 0.6, 0.6], fov: 50 }} shadows className="w-full h-full outline-none">
              <Shared3DEnvironment />
              
              {moduleData && <SharedModule3DView module={moduleData} type={machineType} />}
              
              <OrbitControls makeDefault maxPolarAngle={Math.PI / 2 + 0.1} minDistance={0.2} maxDistance={3} target={[0, 0, 0]} />
            </Canvas>
          </div>
        </div>
      )}
    </div>
  );
}
