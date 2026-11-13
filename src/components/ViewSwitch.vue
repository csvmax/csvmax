<script setup>
// Base mode's Table | Gallery | Text, first on the toolbar (and the Text view's bar): the header's tabs of the
// single-file mode, for the table shown. Gallery only while the table has Gallery view on.
defineProps({
  tab: { type: String, required: true },
  gallery: Boolean,
})
const emit = defineEmits(['pick'])
const VIEWS = [
  { id: 'table', label: 'Table' },
  { id: 'gallery', label: 'Gallery' },
  { id: 'text', label: 'Text' },
]
</script>

<template>
  <div class="views" role="group" aria-label="View">
    <template v-for="v in VIEWS" :key="v.id">
      <button v-if="v.id !== 'gallery' || gallery" :class="{ on: tab === v.id }" :aria-pressed="tab === v.id" @click="emit('pick', v.id)">
        {{ v.label }}
      </button>
    </template>
  </div>
</template>

<style scoped>
/* As Row height's buttons: one box, the picked one filled. */
.views { display: flex; flex: none; align-items: stretch; border: 1px solid var(--edge); }
.views button {
  padding: 3px 12px;
  border: none;
  background: transparent;
  font-weight: 600;
  letter-spacing: 0.02em;
  white-space: nowrap;
}
.views button + button { border-left: 1px solid var(--line); }
.views button:hover:not(.on) { background: var(--hover); }
.views button.on { background: var(--fill); color: var(--fill-ink); }
</style>
