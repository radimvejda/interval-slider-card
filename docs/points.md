# Points

[← Documentation](README.md)

![Five points of the slider](images/points.png)

The slider has up to five points. The part from `start` to `current` is filled, the part from `current` to `target` is lighter,
and the rest is the background.

`min`, `start`, `current`, `target` and `max` accept a number, an entity ID, a [template](templates.md), or an object.
`min` and `max` are optional. When `min` is missing, the range begins at `start` (or 0 without a start).
When `max` is missing, the range ends at `target` (or 100 without a target). A `current` value past them extends the
range.

## Handles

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

## Range from the entity

![A thermostat with the range taken from its entity](images/thermostat.png)

```yaml
type: custom:interval-slider-card
current:
  entity: climate.living_room
  attribute: current_temperature
  label: Now
target:
  entity: climate.living_room
  label: Set to
  use_entity_range: true     # 7 to 35 °C, from the thermostat
```

## Options of a point

All [entity options](entities.md), plus:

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
