import {api, apiAllPages} from './http'
import type {Comment} from './types'

export const listComments = (taskId: number) =>
	apiAllPages<Comment>(`/tasks/${taskId}/comments`, {order_by: 'asc'})
export const addComment = (taskId: number, html: string) =>
	api<Comment>('POST', `/tasks/${taskId}/comments`, {body: {comment: html}})
