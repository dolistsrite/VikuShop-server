<script setup lang="ts">
import UnbrokenPrices from './UnbrokenPrices.vue'
import {t} from '../i18n'
import type {Task} from '../api/types'
import {offerTitleForDisplay} from '../domain/offerDisplay'
import {splitOfferTitle} from '../domain/offerTitle'
import AppIcon from '../icons/AppIcon.vue'

defineProps<{parent: number, subtasks: Task[], canWrite: boolean}>()
const emit = defineEmits<{done: [task: Task]}>()

const lines = (task: Task) => splitOfferTitle(task.title) ?? {product: task.title, offer: ''}
</script>

<template>
	<section data-field="subtasks">
		<h2 class="section-row">
			<AppIcon name="format_list_bulleted" />
			{{ t.subtasks }}
		</h2>
		<div
			v-for="task in subtasks"
			:key="task.id"
			class="subtask-row"
			:class="{done: task.done}"
			:data-task="task.id"
		>
			<button
				class="check"
				type="button"
				data-testid="done"
				role="checkbox"
				:aria-checked="task.done"
				:aria-label="t.done"
				:disabled="!canWrite"
				@click="emit('done', task)"
			>
				<span class="circle">
					<AppIcon
						v-if="task.done"
						name="check"
						:size="14"
					/>
				</span>
			</button>
			<RouterLink
				class="subtask"
				:to="`/tasks/${task.id}`"
			>
				<span class="task-title">{{ lines(task).product }}</span>
				<span
					v-if="lines(task).offer"
					class="task-offer"
				><UnbrokenPrices :text="offerTitleForDisplay(lines(task).offer)" /></span>
			</RouterLink>
		</div>
		<RouterLink
			v-if="canWrite"
			class="subtask add"
			:to="{name: 'new-task', query: {parent}}"
		>
			<AppIcon
				name="add"
				:size="20"
			/>
			{{ t.newSubtask }}
		</RouterLink>
	</section>
</template>
