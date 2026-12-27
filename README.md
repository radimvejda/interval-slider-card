# Interval slider

A Home Assistant dashboard card: a slider with up to five points (**min, start, current, target, max**)
and labelled intervals between any two of them. Start and target can be dragged. Each point and interval
can show any number of entity values with their own actions.

Typical use: an EV charging session, but the card is not tied to any integration.

The visual editor and the card messages are in **English** and **Czech**. The card follows the language set in
Home Assistant and uses English for any other language.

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

`min`, `start`, `current`, `target` and `max` accept a number, an entity ID, or an object.
`min` and `max` are optional. When `min` is missing, the range begins at `start` (or 0 without a start).
When `max` is missing, the range ends at `target` (or 100 without a target).

`start` and `target` get a draggable handle when their entity is a `number`, `input_number`,
`climate`, `fan` or `cover`. The card writes only to these two entities.
The `start` handle needs `min` and the `target` handle needs `max`. Without it the handle is turned off and the card
shows a message; `show_handle: false` hides both.
The two handles never cross: `start` stops at `target` and `target` stops at `start`.

## Card options

| Option | Default | Description |
|---|---|---|
| `title` | | Card title |
| `min`, `start`, `current`, `target`, `max` | | Points |
| `intervals` | | List of intervals |
| `unit` | from the entities | Unit of the point values |
| `step` | from the entity | Step of the handles |
| `bar_height` | theme | Thickness in px: 2–8 thin slider, 20–80 wide slider |
| `current_color` | Tile slider color | Filled part |
| `target_color` | `current_color` | Expected part and target handle |
| `line_color` | `expected` | Leader lines |
| `font_size` | | Default font size of all blocks |
| `layer_gap` | 8 | Minimum gap between label layers in px |
| `short_stems` | false | Outer stems end at the edge of their layer |
| `show_icon` | true | Show icons |
| `show_name` | false | Show entity names |
| `state_color` | true | Color icons by entity state |
| `theme` | | Theme for this card only |
| `keep_height` | false | The card only grows, so neighbouring cards do not jump |
| `min_height` | | Minimum card height in px |
| `height` | | Fixed card height in px; labels are shortened or hidden to fit |
| `tap_action`, `hold_action`, `double_tap_action` | | Actions of the empty card area |

Colors are a Home Assistant color name, `#hex`, `rgb(...)`, `[r, g, b]`, or one of the slider colors
`fulfilled`, `expected`, `out-of-range`.

## Point options

All entity options below, plus:

| Option | Default | Description |
|---|---|---|
| `value` | | Fixed number instead of an entity |
| `label` | | Caption of the block |
| `label_position` | `above` | `above` or `inline` |
| `show_value` | true | Show the main value |
| `entities` | | Additional values below the main one |
| `position` | `auto` | `above`, `below` or `auto` |
| `line_color` | card `line_color` | Color of the leader line |
| `block_font_size` | | Font size of the whole block |
| `show_handle` | true | `start` (needs `min`) and `target` (needs `max`) only |
| `current_limit` | `none` | `start` and `target` only: `min` or `max` keeps the handle on one side of the current value |

## Interval options

| Option | Default | Description |
|---|---|---|
| `from`, `to` | | `min`, `start`, `current`, `target` or `max` |
| `label` | | Caption |
| `entities` | | Values shown for the interval |
| `position` | `auto` | `above`, `below` or `auto` |
| `line_color` | card `line_color` | Color of the interval line |
| `block_font_size` | | Font size of the whole block |

## Entity options

An entity is an entity ID or an object.

| Option | Description |
|---|---|
| `entity` | Entity ID |
| `attribute` | Show an attribute instead of the state |
| `name` | Custom name |
| `unit` | Custom unit |
| `icon` | Custom icon, `false` hides it |
| `show_icon`, `show_name`, `state_color` | Override the card setting |
| `font_size`, `font_weight`, `color` | Value style |
| `name_font_size`, `name_color` | Name style |
| `tap_action`, `hold_action`, `double_tap_action` | Standard Home Assistant actions (tap defaults to more info) |

## Unknown options

A key with a single-letter typo is corrected and reported on the card. Any other unknown key is kept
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
