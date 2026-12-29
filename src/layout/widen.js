import { GRAPH } from '../graph/columns.js';
import { TEXT_GAP } from './geometry.js';
import { clamp } from '../utils.js';

const EPS = 0.01;
const textOf = (b) => (b.kind === 'point' ? [b.left, b.right] : [b.textLeft, b.textRight]);

/**
 * Volné místo pro popisek intervalu b, když ostatní popisky zůstanou, kde jsou: [levá, pravá hrana]. from = vzdálenost
 * bližší hrany popisku od posuvníku. Co popisek překrývá už teď, mu nepřekáží.
 */
const roomFor = (ctx, plan, lane, b, mode, from) => {
  const { edgePad, spacing, wallLeft, wallRight } = ctx;
  const { graph, overlap } = ctx.graph;
  const [left, right] = textOf(b);
  let [lo, hi] = mode === 'online' ? [b.x1 + edgePad, b.x2 - edgePad] : [wallLeft, wallRight];
  const avoid = (l, r, gap) => {
    if (r <= left + 1) lo = Math.max(lo, r + gap);
    else if (l >= right - 1) hi = Math.min(hi, l - gap);
  };
  for (const o of lane) {
    if (o !== b) avoid(...textOf(o), mode !== 'online' && o.mode === 'lift' ? spacing : TEXT_GAP);
  }
  // konce sloupců grafu musí zůstat vidět
  for (const c of overlap === 'tips' && graph ? graph.columns : []) {
    const tip = GRAPH.ZERO + c[b.side] * plan.size;
    if (c[b.side] && tip > from - GRAPH.TIP && tip < from + b.height + GRAPH.TIP) avoid(c.left, c.right, 0);
  }
  return [Math.min(lo, left), Math.max(hi, right)];
};

/**
 * Rozšíří zkrácené popisky intervalů v hotovém rozložení, každý zvlášť do volného místa kolem něj. Vrstvy, výška ani ostatní
 * popisky se nemění. Popisek, kterému na čáře nestačí místo, se vysune nad ni, pokud se tam do výšky vrstvy vejde.
 * wishes = [{ b, full, named, bare }]: šířka celého popisku, nejmenší šířka i s názvy a šířka bez názvů.
 * Vrací Map(popisek → true = i s názvy).
 */
export const widen = (ctx, plan, wishes) => {
  const widened = new Map();
  // nejdřív popisky, kterým chybí nejméně, ať jich je celých co nejvíc
  for (const wish of [...wishes].sort((x, y) => x.full - x.b.width - (y.full - y.b.width))) {
    const { b } = wish;
    const { lanes, laneSizes, offset } = plan[b.side];
    const n = lanes.findIndex((lane) => lane.includes(b));
    const { lineOffset, height, edge } = laneSizes[n];
    const line = edge + offset - height + lineOffset; // vzdálenost čáry od posuvníku
    const attempt = (mode, low) => {
      const [lo, hi] = roomFor(ctx, plan, lanes[n], b, mode, line + low);
      const named = wish.named <= hi - lo + EPS;
      const target = named ? wish.full : wish.bare;
      const width = Math.min(target, hi - lo);
      // popisek nad čárou musí sahat ke svislicím svého intervalu
      const [min, max] =
        mode === 'online'
          ? [lo, hi - width]
          : [Math.max(lo, b.x2 - ctx.edgePad - width), Math.min(hi - width, b.x1 + ctx.edgePad)];
      return min <= max + EPS && { mode, named, target, width, left: clamp(b.anchor - width / 2, min, max) };
    };
    const lows = { online: -b.height / 2, lift: ctx.lift, far: b.raise };
    let best = attempt(b.mode, lows[b.mode]);
    if (b.mode === 'online' && best.width < wish.bare - EPS && lineOffset + ctx.lift + b.height <= height + EPS) {
      const lifted = attempt('lift', ctx.lift);
      if (lifted && lifted.width > best.width + 1) best = lifted;
    }
    if (!best || best.width <= b.width + EPS) continue;
    const { mode, named, target, width, left } = best;
    Object.assign(b, {
      mode,
      width,
      cutWidth: width < target ? width : 0,
      center: left + width / 2,
      textLeft: left,
      textRight: left + width,
    });
    widened.set(b, named);
  }
  return widened;
};
