<script setup lang="ts">
import type {Task} from '../api/types'
import {offerTitleForDisplay} from '../domain/offerDisplay'
import {splitOfferTitle} from '../domain/offerTitle'
import AppIcon from '../icons/AppIcon.vue'

defineProps<{parent: number, subtasks: Task[], canAdd: boolean}>()

const lines = (task: Task) => splitOfferTitle(task.title) ?? {product: task.title, offer: ''}
</script>

<template>
	<section data-field="subtasks">
		<h2 class="section-row">
			<AppIcon name="format_list_bulleted" />
			Unteraufgaben
		</h2>
		<RouterLink
			v-for="task in subtasks"
			:key="task.id"
			class="subtask"
			:class="{done: task.done}"
			:to="`/tasks/${task.id}`"
		>
			<span class="task-title">{{ lines(task).product }}</span>
			<span
				v-if="lines(task).offer"
				class="task-offer"
			>{{ offerTitleForDisplay(lines(task).offer) }}</span>
		</RouterLink>
		<RouterLink
			v-if="canAdd"
			class="subtask add"
			:to="{name: 'new-task', query: {parent}}"
		>
			<AppIcon
				name="add"
				:size="20"
			/>
			Neue Unteraufgabe
		</RouterLink>
	</section>
</template>
