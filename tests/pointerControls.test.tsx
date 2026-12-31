// =============================================================================
// HYDRA-UMC STUDIO - Tests: the knob and the slider that move a robot
// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0 - see LICENSE
// =============================================================================

// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FuturisticSlider } from '../src/components/FuturisticSlider';
import { RotaryKnob } from '../src/components/RotaryKnob';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

afterEach(cleanup);

// A 200 px wide track from 0, and a 100 px dial centred on (50, 50).
function mount(control: 'slider' | 'knob', onChange: (v: number) => void, maxStep?: number) {
  const Control = control === 'slider' ? FuturisticSlider : RotaryKnob;
  const element = render(<Control min={-100} max={100} value={0} onChange={onChange} maxStep={maxStep} />)
    .container.firstElementChild as HTMLElement;
  const width = control === 'slider' ? 200 : 100;
  element.getBoundingClientRect = () => ({ left: 0, top: 0, width, height: 100 }) as DOMRect;
  return element;
}

describe.each(['slider', 'knob'] as const)('%s', (control) => {
  // Right of the dial's centre, and near the right end of the track.
  const press = { pointerId: 1, clientX: 180, clientY: 50 };
  const further = { pointerId: 1, clientX: 184, clientY: 70 };

  it('sends nothing on press when it moves a robot, then adds the drag to the current value', () => {
    const onChange = vi.fn();
    const element = mount(control, onChange, 20);
    fireEvent.pointerDown(element, press);
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.pointerMove(window, further);
    expect(onChange).toHaveBeenCalledTimes(1);
    const sent = onChange.mock.calls[0][0] as number;
    expect(sent).toBeGreaterThan(0);
    expect(sent).toBeLessThanOrEqual(20);
  });

  it('never changes the value by more than the limit in one movement', () => {
    const onChange = vi.fn();
    const element = mount(control, onChange, 20);
    fireEvent.pointerDown(element, { pointerId: 1, clientX: 50, clientY: 0 });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 100, clientY: 100 });
    expect(Math.abs(onChange.mock.calls[0][0] as number)).toBeLessThanOrEqual(20);
  });

  it('goes where the pointer is when no limit is given', () => {
    const onChange = vi.fn();
    const element = mount(control, onChange);
    fireEvent.pointerDown(element, press);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('ignores another pointer', () => {
    const onChange = vi.fn();
    const element = mount(control, onChange, 20);
    fireEvent.pointerDown(element, press);
    fireEvent.pointerMove(window, { ...further, pointerId: 2 });
    fireEvent.pointerUp(window, { pointerId: 2 });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.pointerMove(window, further);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['release', () => fireEvent.pointerUp(window, { pointerId: 1 })],
    ['cancel', () => fireEvent.pointerCancel(window, { pointerId: 1 })],
    ['window blur', () => fireEvent.blur(window)],
  ])('stops following after %s', (_name, end) => {
    const onChange = vi.fn();
    const element = mount(control, onChange, 20);
    fireEvent.pointerDown(element, press);
    end();
    fireEvent.pointerMove(window, further);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('stops following when the pointer capture is lost', () => {
    const onChange = vi.fn();
    const element = mount(control, onChange, 20);
    fireEvent.pointerDown(element, press);
    fireEvent(element, Object.assign(new Event('lostpointercapture'), { pointerId: 1 }));
    fireEvent.pointerMove(window, further);
    expect(onChange).not.toHaveBeenCalled();
  });
});
