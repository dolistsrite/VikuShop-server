<script setup lang="ts">
import {t} from '../i18n'
import {shortDate} from '../domain/span'
import AppIcon from '../icons/AppIcon.vue'

defineProps<{start: string, due: string, end: string}>()
const emit = defineEmits<{start: [day: string], due: [day: string], end: [day: string]}>()

const tiles = [
	{key: 'start', name: 'start_date', label: t.startDate, icon: 'event_available_outlined'},
	{key: 'due', name: 'due_date', label: t.dueDate, icon: 'flag_outlined'},
	{key: 'end', name: 'end_date', label: t.endDate, icon: 'event_busy_outlined'},
] as const

const show = (day: string) => day ? shortDate(new Date(`${day}T00:00`)) : '–'

// A desktop browser opens the calendar only from its own icon.
function openPicker(event: Event) {
	try {
		(event.target as HTMLInputElement).showPicker?.()
	} catch {
		// Not allowed here; the field still takes typed input.
	}
}

function change(key: 'start' | 'due' | 'end', event: Event) {
	const day = (event.target as HTMLInputElement).value
	if (key === 'start') emit('start', day)
	else if (key === 'due') emit('due', day)
	else emit('end', day)
}
</script>

<template>
	<div
		class="date-row"
		data-field="dates"
	>
		<label
			v-for="tile in tiles"
			:key="tile.key"
			class="field tile"
		>
			<span class="field-label">{{ tile.label }}</span>
			<AppIcon
				:name="tile.icon"
				:size="16"
			/>
			<span class="tile-value">{{ show($props[tile.key]) }}</span>
			<input
				class="overlay"
				type="date"
				:name="tile.name"
				:value="$props[tile.key]"
				@click="openPicker"
				@input="change(tile.key, $event)"
				@change="change(tile.key, $event)"
			>
		</label>
	</div>
</template>
