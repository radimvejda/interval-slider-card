# Card options

[← Documentation](README.md)

| Option | Default | Description |
|---|---|---|
| `title` | | Card title |
| `min`, `start`, `current`, `target`, `max` | | Points |
| `intervals` | | List of intervals |
| `graph` | | [Progress graph](graph.md) settings |
| `step` | from the entity | Step of the handles. A fan always uses its own step |
| `bar_height` | theme | Thickness in px: 2–8 thin slider, 20–80 wide slider |
| `current_color` | Tile slider color | Filled part |
| `target_color` | `current_color` | Expected part and target handle |
| `line_color` | `expected` | Leader lines |
| `font_size` | theme | Default font size of all blocks |
| `layer_gap` | 8 | Minimum gap between label layers in px |
| `short_stems` | false | Stems of outer layers are short and all have the same length, shorter when they would reach the end of a bar of the progress graph. Otherwise stems lead to the slider: behind labels they are interrupted, and at a line of another interval they end |
| `show_icon` | true | Show icons on the whole card |
| `show_name` | false | Show entity names on the whole card |
| `icon_color` | | Color of icons, used instead of the color by state. As in Home Assistant, it colors active entities only |
| `state_color` | true | Color icons by entity state |
| `theme` | | Theme for this card only |
| `no_background` | false | Card without background, border and padding, for example in a pop-up or inside another card. See [No frame](#no-frame) |
| `min_height` | | Minimum card height in px; keeps neighbouring cards from jumping |
| `max_height` | | Maximum card height in px; labels are shortened or hidden to fit |
| `height` | | Fixed card height in px; labels are shortened or hidden to fit |
| `tap_action`, `hold_action`, `double_tap_action` | | Actions of the empty card area, and of the slider when no handle can be moved |

## Slider shape

![Thin slider](images/thin-slider.png)

`bar_height` sets the thickness and the shape: 2–8 px is a thin slider with a round handle, 20–80 px a wide one. Without it
the slider is wide, with the thickness from the theme. The picture shows `bar_height: 4`.

## Colors

Colors are a Home Assistant color name (also `primary-text` and `secondary-text`), `#hex`, `rgb(...)`, `[r, g, b]`, one of the slider colors
`fulfilled`, `expected`, `out-of-range`, or `card-background`, which follows the background of the card. The last four
do not apply to `current_color` and `target_color`.

## No frame

`no_background: true` removes the background, border and outer padding of the card, so its content lines up with the
surroundings. Use it in a pop-up, or as a row of the Entities card:

```yaml
type: entities
entities:
  - type: custom:interval-slider-card
    no_background: true
    current: sensor.ev_soc
    target: input_number.ev_charge_limit
    max: 100
  - number.ev_charging_current
```

The padding of the pop-up itself stays, a card cannot change it. The color `card-background` is transparent.

## Height

Without a height the card is as high as its content. With `height` or `max_height` the graph gets lower first, then names and
values are shortened, and in the end the widest intervals are hidden. When the intervals
are placed, each of their labels gets as wide as the free space around it allows, also with the name of the entity, no matter how
much the other labels are shortened.

### Height in sections

In a dashboard with sections the height can also be set as the number of rows in the `Layout` tab of the card editor:

- **Rows are selected there:** the card has exactly this height, and labels are shortened or hidden to fit. `height` is not
  used, and `min_height` and `max_height` limit the number of rows that can be selected.
- **Rows are not selected:** `height` is rounded to whole rows. Without it the height follows the content.
- **Height by content is selected there:** the height in px applies as it is.

Outside sections only the height in px applies.

## Unknown options

A key with a single-letter typo is reported and the card uses the corrected one. The saved configuration changes only when
you correct it in the visual editor. Any other unknown key is kept
in the configuration, ignored, and reported.
