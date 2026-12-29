import { ACTIONS } from '../constants.js';
import {
  LIST_SELECTOR,
  MULTILINE,
  NOTICE_SELECTOR,
  PAST_TEMPLATE,
  POINT_SELECTOR,
  actionsSchema,
  group,
  hasAttributes,
} from './schema.js';
import { isPast, pastEntity, pastTemplate, renderOnce, templateIds } from '../history/templates.js';
import { stringsFor } from '../strings/index.js';
import { el, isEmpty, isTemplate } from '../utils.js';

/** Vlastnosti, po jejichž změně se prvek překreslí. */
const rendered = (cls, names) =>
  names.forEach((name) =>
    Object.defineProperty(cls.prototype, name, {
      get() {
        return this[`_${name}`];
      },
      set(value) {
        this[`_${name}`] = value;
        this._render();
      },
    }),
  );

/**
 * Vlastní selektory: okno položky seznamu dostává pevné schéma, závislosti mezi poli proto umí jen vlastní prvek.
 * ha-selector vykreslí ha-selector-<typ>, ten uvnitř použije standardní selektor HA.
 */
class WrappedSelector extends HTMLElement {
  _render() {
    if (!this._selector) return;
    this._inner = this._inner || el('ha-selector', '', this);
    Object.assign(this._inner, {
      hass: this._hass,
      label: this._label,
      required: this._required,
      disabled: this._disabled,
      helper: this._helper,
      ...this._wrap(),
    });
  }
}

rendered(WrappedSelector, ['hass', 'selector', 'value', 'label', 'helper', 'required', 'disabled', 'context']);

/**
 * Nepovinné akce: tlačítko s nabídkou zbývajících akcí je z HA (ha-form-optional_actions), to ale přidané pole neumí odebrat.
 * Každá přidaná akce má proto vlastní řádek se standardním polem a košem. ha-form vykreslí ha-form-<typ>.
 */
const ICON_REMOVE = 'M19,4H15.5L14.5,3H9.5L8.5,4H5V6H19M6,19A2,2 0 0,0 8,21H16A2,2 0 0,0 18,19V7H6V19Z';

/** První prvek daného typu uvnitř prvku HA, i ve vnořených shadow DOM. */
const findInside = (root, tag) => {
  for (const node of root?.querySelectorAll('*') || []) {
    const found = node.localName === tag ? node : findInside(node.shadowRoot, tag);
    if (found) return found;
  }
  return null;
};

export class OptionalActions extends HTMLElement {
  _render() {
    if (!this._schema) return;
    if (!this._rows) this._create();
    const { schema: fields, remove } = this._schema;
    const update = (form, schema, data) =>
      Object.assign(form, {
        hass: this._hass,
        schema,
        data,
        disabled: this._disabled,
        computeLabel: this._computeLabel,
        computeHelper: this._computeHelper,
      });
    for (const field of fields) {
      const { name } = field;
      const row = (this._rows[name] = this._rows[name] || this._row(name));
      if (!isEmpty(this._data?.[name])) this._open.add(name);
      const open = this._open.has(name);
      row.node.style.display = open ? 'flex' : 'none';
      row.remove.label = `${remove}: ${this._computeLabel?.(field, this._data) || name}`;
      update(row.form, open ? [field] : [], this._data);
    }
    const rest = fields.filter(({ name }) => !this._open.has(name));
    update(this._add, rest.length ? [{ name: '', type: 'optional_actions', flatten: true, schema: rest }] : [], {});
  }

  _create() {
    this._rows = {};
    this._open = new Set();
    this._add = el('ha-form', '', this);
    // výběr z nabídky otevře vlastní řádek místo pole v prvku HA
    this._add.addEventListener(
      'wa-select',
      (e) => {
        e.stopPropagation();
        this._open.add(e.detail.item.value);
        this._render();
      },
      true,
    );
  }

  _row(name) {
    const node = el('div', '', this);
    node.style.cssText = 'gap:var(--ha-space-2,8px);margin-bottom:var(--ha-space-6,24px)';
    this.insertBefore(node, this._add);
    const form = el('ha-form', '', node);
    form.style.flex = '1';
    const remove = el('ha-icon-button', '', node);
    remove.path = ICON_REMOVE;
    remove.style.alignSelf = 'flex-start';
    // koš je na středu výběru akce: popisek je podle verze HA v něm nebo nad ním, další pole akce jsou pod ním
    new ResizeObserver(() => {
      const select = findInside(form.shadowRoot, 'ha-select')?.getBoundingClientRect();
      if (!select?.height) return;
      const top = select.top - node.getBoundingClientRect().top;
      remove.style.marginTop = `${top + (select.height - remove.offsetHeight) / 2}px`;
    }).observe(form);
    const change = (value) =>
      this.dispatchEvent(
        new CustomEvent('value-changed', { detail: { value: { [name]: value } }, bubbles: true, composed: true }),
      );
    form.addEventListener('value-changed', (e) => {
      e.stopPropagation();
      change(e.detail.value[name]);
    });
    remove.addEventListener('click', () => {
      this._open.delete(name);
      this._data = { ...this._data, [name]: undefined };
      this._render();
      change(undefined);
    });
    return { node, form, remove };
  }
}

rendered(OptionalActions, ['hass', 'schema', 'data', 'disabled', 'computeLabel', 'computeHelper']);

export class NoticeSelector extends HTMLElement {
  set selector(selector) {
    this._alert = this._alert || el('ha-alert', '', this);
    this._alert.alertType = 'warning';
    this._alert.textContent = selector[NOTICE_SELECTOR].text;
  }
}

export class PointSelector extends WrappedSelector {
  _wrap() {
    const { options: all } = this._selector[POINT_SELECTOR];
    const other = this._context?.other;
    if (this._all !== all || this._other !== other) {
      [this._all, this._other] = [all, other];
      this._select = { select: { mode: 'dropdown', options: all.filter((o) => o.value !== other) } };
    }
    // dvě stejné hranice (z YAML): hodnota se nezobrazí a okno ji nechá vybrat znovu
    return { selector: this._select, value: this._value === other ? undefined : this._value };
  }

  reportValidity() {
    return !this._required || (!isEmpty(this._value) && this._value !== this._other);
  }
}

/** Pole šablony s poznámkou, jestli ji umí spočítat i historie grafu. */
export class TemplateSelector extends WrappedSelector {
  disconnectedCallback() {
    clearTimeout(this._timer);
  }

  _wrap() {
    if (this._hass && this._checked !== this._value) {
      this._checked = this._value;
      clearTimeout(this._timer);
      this._note(null);
      if (isTemplate(this._value)) this._timer = setTimeout(() => this._check(this._value), 500);
    }
    return { selector: MULTILINE, value: this._value };
  }

  async _check(template) {
    const hass = this._hass;
    const { past: t } = stringsFor(hass.locale?.language);
    const { text, missing, imports, relative } = pastTemplate(template);
    if (missing.length)
      return this._note(
        'warning',
        `${t.missing(missing.map((name) => (name === 'states' ? t.all_states : name)).join(', '))} ${t.tip}`,
      );
    // co z textu nejde poznat, ukáže zkušební výpočet: místo hodnot z historie dostane šablona současné
    const now = await renderOnce(hass, template);
    let ok = false;
    if (now.error === undefined) {
      const entities = templateIds(hass, template, now.listeners.entities).map((id) => {
        const { state: s, attributes: a, last_updated: updated, last_changed: changed } = hass.states[id];
        return [id, pastEntity(hass, id, { s, a, t: Date.parse(updated) / 1000, changed: Date.parse(changed) / 1000 })];
      });
      ok = isPast(
        await renderOnce(hass, text, { now: Math.round(Date.now() / 1000), entities: Object.fromEntries(entities) }),
        relative,
      );
    }
    // chybu v samotné šabloně hlásí karta
    if (template !== this._value || now.error !== undefined) return;
    if (!ok) this._note('warning', `${t.present} ${t.tip}`);
    else this._note(imports ? 'info' : 'success', imports ? t.imports : t.supported);
  }

  _note(type, text) {
    this._alert = this._alert || el('ha-alert', '', this);
    this._alert.style.display = type ? 'block' : 'none';
    this._alert.style.marginTop = 'var(--ha-space-2, 8px)';
    this._alert.alertType = type || 'info';
    this._alert.textContent = text || '';
  }
}

export class ListSelector extends WrappedSelector {
  constructor() {
    super();
    this.addEventListener('show-dialog', ({ detail: { dialogParams: params } }) => {
      if (!params?.schema) return;
      const { fields, actions, remove, history } = this._selector[LIST_SELECTOR];
      const ends = Object.values(this._context || {});
      const past = history && (!ends.length || (ends.includes('current') && new Set(ends).size > 1));
      const states = Object.values(this._hass.states);
      // atribut se nabízí jen u entit, které nějaký mají
      const withAttributes = {
        field: 'entity',
        operator: 'in',
        value: states.filter(hasAttributes).map((st) => st.entity_id),
      };
      const visible = {
        ...Object.fromEntries(Object.entries(fields).map(([name, f]) => [name, f.visible])),
        attribute: [
          fields.attribute.visible,
          { condition: 'or', conditions: [withAttributes, { field: 'attribute', operator: 'exists' }] },
        ],
      };
      const all = params.schema.map((field) => ({
        ...field,
        ...(past && field.name === 'value' && { selector: PAST_TEMPLATE }),
        context: fields[field.name]?.context,
        visible: visible[field.name],
      }));
      const isAction = (f) => ACTIONS.includes(f.name);
      params.schema = [
        ...all.filter((f) => !isAction(f)),
        group('actions_group', actions, actionsSchema(all.filter(isAction), remove)),
      ];
    });
  }

  _wrap() {
    const object = this._selector[LIST_SELECTOR];
    if (this._object?.object !== object) this._object = { object };
    return { selector: this._object, value: this._value };
  }
}
