<script setup lang="ts">
import {t} from '../i18n'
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
		:aria-label="t.favorite"
	>
		<AppIcon :name="on ? 'star' : 'star_outline'" />
	</button>
</template>
