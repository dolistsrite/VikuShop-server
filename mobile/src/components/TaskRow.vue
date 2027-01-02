<script setup lang="ts">
import UnbrokenPrices from './UnbrokenPrices.vue'
import {t} from '../i18n'
import {computed} from 'vue'
import type {Task} from '../api/types'
import {assigneeInitials, type Mark} from '../domain/assignees'
import {repeats} from '../domain/repeat'
import {rowTitle} from '../domain/rowTitle'
import {dueBadge, spanText} from '../domain/span'
import AppIcon from '../icons/AppIcon.vue'
import LabelChip from './LabelChip.vue'
import StarButton from './StarButton.vue'

// `list` names the task's list, where rows of several lists stand together.
// `marks` name who the task is for, instead of the circles.
const props = defineProps<{task: Task, depth: number, list?: {title: string, color: string}, marks?: Mark[], noStar?: boolean}>()
const emit = defineEmits<{done: [], favorite: []}>()

const title = computed(() => rowTitle(props.task.title, (props.task.labels ?? []).map((l) => l.title)))
const span = computed(() => spanText(props.task, new Date(), {subtask: props.depth > 0}))
const due = computed(() => dueBadge(props.task, new Date()))
const repeating = computed(() => repeats(props.task.repeat_after ?? 0, props.task.repeat_mode ?? 0))
const people = computed(() => (props.task.assignees ?? []).map(assigneeInitials))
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
			:aria-label="t.done"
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
			<span class="task-title"><UnbrokenPrices :text="title.product" /></span>
			<span
				v-if="title.offer"
				class="task-offer"
			><UnbrokenPrices :text="title.offer" /></span>
			<span
				v-if="list || span || due || repeating || marks?.length || task.labels?.length"
				class="task-meta"
			>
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
				<span
					v-if="repeating"
					class="task-span task-repeat"
					role="img"
					:aria-label="t.repeat"
				>
					<AppIcon
						name="repeat"
						:size="14"
					/>
				</span>
				<!-- As the app's search row (#502b): behind dates the list's name
				starts a line of its own. -->
				<span
					v-if="list && (span || due)"
					class="meta-break"
				/>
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
					v-for="(mark, i) in marks"
					:key="i"
					class="oval"
					role="img"
					:aria-label="mark.name"
				>{{ mark.text }}</span>
				<LabelChip
					v-for="label in task.labels"
					:key="label.id"
					:label="label"
				/>
			</span>
		</RouterLink>
		<span
			v-for="(initial, i) in marks ? [] : people"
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
