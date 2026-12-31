import { GRAPH_DEFAULTS } from '../config/options.js';
import { GRAPH } from '../graph/columns.js';
import { shortStem } from '../layout/dimensions.js';
import { GAP } from '../layout/geometry.js';
import { SVG, clamp, percent } from '../utils.js';

/** Kreslení grafu, popisků a jejich čar podle hotového plánu. */
export class Drawing {
  constructor(card) {
    this.card = card;
  }

  /** Vrstvy odspodu: plochy grafu, obrysy čar, spojnice grafu, čáry popisků; popisky a úchyty jsou nad tím vším. */
  build(stage, bare) {
    const svg = stage.appendChild(document.createElementNS(SVG, 'svg'));
    const group = (name, parent) => {
      const g = parent.appendChild(document.createElementNS(SVG, 'g'));
      g.setAttribute('class', name);
      return g;
    };
    // bez pozadí není barva, kterou by se graf pod čarami a popisky překryl, proto se z něj jejich místo vyřízne
    const cut = (name, target) => {
      const mask = svg.appendChild(document.createElementNS(SVG, 'mask'));
      mask.id = `cut-${name}`;
      Object.entries({ maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: '100%', height: '100%' }).forEach(([k, v]) =>
        mask.setAttribute(k, v),
      );
      mask.innerHTML = '<rect width="100%" height="100%" fill="#fff"/>';
      target?.setAttribute('mask', `url(#${mask.id})`);
      return group(name, mask);
    };
    const graph = bare ? group('graph', svg) : svg;
    this.fills = group('fills', graph);
    this.halo = bare ? cut('halo', this.fills) : group('halo', graph);
    this.curves = group('curves', graph);
    this.lines = group('lines', svg);
    this.under = bare ? cut('under', graph) : null;
    this.underPast = bare ? cut('past-under') : null; // místo pod popisky z historie ve zvýrazněném sloupci
    this.drawnGraph = '';
  }

  /** Čára popisku b, na kartě i s obrysem. */
  line(x1, y1, x2, y2, b, into) {
    const l = document.createElementNS(SVG, 'line');
    Object.entries({ x1, y1, x2, y2 }).forEach(([k, n]) => l.setAttribute(k, Math.round(n) + 0.5));
    if (into === this.lines) this.halo.appendChild(l.cloneNode()).owner = b;
    if (b.lineTone) l.style.stroke = b.lineTone;
    into.appendChild(l).owner = b;
  }

  /** Graf průběhu: kladné hodnoty nad sliderem, záporné pod ním, každá strana má vlastní nulu u hrany slideru. */
  graph({ barHeight }, plan, graph, size) {
    [this.fills, this.curves].forEach((g) => {
      g.style.opacity = 1 - percent(this.card.config.graph.transparency, GRAPH_DEFAULTS.transparency) / 100;
    });
    const curves = [];
    const line = this.card.config.graph.chart_type === 'line';
    const n = (x) => Number(x.toFixed(1));
    const draw = (side) => {
      const dir = side === 'above' ? -1 : 1;
      const zero = plan.above.extent + (dir > 0 ? barHeight : 0) + dir * GRAPH.ZERO;
      const y = (part) => n(zero + dir * part * size);
      if (!line) {
        return graph.columns
          .filter((c) => c[side] * size >= 0.5)
          .map((c) => {
            const r = Math.min(2, (c.right - c.left) / 2, c[side] * size);
            const [l, e, top] = [n(c.left), n(c.right), y(c[side])];
            const inner = n(top - dir * r);
            return `<path fill="url(#${side})" d="M${l} ${n(zero)}V${inner}Q${l} ${top} ${n(l + r)} ${top}H${n(e - r)}Q${e} ${top} ${e} ${inner}V${n(zero)}Z"/>`;
          })
          .join('');
      }
      // spojnice vede středy sloupců; do nuly klesne tam, kde sousední sloupec pokračuje na druhé straně
      const runs = [];
      graph.columns.forEach((c, i) => {
        if (!c[side]) return;
        const [prev, next] = [graph.columns[i - 1], graph.columns[i + 1]];
        if (!prev?.[side]) runs.push([[c.left, prev && (prev.above || prev.below) ? 0 : c[side]]]);
        const run = runs[runs.length - 1];
        run.push([(c.left + c.right) / 2, c[side]]);
        if (!next?.[side]) run.push([c.right, next && (next.above || next.below) ? 0 : c[side]]);
      });
      return runs
        .map((run) => {
          const d = run.map(([x, part]) => `${n(x)} ${y(part)}`).join('L');
          const [from, to] = [run[0][0], run[run.length - 1][0]].map(n);
          curves.push(`<path class="curve" d="M${d}"/>`);
          return `<path class="area" fill="url(#${side})" d="M${from} ${n(zero)}L${d}L${to} ${n(zero)}Z"/>`;
        })
        .join('');
    };
    const gradient = (id, y1, y2) =>
      `<linearGradient id="${id}" x1="0" x2="0" y1="${y1}" y2="${y2}"><stop class="from"/>` +
      '<stop class="to" offset="1"/></linearGradient>';
    const fills = graph
      ? `<defs>${gradient('above', 1, 0)}${gradient('below', 0, 1)}</defs>${draw('above')}${draw('below')}`
      : '';
    const lines = curves.join('');
    // při posouvání úchytu se graf většinou nemění
    if (this.drawnGraph !== fills + lines) {
      this.drawnGraph = fills + lines;
      this.fills.innerHTML = fills;
      this.curves.innerHTML = lines;
    }
    this.halo.innerHTML = lines.replaceAll(' class="curve"', '');
  }

  /** Rozměry řádků bloku. */
  readRows(b) {
    b.inner = b.node.clientWidth;
    b.lines = [...b.node.children]
      .filter((node) => node.offsetWidth)
      .map((node) => ({ node, width: node.offsetWidth, height: node.offsetHeight, y: node.offsetTop }));
  }

  /** Každý řádek bloku zvlášť vystředí nad kotvou (svislice bodu, střed intervalu), jak to blok dovolí; vrátí polohu řádků. */
  centerRows(b, left, top) {
    const dx = b.anchor - (left + b.width / 2);
    return b.lines.map(({ node, width: w, height: h, y }) => {
      const slack = Math.max(0, (b.inner - w) / 2);
      const x = clamp(dx, -slack, slack);
      node.style.transform = Math.abs(x) > 0.5 ? `translateX(${x}px)` : '';
      const l = left + (b.width - w) / 2 + x;
      return { left: l, right: l + w, top: top + y, bottom: top + y + h };
    });
  }

  /** Vykreslí popisky podle hotového plánu pater a grafu vysokého size, jejich čáry do skupiny into; barTop = horní hrana posuvníku. */
  labels(ctx, plan, size, barTop = plan.above.extent, into = this.lines) {
    const short = ctx.shortStems ? shortStem(ctx, plan, size) : 0;
    into.textContent = '';
    // rozměry řádků se čtou najednou, až mají všechny bloky svou šířku
    const blocks = [plan.above, plan.below].flatMap(({ lanes }) => lanes.flat());
    blocks.forEach((b) => {
      b.node.style.maxWidth = b.cutWidth ? `${b.cutWidth}px` : '';
    });
    blocks.forEach((b) => this.readRows(b));
    const rows = [
      ...this.side(ctx, plan.above, -1, barTop, short, into),
      ...this.side(ctx, plan.below, 1, barTop + ctx.barHeight, short, into),
    ];
    const under = into === this.lines ? this.under : this.underPast;
    if (under) {
      under.innerHTML = rows
        .map(
          ({ left, right, top, bottom }) =>
            `<rect x="${left}" y="${top}" width="${right - left}" height="${bottom - top}" rx="4"/>`,
        )
        .join('');
    }
  }

  /** Popisky a čáry jedné strany; dir = směr od posuvníku (-1 nahoru, 1 dolů), zero = hrana posuvníku na této straně, short = délka krátkých svislic, 0 = vedou k posuvníku; vrátí polohu řádků popisků. */
  side(ctx, { lanes, laneSizes, offset, stemEnd }, dir, zero, short, into) {
    // kam nejblíž k posuvníku smí svislice v místě x, která začíná ve výšce y
    const stemLimit = (x, y) => zero + dir * stemEnd(x, dir * (y - zero));
    let edge = zero + dir * (GAP + offset);
    const placed = []; // řádky popisků a čáry bližších pater, kterým se svislice vyhýbají
    lanes.forEach((lane, n) => {
      const { lineOffset, height } = laneSizes[n];
      const lineY = edge + dir * lineOffset; // hladina vodorovných čar patra
      const points = lane.filter((b) => b.kind === 'point').sort((a, b) => a.left - b.left);
      const spans = lane.filter((b) => b.kind === 'span');
      const rows = lane.flatMap((b) => {
        const draw = (x1, y1, x2, y2) => this.line(x1, y1, x2, y2, b, into);
        if (b.kind === 'point') {
          // ve vrstvě s intervaly středem na úrovni vodorovné čáry, jinak zarovnaný blízkou hranou
          const center = edge + dir * b.level;
          const from = center - dir * (b.height / 2 + 2);
          const to = stemLimit(b.anchor, from);
          if (dir * (from - to) > 0) draw(b.anchor, to, b.anchor, from);
          return this.place(b, center);
        }
        // krátké svislice mají ve vnějších vrstvách stejnou délku, jinak vedou až k posuvníku
        const end = lineY - dir * short;
        for (const x of [b.x1, b.x2]) {
          const over = points.find((p) => p.left < x && x < p.right);
          const from = over ? edge + dir * (over.level - over.height / 2 - 2) : lineY;
          if (!short || n === 0) this.stem(x, from, stemLimit(x, from), -dir, placed, draw);
          else if (dir * (from - end) > 0) draw(x, from, x, end);
        }
        const left = b.center - b.width / 2;
        if (b.mode === 'online') {
          this.level(b.x1, left, lineY, points, draw);
          this.level(left + b.width, b.x2, lineY, points, draw);
          return this.place(b, lineY);
        }
        // úzký interval: popisek nad čárou (čára zůstane vidět), na střed nebo posunutý jen tolik, kolik je nutné
        this.level(b.x1, b.x2, lineY, points, draw);
        return this.place(b, lineY + dir * ((b.mode === 'far' ? b.raise : ctx.lift) + b.height / 2));
      });
      // vodorovné čáry intervalů tohoto patra: svislice z vnějších pater u nich končí, kromě společných krajů
      const lines = spans.map((b) => ({ left: b.x1 + 1.5, right: b.x2 - 1.5, top: lineY, line: true }));
      placed.push(...rows, ...lines);
      edge += dir * (height + ctx.layerGap);
    });
    return placed.filter((o) => !o.line);
  }

  /** Umístí popisek středem do výšky y; vrátí polohu jeho řádků. */
  place(b, y) {
    const left = b.center - b.width / 2;
    b.top = y - b.height / 2;
    Object.assign(b.node.style, { left: `${left}px`, top: `${b.top}px` });
    return this.centerRows(b, left, b.top);
  }

  /** Vodorovná čára; za popisky bodů ve stejné vrstvě (seřazenými zleva) se nekreslí. */
  level(from, to, y, points, draw) {
    let x = from;
    for (const p of points) {
      if (p.right <= x || p.left >= to) continue;
      if (p.left > x) draw(x, y, p.left, y);
      x = p.right;
    }
    if (x < to) draw(x, y, to, y);
  }

  /**
   * Svislice z výšky y k posuvníku, nejdál do limit; toBar = směr k posuvníku. Za popisky bližších vrstev se přeruší,
   * u první cizí vodorovné čáry končí.
   */
  stem(x, y, limit, toBar, placed, draw) {
    const pos = (at) => toBar * at; // roste směrem k posuvníku
    const hit = placed.filter((o) => o.left - 1 <= x && x <= o.right + 1);
    const end = Math.min(pos(limit), ...hit.filter((o) => o.line).map((o) => pos(o.top) - 3));
    const texts = hit
      .filter((o) => !o.line)
      .map((o) => [pos(o.top), pos(o.bottom)].sort((a, b) => a - b))
      .sort((a, b) => a[0] - b[0]);
    let from = pos(y);
    for (const [textStart, textEnd] of [...texts, [Infinity, Infinity]]) {
      const to = Math.min(end, textStart - 3);
      if (to - from > 3) draw(x, toBar * from, x, toBar * to);
      from = Math.max(from, textEnd + 3);
    }
  }
}
