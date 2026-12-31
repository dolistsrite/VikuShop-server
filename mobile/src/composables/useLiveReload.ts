import {onUnmounted} from 'vue'
import {useLive} from '../stores/live'

// Loads the page again when what it shows changed elsewhere.
export function useLiveReload(reload: () => Promise<unknown>, affects?: (projectId: number) => boolean) {
	onUnmounted(useLive().listen(reload, affects))
}
