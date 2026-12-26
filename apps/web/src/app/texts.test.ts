// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Словарь интерфейса (CHE-276, docs/design/texts.md): прежние варианты не возвращаются, подписи — на русском. */
const SRC = join(__dirname, '..');
const FILES = (readdirSync(SRC, { recursive: true }) as string[])
  .filter((f) => /\.tsx?$/.test(f) && !/\.test\.|(^|[\\/])test(ing)?[\\/.]/.test(f))
  .map((name) => ({
    name,
    code: readFileSync(join(SRC, name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, ''),
  }));

const found = (re: RegExp) => FILES.flatMap(({ name, code }) => [...code.matchAll(re)].map((m) => `${name}: ${m[0]}`));

describe('тексты интерфейса', () => {
  it.each([
    ['Задача дня', /ежедневн(ая|ую|ой) задач[а-я]+/gi],
    ['Подарок дня', /ежедневн[а-я]+ бонус[а-я]*/gi],
    ['аватар', /аватарк[а-я]+/gi],
    ['ИИ', /компьютер (играет|думает)|(^|[^а-яё])бот(а|ом)?(?![а-яё])/gi],
    ['без лимита', /без часов/gi],
    ['Реакции', /эмоци[а-я]+/gi],
    ['обращение на «вы»', /(?<![а-яё])(ты|тебя|твой|выбери|найди|забери|заходи|получай|победи|сыграй|поставь|походи)(?![а-яё])/gi],
  ])('«%s»: другого слова нет', (_, re) => {
    expect(found(re)).toEqual([]);
  });

  it('подсказки и названия для озвучивания — не на английском', () => {
    const attrs = found(/\b(?:aria-label|title|alt|placeholder|label)="[^"]*[A-Za-z]{2}[^"]*"/g);
    expect(attrs.filter((a) => !/[а-яё]/i.test(a.slice(a.indexOf('="'))) && !/"(Google|Telegram|WhatsApp)"/.test(a))).toEqual([]);
  });
});
