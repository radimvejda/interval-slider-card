# Interval slider

A Home Assistant dashboard card: a slider with up to five points (**min, start, current, target, max**)
and labelled intervals between any two of them. Start and target can be dragged. Each point and interval
can show any number of entity values with their own actions.

Typical use: an EV charging session, but the card is not tied to any integration.

The visual editor and the card messages are in **English** and **Czech**. The card follows the language set in
Home Assistant and uses English for any other language.

The editor hides options that have no effect with the other settings. Home Assistant older than 2026.8 shows them all.

## Installation

### Home Assistant Marketplace (custom repository)

1. Open the Marketplace in Home Assistant.
2. Use **Add from link** and paste the address of this repository.
3. Download **Interval slider** and reload the browser.

### Manual

1. Copy `interval-slider-card.js` to `/config/www/`.
2. Add a dashboard resource `/local/interval-slider-card.js` of type *JavaScript module*.

Use only one of the two methods, never both.

## Minimal configuration

```yaml
type: custom:interval-slider-card
current: sensor.ev_soc
target: input_number.ev_charge_limit
max: 100
intervals:
  - from: current
    to: target
    entities:
      - sensor.ev_remaining_energy
```

A full example is in [`example.yaml`](example.yaml).

## Points

`min`, `start`, `current`, `target` and `max` accept a number, an entity ID, a [template](#templates), or an object.
`min` and `max` are optional. When `min` is missing, the range begins at `start` (or 0 without a start).
When `max` is missing, the range ends at `target` (or 100 without a target). A `current` value past them extends the
range.

`start` and `target` get a draggable handle when their entity is a `number`, `input_number`,
`climate`, `fan`, `cover`, `valve`, `humidifier` or `water_heater`. The card writes only to these two entities.
The `start` handle needs `min` and the `target` handle needs `max`. Without it the handle is turned off and the card
shows a message; `show_handle: false` hides both.
With `use_entity_range: true` at `start` or `target`, the range comes from the entity: `start` sets `min` and `target` sets
`max`, and when the other of the two points is not an entity, both ends. At `current` it always sets both ends and has priority.
A `min` or `max` set in the configuration is then not used. A fan, a cover and a valve have the range 0 to 100.
With the keyboard, arrows move a handle by one step, Page Up and Page Down by a tenth of the range, and Home and End to its
limits. The value is sent after the key is released.
The two handles never cross: `start` stops at `target` and `target` stops at `start`. When the entities are set the other
way round outside the card, for example by an automation, the card draws the part between them and does not change them.
Dragging either handle puts them back in order.

## Card options

| Option | Default | Description |
|---|---|---|
| `title` | | Card title |
| `min`, `start`, `current`, `target`, `max` | | Points |
| `intervals` | | List of intervals |
| `graph` | | [Progress graph](#progress-graph) settings |
| `step` | from the entity | Step of the handles. A fan always uses its own step |
| `bar_height` | theme | Thickness in px: 2–8 thin slider, 20–80 wide slider |
| `current_color` | Tile slider color | Filled part |
| `target_color` | `current_color` | Expected part and target handle |
| `line_color` | `expected` | Leader lines |
| `font_size` | theme | Default font size of all blocks |
| `layer_gap` | 8 | Minimum gap between label layers in px |
| `short_stems` | false | Stems of outer layers end at the edge of their layer. Otherwise stems lead to the slider: behind labels they are interrupted, and at a line of another interval they end |
| `show_icon` | true | Show icons on the whole card |
| `show_name` | false | Show entity names on the whole card |
| `icon_color` | | Color of icons, used instead of the color by state. As in Home Assistant, it colors active entities only |
| `state_color` | true | Color icons by entity state |
| `theme` | | Theme for this card only |
| `min_height` | | Minimum card height in px; keeps neighbouring cards from jumping |
| `max_height` | | Maximum card height in px; labels are shortened or hidden to fit |
| `height` | | Fixed card height in px; labels are shortened or hidden to fit |
| `tap_action`, `hold_action`, `double_tap_action` | | Actions of the empty card area, and of the slider when no handle can be moved |

Colors are a Home Assistant color name (also `primary-text` and `secondary-text`), `#hex`, `rgb(...)`, `[r, g, b]`, one of the slider colors
`fulfilled`, `expected`, `out-of-range`, or `card-background`, which follows the background of the card. The last four
do not apply to `current_color` and `target_color`.

### Height in sections

In a dashboard with sections the height can also be set as the number of rows in the `Layout` tab of the card editor:

- **Rows are selected there:** the card has exactly this height, and labels are shortened or hidden to fit. `height` is not
  used, and `min_height` and `max_height` limit the number of rows that can be selected.
- **Rows are not selected:** `height` is rounded to whole rows. Without it the height follows the content.
- **Height by content is selected there:** the height in px applies as it is.

Outside sections only the height in px applies.

## Point options

All entity options below, plus:

| Option | Default | Description |
|---|---|---|
| `value` | | Number or template instead of an entity. With an entity, a template only changes the displayed text |
| `label` | | Caption of the block |
| `label_position` | `above` | `above` or `inline` |
| `show_value` | true | Show the main value |
| `entities` | | Additional values below the main one |
| `position` | `auto` | `above`, `below` or `auto` |
| `line_color` | card `line_color` | Color of the leader line |
| `block_font_size` | | Font size of the whole block |
| `show_handle` | true | `start` (needs `min`) and `target` (needs `max`) only |
| `use_entity_range` | false | `start`, `target` and `current` only: take `min` and `max` from the range of the entity |
| `current_limit` | `none` | `start` and `target` only: `min` or `max` keeps the handle on one side of the current value |

## Interval options

| Option | Default | Description |
|---|---|---|
| `from`, `to` | | `min`, `start`, `current`, `target` or `max` |
| `label` | | Caption |
| `entities` | | Values shown for the interval. An interval needs a `label` or at least one entity |
| `position` | `auto` | `above`, `below` or `auto` |
| `layer` | `auto` | Label layer `1` to `5` counted from the slider, or `auto`. See [Fixed layers](#fixed-layers) |
| `line_color` | card `line_color` | Color of the interval line |
| `block_font_size` | | Font size of the whole block |

### Fixed layers

An interval with a `layer` always stays in it:

- Intervals without a `layer` move to another layer. Points are always in layer 1, where they move to the other side of
  the slider (with `position: auto`) or sideways.
- If the text still does not fit, for example next to another interval in the same layer, it is shortened. If there is no
  room even for the shortened text, or the lines of two intervals in the same layer overlap, the interval is hidden. Of two
  overlapping intervals the wider one is hidden, unless it can move to the other side of the slider.
- Empty layers closer to the slider keep their place, each as high as a single-line label.
- With a fixed card `height`, intervals are hidden from the widest one, with or without a `layer`.

## Entity options

An entity is an entity ID, a [template](#templates), or an object.

| Option | Description |
|---|---|
| `entity` | Entity ID, optional with `value` |
| `value` | Text or template shown instead of the entity value |
| `attribute` | Show an attribute instead of the state |
| `name` | Custom name |
| `icon` | Custom icon, `false` hides it |
| `show_icon`, `show_name`, `icon_color`, `state_color` | Override the card setting. `icon_color` has priority over `state_color` |
| `font_size`, `font_weight`, `color` | Value style |
| `name_font_size`, `name_color` | Name style |
| `tap_action`, `hold_action`, `double_tap_action` | Standard Home Assistant actions (tap defaults to more info) |

## Progress graph

Set `intensity` in `graph` to an entity, for example the charging power, and the card draws its history along the
slider. The horizontal axis is one of:

- `axis: time`: how the value changed in time, from the start to the expected end of the progress or for the last hours.
- `axis: value`: between `start` and `current`, how high the value was while the slider passed each place. For a
  charging session it is the charging power at each battery level.

```yaml
graph:
  intensity: sensor.ev_power
  end_time: sensor.ev_charge_end    # optional
```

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
| `history_popup` | false | Pointing at the graph shows the [values from history](#values-from-history) |
| `history_intervals` | false | With `history_popup`: also the intervals that begin or end at `current` |
| `history_transparency` | 70 | Transparency of the rest of the card in % while the values from history are shown, 0 is fully visible |

- Positive values are drawn above the slider and negative values below it, in the same scale. Each side has its own zero
  at the edge of the slider. The highest bar always has the full height.
- The intensity must be stored by the recorder, and so must the entity of `current`, except with `time_range: hours` or
  with `start_time`.
- **Start of the progress:** the time from `start_time`. Without it, or while it is unknown, the progress begins when
  `current` was last at `start` (at `min` without a start). If that is not found within the last 24 hours, the whole
  24 hours are used, so set `start_time` for a longer progress.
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

### Values from history

With `history_popup: true`, pointing at a bar or at a point of the line shows the label of `current` with all its entities
as they were at that time, and with `history_intervals: true` also the intervals that begin or end at `current`. They
replace the present ones, the time of the bar is shown on the slider and the rest of the card is dimmed.

- **Mouse:** point at the graph. Clicks work as usual.
- **Touch:** tap the graph, or drag sideways to go through the bars. A tap elsewhere hides the values. A tap on the graph
  does not run the `tap_action` of the card; labels and handles keep their actions.
- The row of the `intensity` entity shows the average of the bar, the other rows the state in the middle of its time. With
  the value axis, the time is the one of the last pass.
- An interval that has a zero width now, for example from `current` to a `target` that was already reached, is shown when
  it had some width at that time. `start` and `target` stay where they are now.
- The entities must be stored by the recorder. Their history is loaded when the values are shown for the first time.
  Attributes take more data, because Home Assistant sends all attributes of the entity.
- The labels are placed by the usual rules, including the `position` and `layer` you set, and avoid only each other. The height of
  the card does not change: when there is not enough room, they cover the graph, and then they may reach over the card edge.
- `…` means that the value is loading, `–` that it is not known for that time.

**Templates** in the values are calculated by Home Assistant (2025.6 or newer) with the states, attributes and time of that
moment, together with any formatting and calculations. A template that cannot be calculated this way shows `–` rather than
a wrong value. Names, icons and colors from templates stay as they are now.

| Works | |
|---|---|
| States and attributes | `states('…')` also with `rounded` and `with_unit`, `states.sensor.x.state`, `state_attr`, `is_state`, `is_state_attr`, `has_value` |
| The same as filters and tests | `'sensor.x' \| states`, `'sensor.x' is is_state('on')`, `['sensor.x', 'sensor.y'] \| map('states')` |
| Time | `now()`, `utcnow()`, `today_at`, `relative_time`, `time_since`, `time_until`, `last_changed`, `last_updated` |

| Does not work | Why |
|---|---|
| `expand`, `area_entities`, `device_entities`, `floor_entities`, `label_entities`, `integration_entities`, loops over `states` or `states.sensor` | It is not known which entities belonged there at that time |
| `state_translated`, `state_attr_translated`, `closest`, `distance`, `issue`, `issues`, `config_entry_attr` | They only read the present |
| `last_reported`, `context` and `name` of an entity | They are not in the history |
| Entities and attributes that the recorder does not store | There is nothing to calculate from |
| Macros from another file (`import`) that read states or the time | The card does not see inside them |

The unit and the display precision are the present ones. `last_changed` is not known before the first change in the loaded
history.

With `history_popup` on, the visual editor shows under each of these templates whether the history supports it, or which
functions it does not support.

**Tip:** for a template that does not work, create a template sensor in Home Assistant: Settings → Devices & services →
Helpers → Create helper → Template → Sensor. Then use this sensor as the entity in the card. Home Assistant stores its
result, so its history works with any template. Note that:

- It has history only since it was created, and the recorder keeps it for 10 days by default.
- A template with `now()` is updated once a minute, unless another entity in it changes sooner.
- It is one more entity in Home Assistant.

## Templates

Home Assistant templates work in these options, wherever they appear: `value`, `name`, `label`, `icon`, and all colors
(`color`, `name_color`, `line_color`, `icon_color`, `current_color`, `target_color`, and `color_from`, `color_to` of the graph). In other options a template is not evaluated.

```yaml
start:
  entity: input_number.ev_start_soc
  entities:
    - entity: sensor.ev_session_start      # keeps the icon and more info
      value: "{{ as_timestamp(states('sensor.ev_session_start'), none) | timestamp_custom('%H:%M', true, '–') }}"
current:
  value: "{{ states('sensor.ev_energy') | float(0) / 60 * 100 }}"
  color: "{{ 'red' if is_state('binary_sensor.ev_fault', 'on') else 'green' }}"
```

- A point without an entity takes its position from the template, which must return a number. It has no handle,
  because a template cannot be written to.
- A point with an entity keeps the position and the handle of the entity, and the template only changes the displayed
  text. While the handle is being moved, the card shows the new value instead.
- An empty `icon` result shows the default icon of the entity, `{{ false }}` hides the icon. An empty color result uses
  the default color.
- Home Assistant turns a result such as `0.80` into the number `0.8`. To keep the zeros, put the unit in the template:
  `{{ '%.2f' | format(x) }} kWh`.
- The variable `user` holds the name of the logged-in user.

## Unknown options

A key with a single-letter typo is reported and the card uses the corrected one. The saved configuration changes only when
you correct it in the visual editor. Any other unknown key is kept
in the configuration, ignored, and reported.

## Changes

See [`CHANGELOG.md`](CHANGELOG.md).

## License

Copyright (C) 2026 radimvejda

This program is free software: you can redistribute it and/or modify it under the terms of the
GNU General Public License as published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version. It comes without any warranty. See [`LICENSE`](LICENSE).

## Contributing

By submitting a contribution, you license it under GPL-3.0-or-later and agree that the project owner
may also release it, as part of this project, under the MIT License in the future.
