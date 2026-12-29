import { TEXT_GAP, bounds, isInside, placeBlock } from './geometry.js';
import { clamp } from '../utils.js';

// Části prvku: čára intervalu (line), pevný text (text), pohyblivý text nad čárou (movable), vysunutý text (raised).
// Kolize: překrývající se pevné texty, čáry intervalů navzájem a čára intervalu s textem bodu.
// Text přes čáru sousedního intervalu nevadí. Pohyblivé popisky (movable) se rozmisťují v solveLane.
const sharesWidth = (a, b) => a.left < b.right - 1 && b.left < a.right - 1;
const partsClash = (x, y) => {
  if (x.kind === 'movable' || y.kind === 'movable') return false;
  if (x.kind === 'raised' || y.kind === 'raised') {
    return (
      sharesWidth(x, y) &&
      ((x.kind === 'raised' && y.kind === 'raised') ||
        (x.kind === 'text' && !x.ofInterval) ||
        (y.kind === 'text' && !y.ofInterval))
    );
  }
  return sharesWidth(x, y) && !(x.kind !== y.kind && x.ofInterval && y.ofInterval);
};
const clash = (o, c) => o.parts.some((x) => c.parts.some((y) => partsClash(x, y)));

/**
 * Rozmístí pohyblivé popisky úzkých intervalů v jednom patře: každý začíná na středu, a když koliduje
 * s pevným textem nebo se sousedem, posune se jen o nutnou vzdálenost, nejdál ke kraji svého intervalu.
 * Vrací Map(popisek → [levá hrana, levá hrana bez kolizí]), nebo null, když to nejde.
 */
const solveLane = (ctx, items, tight) => {
  const { width, edgePad, spacing, wallLeft, wallRight } = ctx;
  const EPS = 0.01;
  // at = levá hrana popisku, smí být mezi min a max
  const lifted = items
    .filter((b) => b.mode === 'lift')
    .sort((a, b) => a.anchor - b.anchor)
    .map((block) => {
      let min = Math.max(wallLeft, block.x2 - edgePad - block.width);
      let max = Math.min(wallRight - block.width, block.x1 + edgePad);
      const centered = block.anchor - block.width / 2;
      if (min > max) {
        min = clamp(centered, 0, Math.max(0, width - block.width));
        max = min;
      }
      const ideal = clamp(centered, min, max);
      if (tight) {
        min = Math.max(min, ideal - 8);
        max = Math.min(max, ideal + 8);
      }
      return { block, width: block.width, min, max, ideal, at: ideal };
    });
  if (!lifted.length) return new Map();
  const fixed = items
    .filter((b) => b.kind === 'point' || b.mode === 'online')
    .map((b) => (b.kind === 'point' ? { left: b.left, right: b.right } : { left: b.textLeft, right: b.textRight }));
  const hits = (label, text) =>
    label.at < text.right + TEXT_GAP - EPS && text.left - TEXT_GAP < label.at + label.width - EPS;

  /** Posune popisek na bližší stranu textu, se kterým koliduje; false = nevejde se ani na jednu. */
  const avoid = (label, text) => {
    const free = [text.left - TEXT_GAP - label.width, text.right + TEXT_GAP].filter(
      (x) => x >= label.min - EPS && x <= label.max + EPS,
    );
    if (!free.length) return false;
    label.at = free.reduce((a, b) => (Math.abs(a - label.at) <= Math.abs(b - label.at) ? a : b));
    return true;
  };
  /** Rozdělí chybějící místo mezi dva sousedy napůl; co jeden nemůže, vezme druhý. false = místo není. */
  const pushApart = (before, after, missing) => {
    const roomBefore = before.at - before.min;
    const roomAfter = after.max - after.at;
    if (roomBefore + roomAfter < missing - EPS) return false;
    let byBefore = Math.min(missing / 2, roomBefore);
    let byAfter = Math.min(missing / 2, roomAfter);
    const rest = missing - byBefore - byAfter;
    if (rest > 0) {
      const extra = Math.min(rest, roomBefore - byBefore);
      byBefore += extra;
      byAfter += Math.min(rest - extra, roomAfter - byAfter);
    }
    before.at -= byBefore;
    after.at += byAfter;
    return true;
  };

  for (let pass = 0; pass < 24; pass++) {
    let changed = false;
    for (const label of lifted) {
      for (const text of fixed) {
        if (!hits(label, text)) continue;
        if (!avoid(label, text)) return null;
        changed = true;
      }
    }
    for (let i = 0; i < lifted.length - 1; i++) {
      const [before, after] = [lifted[i], lifted[i + 1]];
      const missing = before.at + before.width + spacing - after.at;
      if (missing <= EPS) continue;
      if (!pushApart(before, after, missing)) return null;
      changed = true;
    }
    if (!changed) break;
  }
  const solved = lifted.every(
    (label, i) =>
      label.at >= label.min - EPS &&
      label.at <= label.max + EPS &&
      !fixed.some((text) => hits(label, text)) &&
      (i === lifted.length - 1 || label.at + label.width + spacing <= lifted[i + 1].at + EPS),
  );
  return solved ? new Map(lifted.map(({ block, at, ideal }) => [block, [at, ideal]])) : null;
};

/** Místa ve vrstvě, kam se popisek intervalu b vejde aspoň zkrácený, od nejlepšího. */
const freeSpots = (ctx, lane, b) => {
  const { edgePad, wallLeft, wallRight } = ctx;
  // volná místa mezi texty vrstvy
  const gaps = [];
  let from = wallLeft;
  for (const [l, e] of [
    ...lane.map((o) => [o.textLeft - TEXT_GAP, o.textRight + TEXT_GAP]).sort((x, y) => x[0] - y[0]),
    [wallRight, wallRight],
  ]) {
    if (l > from) gaps.push([from, l]);
    from = Math.max(from, e);
  }
  const min = Math.min(b.width, ctx.minWidth);
  // na čáře mezi svislicemi, jinak nad čárou, kde smí přesahovat kraje intervalu
  return [
    ...gaps
      .map(([l, e]) => [Math.max(l, b.x1 + edgePad), Math.min(e, b.x2 - edgePad)])
      .map(([l, e]) => ({ mode: 'online', kind: 'text', width: Math.min(b.width, e - l), lo: l, hi: e })),
    ...gaps.map(([l, e]) => {
      const w = Math.min(b.width, e - l);
      return {
        mode: 'lift',
        kind: 'movable',
        width: w,
        lo: Math.max(l, b.x2 - edgePad - w),
        hi: Math.min(e, b.x1 + edgePad + w),
      };
    }),
  ]
    .filter((o) => o.width >= min && o.hi - o.lo >= o.width - 0.01)
    .sort((x, y) => (x.mode === y.mode ? y.width - x.width : x.mode === 'online' ? -1 : 1));
};

/**
 * Umístění do pater (vrstev) nad / pod sliderem. Strany jsou už určené (item.side).
 * Intervaly se osazují od nejširších k nejužším. Popisek intervalu:
 *  1. vejde se mezi svislice: na střed na čáru
 *  2. úzký: nad čárou na střed, a když koliduje s jinými texty, posune se jen tolik, kolik je nutné
 *     (stejně jako popisky bodů); nejdál ke kraji intervalu
 *  3. nejde-li to, další patro
 * Interval s určenou vrstvou v ní zůstane: osazuje se první, ostatní mu uhnou, a co se nevejde, se zkrátí nebo skryje.
 * Varianty, mezi kterými se vybírá podle ceny:
 *  nest  - vnější (obalující) interval je dál od slideru než to, co obaluje; bez nest se pořadí může prohodit
 *  tight - popisek se smí posunout do strany jen málo, jinak jde do dalšího patra
 *  far   - úzký interval smí popisek vysunout nad texty sousedů místo přechodu do dalšího patra
 */
export const placeInLanes = (ctx, points, intervals, { far, nest, tight }) => {
  const lanesBy = { above: [], below: [] };
  // každá varianta začíná z výchozích poloh, jinak by ji ovlivnily posuny z předchozí
  intervals.forEach((i) => {
    i.mode = null;
    placeBlock(ctx, i);
  });

  /** Způsoby, jak může být popisek umístěný (viz výš), od nejlepšího. */
  const modesFor = (b) => {
    if (b.kind === 'point')
      return [
        {
          mode: 'point',
          textLeft: b.left,
          textRight: b.right,
          parts: [{ kind: 'text', left: b.left, right: b.right, ofInterval: false }],
        },
      ];
    const [left, right] = bounds(b);
    const option = (mode, k) => ({
      mode,
      textLeft: left,
      textRight: right,
      parts: [
        { kind: 'line', left: b.x1, right: b.x2, ofInterval: true },
        { kind: k, left, right, ofInterval: true },
      ],
    });
    if (b.fits) return [option('online', 'text')];
    return far ? [option('lift', 'movable'), option('far', 'raised')] : [option('lift', 'movable')];
  };

  /** Zapíše polohy, které vrátila solveLane. */
  const apply = (map) =>
    map.forEach(([p, ideal], b) => {
      b.textLeft = p;
      b.textRight = p + b.width;
      b.center = p + b.width / 2;
      b.idealCenter = ideal + b.width / 2;
    });

  const placedSpans = (side) => intervals.filter((o) => o.mode && o.side === side);
  /** Nejbližší patro, do kterého se interval vejde. */
  const find = (b, side) => {
    const inner = nest && b.kind === 'span' ? placedSpans(side).filter((o) => isInside(o, b)) : [];
    for (let i = Math.max(b.floor || 0, inner.length ? Math.max(...inner.map((o) => o.lane)) + 1 : 0); ; i++) {
      const lane = lanesBy[side][i] || [];
      for (const m of modesFor(b)) {
        if (lane.some((o) => clash(o, m))) continue;
        Object.assign(b, { mode: m.mode, textLeft: m.textLeft, textRight: m.textRight }); // dočasně kvůli kontrole pohyblivých popisků
        const pos = solveLane(ctx, [...lane, b], tight);
        b.mode = null;
        if (pos) return { side, lane: i, option: m, position: pos };
      }
    }
  };
  /**
   * Místo v určené vrstvě, nebo null, když se tam interval nevejde ani zkrácený. Vodorovná čára smí vést za popisky bodů
   * (kreslí se jen mezi nimi), nesmí se ale překrývat s čárou jiného intervalu.
   */
  const findFixed = (b) => {
    const lane = lanesBy[b.side][b.layer - 1] || [];
    if (lane.some((o) => o.kind === 'span' && sharesWidth({ left: b.x1, right: b.x2 }, { left: o.x1, right: o.x2 })))
      return null;
    const attempt = (m) => {
      Object.assign(b, { mode: m.mode, textLeft: m.textLeft, textRight: m.textRight });
      const pos = solveLane(ctx, [...lane, b], tight);
      b.mode = null;
      return pos && { side: b.side, lane: b.layer - 1, option: m, position: pos };
    };
    for (const m of modesFor(b)) {
      const found = !lane.some((o) => clash(o, { parts: [m.parts[1]] })) && attempt(m);
      if (found) return found;
    }
    const line = { kind: 'line', left: b.x1, right: b.x2, ofInterval: true };
    for (const { mode, kind: k, width: w, lo, hi } of freeSpots(ctx, lane, b)) {
      const textLeft = clamp(b.anchor - w / 2, lo, Math.max(lo, hi - w));
      b.width = w;
      const found = attempt({
        mode,
        textLeft,
        textRight: textLeft + w,
        parts: [line, { kind: k, left: textLeft, right: textLeft + w, ofInterval: true }],
      });
      if (found) {
        b.center = textLeft + w / 2;
        b.cutWidth = w < b.fullWidth ? w : 0;
        return found;
      }
      b.width = b.fullWidth;
    }
    return null;
  };
  /** Zařadí prvek do patra. */
  const commit = (b, best) => {
    Object.assign(b, {
      mode: best.option.mode,
      textLeft: best.option.textLeft,
      textRight: best.option.textRight,
      parts: best.option.parts,
      side: best.side,
      lane: best.lane,
    });
    (lanesBy[best.side][best.lane] = lanesBy[best.side][best.lane] || []).push(b);
    if (best.position) apply(best.position);
  };
  const remove = (b) => {
    const lane = lanesBy[b.side][b.lane];
    lane.splice(lane.indexOf(b), 1);
    b.mode = null;
  };
  const placeItem = (b) => {
    commit(b, find(b, b.side));
    // širší (vnější) interval je vždy dál od slideru než intervaly, které obaluje
    for (const o of nest ? placedSpans(b.side) : []) {
      if (!o.layer && isInside(b, o) && o.lane <= b.lane) {
        remove(o);
        placeItem(o);
      }
    }
  };

  // body jsou vždy v prvním patře u slideru, takže na jedné straně mají stejnou vzdálenost od slideru
  points.forEach((p) => commit(p, { side: p.side, lane: 0, option: modesFor(p)[0] }));
  // nejnižší patro intervalu = hloubka vnoření mezi intervaly téže strany
  for (const side of ['above', 'below']) {
    const items = intervals.filter((b) => b.side === side).sort((a, b) => a.x2 - a.x1 - (b.x2 - b.x1));
    items.forEach((b) => {
      const kids = items.filter((o) => o !== b && isInside(o, b));
      b.floor = b.layer ? b.layer - 1 : nest && kids.length ? 1 + Math.max(...kids.map((o) => o.floor)) : 0;
    });
  }
  // určené vrstvy od nejužších: kde se čáry překrývají, zmizí širší interval, stejně jako při pevné výšce karty
  const hidden = intervals
    .filter((b) => b.layer)
    .sort((a, b) => a.x2 - a.x1 - (b.x2 - b.x1))
    .filter((b) => {
      const place = findFixed(b);
      if (place) commit(b, place);
      return !place;
    });
  intervals
    .filter((b) => !b.layer)
    .sort((a, b) => b.x2 - b.x1 - (a.x2 - a.x1))
    .forEach(placeItem);

  return { lanesBy, hidden };
};
