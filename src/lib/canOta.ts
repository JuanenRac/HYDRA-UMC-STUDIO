// =============================================================================
// HYDRA-UMC STUDIO - CAN-OTA transport: canOta.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
//
// Client-side model of the 4-tier chain documented in HYDRA-UMC's own
// docs/architecture.md: this dashboard (CM5) -> SPI -> STM32H745ZIT6
// "kinematic brain" (Tier 0) -> FDCAN1 "STACK A" -> that robot's own
// STM32G474RET6 Robot Controller Board (Tier 1, one of up to 8 slots, A1-A8)
// -> CAN (relay) -> its STM32F303CCT6 URTC Tool Head (Tier 2) -> I2C (relay)
// -> its optional STM32F303CBT6 Advanced Expansion Board (Tier 3, only
// present when that URTC head's own expansion_board_type is 3 or 4). No
// JTAG/SWD, no USB-CAN dongle - every hop after the CM5 is an embedded bus
// reached only through this chain.
//
// The addressing scheme and bootloader command set below mirror URTC's own
// ALREADY-IMPLEMENTED, proven CAN bootloader protocol (see the sibling URTC
// repo's docs/CANBUS.TXT, IDs 0x7F0-0x7FF) - re-based per robot slot instead
// of fixed for Tier 1, and reached via a generic ID-agnostic relay tunnel
// for Tiers 2-3 (so reaching the Advanced Expansion Board needs no new
// protocol at all - it piggybacks on URTC's own existing 0x210-0x221 I2C
// relay). See architecture.md sections 2-4 for the full reasoning; this is
// a PROPOSED scheme, not yet implemented in any real firmware.
//
// TRANSPORT: 'mock' simulates realistic timing/behavior (page-by-page
// transfer, heartbeat, verify, occasional induced failures) entirely
// client-side - still the default, and still the only path for
// urtcHead/urtcExpansion (Tier 2-3), which have no real relay tunnel yet.
// 'hardware' (settings.canOta.transport) now reaches a REAL path for
// kinematicBrain/controllerBoard (Tier 0-1) - see hardwareQueryVersion()/
// hardwareStartFlash() below, which relay through HYDRA-UMC-SERVER to
// HYDRA-UMC's own new src/cm5_host/spi_bridge/ local service. No populated
// STM32H745 board exists yet to actually verify this against (see that
// repo's own hardware/PCB/kinematic_brain_stm32h745/README.md) - the
// software path is real and tested, the hardware on the other end isn't
// yet. CRC32 itself is computed for real (not mocked) since it's cheap
// and correct regardless of which transport ends up sending it.
// =============================================================================

import { makeTokenClient, settle } from './serverClient';
import { sha256Hex } from './sha256';

export type CanOtaTier = 'kinematicBrain' | 'controllerBoard' | 'urtcHead' | 'urtcExpansion';

export interface CanOtaTarget {
  controllerName: string;
  tier: CanOtaTier;
  // Unused (undefined) for 'kinematicBrain' - that tier is controller-level, reached
  // directly over SPI, with no FDCAN1 "STACK A" slot involved at all.
  robotId?: number;
  robotName?: string;
  robotIndex0?: number; // 0-7, position within its controller's robots[] array
}

/** "A1".."A8" - matches the default robot naming (`Robot A${n}`) and HYDRA-UMC's own STACK A slot labels. */
export function slotLabel(robotIndex0: number): string {
  return `A${robotIndex0 + 1}`;
}

/** CAN_ID_STACKA_BASE + slot*0x40 - the window of a slot is 64 identifiers wide (HYDRA-UMC docs/FRAM_ERASE.md, tools/can_ids.py). */
export function slotBaseId(robotIndex0: number): number {
  return 0x600 + robotIndex0 * SLOT_WINDOW;
}

/**
 * The frames of one slot's window of identifiers, as offsets from the slot base (mirrors tools/can_ids.py of HYDRA-UMC): each offset
 * has one emitter, so no identifier is sent by two boards. The relay answers on +0x16 and +0x18 (not on the
 * identifiers of the requests, +0x10 and +0x13), the host asks for the next acknowledgement with +0x17, and the signed image header
 * and the downgrade token travel on +0x19 to +0x1C.
 */
export const SLOT_FRAMES = {
  relayRequest: 0x10,
  relayRequestExtra: 0x13,
  relayResponse: 0x16,
  pollStatus: 0x17,
  relayResponseExtra: 0x18,
  bootPageAck: 0x03,
  bootStatus: 0x05,
  bootImageHeader: 0x19,
  bootDowngradeNonceRequest: 0x1a,
  bootDowngradeToken: 0x1b,
  bootDowngradeNonceResponse: 0x1c,
} as const;

/** The window of identifiers each slot owns (0x40, 64 identifiers: the eight slots fill 0x600 to 0x7FF), so every frame above fits inside it. */
export const SLOT_WINDOW = 0x40;

/** The CAN identifier of a frame of a robot's slot. */
export function slotFrameId(robotIndex0: number, frame: keyof typeof SLOT_FRAMES): number {
  return slotBaseId(robotIndex0) + SLOT_FRAMES[frame];
}

/** Robot Controller Board's own bootloader/telemetry block, +0x00 within its slot - architecture.md section 3.
 *  `tier` is kept in the signature for consistency with the other tier-aware ID helpers even though this
 *  particular tier's offset is always 0x00. */
export function tierBaseId(robotIndex0: number, _tier: CanOtaTier): number {
  return slotBaseId(robotIndex0);
}

/** Number of relay hops a target is reached through - drives simulated latency and the hop description. */
export function hopCount(tier: CanOtaTier): number {
  return tier === 'kinematicBrain' ? 0 : tier === 'controllerBoard' ? 1 : tier === 'urtcHead' ? 2 : 3;
}

export function hopDescription(target: CanOtaTarget): string {
  if (target.tier === 'kinematicBrain') {
    return `${target.controllerName} -> SPI -> STM32H745ZIT6 (Kinematic Brain)`;
  }
  const base = `${target.controllerName} -> SPI -> STM32H745 -> FDCAN1 (STACK A) -> ${slotLabel(target.robotIndex0!)} (STM32G474RET6)`;
  if (target.tier === 'controllerBoard') return base;
  if (target.tier === 'urtcHead') return `${base} -> CAN (relay) -> URTC Tool Head (STM32F303CCT6)`;
  return `${base} -> CAN (relay) -> URTC Tool Head -> I2C (relay) -> Advanced Expansion (STM32F303CBT6)`;
}

export function chipNameFor(tier: CanOtaTier): string {
  if (tier === 'kinematicBrain') return 'STM32H745ZIT6';
  if (tier === 'controllerBoard') return 'STM32G474RET6';
  if (tier === 'urtcHead') return 'STM32F303CCT6';
  return 'STM32F303CBT6';
}

/** expansion_board_type values 3 (TMC2209) and 4 (TMC5160A) are the 2 "Advanced" variants with their own STM32F303CBT6 - see URTC/docs/EXPANSION.TXT section 2-3. Everything else has no separate MCU to flash. */
export function hasAdvancedExpansion(expansionBoardType: number | undefined): boolean {
  return expansionBoardType === 3 || expansionBoardType === 4;
}

// Real CRC32 (IEEE 802.3 polynomial) - not mocked, useful/correct regardless of transport.
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function sleep(ms: number) {
  return new Promise<void>(resolve => setTimeout(resolve, ms));
}

// Simulated per-hop latency - each relay tier crosses one more physical bus than the last,
// so it should visibly take a little longer in the mock too.
function hopLatencyMs(target: CanOtaTarget): number {
  return 15 + hopCount(target.tier) * 15;
}

export interface VersionQueryResult {
  online: boolean;
  firmwareVersion?: string;
  bootloaderVersion?: string;
  hardwareId?: string;
  expansionBoardType?: number; // only meaningful for a urtcHead query
  /** true only when the server announced capabilities.fram_erase: the bridge offers the F-RAM operations and the server has them switched on. */
  framEraseSupported?: boolean;
}

/** Simulates the VERSION_QUERY/VERSION_RESPONSE round trip (mirrors URTC's own 0x7F8/0x7F9/0x7FA). */
export async function mockQueryVersion(target: CanOtaTarget): Promise<VersionQueryResult> {
  await sleep(hopLatencyMs(target) * 2);
  // ~90% of the time a target that's plausibly online answers; purely cosmetic randomness
  // so the UI has something realistic to show without a real bus to query.
  const online = Math.random() > 0.05;
  if (!online) return { online: false };
  const prefix = target.tier === 'kinematicBrain' ? 'KB' : target.tier === 'controllerBoard' ? 'RCB' : target.tier === 'urtcHead' ? 'URTC' : 'EXP';
  return {
    online: true,
    firmwareVersion: `0.${Math.floor(Math.random() * 4)}.${Math.floor(Math.random() * 10)}`,
    bootloaderVersion: '0.0.0',
    hardwareId: `${prefix}-${((target.robotIndex0 ?? -1) + 1).toString().padStart(3, '0')}`,
    expansionBoardType: target.tier === 'urtcHead' ? [0, 0, 0, 3, 6][Math.floor(Math.random() * 5)] : undefined,
  };
}

export type FlashPhase = 'connecting' | 'entering_bootloader' | 'erasing_fram' | 'transferring' | 'verifying' | 'rebooting' | 'done' | 'error';

export interface FlashProgress {
  phase: FlashPhase;
  pagesSent: number;
  pagesTotal: number;
  percent: number;
  messageKey: string; // i18n key under flasher.progress.*
  error?: string;
}

const FLASH_PAGE_SIZE = 2048; // matches URTC's own bootloader page size

export interface FlashOptions {
  allowDowngrade: boolean;
  eraseFram: boolean;
}

/**
 * Simulates a full CAN-OTA (or, for kinematicBrain, SPI-OTA) flash cycle: ENTER_BOOTLOADER ->
 * (optional FRAM erase) -> START_UPDATE -> page-by-page DATA+PAGE_ACK -> END_UPDATE
 * (CRC32+version) -> STATUS/HEARTBEAT verify -> reboot to app. Mirrors URTC's own bootloader
 * state machine (docs/CANBUS.TXT 0x7F0-0x7FF), relayed 0-3 extra hops depending on target tier.
 */
export async function* mockFlash(target: CanOtaTarget, firmware: Uint8Array, opts: FlashOptions): AsyncGenerator<FlashProgress> {
  const latency = hopLatencyMs(target);
  const pagesTotal = Math.max(1, Math.ceil(firmware.length / FLASH_PAGE_SIZE));

  yield { phase: 'connecting', pagesSent: 0, pagesTotal, percent: 0, messageKey: 'connecting' };
  await sleep(latency * 3);

  yield { phase: 'entering_bootloader', pagesSent: 0, pagesTotal, percent: 2, messageKey: 'entering_bootloader' };
  await sleep(latency * 2);

  if (opts.eraseFram) {
    yield { phase: 'erasing_fram', pagesSent: 0, pagesTotal, percent: 4, messageKey: 'erasing_fram' };
    await sleep(latency * 2);
  }

  for (let page = 1; page <= pagesTotal; page++) {
    await sleep(latency + Math.random() * latency * 0.5);
    const percent = 5 + Math.round((page / pagesTotal) * 80);
    yield { phase: 'transferring', pagesSent: page, pagesTotal, percent, messageKey: 'transferring' };
  }

  yield { phase: 'verifying', pagesSent: pagesTotal, pagesTotal, percent: 90, messageKey: 'verifying' };
  await sleep(latency * 4);

  // Anti-rollback simulation: only meaningful cosmetically here (no real installed-version
  // bookkeeping in the mock), included so the option's effect is visibly represented.
  if (!opts.allowDowngrade && Math.random() < 0.03) {
    yield { phase: 'error', pagesSent: pagesTotal, pagesTotal, percent: 90, messageKey: 'error_rollback', error: 'anti-rollback' };
    return;
  }

  yield { phase: 'rebooting', pagesSent: pagesTotal, pagesTotal, percent: 96, messageKey: 'rebooting' };
  await sleep(latency * 3);

  yield { phase: 'done', pagesSent: pagesTotal, pagesTotal, percent: 100, messageKey: 'done' };
}

export interface SelfTestStep {
  id: string;
  labelKey: string; // i18n key under tester.selftest.*
  pass: boolean;
  detail?: string;
}

/**
 * Safe, at-rest checks only - mirrors URTC-TESTER's own explicit philosophy (see that
 * project's README): confirms comms and, where relevant, a zero setpoint round-trips,
 * never actuates anything at meaningful power. Steps vary by tier.
 */
export async function* mockSelfTest(target: CanOtaTarget): AsyncGenerator<SelfTestStep> {
  const latency = hopLatencyMs(target);
  const steps: { id: string; labelKey: string }[] = [
    { id: 'comm', labelKey: 'comm' },
    { id: 'version', labelKey: 'version' },
  ];
  if (target.tier === 'kinematicBrain') steps.push({ id: 'spi', labelKey: 'spi' }, { id: 'fdcan', labelKey: 'fdcan' });
  if (target.tier === 'controllerBoard') steps.push({ id: 'fram', labelKey: 'fram' }, { id: 'axes', labelKey: 'axes' }, { id: 'endstops', labelKey: 'endstops' });
  if (target.tier === 'urtcHead') steps.push({ id: 'fram', labelKey: 'fram' }, { id: 'tool', labelKey: 'tool' }, { id: 'telemetry', labelKey: 'telemetry' });
  if (target.tier === 'urtcExpansion') steps.push({ id: 'i2c', labelKey: 'i2c' }, { id: 'telemetry', labelKey: 'telemetry' });

  for (const step of steps) {
    await sleep(latency * 2 + Math.random() * latency);
    yield { ...step, pass: Math.random() > 0.05 };
  }
}

export interface CanFrame {
  id: number;
  dlc: number;
  data: number[];
  direction: 'tx' | 'rx';
  timestamp: number;
}

/** Emits periodic heartbeat/telemetry-shaped frames for the Raw Bus Monitor. Returns a stop function. */
export function startMockBusMonitor(target: CanOtaTarget, onFrame: (f: CanFrame) => void): () => void {
  const base = target.tier === 'kinematicBrain' ? 0x000 : tierBaseId(target.robotIndex0!, target.tier);
  let stopped = false;
  const tick = () => {
    if (stopped) return;
    const isHeartbeat = Math.random() > 0.4;
    onFrame({
      id: isHeartbeat ? base + 0x06 : base + 0x08,
      dlc: isHeartbeat ? 2 : 4,
      data: Array.from({ length: isHeartbeat ? 2 : 4 }, () => Math.floor(Math.random() * 256)),
      direction: 'rx',
      timestamp: Date.now(),
    });
    setTimeout(tick, hopLatencyMs(target) * 8 + Math.random() * 400);
  };
  setTimeout(tick, 200);
  return () => { stopped = true; };
}

// ---------------------------------------------------------------------------
// GitHub firmware download - lets Flasher pick a firmware asset straight
// from a project's own repo instead of browsing for a local .bin.
//
// The images are read from the manifest the project commits, not from the GitHub REST Releases API (`/repos/{repo}/releases`): that endpoint
// legitimately returns an empty array for URTC (https://github.com/JuanenRac/URTC has never published a GitHub "Release", a distinct feature from
// files committed to the repo), while URTC's own build_firmware.sh commits real, current .bin files into its `firmware/` folder on every build,
// indexed by `firmware/firmware_manifest.json` (generated by that repo's own generate_manifest.py).
// HYDRA-UMC began with the same pattern, but no longer keeps its images in git:
// they are built in GitHub Actions and published only as release assets
// (RELEASE_ASSET_REPOS below), so for it the latest release is the source.
// MANIFEST_DIR below stays a per-repo map for the repos that do commit them.
// ---------------------------------------------------------------------------

/** Repo to check per tier. */
export const GITHUB_FIRMWARE_REPO: Partial<Record<CanOtaTier, string>> = {
  kinematicBrain: 'JuanenRac/HYDRA-UMC',
  controllerBoard: 'JuanenRac/HYDRA-UMC',
  urtcHead: 'JuanenRac/URTC',
  urtcExpansion: 'JuanenRac/URTC',
};

/** Where firmware_manifest.json (and the .bin files it indexes) live within each repo - see this file's own header. */
const MANIFEST_DIR: Record<string, string> = {
  'JuanenRac/URTC': 'firmware',
  'JuanenRac/HYDRA-UMC': 'firmware',
};

/** Which manifest component key(s) belong to which tier - one tier can span several components (e.g. kinematicBrain covers both STM32H745 cores' bootloader+application, 4 components total), mirroring how URTC's own urtcHead tier already spans that chip's own bootloader+application (2 components). */
const TIER_COMPONENTS: Partial<Record<CanOtaTier, string[]>> = {
  kinematicBrain: ['h745_cm7_bootloader', 'h745_cm7_application', 'h745_cm4_bootloader', 'h745_cm4_application'],
  controllerBoard: ['g474_bootloader', 'g474_application'],
  urtcHead: ['main_bootloader', 'main_application'],
  urtcExpansion: ['slave_bootloader', 'slave_application'],
};

export interface GithubFirmwareAsset {
  name: string;
  url: string;
  size: number;
  /** releaseTag is repurposed here as "version string from the manifest" (e.g. "1.2.0") - kept under this name so Flasher.tsx's existing display code (`{a.releaseTag}`) needs no changes; there is no GitHub Release involved anymore. */
  releaseTag: string;
  publishedAt: string;
  /** Present when sourced from a manifest (every real case today) - lets Flasher show/verify against the SAME CRC32 the bootloader itself will compute after transfer. */
  crc32?: string;
  /** SHA-256 of the image as the manifest states it (lowercase hex). A CRC32 detects a damaged download; only a hash stated by the project can tell that the file is the one it published. */
  sha256?: string;
  /** True for a bootloader image: flashing one is a different, riskier act than flashing an application. */
  isBootloader?: boolean;
  displayName?: string;
  chip?: string;
  /** Present when sourced from a manifest (every real case today) - the real hardware_id (e.g. "0x48374334") the bootloader validates START_UPDATE against; hardwareStartFlash() forwards this so a real device rejects a mismatched image instead of STUDIO guessing one. */
  hardwareId?: string;
  /** The Ed25519 signature of the image (128 hexadecimal digits) when the manifest states one; the bootloaders of the HYDRA-UMC boards accept an image only with it. */
  signature?: string;
  /** The 64-byte header of format 2 (<image>.hdr2 of the release, 128 hexadecimal digits): the bridge of a HYDRA-UMC board needs it with the signature. */
  header?: string;
  /** The board the manifest says the image is built for (for example g474 or h745-cm7), when it names one. */
  target?: string;
  /** The oldest bootloader (major.minor.patch) the manifest says may take the image, when it names one. */
  minBootloader?: string;
}

/**
 * The `target` and `min_bootloader` an image's manifest entry states, read from the component or from its binary
 * (the binary wins). A value that does not have the shape the flashing relay accepts is dropped here, so that a
 * malformed manifest never turns into a refused request.
 */
export function manifestFlashRequirements(
  comp: { target?: unknown; min_bootloader?: unknown } | undefined,
  bin: { target?: unknown; min_bootloader?: unknown } | undefined,
): { target?: string; minBootloader?: string } {
  const pick = (a: unknown, b: unknown, re: RegExp): string | undefined => {
    for (const v of [a, b]) if (typeof v === 'string' && re.test(v)) return v;
    return undefined;
  };
  const out: { target?: string; minBootloader?: string } = {};
  const target = pick(bin?.target, comp?.target, /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/);
  const minBootloader = pick(bin?.min_bootloader, comp?.min_bootloader, /^\d{1,5}\.\d{1,5}\.\d{1,5}$/);
  if (target) out.target = target;
  if (minBootloader) out.minBootloader = minBootloader;
  return out;
}

/** `major.minor[.patch]` of a version text (a leading v and anything after the third number are ignored), or null. */
export function parseVersion(text: string | undefined | null): { major: number; minor: number; patch: number } | null {
  const match = /^\s*v?(\d{1,5})\.(\d{1,5})(?:\.(\d{1,5}))?/.exec(text ?? '');
  return match ? { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3] ?? 0) } : null;
}

/** Whether version `a` is strictly older than `b` (the rule of the bootloader's anti-rollback). */
export function isOlderVersion(a: { major: number; minor: number; patch: number }, b: { major: number; minor: number; patch: number }): boolean {
  if (a.major !== b.major) return a.major < b.major;
  if (a.minor !== b.minor) return a.minor < b.minor;
  return a.patch < b.patch;
}

/** Why a flash over the real bus must not start, or null when it may. The hardware path sends the version and the hardware id of the image and the
 * installed version is compared first: an image without a hardware id (a local file) or without a version is refused instead of being sent as 0, an
 * older image needs the explicit downgrade choice, and the F-RAM erase is refused because the bridge has no command for it (the simulation alone honours it). */
export type FlashRefusal = 'no_hardware_id' | 'no_version' | 'installed_unknown' | 'patch_unknown' | 'downgrade_blocked' | 'fram_erase_unsupported' | 'fram_erase_wrong_tier';
export function flashPreflight(input: { hardwareId?: string; versionTag?: string; installedVersion?: string; allowDowngrade: boolean; eraseFram: boolean; framEraseSupported?: boolean; tier?: CanOtaTier }): FlashRefusal | null {
  const id = input.hardwareId ? Number(input.hardwareId) : 0;
  if (!Number.isFinite(id) || id <= 0) return 'no_hardware_id';
  const image = parseVersion(input.versionTag);
  if (!image) return 'no_version';
  if (input.eraseFram) {
    // The erase is refused unless the server announced it (capabilities.fram_erase of the version query), and the chip is the brain's: no other target has one.
    if (!input.framEraseSupported) return 'fram_erase_unsupported';
    if (input.tier !== undefined && input.tier !== 'kinematicBrain') return 'fram_erase_wrong_tier';
  }
  const installed = parseVersion(input.installedVersion);
  if (!installed && !input.allowDowngrade) return 'installed_unknown';
  if (installed && isOlderVersion(image, installed) && !input.allowDowngrade) return 'downgrade_blocked';
  // 0.2.x on the board: an image of the same 0.2 may be older than what is there.
  if (installed && !input.allowDowngrade && /\.x$/.test(input.installedVersion ?? '') && image.major === installed.major && image.minor === installed.minor) return 'patch_unknown';
  return null;
}

/** A signature as 128 lowercase hexadecimal digits, or null when the text is not one (a `.sig` file may end in a newline). */
export function normalizeSignature(text: string | undefined | null): string | null {
  const clean = (text ?? '').trim().toLowerCase();
  return /^[0-9a-f]{128}$/.test(clean) ? clean : null;
}

/** What an image needs besides its bytes to be accepted: the patch of its version, its signature and, when it is older than the installed one, that installed version. */
export function flashSigningOptions(
  imageVersion: string | undefined,
  installedVersion: string | undefined,
  signature: string | undefined | null,
  requirements: { target?: string; minBootloader?: string } = {},
  header?: string,
): { versionPatch: number; signature: string | null; downgradeFrom: string | null; target?: string; minBootloader?: string; header?: string } {
  const image = parseVersion(imageVersion);
  const installed = parseVersion(installedVersion);
  return {
    versionPatch: image?.patch ?? 0,
    signature: normalizeSignature(signature),
    downgradeFrom: image && installed && isOlderVersion(image, installed) ? `${installed.major}.${installed.minor}.${installed.patch}` : null,
    ...(requirements.target ? { target: requirements.target } : {}),
    ...(requirements.minBootloader ? { minBootloader: requirements.minBootloader } : {}),
    ...(header ? { header } : {}),
  };
}

/**
 * Repos whose firmware images are NOT kept in git: they are built in GitHub Actions and published only as assets of
 * a release (the manifest travels with them). Their images are read from the latest release.
 */
export const RELEASE_ASSET_REPOS: ReadonlySet<string> = new Set(['JuanenRac/HYDRA-UMC']);

/** The parts of a GitHub release asset the downloader needs (api.github.com/repos/{repo}/releases/latest). */
export interface GithubReleaseAsset {
  name: string;
  /** API address of the asset: asking it for application/octet-stream redirects to the file, with the CORS headers a browser needs. */
  url: string;
  size?: number;
  /** "sha256:<hex>" as GitHub states it for an uploaded asset. */
  digest?: string | null;
  updated_at?: string;
}

/** The lowercase hex of a "sha256:<hex>" digest, or undefined. */
export function sha256FromDigest(digest: string | undefined | null): string | undefined {
  const m = /^sha256:([0-9a-f]{64})$/i.exec((digest ?? '').trim());
  return m ? m[1].toLowerCase() : undefined;
}

const OCTET_STREAM = { Accept: 'application/octet-stream' } as const;
const apiHeaders = (url: string): HeadersInit | undefined => (url.startsWith('https://api.github.com/') ? OCTET_STREAM : undefined);

/** The 64 bytes of a record asset (<image>.hdr2 or <image>.sig2) as 128 hexadecimal digits; undefined when it is missing or has another size. */
async function releaseRecord(asset: GithubReleaseAsset | undefined): Promise<string | undefined> {
  if (!asset) return undefined;
  const res = await fetch(asset.url, { headers: OCTET_STREAM });
  if (!res.ok) return undefined;
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length !== 64) return undefined;
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** The header and the signature of format 2 published next to an application image: both or nothing, since neither is of any use alone. */
async function releaseRecords(byName: Map<string, GithubReleaseAsset>, binName: string): Promise<{ header: string; signature: string } | undefined> {
  const stem = binName.replace(/\.bin$/i, '');
  const header = await releaseRecord(byName.get(`${stem}.hdr2`));
  const signature = await releaseRecord(byName.get(`${stem}.sig2`));
  return header && signature ? { header, signature } : undefined;
}

/** The boards whose application images carry a header of format 2, by the hardware id the header states. */
const HEADER_TIERS: Record<number, CanOtaTier> = { 0x47343031: 'controllerBoard', 0x48374334: 'kinematicBrain', 0x48374337: 'kinematicBrain' };

/**
 * A release without firmware_manifest.json: the application images that come with their .hdr2 and .sig2 describe themselves (the header names the board;
 * the file name states the version). Bootloaders are never offered this way.
 */
async function listFromHeaders(byName: Map<string, GithubReleaseAsset>, tier: CanOtaTier, publishedAt: string): Promise<GithubFirmwareAsset[]> {
  const assets: GithubFirmwareAsset[] = [];
  for (const [name, image] of byName) {
    const version = /^HYDRA_[A-Z0-9_]+_APP_v(\d+\.\d+\.\d+)\.bin$/.exec(name)?.[1];
    if (!version) continue;
    const records = await releaseRecords(byName, name);
    if (!records || !records.header.startsWith('485944520200')) continue; // "HYDR", format 2
    const little = records.header.slice(16, 24).match(/../g) ?? [];
    const hardwareId = parseInt(little.reverse().join(''), 16);
    if (HEADER_TIERS[hardwareId] !== tier) continue;
    assets.push({
      name,
      url: image.url,
      size: image.size ?? 0,
      releaseTag: version,
      publishedAt: publishedAt || image.updated_at || '',
      sha256: sha256FromDigest(image.digest),
      isBootloader: false,
      hardwareId: `0x${hardwareId.toString(16).toUpperCase().padStart(8, '0')}`,
      header: records.header,
      signature: records.signature,
    });
  }
  return assets;
}

/** Same listing, for a repo that publishes its images as release assets: manifest, images and their .sig files come from the latest release. */
async function fetchReleaseAssetFirmware(
  repo: string,
  tier: CanOtaTier,
  options: { includeBootloaders?: boolean },
): Promise<GithubFirmwareAsset[]> {
  const releaseUrl = `https://api.github.com/repos/${repo}/releases/latest`;
  const res = await fetch(releaseUrl, { headers: { Accept: 'application/vnd.github+json' } });
  if (!res.ok) {
    if (res.status === 404) return []; // no release published yet
    throw new Error(`GitHub releases ${res.status} fetching ${releaseUrl}`);
  }
  const release = await res.json() as { tag_name?: string; published_at?: string; assets?: GithubReleaseAsset[] };
  const byName = new Map<string, GithubReleaseAsset>((release.assets ?? []).map((a) => [a.name, a]));
  const manifestAsset = byName.get('firmware_manifest.json');
  if (!manifestAsset) return listFromHeaders(byName, tier, release.published_at ?? '');
  const manifestRes = await fetch(manifestAsset.url, { headers: OCTET_STREAM });
  if (!manifestRes.ok) throw new Error(`GitHub release asset ${manifestRes.status} fetching firmware_manifest.json`);
  const manifest = await manifestRes.json() as FirmwareManifest;
  const assets: GithubFirmwareAsset[] = [];
  for (const key of TIER_COMPONENTS[tier] || []) {
    const comp = manifest.components[key];
    if (!comp) continue;
    const isBootloader = /bootloader/i.test(key);
    if (isBootloader && !options.includeBootloaders) continue;
    const bin = comp.files.bin;
    const imageAsset = byName.get(bin.filename);
    if (!imageAsset) continue; // the manifest lists an image this release does not carry: offer nothing rather than a broken link
    // The signature is made on the owner's PC and attached to the release next to the image.
    let signature = normalizeSignature(bin.signature) ?? undefined;
    const sigAsset = byName.get(bin.filename.replace(/\.bin$/i, '.sig'));
    if (!signature && sigAsset) {
      const sigRes = await fetch(sigAsset.url, { headers: OCTET_STREAM });
      if (sigRes.ok) signature = normalizeSignature(await sigRes.text()) ?? undefined;
    }
    // The header and signature of format 2 win: they are what the bootloader of a HYDRA-UMC board verifies.
    const records = await releaseRecords(byName, bin.filename);
    if (records) signature = records.signature;
    assets.push({
      header: records?.header,
      name: bin.filename,
      url: imageAsset.url,
      size: bin.size_bytes,
      releaseTag: comp.version_string,
      publishedAt: release.published_at ?? imageAsset.updated_at ?? '',
      crc32: bin.crc32,
      // the hash the manifest states wins; otherwise the one GitHub computed when the asset was uploaded
      sha256: typeof bin.sha256 === 'string' ? bin.sha256.toLowerCase() : sha256FromDigest(imageAsset.digest),
      isBootloader,
      displayName: comp.display_name,
      chip: comp.chip,
      hardwareId: comp.hardware_id,
      signature,
      ...manifestFlashRequirements(comp, bin),
    });
  }
  return assets;
}

interface FirmwareManifest {
  components: Record<string, {
    display_name: string; chip: string; version_string: string; hardware_id?: string;
    target?: string; min_bootloader?: string;
    files: { bin: { filename: string; size_bytes: number; crc32: string; sha256?: string; signature?: string; target?: string; min_bootloader?: string } };
  }>;
}

/**
 * Lists the firmware images a project offers for a tier. URTC: reads `{MANIFEST_DIR}/firmware_manifest.json` from the
 * repo's own branch (raw.githubusercontent.com - no auth needed for a public repo). HYDRA-UMC: its images are
 * not in git, so the manifest, the images and their signatures come from the latest release (RELEASE_ASSET_REPOS).
 * Returns the .bin assets for whichever components this tier maps to (TIER_COMPONENTS above).
 */
export async function fetchGithubFirmwareReleases(
  repo: string,
  tier: CanOtaTier,
  branch = 'main',
  options: { includeBootloaders?: boolean } = {},
): Promise<GithubFirmwareAsset[]> {
  if (RELEASE_ASSET_REPOS.has(repo)) return fetchReleaseAssetFirmware(repo, tier, options);
  const dir = MANIFEST_DIR[repo];
  if (!dir) throw new Error(`No known firmware_manifest.json location for ${repo}`);
  const manifestUrl = `https://raw.githubusercontent.com/${repo}/${branch}/${dir}/firmware_manifest.json`;
  const res = await fetch(manifestUrl);
  if (!res.ok) {
    if (res.status === 404) {
      // Real, expected state until the repo owner actually commits+pushes a
      // build's own output (both repos' own `firmware/` folder is
      // intentionally NOT gitignored, but a fresh clone has nothing there
      // until a real build runs) - not a bug, so this returns an empty
      // list rather than throwing, same as "repo has no releases yet"
      // behaves for the caller.
      return [];
    }
    throw new Error(`GitHub raw content ${res.status} fetching ${manifestUrl}`);
  }
  const manifest = await res.json() as FirmwareManifest;
  const keys = TIER_COMPONENTS[tier] || [];
  const assets: GithubFirmwareAsset[] = [];
  for (const key of keys) {
    const comp = manifest.components[key];
    if (!comp) continue;
    // A bootloader is offered only when asked for: replacing it through the same path as the application is the
    // one flash that can leave a board unable to start again.
    const isBootloader = /bootloader/i.test(key);
    if (isBootloader && !options.includeBootloaders) continue;
    assets.push({
      name: comp.files.bin.filename,
      url: `https://raw.githubusercontent.com/${repo}/${branch}/${dir}/${comp.files.bin.filename}`,
      size: comp.files.bin.size_bytes,
      releaseTag: comp.version_string,
      publishedAt: '',
      crc32: comp.files.bin.crc32,
      sha256: typeof comp.files.bin.sha256 === 'string' ? comp.files.bin.sha256.toLowerCase() : undefined,
      isBootloader,
      displayName: comp.display_name,
      chip: comp.chip,
      hardwareId: comp.hardware_id,
      signature: normalizeSignature(comp.files.bin.signature) ?? undefined,
      ...manifestFlashRequirements(comp, comp.files.bin),
    });
  }
  return assets;
}

// ---------------------------------------------------------------------------
// REAL hardware transport - HYDRA-UMC-SERVER's own
// /api/hardware/canota/{version,flash} relay to HYDRA-UMC's new
// src/cm5_host/spi_bridge/ local service, itself the real SPI1 +
// HYDRA_DATA_READY GPIO link to the STM32H745. `settings.canOta.transport
// === 'hardware'` now reaches this real path instead of always falling
// through to mock* below - see Flasher.tsx/Tester.tsx for where the
// switch is read.
// ---------------------------------------------------------------------------

/** The real spi_bridge SPI_TARGET_* values (protocol.py) - Tier 2
 * (urtcHead) is reached THROUGH Tier 1 (SPI_TARGET_STACKA) via the real
 * RELAY_SEND/RELAY_RECV tunnel (architecture.md section 5,
 * spi_bridge/relay_tunnel.py) - `relay: true` below is what tells
 * hardwareQueryVersion()/hardwareStartFlash() to ask for that tunnel.
 * urtcExpansion (Tier 3) needs one further real tunnel hop (URTC's own
 * I2C bridge) that isn't implemented yet - still not reachable. */
export const SPI_TARGET_SELF = 0;
export const SPI_TARGET_CM7 = 1;
export const SPI_TARGET_STACKA = 2;

export interface HardwareTargetResolution {
  targetTier: number;
  targetSlot: number;
  /** true for urtcHead - tells the relay to tunnel through the resolved Tier 1 target instead of talking to it directly. */
  relay: boolean;
}

/** Maps STUDIO's own 4-tier logical CanOtaTier onto the real spi_bridge
 * target it's actually reached through. Returns null only for
 * urtcExpansion - not a bug, a real, honest boundary: Tier 3 needs one
 * further real tunnel hop (URTC's own I2C bridge) that doesn't exist yet. */
export function resolveHardwareTarget(target: CanOtaTarget): HardwareTargetResolution | null {
  if (target.tier === 'kinematicBrain') return { targetTier: SPI_TARGET_SELF, targetSlot: 0, relay: false };
  if (target.tier === 'controllerBoard') return { targetTier: SPI_TARGET_STACKA, targetSlot: target.robotIndex0 ?? 0, relay: false };
  if (target.tier === 'urtcHead') return { targetTier: SPI_TARGET_STACKA, targetSlot: target.robotIndex0 ?? 0, relay: true };
  return null;
}

/** What the answers of the bridge routes are read for (each field is checked where it is used). */
interface BridgeAnswer { online?: boolean; firmware_major?: number; firmware_minor?: number; firmware_patch?: number; hardware_id?: number; capabilities?: { fram_erase?: unknown }; code?: string; status?: unknown; ok?: unknown; value?: unknown }

/** Real GET /api/hardware/canota/version - same VersionQueryResult shape
 * mockQueryVersion returns, so Flasher.tsx/Tester.tsx don't need a
 * separate result type for the hardware path. */
export async function hardwareQueryVersion(target: CanOtaTarget, authToken: string | null): Promise<VersionQueryResult> {
  const resolved = resolveHardwareTarget(target);
  if (!resolved) return { online: false };
  try {
    const { status, data } = await settle(() => makeTokenClient(authToken).getHardwareCanotaVersion({
      query: { tier: String(resolved.targetTier), slot: String(resolved.targetSlot), relay: resolved.relay ? '1' : '0' },
    }));
    if (!(status < 300)) return { online: false };
    const body = (data ?? {}) as BridgeAnswer;
    if (!body.online) return { online: false };
    return {
      online: true,
      // The CAN bridge gives two numbers only: the third is said as unknown, never as 0.
      firmwareVersion: `${body.firmware_major}.${body.firmware_minor}.${typeof body.firmware_patch === 'number' ? body.firmware_patch : 'x'}`,
      hardwareId: `0x${Number(body.hardware_id || 0).toString(16).toUpperCase().padStart(8, '0')}`,
      framEraseSupported: body.capabilities?.fram_erase === true,
    };
  } catch {
    return { online: false };
  }
}

/** The word an erase of the F-RAM needs typed before it is sent (the server and the bridge ask for it too). */
export const FRAM_ERASE_WORD = 'ERASE';

/** Whether what was typed is exactly the word (after trimming the spaces around it): a letter of another case does not confirm. */
export function framEraseWordMatches(typed: string): boolean {
  return typed.trim() === FRAM_ERASE_WORD;
}

export type FramOperation = 'erase' | 'selftest';

export interface FramOperationResult {
  /** false when the server or the bridge could not be reached at all. */
  reachable: boolean;
  ok: boolean;
  /** The name the brain answered (ok, disabled, no-chip, wrong-slot, busy, chip-error, verify-fail), or server_disabled / unreachable / unknown. */
  status: string;
  /** Bytes written (erase) or the address that failed (self-test). */
  value: number;
}

/** Real POST /api/hardware/fram/erase or /selftest (administrators only; off by default in the server). An erase sends the word the person typed. */
export async function hardwareFramOperation(operation: FramOperation, authToken: string | null, typedWord = ''): Promise<FramOperationResult> {
  if (operation === 'erase' && !framEraseWordMatches(typedWord)) return { reachable: true, ok: false, status: 'unknown', value: 0 };
  try {
    const client = makeTokenClient(authToken);
    const { status, data } = await settle(() => (operation === 'erase' ? client.postHardwareFramErase({ body: { confirm: FRAM_ERASE_WORD } }) : client.postHardwareFramSelftest()));
    const body = (data ?? {}) as BridgeAnswer;
    if (status === 403 && body.code === 'FRAM_ERASE_DISABLED') return { reachable: true, ok: false, status: 'server_disabled', value: 0 };
    if (!(status < 300) && typeof body.status !== 'string') return { reachable: true, ok: false, status: status === 503 || status === 504 ? 'unreachable' : 'unknown', value: 0 };
    return { reachable: true, ok: body.ok === true, status: typeof body.status === 'string' ? body.status : 'unknown', value: Number(body.value) || 0 };
  } catch {
    return { reachable: false, ok: false, status: 'unreachable', value: 0 };
  }
}

export interface HardwareFlashResult {
  reachable: boolean;
  success: boolean;
  reason: string;
}

/** Real POST /api/hardware/canota/flash. Unlike mockFlash(), this is NOT
 * an async generator - the real per-page progress arrives over the
 * WebSocket (`type: "canota_progress"`, store.tsx's own `canotaProgress`
 * state), not this HTTP response, which only ever reports the final
 * outcome once the whole cycle ends. Flasher.tsx watches the store's
 * `canotaProgress` for live phase/percent while this promise is pending.
 *
 * `hardwareId` should come from the real firmware_manifest.json entry for
 * the file being flashed (GithubFirmwareAsset.hardwareId below) when
 * known - a locally browsed .bin with no manifest metadata has no real
 * hardware_id to send, so this defaults to 0 and lets the real bootloader
 * reject it (VERIFY_FAIL_REASON_HARDWARE_ID) rather than STUDIO guessing
 * one. */
export async function hardwareStartFlash(
  target: CanOtaTarget,
  firmware: Uint8Array,
  versionMajor: number,
  versionMinor: number,
  authToken: string | null,
  hardwareId = 0,
  signing: { versionPatch?: number; signature?: string | null; downgradeFrom?: string | null; target?: string; minBootloader?: string; header?: string } = {},
): Promise<HardwareFlashResult> {
  const resolved = resolveHardwareTarget(target);
  if (!resolved) {
    return { reachable: false, success: false, reason: 'not reachable over hardware yet - Tier 3 needs a real I2C-bridge tunnel hop that does not exist yet' };
  }
  const qs = new URLSearchParams({
    tier: String(resolved.targetTier),
    slot: String(resolved.targetSlot),
    relay: resolved.relay ? '1' : '0',
    hardware_id: String(hardwareId),
    version_major: String(versionMajor),
    version_minor: String(versionMinor),
  });
  if (signing.versionPatch !== undefined) qs.set('version_patch', String(signing.versionPatch));
  const signature = normalizeSignature(signing.signature);
  if (signature) qs.set('signature', signature);
  if (signing.header) qs.set('header', signing.header);
  if (signing.downgradeFrom && parseVersion(signing.downgradeFrom)) qs.set('downgrade_from', signing.downgradeFrom);
  // What the manifest says about the image: the relay passes them on and the bridge refuses a foreign board or an old bootloader.
  if (signing.target) qs.set('target', signing.target);
  if (signing.minBootloader) qs.set('min_bootloader', signing.minBootloader);
  try {
    // the typed client sends the image as an octet-stream body (the transport wraps it in a Blob) and the query as a set of texts
    const { status, data } = await settle(() => makeTokenClient(authToken).postHardwareCanotaFlash({ query: Object.fromEntries(qs), body: firmware }));
    const body = (data && typeof data === 'object' ? data : {}) as { error?: string; success?: unknown; finalPhase?: string };
    if (status !== 200) return { reachable: true, success: false, reason: body.error || `HTTP ${status}` };
    return { reachable: true, success: !!body.success, reason: body.finalPhase || 'unknown' };
  } catch (err) {
    return { reachable: true, success: false, reason: String(err) };
  }
}

/**
 * Checks a downloaded image against what its manifest says: the CRC32 (a damaged download) and, when the manifest
 * gives one, the SHA-256 (not the file the project published). Throws with the reason; returns when both agree.
 */
export function verifyDownloadedFirmware(bytes: Uint8Array, asset: Pick<GithubFirmwareAsset, 'crc32' | 'sha256' | 'size'>): void {
  if (!asset.crc32 && !asset.sha256) throw new Error('The manifest gives no CRC32 and no SHA-256 for this image - it cannot be checked, not flashing it.');
  if (typeof asset.size === 'number' && asset.size > 0 && bytes.length !== asset.size) {
    throw new Error(`Size mismatch after download: manifest says ${asset.size} bytes, got ${bytes.length} - not flashing this.`);
  }
  if (asset.crc32) {
    const actual = `0x${crc32(bytes).toString(16).toUpperCase().padStart(8, '0')}`;
    if (actual.toUpperCase() !== asset.crc32.toUpperCase()) {
      throw new Error(`CRC32 mismatch after download: manifest says ${asset.crc32}, got ${actual} - file changed or download corrupted, not flashing this.`);
    }
  }
  if (asset.sha256) {
    const actual = sha256Hex(bytes);
    if (actual !== asset.sha256.toLowerCase()) {
      throw new Error(`SHA-256 mismatch after download: manifest says ${asset.sha256}, got ${actual} - this is not the file the project published, not flashing it.`);
    }
  }
}

export async function downloadGithubFirmware(asset: GithubFirmwareAsset): Promise<Uint8Array> {
  const res = await fetch(asset.url, { headers: apiHeaders(asset.url) });
  if (!res.ok) throw new Error(`Download failed: ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  verifyDownloadedFirmware(bytes, asset);
  return bytes;
}
