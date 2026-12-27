/**
 * Whether the edit and delete actions of a comment are offered. Write access to the task is checked by the caller.
 * With writersCanEdit (service.writerscaneditcomments) writers may change all comments, link shares only their own.
 */
export function canModifyComment({authorId, currentUserId, writersCanEdit, isLinkShare}: {
	authorId?: number,
	currentUserId: number | null,
	writersCanEdit: boolean,
	isLinkShare: boolean,
}): boolean {
	return authorId === currentUserId || (writersCanEdit && !isLinkShare)
}
