import { el } from '../utils.js';

// některé prvky HA načítá až s kartami, které je používají, proto se o ně v případě potřeby požádá
let requested = false;

export const loadHaElement = (tag) => {
  if (requested || customElements.get(tag) || !window.loadCardHelpers) return;
  requested = true;
  window.loadCardHelpers().then((h) => h.createCardElement({ type: 'entities', entities: [] }));
};

/** Klepnutí, podržení a dvojklik rozpozná stejný prvek HA jako u vestavěných karet (kruh při podržení, zrušení posunutím). */
export const bindHaActions = (target, options) => {
  const bind = () => {
    const handler = document.body.querySelector('action-handler') || el('action-handler', '', document.body);
    handler.bind(target, options);
  };
  if (customElements.get('action-handler')) {
    bind();
  } else {
    loadHaElement('action-handler');
    customElements.whenDefined('action-handler').then(bind);
  }
};

export const hasAction = (action) => !!action && action.action !== 'none';
