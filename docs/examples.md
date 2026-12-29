# Examples

[← Documentation](README.md)

Replace the entities with your own. A card with all options and comments is in [`example.yaml`](../example.yaml).

## Car charging

![Car charging](images/overview.png)

```yaml
type: custom:interval-slider-card
title: Car charging
current_color: green
min: 0
start: input_number.ev_start_soc
current:
  entity: sensor.ev_soc
  entities:
    - sensor.ev_range
target:
  entity: input_number.ev_charge_limit
  label: Target
max: 100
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
  - from: min
    to: max
    label: Full charge
    entities:
      - sensor.ev_charge_end
graph:
  intensity: sensor.ev_charging_power
  start_time: sensor.ev_session_start
  color_to: amber
  history_popup: true
  history_intervals: true
```

## Thermostat

![Thermostat](images/thermostat.png)

```yaml
type: custom:interval-slider-card
current_color: orange
show_icon: false
current:
  entity: climate.living_room
  attribute: current_temperature
  label: Now
target:
  entity: climate.living_room
  label: Set to
  use_entity_range: true
```

## Allowed range with two handles

`start` cannot go above the current value and `target` cannot go below it.

```yaml
type: custom:interval-slider-card
min: 0
start:
  entity: input_number.tank_low
  current_limit: max
current: sensor.tank_level
target:
  entity: input_number.tank_high
  current_limit: min
max: 100
```

## Progress of an appliance

The points come from templates, so there are no handles.

```yaml
type: custom:interval-slider-card
bar_height: 4
min: 0
current:
  value: >-
    {% set total = states('sensor.washer_total_minutes') | float(0) %}
    {{ (100 - states('sensor.washer_remaining_minutes') | float(0) / total * 100) | round if total else 0 }}
max: 100
intervals:
  - from: current
    to: max
    entities:
      - sensor.washer_remaining_minutes
```

## Last 12 hours of power

The graph covers the whole slider and does not need the history of `current`.

```yaml
type: custom:interval-slider-card
min: 0
current: sensor.battery_level
max: 100
graph:
  intensity: sensor.battery_power
  time_range: hours
  hours_to_show: 12
  width: full
```
