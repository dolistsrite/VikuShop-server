import {onUnmounted, ref} from 'vue'
import {onBeforeRouteLeave, onBeforeRouteUpdate, type RouteLocationNormalized} from 'vue-router'

const PICKERS = ['pick-labels', 'pick-people', 'pick-repeat']

// Asks before changes are thrown away: on the way to another page, and on
// closing or reloading the tab. `dirty` is asked for the page to go to, or for
// none on leaving altogether.
export function useUnsavedGuard(dirty: (to?: RouteLocationNormalized) => boolean) {
	const asking = ref(false)
	let answer: ((discard: boolean) => void) | null = null

	function guard(to: RouteLocationNormalized) {
		// The pickers are part of the form; a lost session cannot be stayed.
		if (PICKERS.includes(to.name as string) || to.name === 'login' || !dirty(to)) return true
		asking.value = true
		return new Promise<boolean>((resolve) => {
			answer?.(false)
			answer = resolve
		})
	}
	onBeforeRouteLeave(guard)
	onBeforeRouteUpdate(guard)

	const unload = (event: BeforeUnloadEvent) => {
		if (dirty()) event.preventDefault()
	}
	window.addEventListener('beforeunload', unload)
	onUnmounted(() => window.removeEventListener('beforeunload', unload))

	function decide(discard: boolean) {
		asking.value = false
		answer?.(discard)
		answer = null
	}

	return {asking, decide}
}
