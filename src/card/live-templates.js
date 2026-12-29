import { isTemplate } from '../utils.js';

/** Šablony z konfigurace, které průběžně vyhodnocuje Home Assistant. */
export class LiveTemplates {
  constructor(card) {
    this.card = card;
    this.used = new Map(); // text šablony → místo v konfiguraci
    this.results = new Map(); // text šablony → { value, entities } nebo { error }
    this.subscriptions = new Map(); // text šablony → odhlášení
  }

  /** Šablony nové konfigurace; výsledky těch, které v ní zůstaly, platí dál. */
  use(templates) {
    this.used = templates;
    this.results = new Map([...this.results].filter(([template]) => templates.has(template)));
  }

  /** Přihlásí k odběru šablony z konfigurace a odhlásí ty, které už nejsou potřeba (i po odebrání karty ze stránky). */
  sync() {
    const wanted = this.card.isConnected && this.card.hass && this.card.config ? [...this.used.keys()] : [];
    this.subscriptions.forEach((off, template) => {
      if (wanted.includes(template)) return;
      this.subscriptions.delete(template);
      off();
    });
    for (const template of wanted.filter((x) => !this.subscriptions.has(x))) {
      let active = true;
      const set = (result) => {
        if (!active) return;
        this.results.set(template, result);
        this.card.queueUpdate();
      };
      const sub = this.card.hass.connection.subscribeMessage(
        (msg) => {
          if (!('error' in msg)) set({ value: msg.result, entities: msg.listeners?.entities });
          else if (msg.level === 'ERROR') set({ error: msg.error });
        },
        {
          type: 'render_template',
          template,
          variables: { user: this.card.hass.user?.name },
          strict: true,
          report_errors: true,
        },
      );
      sub.catch((e) => set({ error: e.message }));
      this.subscriptions.set(template, () => {
        active = false;
        sub
          .then((unsubscribe) => unsubscribe())
          .catch(() => {
            /* odběr nevznikl nebo je spojení zavřené */
          });
      });
    }
  }

  /** Hodnota volby; u šablony její výsledek, prázdný dokud nepřijde nebo když šablona selže. */
  value(v) {
    return isTemplate(v) ? (this.results.get(v)?.value ?? '') : v;
  }
}
