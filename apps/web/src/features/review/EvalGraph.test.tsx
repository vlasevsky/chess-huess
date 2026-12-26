import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { EvalGraph, formatGraphEval } from './parts';

describe('CHE-289: график разбора — подписи, оценка и клавиатура', () => {
  it('formatGraphEval отличает перевес белых, чёрных, мат, равенство и пропуск оценки', () => {
    expect(formatGraphEval({ type: 'cp', value: 145 })).toEqual({ side: 'w', text: 'Белые +1.4', short: '+1.4' });
    expect(formatGraphEval({ type: 'cp', value: -230 })).toEqual({ side: 'b', text: 'Чёрные −2.3', short: '−2.3' });
    expect(formatGraphEval({ type: 'cp', value: 0 })).toEqual({ side: 'even', text: 'Равенство 0.0', short: '0.0' });
    expect(formatGraphEval({ type: 'mate', value: 2 })).toEqual({ side: 'w', text: 'Мат белых в 2', short: 'М2' });
    expect(formatGraphEval({ type: 'mate', value: -3 })).toEqual({ side: 'b', text: 'Мат чёрных в 3', short: 'М3' });
    expect(formatGraphEval(null)).toEqual({ side: 'none', text: 'Нет оценки', short: '—' });
  });

  it('показывает подписи сторон, нулевую линию, выбранный ход и реагирует на стрелки / Home / End', () => {
    const onPick = vi.fn();
    render(
      <EvalGraph
        curve={[50, 55, 42, 70, 100]}
        dots={[]}
        cur={2}
        currentMoveLabel="1… e5"
        currentEval={{ type: 'cp', value: -120 }}
        onPick={onPick}
      />,
    );

    expect(screen.getByTestId('rv-graph-readout')).toHaveTextContent('1… e5');
    expect(screen.getByTestId('rv-graph-readout')).toHaveTextContent('Чёрные −1.2');
    expect(screen.getByText('Белые')).toBeInTheDocument();
    expect(screen.getByText('Чёрные')).toBeInTheDocument();
    expect(screen.getByText('0.0')).toBeInTheDocument();

    const slider = screen.getByRole('slider', { name: 'График перелома партии' });
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(onPick).toHaveBeenLastCalledWith(3);
    fireEvent.keyDown(slider, { key: 'ArrowLeft' });
    expect(onPick).toHaveBeenLastCalledWith(1);
    fireEvent.keyDown(slider, { key: 'Home' });
    expect(onPick).toHaveBeenLastCalledWith(0);
    fireEvent.keyDown(slider, { key: 'End' });
    expect(onPick).toHaveBeenLastCalledWith(4);
  });
});
