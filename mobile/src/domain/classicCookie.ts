// With this cookie the server does not send phones to /m/.
const COOKIE = 'vikushop_web'

function write(value: string, maxAge: number): void {
	const secure = location.protocol === 'https:' ? '; Secure' : ''
	document.cookie = `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; SameSite=Lax${secure}`
}

export const setClassic = (maxAge = 365 * 24 * 60 * 60) => write('classic', maxAge)
export const clearClassic = () => write('', 0)
