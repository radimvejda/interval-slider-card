import { GRAPH } from '../graph/columns.js';
import { GAP, STEM } from './geometry.js';

/**
 * Společná délka krátkých svislic všech vnějších pater na obou stranách slideru, když je graf vysoký size: polovina
 * nejvyššího popisku, nebo méně, aby žádná svislice nezasáhla do konce sloupce.
 */
export const shortStem = ({ labelHalf, graph: { graph } }, plan, size) => {
  const free = ['above', 'below'].flatMap((name) =>
    plan[name].lanes.slice(1).flatMap((lane, i) => {
      const { line } = plan[name].laneSizes[i + 1];
      const stems = lane.filter((b) => b.kind === 'span').flatMap((b) => [b.x1, b.x2]);
      return (graph?.columns || [])
        .filter((c) => c[name] && stems.some((x) => c.left - 3 < x && x < c.right + 3))
        .map((c) => line - GRAPH.ZERO - c[name] * size)
        .filter((space) => space > 0) // při plném překryvu může sloupec vést až za čáru
        .map((space) => Math.max(GRAPH.LINE, space) - GRAPH.TIP);
    }),
  );
  return Math.min(labelHalf, ...free);
};

/**
 * Připraví jednu stranu slideru a vrátí funkci, která spočítá její rozměry pro danou výšku grafu
 * (size): vrstvy, jejich rozměry (lineOffset = vzdálenost vodorovných čar od hrany patra, height = celková výška patra,
 * edge = jeho vnější hrana), výšku celé strany (extent) a nejvyšší graf, který se na ni vejde (free). Popisky jsou vždy vystředěné na čáře (nebo nad ní); vyšší
 * popisek si vyžádá delší svislici.
 */
export const prepareSide = (ctx, lanesBy, intervals, name) => {
  const {
    firstLine,
    labelHalf,
    layerGap,
    lift,
    graph: { graph, overlap },
  } = ctx;
  const tips = overlap === 'tips' ? graph?.columns : null;
  // prázdná vrstva pod určenou vrstvou si drží místo, ostatní prázdné se vynechají
  const kept = Math.max(0, ...intervals.filter((b) => b.layer && b.mode && b.side === name).map((b) => b.layer));
  const lanes = Array.from(lanesBy[name], (l) => l || []).filter((l, n) => l.length || n < kept);
  const side = graph?.[name] || 0;
  const onGraph = (p) => side && p.left < graph.right && p.right > graph.left;
  const part = (p) => {
    p.onGraph = onGraph(p);
    // výšky sloupců, přes které část prvku vede
    p.columns =
      tips && p.onGraph ? tips.filter((c) => c[name] && c.left < p.right && c.right > p.left).map((c) => c[name]) : [];
    p.top = Math.max(0, ...p.columns);
    return p;
  };
  // čáry a popisek prvku; low a high = vzdálenost bližší a vzdálenější hrany od linky patra, gap = mezera od konců sloupců pod ním
  const partsOf = (b) => {
    if (b.kind === 'point')
      return [part({ left: b.left, right: b.right, low: -b.height / 2, high: b.height / 2, gap: GRAPH.LINE })];
    const low = b.mode === 'online' ? -b.height / 2 : b.mode === 'far' ? b.raise : lift;
    return [
      part({ left: b.x1 - 3, right: b.x2 + 3, low: 0, high: 0, gap: GRAPH.LINE, line: true }),
      part({ left: b.textLeft, right: b.textRight, low, high: low + b.height, gap: GRAPH.TIP }),
    ];
  };
  const prepared = lanes.map((lane, n) => {
    const spans = lane.filter((b) => b.kind === 'span');
    const pts = lane.filter((b) => b.kind === 'point');
    let lineOffset = spans.length ? (n === 0 ? firstLine : labelHalf) : 0;
    // sdílená vrstva: střed popisku bodu leží na úrovni vodorovné čáry intervalu
    if (spans.length && pts.length) lineOffset = Math.max(lineOffset, ...pts.map((p) => p.height / 2));
    // vysunutý popisek: nad všechny sousední texty v téže vrstvě, které se s ním překrývají vodorovně
    lane
      .filter((b) => b.mode === 'far')
      .forEach((b) => {
        const reach = spans
          .filter((o) => o.mode !== 'far' && o.textLeft < b.textRight && b.textLeft < o.textRight)
          .map((o) => (o.mode === 'online' ? o.height / 2 : lift + o.height));
        b.raise = Math.max(lift, ...reach) + 4;
      });
    return { lane, spans, pts, lineOffset, parts: new Map(lane.map((b) => [b, partsOf(b)])) };
  });
  // plný překryv: graf využije místo až k nejvzdálenějšímu patru, které nad ním leží
  const outer = prepared.reduce(
    (found, { parts }, n) => ([...parts.values()].some((list) => list.some((p) => p.onGraph)) ? n : found),
    -1,
  );

  const measure = (size) => {
    // o kolik je potřeba část prvku odsunout od slideru, když leží ve vzdálenosti low až high
    const conflict = (p, low, high) => {
      const from = low - p.gap + 0.01;
      const to = high + (p.line ? 2 * GRAPH.TIP : GRAPH.TIP);
      let highest = 0;
      if (GRAPH.ZERO + p.top * size <= from) return 0;
      for (const column of p.columns) {
        const tip = GRAPH.ZERO + column * size;
        if (tip > from && tip < to && tip > highest) highest = tip;
      }
      return highest ? highest + p.gap - low : 0;
    };
    // nejmenší vzdálenost linky od hrany patra (aspoň from), při které prvky graf překrývají jen dovoleným způsobem
    const settle = (items, parts, from, base) => {
      for (let up = from; ;) {
        let more = 0;
        for (const b of items)
          for (const p of parts.get(b)) more = Math.max(more, conflict(p, base + up + p.low, base + up + p.high));
        if (more < 0.01) return up;
        up += more;
      }
    };
    // bez překryvu: všechny popisky i s čarami se jen odsadí o výšku grafu
    const offset = overlap === 'none' && side ? GRAPH.ZERO + side * size : 0;
    let base = GAP + offset;
    let room = Infinity;
    const covered = [];
    const laneSizes = prepared.map(({ lane, spans, pts, lineOffset: least, parts }, n) => {
      if (!lane.length) {
        base += GRAPH.LAYER + layerGap;
        return { lineOffset: 0, height: GRAPH.LAYER, edge: base - layerGap - offset };
      }
      // intervaly patra mají společnou linku, popisek bodu se kvůli grafu posouvá sám
      const lineOffset = spans.length ? settle(spans, parts, least, base) : least;
      pts.forEach((p) => {
        p.level = settle([p], parts, spans.length ? lineOffset : p.height / 2, base);
      });
      if (n === outer)
        room = Math.min(...lane.flatMap((b) => parts.get(b).map((p) => base + (b.level ?? lineOffset) + p.low)));
      const height = Math.max(
        ...lane.map((b) => {
          if (b.kind === 'point') return b.level + b.height / 2;
          return b.mode === 'online'
            ? lineOffset + b.height / 2
            : lineOffset + (b.mode === 'far' ? b.raise : lift) + b.height; // na čáře, nebo nad čárou
        }),
      );
      const edge = base + height - offset; // vnější hrana patra
      if (side) {
        for (const b of lane) {
          const text = parts.get(b).at(-1);
          const from = base + (b.level ?? lineOffset) + text.low;
          covered.push({ left: text.left, right: text.right, low: from, high: from + b.height });
        }
      }
      const line = base + lineOffset; // vzdálenost vodorovných čar od slideru
      base += height + layerGap;
      return { lineOffset, height, edge, line };
    });
    const extent = Math.max(lanes.length ? base - layerGap + 2 : 8, side && GRAPH.ZERO + side * size + 2);
    // nejvyšší graf, který se na tuto stranu vejde
    const free = side ? (Math.min(room - GRAPH.TIP, extent - 2) - GRAPH.ZERO) / side : Infinity;
    // kde nejblíž u slideru smí končit svislice v místě x, která začíná ve vzdálenosti from: nezasáhne do konce sloupce
    const stemEnd = (x, from) =>
      Math.max(
        offset + STEM,
        ...(side && tips ? tips : [])
          .filter((c) => c[name] && c.left - 3 < x && x < c.right + 3)
          .map((c) => GRAPH.ZERO + c[name] * size)
          .filter((tip) => tip < from)
          .map((tip) => tip + GRAPH.TIP),
      );
    return { lanes, laneSizes, extent, free, offset, stemEnd, covered };
  };
  // strana bez grafu vyjde pro každou výšku grafu stejně
  let same;
  return side ? measure : (size) => (same = same || measure(size));
};
