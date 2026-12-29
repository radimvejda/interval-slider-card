import { IntervalSliderCard } from './card/card.js';
import { IntervalSliderCardEditor } from './editor/editor.js';
import { ACTIONS_TYPE, LIST_SELECTOR, NOTICE_SELECTOR, POINT_SELECTOR, TEMPLATE_SELECTOR } from './editor/schema.js';
import { ListSelector, NoticeSelector, OptionalActions, PointSelector, TemplateSelector } from './editor/selectors.js';
import { stringsFor } from './strings/index.js';
import { VERSION } from './version.js';

if (!customElements.get('interval-slider-card')) {
  console.info(`interval-slider-card v${VERSION}`);
  customElements.define('interval-slider-card', IntervalSliderCard);
  customElements.define('interval-slider-card-editor', IntervalSliderCardEditor);
  customElements.define(`ha-selector-${POINT_SELECTOR}`, PointSelector);
  customElements.define(`ha-selector-${LIST_SELECTOR}`, ListSelector);
  customElements.define(`ha-selector-${TEMPLATE_SELECTOR}`, TemplateSelector);
  customElements.define(`ha-selector-${NOTICE_SELECTOR}`, NoticeSelector);
  customElements.define(`ha-form-${ACTIONS_TYPE}`, OptionalActions);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: 'interval-slider-card',
    name: 'Interval slider',
    // výběr karet ji čte až při otevření; jazyk stránky nastavuje HA
    get description() {
      return stringsFor(document.documentElement.lang).description;
    },
    preview: true,
    // odkaz „?“ v okně editoru karty
    documentationURL: 'https://github.com/radimvejda/interval-slider-card/blob/main/docs/README.md',
  });
}
