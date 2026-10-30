<script setup>
import { ref, computed } from 'vue'
import { DATE_PATTERNS, DECIMALS, THOUSANDS, POSITIONS, defaultsOf, example, fieldType, formatValue } from '../types.js'

// The type and format settings of a column, with an example of the format.
// Shared by the Field type dialog and the formula dialog.
const props = defineProps({
  // { type, ...settings } (types.js), or null for the first of types (Text, or a formula's own format).
  modelValue: { type: Object, default: null },
  // [{ value, label }] to choose from; 'text' is no type.
  types: { type: Array, required: true },
})
const emit = defineEmits(['update:modelValue'])

// Settings per type, so switching type and back keeps what was set.
const drafts = ref(Object.fromEntries(props.types.map((t) => [t.value, defaultsOf(t.value)])))
if (props.modelValue) drafts.value[props.modelValue.type] = { ...props.modelValue }
const type = computed(() => props.modelValue?.type ?? props.types[0].value)
const field = computed(() => props.modelValue)

function pick(value) {
  emit('update:modelValue', drafts.value[value] ? fieldType(drafts.value[value]) : null)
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

const decimalsLabel = (d) => (d === null ? 'Any' : String(d))
const has = (key) => field.value && key in field.value
const SYMBOLS = ['$', '€', '£', '¥', '₹', '₼', '₺', '₽', 'CHF', 'kr']
</script>

<template>
  <div class="format-fields">
    <div class="types" role="radiogroup" aria-label="Type" :style="{ '--cols': Math.min(types.length, 4) }">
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

    <div v-if="field" class="grid">
      <template v-if="has('symbol')">
        <label for="ff-symbol">Symbol</label>
        <div class="inline">
          <input
            id="ff-symbol"
            class="symbol"
            :value="field.symbol"
            list="ff-symbols"
            maxlength="8"
            spellcheck="false"
            autocomplete="off"
            @input="setSymbol($event.target.value)"
          />
          <datalist id="ff-symbols"><option v-for="s in SYMBOLS" :key="s" :value="s" /></datalist>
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
          <option v-for="p in DATE_PATTERNS" :key="p" :value="p">{{ p }} · {{ example({ type: 'date', pattern: p }) }}</option>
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
    </div>
  </div>
</template>

<style scoped>
.format-fields { display: flex; flex-direction: column; gap: 10px; }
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
input.symbol { width: 64px; font-family: 'JetBrains Mono', ui-monospace, monospace; }
select:focus, input:focus { outline: 1px solid var(--blue); outline-offset: -1px; }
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
</style>
