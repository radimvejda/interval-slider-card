import { isNum } from '../utils.js';

/** Nové záznamy historie připojí k dosavadním a zahodí ty starší než since, kromě posledního (stav na začátku). */
export const mergeHistory = (old, added, since) => {
  let list = [...old, ...added];
  if (old.length && added.length && added[0].t <= old[old.length - 1].t) {
    list = [...new Map(list.map((e) => [e.t, e])).values()].sort((a, b) => a.t - b.t);
  }
  const first = list.findIndex((e) => e.t > since);
  return list.slice(Math.max(0, (first < 0 ? list.length : first) - 1));
};

/** Poslední záznam historie do času t; undefined = historie tak daleko nesahá. */
export const recordAt = (list, t) => {
  let [a, b] = [0, list.length];
  while (a < b) {
    const m = (a + b) >> 1;
    if (list[m].t <= t) a = m + 1;
    else b = m;
  }
  return list[a - 1];
};

/**
 * Začátek průběhu z historie: konec doby, kdy byla hodnota naposledy na startu (nebo za ním). Když už tehdy běžela
 * intenzita, patří k průběhu i ona, proto se začátek posune na chvíli, kdy naskočila. Intenzita s opačným znaménkem
 * hodnotu na start teprve přivedla, k průběhu nepatří. S pauses se nulová a neznámá intenzita bere jako přestávka
 * průběhu, ne jako jeho začátek.
 */
export const sessionStart = (current, intensity, start, value, tolerance, pauses = false) => {
  const known = current.filter((e) => e.v !== null);
  if (!known.length) return null;
  const dir = Math.sign(value - start) || 1;
  const atStart = (e) => dir * (e.v - start) <= tolerance;
  let i = known.length - 1;
  while (i >= 0 && !atStart(known[i])) i--;
  if (i < 0) return known[0].t;
  const left = known[i + 1]?.t ?? Infinity;
  while (i > 0 && known[i - 1].v === known[i].v) i--;
  let k = intensity.length - 1;
  while (k >= 0 && intensity[k].t >= left) k--;
  while (pauses && k > 0 && !intensity[k].v) k--;
  if (!intensity[k]?.v) return known.find((e) => e.t >= left)?.t ?? null;
  const sign = Math.sign(intensity[k].v);
  const belongs = ({ v }) => (v ? Math.sign(v) === sign : pauses);
  while (k > 0 && belongs(intensity[k - 1])) k--;
  return Math.max(known[i].t, intensity[k].t);
};

/**
 * Čas (v sekundách) ze stavu entity nebo výsledku šablony: datum a čas, unixový čas, samotný čas dne nebo doba. Doba
 * (číslo nebo h:mm s jednotkou času) se počítá od poslední změny, dir -1 = uplynulá, 1 = zbývající. U času dne se vezme
 * u začátku poslední výskyt před near, u konce první po něm.
 */
const TIME_UNITS = { ms: 0.001, s: 1, min: 60, h: 3600, d: 86400 };

export const toTime = (raw, { unit, changed, dir, near }) => {
  const clock = /^(\d+):(\d\d)(?::(\d\d))?$/.exec(String(raw).trim());
  const seconds = clock && clock[1] * 3600 + clock[2] * 60 + Number(clock[3] || 0);
  if (unit in TIME_UNITS && (clock || isNum(raw))) return changed + dir * (clock ? seconds : raw * TIME_UNITS[unit]);
  if (isNum(raw)) return raw >= 1e12 ? raw / 1000 : raw >= 1e9 ? Number(raw) : null;
  if (clock) {
    const day = new Date(near * 1000).setHours(0, 0, 0, 0) / 1000;
    return [-1, 0, 1]
      .map((n) => day + n * 86400 + seconds)
      .filter((x) => dir * (x - near) >= 0)
      .sort((a, b) => dir * (a - b))[0];
  }
  const parsed = Date.parse(raw) / 1000;
  return Number.isNaN(parsed) ? null : parsed;
};
