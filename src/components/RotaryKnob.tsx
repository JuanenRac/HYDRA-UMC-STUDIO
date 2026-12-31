// =============================================================================
// HYDRA-UMC STUDIO - UI Control Component: RotaryKnob.tsx
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
// =============================================================================

import { useTranslation } from 'react-i18next';
import { usePointerDrag } from './usePointerDrag';
import React, { useEffect, useRef } from 'react';

interface RotaryKnobProps {
  min: number;
  max: number;
  value: number;
  onChange: (val: number) => void;
  size?: number;
  /** Snaps dragged values to the nearest multiple of this (relative to min) - e.g. the Robot module's own jogStep combobox. Undefined/0 keeps the old continuous, 1-decimal behavior. */
  step?: number;
  /** For controls that move a robot: pressing sends nothing, the drag adds to the current value and one
   * pointer event never changes it by more than this. Left out, the value goes where the pointer is. */
  maxStep?: number;
}

export function RotaryKnob({ min, max, value, onChange, size = 48, step, maxStep }: RotaryKnobProps) {
  const { t } = useTranslation();
  const knobRef = useRef<HTMLDivElement>(null);
  const startDrag = usePointerDrag();
  const onChangeRef = useRef(onChange);
  const minRef = useRef(min);
  const maxRef = useRef(max);
  const stepRef = useRef(step);
  useEffect(() => { onChangeRef.current = onChange; minRef.current = min; maxRef.current = max; stepRef.current = step; }, [onChange, min, max, step]);

  // Clamp value
  const clampedValue = Math.min(max, Math.max(min, value || 0));

  const valueToAngle = (v: number) => {
    const pct = (v - min) / (max - min);
    return -135 + (pct * 270);
  };

  // The pointer's angle on the dial, 0 at the top, clockwise positive.
  const pointerAngle = (e: React.PointerEvent | PointerEvent) => {
    const rect = knobRef.current?.getBoundingClientRect();
    if (!rect) return 0;
    const x = e.clientX - (rect.left + rect.width / 2);
    const y = e.clientY - (rect.top + rect.height / 2);
    const angle = Math.atan2(y, x) * (180 / Math.PI) + 90;
    return angle > 180 ? angle - 360 : angle;
  };

  const emit = (raw: number) => {
    let newVal = raw;
    if (stepRef.current) {
      newVal = minRef.current + Math.round((newVal - minRef.current) / stepRef.current) * stepRef.current;
      newVal = Math.min(maxRef.current, Math.max(minRef.current, newVal));
    }
    return Number(newVal.toFixed(2));
  };

  // Relative drag: `travel` is how far the pointer moved since the last event, in value units.
  const relativeDrag = (travelOf: (e: PointerEvent) => number) => {
    let target = clampedValue;
    let sent = clampedValue;
    return (e: PointerEvent) => {
      const limit = maxStep as number;
      const travel = Math.min(limit, Math.max(-limit, travelOf(e)));
      target = Math.min(maxRef.current, Math.max(minRef.current, target + travel));
      const next = emit(target);
      if (next === sent) return;
      sent = next;
      onChangeRef.current(next);
    };
  };

  const updateValueFromEvent = (e: React.PointerEvent | PointerEvent) => {
    const angle = Math.min(135, Math.max(-135, pointerAngle(e)));
    onChangeRef.current(emit(minRef.current + ((angle + 135) / 270) * (maxRef.current - minRef.current)));
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    if (maxStep === undefined) {
      updateValueFromEvent(e);
      startDrag(e, updateValueFromEvent);
      return;
    }
    let last = pointerAngle(e);
    startDrag(e, relativeDrag((move) => {
      const angle = pointerAngle(move);
      const turned = ((angle - last + 540) % 360) - 180;
      last = angle;
      return (turned / 270) * (maxRef.current - minRef.current);
    }));
  };

  const currentAngle = valueToAngle(clampedValue);

  return (
    <div 
      title={t('tips.knob_turn')}
        ref={knobRef}
      className="relative rounded-full cursor-pointer touch-none group flex-shrink-0"
      style={{ width: size, height: size }}
      onPointerDown={handlePointerDown}
    >
      {/* Outer rim */}
      <div className="absolute inset-0 rounded-full bg-slate-900 border border-slate-700 shadow-[inset_0_2px_4px_rgba(0,0,0,0.8),0_1px_2px_rgba(255,255,255,0.05)] group-hover:border-sky-500/30 transition-colors" />
      
      {/* Inner Metallic Knob */}
      <div 
        className="absolute inset-[10%] rounded-full bg-slate-800 flex items-center justify-center transition-transform duration-75"
        style={{ 
          transform: `rotate(${currentAngle}deg)`,
          backgroundImage: 'linear-gradient(135deg, rgba(255,255,255,0.15) 0%, rgba(0,0,0,0.2) 100%)',
          boxShadow: 'inset 0 1px 2px rgba(255,255,255,0.2), inset 0 -1px 2px rgba(0,0,0,0.5), 0 4px 6px rgba(0,0,0,0.7)'
        }}
      >
        {/* Indicator Line */}
        <div className="absolute top-[8%] w-[10%] h-[30%] rounded-full bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.9)]" />
        
        {/* Center indentation */}
        <div className="absolute inset-[30%] rounded-full bg-slate-900 shadow-[inset_0_2px_4px_rgba(0,0,0,0.8)] border border-slate-700/50" />
      </div>
    </div>
  );
}
