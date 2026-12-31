<script setup lang="ts">
import {useKept} from '../stores/kept'
import Notice from './Notice.vue'

const kept = useKept()
</script>

<template>
	<Notice
		v-for="line in kept.lines"
		:key="line"
	>
		{{ line }}
	</Notice>
</template>
