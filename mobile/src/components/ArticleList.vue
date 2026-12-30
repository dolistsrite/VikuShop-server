<script setup lang="ts">
import type {Task} from '../api/types'
import type {Article} from '../domain/tree'
import SubtaskToggle from './SubtaskToggle.vue'
import TaskRow from './TaskRow.vue'

const props = defineProps<{articles: Article[], folded: number[]}>()
const emit = defineEmits<{done: [task: Task], favorite: [task: Task], fold: [id: number]}>()

// The entry and what shows below it, in one flat list.
function rows(article: Article): Article[] {
	return props.folded.includes(article.task.id)
		? [article]
		: [article, ...article.children.flatMap(rows)]
}
</script>

<template>
	<ul class="articles">
		<li
			v-for="entry in articles"
			:key="entry.task.id"
			class="article"
		>
			<template
				v-for="row in rows(entry)"
				:key="row.task.id"
			>
				<TaskRow
					:task="row.task"
					:depth="row.depth"
					@done="emit('done', row.task)"
					@favorite="emit('favorite', row.task)"
				/>
				<SubtaskToggle
					v-if="row.children.length"
					:style="{'--depth': row.depth}"
					:open="row.openSubtaskCount"
					:total="row.subtaskCount"
					:expanded="!folded.includes(row.task.id)"
					@click="emit('fold', row.task.id)"
				/>
			</template>
		</li>
	</ul>
</template>
