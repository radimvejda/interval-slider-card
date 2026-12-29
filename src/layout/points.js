import { TEXT_GAP, bounds, collide, feasible, placeBlock } from './geometry.js';

/** Body, které se vždy ukážou; min a max jim ustoupí. */
export const PRIORITY = ['start', 'current', 'target'];

/**
 * Odsune sousední popisky od sebe tak, aby se nepřekrývaly (mezera spacing) a součet čtverců posunů ze
 * středů byl nejmenší. Je to izotonická regrese (PAVA): každý popisek se posune jen o nutné minimum,
 * prostřední zůstane uprostřed a krajní se vysunou do stran. Popisky jsou seřazené podle polohy.
 */
const spread = (ctx, pri) => {
  if (pri.length < 2) return;
  const s = [0];
  pri.slice(1).forEach((b, i) => s.push(s[i] + (pri[i].width + b.width) / 2 + ctx.spacing));
  const merged = [];
  pri.forEach((b, i) => {
    merged.push({ sum: b.center - s[i], n: 1, from: i, to: i });
    for (let m = merged.length; m > 1; m = merged.length) {
      const [p1, p2] = [merged[m - 2], merged[m - 1]];
      if (p1.sum / p1.n <= p2.sum / p2.n) break;
      merged.splice(m - 2, 2, { sum: p1.sum + p2.sum, n: p1.n + p2.n, from: p1.from, to: p2.to });
    }
  });
  merged.forEach((m) => {
    for (let i = m.from; i <= m.to; i++) pri[i].center = m.sum / m.n + s[i];
  });
  // řetěz nesmí přesáhnout okraje karty
  const first = pri[0];
  const last = pri[pri.length - 1];
  const shift =
    first.center - first.width / 2 < 0
      ? -(first.center - first.width / 2)
      : Math.min(0, ctx.width - (last.center + last.width / 2));
  pri.forEach((b) => {
    b.center += shift;
  });
};

/** Kolikrát musí být popisek delší než jeho soused, aby se kvůli němu zkrátil. */
const LONG = 1.5;

/**
 * Odsune popisky od sebe a hlídá, aby dlouhý popisek nevytlačil souseda mimo jeho svislici: místo toho se
 * zkrátí. Nejvýš o vzdálenost obou bodů (popisky bodů u sebe se tedy jen odsouvají), nejvýš na polovinu a vždy
 * zůstane aspoň LONG x širší než vytlačený soused (podobně dlouhé popisky se nezkracují).
 */
const separate = (ctx, pri) => {
  spread(ctx, pri);
  // zkrácení posune souseda jen o část své délky (zbytek si rozdělí ostatní), proto po krocích
  for (let step = 0; step < 30; step++) {
    let cut = null;
    pri.forEach((b, i) => {
      const over = Math.abs(b.center - b.anchor) - (b.width / 2 - ctx.overhang);
      if (over < 0.5) return;
      const dir = b.center > b.anchor ? -1 : 1; // strana, ze které je popisek vytlačený
      for (let j = i + dir; pri[j]; j += dir) {
        const near = pri[j - dir];
        const o = pri[j];
        if (Math.abs(near.center - o.center) - (near.width + o.width) / 2 > ctx.spacing + 0.5) break; // dál už se nedotýkají
        const by = Math.min(
          over,
          o.width - Math.max(LONG * b.width, o.fullWidth / 2, o.fullWidth - Math.abs(o.anchor - b.anchor)),
        );
        if (by >= 0.5 && (!cut || o.width > cut.o.width)) cut = { o, by };
      }
    });
    if (!cut) return;
    cut.o.width -= cut.by;
    cut.o.cutWidth = cut.o.width;
    pri.forEach((b) => placeBlock(ctx, b));
    spread(ctx, pri);
  }
};

/**
 * Kolize bodů na jedné straně. Body start, current a target (priorita) se vždy ukážou a plynule se
 * odsouvají od sebe, každý jen tolik, kolik je třeba; příliš dlouhý se přitom zkrátí. Min a max
 * se nejdřív zkrátí na zbývající místo a když je ho málo, skryjí. Vrací skryté body.
 */
export const resolvePoints = (ctx, points) => {
  const { minWidth } = ctx;
  const hidden = new Set();
  const squeeze = (p, q) => {
    const [pl, pr] = bounds(p);
    const [ql, qr] = bounds(q);
    const toLeft = p.anchor <= q.anchor;
    const avail = toLeft ? ql - 4 - pl : pr - qr - 4;
    const left = toLeft ? pl : pr - avail;
    if (avail < minWidth || p.anchor < left + 4 || p.anchor > left + avail - 4) return false;
    p.cutWidth = avail;
    p.width = avail;
    p.center = toLeft ? pl + p.width / 2 : pr - p.width / 2;
    return true;
  };
  for (const side of ['above', 'below']) {
    const on = points.filter((p) => p.side === side);
    const pri = on.filter((p) => PRIORITY.includes(p.key)).sort((a, b) => a.anchor - b.anchor);
    separate(ctx, pri);
    for (const p of on.filter((o) => !PRIORITY.includes(o.key))) {
      for (const q of pri) {
        if (collide(p, q) && !squeeze(p, q)) {
          hidden.add(p);
          break;
        }
      }
    }
  }
  return hidden;
};

/**
 * Body uhnou do stran intervalům s určenou první vrstvou: v nejširší mezeře mezi popisky bodů se sousedé odsunou jen
 * o tolik, kolik popisku intervalu chybí. Svislice bodu přitom zůstane pod jeho popiskem. Nejdřív dostane každý interval
 * místo aspoň na zkrácený popisek, potom od nejužšího na celý; co už některý má, mu další nevezme.
 */
export const makeRoom = (ctx, points, intervals) => {
  const first = intervals.filter((b) => b.layer === 1).sort((a, b) => a.x2 - a.x1 - (b.x2 - b.x1));
  const edge = 2 + TEXT_GAP;
  const lowest = new Map(); // kam nejdál doleva smí levá hrana bodu kvůli místu intervalu před ním
  const highest = new Map(); // totéž pro pravou hranu a interval za ním
  for (const [b, width] of [
    ...first.map((o) => [o, Math.min(o.width, ctx.minWidth)]),
    ...first.map((o) => [o, o.width]),
  ]) {
    const on = points.filter((p) => p.side === b.side).sort((x, y) => x.center - y.center);
    const [from, to] = b.fits
      ? [b.x1 + ctx.edgePad, b.x2 - ctx.edgePad]
      : [b.x2 - ctx.edgePad - b.width, b.x1 + ctx.edgePad + b.width];
    const start = (p) => Math.max(from, p ? bounds(p)[1] + edge : from);
    const end = (q) => Math.min(to, q ? bounds(q)[0] - edge : to);
    const slots = [null, ...on]
      .map((p, i) => {
        const q = on[i];
        const [l, e] = [start(p), end(q)];
        if (Math.min(e, b.x2) <= Math.max(l, b.x1) - 2 * ctx.overhang - TEXT_GAP) return null;
        const [before, after] = [on[i - 2], on[i + 1]];
        const left =
          p && l > from
            ? Math.max(
                0,
                bounds(p)[0] -
                  Math.max(
                    feasible(ctx, p, p.anchor)[0],
                    before ? bounds(before)[1] + ctx.spacing : 0,
                    lowest.get(p)?.() ?? 0,
                  ),
              )
            : 0;
        const right =
          q && e < to
            ? Math.max(
                0,
                Math.min(
                  feasible(ctx, q, q.anchor)[1] + q.width,
                  after ? bounds(after)[0] - ctx.spacing : ctx.width,
                  highest.get(q)?.() ?? ctx.width,
                ) - bounds(q)[1],
              )
            : 0;
        return { p, q, left, right, need: Math.max(0, width - (e - l)), room: Math.min(width, e - l + left + right) };
      })
      .filter(Boolean);
    if (!slots.length) continue;
    const { p, q, left, right, need, room } = slots.reduce((x, y) =>
      y.room > x.room || (y.room === x.room && y.need < x.need) ? y : x,
    );
    const byLeft = Math.min(left, Math.max(need / 2, need - right));
    if (p) {
      p.center -= byLeft;
      highest.set(p, () => end(q) - room - edge);
    }
    if (q) {
      q.center += Math.min(right, need - byLeft);
      lowest.set(q, () => start(p) + room + edge);
    }
  }
};
