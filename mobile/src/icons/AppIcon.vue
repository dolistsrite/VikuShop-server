<script setup lang="ts">
import {icons, viewBox} from './icons'

withDefaults(defineProps<{name: keyof typeof icons, size?: number}>(), {size: 24})
</script>

<template>
	<svg
		class="icon"
		:width="size"
		:height="size"
		:viewBox="viewBox"
		fill="currentColor"
		aria-hidden="true"
		:data-icon="name"
	>
		<path :d="icons[name]" />
	</svg>
</template>
