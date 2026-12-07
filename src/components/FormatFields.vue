<script setup>
import { ref, computed } from 'vue'
import ComboBox from './ComboBox.vue'
import { Icon } from '../icons.js'
import { CHECK_STYLES, CURRENCIES, DATE_PATTERNS, RATING_MAX, DECIMALS, FAMILIES, PATTERN_LABELS, THOUSANDS, POSITIONS, currencySettings, defaultsOf, example, familyOf, fieldType, formatValue, showChoices, shownText } from '../types.js'

// The type and format settings of a column, with an example of the format.
// Shared by the Field settings dialog (every type in a sidebar, by family, with
// an icon each, and the dialog's own content after the settings in the default
// slot) and a formula's result format there (types in a row). In the sidebar a
// type without format settings (Text, Chips, Formula…) is { type }.
const props = defineProps({
  // { type, ...settings } (types.js), or null for the first of types (a formula's results as they are).
  modelValue: { type: Object, default: null },
  // [{ value, label }] to choose from; 'text' is no type.
  types: { type: Array, required: true },
  // 'row' or 'sidebar'.
  layout: { type: String, default: 'row' },
  // Settings to start a type with instead of its defaults, by type: what the column's cells suggest (a Checkbox's
  // style, a Rating's max).
  starts: { type: Object, default: () => ({}) },
})
const emit = defineEmits(['update:modelValue'])

// Settings per type, so switching type and back keeps what was set.
const drafts = ref(Object.fromEntries(props.types.map((t) => [t.value, fieldType(props.starts[t.value]) ?? defaultsOf(t.value)])))
if (fieldType(props.modelValue)) drafts.value[props.modelValue.type] = fieldType(props.modelValue)
const type = computed(() => props.modelValue?.type ?? props.types[0].value)
// The format settings shown: a value type's, else none.
const field = computed(() => fieldType(props.modelValue))
// For the sidebar: the types by family, under the family's name when it has one.
const groups = computed(() =>
  FAMILIES.map((f) => ({ ...f, types: props.types.filter((t) => familyOf(t.value) === f.value) })).filter((g) => g.types.length)
)
// What a type without a format looks like in the sidebar.
const SAMPLES = { text: 'abc', longtext: 'a¶b', markdown: '**abc**', url: 'example.com', email: 'a@b.com', chips: 'a, b', serverpath: 'a/b.md', formula: 'Price * Qty' }
// Checkbox and Rating show what their cells look like rather than how they are written.
const LOOKS = { checkbox: '☑', rating: '★★★' }
const exampleOf = (value) => LOOKS[value] ?? (drafts.value[value] ? example(drafts.value[value]) : SAMPLES[value] ?? '')
const styleLabel = (s) => `${s.on} / ${s.off || 'blank'}`
const RATING_MAXES = Array.from({ length: RATING_MAX }, (_, i) => i + 1)

function pick(value) {
  if (drafts.value[value]) emit('update:modelValue', fieldType(drafts.value[value]))
  // In a row, the first type (a formula's As is) is none; others without settings (a formula's Chips) are { type }.
  else emit('update:modelValue', props.layout === 'sidebar' || value !== props.types[0].value ? { type: value } : null)
}

/** Change one setting. A decimal mark and thousands separator can't be the same: the other one moves. */
function set(key, value) {
  const next = { ...field.value, [key]: value }
  if (key === 'decimal' && next.thousands === value) next.thousands = value === ',' ? '.' : ','
  if (key === 'thousands' && value && next.decimal === value) next.decimal = value === ',' ? '.' : ','
  const checked = fieldType(next)
  drafts.value[checked.type] = checked
  emit('update:modelValue', checked)
}

/** A symbol is taken once it is one (not empty, no digits or signs); until then the last one stays. */
function setSymbol(value) {
  if (fieldType({ ...field.value, symbol: value }).symbol === value) set('symbol', value)
}

// The Symbol box's list: symbols first, then ISO codes used as symbols, each found by its name and codes too.
const currencyOptions = CURRENCIES.map((c) => ({ value: c.symbol, label: c.name, search: c.codes.filter((x) => x !== c.symbol).join(' ') }))
const codesFrom = CURRENCIES.findIndex((c) => !c.style)

/** A symbol from the list also takes its usual position and separators; they can be changed after. */
function pickSymbol(value) {
  const next = fieldType({ ...field.value, ...currencySettings(value) })
  drafts.value[next.type] = next
  emit('update:modelValue', next)
}

const decimalsLabel = (d) => (d === null ? 'Any' : String(d))
const has = (key) => field.value && key in field.value
// Show decimals: Number, Currency and Percent, fewer than Decimals; none to choose with Decimals 0.
const showable = computed(() => ['number', 'currency', 'percent'].includes(field.value?.type) && showChoices(field.value.decimals).length > 0)
</script>

<template>
  <div class="format-fields" :class="layout">
    <div v-if="layout === 'sidebar'" class="type-list" role="radiogroup" aria-label="Type">
      <template v-for="g in groups" :key="g.value">
        <div v-if="g.heading" class="family" aria-hidden="true">{{ g.label }}</div>
        <button
          v-for="t in g.types"
          :key="t.value"
          type="button"
          role="radio"
          :aria-checked="type === t.value"
          :class="{ on: type === t.value, nested: g.heading }"
          @click="pick(t.value)"
        >
          <Icon :name="`type-${t.value}`" class="type-icon" /><span class="label">{{ t.label }}</span><span class="sample mono">{{ exampleOf(t.value) }}</span>
        </button>
      </template>
    </div>
    <div v-else class="types" role="radiogroup" aria-label="Type" :style="{ '--cols': Math.min(types.length, 5) }">
      <button
        v-for="t in types"
        :key="t.value"
        type="button"
        role="radio"
        :aria-checked="type === t.value"
        :class="{ on: type === t.value }"
        @click="pick(t.value)"
      >
        {{ t.label }}
      </button>
    </div>

    <div class="settings">
    <div v-if="field" class="grid">
      <template v-if="has('symbol')">
        <label for="ff-symbol">Symbol</label>
        <div class="inline">
          <ComboBox
            input-id="ff-symbol"
            name="currency-symbol"
            input-class="symbol"
            :model-value="field.symbol"
            :options="currencyOptions"
            :split-at="codesFrom"
            split-label="ISO codes"
            maxlength="8"
            title="A symbol, or find a currency by name or ISO code"
            @update:model-value="setSymbol"
            @pick="pickSymbol"
          />
          <select id="ff-position" aria-label="Symbol position" :value="field.position" @change="set('position', $event.target.value)">
            <option v-for="p in POSITIONS" :key="p" :value="p">{{ formatValue(1, fieldType({ ...field, position: p, decimals: 0 })) }}</option>
          </select>
        </div>
      </template>

      <template v-if="has('decimals')">
        <label for="ff-decimals">Decimals</label>
        <select id="ff-decimals" :value="String(field.decimals)" @change="set('decimals', $event.target.value === 'null' ? null : Number($event.target.value))">
          <option v-for="d in DECIMALS" :key="String(d)" :value="String(d)">{{ decimalsLabel(d) }}</option>
        </select>
      </template>

      <template v-if="showable">
        <label for="ff-show-decimals">Show decimals</label>
        <div class="inline">
          <select id="ff-show-decimals" :value="String(field.showDecimals ?? null)" @change="set('showDecimals', $event.target.value === 'null' ? null : Number($event.target.value))">
            <option value="null">All</option>
            <option v-for="d in showChoices(field.decimals)" :key="d" :value="String(d)">{{ d }}</option>
          </select>
          <span class="hint">Rounds what cells show; the file keeps every digit.</span>
        </div>
      </template>

      <template v-if="has('thousands')">
        <label for="ff-thousands">Thousands</label>
        <select id="ff-thousands" :value="field.thousands" @change="set('thousands', $event.target.value)">
          <option v-for="t in THOUSANDS" :key="t.value" :value="t.value">{{ t.label }}</option>
        </select>
        <label for="ff-decimal">Decimal mark</label>
        <select id="ff-decimal" :value="field.decimal" @change="set('decimal', $event.target.value)">
          <option value=".">Dot · 1.5</option>
          <option value=",">Comma · 1,5</option>
        </select>
      </template>

      <template v-if="has('pattern')">
        <label for="ff-pattern">Date</label>
        <select id="ff-pattern" :value="field.pattern" @change="set('pattern', $event.target.value)">
          <option v-for="p in DATE_PATTERNS" :key="p" :value="p">{{ PATTERN_LABELS[p] ? `${PATTERN_LABELS[p]} · ` : '' }}{{ p }} · {{ example({ type: 'date', pattern: p }) }}</option>
        </select>
      </template>

      <template v-if="has('clock')">
        <label for="ff-clock">Time</label>
        <div class="inline">
          <select id="ff-clock" :value="field.clock" @change="set('clock', $event.target.value)">
            <option value="24">24-hour · 14:30</option>
            <option value="12">12-hour · 2:30 PM</option>
          </select>
          <button type="button" class="toggle" role="checkbox" :aria-checked="field.seconds" @click="set('seconds', !field.seconds)">
            <span class="check" :class="{ on: field.seconds }" />Seconds
          </button>
        </div>
      </template>

      <template v-if="has('style')">
        <label for="ff-style">Written as</label>
        <div class="inline">
          <select id="ff-style" :value="field.style" @change="set('style', $event.target.value)">
            <option v-for="s in CHECK_STYLES" :key="s.value" :value="s.value">{{ styleLabel(s) }}</option>
          </select>
          <span class="hint">Checked / unchecked. A blank cell is unchecked too.</span>
        </div>
      </template>

      <template v-if="has('max')">
        <label for="ff-max">Stars</label>
        <div class="inline">
          <select id="ff-max" :value="String(field.max)" @change="set('max', Number($event.target.value))">
            <option v-for="n in RATING_MAXES" :key="n" :value="String(n)">{{ n }}</option>
          </select>
          <span class="stars" aria-hidden="true"><span v-for="n in field.max" :key="n" :class="{ on: n <= Math.min(4, field.max) }">★</span></span>
        </div>
      </template>

      <template v-if="field.type === 'duration'">
        <label for="ff-duration">Format</label>
        <select id="ff-duration" :value="String(field.seconds)" @change="set('seconds', $event.target.value === 'true')">
          <option value="false">h:mm · 1:30</option>
          <option value="true">h:mm:ss · 1:30:15</option>
        </select>
      </template>
    </div>

    <div v-if="field" class="example" aria-live="polite">
      <span class="label">Example</span><span class="mono">{{ example(field) }}</span>
      <template v-if="field.showDecimals !== undefined"><span class="label">shows</span><span class="mono">{{ shownText(example(field), field) }}</span></template>
    </div>
    <slot />
    </div>
  </div>
</template>

<style scoped>
.format-fields { display: flex; flex-direction: column; gap: 10px; }
.settings { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.format-fields.sidebar { flex-direction: row; align-items: stretch; gap: 18px; }
.format-fields.sidebar .settings { flex: 1; }
.type-list {
  display: flex;
  flex: none;
  flex-direction: column;
  width: 220px;
  padding: 4px 0;
  border: 1px solid var(--edge);
  background: var(--bg);
}
.type-list .family {
  padding: 8px 12px 3px;
  color: var(--muted-2);
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.type-list button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 4px 12px;
  text-align: left;
}
.type-list button.nested { padding-left: 18px; }
.type-list .label { flex: none; margin-right: auto; white-space: nowrap; }
.type-list .type-icon { flex: none; margin-right: -2px; color: var(--muted); font-size: 14px; }
.type-list button.on .type-icon { color: inherit; opacity: 0.8; }
.type-list .sample { min-width: 0; overflow: hidden; color: var(--muted); font-size: 11px; text-overflow: ellipsis; white-space: nowrap; }
.type-list button:hover:not(.on) { background: var(--hover); }
.type-list button.on { background: var(--fill); color: var(--fill-ink); }
.type-list button.on .sample { color: inherit; opacity: 0.75; }
button { border: none; background: transparent; color: var(--ink); }
.types {
  display: grid;
  grid-template-columns: repeat(var(--cols), auto);
  align-self: flex-start;
  border-top: 1px solid var(--edge);
  border-left: 1px solid var(--edge);
}
.types button { padding: 5px 12px; border-right: 1px solid var(--edge); border-bottom: 1px solid var(--edge); }
.types button:hover:not(.on) { background: var(--hover); }
.types button.on { background: var(--fill); color: var(--fill-ink); }
.grid { display: grid; grid-template-columns: max-content 1fr; align-items: center; gap: 8px 12px; font-size: 13px; }
.grid > label { font-weight: 600; }
.inline { display: flex; align-items: center; gap: 10px; }
select, input {
  min-width: 0;
  padding: 4px 6px;
  border: 1px solid var(--edge);
  border-radius: 0;
  background: var(--surface);
  color: var(--ink);
  font: inherit;
}
.grid > select { justify-self: start; min-width: 160px; }
.inline .combo { flex: none; width: 92px; }
:deep(input.symbol) { width: 100%; font-family: 'JetBrains Mono', ui-monospace, monospace; }
select:focus, input:focus { outline: 1px solid var(--blue); outline-offset: -1px; }
.hint { color: var(--muted); font-size: 12px; }
.stars { color: var(--line); font-size: 15px; letter-spacing: 1px; }
.stars .on { color: var(--star); }
.toggle { display: flex; align-items: center; gap: 8px; padding: 2px 0; }
.check { flex: none; width: 12px; height: 12px; border: 1px solid var(--edge); }
.check.on { background: var(--blue); border-color: var(--blue); }
.example {
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 6px 10px;
  border: 1px solid var(--line);
  background: var(--bg);
  font-size: 13px;
}
.example .label { color: var(--muted-2); font-size: 12px; font-weight: 600; }
.mono { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; }
@media (max-width: 600px) {
  .format-fields.sidebar { flex-direction: column; }
  .type-list { width: auto; }
}
</style>
