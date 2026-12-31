import {ref} from 'vue'
import {t} from '../i18n'
import {errorText} from './errorText'

// Loads for a page and keeps the text of what went wrong.
export function useLoad(load: () => Promise<unknown>) {
	const error = ref('')

	async function reload() {
		try {
			await load()
			error.value = ''
		} catch (e) {
			error.value = errorText(e, t.loadFailed)
		}
	}

	void reload()
	return {error, reload}
}
