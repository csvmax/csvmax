<script setup>
import { provide } from 'vue'

// Its content's desk (windows.js, inject('desk') in WindowEdges, WindowControls…): the one given, followed as it
// changes. BaseApp's windows of apps that Button fields opened are on the desktop's desk, or in tabs mode on the
// popup layer's.
const props = defineProps({ desk: { type: Object, required: true } })
provide('desk', new Proxy({}, { get: (_, key) => props.desk[key] }))
</script>

<template>
  <slot />
</template>
