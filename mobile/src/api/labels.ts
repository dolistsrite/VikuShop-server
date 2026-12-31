import {api, apiAllPages} from './http'
import type {Label} from './types'

export const listLabels = () => apiAllPages<Label>('/labels')
export const createLabel = (title: string) => api<Label>('POST', '/labels', {body: {title}})
export const addLabel = (taskId: number, labelId: number) =>
	api<void>('POST', `/tasks/${taskId}/labels`, {body: {label_id: labelId}})
export const removeLabel = (taskId: number, labelId: number) =>
	api<void>('DELETE', `/tasks/${taskId}/labels/${labelId}`)
