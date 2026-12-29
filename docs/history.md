# Values from history

[← Documentation](README.md)

![Values at the pointed bar](images/history.png)

```yaml
graph:
  intensity: sensor.ev_power
  history_popup: true
  history_intervals: true      # also the intervals that begin or end at current
  history_transparency: 85     # transparency of the rest of the card in %
```

With `history_popup: true`, pointing at a bar or at a point of the line shows the label of `current` with all its entities
as they were at that time, and with `history_intervals: true` also the intervals that begin or end at `current`. They
replace the present ones and the rest of the card is dimmed. With the time axis, the slider shows which time they belong to.

- **Mouse:** point at the graph. Clicks work as usual.
- **Touch:** tap the graph, or drag sideways to go through the bars. A tap elsewhere hides the values. A tap on the graph
  does not run the `tap_action` of the card; labels and handles keep their actions.
- The row of the `intensity` entity shows the average of the bar, the other rows the state in the middle of its time.
- **Time axis:** the time on the slider is the middle of the bar. It is as precise as the bars: with seconds for bars shorter than
  a minute, only the date for bars of a day or longer. The date is added when the graph does not lie within today, the year
  when it does not lie within this year. The format follows your Home Assistant profile.
- **Value axis:** no time is shown. When the slider passed the place more than once, the labels belong to the last pass.
- An interval that has a zero width now, for example from `current` to a `target` that was already reached, is shown when
  it had some width at that time. `start` and `target` stay where they are now.
- The entities must be stored by the recorder. Their history is loaded when the values are shown for the first time.
  Attributes take more data, because Home Assistant sends all attributes of the entity.
- The labels are placed by the usual rules, including the `position` and `layer` you set, and avoid only each other. The height of
  the card does not change: when there is not enough room, they cover the graph, and then they may reach over the card edge.
- `…` means that the value is loading, `–` that it is not known for that time.

## Templates in history

Templates in the values are calculated by Home Assistant (2025.6 or newer) with the states, attributes and time of that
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

### Template sensor instead

For a template that does not work, create a template sensor in Home Assistant: Settings → Devices & services →
Helpers → Create helper → Template → Sensor. Then use this sensor as the entity in the card. Home Assistant stores its
result, so its history works with any template. Note that:

- It has history only since it was created, and the recorder keeps it for 10 days by default.
- A template with `now()` is updated once a minute, unless another entity in it changes sooner.
- It is one more entity in Home Assistant.
