// =============================================================================
// HYDRA-UMC STUDIO - React Component: ATCToolsConfig.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
// =============================================================================

import { useTranslation } from 'react-i18next';
import { useState, useRef } from 'react';
import { type ATCGrid, type ToolType, type ATCConfig } from '../store';
import { URTC_TOOLS } from './robotDetail/shared';
import { downloadJson } from '../lib/sceneFiles';
import { atcGridChange, atcPositionChange, atcPositionOf, atcRevolverSlotsChange, atcSlotCount, atcToolsWithTool, configFileName, defaultAtcConfig, parseAtcConfigText } from '../lib/moduleConfigs';
import { Settings, Grid3X3, CircleDashed, MapPin, ChevronDown, ChevronUp, Save, Upload, Server } from 'lucide-react';

import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { useFleet } from '../storeContexts';
import { ConfirmDialog } from './ConfirmDialog';
import { NumberInput } from './NumberInput';

/**
 * Executes the Cnm logic. 
 * This function handles the necessary computations and state updates.
 */
function cnm(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Executes the  a t c tools config logic. 
 * This function handles the necessary computations and state updates.
 */
export function ATCToolsConfig() {
  const { t } = useTranslation();
  const { robots, updateRobot } = useFleet();
  const [selectedRobotId, setSelectedRobotId] = useState<number>(robots[0]?.id || 1);
  const [askRemove, setAskRemove] = useState(false);
  const [badFile, setBadFile] = useState(false);
  const [editingSlot, setEditingSlot] = useState<number | 'revolver' | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  let selectedRobot = robots.find(r => r.id === selectedRobotId);
  // Real "adjust state during render" (React's own recommended
  // replacement for a reset-only effect) - see XYTableConfig.tsx's own
  // identical pattern for the full rationale.
  if (!selectedRobot && robots.length > 0 && selectedRobotId !== robots[0].id) {
    setSelectedRobotId(robots[0].id);
    selectedRobot = robots[0];
  }

  if (!selectedRobot) return null;

  const atcConfig = selectedRobot.atc;

  const updateAtcConfig = (updates: Partial<ATCConfig>) => {
    if (!atcConfig) return;
    updateRobot(selectedRobot.id, {
      atc: { ...atcConfig, ...updates }
    });
  };

  const enableATC = () => {
    updateRobot(selectedRobot.id, { atc: defaultAtcConfig() });
  };

  const disableATC = () => {
    updateRobot(selectedRobot.id, { atc: undefined });
  };

  if (!atcConfig) {
    return (
      <div className="h-full flex flex-col space-y-4">
        <div className="flex items-center justify-between shrink-0">
          <h2 className="text-lg font-semibold text-slate-100 flex items-center gap-2">
            <Settings className="text-sky-400" size={20} /> {t('modules.atc_title', 'ATC Tools Configuration')}
          </h2>
          <div className="flex items-center gap-2">
        <select title={t('modules.tip_robot')} 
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
        <div className="bg-slate-900 border border-slate-800 rounded-lg p-8 flex flex-col items-center justify-center text-center flex-1">
          <Settings className="text-slate-600 mb-3" size={48} />
          <h3 className="text-slate-200 font-medium mb-2">{t('modules.no_module_assigned', 'No ATC Configured', { machineType: 'ATC' })}</h3>
          <p className="text-slate-400 text-sm max-w-md mb-6">
            {t('modules.no_module_desc', 'This robot does not currently have an Automatic Tool Changer (ATC) configured. Add one to enable automated tool swapping.')}
          </p>
          <button title={t('modules.tip_atc_enable')} 
            onClick={enableATC}
            className="flex items-center gap-2 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/50 text-sky-400 px-4 py-2 rounded-lg font-medium transition-colors"
          >
            {t('modules.enable_module', 'Enable ATC', { machineType: 'ATC' })}
          </button>
        </div>
      </div>
    );
  }

  const handleGridChange = (grid: ATCGrid) => {
    updateAtcConfig(atcGridChange(grid));
  };

  const handleRevolverSlotsChange = (slots: number) => {
    updateAtcConfig(atcRevolverSlotsChange(slots));
  };

  const slotCount = atcSlotCount(atcConfig);

  const handleToolUpdate = (slot: number, tool: ToolType) => {
    updateAtcConfig({ tools: atcToolsWithTool(atcConfig.tools, slot, tool) });
  };

  const handlePosUpdate = (slot: number | 'revolver', field: string, value: number) => {
    updateAtcConfig(atcPositionChange(atcConfig, slot, field, value));
  };

  const saveConfig = () => downloadJson(configFileName('atc_config', selectedRobot.name), atcConfig);

  const loadConfig = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      let loaded = null;
      try {
        loaded = parseAtcConfigText(event.target?.result as string);
      } catch {
        loaded = null;
      }
      setBadFile(!loaded);
      if (loaded) updateAtcConfig(loaded);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const renderPosEditor = (slot: number | 'revolver') => {
    const pos = atcPositionOf(atcConfig, slot);

    return (
      <div className="mt-3 p-3 bg-slate-900 border border-slate-800 rounded-lg">
        <div className="grid grid-cols-3 gap-2 mb-2">
          {['j1', 'j2', 'j3', 'j4', 'j5', 'j6'].map(f => (
            <div key={f}>
              <label className="block text-[9px] font-bold text-slate-500 uppercase">{f.toUpperCase()} (°)</label>
              <NumberInput title={t('modules.tip_atc_joint')} value={(pos as any)[f] || 0} onValue={(value) => handlePosUpdate(slot, f, value)} className="w-full bg-slate-950 border border-slate-800 rounded px-2 py-1 text-xs text-slate-300 font-mono focus:border-sky-500 outline-none" />
            </div>
          ))}
        </div>
        {selectedRobot.hasXYTable && (
          <div className="grid grid-cols-2 gap-2 mt-2 pt-2 border-t border-slate-800/50">
            {['tx', 'ty'].map(f => (
              <div key={f}>
                <label className="block text-[9px] font-bold text-amber-500/80 uppercase">Table {f.replace('t', '').toUpperCase()} (mm)</label>
                <NumberInput title={t('modules.tip_atc_table')} value={(pos as any)[f] || 0} onValue={(value) => handlePosUpdate(slot, f, value)} className="w-full bg-slate-950 border border-slate-800 rounded px-2 py-1 text-xs text-slate-300 font-mono focus:border-amber-500 outline-none" />
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="h-full flex flex-col space-y-4">
      <div className="flex items-center justify-between shrink-0 flex-wrap gap-2">
        <div className="flex items-center gap-4">
          <h2 className="text-lg font-semibold text-slate-100 flex items-center gap-2">
            <Settings className="text-sky-400" size={20} /> {t('modules.atc_title', 'ATC Tools Configuration')}
          </h2>
          <select title={t('modules.tip_robot')} 
            className="bg-slate-900 border border-slate-700 rounded px-3 py-1.5 min-h-[36px] text-sm font-medium text-slate-200 focus:outline-none focus:border-sky-500"
            value={selectedRobotId}
            onChange={(e) => setSelectedRobotId(Number(e.target.value))}
          >
            {robots.map(r => (
              <option key={r.id} value={r.id}>{r.name} - {r.role}</option>
            ))}
          </select>
        </div>
        
        <div className="flex items-center gap-2">
          <input title={t('tips.atc_file')} type="file" accept=".json" className="hidden" ref={fileInputRef} onChange={loadConfig} />
          <button title={t('modules.tip_atc_load')} onClick={() => fileInputRef.current?.click()} className="flex items-center gap-2 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 hover:glow-border-sky border border-slate-700 transition-all text-slate-200 text-xs font-semibold rounded-lg transition-colors border border-slate-700">
            <Upload size={14} /> {t('common.load', 'Load Config')}
          </button>
          <button title={t('modules.tip_atc_save')} onClick={saveConfig} className="flex items-center gap-2 px-3 py-1.5 bg-sky-500/10 hover:bg-sky-500/20 text-sky-400 text-xs font-semibold rounded-lg transition-colors border border-sky-500/30">
            <Save size={14} />{t('modules.save_config', 'Save Config')}</button>
          <button title={t('modules.tip_atc_remove')} onClick={() => setAskRemove(true)} className="flex items-center gap-2 px-3 py-1.5 text-rose-400 text-xs font-semibold hover:text-rose-300 ml-2">
            {t('modules.remove_module', 'Remove ATC')}
          </button>
        </div>
      </div>

      {badFile && <div role="alert" className="px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs">{t('modules.atc_invalid_file')}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 flex-1 min-h-0">
        {/* Left Side: Config */}
        <div className="bg-slate-900 border border-slate-800 rounded-lg p-4 flex flex-col overflow-y-auto custom-scrollbar">
          <div className="flex flex-col sm:flex-row gap-2 mb-6 shrink-0">
            <button title={t('modules.tip_atc_vertical')}
              onClick={() => updateAtcConfig({ type: 'vertical_panel' })}
              className={cnm("flex-1 py-2 sm:py-3 px-2 sm:px-3 rounded-lg text-xs sm:text-sm font-semibold transition-colors flex items-center justify-center gap-1.5 sm:gap-2", 
                atcConfig.type === 'vertical_panel' ? "bg-sky-500/20 text-sky-400 border border-sky-500/30 shadow-sm" : "text-slate-400 hover:text-slate-300 hover:bg-slate-950 border border-transparent")}
            >
              <Grid3X3 size={16} /> {t('modules.vertical', 'Vertical')}
            </button>
            <button title={t('modules.tip_atc_horizontal')}
              onClick={() => updateAtcConfig({ type: 'horizontal_panel' })}
              className={cnm("flex-1 py-2 sm:py-3 px-2 sm:px-3 rounded-lg text-xs sm:text-sm font-semibold transition-colors flex items-center justify-center gap-1.5 sm:gap-2", 
                atcConfig.type === 'horizontal_panel' ? "bg-sky-500/20 text-sky-400 border border-sky-500/30 shadow-sm" : "text-slate-400 hover:text-slate-300 hover:bg-slate-950 border border-transparent")}
            >
              <Server size={16} /> {t('modules.horizontal', 'Horizontal')}
            </button>
            <button title={t('modules.tip_atc_revolver')}
              onClick={() => updateAtcConfig({ type: 'revolver' })}
              className={cnm("flex-1 py-2 sm:py-3 px-2 sm:px-3 rounded-lg text-xs sm:text-sm font-semibold transition-colors flex items-center justify-center gap-1.5 sm:gap-2", 
                atcConfig.type === 'revolver' ? "bg-sky-500/20 text-sky-400 border border-sky-500/30 shadow-sm" : "text-slate-400 hover:text-slate-300 hover:bg-slate-950 border border-transparent")}
            >
              <CircleDashed size={16} /> {t('modules.revolver', 'Revolver')}
            </button>
          </div>

          {(atcConfig.type === 'vertical_panel' || atcConfig.type === 'horizontal_panel') ? (
            <div className="mb-6 shrink-0">
              <label className="block text-xs font-semibold text-slate-400 mb-2 uppercase tracking-wider">{t('modules.panel_grid_layout', 'Panel Grid Layout')}</label>
              <select title={t('modules.tip_atc_grid')}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-4 py-3 text-sm text-slate-200 focus:outline-none focus:border-sky-500"
                value={atcConfig.panelGrid}
                onChange={(e) => handleGridChange(e.target.value as ATCGrid)}
              >
                {['1x1', '1x2', '2x1', '2x2', '2x3', '3x2', '3x3', '3x4', '4x3', '4x4'].map(g => (
                  <option key={g} value={g}>{g} Grid</option>
                ))}
              </select>
            </div>
          ) : (
            <div className="mb-6 shrink-0">
              <label className="block text-xs font-semibold text-slate-400 mb-2 uppercase tracking-wider">{t('modules.revolver_capacity', 'Revolver Capacity')}</label>
              <input title={t('modules.tip_atc_capacity')}
                type="number"
                min={1}
                max={16}
                value={atcConfig.revolverSlots}
                onChange={(e) => handleRevolverSlotsChange(Math.max(1, Math.min(16, parseInt(e.target.value) || 1)))}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-4 py-3 text-sm text-slate-200 focus:outline-none focus:border-sky-500"
              />
              
              <div className="mt-4 p-3 bg-slate-950 border border-slate-800 rounded-lg">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <MapPin size={16} className="text-slate-500" />
                    <span className="text-sm font-semibold text-slate-300">{t('modules.base_pickup_pos', 'Base Pickup Position')}</span>
                  </div>
                  <button title={t('modules.tip_atc_pose')} 
                    onClick={() => setEditingSlot(editingSlot === 'revolver' ? null : 'revolver')}
                    className="text-xs text-sky-400 hover:text-sky-300 flex items-center gap-1"
                  >
                    {editingSlot === 'revolver' ? <><ChevronUp size={14}/> {t('modules.hide', 'Hide')}</> : <><ChevronDown size={14}/> {t('modules.edit_pos', 'Edit Pos')}</>}
                  </button>
                </div>
                {editingSlot === 'revolver' && renderPosEditor('revolver')}
              </div>
            </div>
          )}

          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">{t('modules.tool_assignments', 'Tool Assignments')}</h3>
            {Array.from({ length: slotCount }).map((_, i) => {
              const currentTool = atcConfig.tools.find(t => t.slot === i)?.tool || 'None';
              const isEditing = editingSlot === i;
              
              return (
                <div key={i} className={cnm("flex flex-col p-3 border rounded-lg transition-colors", isEditing ? "bg-slate-900 border-sky-500/30" : "bg-slate-950 border-slate-800")}>
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 shrink-0 flex items-center justify-center bg-slate-900 rounded font-mono text-xs text-slate-400">
                      {i + 1}
                    </div>
                    <select title={t('modules.tip_atc_tool')}
                      className="flex-1 min-w-0 bg-slate-900 border border-slate-800 rounded px-2 sm:px-3 py-2 text-xs sm:text-sm text-slate-200 focus:outline-none focus:border-sky-500"
                      value={currentTool}
                      onChange={(e) => handleToolUpdate(i, e.target.value as ToolType)}
                    >
                      {URTC_TOOLS.map(t => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                    {(atcConfig.type === 'vertical_panel' || atcConfig.type === 'horizontal_panel') && (
                      <button title={t('modules.tip_atc_slot_pose')} aria-label={t('modules.tip_atc_slot_pose')} 
                        onClick={() => setEditingSlot(isEditing ? null : i)}
                        className={cnm("shrink-0 p-2 rounded hover:bg-slate-800 transition-colors", isEditing ? "text-sky-400 bg-sky-500/10" : "text-slate-500")}
                      >
                        <MapPin size={16} />
                      </button>
                    )}
                  </div>
                  {isEditing && (atcConfig.type === 'vertical_panel' || atcConfig.type === 'horizontal_panel') && renderPosEditor(i)}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Side: Graphic Representation */}
        <div className="bg-slate-900 border border-slate-800 rounded-lg p-4 flex items-center justify-center relative overflow-hidden min-h-[300px]">
           <ATCGraphics config={atcConfig} />
        </div>
      </div>
      <ConfirmDialog
        open={askRemove}
        message={t('confirm.remove_atc', { name: selectedRobot.name })}
        onConfirm={() => { setAskRemove(false); disableATC(); }}
        onCancel={() => setAskRemove(false)}
      />
    </div>
  );
}

/**
 * Executes the  a t c graphics logic. 
 * This function handles the necessary computations and state updates.
 */
function ATCGraphics({ config }: { config: ATCConfig }) {
  if (config.type === 'vertical_panel' || config.type === 'horizontal_panel') {
    const [rows, cols] = config.panelGrid.split('x').map(Number);
    const isHorizontal = config.type === 'horizontal_panel';
    
    return (
      <div 
        className={cnm("grid gap-2 p-4 bg-slate-800 rounded-xl border-4 border-slate-700 shadow-xl", isHorizontal ? "transform rotate-0" : "")}
        style={{
          gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`
        }}
      >
        {Array.from({ length: rows * cols }).map((_, i) => {
          const tool = config.tools.find(t => t.slot === i)?.tool || 'None';
          const hasTool = tool !== 'None';
          return (
            <div key={i} className={cnm("w-12 h-12 sm:w-16 sm:h-16 md:w-20 md:h-20 flex flex-col items-center justify-center rounded-lg border-2 transition-all", hasTool ? "bg-sky-950 border-sky-500/50" : "bg-slate-900 border-slate-700 border-dashed")}>
              <span className="text-xs font-mono text-slate-500 mb-1">{i + 1}</span>
              {hasTool && (
                <div className="w-4 h-4 sm:w-6 sm:h-6 rounded-full bg-sky-500/80 shadow-[0_0_10px_rgba(14,165,233,0.5)]" />
              )}
            </div>
          );
        })}
      </div>
    );
  } else {
    // Revolver Graphic
    const slots = config.revolverSlots;
    const radius = Math.max(90, slots * 9);
    
    return (
      <div className="relative" style={{ width: radius * 2.5, height: radius * 2.5 }}>
        <div className="absolute inset-0 rounded-full border-4 border-slate-700 bg-slate-800/50" />
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-full bg-slate-700 border-4 border-slate-600 shadow-xl" />
        </div>
        {Array.from({ length: slots }).map((_, i) => {
          const angle = (i / slots) * Math.PI * 2 - Math.PI / 2;
          const cx = Math.cos(angle) * radius;
          const cy = Math.sin(angle) * radius;
          const tool = config.tools.find(t => t.slot === i)?.tool || 'None';
          const hasTool = tool !== 'None';
          
          return (
            <div 
              key={i}
              className={cnm("absolute w-10 h-10 sm:w-12 sm:h-12 -ml-5 -mt-5 sm:-ml-6 sm:-mt-6 rounded-full flex items-center justify-center border-2 transition-all", hasTool ? "bg-sky-950 border-sky-500/50" : "bg-slate-900 border-slate-700 border-dashed")}
              style={{ left: '50%', top: '50%', transform: `translate(${cx}px, ${cy}px)` }}
            >
              <span className="text-[10px] font-mono text-slate-500 absolute -top-4">{i + 1}</span>
              {hasTool && (
                <div className="w-3 h-3 sm:w-4 sm:h-4 rounded-full bg-sky-500/80 shadow-[0_0_10px_rgba(14,165,233,0.5)]" />
              )}
            </div>
          );
        })}
      </div>
    );
  }
}
