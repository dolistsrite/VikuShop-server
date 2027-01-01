// The product name, read from branding/brand.json at build time.
export const BRAND_NAME: string = __BRAND_NAME__
export const BRAND_SHORT_NAME: string = __BRAND_SHORT_NAME__

// Same rule as ReplaceProductName in branding/branding.go: technical identifiers
// like X-Vikunja-Signature, VikunjaInfos or VIKUNJA_ and lowercase occurrences
// like vikunja.io stay untouched.
const UPSTREAM_NAME = /(?<![A-Za-z0-9_])(?<!X-)Vikunja(?![A-Z0-9_])|ויקוניה/g

export function replaceProductName(text: string, name: string = BRAND_NAME): string {
	return text.replace(UPSTREAM_NAME, () => name)
}

// Translations which keep the upstream name on purpose.
export const BRAND_EXCEPTION_KEYS: readonly string[] = [
	// Both name the export file of Vikunja itself
	'error.14009',
	'error.14013',
	'user.settings.quickAddMagic.vikunja',
	// Attribution
	'misc.poweredBy',
]

// NodeTypes.Text of @intlify/message-compiler.
const TEXT_NODE = 3

type Node = Record<string, unknown>

// A message precompiled by the i18n plugin is a syntax tree. Its keys are short
// (t, s, v) in production builds and long (type, static, value) otherwise.
function brandCompiled(node: unknown, name: string): unknown {
	if (Array.isArray(node)) {
		return node.map(child => brandCompiled(child, name))
	}
	if (typeof node !== 'object' || node === null) {
		return node
	}

	const isText = ((node as Node).t ?? (node as Node).type) === TEXT_NODE

	return Object.fromEntries(Object.entries(node).map(([key, value]) => {
		const isShownText = key === 's' || key === 'static' || (isText && (key === 'v' || key === 'value'))
		return [key, isShownText && typeof value === 'string'
			? replaceProductName(value, name)
			: brandCompiled(value, name)]
	}))
}

function brandValue(value: unknown, path: string, name: string): unknown {
	if (BRAND_EXCEPTION_KEYS.includes(path)) {
		return structuredClone(value)
	}
	if (typeof value === 'string') {
		return replaceProductName(value, name)
	}
	if (Array.isArray(value)) {
		return value.map((child, i) => brandValue(child, `${path}.${i}`, name))
	}
	if (typeof value !== 'object' || value === null) {
		return value
	}
	const node = value as Node
	if (typeof (node.t ?? node.type) === 'number') {
		return brandCompiled(node, name)
	}

	return Object.fromEntries(Object.entries(node).map(([key, child]) =>
		[key, brandValue(child, path ? `${path}.${key}` : key, name)],
	))
}

/** Returns a copy of the translations which shows our product name. */
export function brandMessages<T extends object>(messages: T, name: string = BRAND_NAME): T {
	return brandValue(messages, '', name) as T
}
