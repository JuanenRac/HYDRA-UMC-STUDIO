// =============================================================================
// HYDRA-UMC STUDIO - src/lib/serverSecurity.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// =============================================================================
// The access options the Server Admin screen shows and changes (GET/PUT /api/admin/server-config):
// who may use the local AI relay, whether the host information asks for a sign-in, and TLS. The
// reading is tolerant: a server that predates these options answers without them and the screen
// simply does not show the section. The Bluetooth LE service (off, state only, or state and commands, with an
// encrypted link required by default) is one more option of the same kind.

export type SecuritySource = 'env' | 'config' | 'default';
export type BleMode = 'off' | 'state' | 'commands';
export type MqttMode = 'off' | 'state' | 'commands';

export type JwtAlgorithm = 'HS256' | 'EdDSA';
export const JWT_ALGORITHMS: readonly JwtAlgorithm[] = ['HS256', 'EdDSA'];

export interface SecurityState {
  aiAccess: { value: 'open' | 'admin'; source: SecuritySource };
  infoAuth: { value: boolean; source: SecuritySource };
  tls: {
    enabled: boolean;
    source: SecuritySource;
    certPath: string;
    keyPath: string;
    fingerprint256: string | null;
    active: boolean;
    appliesOnRestart: boolean;
  };
  /** Absent when the server predates the Bluetooth LE service. */
  ble: {
    mode: { value: BleMode; source: SecuritySource };
    requireEncryption: { value: boolean; source: SecuritySource };
    activeMode: BleMode;
    appliesOnRestart: boolean;
  } | null;
  /** Absent when the server predates the MQTT bridge. */
  mqtt: {
    mode: { value: MqttMode; source: SecuritySource };
    url: string;
    prefix: string;
    username: string;
    commandUser: string;
    activeMode: MqttMode;
    appliesOnRestart: boolean;
  } | null;
  /** Absent when the server predates the voice options. */
  voice: {
    includeHeardText: { value: boolean; source: SecuritySource };
    minConfidence: { value: number; source: SecuritySource };
  } | null;
  /** Absent when the server predates safe mode. */
  robots: {
    allowEnable: { value: boolean; source: SecuritySource };
    /** Read-only mode of the whole server; absent when the server is older than the option. */
    readOnly?: { value: boolean; source: SecuritySource };
  } | null;
  /** Absent when the server predates the optional asymmetric sign-in tokens. */
  auth: {
    jwtAlgorithm: { value: JwtAlgorithm; source: SecuritySource };
    acceptHs256: { value: boolean; source: SecuritySource };
  } | null;
  /** Absent when the server predates the read-out protection option of a production flash. */
  production: {
    rdpLevel: { value: 0 | 1; source: SecuritySource };
    /** Refuse a firmware flash that does not carry the Ed25519 signature of its image; absent when the server predates the option. */
    requireAsymmetricSignature?: { value: boolean; source: SecuritySource };
  } | null;
  /** Absent when the server predates the history of connections. */
  connections: {
    recordAddress: { value: boolean; source: SecuritySource };
  } | null;
  /** Absent when the server predates the unauthenticated health route. */
  health: {
    open: { value: boolean; source: SecuritySource };
  } | null;
  /** Absent when the server predates the health of the ecosystem. */
  ecosystemHealth: {
    enabled: { value: boolean; source: SecuritySource };
  } | null;
  /** Absent when the server predates the health of the controller boards. */
  nodeHealth?: {
    enabled: { value: boolean; source: SecuritySource };
  } | null;
  /** Absent when the server predates the relay of the live state of the twin. */
  twinRelay: {
    enabled: { value: boolean; source: SecuritySource };
  } | null;
  /** Absent when the server predates the gateway to the machine bridges. */
  bridgeGateway: {
    enabled: { value: boolean; source: SecuritySource };
  } | null;
  /** Absent when the server predates the trusted networks (administering only from the house and the VPN). */
  trustedNetworks: {
    enabled: { value: boolean; source: SecuritySource };
  } | null;
  /** Absent when the server predates the remaining-useful-life relay for operators. */
  rul: {
    enabled: { value: boolean; source: SecuritySource };
  } | null;
  /** Absent when the server predates the announcement of the global stop. */
  /** Absent when the server predates the option of the orchestrator. */
  orchestrator: OrchestratorOptions | null;
  /** Absent when the server predates the options of the job dispatcher. */
  jobDispatcher: {
    /** `silentRobot` is absent when the server predates the choice for a robot it has not heard from. */
    stopRelay: { enabled: { value: boolean; source: SecuritySource }; robotMap: Record<string, number>; silentRobot?: SilentRobot; appliesOnRestart: boolean };
    /** Absent when the server predates the executor of the assigned jobs. `live` false is a dry run. */
    executor?: { enabled: { value: boolean; source: SecuritySource }; live: { value: boolean; source: SecuritySource }; appliesOnRestart: boolean };
    replan: { allowUnconfirmed: { value: boolean; source: SecuritySource }; stopAckTimeoutSeconds: { value: number; source: SecuritySource }; editable: boolean; reload: DispatcherReloadState };
  } | null;
  safety: {
    publishGlobalStop: { value: boolean; source: SecuritySource };
    /** While the global stop is on, the server refuses every robot command except stop and disable (off by default). Absent when the server predates the option. */
    latchGlobalStop?: { value: boolean; source: SecuritySource };
    /** Absent when the server predates the F-RAM erase of the kinematic brain (off by default there). */
    framErase?: { value: boolean; source: SecuritySource };
    /** Every how many milliseconds the server reads the physical emergency stop from the SPI bridge (0: off). Absent when the server predates the option. */
    estopWatchMs?: { value: number; source: SecuritySource };
    /** The signed release of the global stop. Never the key: only whether one is stored, and whether a key file of the server decides (`external`). Absent when the server predates it. */
    globalStopSigning?: StopSigningState;
  } | null;
  /** Absent when the server predates the exposure options (camera pictures, token in the WebSocket address, blanking of secrets in the log, signature of a spoken confirmation). */
  exposure: {
    cameraOpen: { value: boolean; source: SecuritySource };
    wsQueryToken: { value: boolean; source: SecuritySource };
    logRedaction: { value: boolean; source: SecuritySource };
    voiceSignature: { value: boolean; source: SecuritySource };
  } | null;
  /** Absent when the server predates the installation options (the password of an IP camera handed over through the environment, TLS switched on by a new installation). */
  install: {
    cameraCredentialsViaEnv: { value: boolean; source: SecuritySource };
    newInstallTls: { value: boolean; source: SecuritySource };
  } | null;
  /** Absent when the server predates the request limits per address. */
  rateLimits: RateLimitsState | null;
  /** Absent when the server predates the switches of the machine bridges. */
  bridges: BridgesState | null;
  /** Absent when the server predates the MAVLink options. The key itself is never sent, only where its file is. */
  mavlink: {
    signingKeyFile: { value: string; source: SecuritySource };
    signingAllowUnsigned: { value: boolean; source: SecuritySource };
    signing: boolean;
    appliesOnRestart: boolean;
  } | null;
}

const isConfidence = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;

const isSource = (value: unknown): value is SecuritySource => value === 'env' || value === 'config' || value === 'default';

const isBleMode = (value: unknown): value is BleMode => value === 'off' || value === 'state' || value === 'commands';

const isMqttMode = (value: unknown): value is MqttMode => value === 'off' || value === 'state' || value === 'commands';

function parseMqtt(raw: any): SecurityState['mqtt'] {
  if (!raw || typeof raw !== 'object') return null;
  const mode = raw.mode;
  if (!mode || !isMqttMode(mode.value) || !isSource(mode.source)) return null;
  return {
    mode: { value: mode.value, source: mode.source },
    url: typeof raw.url === 'string' ? raw.url : '',
    prefix: typeof raw.prefix === 'string' ? raw.prefix : '',
    username: typeof raw.username === 'string' ? raw.username : '',
    commandUser: typeof raw.commandUser === 'string' ? raw.commandUser : '',
    activeMode: isMqttMode(raw.activeMode) ? raw.activeMode : 'off',
    appliesOnRestart: raw.appliesOnRestart === true,
  };
}

function parseVoice(raw: any): SecurityState['voice'] {
  if (!raw || typeof raw !== 'object') return null;
  const heard = raw.includeHeardText;
  const confidence = raw.minConfidence;
  if (!heard || !confidence) return null;
  if (typeof heard.value !== 'boolean' || !isSource(heard.source)) return null;
  if (!isConfidence(confidence.value) || !isSource(confidence.source)) return null;
  return {
    includeHeardText: { value: heard.value, source: heard.source },
    minConfidence: { value: confidence.value, source: confidence.source },
  };
}

function parseRobots(raw: any): SecurityState['robots'] {
  if (!raw || typeof raw !== 'object') return null;
  const allow = raw.allowEnable;
  if (!allow || typeof allow.value !== 'boolean' || !isSource(allow.source)) return null;
  const readOnly = raw.readOnly;
  const hasReadOnly = readOnly && typeof readOnly.value === 'boolean' && isSource(readOnly.source);
  return { allowEnable: { value: allow.value, source: allow.source }, ...(hasReadOnly ? { readOnly: { value: readOnly.value, source: readOnly.source } } : {}) };
}

function parseAuth(raw: any): SecurityState['auth'] {
  if (!raw || typeof raw !== 'object') return null;
  const algorithm = raw.jwtAlgorithm;
  const accept = raw.acceptHs256;
  if (!algorithm || !JWT_ALGORITHMS.includes(algorithm.value) || !isSource(algorithm.source)) return null;
  if (!accept || typeof accept.value !== 'boolean' || !isSource(accept.source)) return null;
  return { jwtAlgorithm: { value: algorithm.value, source: algorithm.source }, acceptHs256: { value: accept.value, source: accept.source } };
}

function parseProduction(raw: any): SecurityState['production'] {
  if (!raw || typeof raw !== 'object') return null;
  const level = raw.rdpLevel;
  if (!level || (level.value !== 0 && level.value !== 1) || !isSource(level.source)) return null;
  const asymmetric = raw.requireAsymmetricSignature;
  const requireAsymmetricSignature = asymmetric && typeof asymmetric.value === 'boolean' && isSource(asymmetric.source) ? { value: asymmetric.value, source: asymmetric.source } : undefined;
  return { rdpLevel: { value: level.value, source: level.source }, ...(requireAsymmetricSignature ? { requireAsymmetricSignature } : {}) };
}

function parseConnections(raw: any): SecurityState['connections'] {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw.recordAddress;
  if (!record || typeof record.value !== 'boolean' || !isSource(record.source)) return null;
  return { recordAddress: { value: record.value, source: record.source } };
}

function parseHealth(raw: any): SecurityState['health'] {
  if (!raw || typeof raw !== 'object') return null;
  const open = raw.open;
  if (!open || typeof open.value !== 'boolean' || !isSource(open.source)) return null;
  return { open: { value: open.value, source: open.source } };
}

function parseEcosystemHealth(raw: any): SecurityState['ecosystemHealth'] {
  if (!raw || typeof raw !== 'object') return null;
  const enabled = raw.enabled;
  if (!enabled || typeof enabled.value !== 'boolean' || !isSource(enabled.source)) return null;
  return { enabled: { value: enabled.value, source: enabled.source } };
}

function parseNodeHealthOption(raw: any): SecurityState['nodeHealth'] {
  if (!raw || typeof raw !== 'object') return null;
  const enabled = raw.enabled;
  if (!enabled || typeof enabled.value !== 'boolean' || !isSource(enabled.source)) return null;
  return { enabled: { value: enabled.value, source: enabled.source } };
}

function parseTwinRelay(raw: any): SecurityState['twinRelay'] {
  if (!raw || typeof raw !== 'object') return null;
  const enabled = raw.enabled;
  if (!enabled || typeof enabled.value !== 'boolean' || !isSource(enabled.source)) return null;
  return { enabled: { value: enabled.value, source: enabled.source } };
}

function parseBridgeGateway(raw: any): SecurityState['bridgeGateway'] {
  if (!raw || typeof raw !== 'object') return null;
  const enabled = raw.enabled;
  if (!enabled || typeof enabled.value !== 'boolean' || !isSource(enabled.source)) return null;
  return { enabled: { value: enabled.value, source: enabled.source } };
}

function parseTrustedNetworks(raw: any): SecurityState['trustedNetworks'] {
  if (!raw || typeof raw !== 'object') return null;
  const enabled = raw.enabled;
  if (!enabled || typeof enabled.value !== 'boolean' || !isSource(enabled.source)) return null;
  return { enabled: { value: enabled.value, source: enabled.source } };
}

/** Whether the orchestrator keeps asking to confirm a global stop, and whether this server can change it. */
export interface OrchestratorOptions {
  retryServer: { value: boolean; source: SecuritySource };
  editable: boolean;
}

export function parseOrchestrator(raw: any): OrchestratorOptions | null {
  if (!raw || typeof raw !== 'object') return null;
  const retry = raw.retryServer;
  if (!retry || typeof retry.value !== 'boolean' || !isSource(retry.source)) return null;
  return { retryServer: { value: retry.value, source: retry.source }, editable: raw.editable === true };
}

function parseRul(raw: any): SecurityState['rul'] {
  if (!raw || typeof raw !== 'object') return null;
  const enabled = raw.enabled;
  if (!enabled || typeof enabled.value !== 'boolean' || !isSource(enabled.source)) return null;
  return { enabled: { value: enabled.value, source: enabled.source } };
}

function parseExposure(raw: any): SecurityState['exposure'] {
  if (!raw || typeof raw !== 'object') return null;
  const pick = (value: any) => (value && typeof value.value === 'boolean' && isSource(value.source) ? { value: value.value as boolean, source: value.source as SecuritySource } : null);
  const cameraOpen = pick(raw.camera?.open);
  const wsQueryToken = pick(raw.websocket?.allowQueryToken);
  const logRedaction = pick(raw.logging?.redactSecrets);
  const voiceSignature = pick(raw.voice?.requireSignature);
  if (!cameraOpen || !wsQueryToken || !logRedaction || !voiceSignature) return null;
  return { cameraOpen, wsQueryToken, logRedaction, voiceSignature };
}

export const RATE_LIMIT_KEYS = ['loginMax', 'loginWindowSeconds', 'refreshMax', 'apiMax', 'sensitiveMax', 'apiWindowSeconds'] as const;
export type RateLimitKey = (typeof RATE_LIMIT_KEYS)[number];
export interface RateLimitNumber {
  value: number;
  source: SecuritySource;
  min: number;
  max: number;
}
/** The switch and the six numbers of the request limiters per address, each with where it comes from and its range. */
export interface RateLimitsState {
  enabled: { value: boolean; source: SecuritySource };
  numbers: Record<RateLimitKey, RateLimitNumber>;
}

function parseRateLimits(raw: any): RateLimitsState | null {
  if (!raw || typeof raw !== 'object') return null;
  const enabled = raw.enabled;
  if (!enabled || typeof enabled.value !== 'boolean' || !isSource(enabled.source)) return null;
  const numbers: Partial<Record<RateLimitKey, RateLimitNumber>> = {};
  for (const key of RATE_LIMIT_KEYS) {
    const entry = raw[key];
    if (!entry || typeof entry.value !== 'number' || !Number.isFinite(entry.value) || !Number.isInteger(entry.min) || !Number.isInteger(entry.max) || !isSource(entry.source)) return null;
    numbers[key] = { value: entry.value, source: entry.source, min: entry.min, max: entry.max };
  }
  return { enabled: { value: enabled.value, source: enabled.source }, numbers: numbers as Record<RateLimitKey, RateLimitNumber> };
}

/** The number typed in a box, or null when it is not a whole number inside the range. */
export function parseRateLimitText(text: string, entry: Pick<RateLimitNumber, 'min' | 'max'>): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,9}$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return n >= entry.min && n <= entry.max ? n : null;
}

export type RateLimitsPatchBody = { rateLimits: Partial<Record<RateLimitKey, number>> & { enabled?: boolean } };

/** The request body with only what changed and is not fixed by the server environment; null when a typed number is not valid or nothing changed. */
export function rateLimitsPatch(current: RateLimitsState, enabled: boolean, texts: Record<RateLimitKey, string>): RateLimitsPatchBody | null {
  const body: RateLimitsPatchBody['rateLimits'] = {};
  if (!isLocked(current.enabled.source) && enabled !== current.enabled.value) body.enabled = enabled;
  for (const key of RATE_LIMIT_KEYS) {
    const entry = current.numbers[key];
    if (isLocked(entry.source)) continue; // fixed by the environment of the server: not edited, not sent
    const n = parseRateLimitText(texts[key], entry);
    if (n === null) return null;
    if (n !== entry.value) body[key] = n;
  }
  return Object.keys(body).length === 0 ? null : { rateLimits: body };
}

/** Whether the typed numbers are all valid (so the screen can say so before sending). */
export function rateLimitTextsValid(current: RateLimitsState, texts: Record<RateLimitKey, string>): boolean {
  return RATE_LIMIT_KEYS.every(key => isLocked(current.numbers[key].source) || parseRateLimitText(texts[key], current.numbers[key]) !== null);
}

/** Switching the limiters off lowers the protection: ask first. Switching them on never asks. */
export function rateLimitsChangeNeedsConfirmation(current: RateLimitsState, enabled: boolean): boolean {
  return current.enabled.value && !enabled;
}

export type BridgeValue = boolean | string;
/** One switch of a machine bridge as the server reports it. */
export interface BridgeOption {
  bridge: string;
  key: string;
  value: BridgeValue;
  /** Where the value comes from: what an administrator saved, or the conservative default. */
  source: 'config' | 'default';
  default: BridgeValue;
  /** The values that ask for a confirmation before they are saved. */
  risky: BridgeValue[];
  /** The words of a choice, or null for an on/off switch. */
  choices: string[] | null;
  /** The name the bridge reads on its own host. */
  localName: string;
}
/** The key that signs the settings the server sends to one bridge: where its file is (never the key), whether it can be used, and when a message was last signed. */
export interface BridgeSigning {
  bridge: string;
  keyFile: string;
  key: 'present' | 'missing' | 'unusable';
  lastSignedAt: string | null;
  seq: number;
}
export interface BridgesState {
  /** Whether the bridge gateway is on, which is what carries the values to the bridges. */
  delivery: 'gateway_on' | 'gateway_off';
  options: BridgeOption[];
  /** One entry per bridge; empty when the server predates the signed settings. */
  signing: BridgeSigning[];
}

const isBridgeScalar = (v: unknown): v is BridgeValue => typeof v === 'boolean' || typeof v === 'string';

function parseBridgeSigning(raw: any): BridgeSigning[] {
  if (!raw || typeof raw !== 'object') return [];
  const out: BridgeSigning[] = [];
  for (const [bridge, entry] of Object.entries(raw as Record<string, any>)) {
    if (!entry || typeof entry.keyFile !== 'string' || (entry.key !== 'present' && entry.key !== 'missing' && entry.key !== 'unusable')) continue;
    out.push({ bridge, keyFile: entry.keyFile, key: entry.key, lastSignedAt: typeof entry.lastSignedAt === 'string' ? entry.lastSignedAt : null, seq: typeof entry.seq === 'number' ? entry.seq : 0 });
  }
  return out;
}

function parseBridges(raw: any, signing?: any): BridgesState | null {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.delivery !== 'gateway_on' && raw.delivery !== 'gateway_off') return null;
  const options: BridgeOption[] = [];
  for (const [bridge, body] of Object.entries(raw)) {
    if (bridge === 'delivery') continue;
    if (!body || typeof body !== 'object') return null;
    for (const [key, entry] of Object.entries(body as Record<string, any>)) {
      if (!entry || !isBridgeScalar(entry.value) || !isBridgeScalar(entry.default) || (entry.source !== 'config' && entry.source !== 'default') || !Array.isArray(entry.risky) || !entry.risky.every(isBridgeScalar) || typeof entry.localName !== 'string') return null;
      const choices = Array.isArray(entry.choices) && entry.choices.every((c: unknown) => typeof c === 'string') ? (entry.choices as string[]) : null;
      options.push({ bridge, key, value: entry.value, source: entry.source, default: entry.default, risky: entry.risky, choices, localName: entry.localName });
    }
  }
  return options.length === 0 ? null : { delivery: raw.delivery, options, signing: parseBridgeSigning(signing) };
}

/** The identity of an option in the form: `bridge.key`. */
export const bridgeOptionId = (o: Pick<BridgeOption, 'bridge' | 'key'>): string => `${o.bridge}.${o.key}`;

export type BridgesPatchBody = { bridges: Record<string, Record<string, BridgeValue>> };

/** The request body with only what changed; null when nothing did. `values` is keyed by `bridge.key`. */
export function bridgesPatch(current: BridgesState, values: Record<string, BridgeValue>): BridgesPatchBody | null {
  const body: BridgesPatchBody['bridges'] = {};
  for (const o of current.options) {
    const v = values[bridgeOptionId(o)];
    if (v === undefined || v === o.value) continue;
    (body[o.bridge] ??= {})[o.key] = v;
  }
  return Object.keys(body).length === 0 ? null : { bridges: body };
}

/** A change that turns on a risky function (or takes a protection away) is asked about first; every other change is not. */
export function bridgesChangeNeedsConfirmation(current: BridgesState, patch: BridgesPatchBody): boolean {
  return current.options.some(o => {
    const v = patch.bridges[o.bridge]?.[o.key];
    return v !== undefined && o.risky.includes(v);
  });
}

function parseInstall(raw: any): SecurityState['install'] {
  if (!raw || typeof raw !== 'object') return null;
  const pick = (value: any) => (value && typeof value.value === 'boolean' && isSource(value.source) ? { value: value.value as boolean, source: value.source as SecuritySource } : null);
  const cameraCredentialsViaEnv = pick(raw.camera?.credentialsViaEnv);
  const newInstallTls = pick(raw.install?.newInstallTls);
  if (!cameraCredentialsViaEnv || !newInstallTls) return null;
  return { cameraCredentialsViaEnv, newInstallTls };
}

/** What came of the last request to the job dispatcher to read its file again. `none`: nothing was asked yet (no chip is shown). */
export const SILENT_ROBOT_CHOICES = ['withhold', 'server-state'] as const;
export type SilentRobot = (typeof SILENT_ROBOT_CHOICES)[number];

export type DispatcherReloadState = 'none' | 'pending' | 'applied' | 'failed' | 'not_configured';

/** The state the server reports, or `none` when it predates the field or sends something unknown. */
export function parseDispatcherReload(raw: unknown): DispatcherReloadState {
  return raw === 'pending' || raw === 'applied' || raw === 'failed' || raw === 'not_configured' ? raw : 'none';
}

function parseJobDispatcher(raw: any): SecurityState['jobDispatcher'] {
  if (!raw || typeof raw !== 'object') return null;
  const relay = raw.stopRelay;
  const replan = raw.replan;
  if (!relay || typeof relay !== 'object' || !replan || typeof replan !== 'object') return null;
  if (typeof relay.enabled?.value !== 'boolean' || !isSource(relay.enabled?.source)) return null;
  if (typeof replan.allowUnconfirmed?.value !== 'boolean' || !isSource(replan.allowUnconfirmed?.source)) return null;
  if (typeof replan.stopAckTimeoutSeconds?.value !== 'number' || !isSource(replan.stopAckTimeoutSeconds?.source)) return null;
  const robotMap: Record<string, number> = {};
  if (relay.robotMap && typeof relay.robotMap === 'object' && !Array.isArray(relay.robotMap)) {
    for (const [id, number] of Object.entries(relay.robotMap)) if (typeof number === 'number' && Number.isInteger(number)) robotMap[id] = number;
  }
  const executor = raw.executor;
  const executorOk = executor && typeof executor === 'object' && typeof executor.enabled?.value === 'boolean' && isSource(executor.enabled?.source) && typeof executor.live?.value === 'boolean' && isSource(executor.live?.source);
  return {
    stopRelay: {
      enabled: { value: relay.enabled.value, source: relay.enabled.source },
      robotMap,
      ...((SILENT_ROBOT_CHOICES as readonly unknown[]).includes(relay.silentRobot?.value) ? { silentRobot: relay.silentRobot.value as SilentRobot } : {}),
      appliesOnRestart: relay.appliesOnRestart === true,
    },
    ...(executorOk
      ? { executor: { enabled: { value: executor.enabled.value, source: executor.enabled.source }, live: { value: executor.live.value, source: executor.live.source }, appliesOnRestart: executor.appliesOnRestart === true } }
      : {}),
    replan: {
      allowUnconfirmed: { value: replan.allowUnconfirmed.value, source: replan.allowUnconfirmed.source },
      stopAckTimeoutSeconds: { value: replan.stopAckTimeoutSeconds.value, source: replan.stopAckTimeoutSeconds.source },
      editable: replan.editable === true,
      reload: parseDispatcherReload(replan.reload),
    },
  };
}

function parseSafety(raw: any): SecurityState['safety'] {
  if (!raw || typeof raw !== 'object') return null;
  const publish = raw.publishGlobalStop;
  if (!publish || typeof publish.value !== 'boolean' || !isSource(publish.source)) return null;
  const state: NonNullable<SecurityState['safety']> = { publishGlobalStop: { value: publish.value, source: publish.source } };
  const latch = raw.latchGlobalStop;
  if (latch && typeof latch.value === 'boolean' && isSource(latch.source)) state.latchGlobalStop = { value: latch.value, source: latch.source };
  const fram = raw.framErase;
  if (fram && typeof fram.value === 'boolean' && isSource(fram.source)) state.framErase = { value: fram.value, source: fram.source };
  const watch = raw.estopWatchMs;
  if (watch && validEstopWatchMs(watch.value) && isSource(watch.source)) state.estopWatchMs = { value: watch.value, source: watch.source };
  const signing = raw.globalStopSigning;
  if (signing && typeof signing.value === 'boolean' && isSource(signing.source)) state.globalStopSigning = { value: signing.value, source: signing.source, keyStored: signing.keyStored === true, external: signing.external === true };
  return state;
}

/** 0 (the watch is off) or a whole number of milliseconds from 500 to 60000: what the server accepts for the interval of the emergency stop watch. */
export function validEstopWatchMs(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && (value === 0 || (value >= 500 && value <= 60000));
}

/** The interval typed in the box, as a number the server accepts, or null when the text is not one ("" is 0, the watch off). */
export function parseEstopWatchText(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === '') return 0;
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return validEstopWatchMs(value) ? value : null;
}

function parseMavlink(raw: any): SecurityState['mavlink'] {
  if (!raw || typeof raw !== 'object') return null;
  const key = raw.signingKeyFile;
  const unsigned = raw.signingAllowUnsigned;
  if (!key || !unsigned) return null;
  if (typeof key.value !== 'string' || !isSource(key.source)) return null;
  if (typeof unsigned.value !== 'boolean' || !isSource(unsigned.source)) return null;
  return {
    signingKeyFile: { value: key.value, source: key.source },
    signingAllowUnsigned: { value: unsigned.value, source: unsigned.source },
    signing: key.value !== '',
    appliesOnRestart: raw.appliesOnRestart === true,
  };
}

function parseBle(raw: any): SecurityState['ble'] {
  if (!raw || typeof raw !== 'object') return null;
  const mode = raw.mode;
  const encryption = raw.requireEncryption;
  if (!mode || !encryption) return null;
  if (!isBleMode(mode.value) || !isSource(mode.source)) return null;
  if (typeof encryption.value !== 'boolean' || !isSource(encryption.source)) return null;
  return {
    mode: { value: mode.value, source: mode.source },
    requireEncryption: { value: encryption.value, source: encryption.source },
    activeMode: isBleMode(raw.activeMode) ? raw.activeMode : 'off',
    appliesOnRestart: raw.appliesOnRestart === true,
  };
}

export function parseSecurityState(data: unknown): SecurityState | null {
  if (!data || typeof data !== 'object') return null;
  const raw = data as Record<string, any>;
  const ai = raw.aiAccess;
  const info = raw.infoAuth;
  const tls = raw.tls;
  if (!ai || !info || !tls) return null;
  if ((ai.value !== 'open' && ai.value !== 'admin') || !isSource(ai.source)) return null;
  if (typeof info.value !== 'boolean' || !isSource(info.source)) return null;
  if (typeof tls.enabled !== 'boolean' || !isSource(tls.source)) return null;
  return {
    aiAccess: { value: ai.value, source: ai.source },
    infoAuth: { value: info.value, source: info.source },
    tls: {
      enabled: tls.enabled,
      source: tls.source,
      certPath: typeof tls.certPath === 'string' ? tls.certPath : '',
      keyPath: typeof tls.keyPath === 'string' ? tls.keyPath : '',
      fingerprint256: typeof tls.fingerprint256 === 'string' ? tls.fingerprint256 : null,
      active: tls.active === true,
      appliesOnRestart: tls.appliesOnRestart === true,
    },
    ble: parseBle(raw.ble),
    mqtt: parseMqtt(raw.mqtt),
    voice: parseVoice(raw.voice),
    robots: parseRobots(raw.robots),
    auth: parseAuth(raw.auth),
    production: parseProduction(raw.production),
    connections: parseConnections(raw.connections),
    health: parseHealth(raw.health),
    ecosystemHealth: parseEcosystemHealth(raw.ecosystemHealth),
    nodeHealth: parseNodeHealthOption(raw.nodeHealth),
    twinRelay: parseTwinRelay(raw.twinRelay),
    bridgeGateway: parseBridgeGateway(raw.bridgeGateway),
    trustedNetworks: parseTrustedNetworks(raw.trustedNetworks),
    rul: parseRul(raw.rul),
    safety: parseSafety(raw.safety),
    orchestrator: parseOrchestrator(raw.orchestrator),
    jobDispatcher: parseJobDispatcher(raw.jobDispatcher),
    exposure: parseExposure(raw),
    install: parseInstall(raw),
    rateLimits: parseRateLimits(raw.rateLimits),
    bridges: parseBridges(raw.bridges, raw.bridgeSigning),
    mavlink: parseMavlink(raw.mavlink),
  };
}

/** A value fixed by the environment of the server cannot be changed from the screen. */
export const isLocked = (source: SecuritySource): boolean => source === 'env';

/** Turning the sign-in requirement of the host information off asks for a confirmation first. */
export function infoAuthChangeNeedsConfirmation(current: boolean, next: boolean): boolean {
  return current && !next;
}

/** The request body for the TLS part; null when it is switched on without both paths. */
export function tlsPatch(enabled: boolean, certPath: string, keyPath: string): { tls: { enabled: boolean; certPath: string; keyPath: string } } | null {
  const cert = certPath.trim();
  const key = keyPath.trim();
  if (enabled && (cert === '' || key === '')) return null;
  return { tls: { enabled, certPath: cert, keyPath: key } };
}

/** The request body for the Bluetooth LE part. */
export function blePatch(mode: BleMode, requireEncryption: boolean): { ble: { mode: BleMode; requireEncryption: boolean } } {
  return { ble: { mode, requireEncryption } };
}

export type MqttPatchBody = { mqtt: { mode: MqttMode; url: string; prefix: string; username: string; commandUser: string } };

/**
 * The request body for the MQTT bridge part; null when commands are asked for without the account that carries them
 * out, or when the address does not start like a broker address. The passwords are never part of it: the server reads
 * them from its environment only.
 */
export function mqttPatch(mode: MqttMode, url: string, prefix: string, username: string, commandUser: string): MqttPatchBody | null {
  const address = url.trim();
  if (address !== '' && !/^(mqtts?|wss?):\/\/\S+$/i.test(address)) return null;
  if (mode === 'commands' && commandUser.trim() === '') return null;
  return { mqtt: { mode, url: address, prefix: prefix.trim(), username: username.trim(), commandUser: commandUser.trim() } };
}

/** Carrying out commands that arrive on the broker asks for a confirmation first. */
export function mqttChangeNeedsConfirmation(current: MqttMode, next: MqttMode): boolean {
  return next === 'commands' && current !== 'commands';
}

/**
 * Taking commands over Bluetooth (the access token of the account travels in every one) without an encrypted
 * link, or dropping the encrypted link while commands are on, asks for a confirmation first.
 */
export function bleChangeNeedsConfirmation(mode: BleMode, requireEncryption: boolean): boolean {
  return mode === 'commands' && !requireEncryption;
}

export type VoicePatchBody = { voice: { includeHeardText: boolean; minConfidence: number } };

/**
 * The request body for the voice options; null when the confidence is not a number from 0 to 1 (a comma is read as a
 * decimal point, as people type it). An empty text is not a number: it never silently becomes 0.
 */
export function voicePatch(includeHeardText: boolean, minConfidence: string): VoicePatchBody | null {
  const text = minConfidence.trim().replace(',', '.');
  if (text === '' || !/^\d*\.?\d+$|^\d+\.$/.test(text)) return null;
  const value = Number(text);
  if (!Number.isFinite(value) || value < 0 || value > 1) return null;
  return { voice: { includeHeardText, minConfidence: value } };
}

/** Showing what was said, or switching the confidence check off, lowers the protection of the voice commands: ask first. */
export function voiceChangeNeedsConfirmation(current: { includeHeardText: boolean; minConfidence: number }, next: VoicePatchBody['voice']): boolean {
  return (!current.includeHeardText && next.includeHeardText) || (current.minConfidence > 0 && next.minConfidence === 0);
}

export type RobotsPatchBody = { robots: { allowEnable: boolean } };

/** The request body for the option that lets a client bring a disabled robot back (off by default). */
export function robotsPatch(allowEnable: boolean): RobotsPatchBody {
  return { robots: { allowEnable } };
}

export type ReadOnlyPatchBody = { robots: { readOnly: boolean } };

/** The request body for the read-only mode of the whole server (off by default). */
export function readOnlyPatch(readOnly: boolean): ReadOnlyPatchBody {
  return { robots: { readOnly } };
}

/** Any change of the read-only mode is confirmed: switching it on stops every app from changing anything, switching it off lets them again. */
export function readOnlyChangeNeedsConfirmation(current: boolean, next: boolean): boolean {
  return current !== next;
}

/** Allowing a client to enable a robot lowers the protection of safe mode: ask first. Turning it off never asks. */
export function robotsChangeNeedsConfirmation(current: boolean, next: boolean): boolean {
  return !current && next;
}

export type AuthPatchBody = { auth: { jwtAlgorithm?: JwtAlgorithm; acceptHs256?: boolean } };

/** The request body for how the sign-in tokens are signed (HS256 by default) and whether HS256 tokens are still accepted while EdDSA is in use (yes by default). Only what is given is sent. */
export function authPatch(change: { jwtAlgorithm?: JwtAlgorithm; acceptHs256?: boolean }): AuthPatchBody {
  const auth: AuthPatchBody['auth'] = {};
  if (change.jwtAlgorithm !== undefined) auth.jwtAlgorithm = change.jwtAlgorithm;
  if (change.acceptHs256 !== undefined) auth.acceptHs256 = change.acceptHs256;
  return { auth };
}

/** Refusing HS256 tokens signs out every session that still holds one: ask first. Accepting them again never asks. */
export function authChangeNeedsConfirmation(current: boolean, next: boolean): boolean {
  return current && !next;
}

export type ProductionPatchBody = { production: { rdpLevel: 0 | 1 } };

/** The request body for the read-out protection level of a production flash: 1 turns it on, 0 off (the default; level 2 is permanent and never offered). */
export function productionPatch(on: boolean): ProductionPatchBody {
  return { production: { rdpLevel: on ? 1 : 0 } };
}

export type AsymmetricSignaturePatchBody = { production: { requireAsymmetricSignature: boolean } };

/** The request body of the switch that makes a firmware flash require the Ed25519 signature of its image (off by default). Turning it on never asks: it only refuses more. */
export function asymmetricSignaturePatch(on: boolean): AsymmetricSignaturePatchBody {
  return { production: { requireAsymmetricSignature: on } };
}

/** Turning the protection on is the change that cannot be taken back without erasing the chip: ask first. Turning it off never asks. */
export function productionChangeNeedsConfirmation(current: boolean, next: boolean): boolean {
  return !current && next;
}

export type ConnectionsPatchBody = { connections: { recordAddress: boolean } };

/** The request body for the option that keeps the address and user agent of each client in the history of connections (off by default). */
export function connectionsPatch(recordAddress: boolean): ConnectionsPatchBody {
  return { connections: { recordAddress } };
}

/** Keeping the address of the clients stores personal data: ask first. Turning it off never asks. */
export function connectionsChangeNeedsConfirmation(current: boolean, next: boolean): boolean {
  return !current && next;
}

export type HealthPatchBody = { health: { open: boolean } };

/** The request body for the option that lets anyone on the network read GET /health without signing in (off by default). */
export function healthPatch(open: boolean): HealthPatchBody {
  return { health: { open } };
}

/** Opening the health route to clients that are not signed in widens what the network can read: ask first. Closing it never asks. */
export function healthChangeNeedsConfirmation(current: boolean, next: boolean): boolean {
  return !current && next;
}

export type TwinRelayPatchBody = { twinRelay: { enabled: boolean } };

/** The request body for the option that lets the panels follow the live state of the twin through the server (off by default). */
export function twinRelayPatch(enabled: boolean): TwinRelayPatchBody {
  return { twinRelay: { enabled } };
}

export type NodeHealthPatchBody = { nodeHealth: { enabled: boolean } };

/** The request body for the option that lets operators and administrators read GET /api/ecosystem/node-health (off by default). */
export function nodeHealthPatch(enabled: boolean): NodeHealthPatchBody {
  return { nodeHealth: { enabled } };
}

export type EcosystemHealthPatchBody = { ecosystemHealth: { enabled: boolean } };

/** The request body for the option that lets operators and administrators read GET /api/ecosystem/health (off by default). */
export function ecosystemHealthPatch(enabled: boolean): EcosystemHealthPatchBody {
  return { ecosystemHealth: { enabled } };
}

export type BridgeGatewayPatchBody = { bridgeGateway: { enabled: boolean } };

/** The request body for the option that opens the gateway to the machine bridges (GET /api/bridges, POST /api/bridges/:name/cmd/:verb; off by default). */
export function bridgeGatewayPatch(enabled: boolean): BridgeGatewayPatchBody {
  return { bridgeGateway: { enabled } };
}

/** Switching TLS off sends the session token and passwords in the clear: ask first. Switching it on never asks. */
export function tlsChangeNeedsConfirmation(current: boolean, next: boolean): boolean {
  return current && !next;
}

/** Switching off the restriction to the house network and the VPN opens the administration to every address: ask first. Switching it on never asks. */
export function trustedNetworksChangeNeedsConfirmation(current: boolean, next: boolean): boolean {
  return current && !next;
}

export type TrustedNetworksPatchBody = { trustedNetworks: { enabled: boolean } };

/** The request body for the option that refuses to administer the server from outside the house network and the VPN (off by default). */
export function trustedNetworksPatch(enabled: boolean): TrustedNetworksPatchBody {
  return { trustedNetworks: { enabled } };
}

export type RulPatchBody = { rul: { enabled: boolean } };

/** The request body for the option that lets operators ask the anomaly detector for a remaining-useful-life estimate through the relay (off by default). */
export function rulPatch(enabled: boolean): RulPatchBody {
  return { rul: { enabled } };
}

export interface ExposureValues {
  cameraOpen: boolean;
  wsQueryToken: boolean;
  logRedaction: boolean;
  voiceSignature: boolean;
}

export type ExposurePatchBody = {
  camera?: { open: boolean };
  websocket?: { allowQueryToken: boolean };
  logging?: { redactSecrets: boolean };
  voice?: { requireSignature: boolean };
};

/** The request body for the exposure options: only what changed (an option fixed by the server environment must not be sent again); null when nothing changed. */
export function exposurePatch(current: ExposureValues, next: ExposureValues): ExposurePatchBody | null {
  const body: ExposurePatchBody = {};
  if (current.cameraOpen !== next.cameraOpen) body.camera = { open: next.cameraOpen };
  if (current.wsQueryToken !== next.wsQueryToken) body.websocket = { allowQueryToken: next.wsQueryToken };
  if (current.logRedaction !== next.logRedaction) body.logging = { redactSecrets: next.logRedaction };
  if (current.voiceSignature !== next.voiceSignature) body.voice = { requireSignature: next.voiceSignature };
  return Object.keys(body).length === 0 ? null : body;
}

/** Opening the camera pictures, accepting a token in the WebSocket address, writing secrets in the log or dropping the signature of a spoken confirmation lowers the protection: ask first. The other direction never asks. */
export function exposureChangeNeedsConfirmation(current: ExposureValues, next: ExposureValues): boolean {
  return (!current.cameraOpen && next.cameraOpen) || (!current.wsQueryToken && next.wsQueryToken) || (current.logRedaction && !next.logRedaction) || (current.voiceSignature && !next.voiceSignature);
}

export interface InstallValues {
  cameraCredentialsViaEnv: boolean;
  newInstallTls: boolean;
}

export type InstallPatchBody = {
  camera?: { credentialsViaEnv: boolean };
  install?: { newInstallTls: boolean };
};

/** The request body for the installation options: only what changed (an option fixed by the server environment must not be sent again); null when nothing changed. */
export function installPatch(current: InstallValues, next: InstallValues): InstallPatchBody | null {
  const body: InstallPatchBody = {};
  if (current.cameraCredentialsViaEnv !== next.cameraCredentialsViaEnv) body.camera = { credentialsViaEnv: next.cameraCredentialsViaEnv };
  if (current.newInstallTls !== next.newInstallTls) body.install = { newInstallTls: next.newInstallTls };
  return Object.keys(body).length === 0 ? null : body;
}

/** Putting a camera password on a command line or dropping TLS from a new installation lowers the protection: ask first. The other direction never asks. */
export function installChangeNeedsConfirmation(current: InstallValues, next: InstallValues): boolean {
  return (current.cameraCredentialsViaEnv && !next.cameraCredentialsViaEnv) || (current.newInstallTls && !next.newInstallTls);
}

export const MAX_STOP_ACK_TIMEOUT_SECONDS = 86400;
const DISPATCHER_ROBOT_ID = /^[A-Za-z0-9._:-]{1,64}$/;

/** The robot map as text, one `id = number` per line, in the order of the ids. */
export function robotMapToText(map: Record<string, number>): string {
  return Object.keys(map).sort().map(id => `${id} = ${map[id]}`).join('\n');
}

/** The text back to a map; null when a line is not `id = number`, an id is not valid, a number is not a whole number of 0 or more, or an id repeats. Blank lines are ignored. */
export function parseRobotMapText(text: string): Record<string, number> | null {
  const map: Record<string, number> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === '') continue;
    const match = /^([^=:\s][^=\s]*)\s*=\s*(\d+)$/.exec(line);
    if (!match || !DISPATCHER_ROBOT_ID.test(match[1])) return null;
    if (Object.prototype.hasOwnProperty.call(map, match[1])) return null;
    const number = Number(match[2]);
    if (!Number.isSafeInteger(number)) return null;
    map[match[1]] = number;
  }
  return Object.keys(map).length <= 1000 ? map : null;
}

export type JobDispatcherPatchBody = {
  jobDispatcher: {
    stopRelay: { enabled: boolean; robotMap: Record<string, number>; silentRobot?: SilentRobot };
    replan?: { allowUnconfirmed: boolean; stopAckTimeoutSeconds: number };
    /** Only the switches that are not locked by the environment; `live: false` is the dry run. */
    executor?: { enabled?: boolean; live?: boolean };
  };
};

/**
 * The request body for the job dispatcher options; null when the robot map or the wait is not valid (a comma is read as a decimal point; an empty
 * text is not a number). The replanning part is left out when the server cannot write the file of the dispatcher.
 */
export function jobDispatcherPatch(input: { relayEnabled: boolean; robotMapText: string; replanEditable: boolean; allowUnconfirmed: boolean; timeoutText: string; executorEnabled?: boolean; executorLive?: boolean; silentRobot?: SilentRobot }): JobDispatcherPatchBody | null {
  const robotMap = parseRobotMapText(input.robotMapText);
  if (robotMap === null) return null;
  const body: JobDispatcherPatchBody = { jobDispatcher: { stopRelay: { enabled: input.relayEnabled, robotMap, ...(input.silentRobot !== undefined ? { silentRobot: input.silentRobot } : {}) } } };
  if (input.executorEnabled !== undefined || input.executorLive !== undefined) {
    body.jobDispatcher.executor = {
      ...(input.executorEnabled !== undefined ? { enabled: input.executorEnabled } : {}),
      ...(input.executorLive !== undefined ? { live: input.executorLive } : {}),
    };
  }
  if (input.replanEditable) {
    const text = input.timeoutText.trim().replace(',', '.');
    if (text === '' || !/^\d*\.?\d+$|^\d+\.$/.test(text)) return null;
    const seconds = Number(text);
    if (!Number.isFinite(seconds) || seconds <= 0 || seconds > MAX_STOP_ACK_TIMEOUT_SECONDS) return null;
    body.jobDispatcher.replan = { allowUnconfirmed: input.allowUnconfirmed, stopAckTimeoutSeconds: seconds };
  }
  return body;
}

/** Switching the delivery on, or letting a job go to another robot without a confirmed stop, asks first. */
export function jobDispatcherChangeNeedsConfirmation(current: NonNullable<SecurityState['jobDispatcher']>, next: JobDispatcherPatchBody): boolean {
  const relayOn = !current.stopRelay.enabled.value && next.jobDispatcher.stopRelay.enabled;
  const unconfirmed = next.jobDispatcher.replan !== undefined && !current.replan.allowUnconfirmed.value && next.jobDispatcher.replan.allowUnconfirmed;
  return relayOn || unconfirmed || jobExecutorGoesLive(current, next);
}

/** Letting the executor move the robots by itself (it was a dry run or off) asks first, with its own words. */
export function jobExecutorGoesLive(current: NonNullable<SecurityState['jobDispatcher']>, next: JobDispatcherPatchBody): boolean {
  return next.jobDispatcher.executor?.live === true && !(current.executor?.live.value ?? false);
}

export type SafetyPatchBody = { safety: { publishGlobalStop?: boolean; latchGlobalStop?: boolean; framErase?: boolean; estopWatchMs?: number; confirm?: true } };

/** The request body for the options of the safety block: the announcement of a global stop on the MQTT bridge (off by default; announcing a stop is the safe direction and never asks), and,
 * only when given, the F-RAM erase of the kinematic brain (off by default; turning it on carries the confirmation the server asks for) and the interval of the emergency stop watch. */
export function safetyPatch(publishGlobalStop: boolean | null, extra: { latchGlobalStop?: boolean; framErase?: boolean; estopWatchMs?: number } = {}): SafetyPatchBody {
  // null leaves the announcement out: a server that has it fixed by its environment refuses any request that names it
  const safety: SafetyPatchBody['safety'] = {};
  if (publishGlobalStop !== null) safety.publishGlobalStop = publishGlobalStop;
  if (extra.latchGlobalStop !== undefined) safety.latchGlobalStop = extra.latchGlobalStop;
  if (extra.framErase !== undefined) {
    safety.framErase = extra.framErase;
    if (extra.framErase) safety.confirm = true;
  }
  if (extra.estopWatchMs !== undefined) safety.estopWatchMs = extra.estopWatchMs;
  return { safety };
}

/** Offering the erase of the F-RAM asks first; switching it off never does. */
export function framEraseChangeNeedsConfirmation(current: boolean, next: boolean): boolean {
  return !current && next;
}

export interface StopSigningState { value: boolean; source: SecuritySource; keyStored: boolean; external: boolean }

export type StopSigningPatchBody = { safety: { signGlobalStop?: boolean; globalStopKey?: string | null } };

/** What the server accepts as the key of the signed release: 32 to 256 printable ASCII characters without spaces. */
export function validStopKey(text: string): boolean {
  return /^[\x21-\x7e]{32,256}$/.test(text);
}

/** The request for the switch and, when one was typed, the new key. null when there is nothing to send or it would be refused: a typed key that is not a key, or the switch on without any key. */
export function stopSigningPatch(current: StopSigningState, sign: boolean, keyText: string): StopSigningPatchBody | null {
  if (current.external || (keyText !== '' && !validStopKey(keyText))) return null;
  if (sign && keyText === '' && !current.keyStored) return null;
  const safety: StopSigningPatchBody['safety'] = {};
  if (keyText !== '') safety.globalStopKey = keyText;
  if (sign !== current.value) safety.signGlobalStop = sign;
  return Object.keys(safety).length === 0 ? null : { safety };
}

/** Removing the stored key turns the switch off with it. */
export function removeStopKeyPatch(): StopSigningPatchBody {
  return { safety: { signGlobalStop: false, globalStopKey: null } };
}

export type MavlinkPatchBody = { mavlink: { signingKeyFile: string; signingAllowUnsigned: boolean } };

/** The request body for the MAVLink signing options: only the path of the key file travels, never the key. */
export function mavlinkPatch(signingKeyFile: string, signingAllowUnsigned: boolean): MavlinkPatchBody {
  return { mavlink: { signingKeyFile: signingKeyFile.trim(), signingAllowUnsigned } };
}

/** Switching signing off, or accepting unsigned messages while it is on, leaves the link to the vehicle open: ask first. */
export function mavlinkChangeNeedsConfirmation(current: { signing: boolean; signingAllowUnsigned: boolean }, next: MavlinkPatchBody['mavlink']): boolean {
  const signingNext = next.signingKeyFile !== '';
  return (current.signing && !signingNext) || (signingNext && next.signingAllowUnsigned && !current.signingAllowUnsigned);
}

/** The text of each warning code a PUT answer can carry. */
export const SECURITY_WARNING_TEXTS: Readonly<Record<string, string>> = {
  info_auth_off: 'ecosystem.admin_security_info_off_warning',
  ble_commands_unencrypted: 'ecosystem.admin_security_ble_unencrypted_warning',
  mqtt_commands_on: 'ecosystem.admin_security_mqtt_commands_warning',
  voice_heard_text_on: 'ecosystem.admin_security_voice_heard_warning',
  voice_confidence_off: 'ecosystem.admin_security_voice_confidence_warning',
  robot_enable_allowed: 'ecosystem.admin_security_robots_warning',
  server_read_only_on: 'ecosystem.admin_security_readonly_warning',
  connection_address_recorded: 'ecosystem.admin_security_connections_warning',
  health_open: 'ecosystem.admin_security_health_warning',
  jwt_eddsa_on: 'ecosystem.admin_security_auth_eddsa_warning',
  jwt_hs256_refused: 'ecosystem.admin_security_auth_hs256_refused_warning',
  bridge_gateway_on: 'ecosystem.admin_security_bridge_gateway_warning',
  trusted_networks_on: 'ecosystem.admin_security_trusted_networks_warning',
  camera_open: 'ecosystem.admin_security_exposure_camera_warning',
  ws_query_token_allowed: 'ecosystem.admin_security_exposure_ws_warning',
  log_redaction_off: 'ecosystem.admin_security_exposure_log_warning',
  camera_credentials_in_arguments: 'ecosystem.admin_security_install_camera_warning',
  new_install_tls_off: 'ecosystem.admin_security_install_tls_warning',
  rate_limits_loose: 'ecosystem.admin_security_rl_loose_warning',
  rate_limits_off: 'ecosystem.admin_security_rl_off_warning',
  global_stop_key_stored: 'ecosystem.admin_security_stopsign_warn_key',
  global_stop_signed: 'ecosystem.admin_security_stopsign_warn_on',
  global_stop_unsigned: 'ecosystem.admin_security_stopsign_warn_off',
  mavlink_unsigned_allowed: 'ecosystem.admin_security_mavlink_unsigned_warning',
  mavlink_signing_off: 'ecosystem.admin_security_mavlink_off_warning',
  job_stop_relay_on: 'ecosystem.admin_security_jd_warning_relay',
  job_stop_silent_server_state: 'ecosystem.admin_security_jd_warning_silent',
  replan_unconfirmed_allowed: 'ecosystem.admin_security_jd_warning_replan',
  orchestrator_stop_retry_off: 'ecosystem.admin_security_orch_warning',
  job_executor_on: 'ecosystem.admin_security_jd_warning_exec',
  job_executor_live: 'ecosystem.admin_security_jd_warning_exec_live',
  atc_reset_on: 'ecosystem.admin_security_w_atc_reset',
  camera_recordings_unlimited: 'ecosystem.admin_security_w_recordings',
  detection_hef_reports_on: 'ecosystem.admin_security_w_hef_reports',
  detection_hef_settings_file_not_written: 'ecosystem.admin_security_w_hef_file',
  device_tokens_on: 'ecosystem.admin_security_w_device_tokens',
  discovery_address_on: 'ecosystem.admin_security_w_discovery',
  fram_erase_on: 'ecosystem.admin_security_w_fram',
  global_stop_not_latched: 'ecosystem.admin_security_w_not_latched',
  global_stop_latched: 'ecosystem.admin_security_w_latched',
  info_tickets_on: 'ecosystem.admin_security_w_info_tickets',
  ingest_on: 'ecosystem.admin_security_w_ingest',
  live_activity_exposure_raised: 'ecosystem.admin_security_w_live_activity',
  maintenance_on: 'ecosystem.admin_security_w_maintenance',
  manifest_flash_on: 'ecosystem.admin_security_w_manifest_flash',
  mqtt_home_assistant_on: 'ecosystem.admin_security_w_home_assistant',
  operator_pin_on: 'ecosystem.admin_security_w_operator_pin',
  presence_action_notify: 'ecosystem.admin_security_w_presence_notify',
  presence_on: 'ecosystem.admin_security_w_presence',
  push_enabled: 'ecosystem.admin_security_w_push',
  service_identity_on: 'ecosystem.admin_security_w_identity_on',
  service_identity_off: 'ecosystem.admin_security_w_identity_off',
  update_check_on: 'ecosystem.admin_security_w_update_check',
  update_guard_weakened: 'ecosystem.admin_security_w_update_guard',
  ws_expiry_not_enforced: 'ecosystem.admin_security_w_ws_expiry',
  ws_payload_unlimited: 'ecosystem.admin_security_w_ws_payload',
  bridge_uav_missionUploadEnabled: 'ecosystem.admin_bridges_warning',
  bridge_amr_zoneUnknown: 'ecosystem.admin_bridges_warning',
  bridge_droids_cutOnGlobalStop: 'ecosystem.admin_bridges_warning',
  bridge_droids_confirmationRequired: 'ecosystem.admin_bridges_warning',
  bridge_uav_envelopeRequired: 'ecosystem.admin_bridges_warning',
  bridge_uav_confirmationRequired: 'ecosystem.admin_bridges_warning',
  bridge_uav_chainInFlight: 'ecosystem.admin_bridges_warning',
  bridge_uav_uploadGeofence: 'ecosystem.admin_bridges_warning',
  global_stop_published: 'ecosystem.admin_security_w_published',
};

const hasText = (code: string): boolean => Object.prototype.hasOwnProperty.call(SECURITY_WARNING_TEXTS, code);

/** The warnings of a PUT answer that the screen knows how to say. */
export function knownWarnings(warnings: unknown): string[] {
  if (!Array.isArray(warnings)) return [];
  return warnings.filter((item): item is string => typeof item === 'string' && hasText(item));
}

/** Every warning of a PUT answer, each said once: none is dropped, and a code this screen does not know is shown as it came. */
export function securityWarningLines(warnings: unknown): Array<{ key: string; code: string }> {
  if (!Array.isArray(warnings)) return [];
  const lines = new Map<string, { key: string; code: string }>();
  for (const code of warnings) {
    if (typeof code !== 'string' || code === '') continue;
    const key = hasText(code) ? SECURITY_WARNING_TEXTS[code] : 'ecosystem.admin_security_unknown_warning';
    lines.set(hasText(code) ? key : code, { key, code });
  }
  return [...lines.values()];
}

export type LoweredProtection = 'publish' | 'latch' | 'watch' | 'signing' | 'asymmetric' | 'relay' | 'silent';

/** The protections a change takes away. Any of them is asked about before it is sent. */
export function loweredProtections(current: SecurityState | null, patch: Record<string, unknown>): LoweredProtection[] {
  if (!current) return [];
  const lost: LoweredProtection[] = [];
  const { safety, production, jobDispatcher } = patch as {
    safety?: { publishGlobalStop?: boolean; latchGlobalStop?: boolean; estopWatchMs?: number; signGlobalStop?: boolean; globalStopKey?: string | null };
    production?: { requireAsymmetricSignature?: boolean };
    jobDispatcher?: { stopRelay?: { enabled?: boolean; silentRobot?: string } };
  };
  const now = current.safety;
  if (safety && now) {
    if (safety.publishGlobalStop === false && now.publishGlobalStop.value) lost.push('publish');
    if (safety.latchGlobalStop === false && now.latchGlobalStop?.value) lost.push('latch');
    if (safety.estopWatchMs === 0 && (now.estopWatchMs?.value ?? 0) > 0) lost.push('watch');
    if ((safety.signGlobalStop === false || safety.globalStopKey === null) && now.globalStopSigning?.value) lost.push('signing');
  }
  if (production?.requireAsymmetricSignature === false && current.production?.requireAsymmetricSignature?.value) lost.push('asymmetric');
  const relay = jobDispatcher?.stopRelay;
  if (relay && current.jobDispatcher) {
    if (relay.enabled === false && current.jobDispatcher.stopRelay.enabled.value) lost.push('relay');
    if (relay.silentRobot === 'server-state' && current.jobDispatcher.stopRelay.silentRobot !== 'server-state') lost.push('silent');
  }
  return lost;
}

/** After a save, a form field takes the server's value only if nobody has changed it since the last one: what is being typed in another section stays. */
export function keepEdits<T>(typed: T, before: T | undefined, next: T): T {
  if (before === undefined) return next;
  if (isPlainRecord(typed) && isPlainRecord(before) && isPlainRecord(next)) {
    return Object.fromEntries(Object.keys(next).map(key => [key, keepEdits(typed[key], before[key], next[key])])) as T;
  }
  return Object.is(typed, before) ? next : typed;
}

const isPlainRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Some sections are answered 200 without being stored: what was asked is compared with what the server says it has now. */
export function notApplied(patch: Record<string, unknown>, state: SecurityState | null): boolean {
  const { production, orchestrator } = patch as { production?: { rdpLevel?: number; requireAsymmetricSignature?: boolean }; orchestrator?: { retryServer?: boolean } };
  const differs = (asked: unknown, now: unknown) => asked !== undefined && asked !== now;
  if (production && differs(production.rdpLevel, state?.production?.rdpLevel.value)) return true;
  if (production && differs(production.requireAsymmetricSignature, state?.production?.requireAsymmetricSignature?.value)) return true;
  return orchestrator !== undefined && differs(orchestrator.retryServer, state?.orchestrator?.retryServer.value);
}
