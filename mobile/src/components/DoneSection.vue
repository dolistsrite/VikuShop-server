<script setup lang="ts">
import {t} from '../i18n'
import AppIcon from '../icons/AppIcon.vue'

defineProps<{count: number, open: boolean}>()
const emit = defineEmits<{toggle: []}>()
</script>

<template>
	<section class="done-section">
		<button
			class="done-head"
			type="button"
			data-testid="done-head"
			:aria-expanded="open"
			@click="emit('toggle')"
		>
			<AppIcon
				:name="open ? 'expand_more' : 'chevron_right'"
				:size="20"
			/>
			{{ t.doneCount(count) }}
		</button>
		<slot v-if="open" />
	</section>
</template>
