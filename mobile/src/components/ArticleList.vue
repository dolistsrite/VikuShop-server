<script setup lang="ts">
import {computed, onUnmounted, ref, watch} from 'vue'
import type {Task} from '../api/types'
import type {Article} from '../domain/tree'
import SubtaskToggle from './SubtaskToggle.vue'
import TaskRow from './TaskRow.vue'

// chunked: thousands of done ones; their rows come as the foot of those
// shown gets near.
const props = defineProps<{articles: Article[], folded: number[], chunked?: boolean}>()
const emit = defineEmits<{done: [task: Task], favorite: [task: Task], fold: [id: number]}>()

// The entry and what shows below it, in one flat list.
function rows(article: Article): Article[] {
	return props.folded.includes(article.task.id)
		? [article]
		: [article, ...article.children.flatMap(rows)]
}

const FIRST_ROWS = 50
const MORE_ROWS = 200
const limit = ref(props.chunked && typeof IntersectionObserver === 'function' ? FIRST_ROWS : Infinity)

// Whole entries until there are `limit` rows.
const shown = computed(() => {
	const entries: {id: number, rows: Article[]}[] = []
	let count = 0
	for (const article of props.articles) {
		if (count >= limit.value) break
		const entry = {id: article.task.id, rows: rows(article)}
		entries.push(entry)
		count += entry.rows.length
	}
	return entries
})

const foot = ref<HTMLElement>()
let observer: IntersectionObserver | undefined
// Watched anew after every step: a foot that is still near brings the next.
watch([foot, limit], ([element]) => {
	observer?.disconnect()
	if (!element) return
	observer = new IntersectionObserver((seen) => {
		if (!seen.some((e) => e.isIntersecting)) return
		observer?.disconnect()
		limit.value += MORE_ROWS
	}, {rootMargin: '0px 0px 1500px'})
	observer.observe(element)
}, {flush: 'post'})
onUnmounted(() => observer?.disconnect())
</script>

<template>
	<ul class="articles">
		<li
			v-for="entry in shown"
			:key="entry.id"
			class="article"
		>
			<template
				v-for="row in entry.rows"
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
	<div
		v-if="shown.length < articles.length"
		ref="foot"
		class="more-rows"
		aria-hidden="true"
	/>
</template>
