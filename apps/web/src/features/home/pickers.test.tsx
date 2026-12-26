import { fireEvent, render, screen } from '@testing-library/react';
import { AI_LEVEL_NAMES, AI_LEVELS, type AiLevel } from '@chess/contract';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { AI_LEVEL_NOTES } from '@/features/ai/texts';
import { LevelPicker } from './pickers';

function Harness({ initial = 1 }: { initial?: AiLevel }) {
  const [level, setLevel] = useState<AiLevel>(initial);
  return <LevelPicker level={level} onChange={setLevel} />;
}

describe('LevelPicker (CHE-280)', () => {
  it('показывает имя, «Уровень X из 5» из реальных данных и описание силы без непроверенного рейтинга', () => {
    for (const l of AI_LEVELS) {
      const { unmount } = render(<LevelPicker level={l} onChange={vi.fn()} />);
      expect(screen.getByTestId('ai-level-badge')).toHaveTextContent(`Уровень ${l} из ${AI_LEVELS.length}`);
      expect(screen.getByText(AI_LEVEL_NOTES[l])).toBeInTheDocument();
      // Никакого придуманного рейтинга (ELO 800/1200/2000).
      expect(document.body.textContent).not.toMatch(/\b\d{3,4}\b/);
      unmount();
    }
  });

  it('клик по портрету открывает всех 5 соперников с текущим выбором; закрытие без выбора сохраняет соперника', () => {
    render(<Harness initial={3} />);
    expect(screen.getByTestId('ai-level-badge')).toHaveTextContent('Уровень 3 из 5');

    fireEvent.click(screen.getByTestId('ai-portrait-btn'));
    const dialog = screen.getByTestId('ai-picker-modal');
    expect(dialog).toBeInTheDocument();

    for (const l of AI_LEVELS) {
      const opt = screen.getByTestId(`ai-option-${l}`);
      expect(opt).toHaveTextContent(AI_LEVEL_NAMES[l]);
      expect(opt).toHaveTextContent(`Уровень ${l} из 5`);
      expect(opt).toHaveAttribute('aria-checked', l === 3 ? 'true' : 'false');
    }

    // Закрытие по Escape сохраняет уровень 3.
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('ai-picker-modal')).toBeNull();
    expect(screen.getByTestId('ai-level-badge')).toHaveTextContent('Уровень 3 из 5');
  });

  it('выбор крайних уровней (1 и 5) из списка и стрелками работает и блокирует крайние стрелки', () => {
    render(<Harness initial={1} />);
    expect(screen.getByRole('button', { name: 'Предыдущий уровень' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Следующий уровень' })).toBeEnabled();

    fireEvent.click(screen.getByTestId('ai-portrait-btn'));
    fireEvent.click(screen.getByTestId('ai-option-5'));
    expect(screen.queryByTestId('ai-picker-modal')).toBeNull();
    expect(screen.getByTestId('ai-level-badge')).toHaveTextContent('Уровень 5 из 5');
    expect(screen.getByRole('button', { name: 'Следующий уровень' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Предыдущий уровень' })).toBeEnabled();

    // Навигация стрелками по списку в модалке.
    fireEvent.click(screen.getByTestId('ai-portrait-btn'));
    const opt5 = screen.getByTestId('ai-option-5');
    fireEvent.keyDown(opt5, { key: 'Home' });
    expect(document.activeElement).toBe(screen.getByTestId('ai-option-1'));
    fireEvent.click(screen.getByTestId('ai-option-1'));
    expect(screen.getByTestId('ai-level-badge')).toHaveTextContent('Уровень 1 из 5');
    expect(screen.getByRole('button', { name: 'Предыдущий уровень' })).toBeDisabled();
  });
});
