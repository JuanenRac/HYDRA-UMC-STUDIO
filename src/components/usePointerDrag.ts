// =============================================================================
// HYDRA-UMC STUDIO - UI Control Hook: usePointerDrag.ts
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
// =============================================================================

import React, { useEffect, useRef } from 'react';

/**
 * Follows one pointer from press to release for the knob and the slider. A drag ends on every way a
 * pointer can be lost (release, cancel by the browser, lost capture, the window losing focus), and
 * other pointers are ignored, so a control that moves a robot never stays attached to the next touch.
 */
export function usePointerDrag() {
  const endRef = useRef<(() => void) | null>(null);
  useEffect(() => () => endRef.current?.(), []);

  return (event: React.PointerEvent, onMove: (e: PointerEvent) => void) => {
    endRef.current?.();
    const pointerId = event.pointerId;
    const target = event.currentTarget;
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      e.preventDefault();
      onMove(e);
    };
    const release = (e: Event) => {
      if ((e as PointerEvent).pointerId === pointerId) end();
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
      window.removeEventListener('blur', end);
      target.removeEventListener('lostpointercapture', release);
      endRef.current = null;
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    window.addEventListener('blur', end);
    target.addEventListener('lostpointercapture', release);
    target.setPointerCapture?.(pointerId);
    endRef.current = end;
  };
}
