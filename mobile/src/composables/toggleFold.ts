export function toggleFold(pref: {folded?: number[]}, id: number) {
	const folded = pref.folded ?? []
	pref.folded = folded.includes(id) ? folded.filter((x) => x !== id) : [...folded, id]
}
