import {api, apiAllPages} from './http'
import type {Project} from './types'

// Without the archived ones; with the permission, which is null without expand.
export const listProjects = () => apiAllPages<Project>('/projects', {expand: 'permissions'})
export const getProject = (id: number) => api<Project>('GET', `/projects/${id}`)
export const createProject = (title: string) => api<Project>('POST', '/projects', {body: {title}})
