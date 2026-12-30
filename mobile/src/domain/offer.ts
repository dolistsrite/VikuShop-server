// Port of app/lib/features/offers/application/offer.dart.

// The units an offer's amount comes in: label as the title writes it, perBase
// how many of the unit the price per unit is given for, baseLabel what it is
// per.
export const offerUnits = {
	gram: {label: 'g', perBase: 1000, baseLabel: 'kg'},
	kilogram: {label: 'kg', perBase: 1, baseLabel: 'kg'},
	millilitre: {label: 'ml', perBase: 1000, baseLabel: 'L'},
	litre: {label: 'L', perBase: 1, baseLabel: 'L'},
	piece: {label: 'Stück', perBase: 1, baseLabel: 'Stück'},
	washLoad: {label: 'WL', perBase: 1, baseLabel: 'WL'},
	sheet: {label: 'Blatt', perBase: 100, baseLabel: '100 Blatt'},
	roll: {label: 'Rolle', perBase: 1, baseLabel: 'Rolle'},
} as const

export type OfferUnit = keyof typeof offerUnits

const unitNames: Record<string, OfferUnit> = {
	g: 'gram',
	kg: 'kilogram',
	ml: 'millilitre',
	l: 'litre',
	'stück': 'piece',
	st: 'piece',
	stk: 'piece',
	wl: 'washLoad',
	blatt: 'sheet',
	rolle: 'roll',
	rollen: 'roll',
}

export function parseOfferUnit(text: string): OfferUnit | undefined {
	return unitNames[text.toLowerCase()]
}

export interface Offer {
	// In euros.
	price?: number
	amount?: number
	unit?: OfferUnit
	// How many to buy.
	count?: number
}

// What a hand-typed title says on top of the offer.
export interface ParsedOffer extends Offer {
	// The shops, as label titles without the hash (or star).
	stores: string[]
	// The day the offer was seen or is valid from.
	date?: Date
	// What else the title said, such as a brand or a variety.
	note: string
}

// The price per baseLabel of the unit, or null without price and amount.
export function unitPrice({price, amount, unit}: Offer): number | null {
	if (price === undefined || amount === undefined || unit === undefined || amount <= 0) {
		return null
	}
	return price / amount * offerUnits[unit].perBase
}

// A shop only, as for bread "at Lidl or Netto": no price.
export function isStoresOnly(offer: ParsedOffer): boolean {
	return offer.price === undefined && offer.stores.length > 0
}

// The patterns keep the flags of the Dart ones: "u" only where Dart has
// unicode: true.
export const offerPricePattern = /(\d+(?:[.,]\d+)?)\s*€/
export const offerAmountPattern = /\/?\s*(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l|wl|blatt|stück|stk|st|rollen|rolle)(?![\p{L}\d])/iu
export const offerUnitPriceNotePattern = /\(\s*\d+(?:[.,]\d+)?\s*€\s*\/[^)]*\)/
export const offerCountPattern = /\b(\d+)\s*[x×](?!\w)/i

// A price per unit as composeOfferTitle writes it, without brackets, such as
// "8,28 €/kg"; only dropped after the price itself was found.
const bareUnitPrice = /\d+(?:[.,]\d+)?\s*€\s*\/\s*(?:kg|l|stück|wl|100\s*blatt|rolle)(?![\p{L}\d])/iu
// A shop: "#Aldi", or "*Aldi" at the start, after a space or after "·".
const store = /(?:#|(?<![^\s·])\*)([\p{L}\d][\p{L}\d_-]*)/u
const datePattern = /\b(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})\b/

export const parseNumber = (text: string): number => Number(text.replaceAll(',', '.'))

export function allMatches(pattern: RegExp, text: string): RegExpExecArray[] {
	return [...text.matchAll(new RegExp(pattern.source, pattern.flags + 'g'))]
}

export function blank(text: string, start: number, end: number): string {
	return text.slice(0, start) + ' '.repeat(end - start) + text.slice(end)
}

// What a hand-typed offer title says, such as
// "1.49€/180g (8.28€/kg) #Aldi Wintertraum 30.11.26". Parts it cannot find
// stay undefined.
export function parseOfferTitle(rawTitle: string): ParsedOffer {
	// A word joiner behind "/" (older titles) is ignored.
	const title = rawTitle.replaceAll('\u2060', '')
	let rest = title
	const take = (match: RegExpExecArray) => {
		rest = blank(rest, match.index, match.index + match[0].length)
	}

	allMatches(offerUnitPriceNotePattern, title).reverse().forEach(take)
	const offer: ParsedOffer = {stores: [], note: ''}
	const priceMatch = offerPricePattern.exec(rest)
	if (priceMatch) {
		offer.price = parseNumber(priceMatch[1]!)
		take(priceMatch)
		allMatches(bareUnitPrice, rest).reverse().forEach(take)
	}
	const amountMatch = offerAmountPattern.exec(rest)
	if (amountMatch) {
		offer.amount = parseNumber(amountMatch[1]!)
		offer.unit = parseOfferUnit(amountMatch[2]!)
		take(amountMatch)
	}
	const countMatch = offerCountPattern.exec(rest)
	if (countMatch) {
		offer.count = Number(countMatch[1])
		take(countMatch)
	}
	const stores = allMatches(store, rest)
	offer.stores = [...new Set(stores.map((match) => match[1]!))]
	stores.reverse().forEach(take)
	const dateMatch = datePattern.exec(rest)
	if (dateMatch) {
		const year = Number(dateMatch[3])
		const month = Number(dateMatch[2])
		const day = Number(dateMatch[1])
		const read = new Date(2000, 0, 1)
		read.setFullYear(year < 100 ? 2000 + year : year, month - 1, day)
		// Date rolls 31.02. over into March: not a date, then.
		if (read.getMonth() === month - 1 && read.getDate() === day) {
			offer.date = read
			take(dateMatch)
		}
	}
	offer.note = rest
		.split('·')
		.map((part) => part.replace(/\s+/g, ' ').trim())
		.filter((part) => part !== '')
		.join(' · ')
	return offer
}
