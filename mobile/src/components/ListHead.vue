<script setup lang="ts">
import AppIcon from '../icons/AppIcon.vue'
import type {icons} from '../icons/icons'

defineProps<{icon: keyof typeof icons, color?: string, title: string, sub: string}>()
</script>

<template>
	<div class="list-head">
		<h1>
			<AppIcon
				:name="icon"
				:size="22"
				:style="{color}"
			/>
			{{ title }}
		</h1>
		<p>{{ sub }}</p>
	</div>
</template>
