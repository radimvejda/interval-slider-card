# Interval slider

A Home Assistant dashboard card: a slider with up to five points (**min, start, current, target, max**)
and labelled intervals between any two of them. Start and target can be dragged. Each point and interval
can show any number of entity values with their own actions.

![Interval slider](docs/images/overview.png)

Typical use: an EV charging session, but the card is not tied to any integration.

The visual editor and the card messages are in **English** and **Czech**. The card follows the language set in
Home Assistant and uses English for any other language.

The editor hides options that have no effect with the other settings. Home Assistant older than 2026.8 shows them all.

## Requirements

Home Assistant **2026.4** or newer. It is the first version whose color picker offers the colors of the slider in the visual
editor.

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

The visual editor offers all options. A full example is in [`example.yaml`](example.yaml).

## Documentation

- [Overview and the first card](docs/README.md)
- [Points](docs/points.md), [intervals](docs/intervals.md), [entities and actions](docs/entities.md), [card options](docs/card.md)
- [Progress graph](docs/graph.md) and [values from history](docs/history.md)
- [Templates](docs/templates.md)
- [Examples](docs/examples.md) and [troubleshooting](docs/troubleshooting.md)
- [Development](docs/development.md)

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
