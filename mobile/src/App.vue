<script setup lang="ts">
import {useLive} from './stores/live'
import {onUnmounted, watch} from 'vue'
import {RouterView, useRoute, useRouter} from 'vue-router'
import {useProjects} from './stores/projects'
import {useSearch} from './stores/search'
import {useSession} from './stores/session'
import {useUser} from './stores/user'

const session = useSession()
const router = useRouter()
const route = useRoute()

// The session ended under the page: refused refresh, or signed out in another tab.
const projects = useProjects()
const users = useUser()
const search = useSearch()
// Live updates while somebody is signed in.
const live = useLive()
watch(() => session.signedIn, (signedIn) => signedIn ? live.start() : live.stop(), {immediate: true})
onUnmounted(live.stop)

watch(() => session.signedIn, (signedIn) => {
	if (signedIn) return
	// Nothing of this user stays for the next one.
	projects.clear()
	users.clear()
	search.clear()
	if (route.name === 'login') return
	const next = ['/', '/account'].includes(route.fullPath) ? undefined : route.fullPath
	void router.replace({name: 'login', query: next ? {next} : {}})
})
</script>

<template>
	<!-- No transitions: pages appear at once. -->
	<RouterView v-slot="{Component}">
		<!-- A page of its own per address, so that nothing of one task stays in
		the next one's. -->
		<component
			:is="Component"
			:key="route.path"
		/>
	</RouterView>
</template>
