# Entities and actions

[← Documentation](README.md)

An entity is an entity ID, a [template](templates.md), or an object.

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

```yaml
current:
  entity: sensor.ev_soc
  entities:
    - sensor.ev_range                  # only the value and the icon
    - entity: sensor.ev_charging_power
      name: Power
      font_size: 12
      icon_color: amber
      tap_action:
        action: navigate
        navigation_path: /energy
```

The value has the unit, precision and number format set in Home Assistant. Actions of the empty card area are in the
[card options](card.md).
