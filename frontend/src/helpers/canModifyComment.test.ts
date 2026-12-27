import {describe, expect, it} from 'vitest'

import {canModifyComment} from './canModifyComment'

const base = {authorId: 6, currentUserId: 1, writersCanEdit: false, isLinkShare: false}

describe('canModifyComment', () => {
	it('allows the author', () => {
		expect(canModifyComment({...base, authorId: 1})).toBe(true)
	})

	it('does not allow others while the server switch is off', () => {
		expect(canModifyComment(base)).toBe(false)
	})

	it('allows others when the server allows writers to edit comments', () => {
		expect(canModifyComment({...base, writersCanEdit: true})).toBe(true)
	})

	it('keeps link shares to their own comments', () => {
		expect(canModifyComment({...base, writersCanEdit: true, isLinkShare: true})).toBe(false)
	})

	it('does not treat an unknown author as the current user', () => {
		expect(canModifyComment({...base, authorId: undefined, currentUserId: null})).toBe(false)
	})
})
