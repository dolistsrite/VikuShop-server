// How the user left a list, kept on the device.
import {reactive, watch} from 'vue'
import type {ListSort} from '../domain/sort'

export interface ListPref {
	sort: ListSort
	favoritesFirst: boolean
	showDone: boolean
	hideNotStarted: boolean
	// The entries whose subtasks are folded away.
	folded: number[]
}

export interface SmartPref {
	startReached: boolean
	folded?: number[]
}

export const listDefaults = (): ListPref =>
	({sort: 'manual', favoritesFirst: false, showDone: false, hideNotStarted: false, folded: []})
export const listKey = (projectId: number) => `mobile.list.${projectId}`
export const smartKey = (name: string) => `mobile.smart.${name}`

export function readPref<T extends object>(key: string, defaults: T): T {
	try {
		return {...defaults, ...JSON.parse(localStorage.getItem(key) ?? '{}')}
	} catch {
		return defaults
	}
}

export function usePref<T extends object>(key: string, defaults: T) {
	const pref = reactive(readPref(key, defaults))
	watch(pref, () => localStorage.setItem(key, JSON.stringify(pref)), {deep: true, flush: 'sync'})
	return pref
}
