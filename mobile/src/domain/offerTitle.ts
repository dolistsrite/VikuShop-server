// Port of app/lib/features/offers/application/offer_title.dart.
import {
	allMatches,
	blank,
	type Offer,
	offerAmountPattern,
	offerCountPattern,
	offerPricePattern,
	offerUnitPriceNotePattern,
	offerUnits,
	parseNumber,
	parseOfferUnit,
	unitPrice,
} from './offer'

const wordJoiner = /\u2060/g
const separator = ' · '

export interface ReadOffer {
	product: string
	offer: Offer
}

// True if the offer has a count, an amount or a price to write.
export function hasOfferParts(offer: Offer): boolean {
	return offer.count !== undefined || offer.amount !== undefined || offer.price !== undefined
}

// The title without a leading count ("1x Coffee", "2× Milk"); word joiners
// are dropped. A title that is nothing but a count stays as it is.
export function titleWithoutLeadingCount(title: string): string {
	const plain = title.replace(wordJoiner, '')
	const match = offerCountPattern.exec(plain)
	if (!match) return plain
	const end = match.index + match[0].length
	// Only a count followed by a blank or the end: "2 X-Box" stays.
	if (plain.slice(0, match.index).trim() !== '' || (end < plain.length && plain[end]!.trim() !== '')) {
		return plain
	}
	const rest = plain.slice(end).trim()
	return rest === '' ? plain : rest
}

// The price per base unit as the form's help line, such as "= 11,98 €/kg"
// with a no-break space before the euro sign; null while it cannot be worked
// out.
export function offerUnitPriceText(offer: Offer): string | null {
	const perUnit = unitPrice(offer)
	if (perUnit === null) return null
	return `= ${euros(perUnit, true).replace('€', '\u00A0€')}/${baseLabel(offer)}`
}

// "product · qty× pack @ price (price per unit)", or the product as it is
// without any part. The count is 1 if there is a pack or a price but none.
export function composeOfferTitle(product: string, offer: Offer): string {
	if (!hasOfferParts(offer)) return product
	const {amount, unit, price} = offer
	const hasPack = amount !== undefined && unit !== undefined
	const count = offer.count ?? (hasPack || price !== undefined ? 1 : undefined)
	const perUnit = unitPrice(offer)
	const parts: string[] = []
	if (count !== undefined) parts.push(`${count}×`)
	// Dart's toString and JS agree for the numbers typed into a pack.
	if (hasPack) parts.push(`${String(amount).replaceAll('.', ',')}${offerUnits[unit].label}`)
	if (price !== undefined) parts.push(`@ ${euros(price)}`)
	if (price !== undefined && perUnit !== null) parts.push(`(${euros(perUnit, true)}/${baseLabel(offer)})`)
	return parts.length === 0 ? product : `${product}${separator}${parts.join(' ')}`
}

// The product and the offer in a title, as composeOfferTitle writes it, or as
// titles typed by hand before.
export function readOfferTitle(raw: string): ReadOffer {
	const title = raw.replace(wordJoiner, '')
	const cut = cutAtTail(title)
	return cut ? {product: cut.product, offer: cut.offer} : readLegacy(title)
}

// The title cut at the " · " in front of a tail that reads as an offer, for
// showing it in two lines; null for any other title.
export function splitOfferTitle(raw: string): {product: string, offer: string} | null {
	const cut = cutAtTail(raw.replace(wordJoiner, ''))
	return cut ? {product: cut.product, offer: cut.tail.trim()} : null
}

function cutAtTail(title: string): {product: string, tail: string, offer: Offer} | null {
	let from = title.lastIndexOf(separator)
	while (from >= 0) {
		const tail = title.slice(from + separator.length)
		const offer = readTail(tail)
		if (offer) return {product: title.slice(0, from), tail, offer}
		// lastIndexOf takes a negative start as 0 and would find it again.
		from = from > 0 ? title.lastIndexOf(separator, from - 1) : -1
	}
	return null
}

// A title as running text, as in a question (#323): an older offer written
// like a new one, and the " · " of an offer a blank.
export function offerTitleInText(title: string, labels: string[] = []): string {
	const folded = legacyOfferTitleFolded(title, labels)
	const split = splitOfferTitle(folded)
	return split ? `${split.product} ${split.offer}`.trim() : folded
}

// A price with a euro sign at the very end: "1,49€", "1.49 €". Not the tail of
// a longer number: "1.299€" is no price here.
const endsInPrice = /(?<![\d.,])\d+(?:[.,]\d{1,2})?\s*€$/

// The canonical title of one that ends in a price with a euro sign (#307), or
// null for any other: already canonical, with a "·", or without a product.
export function priceTitleAsOffer(title: string): string | null {
	const plain = title.trim()
	if (!endsInPrice.test(plain) || plain.includes('·') || splitOfferTitle(plain)) return null
	const {product: read, offer} = readOfferTitle(plain)
	const product = read.trim()
	if (offer.price === undefined || product === '' || product.endsWith('·') || /\s[-–]$/.test(product) ||
		product.includes('€') || !/\p{L}/u.test(product)) return null
	const composed = composeOfferTitle(product, offer)
	// A net: the canonical title must read back as the same price.
	return readOfferTitle(composed).offer.price === offer.price ? composed : null
}

const baseLabel = (offer: Offer): string => offerUnits[offer.unit!].baseLabel.replaceAll(' ', '')

// Two decimals; for a price per unit below 0,10 € three. toFixed rounds as
// Dart's toStringAsFixed does.
function euros(value: number, small = false): string {
	const digits = small && value < 0.1 ? 3 : 2
	return `${value.toFixed(digits).replaceAll('.', ',')}€`
}

const numberPattern = String.raw`\d+(?:[.,]\d+)?`
const unitPattern = 'kg|g|ml|l|wl|blatt|stück|stk|st|rollen|rolle'
const tailPattern = new RegExp(
	String.raw`^(?:(\d+)\s*×)?` +
	String.raw`(?:\s*(${numberPattern})\s*(${unitPattern}))?` +
	String.raw`(?:\s*@\s*(${numberPattern})\s*€)?` +
	String.raw`(?:\s*${offerUnitPriceNotePattern.source})?$`,
	'iu',
)
// A unit right after the price, as in "8,99 €/kg": loose goods, 1 unit.
const perUnitPattern = new RegExp(String.raw`^\s*\/\s*(${unitPattern})(?![\p{L}\d])`, 'iu')

// The app's counts are 64-bit; a longer one is none.
const fitsInt = (digits: string): boolean => BigInt(digits) <= 9223372036854775807n

function readTail(tail: string): Offer | null {
	const match = tailPattern.exec(tail.trim())
	if (!match) return null
	const [, count, amount, unit, price] = match
	if (count !== undefined && !fitsInt(count)) return null
	const offer: Offer = {
		count: count === undefined ? undefined : Number(count),
		amount: amount === undefined ? undefined : parseNumber(amount),
		unit: unit === undefined ? undefined : parseOfferUnit(unit),
		price: price === undefined ? undefined : parseNumber(price),
	}
	return hasOfferParts(offer) ? offer : null
}

// "EUR" after a number is read as the euro sign, never written.
const euroWord = /(?<=\d)(\s*)EUR(?![\p{L}\d])/giu
const euroSign = (text: string): string => text.replace(euroWord, '$1€')

// A dash with blanks on both sides, as a separator of an older title.
const dashSeparator = /\s+[-–]\s+/
const dashAfter = /^\s+[-–]\s+(?=\S)/
const tagWord = /#\S+/
const dateWord = /\d{1,2}\.\d{1,2}\.(?:\d{4}|\d{2})/

// An older title with " - " as separator: at least two parts, every part but
// the first only offer pieces, and one piece besides a price among them.
function isDashOffer(text: string): boolean {
	const parts = euroSign(text).split(dashSeparator)
	if (parts.length < 2) return false
	let other = false
	for (const [i, part] of parts.entries()) {
		let rest = part
		let piece = false
		for (const pattern of [
			offerUnitPriceNotePattern,
			offerPricePattern,
			offerAmountPattern,
			offerCountPattern,
			tagWord,
			dateWord,
		]) {
			if (pattern.test(rest)) {
				if (pattern !== offerPricePattern && pattern !== offerCountPattern) other = true
				piece = true
				rest = rest.replace(new RegExp(pattern.source, pattern.flags + 'g'), ' ')
			}
		}
		const pure = piece && rest.replace(/[\s/]/g, '') === ''
		// The first part may be the product (text before the pieces).
		if (i > 0 && !pure) return false
	}
	return other
}

function readLegacy(raw: string): ReadOffer {
	const title = euroSign(raw)
	const dashes = isDashOffer(title)
	let rest = title
	let found = false
	const take = (match: RegExpExecArray) => {
		let end = match.index + match[0].length
		// A separating dash behind the piece goes with it.
		const dash = dashes ? dashAfter.exec(rest.slice(end)) : null
		end += dash ? dash[0].length : 0
		rest = blank(rest, match.index, end)
		found = true
	}

	allMatches(offerUnitPriceNotePattern, title).reverse().forEach(take)
	const offer: Offer = {}
	const priceMatch = offerPricePattern.exec(rest)
	if (priceMatch) {
		offer.price = parseNumber(priceMatch[1]!)
		take(priceMatch)
		const end = priceMatch.index + priceMatch[0].length
		const per = perUnitPattern.exec(rest.slice(end))
		if (per) {
			offer.amount = 1
			offer.unit = parseOfferUnit(per[1]!)
			rest = blank(rest, end, end + per[0].length)
		}
	}
	const amountMatch = offer.amount === undefined ? offerAmountPattern.exec(rest) : null
	if (amountMatch) {
		offer.amount = parseNumber(amountMatch[1]!)
		offer.unit = parseOfferUnit(amountMatch[2]!)
		take(amountMatch)
	}
	// A count too long for an int stays in the product.
	const countMatch = offerCountPattern.exec(rest)
	if (countMatch && fitsInt(countMatch[1]!)) {
		offer.count = Number(countMatch[1])
		take(countMatch)
	}
	if (!found) return {product: title, offer}
	// The " · " that parted the pieces cut out stay behind: none at the
	// ends, one between. A hyphen is a separator only with a blank next to it.
	const product = rest
		.replace(/\s+/g, ' ')
		.trim()
		.replace(/(?:\s*·){2,}/g, ' ·')
		.trim()
		.replace(dashes ? /^(?:·|[-–]\s+)\s*|(?:\s*·|\s+[-–])$/g : /^·\s*|\s*·$/g, '')
		.trim()
	return {product, offer}
}

export interface LegacyOffer {
	// Maybe empty.
	product: string
	offer: Offer
	// What stays behind the offer: the tags no label is named like, then the date.
	tail: string[]
	// Every "#shop", as written.
	tags: string[]
	date?: string
}

// An older title ("0,99 € · 1 l · #Aldi") shown as composeOfferTitle writes it,
// with what stays behind the offer; any other title as it is.
export function legacyOfferTitleFolded(title: string, labels: string[] = []): string {
	const read = readLegacyOfferTitle(title, labels)
	if (!read) return title
	let composed = composeOfferTitle(read.product, read.offer)
	if (read.product === '') composed = composed.replace(leadingDot, '')
	return [composed, ...read.tail].join(separator)
}

export const leadingDot = /^\s*·\s*/

// The tags no label of the task is named like, any case.
export function tagsWithoutLabel(tags: string[], labels: string[]): string[] {
	const known = new Set(labels.map((name) => name.toLowerCase()))
	return tags.filter((tag) => !known.has(tag.slice(1).toLowerCase()))
}

// The parts of an older title, or null for any title that is no such one. A
// canonical offer followed by tags and a date, as an edit of an older title
// writes it, reads the same way.
export function readLegacyOfferTitle(title: string, labels: string[] = []): LegacyOffer | null {
	let plain = euroSign(title.replace(wordJoiner, ''))
	// "4,99 EUR - 500 g - #Aldi": blank-dash-blank parts an older title like
	// " · ", only with a price in it.
	if (!plain.includes(separator) && offerPricePattern.test(plain) && isDashOffer(plain)) {
		plain = plain.split(dashSeparator).join(separator)
	}
	if (!plain.includes(separator)) {
		// A canonical offer with no product and no tail.
		const bare = plain.trim()
		const offer = writtenByApp(bare) ? readTail(bare) : null
		if (!offer) return readWithoutSeparator(plain, labels)
		return {product: '', offer, tail: [], tags: []}
	}
	const written = canonicalWithTail(plain)
	if (written) {
		return {
			product: withoutAtJunk(written.product),
			offer: written.offer,
			tail: [...tagsWithoutLabel(written.tags, labels), ...written.date ? [written.date] : []],
			tags: written.tags,
			date: written.date,
		}
	}
	const split = splitOfferTitle(plain)
	// "@ · 1× …" and "Milch · @ · 1× …", which an older edit left behind.
	if (split && writtenByApp(split.offer) && withoutAtJunk(split.product) !== split.product) {
		const offer = readTail(split.offer)
		if (offer) return {product: withoutAtJunk(split.product), offer, tail: [], tags: []}
	}
	// A tail with "@" or "×" is the written offer of a canonical title
	// ("Gutschein 10€ · 1× @ 9,50€"): it stays whatever stands before it.
	if (split && (readLegacy(split.product).offer.price === undefined || writtenByApp(split.offer))) return null
	const dateMatch = trailingDate.exec(plain)
	const read = readLegacy(dateMatch ? plain.slice(0, dateMatch.index) : plain)
	const price = read.offer.price
	if (price === undefined) return null
	const tags: string[] = []
	const product = read.product
		.replace(/(?:^|\s)(#\S+)/g, (_, tag: string) => {
			tags.push(tag)
			return ' '
		})
		.replace(/\s+/g, ' ')
		.trim()
		.replace(/(?:\s*·){2,}/g, ' ·')
		.replace(/^[\s·]+|[\s·]+$/g, '')
	// The written offer must read back as the same price.
	if (readOfferTitle(composeOfferTitle(product, read.offer)).offer.price !== price) return null
	const date = dateMatch?.[1]
	return {
		product,
		offer: read.offer,
		tail: [...tagsWithoutLabel(tags, labels), ...date ? [date] : []],
		tags,
		date,
	}
}

const writtenByApp = (text: string): boolean => text.includes('@') || text.includes('×')

const endTag = /\s+(#\S+)\s*$/
const endDate = /\s+(\d{1,2}\.\d{1,2}\.(?:\d{4}|\d{2}))\s*$/
const trailingDate = /\s*·\s*(\d{1,2}\.\d{1,2}\.(?:\d{4}|\d{2}))\s*$/
const tailPart = /\s*·\s*(#\S+|\d{1,2}\.\d{1,2}\.(?:\d{4}|\d{2}))\s*$/

// The format from MS To Do without any " · " ("1.49€/200g #Kaufland
// 09.02.26"): only a price with a tag or a date behind it and no product text.
function readWithoutSeparator(plain: string, labels: string[]): LegacyOffer | null {
	let body = plain.trim()
	let date: string | undefined
	const tags: string[] = []
	const dated = endDate.exec(body)
	if (dated) {
		date = dated[1]
		body = body.slice(0, dated.index)
	}
	for (let match = endTag.exec(body); match; match = endTag.exec(body)) {
		tags.unshift(match[1]!)
		body = body.slice(0, match.index)
	}
	if (tags.length === 0 && date === undefined) return null
	const read = readLegacy(body)
	const price = read.offer.price
	if (price === undefined || read.product !== '') return null
	if (readOfferTitle(composeOfferTitle('', read.offer)).offer.price !== price) return null
	return {
		product: '',
		offer: read.offer,
		tail: [...tagsWithoutLabel(tags, labels), ...date ? [date] : []],
		tags,
		date,
	}
}

// Without whole "@ ·" pieces at its ends; only "@", "×", "·" and blanks are
// no product.
function withoutAtJunk(product: string): string {
	const trimmed = product.trim()
	if (/^[@×·\s]*$/.test(trimmed)) return ''
	return trimmed
		.replace(/^(?:[@×]\s*·\s*)+/, '')
		.replace(/(?:\s*·\s*[@×])+$/, '')
		.trim()
}

// A canonical offer (with or without a product) followed by "#shop" tags and a
// date, or null.
function canonicalWithTail(plain: string): {product: string, offer: Offer, tags: string[], date?: string} | null {
	const tags: string[] = []
	let date: string | undefined
	let body = plain
	for (let match = tailPart.exec(body); match; match = tailPart.exec(body)) {
		const part = match[1]!
		if (part.startsWith('#')) tags.unshift(part)
		else if (date === undefined) date = part
		else break
		body = body.slice(0, match.index)
	}
	if (tags.length === 0 && date === undefined) return null
	const split = splitOfferTitle(body)
	if (split && (readLegacy(split.product).offer.price === undefined || writtenByApp(split.offer))) {
		const offer = readTail(split.offer)
		// "Kaffee · 500g · #Aldi" stays as it is.
		if (!offer || (offer.price === undefined && !writtenByApp(split.offer))) return null
		return {product: split.product, offer, tags, date}
	}
	const bare = body.trim()
	const offer = !bare.includes(separator) && writtenByApp(bare) ? readTail(bare) : null
	return offer ? {product: '', offer, tags, date} : null
}
