// offerTitleForDisplay of app/lib/core/text/offer_title_display.dart: no line
// break between count and amount, after "@", between a number and its unit, or
// behind the "/" of a price per unit. Never stored.
const countTimes = /(\d×) (?=\d)/g
const atPrice = /@ (?=\d)/g
const numberUnit = /(\d) (?=(?:€|(?:kg|g|ml|cl|l|Stück|WL|Blatt|Rollen|Rolle|Pck|Packung|Dosen|Dose)(?![\p{L}\d])))/giu
const slashUnit = /(€\s*\/)(?=\s*(?:\d|\p{L}))/gu

export const offerTitleForDisplay = (title: string): string => title
	.replace(slashUnit, '$1\u2060')
	.replace(countTimes, '$1\u00A0')
	.replace(atPrice, '@\u00A0')
	.replace(numberUnit, '$1\u00A0')
