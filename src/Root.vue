<script setup>
import { ref, shallowRef, defineAsyncComponent } from 'vue'
import App from './App.vue'
import * as server from './server.js'

// Base mode, loaded with the first base opened: the app's own code stays as it was for a single file.
const BaseApp = defineAsyncComponent(() => import('./BaseApp.vue'))

// What the page shows: one file (App, as the URL names it), or a base (BaseApp) while one is open: { key, create },
// create for a new base not written yet. A link to a base while not connected opens App, which asks to connect
// and then hands the base over (open-base).
const urlKey = server.keyFromPath(location.pathname)
const base = shallowRef(urlKey && server.isBase(urlKey) && server.connection.value ? { key: urlKey, create: false } : null)
// After a base closes, App starts with nothing open (blank) at the root URL; key remounts it.
const blank = ref(false)
const appKey = ref(0)

function openBase(key, { create = false } = {}) {
  base.value = { key, create }
}
/** The base closed: to url (server.homePath, /app/, with nothing open, or a file's page, which then opens). */
function leaveBase(url, { empty = false } = {}) {
  history.replaceState(history.state, '', url)
  base.value = null
  blank.value = empty
  appKey.value++
}
</script>

<template>
  <BaseApp
    v-if="base"
    :key="base.key"
    :base-key="base.key"
    :create="base.create"
    @open-base="openBase"
    @leave="leaveBase"
  />
  <App v-else :key="appKey" :blank="blank" @open-base="openBase" />
</template>
