import {BRAND_NAME} from '@/branding'

export function setTitle(title : undefined | string) {
	document.title = (typeof title === 'undefined' || title === '')
		? BRAND_NAME
		: `${title} | ${BRAND_NAME}`
}
