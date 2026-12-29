import { GRAPH } from '../graph/columns.js';
import { prepareSide } from './dimensions.js';
import { GAP, isInside } from './geometry.js';
import { placeInLanes } from './lanes.js';
import { PRIORITY } from './points.js';

/**
 * Rozloží popisky do vrstev nad a pod sliderem, vybere výšku grafu a spočítá cenu rozložení.
 * Cena je v pixelech: výška karty + čtverce posunů popisků do stran / 20 + čtverce vysunutí nad čáru / 20
 * + 6 za každé prohozené pořadí vnoření + 2 za každé patro navíc - polovina výšky grafu.
 */
export const arrange = (ctx, points, intervals, variant) => {
  const {
    lift,
    layerGap,
    graph: { graph, overlap, sizes, layers, cap },
  } = ctx;
  const { lanesBy, hidden } = placeInLanes(ctx, points, intervals, variant);
  const sides = {
    above: prepareSide(ctx, lanesBy, intervals, 'above'),
    below: prepareSide(ctx, lanesBy, intervals, 'below'),
  };
  // vyšší graf je lepší, jen když kvůli němu karta naroste o méně než polovinu rozdílu
  const price = (size) => sides.above(size).extent + sides.below(size).extent - size / 2;
  // výška po vnější hranu daného patra na straně nejvyššího sloupce, jak patra leží bez grafu
  const layered = () => {
    const { laneSizes } = sides[graph.above >= graph.below ? 'above' : 'below'](0);
    const missing = Math.max(0, layers - laneSizes.length);
    const edge =
      (missing ? (laneSizes[laneSizes.length - 1]?.edge ?? GAP - layerGap) : laneSizes[layers - 1].edge) +
      missing * (layerGap + GRAPH.LAYER);
    return Math.min(cap, edge - GRAPH.ZERO + (overlap === 'tips' ? GRAPH.TIP : 0));
  };
  const size =
    graph && layers
      ? layered()
      : sizes.length > 1
        ? sizes.map((x) => [price(x), x]).reduce((a, b) => (b[0] < a[0] ? b : a))[1]
        : sizes[0];
  const above = sides.above(size);
  const below = sides.below(size);
  // jaký díl plochy grafu zakrývají popisky; při plném překryvu se graf ještě protáhne do volného místa
  const cover = () => {
    const drawn =
      overlap === 'full' && !layers && cap === Infinity ? Math.max(size, Math.min(above.free, below.free)) : size;
    let [area, hidden] = [0, 0];
    for (const [name, { covered }] of [
      ['above', above],
      ['below', below],
    ]) {
      for (const c of graph.columns) {
        const top = GRAPH.ZERO + c[name] * drawn;
        area += (c.right - c.left) * c[name] * drawn;
        for (const p of covered) {
          hidden +=
            Math.max(0, Math.min(p.right, c.right) - Math.max(p.left, c.left)) *
            Math.max(0, Math.min(p.high, top) - Math.max(p.low, GRAPH.ZERO));
        }
      }
    }
    return (GRAPH.COVER * hidden) / (area || 1);
  };
  const placed = intervals.filter((b) => b.mode);
  // posun do stran oproti poloze bez kolizí (u intervalů nad čárou a u bodů start, current, target)
  const shifted = [...placed.filter((b) => b.mode === 'lift'), ...points.filter((p) => PRIORITY.includes(p.key))];
  const shift = shifted.reduce((t, b) => t + (b.center - b.idealCenter) ** 2, 0) / 20;
  const raise = placed.filter((b) => b.mode === 'far').reduce((t, b) => t + (b.raise - lift) ** 2, 0) / 20;
  const swaps = placed.reduce(
    (t, o) => t + placed.filter((i) => i.side === o.side && isInside(i, o) && o.lane <= i.lane).length,
    0,
  );
  const depth = [above, below].reduce(
    (t, side) => t + side.lanes.reduce((u, lane, n) => u + n * lane.filter((b) => b.kind === 'span').length, 0),
    0,
  );
  // čára určené vrstvy vedená za popiskem bodu, který není na jejím kraji
  const crossed = placed
    .filter((b) => b.layer === 1)
    .reduce(
      (t, b) => t + points.filter((p) => p.side === b.side && p.anchor > b.x1 + 1 && p.anchor < b.x2 - 1).length,
      0,
    );
  return {
    above,
    below,
    size,
    hidden,
    crossed,
    cover: graph && overlap !== 'none' ? cover() : 0,
    height: above.extent + below.extent,
    cost: Math.round(above.extent + below.extent - (layers ? 0 : size / 2) + shift + raise + 6 * swaps + 2 * depth),
  };
};
