// The "*label" rule of SearchQuery.parse (app/lib/core/filters/search_index.dart):
// "*aldi" searches the labels, anything else the text.
export function parseSearchQuery(q: string): {text: string} | {label: string} {
	const trimmed = q.trim()
	return trimmed.length > 1 && trimmed.startsWith('*')
		? {label: trimmed.slice(1).trim()}
		: {text: trimmed}
}
