<script setup lang="ts">
import {t} from '../i18n'
import AppIcon from '../icons/AppIcon.vue'

const priority = defineModel<number>({required: true})
const labels = t.priorities
</script>

<template>
	<label
		class="field tile"
		data-field="priority"
	>
		<span class="field-label">{{ t.priority }}</span>
		<AppIcon
			name="unfold_more"
			:size="16"
		/>
		<span class="tile-value">{{ priority ? labels[priority] : '–' }}</span>
		<select
			v-model.number="priority"
			class="overlay"
			name="priority"
		>
			<option
				v-for="(label, i) in labels"
				:key="i"
				:value="i"
			>{{ label }}</option>
		</select>
	</label>
</template>
