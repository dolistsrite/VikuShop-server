<script setup lang="ts">
import AppIcon from '../icons/AppIcon.vue'

defineProps<{on: boolean}>()
</script>

<template>
	<button
		class="iconbtn star"
		:class="{on}"
		type="button"
		data-testid="star"
		:aria-pressed="on"
		aria-label="Favorit"
	>
		<AppIcon :name="on ? 'star' : 'star_outline'" />
	</button>
</template>
