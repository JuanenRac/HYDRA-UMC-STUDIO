// =============================================================================
// HYDRA-UMC STUDIO - The POST of one robot command: lib/robotCommandPost.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// One POST of a robot command answered as a typed result, and the table move sent as the jogs of a server that has no
// table command. Moved out of the provider unchanged; what it needs from the provider is passed in.
// =============================================================================
import { makeClient, serverClient, settle } from './serverClient';
import { authFetch } from './session';
import { type CommandResult, interpretCommandResponse, networkFailure } from './commandResult';
import { isNumberedCommand } from './commandSequence';
import { getControllerId } from './controllerSession';
import { activeMotionRequest, setMotionAnnounced } from './motionRequest';
import { revisionOf, robotRevisions } from './revisions';
import { tableAsJogs } from './tableMove';

/** The commands that start or continue a movement. */
const MOTION = new Set(['jog', 'table', 'joints', 'play', 'home', 'reset']);

/** Whether sending this command moves a robot: a movement asked for some time ago must not start by itself. */
export function startsMotion(command: string, params?: Record<string, unknown>): boolean {
  return MOTION.has(command) || (command === 'pause' && params?.paused === false);
}

/** How long a STOP or a pause waits for an answer before it counts as not delivered, and the wait before its one repeat. */
export const STOP_TIMEOUT_MS = 3000;
export const STOP_RETRY_DELAY_MS = 250;

/** Whether this command only halts a movement: it is bounded in time and repeated once when nobody answers. */
export function haltsMotion(command: string, params?: Record<string, unknown>): boolean {
  return command === 'stop' || (command === 'pause' && params?.paused === true);
}

export interface CommandPostDeps {
  /** Renews the access token once; true when a new one is held. */
  attemptTokenRefresh: () => Promise<boolean>;
  /** The counter of this window for the numbered motion commands. */
  commandSequence: { next: () => number };
}

export type PostRobotCommand = (id: number, command: string, params?: Record<string, unknown>) => Promise<CommandResult>;

/**
 * One POST of a robot command, answered as a typed result. A 401 means the access token ran out: it is refreshed
 * once. A STOP, a pause or a setting is then sent again, so an expired session does not make a STOP vanish. A
 * movement is not: the person is told it was not sent and decides whether to press again.
 */
export async function postRobotCommand(
  deps: CommandPostDeps,
  id: number,
  command: string,
  params?: Record<string, unknown>,
): Promise<CommandResult> {
  const send = async (): Promise<CommandResult> => {
    // The revision this window last saw of the robot goes along as If-Match (never for STOP): when the robot changed
    // in between, the server answers 412 instead of overwriting what someone else did.
    const ticket = robotRevisions.begin(id, command);
    const headers: { 'If-Match'?: string } = {};
    if (ticket.ifMatch) headers['If-Match'] = ticket.ifMatch;
    const limit = haltsMotion(command, params) ? new AbortController() : null;
    const timer = limit ? setTimeout(() => limit.abort(), STOP_TIMEOUT_MS) : undefined;
    const client = limit ? makeClient((url, init) => authFetch(url, { ...init, signal: limit.signal })) : serverClient;
    try {
      // the status and the body of a refusal come back with the answer, so a 412 or a 403 reads as it did
      const seq = isNumberedCommand(command) ? { seq: deps.commandSequence.next() } : {};
      // The motion request of version 2.0 when it is on here and the server announces it (lib/motionRequest.ts); its body is closed, so the controller goes in a header.
      const motion = activeMotionRequest(command, params);
      const { status, data: body } = await settle(() => (motion
        ? serverClient.postRobotByIdMotion({ path: { id }, headers: { ...headers, 'X-Controller-Id': getControllerId() }, body: { ...motion, ...seq } })
        : client.postRobotByIdCommand({ path: { id }, headers, body: { command, params, controllerId: getControllerId(), ...seq } })));
      // Switched off on the server in the meantime: nothing moved, and the next command goes out in version 1.
      if (motion && (body as { code?: unknown } | null)?.code === 'motion-v2-disabled') setMotionAnnounced('no');
      robotRevisions.finish(id, ticket.seq, revisionOf(body));
      return interpretCommandResponse(status, status < 300, body);
    } catch (error) {
      robotRevisions.finish(id, ticket.seq, null);
      return networkFailure(error instanceof Error ? error.message : undefined);
    } finally {
      clearTimeout(timer);
    }
  };
  let result = await send();
  if (!result.ok && result.code === 'network' && haltsMotion(command, params)) {
    await new Promise<void>((resolve) => setTimeout(resolve, STOP_RETRY_DELAY_MS));
    result = await send();
  }
  if (!result.ok && result.code === 'session_expired' && (await deps.attemptTokenRefresh())) {
    result = startsMotion(command, params) ? { ...result, code: 'session_renewed' } : await send();
  }
  return result;
}

/** The table move as the jogs of a server that has no table command (the first failing answer is the result). */
export async function tableThroughJogs(post: PostRobotCommand, id: number, params: Record<string, unknown>): Promise<CommandResult> {
  let last: CommandResult = { ok: true, status: 200, code: null, detail: null, serverCode: null, warnings: [] };
  for (const jog of tableAsJogs(params)) {
    last = await post(id, 'jog', jog);
    if (!last.ok) return last;
  }
  return last;
}
