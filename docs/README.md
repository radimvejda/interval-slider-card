# Interval slider: documentation

![Interval slider](images/overview.png)

The card shows a value on a slider together with where it started, where it should get, and what belongs to the parts
between them. Everything can be set in the visual editor; the pages below also give the names of the options for YAML.

| Page | What is in it |
|---|---|
| [Points](points.md) | `min`, `start`, `current`, `target`, `max`, handles and their limits |
| [Intervals](intervals.md) | Values between two points, label placement and layers |
| [Entities and actions](entities.md) | Values, names, icons and actions |
| [Card options](card.md) | Slider shape, colors, height |
| [Progress graph](graph.md) | History of an entity along the slider |
| [Values from history](history.md) | What the values were at a point of the graph |
| [Templates](templates.md) | Where templates work and what they return |
| [Examples](examples.md) | Complete cards to copy |
| [Troubleshooting](troubleshooting.md) | Messages of the card and what to do |
| [Development](development.md) | Source code, build and release |

## First card

1. [Install the card](../README.md#installation) and reload the browser.
2. On a dashboard select **Edit** → **Add card** → **Interval slider**.
3. In **Points** open **Current value** and select an entity with a number.
4. In **Target** select an entity that can be set, for example a `number`. To get a handle, set also **Maximum**, or turn on
   **Use entity range**.
5. In **Intervals** add an interval, select its two points and the entities to show.
6. In **Progress graph** select the entity whose history you want to see. This step is optional.

The editor hides options that have no effect with the other settings.
