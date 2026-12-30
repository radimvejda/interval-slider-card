# Progress graph

[← Documentation](README.md)

Set `intensity` in `graph` to an entity, for example the charging power, and the card draws its history along the
slider. The horizontal axis is one of:

- `axis: time`: how the value changed in time, from the start to the expected end of the progress or for the last hours.
- `axis: value`: between `start` and `current`, how high the value was while the slider passed each place. For a
  charging session it is the charging power at each battery level.

![Graph with the time axis](images/graph-time.png)

```yaml
graph:
  intensity: sensor.ev_power
  end_time: sensor.ev_charge_end    # optional
```

## Axis and type

`axis: value` shows the power at each battery level instead of the time:

![Graph with the value axis](images/graph-value.png)

`chart_type: line` draws a line. Here with `overlap: none`, so labels stay outside the graph:

![Line graph without overlap](images/graph-line.png)

## Options of the graph

| Option | Default | Description |
|---|---|---|
| `intensity` | | Entity whose history is drawn. The graph is off without it |
| `chart_type` | `bar` | `bar` or `line` |
| `axis` | `time` | `time`, or `value` for the slider value |
| `time_range` | `session` | Time axis only. `session`: from the start to the expected end. `hours`: the last `hours_to_show` hours |
| `hours_to_show` | 24 | Length of the `hours` range |
| `start_time` | from the history | Entity with the start of the progress, for the `session` range and the value axis |
| `end_time` | estimated | Entity with the expected end, for the `session` range |
| `width` | `position` | Time axis only. `position`: the time range is drawn from `start` to `target` (`min` and `max` when they are missing). `full`: over the whole slider |
| `overlap` | `tips` | How labels may cover the graph. `none`: not at all, labels and their lines are shifted by the height of the graph. `tips`: they may cover the bars, but no label or line reaches the end of any bar. `full`: the graph is drawn in the background and does not move them. With `tips` and `full`, automatic placement prefers the arrangement that covers the least of the graph without making the card taller |
| `label_transparency` | 50 | Transparency of the background of all labels in %, used when the graph is on |
| `color_from` | `card-background` | Color at the slider |
| `color_to` | `fulfilled` | Color at the end of the bars, and color of the line |
| `transparency` | 0 | Transparency of the graph in %, 0 is fully visible |
| `bar_gap` | 2 | Gap between bars in px |
| `max_height` | free space | Height of the highest bar in px |
| `max_layers` | free space | Height of the highest bar as the real height of this many label layers on the side of the graph. Missing layers count as single-line ones. With both limits set, the lower one applies |
| `history_popup` | false | Pointing at the graph shows the [values from history](history.md) |
| `history_intervals` | false | With `history_popup`: also the intervals that begin or end at `current` |
| `history_transparency` | 85 | Transparency of the rest of the card in % while the values from history are shown, 0 is fully visible |

## How it works

- Positive values are drawn above the slider and negative values below it, in the same scale. Each side has its own zero
  at the edge of the slider. The highest bar always has the full height.
- The intensity must be stored by the recorder, and so must the entity of `current`, except with `time_range: hours` or
  with `start_time`.
- **Start of the progress:** the time from `start_time`. Without it, or while it is unknown, the progress begins when
  `current` was last at `start` (at `min` without a start). If that is not found within the last 24 hours, the whole
  24 hours are used, so set `start_time` for a longer progress. The intensity that brought `current` to `start`, with the
  opposite sign, is left out.
- **Expected end:** the time from `end_time`. Without it, or while it is unknown, the end is estimated from the elapsed
  time and from how far `current` got between `start` and `target`.
- The start and the end can be a date and time, a time of day, a Unix timestamp, or a duration with a time unit: elapsed
  for the start, remaining for the end.
- When the progress takes longer than expected, the graph continues past `target`. At the end of the slider it starts to
  shrink to fit. Once `current` reaches `target`, the graph ends with the last non-zero intensity.
- With the value axis, a place passed more than once shows the average of all passes, positive and negative values are
  averaged separately, and time with a zero value is left out. With the time axis, a bar is the average over its time,
  including zeros.
- Lines of points and intervals, and the line of the graph, have a thin outline in the card background color.
- With a fixed or minimum card height, a graph without a height limit fills the remaining space.

## Values from history

With `history_popup: true` the graph also shows what the values were at a given time. See [Values from history](history.md).
