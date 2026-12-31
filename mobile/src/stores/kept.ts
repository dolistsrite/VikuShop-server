// What a deleted task left behind, said once on the page the app goes to.
import {defineStore} from 'pinia'
import {ref} from 'vue'

export const useKept = defineStore('kept', () => {
	const lines = ref<string[]>([])
	// For the next page.
	const next = ref<string[]>([])

	function arrived() {
		lines.value = next.value
		next.value = []
	}

	return {lines, next, arrived}
})
