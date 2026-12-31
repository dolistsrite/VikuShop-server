<script setup lang="ts">
import {computed} from 'vue'
import type {Task} from '../api/types'
import {offerTitleForDisplay} from '../domain/offerDisplay'
import {splitOfferTitle} from '../domain/offerTitle'
import {dueBadge, spanText} from '../domain/span'
import AppIcon from '../icons/AppIcon.vue'
import LabelChip from './LabelChip.vue'
import StarButton from './StarButton.vue'

// `list` names the task's list, where rows of several lists stand together.
const props = defineProps<{task: Task, depth: number, list?: {title: string, color: string}, noStar?: boolean}>()
const emit = defineEmits<{done: [], favorite: []}>()

const split = computed(() => splitOfferTitle(props.task.title))
const title = computed(() => split.value?.product ?? offerTitleForDisplay(props.task.title))
const offer = computed(() => split.value && offerTitleForDisplay(split.value.offer))
const span = computed(() => spanText(props.task, new Date(), {subtask: props.depth > 0}))
const due = computed(() => dueBadge(props.task, new Date()))
const people = computed(() => (props.task.assignees ?? []).map((u) => (u.name || u.username).charAt(0).toUpperCase()))
</script>

<template>
	<div
		class="task"
		:class="{sub: depth > 0, done: task.done}"
		:style="{'--depth': depth}"
		data-testid="task-row"
	>
		<button
			class="check"
			type="button"
			data-testid="done"
			role="checkbox"
			:aria-checked="task.done"
			aria-label="Erledigt"
			@click="emit('done')"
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
			class="task-body"
			:to="`/tasks/${task.id}`"
		>
			<span class="task-title">{{ title }}</span>
			<span
				v-if="offer"
				class="task-offer"
			>{{ offer }}</span>
			<span
				v-if="list || span || due || task.labels?.length"
				class="task-meta"
			>
				<span
					v-if="list"
					class="task-list"
				>
					<AppIcon
						name="format_list_bulleted"
						:size="14"
						:style="{color: list.color}"
					/>
					{{ list.title }}
				</span>
				<span
					v-if="span"
					class="task-span"
				>
					<AppIcon
						name="date_range_outlined"
						:size="14"
					/>
					{{ span }}
				</span>
				<span
					v-if="due"
					class="task-span task-due"
					:class="due.tone"
				>
					<AppIcon
						name="flag_outlined"
						:size="14"
					/>
					{{ due.text }}
				</span>
				<LabelChip
					v-for="label in task.labels"
					:key="label.id"
					:label="label"
				/>
			</span>
		</RouterLink>
		<span
			v-for="(initial, i) in people"
			:key="i"
			class="avatar small"
		>{{ initial }}</span>
		<StarButton
			v-if="!noStar"
			:on="task.is_favorite"
			@click="emit('favorite')"
		/>
	</div>
</template>
