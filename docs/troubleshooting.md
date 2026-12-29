# Troubleshooting

[← Documentation](README.md)

| Message or problem | What to do |
|---|---|
| *The … handle is off because … is not set* | Set `min` for the start handle or `max` for the target handle, or turn on `use_entity_range`. To hide the handle on purpose, set `show_handle: false` |
| *Value is not a number* | The point needs a number. For an entity with the number in an attribute, set `attribute` |
| *Max must be greater than min* | Check both ends of the range. The handles are off until it is valid |
| *Unknown options, ignored by the card* | The option does not exist or is misspelled. See the pages with options |
| *The card uses corrected options* | A single-letter typo. Open the card editor and select **Correct**, then save |
| *Template error* | Try the template in **Developer tools → Template** |
| *The progress graph has no history of …* | The recorder does not store the entity, or the entity is new. Check the `recorder` settings |
| *The progress graph needs an entity in the current value* | `current` is a number or a template. Select an entity, or set `start_time` (time axis only), or `time_range: hours` |
| The graph begins too early | The start was not found in the last 24 hours. Set `start_time` |
| Labels are shortened or missing | The card has a limited height or little width. Raise `height` or `max_height`, or see [how labels are placed](intervals.md#how-labels-are-placed) |
| An interval is missing | Its two points have the same value, it has no label and no entity, or it does not fit in its fixed `layer` |
| `–` in the values from history | The value of that time is not known. See [templates in history](history.md#templates-in-history) |
| An old version is still shown after an update | Reload the page without the cache, or clear the cache of the app: **Settings → Companion app → Debugging → Reset frontend cache** |

The version in use is in the browser console: `interval-slider-card v…`.
