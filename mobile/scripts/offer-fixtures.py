"""Writes src/domain/__fixtures__/offer_title_cases.json with the import's
Python port of the app's offer title codec, for the Dart = Python =
TypeScript comparison. The port is only read.

Usage, from mobile/:
    python3 -I scripts/offer-fixtures.py <directory of offer_title.py>
"""
import json
import random
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, sys.argv[1])
import offer_title as codec  # noqa: E402

NB = "\u00a0"
WJ = "\u2060"
TARGET = Path(__file__).resolve().parent.parent / "src/domain/__fixtures__/offer_title_cases.json"

PRODUCTS = ["Jacobs Krönung", "Milch", "Cola 1,5 L", "Brot · frisch", "Äpfel", "*Aldi Butter"]
PRICES = [None, 0, 0.05, 0.99, 1, 1.005, 1.125, 1.2, 1.49, 2.675, 2.99, 6.99, 10.99, 1234.5]
AMOUNTS = [None, 0, 0.5, 0.75, 1, 1.25, 1.5, 6, 8, 16, 45, 100, 180, 450, 500, 1000]
COUNTS = [None, 1, 2, 12]
UNITS = [None, *codec.OfferUnit]

READ = [
    "", "Bohnenkaffee", "Brot ", " · frisch", "X · 99999999999999999999× @ 1 €",
    "99999999999999999999x Milch 1,49€", "Brot · 2× (Angebot)", "Brot · 2×", "Brot · 500g",
    "Brot · @ 1€", "Brot · frisch", "Cola · Zero · 2× 1L @ 0,99€", "A · 2× · B",
    "Jacobs Krönung · 2× 500 g @ 6,99 € (13,98 €/kg)", "Milch · 1× 1,5 l @ 1,49 €",
    f"Kaffee · 2× 500{NB}g @ 6,99{NB}€ (13,98{NB}€/{WJ}kg)", "Kaffee · 2× 500G @ 6.99€",
    "Küche · 1× 200 Blatt @ 2,00 € (1,00 €/100 Blatt)", "Eier · 1× 10Stk @ 2,49€",
    "Eier · 1× 10 STÜCK", "Papier · 2 Rollen", "Persil · 100wl @ 2,99€",
    "10.99€ 1kg #Netto #App #LavazzaDolceGold 22.12.25",
    "8.99€/kg K-Classic Caffe Crema #Kaufland 12.10.26",
    "5.49€/500g (10.98€/kg) #Netto Melitta Barista", "Äpfel 8,99 €/kg", "8,99 €/kgx",
    f"Milch 1,49{NB}€ 1,5{NB}l 2{NB}x", "Butter 250g 1.99 EUR", "4,99 EUR - 500 g - #Aldi",
    "Müller - Joghurt - 0,99 EUR", "Miete - 850€", "Coca-Cola 1,49€", "-20% Butter 0,99€",
    "1,09 € · 1 l · #Lidl", "Mehl 1kg", "2x Milch", "2 X-Box", "Geburtstag · 2x Kuchen",
    "1.299 €", "3 Pack 500ml", "500 gramm Mehl", "1l Milch", "Milch 1L", "7up 1,5l",
    "1.49€/180g (8.28€/kg) #Aldi Wintertraum 30.11.26", "0.99€/1L Softlan #Kaufland #App 19.11.26",
    "1.99€ /350g (5.69€/kg) #Aldi 09.11.26", "0.88€ 45 WL nax 3 Fl. Softlan #Edeka #App 09.11.26",
    "2.22€ #Edeka 04.03.24", "#Kaufland #Netto #Lidl #Rewe #Aldi #Edeka",
    "1.49€ #Aldi 31.02.26", "1.49€ 29.02.28", "1.49€ 29.02.27", "2.99€/kg #Aldi",
    "1.49€/180g *Aldi #Lidl *Aldi 30.11.26", "2*3 Pack * Sonder", "Ä1x 2,00€", "x2× 1€",
]


def offer_of(offer):
    return {
        "price": offer.price,
        "amount": offer.amount,
        "unit": None if offer.unit is None else offer.unit.name,
        "count": offer.count,
    }


def main():
    rng = random.Random(481)
    grid = [(p, a, u, c) for p in PRICES for a in AMOUNTS for u in UNITS for c in COUNTS]
    compose = []
    for price, amount, unit, count in rng.sample(grid, 900):
        product = rng.choice(PRODUCTS)
        offer = codec.Offer(price=price, amount=amount, unit=unit, count=count)
        compose.append({"product": product, "offer": offer_of(offer),
                        "title": codec.compose_offer_title(product, offer)})
    inputs = list(READ)
    inputs += [case["title"] for case in rng.sample(compose, 60)]
    read = []
    for text in inputs:
        product, offer = codec.read_offer_title(text)
        split = codec.split_offer_title(text)
        read.append({"input": text, "product": product, "offer": offer_of(offer),
                     "split": None if split is None else {"product": split[0], "offer": split[1]}})
    parse = []
    for text in inputs:
        offer = codec.parse_offer_title(text)
        parse.append({"input": text, "offer": {
            **offer_of(offer), "stores": list(offer.stores),
            "date": None if offer.date is None else offer.date.isoformat(), "note": offer.note}})
    lines = []
    for key, cases in (("compose", compose), ("read", read), ("parse", parse)):
        body = ",\n".join("\t\t" + json.dumps(case, ensure_ascii=False) for case in cases)
        lines.append(f'\t"{key}": [\n{body}\n\t]')
    TARGET.write_text("{\n" + ",\n".join(lines) + "\n}\n", encoding="utf-8")


main()
