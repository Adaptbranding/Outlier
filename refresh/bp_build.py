"""Bass Pro Shops Canada: turn the export of refresh/bp_scan.js into data/bass-pro/deals.json.

    python3 -I refresh/bp_build.py <raw.json> data/bass-pro/deals.json

Same row layout as the Amazon.ca file (store 0 is the online price), plus one extra column:
  [code, title, url, brand, sku, [category index], 0, [[0, sale, None, regular, None]], image path, first seen, note, in-store]
in-store = the store numbers (1 to 4, the order of "stores") whose "Available in Store" list has the product. The price is the
same online price everywhere. Store lists come from the scan's per-store pass (raw["inStore"], keyed by basspro.ca store code).
Keeps products whose sale price is 45% off or more of the regular price and that at least one of the four Ontario stores lists as available
(products no store has are left out, 2026-12-09, owner request). A product with several options at different prices
is kept at the option with the biggest discount (note "options"). Checks are printed; exit status 1 when one fails.
"""
import datetime
import json
import re
import sys

raw_path, out_path = sys.argv[1], sys.argv[2]
raw = json.load(open(raw_path, encoding="utf-8"))
today = datetime.date.today().isoformat()

try:
    prev = json.load(open(out_path, encoding="utf-8"))
    prev_first = {r[0]: (r[9] if len(r) > 9 and isinstance(r[9], str) else "") for r in prev.get("items", [])}
    have_prev = True
except Exception:
    prev_first, have_prev = {}, False

# basspro.ca store code -> [store number shown to the page, name, address, latitude, longitude] (coordinates from stores.basspro.ca)
STORES = {
    "S506": ("Barrie, ON", "Park Place Centre, Barrie, ON", 44.3414605, -79.6846157),
    "S24": ("Vaughan, ON", "1 Bass Pro Mills Dr, Vaughan, ON", 43.8250211, -79.5427784),
    "S82": ("Niagara-on-the-Lake, ON", "300 Taylor Rd, Niagara-on-the-Lake, ON", 43.1590889, -79.1756022),
    "S509": ("Ottawa, ON", "3065 Palladium Drive, Ottawa, ON", 45.2940978, -75.9432828),
}
CODES = list(STORES)
in_store = {c: set(raw.get("inStore", {}).get(c, [])) for c in CODES}

BRAND = re.compile(r"^([A-Z][A-Za-z0-9'’.&\- ]{1,32}?)[®™]")
rows, cats, bad = [], [], {"price": 0, "title": 0, "slug": 0}
no_stock = 0
seen = set()
for it in raw["items"]:
    slug, title = it.get("slug", ""), (it.get("title") or "").strip()
    sale, orig = it.get("sale"), it.get("orig")
    if not re.fullmatch(r"[a-z0-9][a-z0-9\-]*", slug or ""):
        bad["slug"] += 1
        continue
    if slug in seen:
        continue
    if re.fullmatch(r"\+?\d+|new!?", title, re.I) or len(title) < 3:  # swatch counter or badge picked up as the title: fall back to the product's URL name
        title = re.sub(r"-\d{6,}$", "", slug).replace("-", " ").title()
        for a, b in (("Mens", "Men's"), ("Womens", "Women's"), ("Boys", "Boys'"), ("Redhead", "RedHead"), ("Cabelas", "Cabela's")):
            title = re.sub(r"\b" + a + r"\b", b, title)
    if not title:
        bad["title"] += 1
        continue
    if not (isinstance(sale, (int, float)) and isinstance(orig, (int, float)) and sale >= 0.05 and orig > sale):
        bad["price"] += 1
        continue
    if 1 - sale / orig < 0.4495:
        continue
    if not any(slug in in_store[c] for c in CODES):  # no Ontario store has it: left out
        no_stock += 1
        continue
    seen.add(slug)
    cat = it.get("cat") or "Other"
    if cat not in cats:
        cats.append(cat)
    img = it.get("img") or ""
    if not re.fullmatch(r"ProductImages/[A-Za-z0-9/_.\-]+", img):
        img = ""
    m = BRAND.match(title)
    first = prev_first.get(slug, today if have_prev else "")
    rows.append([slug, title[:200], "/p/" + slug, m.group(1).strip() if m else "", "", [cats.index(cat)], 0,
                 [[0, round(float(sale), 2), None, round(float(orig), 2), None]], img, first, "options" if it.get("range") else "",
                 [i + 1 for i, c in enumerate(CODES) if slug in in_store[c]]])

# Categories in the site's order, "Other" last.
order = [c for c in [x[0] for x in raw.get("cats", [])] if c in cats] + [c for c in cats if c not in [x[0] for x in raw.get("cats", [])] and c != "Other"]
if "Other" in cats:
    order.append("Other")
remap = {cats.index(c): i for i, c in enumerate(order)}
for r in rows:
    r[5] = [remap[r[5][0]]]
rows.sort(key=lambda r: -(1 - r[7][0][1] / r[7][0][3]))

out = {"generated": raw["generated"], "storeCount": len(CODES),
       "stores": [[1, "Online (basspro.ca)", "Online price, the same at every store", None, None]] +
                 [[int(c[1:]), STORES[c][0], STORES[c][1], STORES[c][2], STORES[c][3]] for c in CODES],
       "cats": order, "items": rows}

scanned = len(raw["items"])
checks = {
    "scanned >= 85% of the list": scanned >= 0.85 * raw["total"],
    "no scan errors": raw.get("errs", 0) == 0,
    "kept items >= 100": len(rows) >= 100,
    "with image >= 90%": sum(1 for r in rows if r[8]) >= 0.9 * max(1, len(rows)),
    "bad rows < 2%": sum(bad.values()) < 0.02 * max(1, scanned),
}
for c in CODES:  # each store's list was read in full (its own reported total) and matches the products scanned
    got, want = len(in_store[c]), raw.get("storeTotals", {}).get(c, 0)
    checks["store %s list >= 95%% of its %d" % (c, want)] = want > 0 and got >= 0.95 * want
    checks["store %s lists products from the Sale list" % c] = got > 0 and len(in_store[c] & {i.get("slug") for i in raw["items"]}) >= 0.8 * got
print(json.dumps({"list_total": raw["total"], "scanned": scanned, "kept": len(rows), "cats": len(order), "bad": bad, "no_ontario_stock": no_stock,
                  "with_image": sum(1 for r in rows if r[8]), "in_store": {c: sum(1 for r in rows if CODES.index(c) + 1 in r[11]) for c in CODES}, "new_today": sum(1 for r in rows if r[9] == today)}))
for k, v in checks.items():
    print(("PASS " if v else "FAIL ") + k)
if not all(checks.values()):
    sys.exit(1)
json.dump(out, open(out_path, "w", encoding="utf-8"), separators=(",", ":"), ensure_ascii=False)
print("wrote", out_path)
