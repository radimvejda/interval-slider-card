# Templates

[← Documentation](README.md)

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

Templates in the [values from history](history.md#templates-in-history) have their own rules.
