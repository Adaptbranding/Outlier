import json, re, sys, math

raw_path, out_path = sys.argv[1], sys.argv[2]
retailer = sys.argv[3] if len(sys.argv) > 3 else "ct"  # "ct" (default, also Mark's), "hh", "ra", "hd" (Home Depot, all of Canada), "hdc" (Home Depot clearance: no regular price, so orig is 0), "am" (Amazon.ca: one online "store") or "bb" (Best Buy Canada) or "pa" (Princess Auto)
with open(raw_path, encoding="utf-8") as f:
    raw = json.load(f)

def s(v, n=300):
    if not isinstance(v, str):
        return ""
    v = re.sub(r"[\x00-\x1f\x7f]", " ", v).strip()
    return v[:n]

def money(v):
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or v < 0 or v > 100000:
        return None
    return round(float(v), 2)

# First-seen dates: each item keeps the day it first appeared in this retailer's file, so the site can show "new" deals.
# The previous file at out_path is the source; with no previous file nothing is marked new (first-seen stays empty).
_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
today = str(raw.get("generated") or "")[:10]
prev_first, have_prev = {}, False
try:
    with open(out_path, encoding="utf-8") as f:
        _p0 = json.load(f)
    have_prev = True
    _pgen = str(_p0.get("generated") or "")[:10]
    for _pit in _p0.get("items", []):
        _f = _pit[9] if len(_pit) > 9 and isinstance(_pit[9], str) and _DATE.match(_pit[9]) else ""
        # Unknown first-seen (file from before tracking): the previous scan's day, unless that is today (a same-day rerun), then stay unknown.
        prev_first[_pit[0]] = _f or (_pgen if _DATE.match(_pgen) and _pgen < today else "")
except (OSError, ValueError, TypeError, IndexError):
    pass

stores = []
for st in raw["stores"]:
    sid, name, addr, lat, lng = st
    if not isinstance(sid, int):
        raise ValueError(f"bad store id {sid!r}")
    lat_lo, lat_hi, lng_lo, lng_hi = (41, 84, -142, -52) if retailer in ("hd", "hdc") else (41, 57, -96, -74)  # Home Depot covers every province
    lat = lat if isinstance(lat, (int, float)) and lat_lo < lat < lat_hi else None
    lng = lng if isinstance(lng, (int, float)) and lng_lo < lng < lng_hi else None
    stores.append([sid, s(name, 80), s(addr, 200), lat, lng])

cats = [s(c, 60) for c in raw["cats"]]
cat_remap = None
if retailer == "hh":
    # Home Hardware's category paths look like "New LBM &HARDLINES/Kitchen/Food Preparation": use the department (second part).
    for st in stores:
        st[2] = re.sub(r"^N/A,\s*", "", st[2])
    dept = [(c.split("/")[1].strip() if c.count("/") >= 1 and c.split("/")[1].strip() else "Other") for c in cats]
    cats = sorted(set(dept))
    cat_remap = [cats.index(d) for d in dept]
nstores = len(stores)
if retailer == "hh":
    path_re = re.compile(r"^/en/[a-z0-9\-]+/p/\d+$")
    img_re = re.compile(r"^https://homehardware\.sirv\.com/products/\d+/\d+\.view$")
elif retailer == "am":
    path_re = re.compile(r"^/[A-Za-z0-9%_.\-]{1,200}/dp/[A-Z0-9]{10}$")
    img_re = re.compile(r"^https://m\.media-amazon\.com/images/I/[A-Za-z0-9%+_.\-]+\.(jpg|png)$")
elif retailer in ("hd", "hdc"):
    path_re = re.compile(r"^/product/[a-z0-9\-]+/\d+$")
    img_re = re.compile(r"^https://images\.homedepot\.ca/productimages/p_[A-Za-z0-9\-]+\.jpg(\?product-images=[a-z]+)?$")
elif retailer == "bb":
    path_re = re.compile(r"^/en-ca/product/[a-z0-9\-]+/[a-z]?\d+$")
    img_re = re.compile(r"^multimedia/products/\d+x\d+/\d+/\d+/\d+\.(jpg|png)$")
elif retailer == "pa":
    path_re = re.compile(r"^/en/product/[A-Za-z0-9%_.\-]+/PA\d+(/\d+)?$")
    img_re = re.compile(r"^products/\d+/\d+/[A-Za-z0-9_.\-]+\.(jpg|png)$")
elif retailer == "ra":
    path_re = re.compile(r"^/en/product/[a-z0-9\-]+$")
    img_re = re.compile(r"^https://cdn\.rona\.ca/images/[A-Za-z0-9_\-]+\.jpg$")
else:
    path_re = re.compile(r"^/en/pdp/[a-z0-9\-]+\.html$")
    img_re = re.compile(r"^(product/[A-Za-z0-9/_.\-]+|https://media-www\.(canadiantire|partycity)\.ca/[A-Za-z0-9/_.\-]+)$")

notes = {}  # Amazon only: coupon note per item (raw item index 9), written to output row index 10
items, dropped = [], {"bad_url": 0, "no_deals": 0, "all_stores": 0, "bad_price": 0}
for it in raw["items"]:
    code, title, url, brand, sku, cidx, multi, deals = it[:8]
    img = it[8] if len(it) > 8 and isinstance(it[8], str) and img_re.match(it[8]) else ""
    if not isinstance(url, str) or not path_re.match(url):
        dropped["bad_url"] += 1
        continue
    clean = []
    seen = set()
    for d in deals:
        si, sale, sale_max, orig = d[:4]
        qty = d[4] if len(d) > 4 else None
        qty = qty if isinstance(qty, int) and not isinstance(qty, bool) and 0 <= qty < 100000 else None
        sale, sale_max, orig = money(sale), money(sale_max), money(orig)
        if not isinstance(si, int) or not (0 <= si < nstores) or si in seen:
            continue
        if retailer == "hdc":
            # Most clearance has no regular price on homedepot.ca (orig 0 = discount unknown); where the store shows one, the 50% rule applies.
            orig = (orig if orig and orig > 0 else 0.0) if sale is not None else None
        if sale is None or orig is None or (orig <= 0 and retailer != "hdc") or sale < 0.05 or ((retailer != "hdc" or orig > 0) and not (sale <= orig * 0.55 + 0.005)):  # sale < 0.05: $0.01 placeholder prices (seen on marks.com) are not real deals
            dropped["bad_price"] += 1
            continue
        wq = d[5] if len(d) > 5 and isinstance(d[5], int) and not isinstance(d[5], bool) and 0 <= d[5] < 1000000 else None
        if qty == 0 and not wq:
            dropped["no_stock"] = dropped.get("no_stock", 0) + 1
            continue
        seen.add(si)
        row = [si, sale, sale_max if sale_max and sale_max != sale else None, orig, qty]
        if wq is not None:
            row.append(wq)
        clean.append(row)
    if not clean:
        dropped["no_deals"] += 1
        continue
    if len(clean) >= nstores and nstores > 1:  # a single online "store" (Amazon) has every item at "all" stores by definition
        dropped["all_stores"] += 1
        continue
    if cat_remap is not None:
        cidx = [cat_remap[c] for c in cidx if isinstance(c, int) and 0 <= c < len(cat_remap)]
    cidx = sorted({c for c in cidx if isinstance(c, int) and 0 <= c < len(cats)})
    clean.sort(key=lambda d: d[1])
    if retailer == "am" and len(it) > 9 and isinstance(it[9], str) and it[9]:
        notes[s(code, 20)] = s(it[9], 60)
    items.append([s(code, 20), s(title), url, s(brand, 80), s(sku, 20), cidx, 1 if multi else 0, clean, img])

# Stores the scan could not finish (listed in the export's "incomplete") keep their previous deals from the file being replaced,
# and are listed in "stale" with the date of that data, so a failed store never silently shows as having no deals.
def _sid(x):
    if isinstance(x, bool):
        return None
    if isinstance(x, int):
        return x
    if isinstance(x, str) and x.isdigit():
        return int(x)
    return None

incomplete = {i for i in (_sid(x) for x in (raw.get("incomplete") or [])) if i is not None}
stale = {}
if incomplete:
    new_idx = {st[0]: i for i, st in enumerate(stores)}
    inc_idx = {new_idx[sid] for sid in incomplete if sid in new_idx}
    for it in items:
        it[7] = [d for d in it[7] if d[0] not in inc_idx]
    try:
        with open(out_path, encoding="utf-8") as f:
            prev = json.load(f)
    except (OSError, ValueError):
        prev = None
    if prev:
        prev_ids = [st[0] for st in prev.get("stores", [])]
        prev_stale = prev.get("stale") or {}
        by_code = {it[0]: it for it in items}
        for pit in prev.get("items", []):
            moved = []
            for d in pit[7]:
                if 0 <= d[0] < len(prev_ids) and prev_ids[d[0]] in incomplete and prev_ids[d[0]] in new_idx:
                    moved.append([new_idx[prev_ids[d[0]]]] + list(d[1:]))
            if not moved:
                continue
            it = by_code.get(pit[0])
            if it is None:
                cidx = []
                for c in pit[5]:
                    if 0 <= c < len(prev.get("cats", [])):
                        name = prev["cats"][c]
                        if name not in cats:
                            cats.append(name)
                        cidx.append(cats.index(name))
                it = [pit[0], pit[1], pit[2], pit[3], pit[4], sorted(set(cidx)), pit[6], [], pit[8] if len(pit) > 8 else ""]
                items.append(it)
                by_code[pit[0]] = it
            have = {d[0] for d in it[7]}
            it[7].extend(d for d in moved if d[0] not in have)
        for sid in incomplete:
            if sid in new_idx:
                stale[str(sid)] = prev_stale.get(str(sid), prev.get("generated")) if sid in prev_ids else None
    else:
        stale = {str(sid): None for sid in incomplete if sid in new_idx}
    kept = []
    for it in items:
        if not it[7]:
            dropped["no_deals"] += 1
        elif len(it[7]) >= nstores and nstores > 1:
            dropped["all_stores"] += 1
        else:
            it[7].sort(key=lambda d: d[1])
            kept.append(it)
    items = kept

# Row index 9 = first-seen date (YYYY-MM-DD) or "" when unknown. Items absent from the previous file are new today.
for it in items:
    it.append(prev_first.get(it[0], today if (have_prev and _DATE.match(today)) else ""))
    if retailer == "am":
        it.append(notes.get(it[0], ""))  # row index 10: coupon note ("" = none)

out = {
    "generated": s(raw["generated"], 40),
    "storeCount": nstores,
    "stores": stores,
    "cats": cats,
    "items": items,
}
if stale:
    out["stale"] = stale
with open(out_path, "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, separators=(",", ":"))

pairs = sum(len(i[7]) for i in items)
one = sum(1 for i in items if len(i[7]) == 1)
print(json.dumps({"stores": nstores, "items": len(items), "pairs": pairs, "single_store": one,
                  "uncategorized": sum(1 for i in items if not i[5]), "dropped": dropped,
                  "excluded_all_stores_in_export": raw.get("excludedAllStores"),
                  "removed_in_browser": raw.get("dropped"),
                  "with_image": sum(1 for i in items if i[8]),
                  "with_stock_count": sum(1 for i in items for d in i[7] if d[4] is not None),
                  "stores_scanned": raw.get("storesScanned"),
                  "incomplete_stores": sorted(incomplete),
                  "stale_stores": stale,
                  "new_today": sum(1 for i in items if i[9] and i[9] == today)}, indent=1))
