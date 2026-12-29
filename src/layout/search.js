import { arrange } from './arrange.js';
import { bounds, isInside, placeBlock } from './geometry.js';
import { makeRoom, resolvePoints } from './points.js';

const lessCost = (a, b) => {
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return a[i] < b[i];
  }
  return false;
};

/**
 * Hledá nejlepší rozložení: strany položek s position: auto (body i intervaly najednou) a varianty
 * umisťování. Nejdřív projde kombinace stran se základní variantou, pak na nejlepších kombinacích
 * zkusí ostatní varianty. Mezi řešeními, která nejsou vyšší, pak vybere to, které nejméně zakrývá graf.
 * Výsledek se pamatuje podle klíče (polohy a rozměry popisků); při změně dat zůstane předchozí řešení,
 * dokud není nové znatelně lepší, aby popisky neposkakovaly. S keep se nehledá, použije se předchozí řešení.
 */
const solveLayout = (items, evaluate, variants, cache, key, keep) => {
  const other = { above: 'below', below: 'above' };
  items.forEach((b) => {
    b.side = b.position === 'auto' ? b.defaultSide : b.position;
  });
  const autos = items.filter((b) => b.position === 'auto');
  const set = (flips) =>
    autos.forEach((b, i) => {
      b.side = flips[i] ? other[b.defaultSide] : b.defaultSide;
    });
  if (cache.key === key || (keep && cache.flips?.length === autos.length)) {
    set(cache.flips);
    return cache.variant;
  }
  const all = [];
  const run = (flips, variant) => {
    set(flips);
    const { cost, cover, height } = evaluate(variant);
    const result = { flips, variant, cost, cover, height };
    all.push(result);
    return result;
  };
  const tried = [];
  if (autos.length <= 10) {
    const pop = (m) => {
      let n = 0;
      for (let x = m; x; x &= x - 1) n++;
      return n;
    };
    // při shodě vyhrává výchozí strana a co nejméně přehození (nejdřív se přehazují položky na konci)
    const masks = [...Array(1 << autos.length).keys()].sort((a, b) => pop(a) - pop(b) || b - a);
    masks.forEach((m) =>
      tried.push(
        run(
          autos.map((_, i) => (m >> i) & 1),
          variants[0],
        ),
      ),
    );
  } else {
    // mnoho auto položek: přehazování po jedné i po dvojicích, dokud se cena zlepšuje
    const moves = [];
    autos.forEach((_, i) => {
      moves.push([i]);
      for (let j = i + 1; j < autos.length; j++) moves.push([i, j]);
    });
    tried.push(
      run(
        autos.map(() => 0),
        variants[0],
      ),
    );
    for (let improved = true, pass = 0; improved && pass < 4; pass++) {
      improved = false;
      for (const move of moves) {
        const last = tried[tried.length - 1];
        const next = [...last.flips];
        move.forEach((i) => {
          next[i] ^= 1;
        });
        const r = run(next, variants[0]);
        if (lessCost(r.cost, last.cost)) {
          tried.push(r);
          improved = true;
        }
      }
    }
  }
  tried.sort((a, b) => (lessCost(a.cost, b.cost) ? -1 : lessCost(b.cost, a.cost) ? 1 : 0));
  let best = tried[0];
  for (const t of tried.slice(0, 24)) {
    for (const variant of variants.slice(1)) {
      const r = run(t.flips, variant);
      if (lessCost(r.cost, best.cost)) best = r;
    }
  }
  // popisky mimo graf mají přednost, pokud kvůli nim karta není vyšší a žádný další popisek se nezkrátí
  const total = (r) => r.cost[1] + r.cover;
  const {
    cost: [lost],
    height,
  } = best;
  const allowed = (r) => r.cost[0] <= lost && r.height <= height + 1;
  const pick = () => all.filter(allowed).sort((a, b) => total(a) - total(b));
  if (best.cover) {
    for (const t of pick().slice(0, 8)) variants.forEach((variant) => run(t.flips, variant));
    [best] = pick();
  }
  if (cache.flips && cache.flips.length === autos.length) {
    const prev = run(cache.flips, cache.variant);
    if (prev.cost[0] <= best.cost[0] && total(prev) <= total(best) + 6) best = prev;
  }
  set(best.flips);
  Object.assign(cache, { key, flips: best.flips, variant: best.variant });
  return best.variant;
};

export const VARIANTS = [false, true].flatMap((far) =>
  [true, false].flatMap((nest) => [false, true].map((tight) => ({ far, nest, tight }))),
);

/**
 * Najde a vyhodnotí nejlepší rozložení popisků. Strany všech položek s position: auto se hledají společně. Jedna
 * kombinace = strany bodů a intervalů; vyhodnotí se kolize bodů a umístění do vrstev a porovná se cena. Body mají jedinou
 * přednost: jsou vždy v první vrstvě u slideru (na které straně, je jedno).
 * room = plán, do jehož výšky na obou stranách se má rozložení vejít, over = o kolik pixelů ji přesáhlo.
 */
export const findLayout = (ctx, measured, intervals, { cache, key, keep, room }) => {
  const all = [...measured, ...intervals];
  const evaluate = (variant) => {
    all.forEach((b) => {
      b.width = b.fullWidth;
      b.cutWidth = 0;
      placeBlock(ctx, b);
    });
    const hidden = resolvePoints(ctx, measured);
    const points = measured.filter((p) => !hidden.has(p));
    makeRoom(ctx, points, intervals);
    points.forEach((p) => {
      const [l, r] = bounds(p);
      p.left = l - 2;
      p.right = r + 2;
    });
    const plan = arrange(ctx, points, intervals, variant);
    // ztráta informace (skrytý nebo zkrácený popisek) má přednost před úpravou rozložení
    plan.hidden.forEach((i) => hidden.add(i));
    const lost = hidden.size * 100 + [...points, ...intervals].filter((b) => b.cutWidth).length + plan.crossed;
    const over = room
      ? ['above', 'below'].reduce((sum, side) => sum + Math.max(0, plan[side].extent - room[side].extent), 0)
      : 0;
    return {
      hidden,
      plan,
      over,
      cost: [lost, plan.cost + 10 * over],
      cover: plan.cover,
      height: room ? over : plan.height,
    };
  };
  // varianty se liší jen u úzkých, vnořených nebo pevně umístěných intervalů; stejný výsledek se nepočítá znovu
  const narrow = intervals.some((b) => !b.fits);
  const loose = narrow || intervals.some((b) => b.layer);
  const nested = intervals.some((o) => intervals.some((b) => isInside(o, b)));
  const known = new Map();
  const score = ({ far, nest, tight }) => {
    const variant = { far: far && narrow, nest: nest || !nested, tight: tight && loose };
    const id = `${VARIANTS.findIndex((v) => v.far === variant.far && v.nest === variant.nest && v.tight === variant.tight)}${all.map((b) => b.side[0]).join('')}`;
    if (!known.has(id)) known.set(id, evaluate(variant));
    return known.get(id);
  };
  return evaluate(solveLayout(all, score, VARIANTS, cache, key, keep));
};
