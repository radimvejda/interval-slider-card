// jako v ostatních kartách HA: název barvy motivu, hex / rgb(...) nebo pole [r, g, b]
const THEME_COLORS = new Set([
  'primary',
  'accent',
  'disabled',
  'primary-text',
  'secondary-text',
  'red',
  'pink',
  'purple',
  'deep-purple',
  'indigo',
  'blue',
  'light-blue',
  'cyan',
  'teal',
  'green',
  'light-green',
  'lime',
  'yellow',
  'amber',
  'orange',
  'deep-orange',
  'brown',
  'light-grey',
  'grey',
  'dark-grey',
  'blue-grey',
  'black',
  'white',
]);

// barvy, které používá sám slider; nabízejí se v editoru vedle standardních barev HA
export const SLIDER_FILL = 'var(--control-slider-color, var(--state-icon-color, #44739e))';

// --rsc-surface nastavuje jen karta bez pozadí
export const CARD_BACKGROUND = 'var(--rsc-surface, var(--ha-card-background, var(--card-background-color, #fff)))';
export const tint = (c) =>
  `color-mix(in srgb, ${c} calc(var(--control-slider-background-opacity, .2) * 100%), ${CARD_BACKGROUND})`;

export const SLIDER_COLORS = {
  fulfilled: 'var(--rsc-current)', // vyplněná část (start → aktuální)
  expected: tint('var(--rsc-target)'), // očekávaný úsek (aktuální → cíl)
  'out-of-range': tint('var(--rsc-bg)'), // mimo rozsah (podklad)
  'card-background': CARD_BACKGROUND,
};

// barva samotného slideru nemůže odkazovat sama na sebe
export const ownColor = (c) => (c in SLIDER_COLORS ? undefined : color(c));

export const colorText = (c) => (Array.isArray(c) ? `rgb(${c.join(',')})` : c);

export const color = (value) => {
  const c = colorText(value);
  if (SLIDER_COLORS[c]) return SLIDER_COLORS[c];
  return THEME_COLORS.has(c) ? `var(--${c}-color, ${c})` : c;
};
