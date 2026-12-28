# To do

Planned changes, not implemented yet. A finished item is removed from here and recorded in
[CHANGELOG.md](CHANGELOG.md).

1. **Choose the layer of an interval.** An option to place an interval in a specific layer, for cases where a fixed
   layout is wanted. Today the card picks the layer itself.
2. **Optional priority of points and intervals.** Today it is fixed: `start`, `current` and `target` are always shown,
   while `min` and `max` are shortened or hidden when there is not enough room. Intervals are placed from the widest to
   the narrowest.
3. **Smoother display of template results (optional).** Decide after 1.3.0 is tested in Home Assistant whether this is
   needed. The flash described below was found by reading the code, not observed.
   - After the card loads, template values are empty at first and the labels rearrange once when the results arrive.
     Proposal: show the labels only with the first template results.
   - When the template of a `start` or `target` point depends on the value being dragged, the old text may flash briefly
     after the handle is released and Home Assistant confirms the value. Proposal: keep the set number until a new
     template result arrives.
   - Both with a short time limit, so that a slow template does not block the card. Rendering as a whole must not wait,
     as dragging would stutter.
4. **Past values in the progress graph.** Hover or click on a bar, or on a point of the line, shows the values that
   applied at that moment: the slider position, the intensity and the time.
5. **Czech wording, for the next version.** Translate "slider" as "posuvník" in all Czech texts of the editor and the
   card (section titles, labels, options, help and messages), in the correct grammatical form. The card name and the
   configuration keys stay.
