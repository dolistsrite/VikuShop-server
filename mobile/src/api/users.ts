import {api} from './http'
import type {User} from './types'

export const currentUser = () => api<User>('GET', '/user')

// Both searches answer with every match at once.
const matches = async (path: string, q: string) =>
	(await api<{items: User[] | null}>('GET', path, q ? {query: {q}} : {})).items ?? []

export const searchUsers = async (search: string): Promise<User[]> =>
	search.trim() ? matches('/users', search.trim()) : []
// Who can be assigned: the users with access to the project.
export const projectUsers = (projectId: number, search = '') =>
	matches(`/projects/${projectId}/users/search`, search.trim())
