// Who a search hit is for, as the app marks it (assignee_mark.dart, #546).
import type {User} from '../api/types'

// The first letters of the first and the last word of the name, the first two
// of a single word, and of the username only without a name.
export function assigneeInitials(user: User): string {
	const words = (user.name ?? '').split(/\s+/).filter(Boolean)
	const letters = words.length > 1
		? [[...words[0]!][0]!, [...words.at(-1)!][0]!]
		: [...words[0] ?? user.username].slice(0, 2)
	return letters.join('').toUpperCase()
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
