import {defineStore} from 'pinia'
import {ref} from 'vue'
import type {User} from '../api/types'
import {currentUser} from '../api/users'

export const useUser = defineStore('user', () => {
	const user = ref<User | null>(null)

	async function load() {
		user.value = await currentUser()
		return user.value
	}

	return {user, load, clear: () => (user.value = null)}
})
