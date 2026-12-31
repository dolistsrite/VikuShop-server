import {api} from './http'

const WRITE = 1

export const shareWithUser = (projectId: number, username: string) =>
	api<void>('POST', `/projects/${projectId}/users`, {body: {username, permission: WRITE}})
