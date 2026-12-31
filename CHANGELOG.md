# Changelog

All notable changes to this card. Every change is added under **Unreleased** as part of the same work and moves
under a version number when that version is prepared. The release notes of a full release begin with the summary in the section
**Since the last full release** of its version, followed by the collapsed sections of all versions since that release. Those of
a pre-release are the sections since the last release of any kind, without the summary.

## Unreleased

## 1.16.3

### Fixed

- Progress graph with `overlap: tips` and `short_stems`: the vertical lines of outer layers are now counted among the parts that
  must not reach the end of a bar. When they would, the layer moves farther from the slider, the automatic height of the
  graph gets lower, or an interval with `position: auto` moves to the other side, whichever keeps the card lower.
- With `short_stems`, the vertical lines keep their length when the graph moves their layer. Before, they got longer.

## 1.16.1

### Fixed

- Progress graph with the value axis: the first bars no longer include the intensity from before the start of the
  progress. For example, the power used while driving was drawn below the slider right after charging began. This applied
  with a known `start_time` and also without it or while it was unknown.
- Progress graph on both axes: when the start is found in the history, the intensity with the opposite sign, which brought
  `current` to `start`, does not belong to the progress.
- Progress graph with the value axis: the intensity from before a short unknown state of `current` is no longer lost when the
  same value returns.

## 1.16.0

### Since the last full release

- **No frame**: the new option `no_background` removes the background, border and padding of the card, so it uses the whole
  width of a pop-up or of another card.

### Added

- Option `no_background` (**No frame** in the section *Card appearance* of the editor). The key is the same as in the
  built-in Clock and Date cards, which keep their padding. Labels, lines and the progress graph have no patches in the color
  of the card then, so the card fits any background.

## 1.15.2

### Since the last full release

The main changes since 1.3.0:

- **Progress graph** between `start` and `current`: bars or a line with the history of an entity, along the slider value or
  along the time.
- **Values from history**: point at the graph or tap it to see what the values of the card were at that moment, including
  templates.
- **Card height**: fixed, minimum or maximum, or rows in dashboards with sections. Labels are shortened to fit, and an interval can
  be kept in a chosen layer.
- **Handles** also for `valve`, `humidifier` and `water_heater`. The range can be taken from the entity with `use_entity_range`.
- **Look and actions like in the built-in cards**: values with the precision and unit of the entity, the standard card header
  and slider thickness, the same behavior of actions, more theme colors and `icon_color`.
- **Visual editor** divided into sections. It hides options that have no effect (Home Assistant 2026.8 or newer).
- **Documentation** with pictures and examples, opened by the `?` in the card editor.

**Update your configuration**

- Home Assistant 2026.4 or newer is required.
- The option `unit` of the card, points and listed entities was removed: the unit comes from the entity. For another unit use a
  template in `value`, for example `value: "{{ states('sensor.energy') }} kWh"`.
- The option `keep_height` was removed. Use `min_height` with a height in px.

### Changed

- The lowest supported version of Home Assistant is 2026.4, and HACS does not install the card in older ones. It is the
  first version whose color picker in the visual editor offers the colors of the slider, such as `Expected`.
- Card with a limited height: when the intervals are placed, each of their labels gets as wide as the free space around it allows,
  no matter how much the other labels are shortened. Names of entities stay where there is room for them, and a label that does
  not fit in a narrow interval is placed above its line when the layer is high enough. The height of the card and the placement of
  the intervals do not change.

### Repository

- The release notes of a full release begin with a summary of the changes since the last full release. The changes of the
  versions are collapsed below it.

## 1.15.1

### Fixed

- Card with a limited height: the value or label of an interval is shortened only when it is wider than the interval. Before, all
  long values were shortened to the same small width, even with free space around them.

## 1.15.0

### Changed

- Values from history with the time axis: the slider shows the one moment the labels belong to, instead of the time range of the
  bar. It is as precise as the bars of the graph: with seconds, with minutes, or only the date. All bars of a graph use the
  same format, and the date follows the date format of the Home Assistant profile.
- Values from history with the value axis: no time is shown.

## 1.14.3

### Changed

- The default `history_transparency` is 85 % instead of 70 %. A value set in the configuration still applies.

## 1.14.2

### Fixed

- Editor: the button that removes an added action is centered on the action field. It was too low in Home Assistant versions
  that show the label inside the field.

## 1.14.1

### Changed

- The source code is divided into files in `src`, and `interval-slider-card.js` is built from them. Nothing changes in how the
  card looks, works or is installed.
- Releases are made by the *Prepare release* workflow on GitHub: it tests and builds the card and publishes the release with
  its description. See `docs/development.md`.

## 1.14.0

### Added

- Documentation of the card in `docs`, with pictures, examples and troubleshooting. The `?` in the title of
  the card editor opens it.

### Fixed

- Values from history: labels of the present that the shown values cover are hidden again. Since 1.12.1 both were visible over
  each other.

## 1.13.1

### Changed

- Faster card: finding the places of the labels after a change of a value takes about a third of the time with a progress
  graph, and dragging a handle about two thirds. Nothing changes in how the card looks or works.

## 1.13.0

### Added

- `history_transparency` in `graph`, in the visual editor `Card transparency in history`: how transparent the rest of the
  card is while the values from history are shown. The default 70 % is the same as before.

## 1.12.1

### Changed

- Values from history: the labels are placed by the same rules as the other labels of the card, as if `current` were at the
  pointed bar, instead of staying in the layers of the present labels. A `layer` set for an interval still applies. While
  going through the bars, labels stay on their side of the slider as long as they fit there.

## 1.12.0

### Added

- Values from history: more templates are calculated for the past. New are `states` with `rounded` and `with_unit`,
  functions used as filters and tests (`'sensor.x' | states`, `map('states')`), `last_changed`, `last_updated`, `today_at`,
  `relative_time`, `time_since` and `time_until`. What still does not work, and why, is in the README.
- Visual editor: with `history_popup` on, a note under a template says whether the history supports it, or which functions
  it does not support.
- README: how to use a template sensor for templates that the history does not support.

### Fixed

- Values from history: a template that counts all entities (`states | length`) shows `–` instead of the present number.
- Visual editor, window of an interval: a point selected in `From` or `To` is no longer offered in the other one.

## 1.11.0

### Added

- Values from history (`history_popup` in `graph`): pointing at the progress graph with the mouse, or tapping it, shows the
  `current` label with all its entities as they were at that time, in the place of the bar. The bar, or the point of the
  line, is highlighted, its time is shown on the slider and the rest of the card is dimmed. Dragging sideways on a touch
  screen goes through the bars.
- `history_intervals` in `graph` also shows the intervals that begin or end at `current`, including those that have a zero
  width now but had some at that time.
- Templates in these labels are calculated with the states, attributes and time of that moment. A template that cannot be
  calculated this way shows `–`, as does an entity without history.

### Changed

- With `history_popup` on, a tap on the graph on a touch screen shows the values instead of running the `tap_action` of
  the card. The other actions, and clicks with a mouse, work as before.

## 1.10.0

### Changed

- With `short_stems` off, a stem ends at the first horizontal line of another interval instead of crossing it. Behind labels
  it is still only interrupted.
- Visual editor: hold and double tap actions are added with one button with a menu again, as in the built-in cards. Each
  added action has a button that removes only that action.

## 1.9.0

### Added

- Visual editor: an added hold or double tap action can be removed with a button.

### Changed

- With `short_stems` off, stems lead to the slider again. They are interrupted behind labels and lines of the layers
  between, and the two stems of an interval no longer have the same length.
- Visual editor: `use_entity_range` of `current` disables the one of `start` and `target`, and the other way round. A note
  names the point that blocks it, and an option that is on can always be turned off.
- Visual editor: the note about the used range also names the point.
- Visual editor: the labels of `show_icon`, `show_name` and `icon_color` of the card say that they apply to the whole card.

### Fixed

- Moving a handle was slow when the content did not fit in the height of the card. The arrangement of labels is now kept
  while the handle moves, and it is calculated again after release.

## 1.8.0

### Added

- Option `max_height`: the card can be lower, and labels are shortened and hidden so that it is not higher.
- `use_entity_range` also for `current`, when its entity has a range. Both `min` and `max` are then taken from it.
- Dashboards with sections: the card fills the number of rows selected in the `Layout` tab, and labels are shortened and
  hidden to fit. The other way round, `height` sets the default number of rows, and `min_height` and `max_height` limit it.
  When the rows are selected in `Layout`, the visual editor shows the height disabled with a note.
- The handles can control `valve`, `humidifier` and `water_heater`.
- Visual editor: a note names the entity whose range is used, and a warning is shown when the graph does not fit in the
  height of the card.

### Changed

- `use_entity_range` at `start` or `target` sets both ends of the range when the other of the two points is not an entity.
- The wide slider is 42 px thick by default, the same as in the Tile card, and its corners follow
  `--ha-card-features-border-radius`.
- An entity that is unavailable or unknown shows its state as the value, and the slider turns gray without a warning.
- Values of points are formatted by Home Assistant: with the precision and the unit of the entity and the number format of
  the user.
- Actions work as in the built-in cards. The hold action runs after release, a circle is shown while holding, and moving
  the finger cancels it.
- A tap on the slider runs the tap action of the card when no handle can be moved.
- A handle starts to move after 10 px sideways, and a vertical swipe that begins on it scrolls the page.
- Visual editor: the card height is one field with a type (fixed, minimum, maximum), and the hold and double tap actions are
  added with a button.

### Removed

- Option `unit` of the card, points and listed entities. The unit comes from the entity. For another unit use a template
  in `value`.
- Option `keep_height`. Use `min_height`.

### Fixed

- An action set to `none` no longer blocks or delays the tap, and a row without any action is not clickable.
- A change of the precision or the number format in Home Assistant is shown right away.
- `disabled` and `metadata`, which belong to Home Assistant, are not reported as unknown options.

## 1.7.0

### Added

- Option `use_entity_range` for `start` and `target`: `min` and `max` are taken from the range of the entity. In the visual
  editor (`Use entity range`) they are then shown filled in and disabled. The editor turns the option on when an entity
  is selected and the end of the range is not set yet.
- Colors `primary-text` and `secondary-text`.
- An interval can have only a `label`, without entities.
- Keyboard: Page Up and Page Down move a handle by a tenth of the range.
- Visual editor: a note with the entities that a handle can control.

### Changed

- The card title is the standard card header of Home Assistant, so it is larger and the card with a title is higher.
- `theme` is applied the same way as Home Assistant does it for views, including derived colors and the base of dark
  themes.
- The default font size of labels follows the theme.
- Keyboard: a value is sent after the key is released, not with every press.
- Visual editor: options with several choices are dropdowns, the attribute is selected from a list and is shown only for
  entities that have attributes, and the actions in the window of a listed entity are in a collapsed section.
- Visual editor: default actions, colors and the gap between layers are shown as selected. Custom colors from YAML are
  shown too.
- Visual editor: the text of an interval is named `Label`, the same as for points.
- Visual editor: typos are only reported when the editor opens. They are corrected with the next change or with the
  button `Correct`.

### Fixed

- The handle of a fan moves by the speed steps of the fan. The option `step` does not apply to it.
- Visual editor: the default line color of an interval was shown as `Expected` even when the card had another
  `line_color`, and `Expected` could not be selected.

## 1.6.0

### Added

- Option `icon_color` for the card, points and listed entities. It is used instead of the color by state. As in Home
  Assistant, inactive entities keep the theme color.

### Changed

- Visual editor, window of a listed entity: options that have no effect with the other settings are hidden, and the color
  and the font size of the value are next to the value.
- Visual editor: the color of the value is named `Value text color`.

### Fixed

- Visual editor: `show_icon`, `show_name` and `state_color` set to `true` or `false` in YAML are shown as selected.

## 1.5.0

### Added

- Interval option `layer` (`1` to `5`, in the visual editor `Layer`): the interval always stays in this layer. Points and
  intervals without a layer make room for it. When that is not enough, its text is shortened or the interval is hidden.
  Empty layers closer to the slider keep their place. Without the option the card picks the layer as before.

## 1.4.10

### Changed

- Visual editor, window of an interval: `From` and `To` are dropdowns, and a point selected in one of them is not offered
  in the other. An interval with the same point on both sides has to be corrected before it is saved.
- Visual editor: intervals are listed by their first and then by their second point, no matter when they were added. The
  order in the configuration is updated with the next change in the editor and has no effect on the card.
- Messages about an interval name its points instead of its number.

## 1.4.9

### Changed

- Visual editor, window of a listed entity: `Attribute` is right below `Entity`, and the three actions have the heading
  `Actions`. The action fields are now `On tap`, `On hold` and `On double tap` in the whole editor.
- Czech texts use the word "posuvník" for the slider.

## 1.4.8

### Changed

- Visual editor: the options are in the sections `Slider`, `Points`, `Intervals`, `Progress graph`, `Card appearance` and
  `Card interactions`. The slider thickness, its colors and the step are in `Slider`, and the card height is in
  `Card appearance`. The configuration does not change.

## 1.4.7

### Changed

- Visual editor: options that have no effect with the other settings are hidden instead of disabled. The form is updated
  right after a change, without waiting for Home Assistant to return the saved configuration.
- Visual editor, progress graph: the two choices of the horizontal axis are explained, the start and the expected end are
  next to each other as `From` and `To`, the number of hours is next to the time range, and the width, the maximum
  height and the gap between bars are together in `Graph size`.
- Visual editor: `Show handle` is available even when the required `min` or `max` is missing, so the handle can be turned
  off as the message on the card suggests.

### Fixed

- Without `max`, the slider ends at `current` when it is past `target`, and without `min` it begins at `current` when it
  is below `start`. The current value and the progress graph were cut off at the end of the slider before.

## 1.4.6

### Fixed

- When `target` is below `start`, for example after a change outside the card, the part between them is drawn, including
  the progress graph, and the range without `min` or `max` stays valid.
- With `target` below `start`, dragging a handle moves that handle, not the other one, and puts the two back in order.
- `start` and `target` stay in order when the other one changes while a handle is being dragged.
- Next to the other handle, a handle stops at a value that matches its step and the limits of its entity.

## 1.4.5

### Changed

- Automatic placement of points and intervals prefers the arrangement in which labels cover the least of the progress
  graph, as long as the card does not get taller. It applies to `overlap: tips` and `overlap: full`.
- `overlap: tips` keeps a larger gap between the ends of the bars and the interval lines and point labels, so a part of
  the vertical line is always visible above the bars.

## 1.4.4

### Changed

- The entities of the progress graph are set in its own section: `intensity`, `start_time` and `end_time` in `graph`
  replace `graph_role` on points and listed entities. The entities do not have to be shown on the card.
- `transparency` replaces `opacity`, and `label_transparency` replaces `label_opacity`: 0 % is fully visible.
- New defaults of the graph: `axis` is `time` and `color_to` is `fulfilled`.
- `max_layers` uses the real height of the label layers on the card instead of a standard single-line height.
- `hours_to_show` applies only to the `hours` time range. The start of the progress is searched for in the last 24 hours.
- Visual editor: options that have no effect with the other settings are disabled, in the graph, points, card appearance
  and card height.

### Update your configuration

- Move the entity with `graph_role: intensity` to `intensity` in `graph`, `graph_role: start` to `start_time` and
  `graph_role: end` to `end_time`, and remove `graph_role`.
- Replace `opacity` with `transparency` and `label_opacity` with `label_transparency`, and subtract the value from 100.
- To keep the slider value on the horizontal axis, set `axis: value`.

## 1.4.3

### Added

- Time axis of the progress graph, `axis: time`. The slider value stays the default axis.
- `time_range` for the time axis: `session` from the start to the expected end of the progress, or `hours` for the last
  `hours_to_show` hours.
- The start and the expected end can be marked on any value with `graph_role: start` and `graph_role: end`. Otherwise the
  start is found in the history, and the end is estimated from the elapsed time and the distance to the target. A marked
  start also limits the graph with the value axis.
- `width` for the time axis: `position` draws the time range from `start` to `target`, and past the target when the
  progress takes longer, `full` draws it over the whole slider.

### Changed

- `graph_role: intensity` replaces `intensity: true`. In the editor it is one list, `Use in the progress graph`.

### Update your configuration

- Replace `intensity: true` with `graph_role: intensity`.

## 1.4.2

### Added

- Color `card-background`, in the editor `Card background`: follows the background of the card, also when the theme
  changes. It is available wherever the slider colors are.

### Changed

- `overlap: none` only shifts the labels by the height of the graph. The vertical lines keep their length and no longer
  run down to the slider along the graph.
- `overlap: tips` keeps the ends of the bars clear of vertical and horizontal lines too, not only of labels.
- New defaults of the graph: `color_from` is `card-background`, `color_to` is `expected` and `label_opacity` is 50.
  Without a graph the label background stays opaque.

### Update your configuration

- To keep the look of 1.4.1, set `color_from: expected`, `color_to: fulfilled` and `label_opacity: 100` in `graph`.

## 1.4.1

### Added

- `label_opacity` in `graph`, in the editor `Label background opacity`: makes the background of all labels translucent.

### Changed

- `overlap` replaces `labels` in `graph`: `none` keeps all labels beyond the graph, `tips` (default) lets them cover the
  bars as long as the end of every single bar stays visible, and `full` draws the graph in the background without moving
  them.
- Labels moved beyond the graph keep a larger distance from it.
- Every row of a label has its own background instead of one common box, so less of the graph is covered.
- The gradient of the graph starts with the color of the part up to the target instead of the card background. The
  editor shows both default colors.
- Lines of points, intervals and the graph have a thin outline in the card background color, so that they stay visible
  over the bars. The outline never covers a neighbouring line.
- The height of the graph does not change while a handle is being moved.

### Fixed

- Saving in the visual editor no longer drops a custom `line_color` such as `#ff0000`, or a custom color of the graph.

### Update your configuration

- Remove `labels` from `graph` and set `overlap` instead: `none` for `push`, `tips` for `ends`, `full` for `overlap`.

## 1.4.0

### Added

- Progress graph between `start` and `current`: bars or a line showing how high a chosen value was while the slider
  passed each place, for example the charging power at each battery level. The value is marked with `intensity: true`
  on a point or on any listed entity. Positive values are drawn above the slider, negative values below it.
- Option `graph` with the type, two gradient colors, opacity, gap between bars, maximum height in px or in label layers,
  the length of the history, and the way points and intervals make room for the graph.
- The colors of the graph accept templates.
- Visual editor: a `Progress graph` section, and `Intensity for the progress graph` for points and entities.
- The card reports a graph without an entity, without recorded history, or with more than one marked value.

### Repository

- Planned changes are listed in `TODO.md`.

## 1.3.0

### Added

- Templates, evaluated live by Home Assistant. They work in `value`, `name`, `label`, `icon` and in every color option
  of points, intervals and their entities, and in the card colors. Any text with `{{ … }}` or `{% … %}` in these options
  is a template.
- `value` for entities listed under a point or an interval: a text or a template shown instead of the entity value.
  The entity is then optional.
- A point can take its position from a template. When it also has an entity, the entity keeps the position and the
  handle, and the template only changes the displayed text.
- A failed template, or a point template that does not return a number, is reported on the card.
- Visual editor: `Value` accepts a number or a template for all points, and is available for entities.

### Fixed

- A `min` or `max` whose value is not available no longer shows the substitute end of the range as its value.

### Repository

- The description of a new GitHub release is filled in automatically from this file, with the changes of all
  versions since the last full release, or for a pre-release since the last release of any kind. A description written
  by hand is kept.

## 1.2.1

### Changed

- A long start, current or target label no longer pushes its neighbour away from the point it belongs to. The long
  label is shortened with an ellipsis instead, to no less than half of its width. The closer the points are, the less it
  is shortened: labels of points close together, and labels of similar length, still move apart as before.

## 1.2.0

### Changed

- The target handle needs `max`, just as the start handle needs `min`. Without it the handle is turned off
  and the card shows a message. The start handle now shows this message too.
- `max` is optional in the same way as `min`: when it is missing, the range ends at `target`, and no `max` label is
  shown. It no longer defaults to 100, except when there is no target either.
- The target handle is shown only for an entity the card can control, same as the start handle. A sensor or a fixed
  number no longer gets a handle that cannot be moved.
- An equal start and target no longer cause a range warning when `min` or `max` is not set.

### Added

- Visual editor: a fixed value can be entered for the target, same as for the start, and `Show handle` says which
  point it requires.

### Update your configuration

- If you use a target without `max`, add `max: 100` to keep the previous range and the target handle.
- If you use a controllable start without `min`, set `min`, or set `show_handle: false` on the start to hide the message.

## 1.1.0

### Added

- English localization of the visual editor and card messages. The card follows the language set in Home Assistant:
  Czech stays in Czech, any other language uses English.

## 1.0.1

First public release.

- Slider with up to five points: min, start, current, target and max
- Draggable start and target handles
- Labelled intervals between any two points, each showing any number of entities
- Automatic label placement above or below the slider
- Colors and icons follow the Home Assistant theme
- Visual editor (Czech only)
