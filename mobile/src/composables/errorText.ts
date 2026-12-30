import {ApiError} from '../api/http'

// The classic web's texts for the codes a sign-in can answer with.
const codes: Record<number, string> = {
	1011: 'Falscher Anmeldename oder falsches Passwort.',
	1012: 'Die E-Mail-Adresse ist nicht bestätigt.',
	1017: 'Falscher TOTP Code.',
	1020: 'Dieser Account ist deaktiviert.',
	1039: 'Dieser TOTP-Zugangscode wurde bereits verwendet. Bitte warte auf den nächsten.',
	1040: 'Dieser Account ist aufgrund zu vieler fehlgeschlagener Anmeldeversuche gesperrt. Du kannst dein Passwort zurücksetzen, um ihn zu entsperren.',
	1041: 'Zu viele fehlgeschlagene Versuche. Bitte warte einen Moment und probiere es nochmal.',
}

export function errorText(e: unknown, fallback: string): string {
	if (!(e instanceof ApiError)) return fallback
	if (e.status === 0) return 'Server nicht erreichbar'
	if (e.status === 429) return 'Zu viele Versuche. Bitte warte einen Moment.'
	return (e.code !== undefined && codes[e.code]) || fallback
}
