import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Clock } from './Match';

const show = (ms: number, running: boolean, active = running) => {
  const { container } = render(<Clock ms={ms} running={running} active={active} label="Часы" />);
  return { timer: screen.getByRole('timer', { name: 'Часы' }), mood: container.querySelector('.clock-mon')?.getAttribute('data-mood') };
};

describe('часы партии (CHE-158)', () => {
  it('стоят: монстрик спит, без акцента', () => {
    const { timer, mood } = show(300_000, false);
    expect(timer).toHaveTextContent(/^5:00$/);
    expect(timer).not.toHaveClass('run');
    expect(mood).toBe('asleep');
  });

  it('идут: акцент, монстрик проснулся', () => {
    const { timer, mood } = show(200_000, true);
    expect(timer).toHaveClass('run');
    expect(mood).toBe('awake');
  });

  it('ровно 30 с — ещё обычные', () => {
    expect(show(30_000, true).timer).toHaveClass('run');
  });

  it('меньше 30 с на своём ходу — пульс, но ещё не последние секунды', () => {
    const { timer, mood } = show(29_900, true);
    expect(timer).toHaveClass('low', 'pulse');
    expect(timer).not.toHaveClass('run');
    expect(timer).not.toHaveClass('crit');
    expect(mood).toBe('scared');
  });

  it('меньше 10 с: сплошной красный только на своём ходу', () => {
    expect(show(9_400, true).timer).toHaveClass('low', 'pulse', 'crit');
  });

  it('меньше 10 с у ждущего — без пульса', () => {
    const { timer } = show(9_400, false);
    expect(timer).toHaveClass('low');
    expect(timer).not.toHaveClass('pulse');
    expect(timer).not.toHaveClass('crit');
  });

  it('время вышло: 0.0 и глаза крестиками', () => {
    const { timer, mood } = show(0, false);
    expect(timer).toHaveTextContent(/^0\.0$/);
    expect(mood).toBe('out');
  });
});
