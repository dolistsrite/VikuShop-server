// German for a browser set to German first, English for every other (#481u).
// Decided once, at the start.
import {de} from './de'
import {en} from './en'

export const pickLanguage = (languages: readonly string[]): 'de' | 'en' =>
	languages[0]?.toLowerCase().startsWith('de') ? 'de' : 'en'

export const language = pickLanguage(navigator.languages)

export const t = language === 'de' ? de : en
