import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { metadata as aiMeta } from './ai/page';
import { metadata as localMeta } from './local/page';
import { metadata as playMeta } from './play/page';
import { metadata as inviteMeta } from './play/[id]/page';

describe('Метаданные и фавикон (CHE-114)', () => {
  it('у всех игровых страниц задан title', () => {
    expect(aiMeta.title).toBe('Против ИИ');
    expect(localMeta.title).toBe('Вдвоём на одном экране');
    expect(playMeta.title).toBe('С другом по ссылке');
    expect(inviteMeta.title).toBe('Приглашение на партию');
  });

  it('у ссылки-приглашения /play/[id] есть OpenGraph-превью', () => {
    expect(inviteMeta.openGraph).toMatchObject({
      title: expect.stringContaining('Chess-Huess'),
      description: expect.any(String),
    });
  });

  it('фавикон icon.svg существует и содержит валидный SVG', () => {
    const svg = readFileSync(join(import.meta.dirname, 'icon.svg'), 'utf8');
    expect(svg).toContain('<svg');
    expect(svg).toContain('#C9A45A');
  });
});
