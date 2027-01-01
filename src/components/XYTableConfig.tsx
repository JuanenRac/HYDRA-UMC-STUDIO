// =============================================================================
// HYDRA-UMC STUDIO - React Component: XYTableConfig.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
// =============================================================================

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RotateCcw, Crosshair, ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Save, Maximize2, Plus } from 'lucide-react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Grid, Box, Cylinder } from '@react-three/drei';
import { Shared3DEnvironment } from './3d/Shared3DEnvironment';
import { useFleet } from '../storeContexts';
import { downloadJson } from '../lib/sceneFiles';
import { configFileName, jogTarget, xyTableResetLayout, xyTableWithSize } from '../lib/moduleConfigs';
import { ConfirmDialog } from './ConfirmDialog';

/**
 * Executes the  x y table visualizer logic. 
 * This function handles the necessary computations and state updates.
 */
function XYTableVisualizer({ xyTable }: { xyTable: any }) {
  // Convert mm to meters for visualization and scale 4x
  const VISUAL_SCALE = 4;
  const width = (xyTable.tableSize.width / 1000) * VISUAL_SCALE;
  const length = (xyTable.tableSize.length / 1000) * VISUAL_SCALE;
  
  // Position is clamped to table bounds for visual safety
  const px = (Math.max(0, Math.min(xyTable.pos.x, xyTable.tableSize.width)) / 1000) * VISUAL_SCALE;
  const py = (Math.max(0, Math.min(xyTable.pos.y, xyTable.tableSize.length)) / 1000) * VISUAL_SCALE;
  
  
  
  return (
    <group position={[-width/2, 0, -length/2]}>
      {/* Table Bed */}
      <Box args={[width, 0.02, length]} position={[width/2, -0.01, length/2]} material-color="#1e293b" castShadow receiveShadow />
      
      {/* X/Y Axes indicators (Origin 0,0) */}
      <Box args={[width, 0.01, 0.01]} position={[width/2, 0.01, 0]} material-color="#ef4444" /> {/* X - Red */}
      <Box args={[0.01, 0.01, length]} position={[0, 0.01, length/2]} material-color="#22c55e" /> {/* Y - Green */}

      {/* Target Pointer */}
      <group position={[px, 0.05, py]}>
        <Cylinder args={[0.01, 0, 0.05]} position={[0, -0.025, 0]} material-color="#eab308" />
        <Cylinder args={[0.002, 0.002, 1]} position={[0, -0.5, 0]} material-color="#eab308" material-transparent material-opacity={0.3} />
      </group>
      
      <Grid 
        renderOrder={-1} 
        position={[width/2, 0, length/2]} 
        infiniteGrid 
        cellSize={0.05} 
        cellThickness={0.5} 
        sectionSize={0.5} 
        sectionThickness={1} 
        sectionColor="#334155" 
        fadeDistance={3} 
      />
    </group>
  );
}

/**
 * Executes the  x y table config logic. 
 * This function handles the necessary computations and state updates.
 */
export function XYTableConfig() {
  const { t } = useTranslation();
  const { robots, updateRobot, sendRobotCommand } = useFleet();
  const [selectedRobotId, setSelectedRobotId] = useState<number>(robots[0]?.id || 1);
  const [jogStep, setJogStep] = useState<number>(10);
  const [askReset, setAskReset] = useState(false);

  let selectedRobot = robots.find(r => r.id === selectedRobotId);
  // Real "adjust state during render" (React's own recommended replacement
  // for a reset-only effect): the previously selected robot can vanish out
  // from under this component (removed, or simply not loaded yet on
  // mount) - falling back to the first available robot and writing that
  // back into state right away, during this same render, avoids the extra
  // render pass a `useEffect` doing the same thing would cost, and never
  // fires again once `selectedRobotId` actually matches a real robot.
  if (!selectedRobot && robots.length > 0 && selectedRobotId !== robots[0].id) {
    setSelectedRobotId(robots[0].id);
    selectedRobot = robots[0];
  }
  const xyTable = selectedRobot?.xyTable;

  const handleReset = () => {
    if (!selectedRobot) return;
    // The layout goes as the layout command; the position goes back to zero with the table command.
    updateRobot(selectedRobot.id, {
      xyTable: xyTableResetLayout(xyTable)
    } as any);
    void sendRobotCommand(selectedRobot.id, 'table', { x: 0, y: 0, mode: 'absolute' }, (r) => ({
      pos: { ...r.pos, tx: 0, ty: 0 },
      xyTable: r.xyTable ? { ...r.xyTable, pos: { x: 0, y: 0 } } : r.xyTable,
    }));
  };

  const handleJog = (axis: 'x' | 'y', direction: number) => {
    if (!selectedRobot || !selectedRobot.hasXYTable || !xyTable) return;
    
    // One atomic table move to the position reached, kept inside the table (the other axis stays where it is).
    const target = jogTarget(xyTable.pos, xyTable.tableSize, axis, direction, jogStep);
    void sendRobotCommand(selectedRobot.id, 'table', { ...target, mode: 'absolute' }, (r) => ({
      pos: { ...r.pos, tx: target.x, ty: target.y },
      xyTable: r.xyTable ? { ...r.xyTable, pos: target } : r.xyTable,
    }));
  };

  const handleSizeChange = (axis: 'width' | 'length', value: number) => {
    if (!selectedRobot || !selectedRobot.hasXYTable || !xyTable) return;
    updateRobot(selectedRobot.id, {
      xyTable: xyTableWithSize(xyTable, axis, value)
    });
  };

  const handleAddTable = () => {
    if (!selectedRobot) return;
    // Enabling the table also writes the layout the table needs, so the size fields and the jog work at once and no Reset is needed first.
    updateRobot(selectedRobot.id, xyTable ? { hasXYTable: true } : { hasXYTable: true, xyTable: xyTableResetLayout(undefined) } as any);
  };

  // Export the current table config to a downloadable JSON file, the same as the identically-labeled "Save Config" button of ATCToolsConfig.tsx,
  // which this mirrors.
  const saveConfig = () => {
    if (!selectedRobot || !xyTable) return;
    downloadJson(configFileName('xytable_config', selectedRobot.name), xyTable);
  };

  if (!selectedRobot) return null;

  return (
    <div className="h-full flex flex-col space-y-4">
      <div className="flex items-center justify-between shrink-0">
        <h2 className="text-lg font-semibold text-slate-100 flex items-center gap-2">
          <Crosshair className="text-amber-400" size={20} /> {t('modules.xy_table_title', 'XY Table')}
        </h2>
        <div className="flex items-center gap-2">
          {selectedRobot.hasXYTable && (
            <button title={t('modules.tip_xy_reset')} onClick={() => setAskReset(true)} className="px-3 py-2 bg-slate-800 hover:bg-slate-700 rounded text-slate-200 text-sm flex items-center gap-2 transition-colors">
              <RotateCcw size={16} /> {t('modules.reset', 'Reset')}
            </button>
          )}
          <select title={t('modules.tip_robot')} 
          className="bg-slate-900 border border-slate-700 rounded px-3 py-2 min-h-[40px] text-sm font-medium text-slate-200 focus:outline-none focus:border-amber-500"
          value={selectedRobotId}
          onChange={(e) => setSelectedRobotId(Number(e.target.value))}
        >
          {robots.map(r => (
            <option key={r.id} value={r.id}>{r.name} - {r.role}</option>
          ))}
        </select>
        </div>
      </div>

      {!selectedRobot.hasXYTable ? (
        <div className="bg-slate-900 border border-slate-800 rounded-lg p-8 flex flex-col items-center justify-center text-center flex-1">
          <Crosshair className="text-slate-600 mb-3" size={48} />
          <h3 className="text-slate-200 font-medium mb-2">{t('modules.no_module_assigned', 'No XY Table Assigned', { machineType: 'XY Table' })}</h3>
          <p className="text-slate-400 text-sm max-w-md mb-6">
            {t('modules.no_module_desc', 'This robot does not currently have this module configured. Add one to enable its features.')}
          </p>
          <button title={t('modules.tip_xy_add')} 
            onClick={handleAddTable}
            className="flex items-center gap-2 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/50 text-amber-400 px-4 py-2 rounded-lg font-medium transition-colors"
          >
            <Plus size={16} /> {t('modules.enable_module', 'Enable XY Table', { machineType: 'XY Table' })}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 flex-1 min-h-0">
          <div className="space-y-4 overflow-y-auto custom-scrollbar pr-2">
            <div className="bg-slate-900 border border-slate-800 rounded-lg p-4">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-medium text-slate-200">{t('modules.module_settings', 'Table Settings')}</h3>
                <button title={t('modules.tip_xy_remove')} 
                  onClick={() => updateRobot(selectedRobot.id, { hasXYTable: false })}
                  className="text-[10px] text-rose-400 hover:text-rose-300 uppercase tracking-wider font-semibold"
                >
                  {t('modules.remove_module', 'Remove Module')}
                </button>
              </div>
              
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-400 mb-1 flex items-center gap-1">
                      <Maximize2 size={12} /> {t('modules.width_x', 'Width (X mm)')}
                    </label>
                    <input title={t('modules.tip_xy_width')} 
                      type="number"
                      min="100" max="5000" step="10"
                      className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 min-h-[40px] text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                      value={xyTable?.tableSize.width || 500}
                      onChange={(e) => handleSizeChange('width', Number(e.target.value))}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-400 mb-1 flex items-center gap-1">
                      <Maximize2 size={12} className="rotate-90" /> {t('modules.length_y', 'Length (Y mm)')}
                    </label>
                    <input title={t('modules.tip_xy_length')} 
                      type="number"
                      min="100" max="5000" step="10"
                      className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-2 min-h-[40px] text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                      value={xyTable?.tableSize.length || 500}
                      onChange={(e) => handleSizeChange('length', Number(e.target.value))}
                    />
                  </div>
                </div>
              </div>
            </div>
            
            <div className="bg-slate-900 border border-slate-800 rounded-lg p-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-medium text-slate-200">{t('modules.jog', 'Manual Jog Control')}</h3>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-slate-400 font-medium uppercase tracking-wider">{t('modules.step', 'Step:')}</span>
                  <select title={t('modules.tip_xy_step')} 
                    className="bg-slate-950 border border-slate-800 rounded px-2 py-1 min-h-[36px] text-xs text-amber-400 font-mono focus:outline-none focus:border-amber-500"
                    value={jogStep}
                    onChange={(e) => setJogStep(Number(e.target.value))}
                  >
                    <option value={0.01}>0.01 mm</option>
                    <option value={0.1}>0.1 mm</option>
                    <option value={1}>1.0 mm</option>
                    <option value={2}>2.0 mm</option>
                    <option value={5}>5.0 mm</option>
                    <option value={10}>10.0 mm</option>
                    <option value={100}>100.0 mm</option>
                  </select>
                </div>
              </div>
              
              <div className="grid grid-cols-2 gap-4">
                <div className="bg-slate-950 border border-slate-800 rounded p-3 flex flex-col items-center gap-2">
                  <div className="text-[10px] font-bold text-slate-500 uppercase">{t('modules.x_axis')}</div>
                  <div className="text-lg font-mono text-amber-400">{xyTable?.pos.x.toFixed(2) || '0.00'}</div>
                  <div className="flex gap-2 mt-1 w-full justify-center">
                    <button title={t('modules.tip_xy_x_minus')} aria-label={t('modules.tip_xy_x_minus')} onClick={() => handleJog('x', -1)} className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center bg-slate-800 hover:bg-slate-700 hover:glow-border-sky border border-slate-700 transition-all rounded text-slate-300">
                      <ArrowLeft size={20} />
                    </button>
                    <button title={t('modules.tip_xy_x_plus')} aria-label={t('modules.tip_xy_x_plus')} onClick={() => handleJog('x', 1)} className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center bg-slate-800 hover:bg-slate-700 hover:glow-border-sky border border-slate-700 transition-all rounded text-slate-300">
                      <ArrowRight size={20} />
                    </button>
                  </div>
                </div>
                
                <div className="bg-slate-950 border border-slate-800 rounded p-3 flex flex-col items-center gap-2">
                  <div className="text-[10px] font-bold text-slate-500 uppercase">{t('modules.y_axis')}</div>
                  <div className="text-lg font-mono text-amber-400">{xyTable?.pos.y.toFixed(2) || '0.00'}</div>
                  <div className="flex gap-2 mt-1 w-full justify-center">
                    <button title={t('modules.tip_xy_y_minus')} aria-label={t('modules.tip_xy_y_minus')} onClick={() => handleJog('y', -1)} className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center bg-slate-800 hover:bg-slate-700 hover:glow-border-sky border border-slate-700 transition-all rounded text-slate-300">
                      <ArrowDown size={20} />
                    </button>
                    <button title={t('modules.tip_xy_y_plus')} aria-label={t('modules.tip_xy_y_plus')} onClick={() => handleJog('y', 1)} className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center bg-slate-800 hover:bg-slate-700 hover:glow-border-sky border border-slate-700 transition-all rounded text-slate-300">
                      <ArrowUp size={20} />
                    </button>
                  </div>
                </div>
              </div>
              
              <div className="mt-4 flex justify-end">
                <button title={t('modules.tip_xy_save')} onClick={saveConfig} className="flex items-center justify-center gap-2 min-h-[44px] bg-slate-800 hover:bg-slate-700 hover:glow-border-sky border border-slate-700 transition-all text-slate-200 px-4 py-2 rounded transition-colors text-xs font-medium">
                  <Save size={16} /> {t('modules.save_config', 'Save Config')}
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
            <Canvas camera={{ position: [0.6, 0.6, 0.6], fov: 50 }} shadows className="w-full h-full outline-none">
              <Shared3DEnvironment />
              
              {xyTable && <XYTableVisualizer xyTable={xyTable} />}
              
              <OrbitControls makeDefault maxPolarAngle={Math.PI / 2 + 0.1} minDistance={0.2} maxDistance={3} target={[0, 0, 0]} />
            </Canvas>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={askReset}
        message={t('confirm.xy_reset', { name: selectedRobot?.name ?? '' })}
        onConfirm={() => { setAskReset(false); handleReset(); }}
        onCancel={() => setAskReset(false)}
      />
    </div>
  );
}
