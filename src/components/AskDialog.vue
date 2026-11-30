<script>
const mounted = []
</script>

<script setup>
import { ref, watch, nextTick, onBeforeUnmount } from 'vue'
import { question } from '../files.js'

// Server files' questions (files.js ask), Highland's AskDialog: a title, a message, an optional list (files that clash)
// and text input, and its buttons. Escape or Cancel answers null. Server files has one and so does Add image
// (ImageDialog, also opened from the uploader), and so do notepads (Notepads): the one mounted last of those that can
// show (none of its parents hidden: a minimized window's isn't) shows the question, so it is asked once.
const dialog = ref(null)
const field = ref(null)
const value = ref('')
const me = {
  canShow() {
    for (let el = dialog.value?.parentElement; el; el = el.parentElement) if (getComputedStyle(el).display === 'none') return false
    return !!dialog.value
  },
}
mounted.push(me)
onBeforeUnmount(() => mounted.splice(mounted.indexOf(me), 1))

watch(question, async (q) => {
  if (!q) return dialog.value?.open && dialog.value.close()
  if (mounted.findLast((m) => m.canShow()) !== me) return
  value.value = q.input ?? ''
  await nextTick()
  if (!dialog.value.open) dialog.value.showModal()
  if (field.value) {
    field.value.focus()
    // The name without its extension selected, as file managers do.
    const dot = value.value.lastIndexOf('.')
    field.value.setSelectionRange(0, dot > 0 ? dot : value.value.length)
  }
})

function answer(button) {
  const q = question.value
  question.value = null
  q?.resolve(button === null ? null : { button, value: value.value.trim() })
}
function submit() {
  const primary = question.value?.buttons.find((b) => b.primary) ?? question.value?.buttons[0]
  if (primary) answer(primary.id)
}
</script>

<template>
  <dialog ref="dialog" class="cleanup-dialog ask-dialog" aria-labelledby="ask-title" @cancel.prevent="answer(null)" @close="question && answer(null)">
    <form v-if="question" @submit.prevent="submit">
      <h2 id="ask-title">{{ question.title }}</h2>
      <p v-if="question.warning" class="warning"><span class="tri" />{{ question.warning }}</p>
      <p v-if="question.message" class="effect">{{ question.message }}</p>
      <ul v-if="question.list?.length" class="samples mono">
        <li v-for="item in question.list.slice(0, 12)" :key="item">{{ item }}</li>
        <li v-if="question.list.length > 12" class="muted">and {{ question.list.length - 12 }} more</li>
      </ul>
      <input v-if="question.input !== null" ref="field" v-model="value" class="mono" :placeholder="question.placeholder" spellcheck="false" autocomplete="off" />
      <div class="actions">
        <button type="button" @click="answer(null)">Cancel</button>
        <button
          v-for="b in question.buttons"
          :key="b.id"
          :type="b.primary ? 'submit' : 'button'"
          :class="{ primary: b.primary, danger: b.danger }"
          @click.prevent="answer(b.id)"
        >
          {{ b.label }}
        </button>
      </div>
    </form>
  </dialog>
</template>

<style src="./cleanup-dialog.css" scoped></style>
<style scoped>
.ask-dialog { width: min(480px, calc(100vw - 32px)); }
.effect { min-height: 0; }
.samples { max-height: 220px; overflow: auto; padding: 6px 10px; border: 1px solid var(--line); background: var(--bg); }
input { padding: 5px 8px; }
.actions button.danger { background: var(--red); border-color: var(--red); color: #fff; font-weight: 600; }
.actions button.danger:hover { background: color-mix(in srgb, var(--red) 80%, #000); }
.warning { display: flex; align-items: baseline; gap: 9px; margin: 0; padding: 8px 10px; border-left: 3px solid var(--yellow); background: color-mix(in srgb, var(--yellow) 14%, transparent); font-size: 13.5px; }
.tri { flex: none; width: 10px; height: 10px; background: var(--yellow); clip-path: polygon(50% 0, 100% 100%, 0 100%); }
</style>
