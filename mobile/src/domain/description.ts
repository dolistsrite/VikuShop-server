// The web has no editor: a description of plain paragraphs is edited as text,
// any other stays as it is.
const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html').body

// The text of a plain description, or null if it has formatting.
export function plainDescription(html: string): string | null {
	const body = parse(html)
	const elements = [...body.querySelectorAll('*')]
	if (elements.some((e) => !['P', 'BR'].includes(e.tagName) || e.attributes.length > 0)) return null
	const text = (node: Node): string => node.nodeName === 'BR' ? '\n'
		: node.nodeType === Node.TEXT_NODE ? node.textContent ?? ''
			: [...node.childNodes].map(text).join('')
	if (!elements.some((e) => e.tagName === 'P')) return text(body)
	// Loose text beside paragraphs would be lost.
	const loose = [...body.childNodes].some((n) => n.nodeName !== 'P' && n.textContent?.trim() !== '')
	return loose ? null : [...body.querySelectorAll(':scope > p')].map(text).join('\n')
}

const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

export const descriptionHtml = (text: string): string =>
	text.trim() ? text.split('\n').map((line) => `<p>${escape(line)}</p>`).join('') : ''

export const descriptionText = (html: string): string => parse(html).textContent ?? ''
