// A title as the app's rows show it (OfferTitleText): an older offer title
// written like a new one (#323), a title ending in a price as an offer (#307),
// and an offer in two lines (#249). Only for showing: nothing is stored.
import {offerTitleForDisplay} from './offerDisplay'
import {legacyOfferTitleFolded, priceTitleAsOffer, splitOfferTitle} from './offerTitle'

export function rowTitle(title: string, labels: string[]): {product: string, offer: string | null} {
	const folded = legacyOfferTitleFolded(title, labels)
	const split = splitOfferTitle(priceTitleAsOffer(folded) ?? folded)
	return split
		? {product: offerTitleForDisplay(split.product), offer: offerTitleForDisplay(split.offer)}
		: {product: offerTitleForDisplay(folded), offer: null}
}
