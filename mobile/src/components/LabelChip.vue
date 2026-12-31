<script setup lang="ts">
import {computed} from 'vue'
import type {Label} from '../api/types'

const props = defineProps<{label: Label}>()

// White or black, whichever reads better on the label's colour.
const style = computed(() => {
	const hex = props.label.hex_color.replace('#', '')
	if (!/^[0-9a-f]{6}$/i.test(hex)) return {}
	const [r, g, b] = [0, 2, 4].map((i) => {
		const c = parseInt(hex.slice(i, i + 2), 16) / 255
		return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
	}) as [number, number, number]
	const light = 0.2126 * r + 0.7152 * g + 0.0722 * b
	return {background: `#${hex}`, color: (light + 0.05) ** 2 > 0.15 ? '#000' : '#fff'}
})
</script>

<template>
	<span
		class="chip"
		:style="style"
	>{{ label.title }}</span>
</template>
