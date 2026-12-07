/* Local Home Assistant custom panel. No build step or external resources. */
const PRESETS = { none: "Manuell", eco: "Eco", comfort: "Komfort", boost: "Boost", away: "Abwesend" };
const TARGET_STEP = 0.5;
const TARGET_MIN = 5;
const TARGET_MAX = 30;
const TARGET_DEBOUNCE = 400;
const TARGET_CONFIRM_TIMEOUT = 10000;
const NUMBERS = [
  ["tolerance", "Hysterese", "°C", 0.1, 2, 0.1],
  ["trend_window", "Trend-Zeitfenster", "Min.", 30, 60, 1],
  ["inertia", "Trägheitsfaktor", "Faktor", 0, 2, 0.1],
  ["lookahead", "Maximale Vorlaufzeit", "Min.", 0, 240, 5],
  ["cycle_minutes", "PWM-Zyklus", "Min.", 30, 60, 1],
  ["minimum_on", "Mindestlaufzeit der Ventile", "s", 60, 1800, 30],
  ["minimum_off", "Mindestruhezeit der Ventile", "s", 60, 1800, 30],
  ["proportional_band", "Proportionalband", "°C", 0.5, 5, 0.1],
  ["integral_hours", "Integrationszeit", "h", 1, 24, 0.5],
  ["calibration_interval", "Mindestintervall der Kalibrierung", "s", 300, 86400, 1],
  ["calibration_threshold", "Mindeständerung des Offsets", "°C", 0.1, 5, 0.1],
  ["window_open_delay", "Verzögerung bis zum Abschalten", "s", 0, 3600, 1],
  ["window_close_delay", "Verzögerung bis zur Wiederherstellung", "s", 0, 3600, 1],
  ["frost_temperature", "Frostschutz-Sollwert", "°C", 5, 15, 0.5],
  ...Object.entries(PRESETS).map(([key, label]) => [`preset_${key}`, `${label}: Sollwert`, "°C", 5, 35, 0.5]),
];
const DEVICE_NUMBERS = [
  ["calibration_min", "Minimaler Offset", "°C", -10, 0, 0.1],
  ["calibration_max", "Maximaler Offset", "°C", 0, 10, 0.1],
  ["calibration_step", "Schrittweite", "°C", 0.1, 1, 0.1],
];
const CONTROL_VALUES = { tolerance: 0.2, trend_window: 45, inertia: 1, lookahead: 180, cycle_minutes: 45, minimum_on: 300, minimum_off: 300, proportional_band: 2, integral_hours: 6 };
const CONTROL_NUMBERS = NUMBERS.filter(([key]) => key in CONTROL_VALUES);
const MAINTENANCE_VALUES = { enabled: false, time: "12:00", duration: 180 };
const PUMP_CONTROL_VALUES = {"name": "Wärmepumpe", "enabled": false, "pv_entity": null, "priority": "block", "pv_delay": 180, "minimum_hold": 600, "heating_mode": "automatic", "heating": {"enabled": true, "entity": null, "correction_entity": null, "end_entity": null, "shift_entity": null, "automatic_mode": "heat", "blocked_mode": "keep", "profiles": {"standard": {"end": 32, "shift": 21, "correction": 0}, "boost": {"end": 50, "shift": 30, "correction": 5}, "blocked": {"end": 20, "shift": 15, "correction": -5}}, "demand_regulation": {"enabled": false, "target_position": 55, "deadband": 15, "min_correction": -3, "max_correction": 2, "dwell_minutes": 15, "step_size": 0.5}}, "dhw": {"enabled": true, "entity": null, "operation_mode": "", "profiles": {"standard": 42, "boost": 55, "blocked": 30}, "boost_max_minutes": 120, "boost_stop_tolerance": 1, "boost_block_behavior": "cancel", "boost_battery_entity": null, "boost_battery_min_soc": 20, "boost_battery_guard": "warn"}, "return_sensor": null, "flow_sensor": null, "mixed_sensor": null, "mixed_end_entity": null, "mixed_shift_entity": null, "schedules": {"heating": {"enabled": false, "weekdays": {}}, "dhw": {"enabled": false, "weekdays": {}}}};
const SYSTEM_VALUES = { heat_pump_control: PUMP_CONTROL_VALUES, valve_maintenance: MAINTENANCE_VALUES, master_offset: 0, calibration_interval: 600, control: CONTROL_VALUES, groups: [], heat_pump: { flow_sensor: null, target_sensor: null, mode_entity: null, compressor_entity: null, automatic_states: ["automatic", "automatik", "automatisch", "auto"], interlock: false, minimum_flow: 25, flow_margin: 2 } };
const create = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
};

/** Searchable entity selection with keyboard support and live state previews. */
class ThermoControlEntityPicker extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._values = [];
    this._query = "";
    this._active = -1;
    this._opened = false;
    this._options = {};
    this._results = [];
    this.shadowRoot.innerHTML = `
      <style>
        :host{display:block;min-width:0;font:inherit;color:inherit}*{box-sizing:border-box}
        label{display:block;margin-bottom:7px;font-size:13px;font-weight:600;color:var(--secondary-text-color,#9ca3af)}.search{position:relative}
        input,button{font:inherit;color:inherit}
        input{width:100%;min-height:42px;padding:10px 14px;border:1px solid var(--divider-color,rgba(255,255,255,0.15));border-radius:10px;background:var(--primary-background-color,#111827);color:var(--primary-text-color,#ffffff);transition:all .2s ease}
        input:focus{outline:none;border-color:#3b82f6;box-shadow:0 0 0 2px rgba(59,130,246,0.25)}
        input:focus-visible,button:focus-visible{outline:2px solid #3b82f6;outline-offset:2px}
        input:disabled,button:disabled{opacity:.55}
        .results{margin-top:6px;max-height:240px;overflow:auto;border:1px solid rgba(255,255,255,0.15);border-radius:12px;background:var(--card-background-color,#1f2937);box-shadow:0 12px 28px rgba(0,0,0,.5);position:absolute;left:0;right:0;z-index:20}
        .option{display:block;width:100%;text-align:left;padding:10px 14px;border:0;border-bottom:1px solid rgba(255,255,255,0.06);background:transparent;cursor:pointer;transition:background .15s ease}
        .option:last-child{border-bottom:0}
        .option:hover,.option.active{background:rgba(59,130,246,0.15)}
        .name{font-size:13px;font-weight:600;color:#ffffff;overflow-wrap:anywhere}
        .id,.preview,.hint{font-size:11px;font-weight:400;color:var(--secondary-text-color,#9ca3af);overflow-wrap:anywhere;line-height:1.5}
        .preview{color:#60a5fa;font-weight:600}
        .empty{padding:14px;font-size:12px;text-align:center;color:var(--secondary-text-color,#9ca3af)}
        .selections{display:grid;gap:6px;margin-top:8px}
        .selection{display:flex;gap:10px;align-items:center;padding:8px 12px;border:1px solid rgba(255,255,255,0.08);border-radius:10px;background:rgba(255,255,255,0.04);transition:all .15s ease}
        .selection>div{flex:1;min-width:0}
        .remove{flex:none;border:1px solid rgba(255,255,255,0.1);border-radius:8px;background:rgba(255,255,255,0.05);padding:4px 8px;min-height:30px;min-width:30px;display:grid;place-items:center;cursor:pointer;font-size:12px;color:var(--secondary-text-color,#9ca3af);transition:all .15s ease}
        .remove:hover{background:rgba(239,68,68,0.2);border-color:rgba(239,68,68,0.4);color:#ef4444}
        .hint{margin-top:6px;font-size:11px}[hidden]{display:none!important}
      </style>
      <label for="search"></label><div class="search"><input id="search" type="text" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="results" autocomplete="off" spellcheck="false"><div id="results" class="results" role="listbox" hidden></div></div><div class="selections"></div><div class="hint" role="status"></div>
    `;
    this._input = this.shadowRoot.querySelector("input");
    this._list = this.shadowRoot.querySelector(".results");
    this._selections = this.shadowRoot.querySelector(".selections");
    this._hint = this.shadowRoot.querySelector(".hint");
    this._input.addEventListener("input", () => {
      this._query = this._input.value;
      if (!this._options.multiple && !this._query.trim() && this._values.length) {
        this.value = "";
        this.dispatchEvent(new Event("change", { bubbles: true }));
      }
      this._active = -1;
      this._input.setCustomValidity("");
      this._opened = true;
      this._renderResults();
    });
    this._input.addEventListener("change", (event) => event.stopPropagation());
    this._input.addEventListener("focus", () => { if (!this._disabled) { this._opened = true; this._renderResults(); } });
    this._input.addEventListener("keydown", (event) => this._keyDown(event));
    this.shadowRoot.addEventListener("focusout", () => queueMicrotask(() => {
      if (!this.shadowRoot.activeElement) this.close();
    }));
  }

  configure(options) {
    this.close();
    this._options = options;
    this.setAttribute("name", options.name);
    this.shadowRoot.querySelector("label").textContent = options.label;
    this._input.placeholder = options.placeholder || "Name oder Entitäts-ID eingeben …";
    this._list.setAttribute("aria-label", `${options.label}: Suchergebnisse`);
    this._list.setAttribute("aria-multiselectable", String(Boolean(options.multiple)));
    this.value = options.values;
  }

  set hass(value) { this._hass = value; this._refresh(); }
  get value() { return this._options.multiple ? [...this._values] : this._values[0] || ""; }
  set value(value) {
    this._values = [...new Set((Array.isArray(value) ? value : [value]).filter(Boolean))];
    this._query = "";
    this._input.value = this._options.multiple ? "" : this._values[0] || "";
    this._input.setCustomValidity("");
    this._refresh();
  }
  set disabled(value) {
    this._disabled = Boolean(value);
    for (const field of this.shadowRoot.querySelectorAll("input,button")) field.disabled = this._disabled;
    if (this._disabled) this.close();
  }
  set excluded(values) { this._options.excluded = new Set(values); this._renderResults(); }

  _name(id) { return this._hass?.states?.[id]?.attributes?.friendly_name || id; }

  _preview(id) {
    const state = this._hass?.states?.[id];
    if (!state || ["unknown", "unavailable"].includes(state.state)) return "Nicht verfügbar";
    const attributes = state.attributes || {};
    if (id.startsWith("climate.")) {
      const temperature = attributes.current_temperature;
      const mode = { heat: "Heizen", auto: "Automatisch", off: "Aus", cool: "Kühlen" }[state.state] || state.state;
      const unit = attributes.temperature_unit || this._hass?.config?.unit_system?.temperature || "°C";
      return Number.isFinite(temperature) ? `${temperature.toLocaleString("de-DE")} ${unit} · ${mode}` : mode;
    }
    if (id.startsWith("binary_sensor.")) return state.state === "on" ? "Offen" : state.state === "off" ? "Geschlossen" : state.state;
    return `${state.state}${attributes.unit_of_measurement ? ` ${attributes.unit_of_measurement}` : ""}`;
  }

  _candidates() {
    const { domain, temperatureOnly, excluded } = this._options;
    return Object.keys(this._hass?.states || {}).filter((id) => {
      if (!(Array.isArray(domain) ? domain : [domain]).some((item) => id.startsWith(`${item}.`)) || excluded?.has(id)) return false;
      return !temperatureOnly || ["°C", "°F", "K"].includes(this._hass.states[id].attributes?.unit_of_measurement);
    });
  }

  _refresh() {
    // Update existing selections in place so HA state updates preserve focus.
    const existing = new Map([...this._selections.children].map((node) => [node.dataset.entityId, node]));
    for (const id of this._values) {
      let node = existing.get(id);
      if (!node) {
        node = create("div", undefined, "selection"); node.dataset.entityId = id;
        const text = create("div"); text.append(create("div", "", "name"), create("div", id, "id"), create("div", "", "preview"));
        const remove = create("button", "✕", "remove"); remove.type = "button";
        remove.onclick = () => {
          this.value = this._values.filter((value) => value !== id);
          this._input.focus();
          this.dispatchEvent(new Event("change", { bubbles: true }));
        };
        node.append(text, remove); this._selections.append(node);
      }
      node.querySelector(".name").textContent = this._name(id);
      node.querySelector(".preview").textContent = this._preview(id);
      const remove = node.querySelector("button");
      remove.setAttribute("aria-label", `${this._name(id)} entfernen`); remove.disabled = Boolean(this._disabled);
      existing.delete(id);
    }
    for (const node of existing.values()) node.remove();
    this._hint.textContent = this._values.length ? (this._options.multiple ? `${this._values.length} ausgewählt` : "") : this._options.emptyLabel || "Keine Auswahl";
    this._renderResults();
  }

  _renderResults() {
    this._list.hidden = !this._opened;
    this._input.setAttribute("aria-expanded", String(this._opened));
    if (!this._opened) return;
    const fold = (value) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("de");
    const tokens = fold(this._query.trim()).split(/\s+/).filter(Boolean);
    const matching = this._candidates().filter((id) => (!this._options.multiple || !this._values.includes(id)) && tokens.every((token) => fold(`${this._name(id)} ${id}`).includes(token)));
    matching.sort((a, b) => Number(b === this._query.trim()) - Number(a === this._query.trim()) || this._name(a).localeCompare(this._name(b), "de") || a.localeCompare(b));
    const activeId = this._results[this._active];
    this._results = matching.slice(0, 40);
    this._active = activeId ? this._results.indexOf(activeId) : -1;
    this._list.replaceChildren();
    this._results.forEach((id, index) => {
      const option = create("button", undefined, "option"); option.type = "button"; option.tabIndex = -1; option.id = `option-${index}`; option.setAttribute("role", "option"); option.setAttribute("aria-selected", String(this._values.includes(id))); option.disabled = Boolean(this._disabled);
      option.append(create("div", this._name(id), "name"), create("div", id, "id"), create("div", this._preview(id), "preview"));
      option.onmousedown = (event) => event.preventDefault();
      option.onclick = () => this._choose(id);
      this._list.append(option);
    });
    if (!matching.length) this._list.append(create("div", "Keine passenden Entitäten gefunden.", "empty"));
    else if (matching.length > this._results.length) this._list.append(create("div", `${matching.length} Treffer – Suche eingrenzen.`, "empty"));
    this._highlight();
  }

  _highlight() {
    for (const [index, option] of [...this._list.querySelectorAll(".option")].entries()) option.classList.toggle("active", index === this._active);
    const selected = this._list.querySelector(".active");
    if (selected) { this._input.setAttribute("aria-activedescendant", selected.id); selected.scrollIntoView({ block: "nearest" }); }
    else this._input.removeAttribute("aria-activedescendant");
  }

  _choose(id) {
    if (this._disabled) return;
    this.value = this._options.multiple ? [...this._values, id] : id;
    this.close();
    this.dispatchEvent(new Event("change", { bubbles: true }));
  }

  _keyDown(event) {
    if (["ArrowDown", "ArrowUp"].includes(event.key)) {
      event.preventDefault(); this._opened = true; this._renderResults();
      if (this._results.length) this._active = (this._active + (event.key === "ArrowDown" ? 1 : this._active < 0 ? 0 : -1) + this._results.length) % this._results.length;
      this._highlight();
    } else if (event.key === "Enter") {
      event.preventDefault();
      const exact = this._candidates().find((id) => id === this._input.value.trim());
      const id = this._results[this._active] || exact || (this._opened ? this._results[0] : null);
      if (id) this._choose(id);
      else this.reportValidity();
    } else if (event.key === "Escape" && this._opened) {
      event.preventDefault(); event.stopPropagation(); this.close();
    }
  }

  commit() {
    const query = this._query.trim();
    if (!query) return;
    const id = this._candidates().find((id) => id === query);
    if (id) this._choose(id);
  }

  reportValidity() {
    const pending = this._query.trim();
    const message = pending ? "Bitte eine Entität aus den Suchergebnissen auswählen oder die Suche leeren." : this._options.required && !this._values.length ? "Bitte mindestens ein Thermostat auswählen." : "";
    this._input.setCustomValidity(message);
    return this._input.reportValidity();
  }

  close() { this._opened = false; this._active = -1; this._input.removeAttribute("aria-activedescendant"); this._list.hidden = true; this._input.setAttribute("aria-expanded", "false"); }
}

const SCHEDULE_DAYS = { monday: "Mo", tuesday: "Di", wednesday: "Mi", thursday: "Do", friday: "Fr", saturday: "Sa", sunday: "So" };
const CLIMATE_PRESETS = { ...PRESETS, schedule: "Auto · Zeitplan" };

class ThermoControlScheduleEditor extends HTMLElement {
  constructor() { super(); this.attachShadow({ mode: "open" }); this._drafts = new Map(); this._days = ["monday"]; this._dirty = false; }
  connectedCallback() { if (!this.shadowRoot.hasChildNodes()) this._build(); if (this._context) this._refresh(); }
  set context(value) { this._context = value; if (this.isConnected) this._refresh(); }
  _owners() { return [...(this._context?.data.rooms || []).map((room) => ({ key: `room:${room.id}`, name: room.config.name })), ...(this._context?.data.settings.groups || []).map((group) => ({ key: `group:${group.id}`, name: `Gruppe: ${group.name}` }))]; }
  _plan(key) { return (this._context.data.schedules || []).find((plan) => (plan.room_id ? `room:${plan.room_id}` : `group:${plan.group_id}`) === key); }
  _refresh() {
    const owners = this._owners(), fingerprint = JSON.stringify(owners), select = this.shadowRoot.querySelector("#owner");
    if (fingerprint !== this._ownersFingerprint) {
      this._ownersFingerprint = fingerprint; select.replaceChildren();
      for (const owner of owners) { const option = create("option", owner.name); option.value = owner.key; select.append(option); }
      if (owners.some((owner) => owner.key === this._owner)) select.value = this._owner;
      else { this._owner = select.value; this._dirty = false; }
    }
    this.shadowRoot.querySelector("#schedule-empty").hidden = Boolean(owners.length);
    this.shadowRoot.querySelector("#schedule-editor").hidden = !owners.length;
    const version = JSON.stringify([this._context.data.schedule_revision, this._owner, this._context.data.schedules]);
    if (version !== this._version && !this._dirty && !this._editing && !this._saving) { this._version = version; this._load(this._owner); }
    this.shadowRoot.querySelector("#zone").textContent = `Zeitzone: ${this._context.data.time_zone || this._context.hass.config?.time_zone || "Home Assistant"}`;
    this.shadowRoot.querySelector("#copy").disabled = this._dirty || !this._plan(this._owner) || this._saving;
  }
  selectOwner(key) { const select = this.shadowRoot.querySelector("#owner"); this._remember(); this._owner = key; select.value = key; this._load(key); }
  _remember() { if (this._owner && this._draft) this._drafts.set(this._owner, { draft: structuredClone(this._draft), revision: this._revision, dirty: this._dirty }); }
  _load(key) {
    if (!key) return;
    const cached = this._drafts.get(key);
    this._draft = cached?.dirty ? structuredClone(cached.draft) : structuredClone(this._plan(key) || { [key.startsWith("room:") ? "room_id" : "group_id"]: key.split(":")[1], enabled: false, weekdays: Object.fromEntries(Object.keys(SCHEDULE_DAYS).map((day) => [day, []])), fallback_temp: 18, override_hours: 0, preheat: false, heating_rate: 0.5, max_preheat_minutes: 180 });
    this._revision = cached?.dirty ? cached.revision : this._context.data.schedule_revision || 0;
    this._dirty = Boolean(cached?.dirty); this._editing = false;
    const form = this.shadowRoot.querySelector("#plan-form");
    for (const key of ["enabled", "fallback_temp", "override_hours", "preheat", "heating_rate", "max_preheat_minutes"]) {
      const field = form.elements[key]; if (field.type === "checkbox") field.checked = Boolean(this._draft[key]); else field.value = this._draft[key];
    }
    const profiles = this.shadowRoot.querySelector("#profile"); profiles.replaceChildren();
    const blank = create("option", "Vorlage wählen"); blank.value = ""; profiles.append(blank);
    for (const [id, profile] of Object.entries(this._context.data.schedule_templates || {})) { const option = create("option", profile.name); option.value = id; profiles.append(option); }
    this.shadowRoot.querySelector("#block-form").hidden = true; this._draw();
  }
  _build() {
    this.shadowRoot.innerHTML = `<style>
      :host{display:block;color:var(--primary-text-color,#f3f4f6);font:inherit}*{box-sizing:border-box}
      section{padding:24px;background:var(--card-background-color,#1f2937);border:1px solid var(--divider-color,rgba(255,255,255,0.08));border-radius:16px;box-shadow:0 4px 6px -1px rgba(0,0,0,.1)}
      h2{margin:0 0 16px;font-size:20px;font-weight:700;letter-spacing:-.01em;background:linear-gradient(135deg,#60a5fa,#a78bfa);-webkit-background-clip:text;-webkit-text-fill-color:transparent}
      h3{margin:0 0 12px;font-size:16px;font-weight:700;color:#ffffff}
      p{font-size:13px;line-height:1.55;color:var(--secondary-text-color,#9ca3af)}
      .fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
      label{display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;min-width:0;color:var(--secondary-text-color,#9ca3af)}
      input,select,button{font:inherit;color:inherit;background:var(--primary-background-color,#111827);border:1px solid var(--divider-color,rgba(255,255,255,0.15));border-radius:10px;min-height:42px;padding:10px 14px;width:100%;min-width:0;color:var(--primary-text-color,#ffffff)}
      button{cursor:pointer;width:auto;font-weight:600;transition:all .2s ease;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);color:var(--primary-text-color,#d1d5db);padding:8px 16px;border-radius:10px}
      button:hover{background:rgba(59,130,246,0.15);border-color:#3b82f6;color:#60a5fa}
      button:disabled{opacity:.5;cursor:default}
      input:focus,select:focus{outline:none;border-color:#3b82f6;box-shadow:0 0 0 2px rgba(59,130,246,0.25)}
      input:focus-visible,select:focus-visible,button:focus-visible{outline:2px solid #3b82f6;outline-offset:2px}
      .checkbox{display:flex;flex-direction:row;align-items:center;gap:10px;margin:14px 0;font-weight:500;font-size:13px;color:var(--primary-text-color,#f3f4f6)}
      .checkbox input{width:18px;min-height:18px;accent-color:#2563eb}
      .days,.actions{display:flex;flex-wrap:wrap;gap:8px;margin:16px 0}
      .days button{border-radius:20px;padding:6px 14px;font-size:13px;font-weight:600;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1)}
      .days button:hover{background:rgba(59,130,246,0.15);border-color:#3b82f6}
      .days [aria-pressed=true],.primary{background:linear-gradient(135deg,#2563eb,#1d4ed8);border-color:transparent;color:#fff;box-shadow:0 2px 8px rgba(37,99,235,.35)}
      .days [aria-pressed=true]:hover,.primary:hover{opacity:.95;background:linear-gradient(135deg,#2563eb,#1d4ed8);color:#fff}
      .timeline{position:relative;height:70px;border:1px solid rgba(255,255,255,0.1);border-radius:12px;overflow:hidden;background:rgba(0,0,0,0.3);margin-top:20px;box-shadow:inset 0 2px 6px rgba(0,0,0,.3)}
      .timeline button{position:absolute;top:0;height:100%;padding:4px 2px;border:1px solid rgba(255,255,255,.3);border-radius:6px;overflow:hidden;color:#fff;white-space:nowrap;font-size:12px;font-weight:700;box-shadow:0 2px 6px rgba(0,0,0,.25)}
      .axis{display:flex;justify-content:space-between;font-size:11px;color:var(--secondary-text-color,#9ca3af);margin-top:8px;padding:0 2px}
      .blocks{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px;margin:16px 0}
      .blocks button{text-align:left;white-space:normal;border-radius:10px;padding:12px 14px;font-size:13px;font-weight:600;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);color:#ffffff}
      .blocks button:hover{background:rgba(59,130,246,0.12);border-color:rgba(59,130,246,0.3)}
      .help{color:var(--secondary-text-color,#9ca3af);font-size:12px;margin:6px 0}
      [role=alert]{color:#f87171;overflow-wrap:anywhere;font-size:13px;font-weight:600;margin-top:8px}
      #block-form{padding:20px;border:1px solid rgba(255,255,255,0.1);border-radius:14px;margin:16px 0;background:rgba(255,255,255,0.02)}
      dialog{max-width:600px;width:calc(100% - 32px);max-height:85vh;overflow:auto;background:var(--card-background-color,#1f2937);color:var(--primary-text-color,#f3f4f6);border:1px solid rgba(255,255,255,0.15);border-radius:16px;padding:24px;box-shadow:0 20px 60px rgba(0,0,0,.6)}
      dialog::backdrop{background:rgba(0,0,0,.7);backdrop-filter:blur(6px)}
      select[multiple]{min-height:150px}[hidden]{display:none!important}
      @media(max-width:600px){section{padding:10px 12px;border-radius:12px}h2{font-size:16px;margin:0 0 10px}h3{font-size:13px;margin:0 0 6px}p{font-size:12px;line-height:1.4}label{font-size:12px;gap:4px}input,select,button{min-height:38px;padding:8px 10px;font-size:12px;border-radius:8px}.fields{grid-template-columns:minmax(0,1fr);gap:8px}.blocks{grid-template-columns:minmax(0,1fr);gap:6px;margin:10px 0}.days,.actions{gap:4px;margin:8px 0}.days button{padding:4px 10px;font-size:11px}.timeline{height:46px;margin-top:10px;border-radius:8px}#block-form{padding:10px 12px;border-radius:10px;margin:10px 0}}
    </style><section><h2>Wochenzeitpläne</h2><label>Raum oder Gruppe<select id="owner"></select></label><p id="schedule-empty">Lege zuerst einen Raum oder eine Gruppe an.</p><div id="schedule-editor"><p class="help" id="zone"></p><p class="help">Auto · Zeitplan steuert Thermo Control in Heizen. Geräte-Auto verwendet weiterhin den eigenen Thermostatzeitplan. Raumpläne haben Vorrang vor Gruppenplänen.</p><form id="plan-form"><label class="checkbox"><input name="enabled" type="checkbox">Automatikmodus aktiv</label><div class="fields"><label>Vorlage<select id="profile"></select></label><label>Sollwert für Zeitlücken (°C)<input name="fallback_temp" type="number" min="5" max="30" step="0.5" required></label><label>Manueller Override (Stunden; 0 = nächster Schaltpunkt)<input name="override_hours" type="number" min="0" max="48" step="0.5" required></label><label class="checkbox"><input name="preheat" type="checkbox">Vorausschauendes Vorheizen bei FBH</label><label>Aufheizkoeffizient (°C pro Stunde)<input name="heating_rate" type="number" min="0.1" max="5" step="0.1" required></label><label>Maximales Vorheizen (Minuten)<input name="max_preheat_minutes" type="number" min="0" max="360" step="1" required></label></div><p class="help">Vorheizen berücksichtigt Raumtemperatur und die maximale Vorlaufzeit des Raums. Nachtblöcke dürfen über Mitternacht reichen; 24:00 bezeichnet das Tagesende.</p><div class="days" id="days" role="group" aria-label="Tagesauswahl"></div><p class="help" id="day-note"></p><div class="timeline" id="timeline" aria-label="24-Stunden-Zeitachse"></div><div class="axis"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div><div class="blocks" id="blocks"></div><button type="button" id="add">+ Block hinzufügen</button><div class="actions"><button type="submit" class="primary">Zeitplan speichern</button><button type="button" id="copy">Plan auf andere Räume übertragen</button><button type="button" id="reset">Gespeicherten Plan laden</button></div></form><form id="block-form" hidden><h3 id="block-title">Zeitblock bearbeiten</h3><div class="fields"><label>Startzeit<input name="from" type="time" required></label><label>Endzeit<input name="to" type="text" placeholder="HH:MM oder 24:00" pattern="([01][0-9]|2[0-3]):[0-5][0-9]|24:00" required></label><label>Block-Sollwert (°C)<input name="temp" type="number" min="5" max="30" step="0.5" required></label></div><div class="actions"><button type="submit">Block übernehmen</button><button type="button" id="delete-block">Block löschen</button><button type="button" id="cancel-block">Abbrechen</button></div></form><p id="message" role="alert"></p></div></section><dialog id="copy-dialog"><h2>Zeitplan kopieren</h2><label>Kopierumfang<select id="copy-kind"><option value="week">Gesamte Woche</option><option value="day">Ausgewählter Tag</option></select></label><label>Zielräume und Gruppen<select id="copy-targets" multiple></select></label><label id="copy-days-label" hidden>Zieltage<select id="copy-days" multiple></select></label><p class="help">Neue Wochenkopien sind deaktiviert. Tageskopien erhalten die Aktivierung des Zielplans. Einzelpläne haben Vorrang vor Gruppenplänen.</p><div class="actions"><button id="confirm-copy">Kopieren</button><button id="cancel-copy">Abbrechen</button></div><p id="copy-error" role="alert"></p></dialog>`;
    const root = this.shadowRoot;
    for (const select of root.querySelectorAll("select")) select.setAttribute("aria-label", select.closest("label").firstChild.textContent.trim());
    root.querySelector("#owner").onchange = (event) => this.selectOwner(event.target.value);
    root.querySelector("#plan-form").oninput = (event) => {
      const field = event.target;
      if (!field.name) return;
      this._draft[field.name] = field.type === "checkbox" ? field.checked : Number(field.value);
      this._changed();
    };
    root.querySelector("#plan-form").onsubmit = (event) => { event.preventDefault(); this._save(); };
    root.querySelector("#profile").onchange = (event) => {
      const template = this._context.data.schedule_templates?.[event.target.value]; if (!template) return;
      this._draft.weekdays = structuredClone(template.weekdays); this._changed(); this._draw();
    };
    for (const [title, days] of [["Mo–Fr", Object.keys(SCHEDULE_DAYS).slice(0, 5)], ["Sa–So", Object.keys(SCHEDULE_DAYS).slice(5)], ...Object.entries(SCHEDULE_DAYS).map(([day, title]) => [title, [day]])]) {
      const button = create("button", title); button.type = "button"; button.dataset.days = days.join(","); button.onclick = () => { this._days = days; root.querySelector("#block-form").hidden = true; this._draw(); }; root.querySelector("#days").append(button);
    }
    root.querySelector("#add").onclick = () => this._edit(-1);
    root.querySelector("#block-form").onsubmit = (event) => { event.preventDefault(); this._acceptBlock(); };
    root.querySelector("#cancel-block").onclick = () => { this._editing = false; root.querySelector("#block-form").hidden = true; this._refresh(); };
    root.querySelector("#delete-block").onclick = () => {
      const blocks = structuredClone(this._draft.weekdays[this._days[0]] || []); blocks.splice(this._blockIndex, 1); this._setBlocks(blocks);
    };
    root.querySelector("#reset").onclick = () => { this._drafts.delete(this._owner); this._load(this._owner); this._message(""); };
    root.querySelector("#copy").onclick = () => this._openCopy();
    root.querySelector("#copy-kind").onchange = () => this._copyChoices();
    root.querySelector("#cancel-copy").onclick = () => root.querySelector("#copy-dialog").close();
    root.querySelector("#confirm-copy").onclick = () => this._copy();
  }
  _changed() { this._dirty = true; this._remember(); this.shadowRoot.querySelector("#copy").disabled = true; this._message("Ungespeicherte Änderungen."); }
  _message(text) { this.shadowRoot.querySelector("#message").textContent = text; }
  _minute(value) { const [hour, minute] = value.split(":").map(Number); return hour * 60 + minute; }
  _draw() {
    const root = this.shadowRoot, day = this._days[0], blocks = this._draft.weekdays[day] || [];
    for (const button of root.querySelectorAll("#days button")) button.setAttribute("aria-pressed", String(button.dataset.days === this._days.join(",")));
    root.querySelector("#day-note").textContent = this._days.length > 1 ? `Anzeige ${SCHEDULE_DAYS[day]}; Blockänderungen gelten für ${this._days.map((key) => SCHEDULE_DAYS[key]).join(", ")}.` : SCHEDULE_DAYS[day];
    const timeline = root.querySelector("#timeline"), list = root.querySelector("#blocks"); timeline.replaceChildren(); list.replaceChildren();
    const render = (block, index, sourceDay, start, end, carry = false) => {
      const button = create("button", `${block.temp}°`); button.type = "button";
      button.setAttribute("aria-label", `${carry ? "Nachtblock " : "Zeitblock "}${block.from} bis ${block.to}, ${block.temp} °C`);
      button.title = button.getAttribute("aria-label");
      button.style.left = `${start / 14.4}%`; button.style.width = `${(end - start) / 14.4}%`;
      button.style.background = block.temp < 20 ? "#397bbc" : block.temp < 22 ? "#bf832b" : "#c46536";
      button.onclick = () => { if (carry) this._days = [sourceDay]; this._draw(); this._edit(index); };
      timeline.append(button);
    };
    blocks.forEach((block, index) => {
      const start = this._minute(block.from), end = this._minute(block.to);
      render(block, index, day, start, end < start ? 1440 : end);
      const button = create("button", `${block.from}–${block.to} · ${block.temp.toFixed(1)} °C${end < start ? " · Folgetag" : ""}`); button.type = "button"; button.onclick = () => this._edit(index); list.append(button);
    });
    const names = Object.keys(SCHEDULE_DAYS), previous = names[(names.indexOf(day) + 6) % 7];
    (this._draft.weekdays[previous] || []).forEach((block, index) => { const start = this._minute(block.from), end = this._minute(block.to); if (end < start && end > 0) render(block, index, previous, 0, end, true); });
  }
  _edit(index) {
    this._editing = true;
    this._blockIndex = index; const form = this.shadowRoot.querySelector("#block-form");
    const block = index < 0 ? { from: "08:00", to: "09:00", temp: 21.5 } : this._draft.weekdays[this._days[0]][index];
    for (const key of ["from", "to", "temp"]) form.elements[key].value = block[key];
    form.hidden = false; this.shadowRoot.querySelector("#delete-block").hidden = index < 0; form.elements.from.focus();
  }
  _acceptBlock() {
    const form = this.shadowRoot.querySelector("#block-form"); if (!form.reportValidity()) return;
    const block = { from: form.elements.from.value, to: form.elements.to.value, temp: Number(form.elements.temp.value) };
    if (block.from === block.to) { this._message("Start und Ende müssen unterschiedlich sein."); return; }
    const blocks = structuredClone(this._draft.weekdays[this._days[0]] || []);
    if (this._blockIndex < 0) blocks.push(block); else blocks[this._blockIndex] = block;
    blocks.sort((a, b) => a.from.localeCompare(b.from)); this._setBlocks(blocks);
  }
  _setBlocks(blocks) { this._editing = false; for (const day of this._days) this._draft.weekdays[day] = structuredClone(blocks); this.shadowRoot.querySelector("#block-form").hidden = true; this._changed(); this._draw(); }
  async _save() {
    if (this._saving) return;
    if (!this.shadowRoot.querySelector("#block-form").hidden) { this._message("Den geöffneten Block zuerst übernehmen oder abbrechen."); return; }
    this._saving = true;
    for (const field of this.shadowRoot.querySelectorAll("input,select,button")) field.disabled = true;
    const owner = this._owner, plan = structuredClone(this._draft), revision = this._revision;
    try {
      const result = await this._context.hass.callWS({ type: "thermo_control/save_schedule", schedule: plan, revision });
      this._dirty = false; this._drafts.delete(owner);
      if (result) this.dispatchEvent(new CustomEvent("schedules-updated", { detail: result, bubbles: true, composed: true }));
      this._version = null; this._refresh(); this._message("Zeitplan gespeichert.");
    } catch (error) { this._message(error.message || String(error)); }
    finally { this._saving = false; for (const field of this.shadowRoot.querySelectorAll("input,select,button")) field.disabled = false; this._refresh(); }
  }
  _openCopy() { this._copyChoices(); this.shadowRoot.querySelector("#copy-error").textContent = ""; this.shadowRoot.querySelector("#copy-dialog").showModal(); }
  _copyChoices() {
    const root = this.shadowRoot, day = root.querySelector("#copy-kind").value === "day", targets = root.querySelector("#copy-targets"); targets.replaceChildren();
    for (const owner of this._owners()) { if (!day && owner.key === this._owner) continue; const option = create("option", owner.name); option.value = owner.key; option.selected = day && owner.key === this._owner; targets.append(option); }
    root.querySelector("#copy-days-label").hidden = !day;
    const days = root.querySelector("#copy-days"); days.replaceChildren();
    for (const [id, title] of Object.entries(SCHEDULE_DAYS)) { const option = create("option", title); option.value = id; option.selected = id !== this._days[0]; days.append(option); }
  }
  async _copy() {
    const root = this.shadowRoot, button = root.querySelector("#confirm-copy"); if (button.disabled) return; button.disabled = true;
    const message = { type: "thermo_control/copy_schedule", source: this._owner, targets: [...root.querySelector("#copy-targets").selectedOptions].map((option) => option.value), revision: this._context.data.schedule_revision || 0 };
    if (root.querySelector("#copy-kind").value === "day") Object.assign(message, { source_day: this._days[0], target_days: [...root.querySelector("#copy-days").selectedOptions].map((option) => option.value) });
    try { const result = await this._context.hass.callWS(message); if (result) this.dispatchEvent(new CustomEvent("schedules-updated", { detail: result, bubbles: true, composed: true })); root.querySelector("#copy-dialog").close(); this._message("Zeitplan kopiert. Wochenkopien sind zunächst deaktiviert."); }
    catch (error) { root.querySelector("#copy-error").textContent = error.message || String(error); }
    finally { button.disabled = false; }
  }
}
customElements.define("thermo-control-schedule-editor", ThermoControlScheduleEditor);

/* Generic heat-pump control centre using selected Home Assistant entities. */
class ThermoControlHeatPumpEditor extends HTMLElement {
  constructor() { super(); this.attachShadow({ mode: "open" }); this._days = ["monday"]; this._channel = "heating"; }
  connectedCallback() { if (!this.shadowRoot.hasChildNodes()) this._build(); if (this._context) this._refresh(); }
  set context(value) { this._context = value; if (this.isConnected) this._refresh(); }
  _refresh() {
    const data = this._context.data, config = data.settings?.heat_pump_control || data.system_defaults?.heat_pump_control || PUMP_CONTROL_VALUES;
    if (!this._draft || data.revision > this._revision && !this._dirty && !this._saving) {
      this._draft = structuredClone(config); this._telemetryDraft = structuredClone(data.settings?.heat_pump || SYSTEM_VALUES.heat_pump); this._revision = data.revision; this._fill();
    }
    const pump = data.heat_pump || {}, format = (value) => value == null || value === "" || !Number.isFinite(Number(value)) ? "—" : `${Number(value).toLocaleString("de-DE", { maximumFractionDigits: 1 })} °C`;
    for (const picker of this.shadowRoot.querySelectorAll("thermo-control-entity-picker")) picker.hass = this._context.hass;
    this.shadowRoot.querySelector("#pump-title").textContent = config.name || "Wärmepumpe";
    this._updateModes();
    const status = this.shadowRoot.querySelector("#pump-status"); status.replaceChildren();
    const corrVal = pump.correction ?? pump.target_correction;
    const signCorr = corrVal != null && Number(corrVal) > 0 ? "+" : "";
    const corrDisplay = corrVal != null && Number.isFinite(Number(corrVal)) ? `${signCorr}${Number(corrVal).toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} °C` : "—";
    const statusItems = [
      ["Heizkreis Rücklauf", format(pump.return)],
      ["Heizkreis Vorlauf", format(pump.flow)],
      ["Mischkreis Vorlauf", format(pump.mixed_flow)],
      ["Warmwasser Ist / Soll", `${format(pump.dhw_temperature)} / ${format(pump.dhw_target)}`],
      ["Heizkurve Endpunkt", format(pump.end)],
      ["Parallelverschiebung", format(pump.shift)],
      ["Zielwertkorrektur", corrDisplay],
    ];
    if (pump.mixed_end != null || pump.mixed_shift != null) {
      statusItems.push(["MK Heizkurve", `${format(pump.mixed_end)} / ${format(pump.mixed_shift)}`]);
    }
    for (const [label, value] of statusItems) {
      const item = create("div", label); item.append(create("strong", value)); status.append(item);
    }
    const profiles = { standard: "Standard", boost: "PV-Boost", blocked: "Blockierung", off: "Aus", disabled: "Steuerung deaktiviert" };
    for (const channel of ["heating", "dhw"]) {
      const state = pump.channels?.[channel] || { profile: "disabled" };
      this.shadowRoot.querySelector(`#${channel}-status`).textContent = `${profiles[state.profile] || state.profile}${state.pending ? " · Rückmeldung ausstehend" : ""}${state.pv === null ? " · PV-Signal nicht verfügbar" : state.pv && !state.pv_ready ? " · PV-Verzögerung" : ""}${Object.values(state.errors || {}).length ? ` · ${Object.values(state.errors).join("; ")}` : ""}`;
    }
    const demandBadge = this.shadowRoot.querySelector("#demand-regulation-badge");
    const demandCard = this.shadowRoot.querySelector("#demand-regulation-card");
    const demandState = pump.demand_regulation;
    if (demandBadge) {
      if (demandState?.enabled) {
        demandBadge.hidden = false;
        demandBadge.style.display = "inline-flex";
        const corr = demandState.correction ?? 0;
        const sign = corr > 0 ? "+" : "";
        const load = demandState.filter_load != null ? `${Math.round(demandState.filter_load)} %` : "—";
        const room = demandState.critical_room ? ` · Leitraum: ${demandState.critical_room}` : "";
        demandBadge.textContent = `🎯 Bedarfsregelung: ${sign}${corr.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} °C (Ventillast: ${load}${room})`;
      } else {
        demandBadge.hidden = true;
        demandBadge.style.display = "none";
      }
    }
    if (demandCard) {
      if (demandState?.enabled) {
        demandCard.hidden = false;
        demandCard.style.display = "block";
        const corr = demandState.correction ?? 0;
        const sign = corr > 0 ? "+" : "";
        const corrDisplay = `${sign}${corr.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} °C`;
        const filterLoad = demandState.filter_load != null ? `${Number(demandState.filter_load).toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %` : "—";
        const rawLoad = demandState.raw_load != null ? `${Number(demandState.raw_load).toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %` : "—";
        const room = demandState.critical_room || "Keiner";
        let roomDetail = room;
        if (demandState.critical_room_load != null) {
          roomDetail += ` (${Math.round(demandState.critical_room_load)} %)`;
        }
        const targetBand = `${demandState.target_position ?? 55} % (±${demandState.deadband ?? 15} %)`;
        const neutralBand = `${demandState.low_bound ?? 40} % – ${demandState.high_bound ?? 70} %`;
        const dwell = demandState.dwell_remaining_seconds > 0
          ? `Noch ${Math.ceil(demandState.dwell_remaining_seconds / 60)} Min.`
          : `Bereit (${demandState.dwell_minutes ?? 15} Min.)`;

        const statusBadgeClass = demandState.status || "deadband";
        const statusLabel = demandState.status_label || "Im Totband (stabil)";
        const statusDesc = demandState.status_description || "System im Gleichgewicht.";

        demandCard.innerHTML = `
          <div class="demand-card-header">
            <span class="demand-card-title">🎯 Regelungsstatus der Bedarfsführung</span>
            <span class="demand-badge ${statusBadgeClass}">${statusLabel}</span>
          </div>
          <p class="demand-card-desc">${statusDesc}</p>
          <div class="demand-grid">
            <div class="demand-stat"><span>Gefilterte Ventillast</span><strong>${filterLoad}</strong></div>
            <div class="demand-stat"><span>Ungemittelte Last</span><strong>${rawLoad}</strong></div>
            <div class="demand-stat"><span>Kritischer Leitraum</span><strong title="${roomDetail}">${roomDetail}</strong></div>
            <div class="demand-stat"><span>Dynamische Korrektur</span><strong>${corrDisplay}</strong></div>
            <div class="demand-stat"><span>Neutrales Totband</span><strong title="${targetBand}">${neutralBand}</strong></div>
            <div class="demand-stat"><span>Verweilzeit</span><strong>${dwell}</strong></div>
          </div>
        `;
      } else {
        demandCard.hidden = true;
        demandCard.style.display = "none";
      }
    }
    const boostBtn = this.shadowRoot.querySelector("#dhw-boost-trigger"), boostBadge = this.shadowRoot.querySelector("#dhw-boost-badge");
    const boostWarn = this.shadowRoot.querySelector("#dhw-boost-warning"), boostInfo = this.shadowRoot.querySelector("#dhw-boost-info");
    const isBoost = Boolean(pump.manual_dhw_boost);
    if (boostBtn) {
      boostBtn.textContent = isBoost ? "Brauchwasser Boost beenden" : "⚡ Brauchwasser Boost manuell auslösen";
      boostBtn.classList.toggle("primary", !isBoost);
      boostBtn.disabled = !config.enabled || !config.dhw?.enabled;
    }
    if (boostBadge) {
      boostBadge.hidden = !isBoost;
      boostBadge.style.display = isBoost ? "inline-flex" : "none";
      if (isBoost) {
        const parts = ["⚡ Manuell aktiv (bis Sollwert erreicht)"];
        if (pump.manual_dhw_boost_paused) parts.push("pausiert (Sperrzeit)");
        else if (pump.manual_dhw_boost_stop_threshold != null) parts.push(`Abschaltgrenze ${format(pump.manual_dhw_boost_stop_threshold)}`);
        if (pump.manual_dhw_boost_remaining_minutes != null) parts.push(`max. noch ${pump.manual_dhw_boost_remaining_minutes} Min.`);
        boostBadge.textContent = parts.join(" · ");
      } else {
        boostBadge.textContent = "";
      }
    }
    if (boostWarn) {
      if (config.enabled && config.dhw?.enabled && pump.manual_dhw_boost_warning) {
        boostWarn.hidden = false;
        boostWarn.style.display = "block";
        boostWarn.textContent = `⚠️ ${pump.manual_dhw_boost_warning}`;
      } else {
        boostWarn.hidden = true;
        boostWarn.style.display = "none";
        boostWarn.textContent = "";
      }
    }
    if (boostInfo) {
      const endReasons = {
        target_reached: "Letzter Boost abgeschlossen: Zieltemperatur (inkl. Abschalt-Toleranz) erreicht.",
        timeout: "Letzter Boost beendet: Maximale Boost-Dauer abgelaufen.",
        blocked: "Letzter Boost beendet: Sperrzeitfenster erreicht.",
        low_battery: "Letzter Boost beendet: Hausakku unter Mindeststand ohne PV-Überschuss.",
        cancelled: "Letzter Boost manuell abgebrochen.",
        disabled: "Letzter Boost beendet: Steuerung wurde deaktiviert.",
      };
      const reason = !isBoost && pump.manual_dhw_boost_end_reason ? endReasons[pump.manual_dhw_boost_end_reason] : "";
      boostInfo.hidden = !reason;
      boostInfo.style.display = reason ? "block" : "none";
      boostInfo.textContent = reason;
    }
    for (const [name, key] of [["mixed_end", "mixed_end"], ["mixed_shift", "mixed_shift"]]) {
      const field = this.shadowRoot.querySelector(`[name=${name}]`), entityId = config[`${name}_entity`], state = this._context.hass.states[entityId];
      const unit = state?.attributes.unit_of_measurement, toCelsius = (value) => unit === "°F" ? (Number(value) - 32) * 5 / 9 : unit === "K" ? Number(value) - 273.15 : Number(value);
      if (this.shadowRoot.activeElement !== field && !this._mixedDirty) field.value = pump[key] ?? (state && !["unknown", "unavailable"].includes(state.state) ? toCelsius(state.state) : "");
      field.min = state?.attributes.min == null ? 5 : toCelsius(state.attributes.min); field.max = state?.attributes.max == null ? 60 : toCelsius(state.attributes.max); field.step = (state?.attributes.step ?? 0.5) * (unit === "°F" ? 5 / 9 : 1);
      field.disabled = !state || ["unknown", "unavailable"].includes(state.state);
    }
    this.shadowRoot.querySelector("#mixed-save").disabled = ["mixed_end", "mixed_shift"].some((name) => this.shadowRoot.querySelector(`[name=${name}]`).disabled);
  }
  _build() {
    this.shadowRoot.innerHTML = `<style>
      :host{display:block;color:var(--primary-text-color,#f3f4f6);font:inherit}[hidden]{display:none !important}*{box-sizing:border-box}
      form,section{background:var(--card-background-color,#1f2937);border:1px solid var(--divider-color,rgba(255,255,255,0.08));border-radius:16px;padding:24px;margin-bottom:20px;box-shadow:0 4px 6px -1px rgba(0,0,0,.1);min-width:0}
      h2{font-size:20px;font-weight:700;letter-spacing:-.01em;margin:0 0 16px;color:#ffffff}
      #pump-title{background:linear-gradient(135deg,#38bdf8,#f97316);-webkit-background-clip:text;-webkit-text-fill-color:transparent}
      h3{font-size:16px;font-weight:700;margin:20px 0 10px;color:#ffffff}
      p{font-size:13px;line-height:1.55;color:var(--secondary-text-color,#9ca3af)}
      .help{color:var(--secondary-text-color,#9ca3af);font-size:12px;margin:8px 0}
      label{display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;min-width:0;margin-bottom:12px;color:var(--secondary-text-color,#9ca3af)}
      input,select,button{font:inherit;color:inherit;min-height:42px;border:1px solid var(--divider-color,rgba(255,255,255,0.15));border-radius:10px;padding:10px 14px;background:var(--primary-background-color,#111827);color:var(--primary-text-color,#ffffff);min-width:0;max-width:100%}
      button{cursor:pointer;font-weight:600;transition:all .2s ease;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);padding:8px 16px;border-radius:10px;color:#d1d5db}
      button:hover{background:rgba(59,130,246,0.15);border-color:#3b82f6;color:#60a5fa}
      button.primary,#dhw-boost-trigger.primary{background:linear-gradient(135deg,#2563eb,#1d4ed8);border-color:transparent;color:#fff;box-shadow:0 2px 8px rgba(37,99,235,.35)}
      button.primary:hover,#dhw-boost-trigger.primary:hover{opacity:.95;color:#fff}
      #dhw-boost-trigger:not(.primary){background:rgba(239,68,68,0.15);color:#fca5a5;border:1px solid rgba(239,68,68,0.4)}
      #dhw-boost-trigger:not(.primary):hover{background:rgba(239,68,68,0.25)}
      .checkbox{flex-direction:row;align-items:center;gap:10px;font-size:13px;font-weight:500;margin:12px 0;color:var(--primary-text-color,#f3f4f6)}
      .checkbox input{width:18px;height:18px;min-height:18px;flex-shrink:0;accent-color:#2563eb}
      .fields,.status-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
      .status-grid div{font-size:11px;font-weight:700;color:var(--secondary-text-color,#9ca3af);text-transform:uppercase;letter-spacing:0.5px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);border-radius:12px;padding:14px}
      .status-grid strong{display:block;font-size:20px;font-weight:800;color:#ffffff;margin-top:6px}
      .profiles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin:12px 0}
      .profiles fieldset{border:1px solid rgba(255,255,255,0.1);border-radius:10px;padding:6px;min-width:0;background:rgba(255,255,255,0.02)}
      .profiles legend{font-size:12px;font-weight:700;padding:0 4px;color:#60a5fa}
      .profiles label{font-size:11px;font-weight:600;margin-bottom:6px}
      .profiles input{width:100%;min-height:36px;padding:6px 6px;min-width:0}
      .actions,.days{display:flex;gap:8px;flex-wrap:wrap;margin:14px 0}
      .days button{border-radius:20px;padding:6px 14px;font-size:13px;font-weight:600;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1)}
      .days button[aria-pressed=true]{background:linear-gradient(135deg,#2563eb,#1d4ed8);border-color:transparent;color:#fff;box-shadow:0 2px 8px rgba(37,99,235,.35)}
      .timeline{height:60px;position:relative;background:rgba(0,0,0,0.3);border:1px solid rgba(255,255,255,0.1);border-radius:12px;overflow:hidden;margin-top:16px;box-shadow:inset 0 2px 6px rgba(0,0,0,.3)}
      .timeline button{position:absolute;top:0;height:100%;min-height:0;padding:4px 2px;background:#f97316;border:1px solid rgba(255,255,255,.4);border-radius:6px;font-size:11px;font-weight:700;color:#fff;overflow:hidden;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,.25)}
      .axis{display:flex;justify-content:space-between;font-size:11px;color:var(--secondary-text-color,#9ca3af);margin-top:6px;padding:0 2px}
      .blocks{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px;margin:14px 0}
      .blocks button{text-align:left;white-space:normal;border-radius:10px;padding:12px 14px;font-size:13px;font-weight:600;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);color:#ffffff}
      .blocks button:hover{background:rgba(59,130,246,0.12);border-color:rgba(59,130,246,0.3)}
      .note{font-size:13px;font-weight:600;overflow-wrap:anywhere;padding:12px 16px;border-radius:12px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);margin:8px 0;color:#ffffff}
      .note:empty{display:none}
      .boost-warning{background:rgba(234,179,8,0.12);border-color:rgba(234,179,8,0.4);color:#fde047}
      .demand-card{margin:12px 0 8px;padding:14px 16px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.1);border-radius:14px;box-shadow:0 2px 8px rgba(0,0,0,.2)}
      .demand-card-header{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px}
      .demand-card-title{display:flex;align-items:center;gap:6px;font-size:13px;font-weight:700;color:#ffffff}
      .demand-badge{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;padding:3px 10px;border-radius:20px;border:1px solid rgba(255,255,255,0.15);background:rgba(255,255,255,0.05)}
      .demand-badge.deadband{background:rgba(16,185,129,0.15);border-color:rgba(16,185,129,0.4);color:#6ee7b7}
      .demand-badge.decreasing,.demand-badge.min_limit{background:rgba(59,130,246,0.15);border-color:rgba(59,130,246,0.4);color:#93c5fd}
      .demand-badge.increasing,.demand-badge.max_limit{background:rgba(249,115,22,0.15);border-color:rgba(249,115,22,0.4);color:#fdba74}
      .demand-badge.starvation_boost{background:rgba(168,85,247,0.15);border-color:rgba(168,85,247,0.4);color:#d8b4fe}
      .demand-badge.trend_locked,.demand-badge.target_reached{background:rgba(234,179,8,0.15);border-color:rgba(234,179,8,0.4);color:#fde047}
      .demand-badge.dwell_time{background:rgba(6,182,212,0.15);border-color:rgba(6,182,212,0.4);color:#67e8f9}
      .demand-badge.overridden,.demand-badge.disabled{background:rgba(255,255,255,0.05);border-color:rgba(255,255,255,0.15);color:#9ca3af}
      .demand-card-desc{font-size:12px;line-height:1.5;color:#cbd5e1;margin:0 0 10px}
      .demand-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:6px}
      .demand-stat{display:flex;flex-direction:column;gap:2px;padding:6px 8px;background:rgba(0,0,0,0.2);border:1px solid rgba(255,255,255,0.06);border-radius:8px}
      .demand-stat span{font-size:9px;font-weight:600;color:#9ca3af;text-transform:uppercase;letter-spacing:0.4px}
      .demand-stat strong{font-size:13px;font-weight:700;color:#ffffff;overflow-wrap:anywhere}
      details{border:1px solid rgba(255,255,255,0.1);border-radius:14px;padding:14px 14px;margin:16px 0;background:rgba(255,255,255,0.02)}
      details summary{cursor:pointer;font-size:14px;font-weight:700;user-select:none;color:#ffffff}
      details .fields{margin-top:16px}
      input:focus,select:focus{outline:none;border-color:#3b82f6;box-shadow:0 0 0 2px rgba(59,130,246,0.25)}
      input:focus-visible,button:focus-visible,select:focus-visible,summary:focus-visible{outline:2px solid #3b82f6;outline-offset:2px}
      #pump-block-editor{padding:18px;border:1px solid rgba(255,255,255,0.1);border-radius:14px;margin:16px 0;background:rgba(255,255,255,0.02)}
      @media(max-width:600px){form,section{padding:10px 12px;margin-bottom:12px;border-radius:12px}h2{font-size:16px;margin:0 0 10px}h3{font-size:13px;margin:10px 0 6px}p{font-size:12px;line-height:1.4}label{font-size:12px;gap:4px;margin-bottom:8px}input,select,button{min-height:38px;padding:8px 10px;font-size:12px;border-radius:8px}.fields{grid-template-columns:minmax(0,1fr);gap:8px}.status-grid{gap:6px}.status-grid div{padding:8px 10px;border-radius:8px;font-size:10px}.status-grid strong{font-size:15px;margin-top:2px}.demand-card{padding:8px 10px;margin:8px 0;border-radius:10px}.demand-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:4px}.demand-stat{padding:4px 6px}.profiles{gap:4px;margin:8px 0}.profiles fieldset{padding:4px;border-radius:8px}.profiles legend{font-size:11px}.profiles label{font-size:10px;margin-bottom:4px}.profiles input{min-height:32px;padding:4px 6px;font-size:12px}.actions,.days{gap:4px;margin:8px 0}.days button{padding:4px 10px;font-size:11px}.timeline{height:46px;margin-top:10px;border-radius:8px}.blocks{grid-template-columns:minmax(0,1fr);gap:6px;margin:10px 0}.note{padding:8px 10px;border-radius:8px;margin:6px 0;font-size:12px}details{padding:10px;margin:10px 0;border-radius:10px}details summary{font-size:13px}details .fields{margin-top:10px}#pump-block-editor{padding:10px 12px;border-radius:10px;margin:10px 0}}
      @media(min-width:700px){.status-grid{grid-template-columns:repeat(4,minmax(0,1fr))}.fields{grid-template-columns:repeat(3,minmax(0,1fr))}}
    </style><section><h2 id="pump-title">Wärmepumpe</h2><div id="pump-status" class="status-grid"></div><div class="actions" style="margin:12px 0 0"><button type="button" id="pump-view-graph">📈 Sensoren im Graph anzeigen</button></div><h3>Heizung</h3><p id="heating-status" class="note" role="status"></p><span id="demand-regulation-badge" class="note" style="margin:4px 0 0;align-items:center;display:none" hidden></span><div id="demand-regulation-card" class="demand-card" style="display:none" hidden></div><h3>Warmwasser</h3><p id="dhw-status" class="note" role="status"></p><div class="actions" style="margin:8px 0 0;align-items:center"><button type="button" id="dhw-boost-trigger">⚡ Brauchwasser Boost manuell auslösen</button><span id="dhw-boost-badge" class="note" style="margin:0;align-items:center;display:none" hidden></span></div><p id="dhw-boost-warning" class="note boost-warning" role="status" style="display:none" hidden></p><p id="dhw-boost-info" class="help" style="display:none" hidden></p></section>
    <form id="pump-form"><h2>Steuerung & Sollwerte</h2><label>Name der Wärmepumpe<input name="name" type="text" maxlength="80" required></label><label class="checkbox"><input name="enabled" type="checkbox">Wärmepumpensteuerung aktivieren</label><div class="fields"><label>Heizungsmodus<select name="heating_mode"><option value="automatic">Automatik</option><option value="off">Aus</option></select></label><label>Priorität<select name="priority"><option value="block">Zeitblockierung vor PV-Boost</option><option value="pv">PV-Boost vor Zeitblockierung</option></select></label><label>PV-Signal muss aktiv sein (s)<input name="pv_delay" type="number" min="0" max="1800" step="1" required></label><label>Mindesthaltezeit Standard / Boost (s)<input name="minimum_hold" type="number" min="60" max="3600" step="1" required></label></div>
    <label class="checkbox"><input name="heating_enabled" type="checkbox">Heizung automatisch steuern</label><div id="heating-profiles" class="profiles"></div><div class="fields"><label>Automatik in HA<select name="automatic_mode"></select></label><label>Heizung im Sperrzeitfenster<select name="blocked_mode"><option value="keep">Über Sollwerte / Heizkurve absenken</option><option value="off">Zusätzlich Heizungsmodus Aus</option></select></label></div>
    <details id="demand-regulation-details"><summary>Bedarfsgeführte Vorlauf-Regelung (Thermostat-Rückkopplung)</summary><p class="help">Passt die Vorlauf-Korrektur der Wärmepumpe dynamisch an die Ventilstellungen der Raumthermostate an. Sind alle Thermostate weitgehend geschlossen, wird der Vorlauf schrittweise abgesenkt. Benötigt ein Raum viel Wärme, wird der Vorlauf angehoben. Ein Tiefpassfilter, Totband und Verweilzeit verhindern Aufschaukeln und Takten.</p><label class="checkbox"><input name="demand_regulation_enabled" type="checkbox">Bedarfsgeführte Vorlauf-Regelung aktivieren</label><div class="fields"><label>Ziel-Ventilöffnung (%)<input name="demand_target_position" type="number" min="10" max="90" step="1" required></label><label>Totband (±%)<input name="demand_deadband" type="number" min="0" max="40" step="1" required></label><label>Minimale Absenkung (°C)<input name="demand_min_correction" type="number" min="-5" max="0" step="0.5" required></label><label>Maximale Anhebung (°C)<input name="demand_max_correction" type="number" min="0" max="5" step="0.5" required></label><label>Verweilzeit zwischen Schritten (min)<input name="demand_dwell_minutes" type="number" min="5" max="120" step="1" required></label><label>Schrittweite (°C)<input name="demand_step_size" type="number" min="0.1" max="2" step="0.1" required></label></div></details>
    <label class="checkbox"><input name="dhw_enabled" type="checkbox">Warmwasser automatisch steuern</label><div id="dhw-profiles" class="profiles"></div><label>Warmwasser-Betriebsmodus<select name="operation_mode"></select></label><p class="help">PV-Boost erhöht die Sollwerte. Der Verdichter und interne Schutzfunktionen bleiben unter der geräteeigenen Regelung. Betriebsmodi werden aus den ausgewählten HA-Entitäten geladen. Blockierung über niedrigere Sollwerte ist eine Absenkung; für ein gezieltes Abschalten kann zusätzlich „Aus“ gewählt werden.</p>
    <details id="dhw-boost-details"><summary>Schutz & Begrenzung für manuellen Brauchwasser-Boost</summary><p class="help">Begrenzt den manuellen Boost durch Zeitlimit, Abschalt-Toleranz (gegen Hysterese-Schleifen knapp unter Zieltemperatur), Verhalten bei Sperrzeiten sowie optionalen Schutz für den Hausakku.</p><div class="fields"><label>Maximale Boost-Dauer (min)<input name="dhw_boost_max_minutes" type="number" min="1" max="720" step="1" required></label><label>Abschalt-Toleranz (K)<input name="dhw_boost_stop_tolerance" type="number" min="0" max="5" step="0.1" required></label><label>Verhalten bei Sperrzeiten<select name="dhw_boost_block_behavior"><option value="cancel">Bei Sperrzeit automatisch beenden (Empfohlen)</option><option value="pause">Während Sperrzeit pausieren</option><option value="override">Sperrzeit ignorieren (weiter heizen)</option></select></label><label>Akku-/PV-Schutz<select name="dhw_boost_battery_guard"><option value="warn">Nur Hinweis anzeigen</option><option value="stop">Boost blockieren / beenden</option><option value="off">Aus</option></select></label><label>Mindest-Akkustand (%)<input name="dhw_boost_battery_min_soc" type="number" min="0" max="100" step="1" required></label><div id="dhw-boost-battery-picker" style="min-width:0"></div></div></details>
    <details><summary>Entitäten zuordnen</summary><h3>Steuerung & Heizkreise</h3><div id="pump-pickers" class="fields"></div><p class="help">Die Heizungs-Climate muss eine Korrektur von −5 bis +5 °C bereitstellen. Zeigt sie einen Raum-Sollwert, ordne stattdessen eine Heizzielkorrektur-Number zu. Heizkurven- und Warmwasserwerte müssen innerhalb der Geräte-Grenzen liegen.</p><h3>Status, Diagramme & Raumfreigabe</h3><div id="pump-telemetry-pickers" class="fields"></div><p class="help">Verdichterstatus und Vorlauf-Soll dienen der Anzeige und den Diagrammen. Für Vorlauf-Ist und Betriebsmodus kannst du eine separate Statusquelle wählen. Ohne diese Zuordnung werden der Heizkreis-Vorlaufsensor und die Heizungs-Climate verwendet.</p></details>
    <details><summary>Wärmefreigabe für Raumventile</summary><p class="help">Die optionale Freigabe prüft Automatikmodus und verfügbare Vorlaufwärme, bevor die Raumventile Heizbedarf umsetzen. Die Wärmepumpe regelt ihren Verdichter weiterhin selbst.</p><div class="fields"><label>Automatik-Zustände (mit Komma trennen)<input name="automatic_states" required></label><label class="checkbox"><input name="interlock" type="checkbox">Wärmepumpen-Freigabe für Raumventile aktivieren</label><label>Minimaler warmer Vorlauf (°C)<input name="minimum_flow" type="number" required min="15" max="60" step="0.5"></label><label>Vorlauf über Raumtemperatur (°C)<input name="flow_margin" type="number" required min="0" max="15" step="0.5"></label></div></details>
    <h2>Sperrzeiten · Wochenplan</h2><label>Zeitplan für<select id="schedule-channel"><option value="heating">Heizung</option><option value="dhw">Warmwasser</option></select></label><label class="checkbox"><input id="schedule-enabled" type="checkbox">Zeitblockierung aktiv</label><p id="pump-zone" class="help"></p><div class="days" id="pump-days"></div><div class="actions"><button type="button" id="weekdays">Mo–Fr</button><button type="button" id="weekend">Sa–So</button><button type="button" id="all-days">Mo–So</button><button type="button" id="night-template">Vorlage: 22:00–10:00</button></div><div id="pump-timeline" class="timeline" aria-label="24-Stunden-Sperrzeiten"></div><div class="axis"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div><div id="pump-blocks" class="blocks"></div><div class="actions"><button type="button" id="pump-add-block">+ Sperrblock hinzufügen</button><button type="button" id="pump-copy-day">Tag auf ausgewählte Tage kopieren</button><button type="button" id="pump-copy-channel">Plan auf anderen Kanal kopieren</button></div>
    <div id="pump-block-editor" hidden><h3>Sperrblock bearbeiten</h3><div class="fields"><label>Startzeit<input id="pump-block-from" type="time"></label><label>Endzeit<input id="pump-block-to" type="text" pattern="([01][0-9]|2[0-3]):[0-5][0-9]|24:00" placeholder="HH:MM oder 24:00"></label></div><div class="actions"><button type="button" id="pump-block-apply">Block übernehmen</button><button type="button" id="pump-block-delete">Block löschen</button><button type="button" id="pump-block-cancel">Abbrechen</button></div></div>
    <div class="actions"><button type="submit" class="primary">Wärmepumpeneinstellungen speichern</button><button type="button" id="pump-reset">Gespeicherte Einstellungen laden</button></div><p id="pump-message" class="note" role="alert"></p></form>
    <section><h2>Mischkreis · Heizkurve</h2><p class="help">Diese Werte werden ausschließlich hier manuell geändert; Standard, PV-Boost und Sperrzeiten überschreiben sie nicht.</p><div class="fields"><label>Mischkreis-Endpunkt (°C)<input name="mixed_end" type="number"></label><label>Mischkreis-Parallelverschiebung (°C)<input name="mixed_shift" type="number"></label></div><button id="mixed-save">Mischkreis-Heizkurve setzen</button><p id="mixed-message" class="note" role="alert"></p></section>`;
    const root = this.shadowRoot;
    root.querySelector("#dhw-boost-trigger").onclick = async () => {
      const isBoost = Boolean(this._context?.data?.heat_pump?.manual_dhw_boost);
      try {
        await this._context.hass.callWS({ type: "thermo_control/trigger_dhw_boost", enable: !isBoost });
      } catch (err) {
        const text = err?.message || String(err);
        const msg = this.shadowRoot.querySelector("#pump-message");
        if (msg) msg.textContent = text;
        const warn = this.shadowRoot.querySelector("#dhw-boost-warning");
        if (warn) { warn.textContent = text; warn.hidden = false; warn.style.display = "block"; }
      }
    };
    root.querySelector("#pump-view-graph").onclick = () => {
      if (this._context?.onShowGraph) this._context.onShowGraph("__heat_pump__");
    };
    root.querySelector("#pump-form").oninput = () => { this._dirty = true; };
    root.querySelector("#pump-form").onsubmit = (event) => { event.preventDefault(); this._save(); };
    root.querySelector("#pump-reset").onclick = () => { this._dirty = false; this._draft = null; this._refresh(); };
    root.querySelector("#schedule-channel").onchange = (event) => { this._channel = event.target.value; this._renderDays(); };
    root.querySelector("#schedule-enabled").onchange = (event) => { this._plan().enabled = event.target.checked; this._dirty = true; };
    for (const [id, days] of [["weekdays", Object.keys(SCHEDULE_DAYS).slice(0, 5)], ["weekend", Object.keys(SCHEDULE_DAYS).slice(5)], ["all-days", Object.keys(SCHEDULE_DAYS)]]) root.querySelector(`#${id}`).onclick = () => { this._days = days; this._renderDays(); };
    root.querySelector("#night-template").onclick = () => { this._plan().enabled = true; for (const day of this._days) this._plan().weekdays[day] = [{ from: "22:00", to: "10:00" }]; this._dirty = true; this._renderDays(); };
    root.querySelector("#pump-add-block").onclick = () => this._edit(null);
    root.querySelector("#pump-block-apply").onclick = () => this._apply();
    root.querySelector("#pump-block-delete").onclick = () => this._apply(true);
    root.querySelector("#pump-block-cancel").onclick = () => { root.querySelector("#pump-block-editor").hidden = true; this._editing = null; };
    root.querySelector("#pump-copy-day").onclick = () => { const blocks = this._plan().weekdays[this._days[0]] || []; for (const day of this._days) this._plan().weekdays[day] = structuredClone(blocks); this._dirty = true; this._renderDays(); };
    root.querySelector("#pump-copy-channel").onclick = () => { this._draft.schedules[this._channel === "heating" ? "dhw" : "heating"] = structuredClone(this._plan()); this._dirty = true; this._message("Plan auf den anderen Kanal kopiert. Noch speichern."); };
    for (const name of ["mixed_end", "mixed_shift"]) root.querySelector(`[name=${name}]`).oninput = () => { this._mixedDirty = true; };
    root.querySelector("#mixed-save").onclick = () => this._saveMixed();
  }
  _fill() {
    const root = this.shadowRoot, form = root.querySelector("#pump-form"), config = this._draft;
    for (const key of ["name", "enabled", "heating_mode", "priority", "pv_delay", "minimum_hold"]) { const field = form.elements[key]; if (field.type === "checkbox") field.checked = config[key]; else field.value = config[key]; }
    for (const channel of ["heating", "dhw"]) {
      form.elements[`${channel}_enabled`].checked = config[channel].enabled;
      const container = root.querySelector(`#${channel}-profiles`); container.replaceChildren();
      for (const [profile, label] of [["standard", "Standard"], ["boost", "PV-Boost"], ["blocked", "Blockierung"]]) {
        const fieldset = create("fieldset"), legend = create("legend", label); fieldset.append(legend);
        const values = channel === "heating" ? [["end", "Endpunkt", 10, 60], ["shift", "Parallel", 5, 35], ["correction", "Korrektur", -5, 5]] : [["temperature", "Sollwert", 10, 65]];
        for (const [key, title, min, max] of values) { const fieldLabel = create("label", `${title} (°C)`), input = document.createElement("input"); input.type = "number"; input.name = `${channel}_${profile}_${key}`; input.min = min; input.max = max; input.step = "0.5"; input.required = true; input.value = channel === "heating" ? config[channel].profiles[profile][key] : config[channel].profiles[profile]; input.setAttribute("aria-label", `${channel === "heating" ? "Heizung" : "Warmwasser"} ${label}: ${title}`); fieldLabel.append(input); fieldset.append(fieldLabel); }
        container.append(fieldset);
      }
    }
    form.elements.blocked_mode.value = config.heating.blocked_mode;
    const demand = config.heating?.demand_regulation || PUMP_CONTROL_VALUES.heating.demand_regulation;
    form.elements.demand_regulation_enabled.checked = Boolean(demand.enabled);
    form.elements.demand_target_position.value = demand.target_position ?? 55;
    form.elements.demand_deadband.value = demand.deadband ?? 15;
    form.elements.demand_min_correction.value = demand.min_correction ?? -3;
    form.elements.demand_max_correction.value = demand.max_correction ?? 2;
    form.elements.demand_dwell_minutes.value = demand.dwell_minutes ?? 15;
    form.elements.demand_step_size.value = demand.step_size ?? 0.5;
    const dhwCfg = config.dhw || PUMP_CONTROL_VALUES.dhw;
    form.elements.dhw_boost_max_minutes.value = dhwCfg.boost_max_minutes ?? 120;
    form.elements.dhw_boost_stop_tolerance.value = dhwCfg.boost_stop_tolerance ?? 1;
    form.elements.dhw_boost_block_behavior.value = dhwCfg.boost_block_behavior || "cancel";
    form.elements.dhw_boost_battery_guard.value = dhwCfg.boost_battery_guard || "warn";
    form.elements.dhw_boost_battery_min_soc.value = dhwCfg.boost_battery_min_soc ?? 20;
    const dhwBatteryWrap = root.querySelector("#dhw-boost-battery-picker");
    dhwBatteryWrap.replaceChildren();
    const dhwBatteryPicker = document.createElement("thermo-control-entity-picker");
    dhwBatteryPicker.dataset.path = "dhw.boost_battery_entity";
    dhwBatteryPicker.configure({ name: "dhw.boost_battery_entity", label: "Hausakku-SoC-Sensor (optional)", domain: "sensor", values: dhwCfg.boost_battery_entity, emptyLabel: "Keine Zuordnung" });
    dhwBatteryPicker.hass = this._context.hass;
    dhwBatteryPicker.addEventListener("change", () => { this._dirty = true; });
    dhwBatteryWrap.append(dhwBatteryPicker);
    const pickers = root.querySelector("#pump-pickers"); pickers.replaceChildren();
    for (const [path, title, domains] of [["pv_entity", "PV-Ladesignal (optional)", ["input_boolean", "binary_sensor"]], ["heating.entity", "Heizungs-Climate", "climate"], ["heating.correction_entity", "Heizzielkorrektur-Number (optional)", "number"], ["heating.end_entity", "Heizkreis Heizkurven-Endpunkt", "number"], ["heating.shift_entity", "Heizkreis Parallelverschiebung", "number"], ["dhw.entity", "Warmwasser-Entität", "water_heater"], ["return_sensor", "Heizkreis Rücklaufsensor", "sensor"], ["flow_sensor", "Heizkreis Vorlaufsensor", "sensor"], ["mixed_sensor", "Mischkreis Vorlaufsensor", "sensor"], ["mixed_end_entity", "Mischkreis Heizkurven-Endpunkt", "number"], ["mixed_shift_entity", "Mischkreis Parallelverschiebung", "number"]]) {
      const picker = document.createElement("thermo-control-entity-picker"), [owner, key] = path.includes(".") ? path.split(".") : [null, path]; picker.dataset.path = path; picker.configure({ name: path, label: title, domain: domains, values: owner ? config[owner][key] : config[key], emptyLabel: "Keine Zuordnung" }); picker.hass = this._context.hass; picker.addEventListener("change", () => { this._dirty = true; this._updateModes(); }); pickers.append(picker);
    }
    const telemetry = this._telemetryDraft, telemetryPickers = root.querySelector("#pump-telemetry-pickers"); telemetryPickers.replaceChildren();
    for (const [key, label, domain, temperatureOnly] of [["flow_sensor", "Vorlauftemperatur Ist (separate Statusquelle)", "sensor", true], ["target_sensor", "Vorlauftemperatur Soll", "sensor", true], ["mode_entity", "Heizungs-Betriebsmodus (separate Statusquelle)", ["sensor", "select", "climate"], false], ["compressor_entity", "Verdichterstatus", "binary_sensor", false]]) {
      const picker = document.createElement("thermo-control-entity-picker"); picker.dataset.telemetry = key; picker.configure({name: `telemetry_${key}`, label, domain, temperatureOnly, values: telemetry[key], emptyLabel: key === "flow_sensor" ? "Heizkreis-Vorlaufsensor verwenden" : key === "mode_entity" ? "Heizungs-Climate verwenden" : "Keine Zuordnung"}); picker.hass = this._context.hass; picker.addEventListener("change", () => { this._dirty = true; }); telemetryPickers.append(picker);
    }
    form.elements.automatic_states.value = telemetry.automatic_states.join(", "); form.elements.interlock.checked = telemetry.interlock;
    for (const key of ["minimum_flow", "flow_margin"]) form.elements[key].value = telemetry[key];
    this._updateModes(true);
    this._renderDays();
  }
  _updateModes(fromDraft = false) {
    const root = this.shadowRoot, labels = {heat: "Heizen", auto: "Automatik", off: "Aus", heat_cool: "Heizen / Kühlen", cool: "Kühlen"};
    for (const [channel, fieldName, attribute] of [["heating", "automatic_mode", "hvac_modes"], ["dhw", "operation_mode", "operation_list"]]) {
      const field = root.querySelector(`[name=${fieldName}]`), picker = root.querySelector(`[data-path="${channel}.entity"]`);
      const entityId = picker ? picker.value : this._draft[channel].entity, state = this._context.hass.states[entityId];
      const values = [...new Set((state?.attributes[attribute] || []).filter((value) => typeof value === "string" && value.length && value.length <= 80))];
      const selected = fromDraft || !field.dataset.signature ? this._draft[channel][fieldName] : field.value;
      const signature = JSON.stringify([entityId, values, selected]);
      if (field.dataset.signature === signature || !fromDraft && root.activeElement === field) continue;
      field.dataset.signature = signature; field.replaceChildren();
      if (channel === "dhw") { const option = create("option", "Unverändert lassen"); option.value = ""; field.append(option); }
      for (const value of values) { const option = create("option", labels[value] || value); option.value = value; field.append(option); }
      if (selected && !values.includes(selected)) { const option = create("option", `${labels[selected] || selected} (derzeit nicht angeboten)`); option.value = selected; field.append(option); }
      field.value = selected || "";
    }
  }
  _plan() { return this._draft.schedules[this._channel]; }
  _renderDays() {
    const root = this.shadowRoot, days = root.querySelector("#pump-days"); days.replaceChildren();
    root.querySelector("#schedule-enabled").checked = this._plan().enabled;
    root.querySelector("#pump-zone").textContent = `Zeitzone: ${this._context.data.time_zone || "Home Assistant"} · Orange = blockiert · Grün = Standard / PV`;
    for (const [day, title] of Object.entries(SCHEDULE_DAYS)) { const button = create("button", title); button.type = "button"; button.setAttribute("aria-pressed", String(this._days.includes(day))); button.onclick = () => { this._days = [day]; this._renderDays(); }; days.append(button); }
    const timeline = root.querySelector("#pump-timeline"), blocks = root.querySelector("#pump-blocks"); timeline.replaceChildren(); blocks.replaceChildren();
    const day = this._days[0], allDays = Object.keys(SCHEDULE_DAYS), previous = allDays[(allDays.indexOf(day) + 6) % 7];
    const value = (time) => time === "24:00" ? 1440 : Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
    for (const source of [previous, day]) for (const [index, block] of (this._plan().weekdays[source] || []).entries()) {
      const from = value(block.from), to = value(block.to), overnight = to < from;
      if (source === previous && !overnight) continue;
      const left = source === previous ? 0 : from, right = source === previous ? to : overnight ? 1440 : to;
      const edit = () => { if (source !== day) { this._days = [source]; this._renderDays(); } this._edit(index); };
      const segment = create("button", `${block.from}–${block.to}`); segment.type = "button"; segment.style.left = `${left / 14.4}%`; segment.style.width = `${(right - left) / 14.4}%`; segment.setAttribute("aria-label", `Sperrblock ${SCHEDULE_DAYS[source]} ${block.from} bis ${block.to}`); segment.onclick = edit; timeline.append(segment);
      const item = create("button", `${source === previous ? `${SCHEDULE_DAYS[source]} → ` : ""}${block.from}–${block.to} · Blockierung`); item.type = "button"; item.onclick = edit; blocks.append(item);
    }
    root.querySelector("#pump-block-editor").hidden = true;
  }
  _edit(index) { this._editing = index; const block = index === null ? { from: "22:00", to: "10:00" } : this._plan().weekdays[this._days[0]][index]; const root = this.shadowRoot; root.querySelector("#pump-block-from").value = block.from; root.querySelector("#pump-block-to").value = block.to; root.querySelector("#pump-block-delete").hidden = index === null; root.querySelector("#pump-block-editor").hidden = false; }
  _apply(remove = false) {
    const root = this.shadowRoot, from = root.querySelector("#pump-block-from"), to = root.querySelector("#pump-block-to");
    if (!remove && (!from.value || !to.value || !from.reportValidity() || !to.reportValidity() || from.value === to.value)) { this._message("Gültige, unterschiedliche Start- und Endzeiten eingeben."); return; }
    const template = structuredClone(this._plan().weekdays[this._days[0]] || []);
    if (remove) template.splice(this._editing, 1); else if (this._editing === null) template.push({ from: from.value, to: to.value }); else template[this._editing] = { from: from.value, to: to.value };
    for (const day of this._days) this._plan().weekdays[day] = structuredClone(template);
    this._dirty = true; this._renderDays(); this._message("Sperrblock übernommen. Noch speichern.");
  }
  _message(text) { this.shadowRoot.querySelector("#pump-message").textContent = text; }
  async _save() {
    const form = this.shadowRoot.querySelector("#pump-form"); if (this._saving || !form.reportValidity()) return;
    const config = structuredClone(this._draft);
    for (const key of ["name", "enabled", "heating_mode", "priority", "pv_delay", "minimum_hold"]) { const field = form.elements[key]; config[key] = field.type === "checkbox" ? field.checked : field.type === "number" ? Number(field.value) : field.value; }
    for (const channel of ["heating", "dhw"]) { config[channel].enabled = form.elements[`${channel}_enabled`].checked; for (const profile of ["standard", "boost", "blocked"]) { if (channel === "heating") for (const key of ["end", "shift", "correction"]) config[channel].profiles[profile][key] = Number(form.elements[`${channel}_${profile}_${key}`].value); else config[channel].profiles[profile] = Number(form.elements[`${channel}_${profile}_temperature`].value); } }
    for (const key of ["automatic_mode", "blocked_mode"]) config.heating[key] = form.elements[key].value;
    config.heating.demand_regulation = {
      enabled: form.elements.demand_regulation_enabled.checked,
      target_position: Number(form.elements.demand_target_position.value),
      deadband: Number(form.elements.demand_deadband.value),
      min_correction: Number(form.elements.demand_min_correction.value),
      max_correction: Number(form.elements.demand_max_correction.value),
      dwell_minutes: Math.round(Number(form.elements.demand_dwell_minutes.value)),
      step_size: Number(form.elements.demand_step_size.value)
    };
    config.dhw.operation_mode = form.elements.operation_mode.value;
    config.dhw.boost_max_minutes = Math.round(Number(form.elements.dhw_boost_max_minutes.value));
    config.dhw.boost_stop_tolerance = Number(form.elements.dhw_boost_stop_tolerance.value);
    config.dhw.boost_block_behavior = form.elements.dhw_boost_block_behavior.value;
    config.dhw.boost_battery_guard = form.elements.dhw_boost_battery_guard.value;
    config.dhw.boost_battery_min_soc = Number(form.elements.dhw_boost_battery_min_soc.value);
    const telemetry = structuredClone(this._telemetryDraft);
    for (const picker of form.querySelectorAll("thermo-control-entity-picker")) { picker.commit(); if (!picker.reportValidity()) return; if (picker.dataset.telemetry) { telemetry[picker.dataset.telemetry] = picker.value || null; continue; } const [owner, key] = picker.dataset.path.includes(".") ? picker.dataset.path.split(".") : [null, picker.dataset.path]; if (owner) config[owner][key] = picker.value || null; else config[key] = picker.value || null; }
    Object.assign(telemetry, { automatic_states: form.elements.automatic_states.value.split(",").map((value) => value.trim()).filter(Boolean), interlock: form.elements.interlock.checked, minimum_flow: Number(form.elements.minimum_flow.value), flow_margin: Number(form.elements.flow_margin.value) });
    const settings = structuredClone(this._context.data.settings || SYSTEM_VALUES); settings.heat_pump_control = config; settings.heat_pump = telemetry;
    this._saving = true; form.querySelector("button[type=submit]").disabled = true;
    try { const revision = this._revision; await this._context.hass.callWS({ type: "thermo_control/save_settings", config: settings, revision }); this._dirty = false; this._draft = config; this._telemetryDraft = telemetry; this._revision = revision + 1; this._message("Wärmepumpeneinstellungen gespeichert."); }
    catch (error) { this._message(error.message || String(error)); }
    finally { this._saving = false; form.querySelector("button[type=submit]").disabled = false; this._refresh(); }
  }
  async _saveMixed() {
    const root = this.shadowRoot, fields = [root.querySelector('[name="mixed_end"]'), root.querySelector('[name="mixed_shift"]')]; if (fields.some((field) => field.disabled || !field.value || !field.reportValidity())) return;
    root.querySelector("#mixed-save").disabled = true;
    try { await this._context.hass.callWS({ type: "thermo_control/set_mixed_curve", end: Number(fields[0].value), shift: Number(fields[1].value), revision: this._context.data.revision }); this._mixedDirty = false; root.querySelector("#mixed-message").textContent = "Mischkreis-Heizkurve gesetzt."; }
    catch (error) { root.querySelector("#mixed-message").textContent = error.message || String(error); }
    finally { root.querySelector("#mixed-save").disabled = false; }
  }
}
customElements.define("thermo-control-heat-pump-editor", ThermoControlHeatPumpEditor);


class ThermoControlPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._data = { rooms: [], revision: 0, defaults: {}, device_defaults: {} };
    this._cards = new Map();
    this._targets = new Map();
    this._targetRequests = new Map();
    this._connection = null;
    this._generation = 0;
    this._busy = false;
    this._tab = "overview";
    this._historyGeneration = 0;
    this._locationChanged = () => this._updateNavigation();
  }

  set hass(value) {
    this._hass = value;
    if (this.isConnected) {
      this._connect();
      this._updateCards();
      this._updatePickers();
      this._updateSystem();
    }
  }
  get hass() { return this._hass; }
  set narrow(value) { this.toggleAttribute("narrow", Boolean(value)); }
  set panel(value) { this._panel = value; }
  set route(value) { this._route = value; this._updateNavigation(); }

  connectedCallback() {
    if (!this.shadowRoot.hasChildNodes()) this._build();
    window.addEventListener("location-changed", this._locationChanged);
    window.addEventListener("popstate", this._locationChanged);
    this._updateNavigation();
    this._connect();
    this._chartResize?.observe(this.shadowRoot.querySelector(".chart-wrap"));
    this._historyTimer = setInterval(() => { if (this._tab === "graphs") this._loadHistory(); }, 60000);
  }

  disconnectedCallback() {
    window.removeEventListener("location-changed", this._locationChanged);
    window.removeEventListener("popstate", this._locationChanged);
    clearInterval(this._historyTimer);
    this._chartResize?.disconnect();
    for (const entityId of this._targets.keys()) this._cancelTarget(entityId);
    this._historyGeneration += 1;
    this._generation += 1;
    if (this._unsubscribe) this._unsubscribe();
    this._unsubscribe = null;
    this._connection = null;
  }

  async _connect() {
    const connection = this._hass?.connection;
    if (!connection || connection === this._connection) return;
    if (this._unsubscribe) this._unsubscribe();
    this._connection = connection;
    const generation = ++this._generation;
    try {
      const data = await this._hass.callWS({ type: "thermo_control/rooms" });
      if (generation !== this._generation || !this.isConnected) return;
      this._receive(data);
      const unsubscribe = await connection.subscribeMessage(
        (snapshot) => {
          if (generation === this._generation && this.isConnected) this._receive(snapshot);
        }, { type: "thermo_control/subscribe" },
      );
      if (generation !== this._generation || !this.isConnected) unsubscribe();
      else this._unsubscribe = unsubscribe;
    } catch (error) {
      if (generation === this._generation) {
        this._connection = null;
        this._error("Verbindung zu Thermo Control fehlgeschlagen. " + this._message(error));
      }
    }
  }

  _receive(data) {
    const previousCompressor = this._data?.settings?.heat_pump?.compressor_entity;
    const fingerprint = JSON.stringify([data.revision, data.rooms, data.groups]);
    const changed = this._fingerprint !== fingerprint;
    this._fingerprint = fingerprint;
    this._data = { ...data, settings: data.settings || structuredClone(SYSTEM_VALUES) };
    const entities = new Set([...data.rooms, ...(data.groups || [])].map((item) => item.entity_id));
    for (const entityId of this._targets.keys()) if (!entities.has(entityId)) this._cancelTarget(entityId);
    if (changed) { this._renderCards(); this._renderAssignments(); this._renderGroupCards(); this._graphChoices(); }
    else this._updateCards();
    this._updateSystem();
    this._updateScheduleEditor();
    this._updatePickers();
    if (this._tab === "graphs" && previousCompressor !== this._data.settings.heat_pump?.compressor_entity) this._loadHistory();
    this.shadowRoot.querySelector("#connection").textContent = "Mit Home Assistant verbunden";
    this.shadowRoot.querySelector("#groups-add-room").disabled = false;
  }

  _build() {
    this.shadowRoot.innerHTML = `
      <style>
        :host{display:block;height:100%;overflow:auto;color:var(--primary-text-color,#f3f4f6);background:var(--primary-background-color,#111827);font-family:var(--paper-font-body1_-_font-family,system-ui,sans-serif)}
        *{box-sizing:border-box}button,input,select{font:inherit}
        button{cursor:pointer;border:1px solid var(--divider-color,rgba(255,255,255,0.1));border-radius:10px;background:rgba(255,255,255,0.05);color:var(--primary-text-color,#f3f4f6);padding:10px 14px;min-height:42px;transition:all .2s ease}
        button:hover{background:rgba(59,130,246,0.15);border-color:#3b82f6;color:#60a5fa}
        button:focus-visible,input:focus-visible,select:focus-visible,summary:focus-visible{outline:2px solid #3b82f6;outline-offset:2px}
        button:disabled{opacity:.55;cursor:wait}
        .primary{background:linear-gradient(135deg,#2563eb,#1d4ed8);border-color:transparent;color:#ffffff;box-shadow:0 2px 8px rgba(37,99,235,0.35)}
        .primary:hover{opacity:.95;background:linear-gradient(135deg,#2563eb,#1d4ed8);color:#ffffff}
        .toolbar{display:flex;gap:12px;align-items:center;padding:14px 24px;border-bottom:1px solid var(--divider-color,rgba(255,255,255,0.08));background:var(--card-background-color,#1f2937);position:sticky;top:0;z-index:2;box-sizing:border-box}
        .brand,.back{flex:none;width:44px;height:44px;min-width:44px;min-height:44px;padding:4px;border:1px solid rgba(255,255,255,0.1);border-radius:12px;background:rgba(255,255,255,0.03);color:var(--primary-text-color,#f3f4f6);display:grid;place-items:center;box-shadow:0 2px 6px rgba(0,0,0,0.15)}
        .brand:hover,.back:hover{background:rgba(59,130,246,0.15);border-color:#3b82f6;color:#60a5fa;transform:translateY(-1px)}
        .brand svg{width:34px;height:34px}.back svg{width:22px;height:22px;fill:currentColor}
        .toolbar strong{flex:1;min-width:0;font-size:22px;font-weight:800;background:linear-gradient(135deg,#38bdf8,#f97316);-webkit-background-clip:text;-webkit-text-fill-color:transparent;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .version{color:var(--secondary-text-color,#9ca3af);font-size:12px;margin-left:auto}
        main{max-width:1280px;margin:auto;padding:24px 24px 48px}
        .intro{display:flex;align-items:center;justify-content:space-between;gap:20px;margin-bottom:24px}
        .eyebrow{color:var(--secondary-text-color,#9ca3af);font-size:11px;font-weight:700;letter-spacing:.14em;text-transform:uppercase}
        h1{font-size:28px;letter-spacing:-.03em;margin:6px 0 8px;font-weight:800;color:#ffffff}
        p{color:var(--secondary-text-color,#9ca3af);line-height:1.55;margin:0}
        .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:20px}
        .card{background:var(--card-background-color,#1f2937);border:1px solid var(--divider-color,rgba(255,255,255,0.08));border-radius:16px;padding:22px;box-shadow:0 4px 6px -1px rgba(0,0,0,0.1)}
        .card-head{display:flex;align-items:center;justify-content:space-between;gap:12px}
        h2{font-size:18px;margin:0;font-weight:700;color:#ffffff}
        .edit{font-size:12px;padding:7px 10px;min-height:34px}
        .status{display:flex;align-items:center;gap:7px;font-size:12px;margin-top:10px;color:var(--secondary-text-color,#9ca3af)}
        .dot{width:7px;height:7px;border-radius:50%;background:#6b7280}
        .status.heating .dot{background:#f97316;box-shadow:0 0 6px #f97316}
        .status.window .dot{background:#38bdf8;box-shadow:0 0 6px #38bdf8}
        .measure{margin:24px 0 20px}
        .temperature{font-size:42px;letter-spacing:-.04em;font-weight:700;line-height:1.2;color:#ffffff}
        .unit{font-size:18px;color:var(--secondary-text-color,#9ca3af);margin-left:6px}
        .metrics{display:flex;justify-content:space-between;border-top:1px solid rgba(255,255,255,0.08);border-bottom:1px solid rgba(255,255,255,0.08);padding:14px 0;margin-bottom:18px;gap:12px}
        .metric strong{display:block;font-size:15px;margin-top:4px;color:#ffffff}
        .metric span{font-size:11px;color:var(--secondary-text-color,#9ca3af)}
        .controls{display:grid;grid-template-columns:1fr 1fr;gap:12px}
        .controls .target{grid-column:1/-1}
        .target-row{display:flex;gap:10px;align-items:center}
        label{display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:var(--secondary-text-color,#9ca3af)}
        input,select{background:var(--primary-background-color,#111827);border:1px solid var(--divider-color,rgba(255,255,255,0.15));border-radius:10px;padding:10px 14px;color:var(--primary-text-color,#ffffff);width:100%;min-height:42px}
        input:focus,select:focus{outline:none;border-color:#3b82f6;box-shadow:0 0 0 2px rgba(59,130,246,0.25)}
        input[type=checkbox]{width:18px;min-height:18px;accent-color:#2563eb}
        select[multiple]{min-height:116px}
        input[type=number]{font-variant-numeric:tabular-nums}
        .footer{display:flex;gap:8px;align-items:center;font-size:12px;color:var(--secondary-text-color,#9ca3af);margin-top:24px}
        .live{width:6px;height:6px;border-radius:50%;background:#22c55e;box-shadow:0 0 6px #22c55e}
        .empty{padding:65px 24px;text-align:center;border:1px dashed rgba(255,255,255,0.15);border-radius:16px;background:var(--card-background-color,#1f2937)}
        .empty h2{margin:16px 0 10px;color:#ffffff}
        .empty button{margin-top:24px}
        .empty-symbol{font-size:35px;color:var(--secondary-text-color,#9ca3af)}
        .error{border:1px solid rgba(239,68,68,0.4);background:rgba(239,68,68,0.1);color:#fca5a5;border-radius:10px;padding:13px 16px;margin-bottom:20px}
        .error:empty{display:none}
        dialog{border:1px solid rgba(255,255,255,0.15);border-radius:16px;background:var(--card-background-color,#1f2937);color:var(--primary-text-color,#f3f4f6);padding:0;max-width:850px;width:calc(100% - 32px);max-height:90vh;box-shadow:0 25px 80px rgba(0,0,0,0.6)}
        dialog::backdrop{background:rgba(0,0,0,0.7);backdrop-filter:blur(6px)}
        .dialog-header{display:flex;justify-content:space-between;align-items:center;padding:22px 26px;border-bottom:1px solid rgba(255,255,255,0.08)}
        .dialog-header h2{font-size:20px;font-weight:700;margin:0;background:linear-gradient(135deg,#38bdf8,#f97316);-webkit-background-clip:text;-webkit-text-fill-color:transparent}
        .dialog-header p{font-size:13px;margin-top:4px;color:var(--secondary-text-color,#9ca3af)}
        .dialog-body{padding:24px 26px;max-height:65vh;overflow:auto}
        .fields{display:grid;grid-template-columns:1fr 1fr;gap:20px}
        .wide{grid-column:1/-1}
        .help{font-size:12px;line-height:1.5;font-weight:400;color:var(--secondary-text-color,#9ca3af)}
        details{border:1px solid rgba(255,255,255,0.1);border-radius:12px;margin-top:20px;padding:16px;background:rgba(255,255,255,0.02)}
        summary{cursor:pointer;font-size:14px;font-weight:700;color:#ffffff}
        details .fields{margin-top:20px}
        .device{margin-top:22px}
        .device h3{font-size:15px;margin:0 0 16px;color:#ffffff;font-weight:700}
        .checkbox{flex-direction:row;align-items:center;font-size:13px;font-weight:400;color:var(--primary-text-color,#f3f4f6)}
        .dialog-footer{display:flex;justify-content:flex-end;align-items:center;gap:12px;border-top:1px solid rgba(255,255,255,0.08);padding:18px 26px}
        .danger{background:rgba(239,68,68,0.15);color:#fca5a5;border:1px solid rgba(239,68,68,0.3);margin-right:auto}
        .danger:hover{background:#ef4444;color:#ffffff}
        .confirm{padding:24px}
        .confirm p{margin:16px 0 24px}
        .confirm-actions{display:flex;justify-content:flex-end;gap:10px}
        .saving{font-size:12px;color:var(--secondary-text-color,#9ca3af)}
        [hidden]{display:none!important}
        @media(max-width:650px){main{padding:8px 8px 24px}.toolbar{padding:8px 12px;gap:8px}.toolbar strong{font-size:18px}.version-label{display:none}.version{font-size:11px}.intro{margin-bottom:6px}.intro .eyebrow{display:none}.intro h1{font-size:16px;margin:2px 0 2px}.intro p{display:none}.empty{padding:24px 16px;border-radius:12px}.empty h2{margin:10px 0 6px;font-size:16px}.empty-symbol{font-size:28px}.empty button{margin-top:14px}.grid{grid-template-columns:1fr}.fields{grid-template-columns:1fr;gap:10px}dialog{width:calc(100% - 16px);border-radius:14px}.dialog-header{padding:12px 14px}.dialog-header h2{font-size:16px}.dialog-header p{font-size:11px;margin-top:2px}.dialog-body{padding:12px 14px}.dialog-footer{padding:12px 14px;gap:8px}.wide{grid-column:auto}label{gap:4px;font-size:12px}input,select{min-height:38px;padding:8px 10px;font-size:13px;border-radius:8px}}
      </style>
      <header class="toolbar"><button class="brand" type="button" aria-label="Seitenleiste öffnen" title="Seitenleiste öffnen"><svg viewBox="0 0 256 256" aria-hidden="true"><rect width="256" height="256" rx="58" fill="#287757"/><g fill="none" stroke-linecap="round" stroke-width="17"><path d="M65 181 C43 156 80 142 65 115 C52 94 56 80 65 64" stroke="#fff"/><path d="M128 188 C99 160 148 143 128 109 C111 82 120 67 128 46" stroke="#eda56d"/><path d="M191 181 C169 156 206 142 191 115 C178 94 182 80 191 64" stroke="#fff"/><path d="M58 219 H198" stroke="#fff"/></g></svg></button><button class="back" type="button" aria-label="Zurück zum Dashboard" title="Zurück zum Dashboard" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.42-1.41L7.83 13H20z"/></svg></button><strong>Thermo Control</strong><span class="version"><span class="version-label">Raumregelung · </span>2.8.4</span></header>
      <main><section class="intro"><div><div class="eyebrow">Temperaturen im Blick</div><h1>Deine Räume</h1><p>Heizung steuern und jeden Raum passend konfigurieren.</p></div></section>
      <div id="error" class="error" role="alert"></div><section class="rooms-grid" id="rooms" aria-label="Räume"></section><div id="empty" class="empty" hidden><div class="empty-symbol" aria-hidden="true">♨</div><h2>Hier beginnt deine Raumregelung</h2><p>Verbinde Thermostate mit deinem ersten Raum. Ein externer Temperatursensor ist optional.</p><button class="primary" id="first-room">Ersten Raum anlegen</button></div><div class="footer"><span class="live"></span><span id="connection">Verbindung wird hergestellt …</span></div></main>
      <dialog id="editor" aria-labelledby="editor-title"><form id="room-form"><div class="dialog-header"><div><h2 id="editor-title">Raum hinzufügen</h2><p>Sensoren, Thermostate und Regelung für diesen Raum.</p></div><button type="button" id="close-editor" aria-label="Schließen">✕</button></div><div class="dialog-body"><div class="error" id="form-error" role="alert"></div><div class="fields">
        <label class="wide">Raumname<input name="name" required maxlength="100" placeholder="z. B. Wohnzimmer"></label>
        <label>Etage / Zone<input name="floor" maxlength="100" placeholder="z. B. Erdgeschoss"></label>
        <label>Gruppe<select name="group_id"><option value="">Keine Gruppe</option></select></label>
        <label>Heizungstyp<select name="heating_type"><option value="radiator">Heizkörper</option><option value="floor">Fußbodenheizung · vorausschauend / TPI</option></select></label>
        <label>Regelungsmodus<select id="room-control-mode" name="control_mode"><option value="direct">Thermostat regelt selbst (nur Zieltemperatur)</option><option value="two_point">Zweipunktregelung (Thermo Control Ein/Aus)</option><option value="pwm">Pulsweitenmodulation (TPI / PWM-Taktung)</option></select></label>
        <label class="checkbox"><input name="use_global_control" type="checkbox"><span>Globale FBH-Parameter verwenden (Gruppenparameter haben Vorrang)</span></label>
        <label class="checkbox wide"><input name="valve_maintenance" type="checkbox"><span>Am täglichen Ventil-Wartungszyklus teilnehmen</span></label>
        <label class="checkbox wide"><input name="use_global_calibration" type="checkbox"><span>Globales Kalibrierungsintervall verwenden</span></label>
        <div><thermo-control-entity-picker name="trvs"></thermo-control-entity-picker><p class="help">Nach Namen oder Entitäts-ID suchen und Thermostate einzeln hinzufügen.</p></div>
        <div><thermo-control-entity-picker name="temperature_sensor"></thermo-control-entity-picker><p class="help">Optional. Ohne externen Sensor wird die gemessene Thermostattemperatur verwendet; bei mehreren Geräten der Mittelwert. Keine Offset-Kalibrierung.</p></div>
        <div class="wide"><thermo-control-entity-picker name="window_sensors"></thermo-control-entity-picker><p class="help">Optional. Die Heizung startet erst wieder, wenn alle Kontakte geschlossen sind.</p></div>
      </div><details id="advanced"><summary>Regelung, Verzögerungen und Presets</summary><div class="fields" id="numeric-fields"></div></details><details id="devices" open><summary>Thermostate und Kalibrierung</summary><p class="help" style="margin-top:12px">Die Offset-Kalibrierung ist nur mit externem Raumtemperatursensor aktiv. Number-Entität auswählen oder ein MQTT-Topic verwenden. Leere Felder erlauben die automatische Geräteerkennung.</p><div id="device-fields"></div></details></div><div class="dialog-footer"><button type="button" id="delete-room" class="danger" hidden>Raum löschen</button><span id="saving" class="saving" hidden>Wird gespeichert …</span><button type="button" id="cancel-editor">Abbrechen</button><button class="primary" type="submit" id="save-room">Raum speichern</button></div></form></dialog>
      <dialog id="confirm-delete" aria-labelledby="delete-title"><div class="confirm"><h2 id="delete-title">Raum löschen?</h2><p id="delete-description"></p><div class="error" id="delete-error" role="alert"></div><div class="confirm-actions"><button id="cancel-delete">Abbrechen</button><button class="danger" id="confirm-delete-button">Raum löschen</button></div></div></dialog>
    `;
    this._extendUI();
    const root = this.shadowRoot;
    root.querySelector(".brand").onclick = () => this.dispatchEvent(new CustomEvent("hass-toggle-menu", { bubbles: true, composed: true }));
    root.querySelector(".back").onclick = () => this._goBack();
    root.querySelector("#first-room").onclick = () => this._openEditor();
    root.querySelector("#close-editor").onclick = () => this._closeEditor();
    root.querySelector("#cancel-editor").onclick = () => this._closeEditor();
    root.querySelector("#room-form").onsubmit = (event) => { event.preventDefault(); this._save(); };
    root.querySelector('[name="trvs"]').onchange = () => { this._readDevices(); this._renderDevices(); };
    root.addEventListener("pointerdown", (event) => {
      for (const picker of root.querySelectorAll("thermo-control-entity-picker")) if (!event.composedPath().includes(picker)) picker.close();
    });
    root.querySelector("#delete-room").onclick = () => this._confirmDelete();
    root.querySelector("#cancel-delete").onclick = () => root.querySelector("#confirm-delete").close();
    root.querySelector("#confirm-delete-button").onclick = () => this._delete();
    root.querySelector("#editor").addEventListener("cancel", (event) => { if (this._busy) event.preventDefault(); });
    root.querySelector("#confirm-delete").addEventListener("cancel", (event) => { if (this._busy) event.preventDefault(); });
  }

  _renderCards() {
    const container = this.shadowRoot.querySelector("#rooms");
    container.replaceChildren();
    this._cards.clear();
    this.shadowRoot.querySelector("#empty").hidden = this._data.rooms.length > 0;
    let currentFloor = null;
    const rooms = [...this._data.rooms].sort((a, b) => (a.config.floor || "Ohne Etage").localeCompare(b.config.floor || "Ohne Etage", "de") || a.config.name.localeCompare(b.config.name, "de"));
    for (const room of rooms) {
      const floor = room.config.floor || "Ohne Etage";
      if (floor !== currentFloor) { const heading = create("h2", floor, "rooms-floor"); container.append(heading); currentFloor = floor; }
      const card = create("article", undefined, "room-tile");
      card.innerHTML = `<div class="card-head"><h2></h2><button class="edit" type="button">Konfigurieren</button></div><div class="status"><span class="dot"></span><span class="status-text"></span></div><div class="measure"><div class="eyebrow">Raumtemperatur</div><span class="temperature">—</span><span class="unit">°C</span><div class="help temperature-source"></div></div><div class="metrics"><div class="metric"><span>Ventilöffnung</span><strong class="position">—</strong></div><div class="metric"><span>Thermostate</span><strong class="trv-count"></strong></div><div class="metric"><span>Fenster</span><strong class="window-status">—</strong></div></div>`;
      card.querySelector("h2").textContent = room.config.name;
      card.querySelector(".edit").onclick = () => this._openEditor(room);
      card.querySelector(".trv-count").textContent = String(room.config.trvs.length);
      card.append(this._climateControls(room.entity_id));
      const scheduleRow = create("div", undefined, "schedule-indicator"), scheduleButton = create("button", undefined, "schedule-toggle"), scheduleIcon = document.createElement("ha-icon");
      scheduleButton.type = "button"; scheduleButton.setAttribute("aria-label", `${room.config.name}: Zeitplan umschalten`); scheduleIcon.setAttribute("icon", "mdi:calendar-check"); scheduleButton.append(scheduleIcon);
      scheduleButton.onclick = () => this._toggleSchedule(room); scheduleRow.append(scheduleButton, create("span", "", "schedule-status")); card.append(scheduleRow);
      const edit = card.querySelector(".edit"); edit.textContent = "⚙"; edit.setAttribute("aria-label", "Konfigurieren"); edit.title = `${room.config.name} konfigurieren`;
      const details = create("div", "", "help control-preview"); card.append(details);
      card.append(this._targetStepper(room.entity_id, room.config.name));
      card.dataset.floor = room.config.floor || "Ohne Etage";
      card.querySelector(".card-head").before(create("div", room.config.floor || "Ohne Etage", "eyebrow"));
      container.append(card);
      this._cards.set(room.id, card);
    }
    this._updateCards();
  }

  _updateCards() {
    if (!this.shadowRoot.querySelector("#rooms")) return;
    const unit = this._hass?.config?.unit_system?.temperature || "°C";
    for (const room of this._data.rooms) {
      const card = this._cards.get(room.id);
      if (!card) continue;
      const state = this._hass?.states?.[room.entity_id];
      const attributes = state?.attributes || {};
      const available = state && !["unknown", "unavailable"].includes(state.state);
      const current = attributes.current_temperature;
      card.querySelector(".temperature").textContent = Number.isFinite(current) ? current.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : "—";
      card.querySelector(".unit").textContent = unit;
      card.querySelector(".temperature-source").textContent = room.config.temperature_sensor ? "Externer Sensor" : room.config.trvs.length > 1 ? "Mittelwert der Thermostattemperaturen" : "Thermostattemperatur";
      card.querySelector(".position").textContent = Number.isFinite(attributes.valve_position) ? `${attributes.valve_position} %` : "—";
      card.querySelector(".window-status").textContent = !room.config.window_sensors?.length ? "Keine" : attributes.window_open ? "Offen" : "Geschlossen";
      const status = !available ? "Nicht verfügbar" : attributes.window_open && !this._nativeAuto(state) ? "Fensterpause" : attributes.hvac_action === "heating" ? "🔥 Heizt" : attributes.hvac_action === "idle" ? "Bereit / Leerlauf" : attributes.hvac_action === "off" || state.state === "off" ? "Ausgeschaltet" : "Heizstatus unbekannt";
      const maintenance = { close: "Wartung · Ventil schließen", open: "Wartung · Ventil öffnen", restore: "Wartung · Wiederherstellen" }[attributes.valve_maintenance_phase];
      card.querySelector(".status-text").textContent = maintenance || status;
      card.querySelector(".status").className = `status ${attributes.window_open ? "window" : attributes.hvac_action === "heating" ? "heating" : ""}`;
      card.classList.toggle("heating", Boolean(available && attributes.hvac_action === "heating"));
      const nativeAuto = state?.state === "auto" || attributes.native_auto;
      this._updateClimateControls(card, state);
      const scheduleButton = card.querySelector(".schedule-toggle"); scheduleButton.disabled = !available;
      scheduleButton.setAttribute("aria-pressed", String(Boolean(attributes.schedule_active)));
      scheduleButton.title = attributes.schedule_active ? "Zeitplan ausschalten · Manuell" : nativeAuto ? "Thermo-Control-Zeitplan aktivieren · Geräte-Auto verlassen" : "Wochenzeitplan aktivieren";
      let until = "";
      if (attributes.schedule_until) { try { until = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: this._data.time_zone || "UTC" }).format(new Date(attributes.schedule_until)); } catch {} }
      card.querySelector(".schedule-status").textContent = attributes.schedule_active ? `${attributes.schedule_override ? "Override" : "Auto"}${until ? ` (bis ${until})` : ""}${attributes.preheating ? " · Vorheizen" : ""}` : "Manuell";
      this._updateTargetStepper(card, room.entity_id, state);
      const detail = card.querySelector(".control-preview");
      const percent = Number.isFinite(attributes.heat_demand) ? `${attributes.heat_demand.toFixed(0)} % Bedarf` : "";
      const trend = Number.isFinite(attributes.temperature_rate) ? ` · ${attributes.temperature_rate.toFixed(2)} °C/h` : "";
      const prediction = Number.isFinite(attributes.predicted_temperature) ? ` · Prognose ${attributes.predicted_temperature.toFixed(1)} °C` : "";
      detail.textContent = nativeAuto ? "Auto · Gerätezeitplan; externe Regelung pausiert." : (attributes.auto_devices?.length ? `${attributes.auto_devices.length} Thermostat(e) in Auto · ` : "") + percent + trend + prediction + (attributes.pre_shutoff ? " · Vorausschauende Abschaltung" : "") + (attributes.interlock_reason ? " · Wärmepumpen-Freigabe fehlt" : "");
    }
  }

  _updateScheduleEditor() {
    const editor = this.shadowRoot.querySelector("thermo-control-schedule-editor");
    if (editor && this._data) editor.context = { data: this._data, hass: this._hass };
  }

  _toggleSchedule(room) {
    const state = this._hass.states[room.entity_id];
    const configured = (this._data.schedules || []).some((plan) => plan.room_id === room.id || plan.group_id && plan.group_id === room.config.group_id);
    if (!configured) { this._switchTab("schedules"); this.shadowRoot.querySelector("thermo-control-schedule-editor").selectOwner(`room:${room.id}`); return; }
    this._service(room, "set_preset_mode", { preset_mode: state?.attributes.schedule_active ? "none" : "schedule" });
  }

  _climateControls(entityId, name = "") {
    const controls = create("div", undefined, "controls");
    for (const [className, title, options, service, key] of [
      ["mode", "Heizung", { off: "Pause / Frostschutz", heat: "Heizen", auto: "Auto · Gerätezeitplan" }, "set_hvac_mode", "hvac_mode"],
      ["preset", "Preset", CLIMATE_PRESETS, "set_preset_mode", "preset_mode"],
    ]) {
      const label = create("label", title), select = create("select", undefined, className);
      select.setAttribute("aria-label", name ? `${name}: ${title}` : title);
      for (const [value, text] of Object.entries(options)) {
        const option = create("option", text); option.value = value; select.append(option);
      }
      select.onchange = (event) => { if (entityId) this._service({ entity_id: entityId }, service, { [key]: event.target.value }); };
      label.append(select); controls.append(label);
    }
    return controls;
  }

  _updateClimateControls(card, state) {
    const attributes = state?.attributes || {};
    const available = state && !["unknown", "unavailable"].includes(state.state);
    const nativeAuto = state?.state === "auto" || attributes.native_auto;
    const mode = card.querySelector(".mode"), preset = card.querySelector(".preset");
    const supportedModes = attributes.hvac_modes || (nativeAuto ? ["off", "heat", "auto"] : ["off", "heat"]);
    for (const option of mode.options) option.disabled = !supportedModes.includes(option.value);
    if (this.shadowRoot.activeElement !== mode) mode.value = nativeAuto ? "auto" : attributes.desired_hvac_mode || state?.state || "off";
    if (this.shadowRoot.activeElement !== preset) preset.value = attributes.preset_mode || "none";
    const supportedPresets = attributes.preset_modes || Object.keys(CLIMATE_PRESETS);
    for (const option of preset.options) option.disabled = !supportedPresets.includes(option.value);
    mode.disabled = !available;
    preset.disabled = !available || this._nativeAuto(state);
  }

  async _service(room, service, data) {
    if (service !== "set_temperature") this._cancelTarget(room.entity_id);
    this._error("");
    try { await this._hass.callService("climate", service, { entity_id: room.entity_id, ...data }); }
    catch (error) { this._error(this._message(error)); }
    this._updateCards();
    this._updateSystem();
  }

  _targetBounds(state) {
    // Keep the standard range, respecting devices with a narrower supported range.
    const attributes = state?.attributes || {};
    const min = Math.max(TARGET_MIN, Number.isFinite(attributes.min_temp) ? attributes.min_temp : TARGET_MIN);
    const max = Math.min(TARGET_MAX, Number.isFinite(attributes.max_temp) ? attributes.max_temp : TARGET_MAX);
    return [Math.ceil(min / TARGET_STEP) * TARGET_STEP, Math.floor(max / TARGET_STEP) * TARGET_STEP];
  }

  _targetStepper(entityId, name, group = false) {
    const row = create("div", undefined, "target-stepper"); row.setAttribute("role", "group"); row.setAttribute("aria-label", `${name}: Solltemperatur`);
    row.dataset.entityId = entityId || "";
    const display = create("div", undefined, "target-display");
    const input = create("input", undefined, "target-input");
    Object.assign(input, { type: "number", min: TARGET_MIN, max: TARGET_MAX, step: TARGET_STEP, required: true });
    input.setAttribute("inputmode", "decimal"); input.setAttribute("aria-label", group ? `${name}: Sollwert` : "Solltemperatur");
    input.oninput = () => {
      if (input.value && input.checkValidity()) this._queueTarget(entityId, Number(input.value));
      else this._cancelTarget(entityId);
    };
    input.onblur = () => { this._updateCards(); this._updateSystem(); };
    const unit = create("span", "°", "target-unit"); unit.setAttribute("aria-hidden", "true"); display.append(input, unit);
    const buttons = [[-TARGET_STEP, "Temperatur senken", "decrease"], [TARGET_STEP, "Temperatur erhöhen", "increase"]].map(([delta, label, className]) => {
      const button = create("button", delta < 0 ? "−" : "+", className); button.type = "button"; button.setAttribute("aria-label", `${name}: ${label}`);
      button.onclick = () => {
        const current = this._targets.get(entityId)?.value ?? this._hass?.states[entityId]?.attributes.temperature;
        if (!Number.isFinite(current)) return;
        const [min, max] = this._targetBounds(this._hass.states[entityId]);
        const value = Math.min(max, Math.max(min, Math.round((current + delta) / TARGET_STEP) * TARGET_STEP));
        if (value !== current) this._queueTarget(entityId, value);
      };
      return button;
    });
    row.append(buttons[0], display, buttons[1]);
    return row;
  }

  _nativeAuto(state) {
    return state?.state === "auto" || Boolean(state?.attributes?.native_auto || state?.attributes?.auto_rooms?.length);
  }

  _updateTargetStepper(card, entityId, state) {
    const input = card.querySelector(".target-input");
    const [min, max] = this._targetBounds(state);
    const available = Boolean(entityId && state && !this._nativeAuto(state) && !["unknown", "unavailable"].includes(state.state) && Number.isFinite(state.attributes?.temperature) && min <= max);
    if (!available) this._cancelTarget(entityId);
    let pending = this._targets.get(entityId);
    if (pending?.sent && state?.attributes.temperature === pending.value) { this._cancelTarget(entityId); pending = null; }
    const value = pending?.value ?? state?.attributes?.temperature;
    input.min = min; input.max = max;
    if (!available || this.shadowRoot.activeElement !== input || (pending && Number(input.value) !== pending.value)) input.value = Number.isFinite(value) ? value.toFixed(1) : "";
    input.disabled = !available;
    card.querySelector(".decrease").disabled = !available || value <= min;
    card.querySelector(".increase").disabled = !available || value >= max;
    card.querySelector(".target-stepper").setAttribute("aria-busy", String(Boolean(pending)));
  }

  _cancelTarget(entityId, restore = false) {
    const pending = this._targets.get(entityId);
    if (!pending) return;
    clearTimeout(pending.timer); clearTimeout(pending.expiry);
    this._targets.delete(entityId);
    if (restore) {
      const value = this._hass?.states[entityId]?.attributes.temperature;
      for (const row of this.shadowRoot.querySelectorAll(".target-stepper")) {
        if (row.dataset.entityId === entityId) row.querySelector("input").value = Number.isFinite(value) ? value.toFixed(1) : "";
      }
    }
  }

  _queueTarget(entityId, value) {
    const state = this._hass?.states[entityId];
    const [min, max] = this._targetBounds(state);
    if (!this.isConnected || !state || this._nativeAuto(state) || ["unknown", "unavailable"].includes(state.state) || !Number.isFinite(value) || value < min || value > max || value / TARGET_STEP % 1) return;
    const previous = this._targets.get(entityId);
    // The old HA value may still be visible after an earlier command was accepted.
    const hasSentTarget = Boolean(previous?.sent || previous?.hasSentTarget || this._targetRequests.has(entityId));
    this._cancelTarget(entityId);
    if (value !== state.attributes.temperature || hasSentTarget) {
      const pending = { value, sent: false, hasSentTarget };
      pending.timer = setTimeout(() => this._sendTarget(entityId, pending), TARGET_DEBOUNCE);
      this._targets.set(entityId, pending);
    }
    this._updateCards(); this._updateSystem();
  }

  async _sendTarget(entityId, pending) {
    // Serialize overlapping requests for an entity so the final tap always wins.
    const previous = this._targetRequests.get(entityId);
    if (previous) await previous.catch(() => {});
    if (!this.isConnected || this._targets.get(entityId) !== pending || this._nativeAuto(this._hass?.states[entityId])) return;
    pending.sent = true;
    const request = Promise.resolve().then(() => this._hass.callService("climate", "set_temperature", { entity_id: entityId, temperature: pending.value }));
    this._targetRequests.set(entityId, request);
    this._error("");
    try {
      await request;
      if (this._targets.get(entityId) === pending) {
        // A successful service call can precede the HA state event. Preserve the preview.
        pending.expiry = setTimeout(() => {
          if (this._targets.get(entityId) !== pending) return;
          this._cancelTarget(entityId, true); this._updateCards(); this._updateSystem();
        }, TARGET_CONFIRM_TIMEOUT);
      }
    } catch (error) {
      if (this._targets.get(entityId) === pending) { this._cancelTarget(entityId, true); this._error(this._message(error)); }
    } finally {
      if (this._targetRequests.get(entityId) === request) this._targetRequests.delete(entityId);
      if (this.isConnected) { this._updateCards(); this._updateSystem(); }
    }
  }

  _climateExclusions() {
    return this._data.rooms.flatMap((room) => [room.entity_id, ...(room.id === this._editing?.id ? [] : room.config.trvs)]).filter(Boolean);
  }

  _configurePicker(picker, name, label, domain, values, options = {}) {
    picker.configure({ name, label, domain, values, ...options });
    picker.hass = this._hass;
    return picker;
  }

  _updatePickers() {
    for (const picker of this.shadowRoot.querySelectorAll("thermo-control-entity-picker")) {
      if (picker.getAttribute("name") === "trvs") picker.excluded = this._climateExclusions();
      picker.hass = this._hass;
    }
  }

  _numberFields(container, definitions, values) {
    container.replaceChildren();
    for (const [name, title, unit, min, max, step] of definitions) {
      const label = create("label", `${title} (${unit})`);
      const input = document.createElement("input");
      Object.assign(input, { type: "number", name, min, max, step, required: true, value: values[name] ?? "" });
      label.append(input); container.append(label);
    }
  }

  _openEditor(room = null) {
    this._editing = room;
    this._editRevision = this._data.revision;
    this._draft = structuredClone(room?.config || { ...this._data.defaults, name: "", trvs: [], temperature_sensor: "", devices: {} });
    const root = this.shadowRoot, form = root.querySelector("#room-form");
    root.querySelector("#form-error").textContent = "";
    root.querySelector("#editor-title").textContent = room ? "Raum konfigurieren" : "Raum hinzufügen";
    this._draft = { ...CONTROL_VALUES, heating_type: "radiator", control_mode: "direct", floor: "", group_id: null, use_global_control: true, use_global_calibration: false, ...this._draft };
    form.elements.name.value = this._draft.name;
    form.elements.floor.value = this._draft.floor;
    form.elements.heating_type.value = this._draft.heating_type;
    root.querySelector("#room-control-mode").value = this._draft.control_mode || (this._draft.heating_type === "floor" ? "pwm" : "direct");
    form.elements.use_global_control.checked = this._draft.use_global_control;
    form.elements.use_global_calibration.checked = this._draft.use_global_calibration;
    form.elements.valve_maintenance.checked = this._draft.valve_maintenance !== false;
    this._groupOptions(form.elements.group_id, this._draft.group_id);
    this._configurePicker(root.querySelector('[name="trvs"]'), "trvs", "Thermostate", "climate", this._draft.trvs, { multiple: true, required: true, excluded: new Set(this._climateExclusions()) });
    this._configurePicker(root.querySelector('[name="temperature_sensor"]'), "temperature_sensor", "Externer Raumtemperatursensor (optional)", "sensor", this._draft.temperature_sensor, { temperatureOnly: true, emptyLabel: "Thermostattemperatur verwenden" });
    this._configurePicker(root.querySelector('[name="window_sensors"]'), "window_sensors", "Fenster- und Türkontakte", "binary_sensor", this._draft.window_sensors || [], { multiple: true });
    this._numberFields(root.querySelector("#numeric-fields"), NUMBERS, this._draft);
    this._renderDevices();
    root.querySelector("#delete-room").hidden = !room;
    root.querySelector("#editor").showModal();
    form.elements.name.focus();
  }

  _selectedTrvs() { return this.shadowRoot.querySelector('[name="trvs"]').value; }

  _renderDevices() {
    const container = this.shadowRoot.querySelector("#device-fields");
    container.replaceChildren();
    for (const entityId of this._selectedTrvs()) {
      const device = { ...this._data.device_defaults, ...this._draft.devices?.[entityId] };
      if (!this._draft.devices?.[entityId]?.regulated_mode) {
        const modes = this._hass.states[entityId]?.attributes.hvac_modes || [];
        if (modes.includes("auto") && !modes.includes("heat")) device.regulated_mode = "auto";
      }
      const section = create("section", undefined, "device"); section.dataset.entityId = entityId;
      section.append(create("h3", this._hass.states[entityId]?.attributes.friendly_name || entityId));
      const fields = create("div", undefined, "fields");
      for (const [key, title, domain] of [["calibration_entity", "Kalibrierungs-Number-Entität", "number"], ["position_entity", "Sensor für die Ventilöffnung", "sensor"], ["internal_sensor", "Interner Temperatursensor (optional)", "sensor"]]) {
        const picker = document.createElement("thermo-control-entity-picker");
        this._configurePicker(picker, key, title, domain, device[key] || "", { temperatureOnly: key === "internal_sensor", emptyLabel: "Automatische Erkennung / keine Zuordnung" }); fields.append(picker);
      }
      const modeLabel = create("label", "Regelungsmodus für dieses Thermostat", "wide"), modeSelect = document.createElement("select");
      modeSelect.name = "control_mode";
      for (const [val, text] of [["room", "Einstellung des Raums übernehmen"], ["direct", "Thermostat regelt selbst (nur Zieltemperatur)"], ["two_point", "Zweipunktregelung (Thermo Control Ein/Aus)"], ["pwm", "Pulsweitenmodulation (TPI / PWM-Taktung)"]]) {
        const opt = document.createElement("option"); opt.value = val; opt.textContent = text; modeSelect.append(opt);
      }
      modeSelect.value = device.control_mode || "room";
      modeLabel.append(modeSelect);
      fields.append(modeLabel);
      fields.append(create("p", "Direkte Thermostatregelung sendet nur die Zieltemperatur an das Thermostat. Das Gerät regelt die Ventilöffnung autonom ohne PWM- oder Ein/Aus-Taktung.", "help wide"));
      fields.append(create("p", "Externe Regelung verwendet Heizen (heat). Auto folgt dem Gerätezeitplan und wird in der Übersicht oder am Thermostat gewählt.", "help wide"));
      const topicLabel = create("label", "MQTT-Topic (alternativ zur Number-Entität)", "wide"), topic = document.createElement("input"); topic.name = "calibration_topic"; topic.value = device.calibration_topic || ""; topic.placeholder = "zigbee2mqtt/wohnzimmer/set/local_temperature_calibration"; topicLabel.append(topic); fields.append(topicLabel);
      const numeric = create("div", undefined, "fields wide"); this._numberFields(numeric, DEVICE_NUMBERS, device); fields.append(numeric);
      const checkboxLabel = create("label", undefined, "checkbox wide"), checkbox = document.createElement("input"); checkbox.type = "checkbox"; checkbox.name = "temperature_is_calibrated"; checkbox.checked = device.temperature_is_calibrated;
      checkboxLabel.append(checkbox, create("span", "Die interne Temperatur enthält den bestehenden Kalibrierungsoffset bereits.")); fields.append(checkboxLabel);
      section.append(fields); container.append(section);
    }
    if (!container.hasChildNodes()) container.append(create("p", "Wähle oben mindestens ein Thermostat aus.", "help"));
  }

  _readDevices() {
    this._draft.devices ||= {};
    for (const section of this.shadowRoot.querySelectorAll(".device")) {
      const modes = this._hass.states[section.dataset.entityId]?.attributes.hvac_modes || [];
      const device = { regulated_mode: modes.includes("auto") && !modes.includes("heat") ? "auto" : "heat" };
      for (const field of section.querySelectorAll("input,select")) {
        if (field.type === "checkbox") device[field.name] = field.checked;
        else if (field.type === "number") device[field.name] = Number(field.value);
        else if (field.value) device[field.name] = field.value;
      }
      for (const picker of section.querySelectorAll("thermo-control-entity-picker")) if (picker.value) device[picker.getAttribute("name")] = picker.value;
      this._draft.devices[section.dataset.entityId] = device;
    }
  }

  _setBusy(busy) {
    this._busy = busy;
    for (const field of this.shadowRoot.querySelectorAll("dialog input,dialog select,dialog button")) field.disabled = busy;
    for (const picker of this.shadowRoot.querySelectorAll("#editor thermo-control-entity-picker")) picker.disabled = busy;
    this.shadowRoot.querySelector("#saving").hidden = !busy;
  }

  async _save() {
    if (this._busy) return;
    const form = this.shadowRoot.querySelector("#room-form");
    if (!form.reportValidity()) return;
    const root = this.shadowRoot;
    // Commit exact IDs typed into the main fields before TRV changes rebuild device fields.
    for (const name of ["trvs", "temperature_sensor", "window_sensors"]) root.querySelector(`[name="${name}"]`).commit();
    for (const picker of root.querySelectorAll("#editor thermo-control-entity-picker")) {
      picker.commit();
      if (!picker.reportValidity()) return;
    }
    this._readDevices();
    const config = { ...this._draft, name: form.elements.name.value.trim(), trvs: this._selectedTrvs(), temperature_sensor: root.querySelector('[name="temperature_sensor"]').value || null, window_sensors: root.querySelector('[name="window_sensors"]').value };
    Object.assign(config, { floor: form.elements.floor.value.trim(), group_id: form.elements.group_id.value || null, heating_type: form.elements.heating_type.value, control_mode: root.querySelector("#room-control-mode").value, use_global_control: form.elements.use_global_control.checked, use_global_calibration: form.elements.use_global_calibration.checked, valve_maintenance: form.elements.valve_maintenance.checked });
    config.devices = Object.fromEntries(config.trvs.map((id) => [id, this._draft.devices[id]]));
    for (const [name] of NUMBERS) config[name] = Number(form.elements[name].value);
    const message = { type: "thermo_control/save_room", config, revision: this._editRevision };
    if (this._editing) message.room_id = this._editing.id;
    this._setBusy(true);
    try { await this._hass.callWS(message); this.shadowRoot.querySelector("#editor").close(); }
    catch (error) { this.shadowRoot.querySelector("#form-error").textContent = this._message(error); this.shadowRoot.querySelector(".dialog-body").scrollTop = 0; }
    finally { this._setBusy(false); }
  }

  _closeEditor() { if (!this._busy) this.shadowRoot.querySelector("#editor").close(); }

  _confirmDelete() {
    this.shadowRoot.querySelector("#delete-description").textContent = `„${this._editing.config.name}“ und die virtuelle Climate-Entität werden entfernt. Die physischen Thermostate bleiben erhalten.`;
    this.shadowRoot.querySelector("#delete-error").textContent = "";
    this.shadowRoot.querySelector("#confirm-delete").showModal();
  }

  async _delete() {
    if (this._busy) return;
    this._setBusy(true);
    try {
      await this._hass.callWS({ type: "thermo_control/delete_room", room_id: this._editing.id, revision: this._editRevision });
      this.shadowRoot.querySelector("#confirm-delete").close(); this.shadowRoot.querySelector("#editor").close();
    } catch (error) { this.shadowRoot.querySelector("#delete-error").textContent = this._message(error); }
    finally { this._setBusy(false); }
  }

  _extendUI() {
    const root = this.shadowRoot, main = root.querySelector("main");
    const style = create("style"); style.textContent = `
      .tabs{display:flex;gap:8px;overflow-x:auto;margin:16px 0 24px;padding:6px;background:rgba(255,255,255,0.02);border:1px solid var(--divider-color,rgba(255,255,255,0.08));border-radius:14px;box-shadow:0 2px 6px rgba(0,0,0,.15);scrollbar-width:none}.tabs::-webkit-scrollbar{display:none}
      .tabs button{white-space:nowrap;border:1px solid transparent;border-radius:12px;padding:10px 18px;font-weight:600;font-size:14px;color:var(--secondary-text-color,#9ca3af);background:transparent;transition:all .2s ease;min-height:42px}
      .tabs button:hover{background:rgba(255,255,255,0.05);color:var(--primary-text-color,#ffffff)}
      .tabs [aria-selected=true]{background:linear-gradient(135deg,#2563eb,#f97316);color:#ffffff;border-color:transparent;box-shadow:0 4px 14px rgba(37,99,235,.35)}
      .tabs [aria-selected=true]:hover{background:linear-gradient(135deg,#2563eb,#f97316);color:#ffffff}
      .heating-card,.master,.analytics,.settings-box,.assignments{padding:24px;background:var(--card-background-color,#1f2937);border:1px solid var(--divider-color,rgba(255,255,255,0.08));border-radius:16px;box-shadow:0 4px 6px -1px rgba(0,0,0,.1);margin-bottom:24px}
      .heating-subtitle{font-size:16px;color:#ffffff;margin:0 0 14px;font-weight:700;letter-spacing:-.01em}
      .system-bar{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px}
      .system-bar span{display:flex;flex-direction:column;gap:4px;font-size:11px;font-weight:700;color:var(--secondary-text-color,#9ca3af);text-transform:uppercase;letter-spacing:0.5px;background:rgba(255,255,255,0.03);border:1px solid var(--divider-color,rgba(255,255,255,0.08));border-radius:14px;padding:14px 16px;min-width:0;overflow-wrap:break-word;transition:all .2s ease}
      .system-bar span:hover{background:rgba(59,130,246,0.08);border-color:rgba(59,130,246,0.3);transform:translateY(-1px)}
      .system-bar span:first-child{background:linear-gradient(135deg,rgba(37,99,235,0.15),rgba(249,115,22,0.15));border-color:rgba(99,102,241,0.3)}
      .system-bar strong{font-size:18px;font-weight:800;color:#ffffff;margin-top:2px;overflow-wrap:break-word}
      .master{display:flex;align-items:center;gap:18px;flex-wrap:wrap;padding:18px 22px}
      .master label{flex:1;min-width:180px;font-size:13px;font-weight:600;color:#ffffff}
      .master input[type=range]{padding:0;accent-color:#f97316;height:8px;border-radius:4px;background:rgba(255,255,255,0.1)}
      .master output{font-size:15px;font-weight:700;background:rgba(249,115,22,0.15);color:#fdba74;padding:6px 16px;border-radius:20px;border:1px solid rgba(249,115,22,0.35);min-width:64px;text-align:center}
      .group-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr));gap:0 8px}
      .table-wrap{overflow-x:auto;border:1px solid var(--divider-color,rgba(255,255,255,0.08));border-radius:14px;margin:16px 0;background:rgba(255,255,255,0.02)}
      table{border-collapse:collapse;width:100%;font-size:13px}
      th,td{text-align:left;padding:14px 16px;border-bottom:1px solid var(--divider-color,rgba(255,255,255,0.06))}
      th{background:rgba(255,255,255,0.03);font-weight:700;font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--secondary-text-color,#9ca3af)}
      td:first-child{min-width:150px}
      td .help{overflow-wrap:anywhere}
      td select{min-width:140px}
      .settings-box h2{font-size:20px;font-weight:700;margin-bottom:18px;color:#ffffff}
      .settings-box .fields{margin:18px 0;gap:14px}
      .settings-box .primary{margin-top:16px}
      .group-row{display:flex;gap:12px;align-items:center;padding:12px 16px;border:1px solid rgba(255,255,255,0.08);border-radius:12px;margin-bottom:8px;background:rgba(255,255,255,0.03)}
      .group-row span{flex:1;font-weight:600;font-size:13px;color:#ffffff}
      .group-form{margin-top:18px;padding-top:18px;border-top:1px solid rgba(255,255,255,0.08)}
      .target-row input{min-width:65px}
      .target-row button{padding:10px;font-size:20px}
      .form-note{margin-top:12px;font-size:13px;color:#60a5fa}
      .analytics{padding:16px 6px 12px}
      .chart-header{padding:0 6px}
      .chart-top{display:flex;gap:10px;align-items:center}
      .chart-top select{flex:1;min-width:0;width:0;border-radius:24px;min-height:38px;height:38px;padding:4px 12px;font-size:13px;background:var(--primary-background-color,#111827);border:1px solid rgba(255,255,255,0.15);color:#ffffff}
      .chart-segments{display:flex;flex:none;border:1px solid rgba(255,255,255,0.15);border-radius:24px;overflow:hidden;background:rgba(255,255,255,0.03)}
      .chart-segments button{border:0;border-radius:0;min-height:38px;padding:4px 14px;font-size:13px;font-weight:600;color:var(--secondary-text-color,#9ca3af);background:transparent}
      .chart-segments button:hover{background:rgba(255,255,255,0.08);color:#ffffff}
      .chart-segments [aria-pressed=true]{background:linear-gradient(135deg,#2563eb,#1d4ed8);color:#ffffff;box-shadow:0 2px 8px rgba(37,99,235,.35)}
      .chart-meta{display:flex;align-items:center;gap:8px;margin-top:10px;min-height:36px}
      .flow-pill{position:relative;display:flex;flex-direction:row;gap:6px;align-items:center;border:1px solid rgba(255,255,255,0.15);border-radius:20px;padding:4px 10px;min-height:32px;flex:none;font-size:12px;font-weight:600;cursor:pointer;background:rgba(255,255,255,0.04);color:#ffffff}
      .flow-pill input{width:14px;height:14px;min-height:0;margin:0;padding:0;accent-color:#467eb2}
      .legend{display:flex;flex:1;min-width:0;justify-content:space-around;gap:6px;margin:0;font-size:10px;flex-wrap:nowrap}
      .legend span{display:grid;grid-template-columns:6px auto;gap:2px 4px;align-items:center;white-space:nowrap;color:var(--secondary-text-color,#9ca3af);font-size:11px;font-weight:600}
      .legend span:before{content:"";display:block;width:6px;height:6px;margin:0;border-radius:50%;background:var(--color)}
      .legend strong{grid-column:1/-1;font-size:17px;line-height:1.15;font-weight:700;color:#ffffff}
      .legend .legend-current strong{font-size:21px}
      .chart-info{position:relative;flex:none;border:0;padding:0;margin:0;border-radius:0}
      .chart-info summary{list-style:none;border:1px solid rgba(255,255,255,0.15);border-radius:50%;width:26px;height:26px;text-align:center;line-height:24px;cursor:pointer;font-size:12px;color:var(--secondary-text-color,#9ca3af)}
      .chart-info summary::-webkit-details-marker{display:none}
      .chart-info p{position:absolute;right:0;top:32px;width:min(290px,80vw);padding:14px;background:var(--card-background-color,#1f2937);border:1px solid rgba(255,255,255,0.15);border-radius:12px;font-size:12px;line-height:1.5;z-index:3;box-shadow:0 8px 24px rgba(0,0,0,.5);color:#d1d5db}
      .chart-wrap{position:relative;width:100%;margin-top:10px}
      .chart{display:block;width:100%;height:clamp(320px,45vh,420px);min-height:320px;margin:0;touch-action:pan-y}
      .chart.has-compressor{height:calc(clamp(320px,45vh,420px) + 76px);min-height:396px}
      .chart text{fill:var(--secondary-text-color,#9ca3af);font:12px system-ui}
      .chart-tooltip{position:absolute;pointer-events:none;max-width:calc(100% - 8px);padding:10px 12px;border-radius:12px;background:rgba(31,41,55,0.92);backdrop-filter:blur(8px);border:1px solid rgba(255,255,255,0.15);box-shadow:0 8px 25px rgba(0,0,0,.6);color:#f3f4f6;font-size:12px;line-height:1.5;z-index:1}
      .chart-tooltip strong{display:block;color:#ffffff;font-size:13px}
      .chart-status{font-size:11px;line-height:1.4;margin:4px 6px 0;color:var(--secondary-text-color,#9ca3af)}
      .chart-status:empty{display:none}
      @media(max-width:360px){.chart-top{gap:4px}.chart-segments button{padding:4px 8px}.chart-meta{gap:4px}.flow-pill{padding:4px 6px}.legend{gap:4px}.legend strong{font-size:15px}.legend .legend-current strong{font-size:19px}}
      .rooms-grid {
        display: grid;
        grid-template-columns: repeat(2, 1fr);
        gap: 8px;
        padding: 0 4px;
      }
      .rooms-floor { grid-column: 1 / -1; margin: 16px 0 6px; font-size: 15px; font-weight: 700; color: var(--secondary-text-color, #9ca3af); }
      .room-tile {
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        background: var(--card-background-color, #1f2937);
        border-radius: 14px;
        padding: 10px;
        min-height: 135px;
        min-width: 0;
        color: var(--primary-text-color, #f3f4f6);
        border: 1px solid var(--divider-color, rgba(255, 255, 255, 0.08));
        box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.15);
        transition: border-color 0.2s ease, box-shadow 0.2s ease, background 0.2s ease;
      }
      .room-tile.heating {
        border-color: rgba(249, 115, 22, 0.6);
        background: linear-gradient(180deg, rgba(249, 115, 22, 0.1) 0%, var(--card-background-color, #1f2937) 100%);
        box-shadow: 0 4px 16px rgba(249, 115, 22, 0.18);
      }
      .room-tile .card-head { gap: 4px; }
      .room-tile h2 { min-width: 0; flex: 1; font-size: 15px; font-weight: 700; overflow-wrap: anywhere; color: #ffffff; }
      .room-tile .edit { width: 44px; min-width: 44px; min-height: 44px; padding: 0; font-size: 18px; border-radius: 10px; background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.1); color: var(--secondary-text-color,#9ca3af); }
      .room-tile .edit:hover { background: rgba(59,130,246,0.15); border-color: #3b82f6; color: #60a5fa; }
      .room-tile .eyebrow { font-size: 9px; overflow-wrap: anywhere; color: var(--secondary-text-color, #9ca3af); }
      .room-tile .status { gap: 4px; font-size: 11px; }
      .room-tile .dot { flex: none; }
      .room-tile .measure { margin: 12px 0; }
      .room-tile .temperature { font-size: 34px; font-weight: 700; color: #ffffff; }
      .room-tile .unit { font-size: 16px; margin-left: 3px; color: var(--secondary-text-color, #9ca3af); }
      .room-tile .metrics { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px; padding: 8px 0; margin-bottom: 10px; }
      .room-tile .metric { background: rgba(255,255,255,.03); border: 1px solid rgba(255,255,255,.06); border-radius: 8px; padding: 5px 4px; text-align: center; }
      .room-tile .metric span { font-size: 10px; overflow-wrap: anywhere; color: var(--secondary-text-color,#9ca3af); }
      .room-tile .metric strong { font-size: 12px; overflow-wrap: anywhere; color: #ffffff; }
      .room-tile .controls { grid-template-columns: minmax(0, 1fr); gap: 8px; }
      .room-tile select { min-width: 0; min-height: 44px; padding: 8px; border-radius: 8px; background: rgba(0,0,0,0.25); border: 1px solid rgba(255,255,255,0.12); color: #ffffff; }
      .room-tile .help { overflow-wrap: anywhere; }
      .schedule-indicator { display: flex; align-items: center; gap: 6px; margin-top: 8px; }
      .schedule-toggle { flex: none; min-width: 44px; min-height: 44px; padding: 6px; border-radius: 10px; background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.1); color: var(--secondary-text-color,#9ca3af); }
      .schedule-toggle[aria-pressed=true] { color: #60a5fa; background: rgba(59,130,246,0.15); border-color: rgba(59,130,246,0.3); }
      .schedule-status { font-size: 11px; overflow-wrap: anywhere; color: var(--secondary-text-color,#9ca3af); }
      .room-tile .control-preview { margin-top: 8px; font-size: 10px; color: var(--secondary-text-color,#9ca3af); }
      .target-stepper { display: grid; grid-template-columns: minmax(44px, 1fr) minmax(0, 1.2fr) minmax(44px, 1fr); gap: 0; width: 100%; margin-top: 12px; border: 1px solid rgba(255,255,255,.12); border-radius: 999px; background: rgba(0,0,0,0.3); color: #ffffff; overflow: hidden; }
      .room-tile .target-stepper { width: calc(100% + 20px); margin-left: -10px; }
      .target-stepper button { min-width: 44px; min-height: 44px; padding: 0; border: 0; border-radius: 0; background: transparent; font-size: 24px; color: #ffffff; touch-action: manipulation; transition: background .15s ease; }
      .target-stepper button:hover { background: rgba(255,255,255,.1); }
      .target-stepper button:disabled { cursor: default; }
      .target-display { display: flex; align-items: center; justify-content: center; min-width: 0; border-left: 1px solid rgba(255,255,255,.08); border-right: 1px solid rgba(255,255,255,.08); }
      .target-display .target-input { width: 4.2ch; flex: 0 1 4.2ch; min-width: 0; min-height: 44px; padding: 0; border: 0; border-radius: 0; background: transparent; color: inherit; text-align: center; font-size: 18px; font-weight: 700; appearance: textfield; }
      .target-display .target-input::-webkit-inner-spin-button, .target-display .target-input::-webkit-outer-spin-button { appearance: none; margin: 0; }
      .target-unit { font-size: 18px; font-weight: 700; }
      .target-stepper :focus-visible { outline-offset: -3px; }
      .group-card { background: var(--card-background-color, #1f2937); border: 1px solid var(--divider-color, rgba(255, 255, 255, 0.08)); border-radius: 12px; padding: 10px 12px; margin-bottom: 8px; display: flex; flex-direction: column; gap: 8px; min-width: 0; box-shadow: 0 2px 6px rgba(0,0,0,0.1); }
      .group-card-header { display: flex; justify-content: space-between; align-items: center; gap: 8px; height: 16px; min-width: 0; }
      .group-card-heading { display: flex; align-items: center; gap: 4px; min-width: 0; }
      .group-card-heading h2 { font-size: 13px; line-height: 16px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; margin: 0; }
      .group-home { flex: none; width: 14px; height: 14px; --mdc-icon-size: 14px; color: var(--secondary-text-color, #9ca3af); }
      .group-state { flex: none; white-space: nowrap; font-size: 11px; line-height: 16px; color: var(--secondary-text-color, #9ca3af); }
      .group-heating { display: flex; align-items: center; gap: 2px; flex: none; font-size: 11px; line-height: 16px; color: #f97316; white-space: nowrap; }
      .group-heating ha-icon { width: 12px; height: 12px; --mdc-icon-size: 12px; }
      .group-current { flex: none; padding: 0 6px; border-radius: 8px; background: rgba(255, 255, 255, 0.06); color: var(--secondary-text-color, #cbd5e1); font-size: 12px; line-height: 16px; font-weight: 600; white-space: nowrap; }
      .group-card-actions { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-width: 0; }
      .group-select-pill { flex: 1; width: 0; min-width: 0; height: 38px; min-height: 38px; background: rgba(255,255,255,.06); border: 1px solid var(--divider-color, rgba(255,255,255,.12)); border-radius: 8px; color: var(--primary-text-color, #fff); font-size: 13px; padding: 0 8px; cursor: pointer; text-overflow: ellipsis; white-space: nowrap; }
      .group-select-pill.mode { flex: .8; }.group-select-pill.preset { flex: 1.2; }
      .group-stepper-compact { display: flex; align-items: center; height: 38px; width: auto; margin: 0; background: rgba(255,255,255,.06); border: 1px solid var(--divider-color, rgba(255,255,255,.12)); border-radius: 8px; overflow: hidden; flex-shrink: 0; }
      .group-stepper-compact button { width: 34px; min-width: 34px; min-height: 0; height: 100%; border: none; background: transparent; color: var(--primary-text-color, #fff); font-size: 16px; font-weight: bold; padding: 0; }
      .group-stepper-compact .target-display { padding: 0 4px; height: 100%; }
      .group-card .group-stepper-compact .target-input { width: 4.1ch; flex: 0 0 4.1ch; height: 100%; min-height: 0; font-size: 13px; font-weight: 600; }
      .group-card .group-stepper-compact .target-unit { padding: 0; font-size: 13px; font-weight: 600; }
      @media(max-width:360px) { .group-card-header { gap: 4px; }.group-card-heading { gap: 3px; }.group-select-pill { font-size: 12px; padding: 0 4px; }.group-select-pill.mode { flex: .9; }.group-select-pill.preset { flex: 1.1; } }
      @media(max-width:650px) {
        .tabs { margin: 4px 0 8px; padding: 3px; gap: 3px; border-radius: 10px; }
        .tabs button { font-size: 12px; padding: 5px 10px; min-height: 34px; border-radius: 8px; }
        .heating-card { padding: 10px 12px; margin-bottom: 8px; border-radius: 12px; }
        .heating-subtitle { font-size: 13px; margin: 0 0 6px; }
        .system-bar { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px; }
        .system-bar span { padding: 6px 8px; border-radius: 8px; gap: 2px; font-size: 10px; }
        .system-bar strong { font-size: 13px; margin-top: 1px; }
        .master { padding: 6px 10px; margin-bottom: 6px; border-radius: 12px; gap: 8px; }
        .master label { font-size: 11px; min-width: 140px; overflow-wrap: anywhere; }
        .master output { font-size: 12px; padding: 3px 8px; min-width: 48px; border-radius: 12px; }
        .assignments, .settings-box { padding: 12px; margin-bottom: 10px; border-radius: 12px; }
        .settings-box h2, .assignments h2 { font-size: 16px; margin-bottom: 10px; }
        .settings-box .fields { margin: 10px 0; gap: 10px; }
        table th, table td { padding: 8px 10px; font-size: 12px; }
        .group-row { padding: 8px 10px; margin-bottom: 6px; }
        .rooms-floor { margin: 8px 0 3px; font-size: 12px; }
        .room-tile { padding: 8px 10px; border-radius: 12px; min-height: 0; }
        .room-tile .card-head { gap: 4px; }
        .room-tile h2 { font-size: 13px; line-height: 1.2; }
        .room-tile .edit { width: 36px; min-width: 36px; min-height: 36px; border-radius: 8px; font-size: 15px; }
        .room-tile .status { gap: 3px; font-size: 10px; margin-top: 2px; }
        .room-tile .measure { margin: 3px 0 2px; }
        .room-tile .measure .eyebrow { font-size: 8px; line-height: 1; margin-bottom: 2px; }
        .room-tile .temperature { font-size: 26px; line-height: 1.1; }
        .room-tile .unit { font-size: 13px; margin-left: 2px; }
        .room-tile .temperature-source { font-size: 9px; line-height: 1.1; margin-top: 1px; }
        .room-tile .metrics { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 3px; padding: 3px 0; margin-bottom: 4px; }
        .room-tile .metric { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 3px 2px; border-radius: 6px; min-width: 0; }
        .room-tile .metric span { font-size: 9px; line-height: 1.1; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
        .room-tile .metric strong { font-size: 11px; line-height: 1.2; margin-top: 1px; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
        .room-tile .controls { gap: 4px; }
        .room-tile select { min-height: 38px; padding: 6px 8px; font-size: 12px; border-radius: 8px; }
        .schedule-indicator { margin-top: 4px; gap: 4px; }
        .schedule-toggle { min-width: 38px; min-height: 38px; padding: 4px; border-radius: 8px; }
        .schedule-status { font-size: 10px; }
        .room-tile .control-preview { margin-top: 3px; font-size: 9px; line-height: 1.2; }
        .room-tile .target-stepper { margin-top: 6px; }
      }
      @media(max-width:360px) { main { padding-left: 8px; padding-right: 8px; } .target-display .target-input, .target-unit { font-size: 14px; } }
    `; root.append(style);
    const system = create("section", undefined, "heating-card"), subtitle = create("h2", "Heizung", "heating-subtitle"), values = create("div", undefined, "system-bar");
    subtitle.id = "heating-title"; values.id = "system-bar"; system.setAttribute("aria-label", "Heizungswerte"); system.append(subtitle, values);
    const tabs = create("nav", undefined, "tabs"); tabs.setAttribute("role", "tablist"); tabs.setAttribute("aria-label", "Thermo Control Bereiche"); main.prepend(tabs);
    const overview = create("section"); overview.id = "tab-overview"; overview.setAttribute("role", "tabpanel");
    overview.append(system);
    for (const id of [".intro", "#rooms", "#empty"]) overview.append(main.querySelector(id));
    main.insertBefore(overview, main.querySelector(".footer"));
    const master = create("div", undefined, "master"); master.innerHTML = `<label>Master-Sollwertverschiebung (°C)<input id="master-offset" type="range" min="-5" max="5" step="0.5" value="0"></label><output id="master-value">0 °C</output>`;
    overview.querySelector("#rooms").before(master);
    const groupCards = create("section", undefined, "group-cards"); groupCards.id = "group-cards"; groupCards.setAttribute("aria-label", "Gruppensteuerung"); master.after(groupCards);
    for (const [id, title] of [["overview", "Übersicht"], ["pump", "Wärmepumpe"], ["graphs", "Verläufe & Analyse"], ["schedules", "Zeitpläne"], ["groups", "Thermostate & Gruppen"], ["settings", "Einstellungen"]]) {
      const button = create("button", title); button.type = "button"; button.id = `nav-${id}`; button.setAttribute("role", "tab"); button.setAttribute("aria-controls", `tab-${id}`); button.dataset.tab = id; button.onclick = () => this._switchTab(id); tabs.append(button);
      if (id !== "overview") { const section = create("section"); section.id = `tab-${id}`; section.setAttribute("role", "tabpanel"); main.insertBefore(section, main.querySelector(".footer")); }
      root.querySelector(`#tab-${id}`).setAttribute("aria-labelledby", button.id);
    }
    tabs.onkeydown = (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault(); const buttons = [...tabs.children]; const current = buttons.indexOf(event.target);
      const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : (current + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length;
      this._switchTab(buttons[next].dataset.tab); buttons[next].focus();
    };
    const pumpEditor = document.createElement("thermo-control-heat-pump-editor"); root.querySelector("#tab-pump").append(pumpEditor);
    const scheduleEditor = document.createElement("thermo-control-schedule-editor"); root.querySelector("#tab-schedules").append(scheduleEditor);
    scheduleEditor.addEventListener("schedules-updated", (event) => this._receive({ ...this._data, ...event.detail }));
    const graph = root.querySelector("#tab-graphs"); graph.innerHTML = `<div class="analytics"><div class="chart-header"><div class="chart-top"><select id="graph-room" aria-label="Raum / Gruppe"></select><div id="graph-window" class="chart-segments" role="group" aria-label="Zeitfenster"><button type="button" data-hours="6" aria-pressed="false">6h</button><button type="button" data-hours="24" aria-pressed="true">24h</button><button type="button" data-hours="48" aria-pressed="false">48h</button></div></div><div class="chart-meta"><label class="flow-pill"><input id="graph-flow" type="checkbox" aria-label="Vorlauf"><span>Vorlauf</span></label><div class="legend" aria-label="Aktuelle Temperaturen"><span class="legend-current" style="--color:#287757">Ist<strong id="graph-current">—</strong></span><span style="--color:#c56a35">Soll<strong id="graph-target">—</strong></span><span id="graph-flow-legend" style="--color:#467eb2" hidden>Vorlauf<strong id="graph-flow-value">—</strong></span></div><details class="chart-info"><summary aria-label="Informationen zum Diagramm">?</summary><p>Orange Flächen zeigen gemeldete Heizphasen. Die Sollwertkurve zeigt waagerechte Abschnitte ohne senkrechte Verbindung zwischen Sollwerten. Unbekannte Zustände unterbrechen Kurven und Flächen. Vorlauf nutzt die rechte Temperaturskala. Die zugeordnete Verdichter-Entität erscheint darunter als eigene digitale Spur: 1 = An, 0 = Aus. Violette Flächen zeigen Verdichterlaufzeiten; fehlende Zustände bleiben Lücken. Bei Auswahl „Wärmepumpe: Alle Sensoren“ werden Heizkreis-Vorlauf, Rücklauf, MK-Vorlauf und Verdichter gemeinsam in einem Graph dargestellt. Daten stammen aus dem HA-Recorder; sie werden bei Auswahl und jede Minute neu geladen. Berühre den Graphen für Messwerte.</p></details></div></div><div class="chart-wrap"><svg id="history-chart" class="chart" role="img" tabindex="0" aria-label="Temperaturverlauf mit Heizphasen und Verdichterlaufzeiten"></svg><div id="graph-tooltip" class="chart-tooltip" role="status" hidden></div></div><p id="graph-status" class="chart-status" role="status"></p></div>`;
    root.querySelector("#graph-room").onchange = () => { this._updateGraphLegend(); this._loadHistory(); };
    root.querySelector("#graph-flow").onchange = () => { this._updateGraphLegend(); this._loadHistory(); };
    for (const button of root.querySelectorAll("#graph-window button")) button.onclick = () => {
      this._graphHours = Number(button.dataset.hours);
      for (const item of root.querySelectorAll("#graph-window button")) item.setAttribute("aria-pressed", String(item === button));
      this._loadHistory();
    };
    this._chartResize = new ResizeObserver(() => {
      if (this._tab === "graphs" && this._chartData) this._drawHistory(...this._chartData);
    });
    this._chartResize.observe(root.querySelector(".chart-wrap"));
    const groups = root.querySelector("#tab-groups"); groups.innerHTML = `<div class="assignments"><h2>Räume und Thermostate zuordnen</h2><p>Mehrere Thermostate eines Raums werden gemeinsam gesteuert. Raum bearbeiten für Sensoren, Kontakte und Heizkreise.</p><div class="table-wrap"><table><thead><tr><th>Raum / Thermostate</th><th>Etage / Zone</th><th>Gruppe</th><th>Regelung</th><th></th></tr></thead><tbody id="assignment-rows"></tbody></table></div><button class="primary" id="groups-add-room" disabled>Raum hinzufügen</button></div><div class="settings-box"><h2>Gruppen verwalten</h2><div id="group-list"></div><button id="add-group">Gruppe hinzufügen</button><form id="group-form" class="group-form" hidden><label>Gruppenname<input name="name" required maxlength="100"></label><label class="checkbox"><input name="override" type="checkbox"><span>Eigene FBH-Parameter für diese Gruppe</span></label><div id="group-control" class="fields"></div><button class="primary" type="submit">Gruppe speichern</button><button type="button" id="cancel-group">Abbrechen</button><p class="form-note" id="group-error" role="alert"></p></form></div>`;
    root.querySelector("#groups-add-room").onclick = () => this._openEditor();
    root.querySelector("#add-group").onclick = () => this._openGroup();
    root.querySelector("#cancel-group").onclick = () => { root.querySelector("#group-form").hidden = true; };
    root.querySelector("#group-form").onsubmit = (event) => { event.preventDefault(); this._saveGroup(); };
    root.querySelector("#group-form [name=override]").onchange = (event) => { root.querySelector("#group-control").hidden = !event.target.checked; };
    const settings = root.querySelector("#tab-settings"); settings.innerHTML = `<form id="system-form" class="settings-box"><h2>Tägliche Ventilwartung</h2><div class="fields"><label class="checkbox"><input name="maintenance_enabled" type="checkbox"><span>Täglichen Ventil-Wartungszyklus aktivieren</span></label><label>Wartungszeit (Home-Assistant-Zeitzone)<input name="maintenance_time" type="time" required></label><label>Dauer je Schaltstellung (s)<input name="maintenance_duration" type="number" required min="60" max="600" step="1"></label></div><p class="help">Räume werden nacheinander kurz geschlossen, geöffnet und auf die normale Regelung zurückgestellt – auch bei ausgeschalteter Raumheizung. Standard: 12:00 Uhr, je 180 Sekunden. Für träge Stellantriebe die Dauer passend einstellen. Geräte-Auto wird ausgelassen; Fenster- oder Sensorausfälle unterbrechen die Wartung. Die Wartung meldet keinen zusätzlichen Wärmebedarf.</p><h2>Globale FBH-Regelung</h2><div id="system-control" class="fields"></div><label>Globales Kalibrierungsintervall (s)<input name="calibration_interval" type="number" required min="300" max="86400" step="1"></label><p class="help">FBH-Parameter gelten für Räume mit globaler Regelung; Gruppen können sie überschreiben. Das Kalibrierungsintervall gilt für Räume mit aktiviertem globalem Intervall. Mindestzeiten betreffen Raumventile. Verdichterschutz und interne Warmwasserregelung übernimmt das Gerät.</p><button class="primary" type="submit">Einstellungen speichern</button><p id="settings-status" class="form-note" role="status"></p></form>`;
    root.querySelector("#system-form").onsubmit = (event) => { event.preventDefault(); this._saveSettings(); };
    const slider = root.querySelector("#master-offset"); slider.oninput = () => { root.querySelector("#master-value").textContent = `${Number(slider.value).toLocaleString("de-DE")} °C`; };
    slider.onchange = () => this._masterOffset(Number(slider.value));
    this._switchTab("overview");
  }

  _switchTab(tab) {
    this._tab = tab;
    for (const button of this.shadowRoot.querySelectorAll("[role=tab]")) { const selected = button.dataset.tab === tab; button.setAttribute("aria-selected", String(selected)); button.tabIndex = selected ? 0 : -1; this.shadowRoot.querySelector(`#tab-${button.dataset.tab}`).hidden = !selected; }
    if (tab === "graphs") this._loadHistory();
    if (tab === "settings") this._fillSettings();
    if (tab === "schedules") {
      this._updateScheduleEditor();
      this._hass.callWS({ type: "thermo_control/get_schedules" }).then((result) => { if (result && this.isConnected) this._receive({ ...this._data, ...result }); }).catch((error) => this._error(this._message(error)));
    }
    if (tab !== "graphs") this._historyGeneration += 1;
  }

  _updateNavigation() {
    const button = this.shadowRoot.querySelector(".back");
    if (button) button.hidden = new URLSearchParams(window.location.search).get("back") !== "1";
  }

  _goBack() {
    // HA marks internal navigation with `from`; browser history may instead
    // contain an authentication redirect when a dashboard link is opened directly.
    if (window.history.state?.from !== undefined) window.history.back();
    else {
      window.history.replaceState({ ...window.history.state, root: true }, "", "/");
      window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: true } }));
    }
  }

  _groupOptions(select, selected) {
    select.replaceChildren(); const empty = create("option", "Keine Gruppe"); empty.value = ""; select.append(empty);
    for (const group of this._data.settings?.groups || []) { const option = create("option", group.name); option.value = group.id; select.append(option); }
    select.value = selected || "";
  }

  _renderAssignments() {
    const body = this.shadowRoot.querySelector("#assignment-rows"); body.replaceChildren();
    for (const room of this._data.rooms) {
      const row = create("tr"), name = create("td"); name.append(create("strong", room.config.name), create("div", room.config.trvs.map((id) => this._hass.states[id]?.attributes.friendly_name || id).join(", "), "help")); row.append(name, create("td", room.config.floor || "—"));
      const cell = create("td"), select = create("select"); select.setAttribute("aria-label", `${room.config.name}: Gruppe`); this._groupOptions(select, room.config.group_id); cell.append(select); row.append(cell, create("td", room.config.control_mode === "direct" ? "Thermostat (selbstregelnd)" : (room.config.heating_type === "floor" || room.config.control_mode === "pwm" ? "FBH / TPI" : "Zweipunkt")));
      select.onchange = async () => { select.disabled = true; try { await this._hass.callWS({ type: "thermo_control/save_room", config: { ...room.config, group_id: select.value || null }, room_id: room.id, revision: this._data.revision }); } catch (error) { this._error(this._message(error)); select.value = room.config.group_id || ""; } finally { select.disabled = false; } };
      const edit = create("button", "Raum bearbeiten"); edit.onclick = () => this._openEditor(room); const editCell = create("td"); editCell.append(edit); row.append(editCell); body.append(row);
    }
    const list = this.shadowRoot.querySelector("#group-list"); list.replaceChildren();
    for (const group of this._data.settings.groups) {
      const row = create("div", undefined, "group-row"); row.append(create("span", `${group.name} · ${this._data.rooms.filter((room) => room.config.group_id === group.id).length} Räume`));
      const edit = create("button", "Gruppe bearbeiten"); edit.onclick = () => this._openGroup(group); const remove = create("button", "Gruppe löschen"); remove.onclick = () => this._removeGroup(group.id); row.append(edit, remove); list.append(row);
    }
  }

  _openGroup(group = null) {
    this._editingGroup = group; this._groupRevision = this._data.revision; this._groupSettings = structuredClone(this._data.settings);
    const root = this.shadowRoot, form = root.querySelector("#group-form"); form.hidden = false; form.elements.name.value = group?.name || ""; form.elements.override.checked = Boolean(group && Object.keys(group.control || {}).length);
    this._numberFields(root.querySelector("#group-control"), CONTROL_NUMBERS, { ...this._data.settings.control, ...group?.control }); root.querySelector("#group-control").hidden = !form.elements.override.checked; root.querySelector("#group-error").textContent = ""; form.elements.name.focus();
  }

  async _saveGroup() {
    const form = this.shadowRoot.querySelector("#group-form"); if (!form.reportValidity() || this._groupSaving) return;
    const config = structuredClone(this._groupSettings); const group = { id: this._editingGroup?.id || Array.from(crypto.getRandomValues(new Uint8Array(16)), (value) => value.toString(16).padStart(2, "0")).join(""), name: form.elements.name.value.trim(), control: form.elements.override.checked ? Object.fromEntries(CONTROL_NUMBERS.map(([key]) => [key, Number(form.elements[key].value)])) : {} };
    config.groups = config.groups.filter((item) => item.id !== group.id).concat(group); this._groupSaving = true;
    try { await this._hass.callWS({ type: "thermo_control/save_settings", config, revision: this._groupRevision }); form.hidden = true; }
    catch (error) { this.shadowRoot.querySelector("#group-error").textContent = this._message(error); }
    finally { this._groupSaving = false; }
  }

  async _removeGroup(id) {
    try { await this._hass.callWS({ type: "thermo_control/save_settings", config: { ...this._data.settings, groups: this._data.settings.groups.filter((group) => group.id !== id) }, revision: this._data.revision }); }
    catch (error) { this._error(this._message(error)); }
  }

  _renderGroupCards() {
    const container = this.shadowRoot.querySelector("#group-cards"); container.replaceChildren();
    for (const group of this._data.settings.groups) {
      const mapping = this._data.groups?.find((item) => item.id === group.id);
      const card = create("article", undefined, "group-card"); card.dataset.groupId = group.id;
      const header = create("div", undefined, "group-card-header"), heading = create("div", undefined, "group-card-heading");
      const home = document.createElement("ha-icon"); home.className = "group-home"; home.setAttribute("icon", "mdi:home-outline"); home.setAttribute("aria-hidden", "true");
      const name = create("h2", group.name); name.title = group.name;
      const heating = create("span", undefined, "group-heating"), flame = document.createElement("ha-icon"); flame.setAttribute("icon", "mdi:fire"); flame.setAttribute("aria-hidden", "true");
      heating.append(flame, create("span", "", "group-heating-count")); heating.hidden = true;
      heading.append(home, name, create("span", "", "group-state"), heating); header.append(heading, create("span", "—", "group-current"));
      const actions = create("div", undefined, "group-card-actions"), controls = this._climateControls(mapping?.entity_id, group.name);
      // Reuse service handlers and accessible names while omitting visual labels.
      for (const select of controls.querySelectorAll("select")) {
        select.classList.add("group-select-pill");
        if (select.classList.contains("mode")) select.querySelector('option[value="off"]').textContent = "Aus";
        actions.append(select);
      }
      const stepper = this._targetStepper(mapping?.entity_id, group.name, true); stepper.classList.add("group-stepper-compact"); stepper.querySelector("input").placeholder = "—";
      actions.append(stepper); card.append(header, actions); container.append(card);
    }
  }

  _updateSystem() {
    const root = this.shadowRoot; if (!root.querySelector("#system-bar")) return;
    this._updateGraphLegend();
    const pumpEditor = root.querySelector("thermo-control-heat-pump-editor");
    if (pumpEditor && this._data && this._hass) pumpEditor.context = { data: this._data, hass: this._hass, onShowGraph: (choice) => this._showGraph(choice) };
    const status = this._data.system || {}, bar = root.querySelector("#system-bar"); bar.replaceChildren();
    const temperature = (value) => Number.isFinite(value) ? `${value.toLocaleString("de-DE", { maximumFractionDigits: 1 })} °C` : "—";
    for (const [name, value] of [["Vorlauf Ist / Soll", `${temperature(status.flow)} / ${temperature(status.target)}`], ["Verdichter", status.compressor === true ? "Aktiv" : status.compressor === false ? "Inaktiv" : "Unbekannt"], ["Modus", status.mode || "Nicht zugeordnet"], ["Hausbedarf / freigegeben", `${status.demand ?? 0} % / ${status.eligible_demand ?? 0} %`]]) {
      const item = create("span", name); item.append(create("strong", value)); bar.append(item);
    }
    const pump = this._data.heat_pump;
    if (pump) {
      const items = [["Rücklauf", temperature(pump.return)], ["Warmwasser Ist / Soll", `${temperature(pump.dhw_temperature)} / ${temperature(pump.dhw_target)}`], [`${pump.name || "Wärmepumpe"} · Steuerung`, pump.enabled ? ({standard: "Standard", boost: "PV-Boost", blocked: "Blockiert", off: "Aus", disabled: "Deaktiviert"}[pump.channels?.heating?.profile] || "—") : "Deaktiviert"]];
      if (pump.end != null || pump.shift != null) {
        items.push(["Heizkurve", `${temperature(pump.end)} / ${temperature(pump.shift)}`]);
      }
      if (pump.correction != null || pump.target_correction != null) {
        const corr = pump.correction ?? pump.target_correction;
        const sign = Number(corr) > 0 ? "+" : "";
        items.push(["Zielwertkorrektur", `${sign}${Number(corr).toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} °C`]);
      }
      if (pump.demand_regulation?.enabled) {
        const corr = pump.demand_regulation.correction ?? 0;
        const sign = corr > 0 ? "+" : "";
        items.push(["Bedarfskorrektur", `${sign}${corr.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} °C`]);
        const statusLabel = pump.demand_regulation.status_label || "Aktiv";
        items.push(["Regelungsstatus", statusLabel]);
      }
      for (const [name, value] of items) {
        const item = create("span", name); item.append(create("strong", value)); bar.append(item);
      }
    }
    const slider = root.querySelector("#master-offset"); if (root.activeElement !== slider) { slider.value = this._data.settings?.master_offset || 0; root.querySelector("#master-value").textContent = `${Number(slider.value).toLocaleString("de-DE")} °C`; }
    for (const card of root.querySelectorAll("[data-group-id]")) {
      const mapping = this._data.groups?.find((item) => item.id === card.dataset.groupId); const state = this._hass?.states[mapping?.entity_id]; const attributes = state?.attributes || {};
      const members = this._data.rooms.filter((room) => room.config.group_id === card.dataset.groupId);
      const roomStates = members.map((room) => this._hass?.states[room.entity_id]).filter((member) => member && !["unknown", "unavailable"].includes(member.state));
      const heating = roomStates.filter((member) => member.attributes?.hvac_action === "heating").length;
      const temperatures = roomStates.map((member) => member.attributes?.current_temperature).filter(Number.isFinite);
      const available = state && !["unknown", "unavailable"].includes(state.state);
      const mean = temperatures.length ? temperatures.reduce((sum, value) => sum + value, 0) / temperatures.length : available && Number.isFinite(attributes.current_temperature) ? attributes.current_temperature : null;
      const unit = this._hass.config?.unit_system?.temperature || "°C";
      card.querySelector(".group-state").textContent = `· ${members.length} ${members.length === 1 ? "Raum" : "Räume"}`;
      card.querySelector(".group-heating").hidden = !heating;
      card.querySelector(".group-heating-count").textContent = `${heating} heizt`;
      const current = card.querySelector(".group-current"); current.textContent = Number.isFinite(mean) ? `${mean.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ${unit}` : "—";
      current.setAttribute("aria-label", `Durchschnittliche Raumtemperatur: ${current.textContent}`);
      card.querySelector(".group-card-header").title = `${members.length} ${members.length === 1 ? "Raum" : "Räume"} · ${heating} heizt${attributes.mixed_targets ? " · Unterschiedliche Sollwerte" : ""}${attributes.auto_rooms?.length ? " · Auto-Räume: Gruppensollwert pausiert" : ""}`;
      this._updateClimateControls(card, state);
      this._updateTargetStepper(card, mapping?.entity_id, state);
    }
  }

  _showGraph(choice) {
    this._switchTab("graphs");
    const select = this.shadowRoot.querySelector("#graph-room");
    if (select) {
      if (![...select.options].some((opt) => opt.value === choice)) this._graphChoices();
      select.value = choice;
      this._updateGraphLegend();
      this._loadHistory();
    }
  }

  async _masterOffset(offset) {
    try { await this._hass.callWS({ type: "thermo_control/master_offset", offset }); this._error(""); }
    catch (error) { this._error(this._message(error)); this._updateSystem(); }
  }

  _fillSettings() {
    const config = this._settingsDraft = structuredClone(this._data.settings || SYSTEM_VALUES); this._settingsRevision = this._data.revision;
    const root = this.shadowRoot, form = root.querySelector("#system-form");
    form.elements.calibration_interval.value = config.calibration_interval;
    config.valve_maintenance ||= structuredClone(MAINTENANCE_VALUES);
    form.elements.maintenance_enabled.checked = config.valve_maintenance.enabled;
    form.elements.maintenance_time.value = config.valve_maintenance.time;
    form.elements.maintenance_duration.value = config.valve_maintenance.duration;
    this._numberFields(root.querySelector("#system-control"), CONTROL_NUMBERS, config.control); root.querySelector("#settings-status").textContent = "";
  }

  async _saveSettings() {
    const root = this.shadowRoot, form = root.querySelector("#system-form"); if (!form.reportValidity() || this._settingsSaving) return;
    const config = structuredClone(this._settingsDraft);
    config.control = Object.fromEntries(CONTROL_NUMBERS.map(([key]) => [key, Number(form.elements[key].value)])); config.calibration_interval = Number(form.elements.calibration_interval.value);
    config.valve_maintenance = { enabled: form.elements.maintenance_enabled.checked, time: form.elements.maintenance_time.value, duration: Number(form.elements.maintenance_duration.value) };
    this._settingsSaving = true; form.querySelector("button[type=submit]").disabled = true;
    try { await this._hass.callWS({ type: "thermo_control/save_settings", config, revision: this._settingsRevision }); this._settingsRevision = this._data.revision; this._settingsDraft = config; root.querySelector("#settings-status").textContent = "Einstellungen gespeichert."; }
    catch (error) { root.querySelector("#settings-status").textContent = this._message(error); }
    finally { this._settingsSaving = false; form.querySelector("button[type=submit]").disabled = false; }
  }

  _graphChoices() {
    const select = this.shadowRoot.querySelector("#graph-room"), selected = select.value; select.replaceChildren();
    for (const room of this._data.rooms) { const option = create("option", room.config.name); option.value = room.entity_id || ""; select.append(option); }
    for (const group of this._data.settings.groups) { const option = create("option", `Gruppe: ${group.name}`); option.value = this._data.groups?.find((item) => item.id === group.id)?.entity_id || ""; select.append(option); }
    const hpOption = create("option", "Wärmepumpe: Alle Sensoren");
    hpOption.value = "__heat_pump__";
    select.append(hpOption);
    if ([...select.options].some((option) => option.value === selected)) select.value = selected;
  }

  _chartCelsius(value, unit = this._hass.config?.unit_system?.temperature || "°C") {
    if (value == null || value === "") return null;
    const n = typeof value === "number" ? value : parseFloat(String(value).trim().replace(",", "."));
    if (!Number.isFinite(n)) return null;
    return unit === "°F" ? (n - 32) * 5 / 9 : unit === "K" ? n - 273.15 : n;
  }

  _compressorValue(value) { return value === "on" ? 1 : value === "off" ? 0 : null; }
  _compressorLabel(value) { return value === 1 ? "An" : value === 0 ? "Aus" : "Unbekannt"; }
  _compressorLive() { return `Verdichter · aktuell ${this._compressorLabel(this._compressorValue(this._hass?.states[this._data.settings?.heat_pump?.compressor_entity]?.state))}`; }

  _updateGraphLegend() {
    const root = this.shadowRoot, entityId = root.querySelector("#graph-room")?.value;
    const legend = root.querySelector(".legend");
    if (!legend) return;
    const isHP = entityId === "__heat_pump__";
    const flowPill = root.querySelector(".flow-pill");
    if (flowPill) flowPill.hidden = isHP;
    const hpControl = this._data.settings?.heat_pump_control || {};
    const hpTelemetry = this._data.settings?.heat_pump || {};
    const flowCandidates = [
      hpTelemetry.flow_sensor,
      hpControl.flow_sensor,
      hpControl.heating?.entity,
      "sensor.thermo_control_warmepumpe_vorlauf",
      "sensor.thermo_control_heat_pump_flow",
    ].filter(Boolean);
    const compressorId = hpTelemetry.compressor_entity || null;
    const display = (value) => value == null ? "—" : `${value.toFixed(1)}°`;

    const getCelsius = (candidates) => {
      const list = Array.isArray(candidates) ? candidates : [candidates];
      for (const id of list) {
        if (!id) continue;
        const state = this._hass?.states[id];
        if (!state || ["unknown", "unavailable"].includes(state.state)) continue;
        const a = state.attributes || {};
        const val = (a.current_temperature_celsius != null || a.current_temperature != null)
          ? (a.current_temperature_celsius ?? a.current_temperature)
          : state.state;
        const c = this._chartCelsius(val, a.temperature_unit || a.unit_of_measurement || "°C");
        if (c != null) return c;
      }
      return null;
    };

    if (isHP) {
      const returnCandidates = [hpControl.return_sensor, "sensor.thermo_control_warmepumpe_rucklauf", "sensor.thermo_control_heat_pump_return"].filter(Boolean);
      const mixedCandidates = [hpControl.mixed_sensor, "sensor.thermo_control_mischkreis_vorlauf", "sensor.thermo_control_heat_pump_mixed_flow"].filter(Boolean);
      const flowFallback = this._data.heat_pump?.flow ?? this._data.system?.flow ?? null;
      const returnFallback = this._data.heat_pump?.return ?? null;
      const mixedFallback = this._data.heat_pump?.mixed_flow ?? null;
      const flowVal = getCelsius(flowCandidates) ?? flowFallback;
      const returnVal = getCelsius(returnCandidates) ?? returnFallback;
      const mixedVal = getCelsius(mixedCandidates) ?? mixedFallback;

      legend.setAttribute("aria-label", "Aktuelle Wärmepumpen-Messwerte");
      legend.innerHTML = `<span style="--color:#467eb2">Vorlauf<strong id="graph-hp-flow">${display(flowVal)}</strong></span><span style="--color:#287757">Rücklauf<strong id="graph-hp-return">${display(returnVal)}</strong></span><span style="--color:#e65100">MK Vorlauf<strong id="graph-hp-mixed">${display(mixedVal)}</strong></span>`;
    } else {
      legend.setAttribute("aria-label", "Aktuelle Temperaturen");
      if (!root.querySelector("#graph-current")) {
        legend.innerHTML = `<span class="legend-current" style="--color:#287757">Ist<strong id="graph-current">—</strong></span><span style="--color:#c56a35">Soll<strong id="graph-target">—</strong></span><span id="graph-flow-legend" style="--color:#467eb2" hidden>Vorlauf<strong id="graph-flow-value">—</strong></span>`;
      }
      const state = this._hass?.states[entityId], a = state?.attributes || {}, valid = state && !["unknown", "unavailable"].includes(state.state);
      const flowId = hpTelemetry.flow_sensor || hpControl.flow_sensor || null;
      const flowState = flowId ? this._hass?.states[flowId] : null;
      root.querySelector("#graph-current").textContent = display(valid ? (Number.isFinite(a.current_temperature_celsius) ? a.current_temperature_celsius : this._chartCelsius(a.current_temperature)) : null);
      root.querySelector("#graph-target").textContent = display(valid ? (Number.isFinite(a.effective_target_temperature) ? a.effective_target_temperature : this._chartCelsius(a.temperature)) : null);
      root.querySelector("#graph-flow-value").textContent = display(this._chartCelsius(flowState?.state, flowState?.attributes?.unit_of_measurement || "°C"));
      root.querySelector("#graph-flow-legend").hidden = !root.querySelector("#graph-flow").checked;
    }
    root.querySelector("#history-chart").classList.toggle("has-compressor", Boolean(compressorId));
    const compressorStatus = root.querySelector(".compressor-live"); if (compressorStatus) compressorStatus.textContent = this._compressorLive();
  }

  _clearHistory() {
    const root = this.shadowRoot, svg = root.querySelector("#history-chart");
    this._chartData = null; svg.replaceChildren(); root.querySelector("#graph-tooltip").hidden = true;
    svg.onpointerdown = svg.onpointermove = svg.onpointerleave = svg.onpointercancel = svg.onkeydown = null;
    for (const key of ["roomLow", "roomHigh", "flowLow", "flowHigh"]) delete svg.dataset[key];
  }

  async _loadHistory() {
    const root = this.shadowRoot, entityId = root.querySelector("#graph-room").value, generation = ++this._historyGeneration;
    // Clear stale measurements immediately when changing room, range or overlay.
    this._clearHistory(); this._updateGraphLegend();
    root.querySelector("#graph-status").textContent = "Verlauf wird geladen …";
    if (!entityId) { root.querySelector("#graph-status").textContent = "Lege zuerst einen Raum an."; return; }
    const end = Date.now(), start = end - (this._graphHours || 24) * 3600000;
    const isHP = entityId === "__heat_pump__";
    const hpControl = this._data.settings?.heat_pump_control || {};
    const hpTelemetry = this._data.settings?.heat_pump || {};
    const explicitFlow = hpTelemetry.flow_sensor || hpControl.flow_sensor || null;
    const flowChecked = Boolean(root.querySelector("#graph-flow")?.checked);
    const flowCandidates = isHP
      ? (explicitFlow ? [explicitFlow] : [hpControl.heating?.entity, "sensor.thermo_control_warmepumpe_vorlauf", "sensor.thermo_control_heat_pump_flow"].filter(Boolean))
      : (flowChecked && explicitFlow ? [explicitFlow] : []);
    const returnCandidates = isHP ? (hpControl.return_sensor ? [hpControl.return_sensor] : ["sensor.thermo_control_warmepumpe_rucklauf", "sensor.thermo_control_heat_pump_return"].filter(Boolean)) : [];
    const mixedCandidates = isHP ? (hpControl.mixed_sensor ? [hpControl.mixed_sensor] : ["sensor.thermo_control_mischkreis_vorlauf", "sensor.thermo_control_heat_pump_mixed_flow"].filter(Boolean)) : [];
    const compressorId = hpTelemetry.compressor_entity || null;
    const flowId = isHP ? (flowCandidates[0] || null) : (flowChecked ? explicitFlow : null);
    const returnId = returnCandidates[0] || null;
    const mixedId = mixedCandidates[0] || null;

    const entityIds = isHP
      ? [...new Set([...flowCandidates, ...returnCandidates, ...mixedCandidates, compressorId].filter(Boolean))]
      : [...new Set([entityId, ...(flowChecked ? flowCandidates : []), compressorId].filter(Boolean))];
    if (isHP && !entityIds.length) { root.querySelector("#graph-status").textContent = "Keine Wärmepumpen-Sensoren in den Einstellungen zugeordnet."; return; }
    try {
      const history = await this._hass.callWS({ type: "history/history_during_period", start_time: new Date(start).toISOString(), end_time: new Date(end).toISOString(), entity_ids: entityIds, significant_changes_only: false, minimal_response: false, no_attributes: false });
      if (generation !== this._historyGeneration || !this.isConnected) return;
      this._chartData = [history || {}, entityId, flowCandidates, start, end, compressorId, { isHP, returnId, mixedId, returnCandidates, mixedCandidates, flowId }];
      this._drawHistory(...this._chartData);
    } catch (error) {
      if (generation !== this._historyGeneration || !this.isConnected) return;
      this._clearHistory(); root.querySelector("#graph-status").textContent = "Verlauf nicht verfügbar. " + this._message(error);
    }
  }

  _drawHistory(history, entityId, flowCandidates, start, end, compressorId = null, extra = null) {
    const root = this.shadowRoot, svg = root.querySelector("#history-chart"), tooltip = root.querySelector("#graph-tooltip"); svg.replaceChildren(); tooltip.hidden = true;
    const isHP = Boolean(extra?.isHP);
    const flowId = extra?.flowId || (Array.isArray(flowCandidates) ? flowCandidates[0] : flowCandidates) || null;
    const visible = (series) => { let first = series.findIndex((point) => point.time >= start); if (first < 0) return series.length ? [series.at(-1)] : []; return series.slice(series[first].time === start ? first : Math.max(0, first - 1)); };
    const bounds = (values) => values.length ? [values.reduce((a, b) => Math.min(a, b), Infinity) - 0.5, values.reduce((a, b) => Math.max(a, b), -Infinity) + 0.5] : [19.5, 20.5];
    const compact = (points) => {
      if (points.length < 4000) return points;
      const result = []; let bucket = [], key = null;
      const flush = () => {
        if (!bucket.length) return;
        const minimum = bucket.reduce((a, b) => b.value !== null && (a.value === null || b.value < a.value) ? b : a);
        const maximum = bucket.reduce((a, b) => b.value !== null && (a.value === null || b.value > a.value) ? b : a);
        const missing = bucket.find((point) => point.value === null);
        result.push(...[...new Set([bucket[0], minimum, maximum, missing, bucket.at(-1)].filter(Boolean))].sort((a, b) => a.time - b.time));
      };
      for (const point of points) { const next = Math.floor((point.time - start) / (end - start) * plotWidth); if (key !== next) { flush(); bucket = []; key = next; } bucket.push(point); } flush(); return result;
    };

    const parseSeries = (id) => (history[id] || []).map((state) => {
      const a = state.a || state.attributes || {}, raw = state.lu ?? state.lc ?? state.last_updated ?? state.last_changed;
      const tempRaw = (a.current_temperature_celsius != null || a.current_temperature != null)
        ? (a.current_temperature_celsius ?? a.current_temperature)
        : (state.s ?? state.state);
      return {
        time: typeof raw === "number" ? raw * 1000 : Date.parse(raw),
        value: this._chartCelsius(tempRaw, a.temperature_unit || a.unit_of_measurement || "°C"),
      };
    }).filter((point) => Number.isFinite(point.time) && point.time <= end).sort((a, b) => a.time - b.time);

    const findBestSeries = (candidates) => {
      const list = Array.isArray(candidates) ? candidates : [candidates].filter(Boolean);
      for (const id of list) {
        if (!id) continue;
        const pts = parseSeries(id);
        if (pts.some((p) => p.value !== null)) return pts;
      }
      return list[0] ? parseSeries(list[0]) : [];
    };

    const compressor = compressorId ? visible((history[compressorId] || []).map((state) => {
      const raw = state.lu ?? state.lc ?? state.last_updated ?? state.last_changed;
      return { time: typeof raw === "number" ? raw * 1000 : Date.parse(raw), value: this._compressorValue(state.s ?? state.state) };
    }).filter((point) => Number.isFinite(point.time) && point.time <= end).sort((a, b) => a.time - b.time)) : [];
    const digital = [];
    for (let index = 0; index < compressor.length; index++) {
      const point = compressor[index], from = Math.max(start, point.time), until = Math.min(end, compressor[index + 1]?.time ?? end);
      if (until <= from) continue;
      const previous = digital.at(-1);
      if (previous?.value === point.value && previous.until === from) previous.until = until;
      else digital.push({ time: from, until, value: point.value });
    }

    if (isHP) {
      const flowList = Array.isArray(flowCandidates) ? flowCandidates : [flowCandidates, extra?.flowId].filter(Boolean);
      const returnList = extra?.returnCandidates || [extra?.returnId].filter(Boolean);
      const mixedList = extra?.mixedCandidates || [extra?.mixedId].filter(Boolean);
      const hpFlow = flowList.length ? visible(findBestSeries(flowList)) : [];
      const hpReturn = returnList.length ? visible(findBestSeries(returnList)) : [];
      const hpMixed = mixedList.length ? visible(findBestSeries(mixedList)) : [];
      const allTempValues = [...hpFlow, ...hpReturn, ...hpMixed].map((p) => p.value).filter((v) => v !== null);
      if (!allTempValues.length && !compressorId) { root.querySelector("#graph-status").textContent = "Keine aufgezeichneten Messwerte im gewählten Zeitraum."; return; }
      const [low, high] = bounds(allTempValues);
      svg.classList.toggle("has-compressor", Boolean(compressorId));
      const box = svg.getBoundingClientRect(), width = Math.max(240, box.width), height = Math.max(compressorId ? 396 : 320, box.height), left = 44, right = width - 8, top = 22, bottom = height - 32 - (compressorId ? 76 : 0), plotWidth = right - left;
      svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
      svg.setAttribute("aria-label", "Wärmepumpenverlauf: Vorlauf, Rücklauf, MK Vorlauf und Verdichterlaufzeiten");
      Object.assign(svg.dataset, { roomLow: low, roomHigh: high });
      delete svg.dataset.flowLow; delete svg.dataset.flowHigh;
      const x = (time) => left + Math.max(0, Math.min(1, (time - start) / (end - start))) * plotWidth;
      const y = (value) => bottom - (value - low) / (high - low) * (bottom - top);
      const node = (tag, attributes, text) => { const element = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value)); if (text !== undefined) element.textContent = text; svg.append(element); return element; };
      const zone = this._data.time_zone || this._hass.config?.time_zone;
      const timeLabel = (time, date = false) => new Date(time).toLocaleString("de-DE", { ...(zone ? { timeZone: zone } : {}), ...(date ? { day: "2-digit", month: "2-digit" } : {}), hour: "2-digit", minute: "2-digit" });

      for (let index = 0; index <= 4; index++) {
        const value = low + (high - low) * index / 4;
        node("line", { x1: left, x2: right, y1: y(value), y2: y(value), stroke: "var(--divider-color,#9baa9f)", opacity: 0.6 });
        node("text", { class: "room-axis", x: left - 5, y: y(value) + 4, "text-anchor": "end" }, value.toFixed(1));
      }
      node("text", { x: left - 5, y: 13, "text-anchor": "end" }, "°C");
      const ticks = width < 450 ? 4 : 5;
      for (let index = 0; index < ticks; index++) {
        const time = start + (end - start) * index / (ticks - 1);
        node("text", { class: "time-axis", x: x(time), y: height - 9, "text-anchor": index === 0 ? "start" : index === ticks - 1 ? "end" : "middle" }, timeLabel(time));
      }

      const hpSeries = [
        { points: hpFlow, color: "#467eb2", class: "hp-flow-curve" },
        { points: hpReturn, color: "#287757", class: "hp-return-curve" },
        { points: hpMixed, color: "#e65100", class: "hp-mixed-curve" },
      ];
      for (const s of hpSeries) {
        let path = "", last = null;
        for (const point of compact(s.points)) {
          if (point.value === null) { last = null; continue; }
          const px = x(point.time), py = y(point.value);
          path += last ? ` L${px},${py}` : ` M${px},${py}`;
          last = point;
        }
        if (last) path += ` H${x(end)}`;
        if (path) node("path", { class: `temperature-curve ${s.class}`, d: path, fill: "none", stroke: s.color, "stroke-width": 2, "stroke-linejoin": "round" });
      }

      if (compressorId) {
        const on = bottom + 40, off = bottom + 66, digitalY = (value) => value === 1 ? on : off;
        node("text", { class: "compressor-live", x: left, y: bottom + 22 }, this._compressorLive());
        for (const [value, label] of [[1, "1"], [0, "0"]]) {
          node("line", { class: "compressor-grid", x1: left, x2: right, y1: digitalY(value), y2: digitalY(value), stroke: "var(--divider-color,#9baa9f)", "stroke-dasharray": "2 4", opacity: 0.6 });
          node("text", { class: "compressor-axis", x: left - 5, y: digitalY(value) + 4, "text-anchor": "end" }, label);
        }
        let path = "", previous = null;
        for (const phase of digital) {
          if (phase.value === null) { previous = null; continue; }
          if (phase.value === 1) node("rect", { class: "compressor-band", x: x(phase.time), y: on - 5, width: x(phase.until) - x(phase.time), height: off - on + 10, fill: "rgba(149, 117, 205, 0.18)" });
          path += previous && previous.until === phase.time ? ` V${digitalY(phase.value)} H${x(phase.until)}` : ` M${x(phase.time)},${digitalY(phase.value)} H${x(phase.until)}`;
          previous = phase;
        }
        if (path) node("path", { class: "compressor-curve", d: path, fill: "none", stroke: "#9575cd", "stroke-width": 2, "stroke-linejoin": "round" });
      }

      const cursor = node("line", { class: "chart-cursor", x1: left, x2: left, y1: top, y2: compressorId ? bottom + 66 : bottom, stroke: "var(--secondary-text-color,#69786e)", "stroke-dasharray": "3 3", visibility: "hidden" });
      const atTime = (values, time) => { let lo = 0, hi = values.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (values[mid].time <= time) lo = mid + 1; else hi = mid; } return values[lo - 1]; };
      const hide = () => { tooltip.hidden = true; cursor.setAttribute("visibility", "hidden"); };
      const inspect = (event) => {
        const rect = svg.getBoundingClientRect(), px = (event.clientX - rect.left) / rect.width * width;
        if (px < left || px > right) { hide(); return; }
        const time = start + (px - left) / plotWidth * (end - start);
        cursor.setAttribute("x1", px); cursor.setAttribute("x2", px); cursor.setAttribute("visibility", "visible");
        const temp = (value) => value == null ? "—" : `${value.toFixed(1)} °C`;
        const flowPoint = atTime(hpFlow, time), returnPoint = atTime(hpReturn, time), mixedPoint = atTime(hpMixed, time);
        const lines = [
          create("strong", `${timeLabel(time, (end - start) > 86400000)} Uhr`),
          create("div", `Vorlauf: ${temp(flowPoint?.value)} | Rücklauf: ${temp(returnPoint?.value)}`),
        ];
        if (extra?.mixedId || hpMixed.length > 0) lines.push(create("div", `MK Vorlauf: ${temp(mixedPoint?.value)}`));
        if (compressorId) lines.push(create("div", `Verdichter: ${this._compressorLabel(atTime(compressor, time)?.value)}`));
        tooltip.replaceChildren(...lines);
        tooltip.hidden = false;
        const tip = tooltip.getBoundingClientRect();
        tooltip.style.left = `${Math.max(4, Math.min(rect.width - tip.width - 4, event.clientX - rect.left - tip.width / 2))}px`;
        tooltip.style.top = `${Math.max(0, Math.min(rect.height - tip.height, event.clientY - rect.top - tip.height - 18))}px`;
      };
      svg.onpointerdown = inspect; svg.onpointermove = inspect;
      svg.onpointerleave = (event) => { if (event.pointerType !== "touch") hide(); };
      svg.onpointercancel = hide; svg.onkeydown = (event) => { if (event.key === "Escape") hide(); };

      root.querySelector("#graph-status").textContent = "";
      if (!allTempValues.length) root.querySelector("#graph-status").textContent = "Keine Wärmepumpen-Messwerte im gewählten Zeitraum.";
      if (compressorId && !digital.some((phase) => phase.value !== null)) root.querySelector("#graph-status").textContent += `${root.querySelector("#graph-status").textContent ? " " : ""}Keine Verdichter-Zustände im gewählten Zeitraum.`;
      return;
    }

    const points = (history[entityId] || []).map((state) => {
      const a = state.a || state.attributes || {}, raw = state.lu ?? state.lc ?? state.last_updated ?? state.last_changed;
      const time = typeof raw === "number" ? raw * 1000 : Date.parse(raw), valid = !["unknown", "unavailable"].includes(state.s ?? state.state);
      return { time, current: valid ? (Number.isFinite(a.current_temperature_celsius) ? a.current_temperature_celsius : this._chartCelsius(a.current_temperature)) : null, target: valid ? (Number.isFinite(a.effective_target_temperature) ? a.effective_target_temperature : this._chartCelsius(a.temperature)) : null, action: valid ? a.hvac_action : null, valve: valid && Number.isFinite(a.valve_position) ? a.valve_position : null };
    }).filter((point) => Number.isFinite(point.time) && point.time <= end).sort((a, b) => a.time - b.time);
    const room = visible(points);
    const flowList = Array.isArray(flowCandidates) ? flowCandidates : [flowCandidates].filter(Boolean);
    const water = flowList.length ? visible(findBestSeries(flowList)) : [];
    // Setpoints are held until the next recorded change. Draw separate horizontal
    // plateaus instead of vertical connectors; zero-duration reports have no phase.
    const targets = []; let targetPhase = null;
    const closeTarget = (until) => {
      if (!targetPhase || targetPhase.value === null) return;
      const from = Math.max(start, targetPhase.time), to = Math.min(end, until);
      if (to > from) {
        const previous = targets.at(-1);
        if (previous?.value === targetPhase.value && previous.until === from) previous.until = to;
        else targets.push({ time: from, until: to, value: targetPhase.value });
      }
    };
    for (const point of room) {
      if (!targetPhase || point.target !== targetPhase.value) {
        closeTarget(point.time); targetPhase = { time: point.time, value: point.target };
      }
    }
    closeTarget(end);
    const series = [{ points: room.map((p) => ({ time: p.time, value: p.current })), color: "#287757", axis: "room" }, { points: targets, color: "#c56a35", plateaus: true, axis: "room" }, { points: water, color: "#467eb2", axis: "flow" }];
    const roomValues = series.slice(0, 2).flatMap((s) => s.points.map((p) => p.value).filter((v) => v !== null));
    const flowValues = water.map((p) => p.value).filter((v) => v !== null);
    if (!roomValues.length && !flowValues.length && !compressorId) { root.querySelector("#graph-status").textContent = "Keine aufgezeichneten Messwerte im gewählten Zeitraum."; return; }
    const [low, high] = bounds(roomValues), [flowLow, flowHigh] = bounds(flowValues), dual = flowId && flowValues.length > 0;
    svg.classList.toggle("has-compressor", Boolean(compressorId));
    const box = svg.getBoundingClientRect(), width = Math.max(240, box.width), height = Math.max(compressorId ? 396 : 320, box.height), left = 44, right = width - (dual ? 44 : 8), top = 22, bottom = height - 32 - (compressorId ? 76 : 0), plotWidth = right - left;
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    Object.assign(svg.dataset, { roomLow: low, roomHigh: high });
    if (dual) Object.assign(svg.dataset, { flowLow, flowHigh }); else { delete svg.dataset.flowLow; delete svg.dataset.flowHigh; }
    const x = (time) => left + Math.max(0, Math.min(1, (time - start) / (end - start))) * plotWidth;
    const y = (value, axis = "room") => bottom - (value - (axis === "flow" ? flowLow : low)) / ((axis === "flow" ? flowHigh - flowLow : high - low)) * (bottom - top);
    const node = (tag, attributes, text) => { const element = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value)); if (text !== undefined) element.textContent = text; svg.append(element); return element; };
    // Full-height warm background bands precede all grid lines and curves.
    let phase = null;
    const drawPhase = (until) => { if (phase?.action === "heating" && until > Math.max(start, phase.time)) node("rect", { class: "heating-band", x: x(phase.time), y: top, width: x(until) - x(phase.time), height: bottom - top, fill: "rgba(255, 152, 0, 0.15)" }); };
    for (const point of room) { if (!phase || point.action !== phase.action) { drawPhase(point.time); phase = point; } } drawPhase(end);
    const zone = this._data.time_zone || this._hass.config?.time_zone;
    const timeLabel = (time, date = false) => new Date(time).toLocaleString("de-DE", { ...(zone ? { timeZone: zone } : {}), ...(date ? { day: "2-digit", month: "2-digit" } : {}), hour: "2-digit", minute: "2-digit" });
    for (let index = 0; index <= 4; index++) {
      const value = low + (high - low) * index / 4;
      node("line", { x1: left, x2: right, y1: y(value), y2: y(value), stroke: "var(--divider-color,#9baa9f)", opacity: 0.6 });
      node("text", { class: "room-axis", x: left - 5, y: y(value) + 4, "text-anchor": "end" }, value.toFixed(1));
      if (dual) node("text", { class: "flow-axis", x: right + 5, y: y(value) + 4 }, (flowLow + (flowHigh - flowLow) * index / 4).toFixed(1));
    }
    node("text", { x: left - 5, y: 13, "text-anchor": "end" }, "°C");
    if (dual) node("text", { x: right + 5, y: 13 }, "°C");
    const ticks = width < 450 ? 4 : 5;
    for (let index = 0; index < ticks; index++) {
      const time = start + (end - start) * index / (ticks - 1);
      node("text", { class: "time-axis", x: x(time), y: height - 9, "text-anchor": index === 0 ? "start" : index === ticks - 1 ? "end" : "middle" }, timeLabel(time));
    }
    for (const s of series) {
      let path = "", last = null;
      if (s.plateaus) {
        for (const point of s.points) path += ` M${x(point.time)},${y(point.value)} H${x(point.until)}`;
      } else {
        for (const point of compact(s.points)) { if (point.value === null) { last = null; continue; } const px = x(point.time), py = y(point.value, s.axis); path += last ? ` L${px},${py}` : ` M${px},${py}`; last = point; }
        if (last) path += ` H${x(end)}`;
      }
      if (path) node("path", { class: `temperature-curve ${s.axis}-curve${s.plateaus ? " target-curve" : ""}`, d: path, fill: "none", stroke: s.color, "stroke-width": 2, "stroke-linejoin": "round" });
    }
    if (compressorId) {
      const on = bottom + 40, off = bottom + 66, digitalY = (value) => value === 1 ? on : off;
      node("text", { class: "compressor-live", x: left, y: bottom + 22 }, this._compressorLive());
      for (const [value, label] of [[1, "1"], [0, "0"]]) {
        node("line", { class: "compressor-grid", x1: left, x2: right, y1: digitalY(value), y2: digitalY(value), stroke: "var(--divider-color,#9baa9f)", "stroke-dasharray": "2 4", opacity: 0.6 });
        node("text", { class: "compressor-axis", x: left - 5, y: digitalY(value) + 4, "text-anchor": "end" }, label);
      }
      let path = "", previous = null;
      for (const phase of digital) {
        if (phase.value === null) { previous = null; continue; }
        if (phase.value === 1) node("rect", { class: "compressor-band", x: x(phase.time), y: on - 5, width: x(phase.until) - x(phase.time), height: off - on + 10, fill: "rgba(149, 117, 205, 0.18)" });
        path += previous && previous.until === phase.time ? ` V${digitalY(phase.value)} H${x(phase.until)}` : ` M${x(phase.time)},${digitalY(phase.value)} H${x(phase.until)}`;
        previous = phase;
      }
      if (path) node("path", { class: "compressor-curve", d: path, fill: "none", stroke: "#9575cd", "stroke-width": 2, "stroke-linejoin": "round" });
    }
    const cursor = node("line", { class: "chart-cursor", x1: left, x2: left, y1: top, y2: compressorId ? bottom + 66 : bottom, stroke: "var(--secondary-text-color,#69786e)", "stroke-dasharray": "3 3", visibility: "hidden" });
    const atTime = (values, time) => { let lo = 0, hi = values.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (values[mid].time <= time) lo = mid + 1; else hi = mid; } return values[lo - 1]; };
    const hide = () => { tooltip.hidden = true; cursor.setAttribute("visibility", "hidden"); };
    const inspect = (event) => {
      const rect = svg.getBoundingClientRect(), px = (event.clientX - rect.left) / rect.width * width;
      if (px < left || px > right) { hide(); return; }
      const time = start + (px - left) / plotWidth * (end - start), point = atTime(room, time), flowPoint = atTime(water, time);
      cursor.setAttribute("x1", px); cursor.setAttribute("x2", px); cursor.setAttribute("visibility", "visible");
      const temp = (value) => value == null ? "—" : `${value.toFixed(1)} °C`;
      const action = { heating: "Heizen", idle: "Leerlauf", off: "Aus" }[point?.action] || "Unbekannt";
      tooltip.replaceChildren(create("strong", `${timeLabel(time, (end - start) > 86400000)} Uhr`), create("div", `Ist: ${temp(point?.current)} | Soll: ${temp(point?.target)}`), create("div", `Status: ${action}${point?.valve != null ? ` (Ventil ${Math.round(point.valve)}%)` : ""}${dual ? ` | Vorlauf: ${temp(flowPoint?.value)}` : ""}`));
      if (compressorId) tooltip.append(create("div", `Verdichter: ${this._compressorLabel(atTime(compressor, time)?.value)}`));
      tooltip.hidden = false;
      const tip = tooltip.getBoundingClientRect();
      tooltip.style.left = `${Math.max(4, Math.min(rect.width - tip.width - 4, event.clientX - rect.left - tip.width / 2))}px`;
      tooltip.style.top = `${Math.max(0, Math.min(rect.height - tip.height, event.clientY - rect.top - tip.height - 18))}px`;
    };
    svg.onpointerdown = inspect; svg.onpointermove = inspect;
    svg.onpointerleave = (event) => { if (event.pointerType !== "touch") hide(); };
    svg.onpointercancel = hide; svg.onkeydown = (event) => { if (event.key === "Escape") hide(); };
    // Successful loading needs no permanent explanatory footer.
    root.querySelector("#graph-status").textContent = "";
    if (!roomValues.length) root.querySelector("#graph-status").textContent = "Keine Raum-Messwerte im gewählten Zeitraum.";
    else if (flowId && !flowValues.length) root.querySelector("#graph-status").textContent = "Keine Vorlauf-Messwerte im gewählten Zeitraum.";
    else if (root.querySelector("#graph-flow").checked && !flowId) root.querySelector("#graph-status").textContent = "Kein Vorlaufsensor zugeordnet.";
    if (compressorId && !digital.some((phase) => phase.value !== null)) root.querySelector("#graph-status").textContent += `${root.querySelector("#graph-status").textContent ? " " : ""}Keine Verdichter-Zustände im gewählten Zeitraum.`;
  }

  _message(error) { return error?.message || "Die Aktion konnte nicht ausgeführt werden. Bitte erneut versuchen."; }
  _error(message) { this.shadowRoot.querySelector("#error").textContent = message; }
}

if (!customElements.get("thermo-control-entity-picker")) customElements.define("thermo-control-entity-picker", ThermoControlEntityPicker);
if (!customElements.get("thermo-control-panel")) customElements.define("thermo-control-panel", ThermoControlPanel);
