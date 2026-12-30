import { GRAPH_DEFAULTS } from '../config/options.js';
import { GRAPH, graphSegments, timeColumns, valueColumns } from '../graph/columns.js';
import { mergeHistory, sessionStart, toTime } from '../graph/time.js';
import { makeCtx } from '../layout/geometry.js';
import { clamp, isNum, ordered } from '../utils.js';

/** Historie entit pro graf průběhu a sloupce, které se z ní kreslí. */
export class GraphHistory {
  constructor(card) {
    this.card = card;
  }

  /** Bez historie aktuální hodnoty nejde kreslit podle hodnoty ani najít začátek průběhu, pokud není nastavený. */
  get needsCurrent() {
    const { axis, time_range: range } = this.card.graphMode;
    return axis === 'value' || (range === 'session' && !this.card.config.graph.start_time);
  }

  /** Entity, jejichž historii graf čte: intenzita a aktuální hodnota (i jako záloha, když nastavený začátek není znám). */
  sources() {
    const { axis, time_range: range } = this.card.graphMode;
    const { current } = this.card.sources;
    const extra = this.needsCurrent || ((axis === 'value' || range === 'session') && current?.entity);
    return [{ entity: this.card.config.graph.intensity }, ...(extra ? [current] : [])];
  }

  /** Kolik hodin historie graf čte. */
  get hours() {
    const { axis, time_range: range } = this.card.graphMode;
    return axis === 'time' && range === 'hours'
      ? Number(this.card.config.graph.hours_to_show) || GRAPH_DEFAULTS.hours_to_show
      : GRAPH.SEARCH;
  }

  /** Začátek (start_time) nebo konec (end_time) průběhu z entity v sekundách; undefined = není nastavený nebo známý, null = není to čas. */
  time(key, near) {
    const st = this.card.hass.states[this.card.config.graph[key]];
    if (!st || ['unknown', 'unavailable', ''].includes(st.state)) return undefined;
    const { has_date: dated, timestamp, unit_of_measurement: unit } = st.attributes;
    // u input_datetime s datem je přesný čas v atributu, stav je v časovém pásmu serveru
    return toTime(dated && timestamp ? timestamp : st.state, {
      unit,
      changed: Date.parse(st.last_updated) / 1000 || Date.now() / 1000,
      dir: key === 'start_time' ? -1 : 1,
      near,
    });
  }

  /** Přihlásí k odběru historii intenzity a podle potřeby i aktuální hodnoty; HA pak posílá i nové změny. */
  sync() {
    const wanted = this.card.isConnected && this.card.hass && this.card.config?.graph.intensity;
    const sources = wanted ? this.sources() : [];
    // nastavený začátek může být dřív
    const since = () => {
      const now = Date.now() / 1000;
      return Math.min(now - this.hours * 3600, this.time('start_time', now) ?? now);
    };
    const key =
      wanted && sources.every((s) => s?.entity)
        ? JSON.stringify([this.hours, ...sources.map((s) => [s.entity, s.attribute])])
        : '';
    if (key === (this.key || '') && !(key && since() < this.since - 60)) return;
    this.since = key && since();
    this.key = key;
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.data = null;
    this.card.popup.reset();
    if (!key) return;
    const history = { lists: sources.map(() => []) };
    const done = () => {
      this.data = history;
      this.card.queueUpdate();
    };
    this.unsubscribe = this.stream(
      sources.map((s) => s.entity),
      sources.some((s) => s.attribute),
      since,
      (records) => {
        history.lists = sources.map(({ entity, attribute }, i) =>
          mergeHistory(
            history.lists[i],
            records(entity).map((e) => {
              const raw = attribute ? e.a?.[attribute] : e.s;
              return { ...e, v: isNum(raw) ? Number(raw) : null };
            }),
            since(),
          ),
        );
        done();
      },
      (e) => {
        history.error = e.message;
        done();
      },
    );
  }

  /** Odebírá historii entit od času since(); add dostane funkci, která vrátí nové záznamy entity. Vrátí odhlášení. */
  stream(ids, attributes, since, add, fail) {
    let active = true;
    let start;
    const sub = this.card.hass.connection.subscribeMessage(
      ({ states }) => {
        // stav platný už na začátku má místo času poslední změny začátek historie
        if (active)
          add((id) =>
            (states[id] || []).map(({ lu: t, lc = t, s, a }) => ({
              t,
              s,
              a,
              changed: Math.abs(t - start) < 0.01 ? undefined : lc,
            })),
          );
      },
      {
        type: 'history/stream',
        entity_ids: [...new Set(ids)],
        // po obnovení spojení se zpráva posílá znovu, okno historie se přitom má počítat od té chvíle
        get start_time() {
          start = since();
          return new Date(start * 1000).toISOString();
        },
        minimal_response: !attributes,
        no_attributes: !attributes,
        significant_changes_only: !attributes,
      },
    );
    sub.catch((e) => {
      if (active) fail(e);
    });
    return () => {
      active = false;
      sub
        .then((unsubscribe) => unsubscribe())
        .catch(() => {
          /* odběr nevznikl nebo je spojení zavřené */
        });
    };
  }

  /** Sloupce grafu pro šířku W, nebo null, když se graf nekreslí. */
  columns(W) {
    const { min, max, current } = this.card.values;
    if (!this.data?.lists[0].length || !(max > min)) return null;
    const [intensity, history] = this.data.lists;
    const c = this.card.config.graph;
    const gap = c.chart_type === 'line' ? 0 : Math.max(0, Number(c.bar_gap ?? GRAPH_DEFAULTS.bar_gap));
    const { toX } = makeCtx(W, this.card.values, this.card.config);
    const { axis, time_range: range, width } = this.card.graphMode;
    const now = Date.now() / 1000;
    const start = clamp(this.card.values.start ?? min, min, max);
    const target = clamp(this.card.values.target ?? max, min, max);
    const since = (pauses) =>
      this.time('start_time', now) ??
      (history && current !== null
        ? sessionStart(history, intensity, start, current, (max - min) / 200, pauses)
        : null);
    const pitch = GRAPH.BAR + gap;
    if (axis === 'value') {
      if (!history.length || current === null) return null;
      const segments = graphSegments(history, intensity, since(true) ?? now, now);
      return valueColumns(segments, start, clamp(current, min, max), {
        toX,
        gap,
        pitch,
      });
    }

    let [from, end, until] = [now - this.hours * 3600, now, now];
    if (range === 'session') {
      from = since();
      if (from === null || from >= now) return null;
      // po dosažení cíle průběh končí s poslední intenzitou, dál už se graf nezhušťuje
      const last = intensity.findLastIndex((e) => e.v);
      if (current !== null && target > start && current >= target && intensity[last + 1]?.t > from)
        until = intensity[last + 1].t;
      end = this.time('end_time', from) ?? null;
      if (end === null || end <= from) {
        // odhad: zbytek cesty k cíli potrvá v poměru k dosud uplynulému času; při pohybu od cíle odhadnout nejde
        const done = current === null ? -1 : (current - start) / (target - start);
        if (done >= 0 && done < 0.005) return null;
        end = done > 0 ? from + (until - from) / done : until;
      }
    }
    const [x, to] = (width === 'full' ? [min, max] : ordered({ start, target })).map(toX);
    // když průběh trvá déle, graf pokračuje za cíl; na konci slideru se začne zhušťovat
    const scale = Math.min((to - x) / (end - from), (toX(max) - x) / (until - from));
    return scale > 0
      ? timeColumns(intensity, { from, until, anchor: range === 'session' ? from : 0, x, scale, pitch, gap })
      : null;
  }
}
