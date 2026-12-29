const DAY = 86400;
const ORDER = { DMY: ['day', 'month', 'year'], MDY: ['month', 'day', 'year'], YMD: ['year', 'month', 'day'] };

/** Datum v pořadí z profilu uživatele, oddělovače podle jazyka jako v HA. */
const formatDate = (date, { language, date_format: format }, options) => {
  const formatter = new Intl.DateTimeFormat(format === 'system' ? undefined : language, {
    ...options,
    day: 'numeric',
    month: 'numeric',
  });
  const order = ORDER[format];
  if (!order) return formatter.format(date);
  const parts = formatter.formatToParts(date);
  const last = parts[parts.length - 1];
  const values = order.map((type) => parts.find((p) => p.type === type)?.value).filter(Boolean);
  return values.join(parts.find((p) => p.type === 'literal').value) + (last.type === 'literal' ? last.value : '');
};

const formatTime = (date, { language, time_format: format }, options) =>
  new Intl.DateTimeFormat(format === 'system' ? undefined : language, {
    ...options,
    hour: 'numeric',
    minute: '2-digit',
    ...(format === '12' ? { hourCycle: 'h12' } : format === '24' ? { hourCycle: 'h23' } : {}),
  }).format(date);

/**
 * Čas t (v sekundách) ve formátu a časovém pásmu z profilu uživatele, tak přesně, jak to dává smysl pro graf se sloupci
 * columns: pod minutu na sloupec i sekundy, od jednoho dne na sloupec jen datum. Datum se přidá, když graf neleží celý
 * v dnešním dni, rok, když neleží celý v letošním roce. Všechny sloupce grafu tak mají stejný formát.
 */
export const formatMoment = (t, columns, { locale, config }, now = Date.now() / 1000) => {
  const profile = locale || {};
  const timeZone = profile.time_zone === 'server' ? config?.time_zone : undefined;
  const step = Math.max(...columns.map((c) => c.to - c.from)); // krajní sloupce můžou být kratší
  const edges = [columns[0].from, columns[columns.length - 1].to, now].map((s) => new Date(s * 1000));
  const differs = (options) => new Set(edges.map((d) => d.toLocaleDateString('en', { timeZone, ...options }))).size > 1;
  const date = new Date(t * 1000);
  const texts = [];
  if (step >= DAY - 1 || differs())
    texts.push(formatDate(date, profile, { timeZone, ...(differs({ year: 'numeric' }) && { year: 'numeric' }) }));
  if (step < DAY - 1) texts.push(formatTime(date, profile, { timeZone, ...(step < 59.5 && { second: '2-digit' }) }));
  return texts.join(' ');
};
