/* Napodobenina Home Assistantu pro testy v prohlížeči: pevný čas, pár entit, historie za poslední hodiny a prvky HA. */
(() => {
  const RealDate = Date;
  const NOW = RealDate.parse('2026-06-10T12:00:00Z');
  window.Date = class extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : [NOW]));
    }
    static now() {
      return NOW;
    }
  };

  const elements = [
    'ha-card',
    'ha-icon',
    'ha-state-icon',
    'ha-alert',
    'ha-form',
    'ha-selector',
    'ha-icon-button',
    'ha-button',
  ];
  elements.forEach((name) => customElements.define(name, class extends HTMLElement {}));
  customElements.define(
    'action-handler',
    class extends HTMLElement {
      bind() {}
    },
  );

  const entity = (id, state, unit, attributes) => [
    id,
    {
      entity_id: id,
      state: String(state),
      attributes: { friendly_name: id, ...(unit && { unit_of_measurement: unit }), ...attributes },
      last_changed: new RealDate(NOW - 60000).toISOString(),
      last_updated: new RealDate(NOW - 60000).toISOString(),
    },
  ];
  const states = Object.fromEntries([
    entity('sensor.level', 50, '%'),
    entity('sensor.power', 7, 'kW'),
    entity('sensor.energy', 20, 'kWh'),
    entity('input_number.start', 20, '%', { min: 0, max: 100, step: 5 }),
    entity('input_number.target', 80, '%', { min: 0, max: 100, step: 1 }),
  ]);

  // před hodinou začalo nabíjení z 20 %, každé dvě minuty přibylo procento
  const history = (id) => {
    const now = NOW / 1000;
    const record = (s, ago) => ({ s: String(s), lu: now - ago * 60, a: states[id]?.attributes });
    if (id === 'sensor.level')
      return [record(20, 600), ...Array.from({ length: 30 }, (_, i) => record(21 + i, 58 - 2 * i))];
    if (id === 'sensor.power') return [record(0, 600), record(7, 60)];
    return Array.from({ length: 20 }, (_, i) => record(i + 1, 60 - 3 * i));
  };

  window.calls = []; // služby, které karta zavolala
  window.makeHass = (changes = {}) => {
    const all = { ...states };
    Object.entries(changes).forEach(([id, state]) => {
      all[id] = { ...all[id], state: String(state) };
    });
    return {
      states: all,
      entities: {},
      language: 'en',
      locale: { language: 'en', number_format: 'language', time_format: '24', time_zone: 'local' },
      themes: {},
      config: { unit_system: {}, time_zone: 'UTC' },
      user: { name: 'Test' },
      localize: () => '',
      formatEntityState: (st, state = st.state) => [state, st.attributes.unit_of_measurement].filter(Boolean).join(' '),
      formatEntityAttributeValue: (st, name) => String(st.attributes[name]),
      callService: async (...args) => {
        window.calls.push(args);
      },
      connection: {
        subscribeMessage: async (callback, message) => {
          const answer =
            message.type === 'history/stream'
              ? { states: Object.fromEntries(message.entity_ids.map((id) => [id, history(id)])) }
              : { result: 'from template', listeners: { all: false, time: false, domains: [], entities: [] } };
          queueMicrotask(() => callback(answer));
          return () => {};
        },
      },
    };
  };

  window.settle = async (frames = 4) => {
    for (let i = 0; i < frames; i++) await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
  };
  /** Karta s danou konfigurací, vykreslená na stránce. */
  window.showCard = async (config, width = 500) => {
    document.body.textContent = '';
    window.calls.length = 0;
    const box = document.createElement('div');
    box.style.width = `${width}px`;
    document.body.append(box);
    const card = document.createElement('interval-slider-card');
    card.setConfig({ type: 'custom:interval-slider-card', ...config });
    card.hass = window.makeHass();
    box.append(card);
    await window.settle();
    window.card = card;
    window.root = card.shadowRoot;
  };
})();
