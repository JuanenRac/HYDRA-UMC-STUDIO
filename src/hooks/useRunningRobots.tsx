// =============================================================================
// HYDRA-UMC STUDIO - hooks/useRunningRobots.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
//
// The robots that are playing a path right now. Anything that stops the server (restart, update, install) is refused while there is one:
// with the server down, the STOP on the screen has nobody to reach.
// =============================================================================
import { useContext } from 'react';
import { useTranslation } from 'react-i18next';
import { FleetContext } from '../storeContexts';

export function useRunningRobots(): string[] {
  const fleet = useContext(FleetContext);
  return (fleet?.robots ?? []).filter(robot => robot.playbackState?.isPlaying).map(robot => robot.name);
}

export function RunningRobotsWarning({ names }: { names: string[] }) {
  const { t } = useTranslation();
  if (names.length === 0) return null;
  return <p role="alert" data-testid="running-robots" className="text-xs font-bold text-rose-400">{t('common.robots_running', { names: names.join(', ') })}</p>;
}
