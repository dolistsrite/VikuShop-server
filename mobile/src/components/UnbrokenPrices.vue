<script setup lang="ts">
// A title of offerTitleForDisplay with each price per unit as a whole word:
// WebKit would break behind the word joiner inside it.
import {computed} from 'vue'

const props = defineProps<{text: string}>()
// Between plain spaces only; the no-break ones hold their words together.
// A word too long for a line is left to wrap.
const words = computed(() => props.text.split(' ').map((word) => ({word, whole: word.includes('\u2060') && word.length <= 24})))
</script>

<template>
	<template
		v-for="({word, whole}, i) in words"
		:key="i"
	><template v-if="i">{{ ' ' }}</template><span
		v-if="whole"
		class="nowrap"
	>{{ word }}</span><template v-else>{{ word }}</template></template>
</template>
