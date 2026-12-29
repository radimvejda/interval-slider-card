import { CARD_BACKGROUND } from './colors.js';
import { INSET } from './constants.js';

export const STYLES = `
hui-view-container,
ha-card {
  display: block;
}
ha-card {
  box-sizing: border-box;
  overflow: hidden;
}
/* bez pozadí: obsah lícuje s okolím, místo kolem něj nechává to, v čem karta je */
.no-background {
  --rsc-surface: transparent;
  background: none;
  backdrop-filter: none;
  box-shadow: none;
  border: none;
  border-radius: 0;
}
.no-background > .card-header {
  padding-top: 0;
  padding-inline: 0;
}
.no-background > .card-content {
  padding: 0;
}
/* pevná výška: nejdřív se zkracují a mizí názvy a popisky, potom hodnoty a nakonec další řádky;
   wide = popisek intervalu rozšířený do volného místa, named = i s názvy */
.stage.fit1 .block:not(.wide) .name,
.stage.fit1 .block:not(.wide) .caption {
  max-width: 80px;
}
.stage.fit2 .block:not(.wide) .name,
.stage.fit2 .block:not(.wide) .caption {
  max-width: 36px;
}
.stage.fit3 .block:not(.named) .name,
.stage.fit3 .caption:not(:only-child) {
  display: none;
}
.stage.fit4 .block:not(.wide) .value {
  max-width: 52px;
}
.stage.fit5 .row ~ .row {
  display: none;
}
.stage {
  position: relative;
  width: 100%;
}
svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  overflow: visible;
}
line {
  stroke: var(--rsc-line);
  stroke-width: 1;
}
.from {
  stop-color: var(--rsc-graph-from);
  stop-opacity: var(--rsc-graph-from-opacity);
}
.to {
  stop-color: var(--rsc-graph-to);
}
.area {
  opacity: 0.4;
}
/* obrys čar v barvě pozadí; všechny obrysy leží pod všemi čarami, takže nepřekryjí ani čáru těsně vedle */
.halo {
  fill: none;
  stroke-linejoin: round;
  stroke-linecap: round;
}
.halo line,
.halo path {
  stroke: ${CARD_BACKGROUND};
}
/* bez pozadí se obrysy a místo pod popisky z grafu vyříznou maskou */
mask .halo > * {
  stroke: #000;
}
.under rect {
  opacity: var(--rsc-label-opacity);
}
.halo line {
  stroke-width: 3;
}
.halo path {
  stroke-width: 4;
}
.curve {
  fill: none;
  stroke: var(--rsc-graph-to);
  stroke-width: 2;
  stroke-linejoin: round;
  stroke-linecap: round;
}
.bar {
  position: absolute;
  left: ${INSET}px;
  right: ${INSET}px;
  height: var(--rsc-box);
  touch-action: pan-y;
}
.track {
  position: absolute;
  left: 0;
  right: 0;
  top: 50%;
  height: var(--rsc-track);
  transform: translateY(-50%);
  border-radius: var(--rsc-radius);
  overflow: hidden;
}
.track::before {
  content: "";
  position: absolute;
  inset: 0;
  background: var(--rsc-bg);
  opacity: var(--rsc-bg-opacity);
}
.seg {
  position: absolute;
  top: 0;
  bottom: 0;
  border-radius: var(--rsc-seg-radius);
}
.seg.cur {
  background: var(--rsc-current);
}
.seg.tgt {
  background: color-mix(
    in srgb,
    var(--rsc-target) calc(var(--control-slider-background-opacity, 0.2) * 100%),
    ${CARD_BACKGROUND}
  );
}
.block {
  position: absolute;
  z-index: 1;
  width: max-content;
  max-width: 100%;
  box-sizing: border-box;
  text-align: center;
  line-height: 1.3;
  display: flex;
  flex-direction: column;
  align-items: center;
  font-size: var(--rsc-font, var(--ha-font-size-m, 14px));
  --rsc-bg-text: ${CARD_BACKGROUND};
  text-shadow:
    1px 0 var(--rsc-bg-text),
    -1px 0 var(--rsc-bg-text),
    0 1px var(--rsc-bg-text),
    0 -1px var(--rsc-bg-text);
}
/* každý řádek má vlastní pozadí, vedle kratších řádků tak zůstane graf vidět */
.caption,
.row {
  background: color-mix(in srgb, var(--rsc-bg-text) var(--rsc-label-opacity), transparent);
  border-radius: var(--ha-border-radius-sm, 4px);
}
.caption {
  font-size: 0.85em;
  color: var(--secondary-text-color);
  padding: 0 3px;
  box-sizing: border-box;
}
.row {
  display: flex;
  gap: 4px;
  align-items: center;
  justify-content: center;
  width: max-content;
  max-width: 100%;
  min-width: 0;
  min-height: 20px;
  box-sizing: border-box;
  border: 0;
  padding: 0 4px;
  font: inherit;
  font-size: inherit;
  color: var(--primary-text-color);
  white-space: nowrap;
  text-shadow: inherit;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}
button.row {
  cursor: pointer;
}
button.row:hover {
  background: var(--secondary-background-color);
}
.row:focus-visible,
.thumb:focus-visible {
  outline: 2px solid var(--primary-color);
}
.icon {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  overflow: hidden;
  line-height: 0;
  --mdc-icon-size: 16px;
  color: var(--secondary-text-color);
}
state-badge.icon {
  line-height: 16px;
  border-radius: 50%;
  color: var(--state-icon-color, #44739e);
}
.icon > * {
  display: flex;
  flex: none;
  width: 16px;
  height: 16px;
  --mdc-icon-size: 16px;
}
.name,
.value {
  min-width: 0;
  padding: 4px 0;
  margin: -4px 0;
  white-space: nowrap;
}
.name {
  color: var(--secondary-text-color);
  font-size: 0.85em;
  flex: 0 10 auto;
  overflow: hidden;
  text-overflow: ellipsis;
}
.value {
  flex: 0 1 auto;
  overflow: hidden;
  text-overflow: ellipsis;
}
.wide .name {
  flex-shrink: 1000;
}
.caption {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* střed textu (ne řádku) na jedné lince s ikonou, kde to prohlížeč umí */
@supports (text-box: trim-both cap alphabetic) {
  .name,
  .value {
    text-box: trim-both cap alphabetic;
  }
}
.thumb:disabled {
  pointer-events: none;
  cursor: default;
}
/* hodnoty z historie: leží nad kartou a jen se zobrazují, klepnutí patří popiskům a úchytům pod nimi */
.hit {
  position: absolute;
  touch-action: pan-y pinch-zoom;
}
.past {
  position: absolute;
  inset: 0;
  z-index: 3;
  display: none;
  pointer-events: none;
  --rsc-label-opacity: 100%;
}
.stage.history .past {
  display: block;
}
.stage.history > :not(.past) {
  opacity: var(--rsc-history-opacity);
}
.stage.history .gone {
  opacity: 0;
}
.past line {
  stroke: color-mix(in srgb, var(--rsc-current) 55%, ${CARD_BACKGROUND});
}
.past .mark {
  fill: var(--rsc-graph-to);
  stroke: none;
}
.past line.mark {
  stroke: var(--rsc-graph-to);
  stroke-width: 2;
}
.past circle.mark {
  stroke: ${CARD_BACKGROUND};
  stroke-width: 2;
}
.when {
  position: absolute;
  transform: translate(-50%, -50%);
  padding: 0 6px;
  border-radius: var(--ha-border-radius-pill, 9999px);
  white-space: nowrap;
  font-size: var(--ha-font-size-s, 12px);
  line-height: 1.5;
  background: var(--primary-text-color);
  color: var(--ha-card-background, var(--card-background-color, #fff));
}
ha-card.outgrown {
  overflow: visible;
  z-index: 2;
}
@media (prefers-reduced-motion: no-preference) {
  .stage > * {
    transition: opacity 0.12s;
  }
}
.alerts {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.alerts:not(:empty) {
  margin-bottom: 8px;
}
.thumb {
  position: absolute;
  z-index: 2;
  width: 44px;
  margin-left: -22px;
  border: 0;
  background: none;
  padding: 0;
  cursor: ew-resize;
  touch-action: pan-y;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.thumb::after {
  content: "";
  flex: none;
}
.wide .thumb::after {
  width: 4px;
  height: calc(var(--rsc-box) * 0.5);
  border-radius: 2px;
  background: #fff;
}
.wide .thumb.target::after {
  box-shadow: 0 0 0 1px var(--rsc-target);
}
.thin .thumb.start::after {
  background: var(--rsc-start);
}
.thin .thumb::after {
  width: var(--rsc-hsize);
  height: var(--rsc-hsize);
  border-radius: 50%;
  background: var(--rsc-thumb);
}
`;
