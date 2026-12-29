# Development

[← Documentation](README.md)

The source code is in `src`. The build joins it into `interval-slider-card.js` in the root of the repository, which is the file
that is installed. Do not edit that file by hand. It is not minified, so it can be read and debugged in the browser.

```bash
npm ci            # once
npm run format    # formats the source code and tests
npm run build     # writes interval-slider-card.js
npm run watch     # builds after every change
npm test          # tests the source code and the built card
```

The tests of the built card need Chrome. To use another Chromium, set its path in `BROWSER_PATH`.

Commit only the change in `src`. The built file in the repository is the one of the last release, and the
[Prepare release](#release) workflow replaces it. The *Validate* workflow builds and tests every pushed change.

To try a change in Home Assistant, copy `interval-slider-card.js` to `/config/www/` and add it as a resource, see
[manual installation](../README.md#manual).

## Structure

| Folder or file | What is in it |
|---|---|
| `index.js` | Registration of the card, its editor and the form elements |
| `version.js` | Version number |
| `config/` | Options and defaults, check of the configuration, card height |
| `card/card.js` | The card element: configuration, states, values of the points. It owns the parts below |
| `card/blocks.js`, `card/appearance.js` | Elements of the labels, colors and slider shape |
| `card/labels.js` | Measures the labels and finds an arrangement that fits the card height |
| `card/drawing.js` | Draws the graph, labels and their lines |
| `card/handles.js` | Slider bar and handles, and sending of the value |
| `card/graph-history.js` | Subscription to the history and the data of the graph |
| `card/history-popup.js` | Values from history |
| `card/live-templates.js`, `card/formatter.js`, `card/moment.js`, `card/alerts.js` | Templates, formatted values and times, messages |
| `layout/` | Placement of the labels, without access to the page |
| `graph/` | Calculation of the bars and times, without access to the page |
| `history/templates.js` | Rewrites templates so that Home Assistant calculates them for the past |
| `editor/` | Visual editor: form schema and form elements |
| `strings/` | English and Czech texts |
| `ha/` | Domains of Home Assistant and its elements |

## How the card is drawn

1. `setConfig` checks the configuration and creates the elements.
2. A new `hass` runs `update` only when an entity used by the card, the theme or the number format has changed.
3. `update` reads the values, sets texts and colors, and calls `labels.update`.
4. `labels.update` measures all labels at once and passes their sizes to `layout/search.js`. It tries the sides of the labels
   and several ways of placing them, and selects the one with the lowest cost. The result is kept until a size or a position
   changes.
5. When labels are shortened because of the card height, `layout/widen.js` widens each label of an interval to the free space
   around it. The arrangement does not change.
6. `drawing` and `handles` apply the result.

While a handle is moved, the last arrangement is kept as long as the labels fit, so a move does not search again.

## Adding an option

1. Add the key in `config/options.js`, and its default when it has one.
2. Add the field in `editor/schema.js` and its texts in both files in `strings/`.
3. Describe it in these pages and in `example.yaml`, and add it to `CHANGELOG.md`.

## Supported Home Assistant

The lowest supported version is in `hacs.json` and in the [README](../README.md#requirements). When a change needs a newer one, raise
it in both and record it in `CHANGELOG.md`. What the card needs from Home Assistant now:

| Since | What | Where it is used |
|---|---|---|
| 2026.8 | Conditions `visible` in forms | The editor hides options that have no effect. Older versions show them all |
| 2026.4 | `extra_options` of the color selector | Colors of the slider in the editor. This sets the lowest version |
| 2025.7 | `fields` and `multiple` of the object selector | Lists of intervals and entities in the editor |
| 2025.6 | `as_function` in templates | Templates in values from history |

## Release

1. Change the version in `src/version.js` and move the changes in `CHANGELOG.md` under it.
2. For a full release, begin the section of the version with `### Since the last full release`: a short summary of the changes since
   that release, and what has to be updated in the configuration. Pre-releases leave it out.
3. On GitHub open **Actions → Prepare release → Run workflow**, select the branch and the release type, and run it.

| Type | Branch | Tag |
|---|---|---|
| `beta` | usually `dev` | `v1.2.3-beta`, marked as a pre-release |
| `full` | `main` only | `v1.2.3` |

The workflow checks that the version is described in `CHANGELOG.md` and not released yet, tests and builds the card, commits the
built file to the branch and publishes the release of that commit. The description lists the changes of all versions since the
last release. For a full release it begins with the summary, and the changes of all versions since the last full release are
collapsed below it. When a check fails, nothing is committed or published.

Do not create releases by hand: the built file could be older than the source code.
