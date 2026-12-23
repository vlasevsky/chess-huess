const plural = new Intl.PluralRules('ru');
const BRAINS: Partial<Record<Intl.LDMLPluralRule, string>> = { one: 'мозг', few: 'мозга' };

/** «1 мозг», «3 мозга», «10 мозгов». */
export const brainsText = (n: number) => `${n}\u00a0${BRAINS[plural.select(n)] ?? 'мозгов'}`;
