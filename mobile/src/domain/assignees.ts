// The initials of people, as the app marks them (assignee_mark.dart, #546) and
// the server's two-letter avatar draws them (#560).
import type {User} from '../api/types'

// A letter with its combining marks, so that a decomposed accent stays.
const letters = (word: string) => word.match(/.\p{M}*/gsu) ?? []

// The first letters of the first and the last word of the name, the first two
// of a single word, and of the username only without a name.
export function assigneeInitials(user: User): string {
	const words = (user.name ?? '').split(/\s+/).filter(Boolean)
	const initials = words.length > 1
		? [letters(words[0]!)[0]!, letters(words.at(-1)!)[0]!]
		: letters(words[0] ?? user.username).slice(0, 2)
	return initials.join('').toUpperCase()
}

export interface Mark {
	text: string
	// Said by a screen reader.
	name: string
}

const nameOf = (user: User) => user.name || user.username

// Two people at most, then how many more.
export function assigneeMarks(users: User[]): Mark[] {
	const marks = users.slice(0, 2).map((u) => ({text: assigneeInitials(u), name: nameOf(u)}))
	if (users.length > 2) marks.push({text: `+${users.length - 2}`, name: users.slice(2).map(nameOf).join(', ')})
	return marks
}
