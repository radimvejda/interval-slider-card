# Intervals

[← Documentation](README.md)

![Two intervals with values](images/intervals.png)

An interval connects two points and shows values that belong to the part between them. An interval with a zero width is hidden.

```yaml
intervals:
  - from: start
    to: current
    entities:
      - sensor.ev_session_energy
      - sensor.ev_session_cost
  - from: current
    to: target
    entities:
      - sensor.ev_time_to_target
```

## Options of an interval

| Option | Default | Description |
|---|---|---|
| `from`, `to` | | `min`, `start`, `current`, `target` or `max` |
| `label` | | Caption |
| `entities` | | Values shown for the interval. An interval needs a `label` or at least one entity |
| `position` | `auto` | `above`, `below` or `auto` |
| `layer` | `auto` | Label layer `1` to `5` counted from the slider, or `auto`. See [Fixed layers](#fixed-layers) |
| `line_color` | card `line_color` | Color of the interval line |
| `block_font_size` | | Font size of the whole block |

## How labels are placed

The card looks for an arrangement in which all labels fit and the card is as low as possible:

- Points are next to the slider, intervals in layers farther from it. A wider interval is farther than the ones inside it.
- With `position: auto` a label can be above or below the slider. The card keeps the side while the values change, unless
  another arrangement is noticeably better.
- When there is not enough width, labels move sideways, long texts are shortened, and `min` and `max` are hidden first.
- `layer_gap` in the card options sets the gap between layers.

## Fixed layers

![Fixed layers with short vertical lines](images/layers.png)

```yaml
short_stems: true
intervals:
  - { from: start, to: target, label: Layer 2, layer: 2 }
  - { from: min, to: target, label: Layer 3, layer: 3 }
```

An interval with a `layer` always stays in it:

- Intervals without a `layer` move to another layer. Points are always in layer 1, where they move to the other side of
  the slider (with `position: auto`) or sideways.
- If the text still does not fit, for example next to another interval in the same layer, it is shortened. If there is no
  room even for the shortened text, or the lines of two intervals in the same layer overlap, the interval is hidden. Of two
  overlapping intervals the wider one is hidden, unless it can move to the other side of the slider.
- Empty layers closer to the slider keep their place, each as high as a single-line label.
- With a fixed card `height`, intervals are hidden from the widest one, with or without a `layer`.
