import { describe, expect, it } from 'vitest';
import { formatSan } from './notation';

describe('formatSan (CHE-87)', () => {
  it('переводит фигуры и превращения в значки по умолчанию', () => {
    expect(formatSan('Nf3')).toBe('♘f3');
    expect(formatSan('Qxf7#')).toBe('♕xf7#');
    expect(formatSan('Bxc6+')).toBe('♗xc6+');
    expect(formatSan('Rfe1')).toBe('♖fe1');
    expect(formatSan('Kd2')).toBe('♔d2');
    expect(formatSan('e8=Q+')).toBe('e8=♕+');
    expect(formatSan('e4')).toBe('e4');
    expect(formatSan('O-O-O')).toBe('O-O-O');
  });

  it('поддерживает режим русских букв (Кf3)', () => {
    expect(formatSan('Nf3', 'ru')).toBe('Кf3');
    expect(formatSan('Qxf7#', 'ru')).toBe('Фxf7#');
    expect(formatSan('Kd2', 'ru')).toBe('Крd2');
    expect(formatSan('e8=Q', 'ru')).toBe('e8=Ф');
  });
});
