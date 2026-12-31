// The mails of the classic web link to "/#userPasswordReset=…" and the like.
// The server cannot see the fragment, so a phone may be sent to /m/ with it.
import {setClassic} from './classicCookie'

const mailKeys = /^#(userPasswordReset|userEmailConfirm|accountDeletionConfirm)=/

// True if the page is being left for the classic web, which handles the link.
export function leaveForMailLink(): boolean {
	if (!mailKeys.test(location.hash)) return false
	setClassic()
	location.replace(`/${location.hash}`)
	return true
}
