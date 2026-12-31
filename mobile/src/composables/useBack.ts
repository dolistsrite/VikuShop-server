import {useRouter} from 'vue-router'

// Back in the browser's history, or to the start when the page was opened
// directly.
export function useBack() {
	const router = useRouter()
	return () => window.history.state?.back ? router.back() : router.replace('/')
}
