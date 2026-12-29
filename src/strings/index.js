import { cs } from './cs.js';
import { en } from './en.js';

const STRINGS = { en, cs };

export const stringsFor = (language) => STRINGS[String(language).split('-')[0]] || STRINGS.en;

// interval v hlášeních; číslo by neodpovídalo pořadí v editoru
export const intervalName = (i) => `Interval ${i?.from ?? '?'} → ${i?.to ?? '?'}`;

/** Nálezy z kontroly konfigurace jako text; where = místo v konfiguraci, prázdné = celá karta. */
export const describe = (t, findings) =>
  findings.map(({ where, text, args }) => `${where || t.card}: ${t[text](...args)}`).join('; ');
