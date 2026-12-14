import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SceneFallback } from './SceneFallback';

describe('SceneFallback', () => {
  it('показывает статус загрузки', () => {
    render(<SceneFallback />);
    expect(screen.getByRole('status')).toHaveTextContent('Загрузка сцены');
  });
});
