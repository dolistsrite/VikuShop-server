import type {SupportedLocale} from '@/i18n'
import de from './de-DE.json'
import en from './en.json'

// Texts in which the fork differs from upstream. They are merged over the
// upstream translations, which stay untouched.
const FORK_MESSAGES: Partial<Record<SupportedLocale, Record<string, unknown>>> = {
	'en': en,
	'de-DE': de,
	'de-swiss': de,
}

export function forkMessages(locale: SupportedLocale): Record<string, unknown> | undefined {
	return FORK_MESSAGES[locale]
}
