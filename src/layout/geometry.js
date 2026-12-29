import { CARD_DEFAULTS } from '../config/options.js';
import { INSET } from '../constants.js';
import { clamp } from '../utils.js';

/**
 * Rozložení popisků je čistá geometrie bez DOM, aby šlo zkoušet víc variant.
 *
 * Blok (popisek bodu nebo intervalu) má tyto vlastnosti:
 *   kind           'point' = bod, 'span' = interval
 *   position       nastavená strana, 'auto' = vybere se; defaultSide = strana, která se zkouší první; side = vybraná strana
 *   layer          vrstva určená v nastavení, 0 = vybere se; lane = skutečné patro od 0
 *   x1, x2         kraje intervalu, u bodu obě hodnoty stejné; anchor = jejich střed, místo svislice bodu
 *   width, height  rozměry popisku; fullWidth = šířka před zkrácením, cutWidth = zkrácená šířka, 0 = nezkrácený
 *   center         střed popisku; idealCenter = střed, kdyby s ničím nekolidoval
 *   left, right    místo, které zabírá popisek bodu, i s mezerou
 *   fits           popisek intervalu se vejde mezi jeho svislice
 *   mode           'point' = bod, 'online' = na čáře, 'lift' = nad čárou, 'far' = nad čárou i nad texty sousedů (o raise);
 *                  null = nezobrazuje se
 *   textLeft, textRight   kraje popisku intervalu v patře
 *   level          vzdálenost středu popisku bodu od hrany patra
 */

export const GAP = 16; // mezera mezi sliderem a prvním patrem
export const TEXT_GAP = 4; // mezera mezi popiskem intervalu a sousedním textem
export const SPAN_GAP = 8; // o kolik musí být popisek užší než interval, aby se vešel mezi jeho svislice
export const STEM = 5; // mezera mezi sliderem a svislicí

/** Dva obdélníky se překrývají. */
export const overlaps = (a, b) =>
  a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;

/** Levá a pravá hrana bloku. */
export const bounds = (b) => [b.center - b.width / 2, b.center + b.width / 2];

/** Bloky se vodorovně překrývají nebo skoro dotýkají. */
export const collide = (a, b) => {
  const [al, ar] = bounds(a);
  const [bl, br] = bounds(b);
  return al - 2 < br && bl - 2 < ar;
};

/** Rozměry a mezery, se kterými rozložení počítá; v = hodnoty bodů, labelHalf a graph viz níž. */
export const makeCtx = (width, v, config, barHeight, labelHalf, graph) => {
  const span = v.max - v.min || 1;
  const toPart = (x) => clamp((x - v.min) / span, 0, 1);
  const overhang = 7; // blok přesahuje svislici o přesah textu 3 px + odsazení bloku 4 px
  return {
    width,
    toPart,
    barHeight,
    overhang,
    // { graph: sloupce nebo null, overlap, sizes: výšky v px, ze kterých se vybírá, layers: místo toho výška ve vrstvách, cap: nejvýš px }
    graph,
    toX: (x) => INSET + toPart(x) * (width - 2 * INSET),
    edgePad: 4, // odsazení popisku zarovnaného ke kraji intervalu
    lift: 4, // mezera mezi čárou a popiskem vysunutým nad čáru
    minWidth: 56, // užší zkrácený popisek min/max se raději skryje
    spacing: 6, // minimální mezera mezi popisky current a target
    // polovina výšky nejvyššího popisku intervalu (měří se u všech, aby vzdálenosti nezávisely na tom, co je právě vidět)
    labelHalf,
    // první čára: tak daleko, aby popisek vystředěný na čáře měl od slideru 8 px
    firstLine: Math.max(0, labelHalf + 8 - GAP),
    layerGap: Math.max(0, Number(config.layer_gap ?? CARD_DEFAULTS.layer_gap)), // minimální mezera mezi vrstvami
    shortStems: !!config.short_stems,
    wallLeft: INSET - overhang, // popisky nepřesahují konce slideru o víc než přesah
    wallRight: width - INSET + overhang,
  };
};

/** Přípustný rozsah levé hrany bloku: svislice (kotva x) musí zůstat uvnitř bloku. */
export const feasible = (ctx, b, x) => {
  const lo = Math.max(ctx.wallLeft, x - b.width + ctx.overhang);
  const hi = Math.min(ctx.wallRight - b.width, x - ctx.overhang);
  if (lo <= hi) return [lo, hi];
  const c = clamp(x - b.width / 2, 0, Math.max(0, ctx.width - b.width));
  return [c, c];
};

/** Blok má co ukázat; interval může mít jen popisek a popisek ze šablony může být prázdný. */
export const hasContent = (b) => b.rows.length > 0 || !!(b.captionNode && !b.captionNode.hidden);

/** Interval o leží uvnitř širšího intervalu b. */
export const isInside = (o, b) => o.x1 >= b.x1 - 1 && o.x2 <= b.x2 + 1 && o.x2 - o.x1 < b.x2 - b.x1 - 0.5;

/** Vystředí blok nad kotvou, pokud nenarazí na kraj karty. */
export const placeBlock = (ctx, b) => {
  const [lo, hi] = feasible(ctx, b, b.anchor);
  b.center = clamp(b.anchor - b.width / 2, lo, hi) + b.width / 2;
  b.idealCenter = b.center; // poloha bez kolizí
};
