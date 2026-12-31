import {afterEach, describe, expect, it, vi} from 'vitest'
import {leaveForMailLink} from './mailLink'

afterEach(() => vi.unstubAllGlobals())

function visit(hash: string) {
	document.cookie = 'vikushop_web=; Path=/; Max-Age=0'
	const location = {hash, protocol: 'http:', replace: vi.fn()}
	vi.stubGlobal('location', location)
	return location
}

describe('leaveForMailLink', () => {
	it.each(['userPasswordReset', 'userEmailConfirm', 'accountDeletionConfirm'])(
		'hands %s to the classic web',
		(key) => {
			const location = visit(`#${key}=abc123`)
			expect(leaveForMailLink()).toBe(true)
			expect(document.cookie).toContain('vikushop_web=classic')
			expect(location.replace).toHaveBeenCalledWith(`/#${key}=abc123`)
		},
	)

	it.each(['', '#', '#share-auth-token=x', '#other=userPasswordReset=1', '#userPasswordResetX=1'])(
		'leaves %j alone',
		(hash) => {
			const location = visit(hash)
			expect(leaveForMailLink()).toBe(false)
			expect(document.cookie).not.toContain('vikushop_web=classic')
			expect(location.replace).not.toHaveBeenCalled()
		},
	)
})
