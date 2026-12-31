<script setup lang="ts">
import {computed} from 'vue'
import AppIcon from '../icons/AppIcon.vue'

const props = defineProps<{open: number, total: number, expanded: boolean}>()

const text = computed(() => {
	const noun = (n: number) => n === 1 ? 'Unteraufgabe' : 'Unteraufgaben'
	return props.open === 0
		? `${props.total} ${noun(props.total)} erledigt`
		: `${props.open} von ${props.total} ${noun(props.total)} offen`
})
</script>

<template>
	<button
		class="subtoggle"
		type="button"
		data-testid="toggle"
		:aria-expanded="expanded"
	>
		<AppIcon
			:name="expanded ? 'expand_more' : 'chevron_right'"
			:size="20"
		/>
		<span>{{ text }}</span>
	</button>
</template>
