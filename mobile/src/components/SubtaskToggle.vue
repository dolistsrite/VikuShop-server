<script setup lang="ts">
import {t} from '../i18n'
import {computed} from 'vue'
import AppIcon from '../icons/AppIcon.vue'

const props = defineProps<{open: number, total: number, expanded: boolean}>()

const text = computed(() => props.open === 0
	? t.subtasksDone(props.total)
	: t.subtasksOpen(props.open, props.total))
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
