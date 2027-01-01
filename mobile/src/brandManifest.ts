// The home screen manifest with the names of branding/brand.json.
// vite.config.ts imports this, so no node or app imports here.
export function buildManifest(
	template: Record<string, unknown>,
	brand: {name: string, shortName?: string},
): Record<string, unknown> {
	return {...template, name: brand.name, short_name: brand.shortName || brand.name}
}
