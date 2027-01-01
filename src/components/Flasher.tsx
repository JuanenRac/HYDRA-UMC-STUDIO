// =============================================================================
// HYDRA-UMC STUDIO - URTC Flasher Module: Flasher.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
//
// CAN-OTA (and, for the Kinematic Brain, SPI-OTA) firmware flashing across
// all 4 tiers documented in HYDRA-UMC's docs/architecture.md:
//   0. Kinematic Brain (STM32H745ZIT6) - direct SPI, no robot slot involved
//   1. Robot Controller Board (STM32G474RET6) - FDCAN1 "STACK A" slot A1-A8
//   2. URTC Tool Head (STM32F303CCT6) - relayed through its own Robot Controller Board
//   3. Advanced Expansion Board (STM32F303CBT6) - relayed through both of the above,
//      only offered when that robot's URTC head reports expansion_board_type 3 or 4
// Deliberately CAN-OTA/SPI-OTA only - no JTAG/SWD, no USB-CAN dongle (see
// URTC-FLASHER, this project's own desktop sibling tool, for that style of
// flashing instead). `settings.canOta.transport` picks 'mock' (simulated,
// every tier) or 'hardware' (real, Tier 0-1 only - urtcHead/urtcExpansion
// have no real relay tunnel yet) - see canOta.ts's own header comment.
// =============================================================================

import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Cpu, Upload, Download, Zap, AlertTriangle, CheckCircle2, XCircle, RefreshCw, Radio, CloudDownload } from 'lucide-react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { ConfirmDialog } from './ConfirmDialog';
import { FramPanel } from './FramPanel';
import {
  chipNameFor, crc32, downloadGithubFirmware, fetchGithubFirmwareReleases, GITHUB_FIRMWARE_REPO,
  flashSigningOptions, FRAM_ERASE_WORD, hardwareFramOperation, hardwareQueryVersion, hardwareStartFlash, normalizeSignature, hasAdvancedExpansion, hopDescription, mockFlash, mockQueryVersion,
  parseVersion, resolveHardwareTarget, slotLabel,
  flashPreflight, type CanOtaTarget, type CanOtaTier, type FlashPhase, type GithubFirmwareAsset,
} from '../lib/canOta';
import { useFleet, useServerStatus, useSession, useSettingsStore } from '../storeContexts';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface LogLine { t: number; text: string; level: 'info' | 'ok' | 'error'; }

const ALL_TIERS: CanOtaTier[] = ['kinematicBrain', 'controllerBoard', 'urtcHead', 'urtcExpansion'];

/**
 * `tiers` restricts which of the 4 CAN-OTA tiers this instance offers - the
 * "URTC" nav button passes ['urtcHead','urtcExpansion'] only (that's the
 * only hardware it actually reaches), the "HYDRA-UMC" nav button passes
 * ['kinematicBrain','controllerBoard'] instead - see Dashboard.tsx. Defaults
 * to all 4 for any other caller.
 */
export function Flasher({ tiers = ALL_TIERS }: { tiers?: CanOtaTier[] } = {}) {
  const { t } = useTranslation();
  const { authToken } = useSession();
  const { canotaProgress } = useServerStatus();
  const { settings } = useSettingsStore();
  const { activeController, updateRobot, updateController } = useFleet();
  const robots = activeController?.robots || [];

  const [tier, setTier] = useState<CanOtaTier>(tiers[0]);
  useEffect(() => { if (!tiers.includes(tier)) setTier(tiers[0]); }, [tiers]); // eslint-disable-line
  const [robotId, setRobotId] = useState<number>(robots[0]?.id ?? 0);
  const [file, setFile] = useState<{ name: string; size: number; bytes: Uint8Array; crc: number; hardwareId?: string; versionTag?: string; signature?: string; header?: string; target?: string; minBootloader?: string } | null>(null);
  const [allowDowngrade, setAllowDowngrade] = useState(false);
  const [eraseFram, setEraseFram] = useState(false);
  // What the last version query said about the F-RAM operations (capabilities.fram_erase: the bridge and the server both offer them); null until a query was made.
  const [framSupported, setFramSupported] = useState<boolean | null>(null);
  const [querying, setQuerying] = useState(false);
  const [flashing, setFlashing] = useState(false);
  const [phase, setPhase] = useState<FlashPhase | null>(null);
  const [percent, setPercent] = useState(0);
  const [pages, setPages] = useState({ sent: 0, total: 0 });
  const [log, setLog] = useState<LogLine[]>([]);
  const [ghAssets, setGhAssets] = useState<GithubFirmwareAsset[] | null>(null);
  const [ghLoading, setGhLoading] = useState(false);
  const [showFlashConfirm, setShowFlashConfirm] = useState(false);
  // Bootloader images are not offered unless asked for (see canOta.ts).
  const [showBootloaders, setShowBootloaders] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const robot = robots.find(r => r.id === robotId);
  const robotIndex0 = robots.findIndex(r => r.id === robotId);
  const isHardwareTransport = settings.canOta?.transport === 'hardware';
  const needsRobotSlot = tier !== 'kinematicBrain';
  const expansionAvailable = hasAdvancedExpansion(robot?.urtcHead?.expansionBoardType);
  const githubRepo = GITHUB_FIRMWARE_REPO[tier];

  // Current target, kept in a ref so an in-flight handleFetchGithub() can
  // tell, once its await resolves, whether the user has since switched
  // tier/robot - and if so, drop the stale result instead of applying it to
  // state the UI now attributes to a different target (e.g. urtcHead
  // firmware assets appearing under urtcExpansion). Updated in an effect
  // rather than during render itself (a real ref-during-render hazard for
  // React Compiler) - effects always flush synchronously right after a
  // render commits, strictly before any in-flight promise's `.then()` can
  // run, so it's still guaranteed current by the time the callback checks.
  const targetKeyRef = useRef('');
  useEffect(() => {
    targetKeyRef.current = `${tier}:${robotId}`;
  }, [tier, robotId]);

  // Real "adjust state during render" (React's own recommended
  // replacement for a reset-only effect) - both resets below are plain
  // setState calls, safe to run conditionally during render.
  const [resetForTargetKey, setResetForTargetKey] = useState('');
  const currentTargetKey = `${tier}:${robotId}`;
  if (resetForTargetKey !== currentTargetKey) {
    setResetForTargetKey(currentTargetKey);
    setGhAssets(null);
    setGhLoading(false);
    setFile(null);
    setFramSupported(null);
  }
  useEffect(() => { if (tier === 'urtcExpansion' && !expansionAvailable) setTier('urtcHead'); }, [robotId]); // eslint-disable-line

  const target: CanOtaTarget | null = useMemo(() => {
    if (!activeController) return null;
    if (tier === 'kinematicBrain') return { controllerName: activeController.name, tier };
    if (!robot || robotIndex0 < 0) return null;
    return { controllerName: activeController.name, robotId: robot.id, robotName: robot.name, robotIndex0, tier };
  }, [robot, robotIndex0, tier, activeController]);

  const targetLabel = t(`flasher.target_${tier === 'kinematicBrain' ? 'kinematic_brain' : tier === 'controllerBoard' ? 'controller_board' : tier === 'urtcHead' ? 'urtc_head' : 'urtc_expansion'}`);

  // Real, honest boundary: urtcHead/urtcExpansion have no real relay
  // tunnel yet (resolveHardwareTarget()'s own comment) - only meaningful
  // once isHardwareTransport is on, since the mock transport reaches all
  // 4 tiers fine.
  const hardwareTargetUnreachable = isHardwareTransport && !!target && resolveHardwareTarget(target) === null;

  const boardState = tier === 'kinematicBrain' ? activeController?.kinematicBrain
    : tier === 'controllerBoard' ? robot?.controllerBoard
    : tier === 'urtcHead' ? robot?.urtcHead
    : robot?.urtcExpansion;

  function pushLog(text: string, level: LogLine['level'] = 'info') {
    setLog(prev => [...prev.slice(-199), { t: Date.now(), text, level }]);
  }

  function applyBoardPatch(patch: Record<string, any>) {
    if (tier === 'kinematicBrain') {
      if (activeController) updateController(activeController.id, { kinematicBrain: patch });
      return;
    }
    if (tier === 'controllerBoard') updateRobot(robotId, { controllerBoard: patch });
    else if (tier === 'urtcHead') updateRobot(robotId, { urtcHead: { ...robot?.urtcHead, ...patch } });
    else updateRobot(robotId, { urtcExpansion: patch });
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    f.arrayBuffer().then(buf => {
      const bytes = new Uint8Array(buf);
      setFile({ name: f.name, size: bytes.length, bytes, crc: crc32(bytes) });
      pushLog(t('flasher.log.file_loaded', { name: f.name, size: bytes.length }));
    });
  }

  async function handleFetchGithub() {
    if (!githubRepo) return;
    const requestKey = targetKeyRef.current;
    setGhLoading(true);
    setGhAssets(null);
    try {
      const assets = await fetchGithubFirmwareReleases(githubRepo, tier, 'main', { includeBootloaders: showBootloaders });
      if (targetKeyRef.current !== requestKey) return; // tier/robot changed mid-flight - drop stale result
      setGhAssets(assets);
      pushLog(t('flasher.log.github_found', { count: assets.length, repo: githubRepo }));
    } catch (err) {
      if (targetKeyRef.current !== requestKey) return;
      pushLog(t('flasher.log.github_error', { error: String(err) }), 'error');
      setGhAssets([]);
    } finally {
      if (targetKeyRef.current === requestKey) setGhLoading(false);
    }
  }

  async function handleUseGithubAsset(asset: GithubFirmwareAsset) {
    pushLog(t('flasher.log.github_downloading', { name: asset.name }));
    try {
      const bytes = await downloadGithubFirmware(asset);
      // The signature the manifest states, else the `.sig` file published next to the image.
      let signature = asset.signature;
      if (!signature) {
        try {
          const sig = await fetch(`${asset.url}.sig`);
          if (sig.ok) signature = normalizeSignature(await sig.text()) ?? undefined;
        } catch { /* an image without a signature file: the board decides */ }
      }
      setFile({ name: asset.name, size: bytes.length, bytes, crc: crc32(bytes), hardwareId: asset.hardwareId, versionTag: asset.releaseTag, signature, header: asset.header, target: asset.target, minBootloader: asset.minBootloader });
      pushLog(t('flasher.log.file_loaded', { name: asset.name, size: bytes.length }), 'ok');
    } catch (err) {
      pushLog(t('flasher.log.github_error', { error: String(err) }), 'error');
    }
  }

  async function handleQueryVersion() {
    if (!target) return;
    setQuerying(true);
    pushLog(t('flasher.log.querying', { hop: hopDescription(target) }));
    const res = isHardwareTransport ? await hardwareQueryVersion(target, authToken) : await mockQueryVersion(target);
    setQuerying(false);
    setFramSupported(isHardwareTransport && res.online ? res.framEraseSupported === true : null);
    if (!res.online) {
      pushLog(t('flasher.log.no_response'), 'error');
      return;
    }
    pushLog(t('flasher.log.version_found', { fw: res.firmwareVersion, bl: res.bootloaderVersion }), 'ok');
    // The simulation invents these numbers: they are shown in the log but not written into the shared state.
    if (!isHardwareTransport) return;
    const patch: Record<string, any> = { firmwareVersion: res.firmwareVersion, bootloaderVersion: res.bootloaderVersion, hardwareId: res.hardwareId, lastSeen: Date.now() };
    if (tier === 'urtcHead' && res.expansionBoardType !== undefined) patch.expansionBoardType = res.expansionBoardType;
    applyBoardPatch(patch);
  }

  function handleFlash() {
    if (!target || !file) return;
    setShowFlashConfirm(true);
  }

  async function doFlash() {
    if (!target || !file) return;
    // A robot that is running a trajectory must not have its controller reflashed under it.
    if (isHardwareTransport && robot?.playbackState?.isPlaying && tier !== 'kinematicBrain') {
      pushLog(t('flasher.log.robot_playing'), 'error');
      return;
    }
    if (isHardwareTransport) {
      const resolved = resolveHardwareTarget(target);
      if (!resolved) {
        pushLog(t('flasher.log.hardware_target_unreachable'), 'error');
        return;
      }
      const refusal = flashPreflight({ hardwareId: file.hardwareId, versionTag: file.versionTag, installedVersion: boardState?.firmwareVersion, allowDowngrade, eraseFram, framEraseSupported: framSupported === true, tier });
      if (refusal) {
        pushLog(t(`flasher.log.preflight_${refusal}`), 'error');
        return;
      }
      // The installed version could not be read and the person ticked the downgrade choice: the flash goes on, and the log says it was not compared.
      if (allowDowngrade && !parseVersion(boardState?.firmwareVersion)) pushLog(t('flasher.log.installed_unknown_allowed'));
      setFlashing(true);
      setPhase('connecting');
      setPercent(0);
      pushLog(t('flasher.log.flash_start', { name: file.name, hop: hopDescription(target) }));
      const [versionMajorStr, versionMinorStr] = (file.versionTag || '0.0').split('.');
      const hardwareIdNumber = file.hardwareId ? Number(file.hardwareId) : 0;
      try {
        const result = await hardwareStartFlash(
          target, file.bytes, Number(versionMajorStr) || 0, Number(versionMinorStr) || 0, authToken, hardwareIdNumber,
          flashSigningOptions(file.versionTag, boardState?.firmwareVersion, file.signature, { target: file.target, minBootloader: file.minBootloader }, file.header),
        );
        if (result.success) {
          setPhase('done');
          setPercent(100);
          pushLog(t('flasher.log.flash_done'), 'ok');
          applyBoardPatch({ firmwareVersion: file.versionTag || file.name.replace(/\.bin$/i, ''), bootloaderVersion: boardState?.bootloaderVersion || '0.0.0', hardwareId: boardState?.hardwareId, lastSeen: Date.now() });
          if (eraseFram) {
            // The person ticked the erase and confirmed the flash, whose dialog says it: the word is the one the server and the bridge ask for.
            pushLog(t('flasher.log.fram_after_flash'));
            const erased = await hardwareFramOperation('erase', authToken, FRAM_ERASE_WORD);
            pushLog(erased.ok ? t('flasher.fram_result_erase_ok', { value: erased.value }) : t('flasher.fram_result_failed', { operation: t('flasher.fram_operation_erase'), status: t(`flasher.fram_status.${erased.status}`, { defaultValue: t('flasher.fram_status.unknown') }) }), erased.ok ? 'ok' : 'error');
          }
        } else {
          setPhase('error');
          pushLog(t('flasher.log.flash_hardware_failed', { reason: result.reason }), 'error');
        }
      } finally {
        setFlashing(false);
      }
      return;
    }

    setFlashing(true);
    let lastPhase: FlashPhase | null = null;
    pushLog(t('flasher.log.flash_start', { name: file.name, hop: hopDescription(target) }));
    try {
      for await (const progress of mockFlash(target, file.bytes, { allowDowngrade, eraseFram })) {
        setPhase(progress.phase);
        lastPhase = progress.phase;
        setPercent(progress.percent);
        setPages({ sent: progress.pagesSent, total: progress.pagesTotal });
        if (progress.phase === 'transferring' && progress.pagesSent % 5 !== 0 && progress.pagesSent !== progress.pagesTotal) continue;
        pushLog(t(`flasher.progress.${progress.messageKey}`, { page: progress.pagesSent, total: progress.pagesTotal }), progress.phase === 'error' ? 'error' : 'info');
      }
      if (lastPhase !== 'error') {
        // A simulated flash sent nothing to the board: the version that is saved and shown to every client is never changed by it.
        pushLog(t('flasher.log.flash_simulated'), 'ok');
      }
    } finally {
      setFlashing(false);
    }
  }

  // Real, live per-page progress from a real hardware flash cycle arrives
  // over the store's own WS-fed `canotaProgress`, not this component's
  // hardwareStartFlash() promise (which only resolves once, at the end) -
  // see canOta.ts's own hardwareStartFlash() header comment for why. Only
  // applied while this component's own hardware flash is actually running,
  // so an unrelated canota_progress broadcast (e.g. another browser tab
  // flashing a different target) never bleeds into this instance's UI.
  useEffect(() => {
    if (!flashing || !isHardwareTransport || !canotaProgress) return;
    const progress = canotaProgress as { phase?: FlashPhase; pages_sent?: number; pages_total?: number; percent?: number; error?: string | null };
    if (progress.phase) setPhase(progress.phase);
    if (typeof progress.percent === 'number') setPercent(progress.percent);
    if (typeof progress.pages_sent === 'number' && typeof progress.pages_total === 'number') {
      setPages({ sent: progress.pages_sent, total: progress.pages_total });
    }
    if (progress.phase === 'transferring' && progress.pages_sent && progress.pages_total && progress.pages_sent % 5 !== 0 && progress.pages_sent !== progress.pages_total) return;
    if (progress.phase === 'error') {
      // The reason the bootloader client reports (a page that was never acknowledged...) is what the operator needs.
      pushLog(t('flasher.log.flash_hardware_failed', { reason: progress.error || t('flasher.progress.error') }), 'error');
      return;
    }
    pushLog(t(`flasher.progress.${progress.phase}`, { page: progress.pages_sent, total: progress.pages_total }), 'info');
  }, [canotaProgress]); // eslint-disable-line

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-slate-900/50 rounded-2xl border border-slate-800/50 overflow-hidden relative">
      <div className="absolute inset-0 bg-grid-slate-900/[0.04] bg-position-[bottom_1px_center] pointer-events-none" />

      <div className="p-4 border-b border-slate-800/50 flex justify-between items-center bg-slate-900/80 backdrop-blur-sm z-10">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-sky-500/20 text-sky-400">
            <Cpu size={20} />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-200">{t('flasher.title', 'Flasher')}</h2>
            <p className="text-xs text-slate-400">{t('flasher.subtitle', 'CAN-OTA Firmware Flashing (no JTAG/SWD, no USB-CAN)')}</p>
          </div>
        </div>
        {!isHardwareTransport && (
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/40 text-amber-400 text-xs font-semibold">
            <AlertTriangle size={14} /> {t('flasher.simulation_banner')}
          </div>
        )}
        {hardwareTargetUnreachable && (
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/40 text-amber-400 text-xs font-semibold">
            <AlertTriangle size={14} /> {t('flasher.hardware_target_unreachable')}
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar p-6 relative z-10 space-y-6">
        {/* Target selection */}
        <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-4">
          <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">{t('flasher.target', 'Target')}</h3>
          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] text-slate-500 uppercase font-bold">{t('flasher.board', 'Board')}</label>
            <select title={t('flasher.tip_board')} value={tier} onChange={e => setTier(e.target.value as CanOtaTier)} aria-label={t('flasher.board', 'Board')} className="bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-200 outline-none focus:border-sky-500">
              {tiers.includes('kinematicBrain') && <option value="kinematicBrain">{t('flasher.target_kinematic_brain')} ({chipNameFor('kinematicBrain')})</option>}
              {tiers.includes('controllerBoard') && <option value="controllerBoard">{t('flasher.target_controller_board')} ({chipNameFor('controllerBoard')})</option>}
              {tiers.includes('urtcHead') && <option value="urtcHead" disabled={!robot?.urtcConnected}>{t('flasher.target_urtc_head')} ({chipNameFor('urtcHead')})</option>}
              {tiers.includes('urtcExpansion') && <option value="urtcExpansion" disabled={!expansionAvailable}>{t('flasher.target_urtc_expansion')} ({chipNameFor('urtcExpansion')}){!expansionAvailable ? ` - ${t('flasher.expansion_not_present')}` : ''}</option>}
            </select>
          </div>
          {needsRobotSlot && (
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] text-slate-500 uppercase font-bold">{t('flasher.robot_slot', 'Robot Slot')}</label>
              <select title={t('flasher.tip_slot')} value={robotId} onChange={e => setRobotId(Number(e.target.value))} aria-label={t('flasher.robot_slot', 'Robot Slot')} className="bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-200 outline-none focus:border-sky-500">
                {robots.map((r, i) => (
                  <option key={r.id} value={r.id}>{slotLabel(i)} - {r.name}{r.urtcConnected ? '' : ` (${t('flasher.urtc_unreachable')})`}</option>
                ))}
              </select>
            </div>
          )}
          {target && (
            <div className="text-[11px] font-mono text-slate-500 bg-slate-900 rounded-lg px-3 py-2 flex items-center gap-2 overflow-x-auto">
              <Radio size={12} className="shrink-0 text-sky-500" /> {hopDescription(target)}
            </div>
          )}
          <div className="flex items-center justify-between bg-slate-900 rounded-lg px-3 py-2">
            <div className="text-xs text-slate-400">
              {boardState ? (
                <span>{t('flasher.current_version')}: <span className="text-emerald-400 font-mono">{boardState.firmwareVersion || '?'}</span> ({t('flasher.bootloader')} <span className="font-mono text-slate-300">{boardState.bootloaderVersion || '?'}</span>)</span>
              ) : (
                <span className="text-slate-500">{t('flasher.no_version_known')}</span>
              )}
            </div>
            <button title={t('flasher.tip_query')} onClick={handleQueryVersion} disabled={querying || !target} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-300 rounded-lg transition-colors">
              <RefreshCw size={12} className={querying ? 'animate-spin' : ''} /> {t('flasher.query_version', 'Query Version')}
            </button>
          </div>
        </div>

        {/* Firmware file */}
        <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
          <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">{t('flasher.firmware_file', 'Firmware File')}</h3>
          <input title={t('tips.fw_file')} ref={fileInputRef} type="file" accept=".bin" onChange={handleFileChange} className="hidden" />
          {isHardwareTransport && <p data-testid="local-file-note" className="text-[11px] text-amber-400">{t('flasher.local_file_simulated_only')}</p>}
          <div className="flex items-center gap-3 flex-wrap">
            <button title={t('flasher.tip_browse')} onClick={() => fileInputRef.current?.click()} className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-sm font-semibold transition-colors">
              <Upload size={14} /> {t('flasher.browse', 'Browse .bin')}
            </button>
            {githubRepo && (
              <button title={t('flasher.tip_github')} onClick={handleFetchGithub} disabled={ghLoading} className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 rounded-lg text-sm font-semibold transition-colors">
                <CloudDownload size={14} className={ghLoading ? 'animate-pulse' : ''} /> {t('flasher.download_github', 'Download from GitHub')} ({githubRepo})
              </button>
            )}
            {file && (
              <div className="text-xs font-mono text-slate-400">
                {file.name} - {(file.size / 1024).toFixed(1)} KB - CRC32 <span className="text-sky-400">0x{file.crc.toString(16).toUpperCase().padStart(8, '0')}</span>
              </div>
            )}
          </div>
          {!file && !ghAssets && <div className="text-xs text-slate-500">{t('flasher.no_file', 'No file selected')}</div>}
          {ghAssets && (
            <div className="bg-slate-900 border border-slate-800 rounded-lg divide-y divide-slate-800 max-h-40 overflow-y-auto custom-scrollbar">
              {ghAssets.length === 0 && <div className="px-3 py-2 text-xs text-slate-500">{t('flasher.no_releases', 'Nothing published on GitHub yet for this target - firmware_manifest.json not found in that repo.')}</div>}
              {ghAssets.map((a, i) => (
                <button title={t('flasher.tip_asset')} key={i} onClick={() => handleUseGithubAsset(a)} className="w-full flex items-center justify-between px-3 py-2 text-xs hover:bg-slate-800 transition-colors text-left">
                  <span className="font-mono text-slate-300">
                    {a.displayName || a.name} <span className="text-slate-600">v{a.releaseTag}{a.chip ? ` - ${a.chip}` : ''}</span>
                  </span>
                  <span className="text-slate-500">{(a.size / 1024).toFixed(1)} KB</span>
                </button>
              ))}
            </div>
          )}
          <div className="flex items-center gap-6 pt-1">
            <label className="flex items-center gap-2 text-xs text-slate-400 cursor-pointer">
              <input title={t('flasher.tip_downgrade')} type="checkbox" checked={allowDowngrade} onChange={e => setAllowDowngrade(e.target.checked)} className="accent-sky-500" />
              {t('flasher.allow_downgrade', 'Allow downgrade (bypass anti-rollback)')}
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-400 cursor-pointer">
              <input title={t('flasher.tip_erase')} type="checkbox" checked={eraseFram} disabled={isHardwareTransport && (framSupported !== true || tier !== 'kinematicBrain')} onChange={e => setEraseFram(e.target.checked)} className="accent-sky-500" />
              {t('flasher.erase_fram', 'Erase F-RAM after flash')}
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-400 cursor-pointer">
              <input title={t('flasher.tip_bootloaders')} type="checkbox" checked={showBootloaders} onChange={e => { setShowBootloaders(e.target.checked); setGhAssets(null); }} className="accent-sky-500" />
              {t('flasher.show_bootloaders')}
            </label>
          </div>
        </div>

        {isHardwareTransport && tier === 'kinematicBrain' && (
          <FramPanel authToken={authToken} supported={framSupported} disabled={flashing} onResult={(operation, result) => pushLog(
            result.ok ? t(operation === 'erase' ? 'flasher.fram_result_erase_ok' : 'flasher.fram_result_selftest_ok', { value: result.value }) : t('flasher.fram_result_failed', { operation: t(`flasher.fram_operation_${operation}`), status: t(`flasher.fram_status.${result.status}`, { defaultValue: t('flasher.fram_status.unknown') }) }),
            result.ok ? 'ok' : 'error')}
          />
        )}

        {/* Flash action + progress */}
        <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
          <button title={t('flasher.tip_flash')}
            onClick={handleFlash}
            disabled={!file || flashing || hardwareTargetUnreachable}
            className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-sky-500 hover:bg-sky-400 disabled:opacity-30 disabled:cursor-not-allowed text-slate-950 font-bold rounded-lg transition-colors shadow-[0_0_15px_rgba(0,229,255,0.4)]"
          >
            <Zap size={16} /> {flashing ? t('flasher.flashing', 'Flashing...') : t('flasher.flash_now', 'Flash Now')}
          </button>
          {phase && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-[11px] font-mono text-slate-400">
                <span>{t(`flasher.progress.${phase}`)}{pages.total > 1 && phase === 'transferring' ? ` (${pages.sent}/${pages.total})` : ''}</span>
                <span>{percent}%</span>
              </div>
              <div className="bg-slate-900 rounded-full h-2.5 overflow-hidden border border-slate-800">
                <div className={cn('h-full transition-all duration-200', phase === 'error' ? 'bg-rose-500' : phase === 'done' ? 'bg-emerald-500' : 'bg-sky-500')} style={{ width: `${percent}%` }} />
              </div>
            </div>
          )}
        </div>

        {/* Log */}
        <div className="bg-slate-950 border border-slate-800 rounded-xl p-4">
          <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">{t('flasher.log_title', 'Log')}</h3>
          <div className="bg-black/40 rounded-lg p-3 h-48 overflow-y-auto custom-scrollbar font-mono text-[11px] space-y-1">
            {log.length === 0 && <div className="text-slate-600">{t('flasher.log_empty', 'No activity yet.')}</div>}
            {log.map((l, i) => (
              <div key={i} className={cn('flex items-start gap-2', l.level === 'ok' ? 'text-emerald-400' : l.level === 'error' ? 'text-rose-400' : 'text-slate-400')}>
                {l.level === 'ok' ? <CheckCircle2 size={12} className="mt-0.5 shrink-0" /> : l.level === 'error' ? <XCircle size={12} className="mt-0.5 shrink-0" /> : <Download size={12} className="mt-0.5 shrink-0 opacity-50" />}
                <span>{l.text}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <ConfirmDialog
        open={showFlashConfirm}
        message={t('flasher.confirm_flash', { target: targetLabel, robot: robot?.name || activeController?.name }) + (isHardwareTransport && eraseFram ? ` ${t('flasher.confirm_flash_erase')}` : '')}
        onConfirm={() => { setShowFlashConfirm(false); doFlash(); }}
        onCancel={() => setShowFlashConfirm(false)}
      />
    </div>
  );
}
