import { clamp } from '../utils.js';

export const GRAPH = {
  BAR: 6, // šířka sloupce
  ZERO: 3, // odsazení nuly od vnější hrany slideru
  TIP: 4, // kolik z konce sloupce musí být vidět nad popiskem, který ho překrývá, a mezera mezi koncem a svislicí
  LINE: 14, // mezera mezi koncem sloupce a vodorovnou čárou nebo popiskem bodu, vejde se do ní viditelný kus svislice
  COVER: 200, // cena popisků, které by zakryly celý graf, v pixelech výšky
  AUTO: [40, 56, 72, 88, 104], // výšky bez omezení; s viditelnými špičkami se vybírá, při které popisky zaberou nejméně
  LAYER: 20, // výška jednořádkové vrstvy popisků, použije se místo prázdných vrstev a těch, které na straně grafu chybí
  SEARCH: 24, // kolik hodin zpět se hledá začátek průběhu
  LOW: 16, // nejmenší výška, na kterou ho stlačí pevná výška karty
};

/**
 * Úseky mezi změnami aktuální hodnoty (from → to) a průměrná kladná a záporná intenzita během každého z nich.
 * Doba před začátkem průběhu (since) se nepočítá, ani ta s nulovou nebo neznámou intenzitou, protože se v ní průběh
 * neposouvá.
 */
export const graphSegments = (current, intensity, since, now) => {
  // neznámá hodnota úsek nedělí, pokud se po ní vrátí ta samá
  const steps = current.filter((e) => e.v !== null).filter((e, i, all) => e.v !== all[i - 1]?.v);
  const segments = steps.map(({ t, v }, i) => ({
    t: Math.max(t, since),
    end: steps[i + 1]?.t ?? now,
    from: v,
    to: steps[i + 1]?.v ?? v,
  }));
  let j = 0;
  return segments
    .filter(({ t, end }) => end > t)
    .map((segment) => {
      const { t, end } = segment;
      let [pos, neg, time] = [0, 0, 0];
      while (j < intensity.length - 1 && intensity[j + 1].t <= t) j++;
      for (let k = j; k < intensity.length && intensity[k].t < end; k++) {
        const value = intensity[k].v;
        const dt = Math.min(end, intensity[k + 1]?.t ?? end) - Math.max(t, intensity[k].t);
        if (!value || dt <= 0) continue;
        time += dt;
        if (value > 0) pos += value * dt;
        else neg -= value * dt;
      }
      return { ...segment, pos: time ? pos / time : 0, neg: time ? neg / time : 0 };
    });
};

/** Výšky sloupců jako podíl z nejvyššího (max), obě strany ve stejném měřítku; null = není co kreslit. */
const scaleColumns = (columns, l, r) => {
  const top = {
    above: Math.max(0, ...columns.map((c) => c.above)),
    below: Math.max(0, ...columns.map((c) => c.below)),
  };
  const max = Math.max(top.above, top.below);
  if (!max) return null;
  columns.forEach((c) => {
    c.above /= max;
    c.below /= max;
  });
  return { columns, left: l, right: r, above: top.above / max, below: top.below / max, max };
};

/**
 * Sloupce podle hodnoty slideru, mezi startem a aktuální hodnotou, rozměry v pixelech od startu. Když některým místem
 * prošla víckrát, sloupec je průměr všech průchodů a jeho čas (from až to) je z toho posledního.
 */
export const valueColumns = (segments, start, current, { toX, pitch, gap }) => {
  const [xs, xc] = [toX(start), toX(current)];
  const len = Math.abs(xc - xs);
  if (len < 2) return null;
  const at = (v) => ((v - start) / (current - start)) * len;
  const count = Math.max(1, Math.ceil((len - 2) / pitch)); // zbytek užší než 2 px se nekreslí
  const sums = Array.from({ length: count }, () => ({ pos: 0, neg: 0, posW: 0, negW: 0 }));
  const add = (s, seg, weight) =>
    ['pos', 'neg']
      .filter((k) => seg[k])
      .forEach((k) => {
        s[k] += seg[k] * weight;
        s[`${k}W`] += weight;
      });
  segments.forEach((seg) => {
    const [a, b] = [at(seg.from), at(seg.to)].sort((x, y) => x - y);
    for (let k = Math.max(0, Math.floor(a / pitch)); k < count && k * pitch < b; k++) {
      const part = Math.min(b, (k + 1) * pitch) - Math.max(a, k * pitch);
      if (part <= 0) continue;
      add(sums[k], seg, part);
      // během úseku se hodnota posouvá rovnoměrně
      const times = [Math.max(a, k * pitch), Math.min(b, (k + 1) * pitch)]
        .map((x) => seg.t + ((seg.end - seg.t) * Math.abs(x - at(seg.from))) / (b - a))
        .sort((x, y) => x - y);
      if (!(times[0] - sums[k].to < 1)) sums[k].from = times[0];
      sums[k].to = times[1];
    }
  });
  // hodnota se od poslední změny nepohnula: ukáže se, jen když sloupec ještě nic nemá
  const last = segments[segments.length - 1];
  const tail = last && sums[clamp(Math.floor(at(last.from) / pitch), 0, count - 1)];
  if (tail && !tail.posW && !tail.negW) {
    add(tail, last, 1);
    Object.assign(tail, { from: last.t, to: last.end });
  }

  const dir = Math.sign(xc - xs);
  const columns = sums.map((s, k) => {
    const ends = [xs + dir * k * pitch, xs + dir * Math.min(len, (k + 1) * pitch - gap)];
    return {
      left: Math.min(...ends),
      right: Math.max(...ends),
      above: s.posW ? s.pos / s.posW : 0,
      below: s.negW ? s.neg / s.negW : 0,
      from: s.from,
      to: s.to,
    };
  });
  if (dir < 0) columns.reverse();
  return scaleColumns(columns, Math.min(xs, xc), Math.max(xs, xc));
};

/**
 * Sloupce podle času from až until, čas from leží v bodě x a sekunda má scale pixelů. Hranice sloupců jsou násobky jejich
 * délky od času anchor. Výška je časový průměr, doba s nulovou intenzitou se tedy počítá.
 */
export const timeColumns = (intensity, { from, until, anchor, x, scale, pitch, gap }) => {
  const right = x + (until - from) * scale;
  if (!(right - x >= 2)) return null;
  const width = pitch / scale;
  const first = Math.floor((from - anchor) / width);
  const sums = Array.from({ length: Math.ceil((until - anchor) / width) - first }, () => ({ pos: 0, neg: 0, time: 0 }));
  intensity.forEach(({ t, v }, i) => {
    const [a, b] = [Math.max(from, t), Math.min(until, intensity[i + 1]?.t ?? until)];
    if (v === null || b <= a) return;
    for (let k = Math.floor((a - anchor) / width) - first; k < sums.length && anchor + (first + k) * width < b; k++) {
      const dt = Math.min(b, anchor + (first + k + 1) * width) - Math.max(a, anchor + (first + k) * width);
      if (dt <= 0 || !sums[k]) continue;
      sums[k].time += dt;
      sums[k][v > 0 ? 'pos' : 'neg'] += Math.abs(v) * dt;
    }
  });
  const at = (k) => x + (anchor + (first + k) * width - from) * scale;
  const columns = sums
    .map((s, k) => ({
      left: Math.max(x, at(k)),
      right: Math.min(right, at(k + 1) - gap),
      above: s.time ? s.pos / s.time : 0,
      below: s.time ? s.neg / s.time : 0,
      from: Math.max(from, anchor + (first + k) * width),
      to: Math.min(until, anchor + (first + k + 1) * width),
    }))
    .filter((c) => c.right - c.left >= 1);
  return scaleColumns(columns, x, right);
};
