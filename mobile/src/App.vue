<script setup lang="ts">
import {watch} from 'vue'
import {RouterView, useRoute, useRouter} from 'vue-router'
import {useSession} from './stores/session'

const session = useSession()
const router = useRouter()
const route = useRoute()

// The session ended under the page: refused refresh, or signed out in another tab.
watch(() => session.signedIn, (signedIn) => {
	if (signedIn || route.name === 'login') return
	const next = ['/', '/account'].includes(route.fullPath) ? undefined : route.fullPath
	void router.replace({name: 'login', query: next ? {next} : {}})
})
</script>

<template>
	<!-- No transitions: pages appear at once. -->
	<RouterView />
</template>
