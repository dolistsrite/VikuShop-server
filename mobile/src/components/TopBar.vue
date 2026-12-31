<script setup lang="ts">
import {t} from '../i18n'
import {useBack} from '../composables/useBack'
import AppIcon from '../icons/AppIcon.vue'

defineProps<{title?: string}>()
const back = useBack()
</script>

<template>
	<header class="topbar">
		<button
			class="iconbtn"
			type="button"
			:aria-label="t.back"
			data-testid="back"
			@click="back"
		>
			<AppIcon name="arrow_back" />
		</button>
		<h1
			v-if="title"
			class="topbar-title"
		>
			{{ title }}
		</h1>
		<span
			v-else
			class="topbar-title"
		/>
		<slot />
	</header>
</template>
