import {api} from './http'
import type {Info} from './types'

export const getInfo = () => api<Info>('GET', '/info')
