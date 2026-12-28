"""Pick the best deals of the day for the home page and write data/featured.json.

    python3 -I tools/build_featured.py [repo root]

Reads every live retailer's data/<id>/deals.json (the same files the search page reads), takes each item's best price (the store with the deepest
discount, same rule as the search page) and ranks by dollars saved. Rules for what can be featured:
  * the retailer is live in retailers.json
  * the item has a photo that passes the same address check the search page uses
  * 55% to 90% off (above 90% is usually a price error), regular price $40 or more, sale price $1 or more
  * where a retailer reports stock per store (Canadian Tire, Mark's, Sport Chek, Best Buy, Princess Auto, Home Hardware, Home Depot, RONA), the
    featured store must have it in stock
Each retailer contributes at most PER_RETAILER items, taken in rounds so the strip mixes stores; TOTAL items in all.
The output holds the finished link and photo address for each deal, so the home page needs no per-retailer code.
"""
import datetime
import json
import re
import sys
from urllib.parse import quote

ROOT = sys.argv[1] if len(sys.argv) > 1 else "."
PER_RETAILER = 3
TOTAL = 10


def ct_img(host, extra):
    def f(v):
        if not isinstance(v, str) or not v:
            return ""
        if re.fullmatch(r"product/[A-Za-z0-9/_.\-]+", v):
            return "https://" + host + "/" + v + "?imwidth=400"
        if re.fullmatch(extra, v):
            return v + "?imwidth=400"
        return ""
    return f


def m_img(pattern, fmt):
    def f(v):
        m = isinstance(v, str) and re.fullmatch(pattern, v)
        return fmt(m) if m else ""
    return f


# Same address checks and sizes as search/index.html (CFG). kind: ct = stock per store in d[4]; hw = d[4] in store, d[5] shipped to store;
# am = online price, no per-store stock.
CFG = {
    "canadian-tire": dict(site="https://www.canadiantire.ca", pad=True, kind="ct",
                          img=ct_img("media-www.canadiantire.ca", r"https://media-www\.(canadiantire|partycity)\.ca/[A-Za-z0-9/_.\-]+")),
    "marks": dict(site="https://www.marks.com", pad=True, kind="ct", img=ct_img("media-www.marks.com", r"https://media-www\.marks\.com/[A-Za-z0-9/_.\-]+")),
    "sport-chek": dict(site="https://www.sportchek.ca", pad=False, kind="ct", img=ct_img("media-www.sportchek.ca", r"https://media-www\.sportchek\.ca/[A-Za-z0-9/_.\-]+")),
    "best-buy": dict(site="https://www.bestbuy.ca", pad=False, kind="ct",
                     img=m_img(r"multimedia/products/\d+x\d+/(\d+/\d+/\d+\.(?:jpg|png))", lambda m: "https://multimedia.bbycastatic.ca/multimedia/products/500x500/" + m.group(1))),
    "princess-auto": dict(site="https://www.princessauto.com", pad=False, kind="ct",
                          img=m_img(r"(products/\d+/\d+/[A-Za-z0-9_.\-]+\.(?:jpg|png))", lambda m: "https://cdn11.bigcommerce.com/s-xq5b6wwjc4/images/stencil/400w/" + m.group(1))),
    "home-hardware": dict(site="https://www.homehardware.ca", pad=False, kind="hw",
                          img=lambda v: v + "?thumb=image&w=400&q=75" if isinstance(v, str) and re.fullmatch(r"https://homehardware\.sirv\.com/products/\d+/\d+\.view", v) else ""),
    "amazon": dict(site="https://www.amazon.ca", pad=False, kind="am",
                   img=m_img(r"https://m\.media-amazon\.com/images/I/([A-Za-z0-9%+_\-]+)\.(jpg|png)", lambda m: "https://m.media-amazon.com/images/I/" + m.group(1) + "._AC_UL400_." + m.group(2))),
    "bass-pro": dict(site="https://www.basspro.ca", pad=False, kind="am",
                     img=lambda v: "https://assets.basspro.com/image/upload/f_auto/c_scale,w_400/v1/" + v if isinstance(v, str) and re.fullmatch(r"ProductImages/[A-Za-z0-9/_.\-]+", v) else ""),
    "brick": dict(site="https://www.thebrick.com", pad=False, kind="am",
                  img=lambda v: "https://cdn.shopify.com/s/files/" + v + "?width=400" if isinstance(v, str) and re.fullmatch(r"1/2660/5202/[A-Za-z0-9/_.\-]+", v) else ""),
    "leons": dict(site="https://www.leons.ca", pad=False, kind="am",
                  img=lambda v: "https://cdn.shopify.com/s/files/" + v + "?width=400" if isinstance(v, str) and re.fullmatch(r"1/2660/5106/[A-Za-z0-9/_.\-]+", v) else ""),
    "home-depot": dict(site="https://www.homedepot.ca", pad=False, kind="hw",
                       img=lambda v: v if isinstance(v, str) and re.fullmatch(r"https://images\.homedepot\.ca/productimages/p_[A-Za-z0-9\-]+\.jpg(\?product-images=[a-z]+)?", v) else ""),
    "rona": dict(site="https://www.rona.ca", pad=False, kind="hw",
                 img=lambda v: re.sub(r"_M\.jpg$", "_L.jpg", v) if isinstance(v, str) and re.fullmatch(r"https://cdn\.rona\.ca/images/[A-Za-z0-9_\-]+\.jpg", v) else ""),
}


def candidates(rid, cfg, data):
    stores = data["stores"]
    out = []
    for row in data["items"]:
        img = cfg["img"](row[8] if len(row) > 8 else "")
        if not img or not isinstance(row[1], str) or not row[1].strip():
            continue
        best = None
        for d in row[7]:
            sale, orig = d[1], d[3]
            if not (isinstance(sale, (int, float)) and isinstance(orig, (int, float)) and sale >= 1 and orig >= 40 and orig > sale):
                continue
            pct = 1 - sale / orig
            if not 0.55 <= pct <= 0.90:
                continue
            if cfg["kind"] == "ct" and not (len(d) > 4 and isinstance(d[4], int) and d[4] >= 1):
                continue  # Canadian Tire style: a store only counts when its stock is known and above zero
            if cfg["kind"] == "hw" and not ((len(d) > 4 and isinstance(d[4], int) and d[4] > 0) or (len(d) > 5 and isinstance(d[5], int) and d[5] > 0)):
                continue
            if best is None or pct > best[0] or (pct == best[0] and sale < best[1]):
                best = (pct, sale, orig, d)
        if not best:
            continue
        pct, sale, orig, d = best
        url = cfg["site"] + row[2] + ("?store=" + str(stores[d[0]][0]).zfill(4) if cfg["pad"] and d[0] < len(stores) and stores[d[0]] else "")
        if not re.fullmatch(r"https://[A-Za-z0-9.\-]+/\S+", url):
            continue
        n = len({x[0] for x in row[7]})
        sname = stores[d[0]][1] if 0 < d[0] < len(stores) and stores[d[0]] else ""
        out.append({"title": row[1].strip()[:120], "brand": (row[3] or "")[:40], "img": img, "url": url, "sale": round(float(sale), 2), "orig": round(float(orig), 2),
                    "pct": int(pct * 100 + 0.05), "stores": n, "store": sname if n == 1 else "", "online": cfg["kind"] == "am", "save": round(float(orig - sale), 2)})
    out.sort(key=lambda x: -x["save"])
    return out


def main():
    ret = json.load(open(ROOT + "/retailers.json", encoding="utf-8"))["retailers"]
    pools = []
    for r in ret:
        rid = r["id"]
        if not r.get("live") or rid not in CFG:
            continue
        data = json.load(open("%s/data/%s/deals.json" % (ROOT, rid), encoding="utf-8"))
        c = candidates(rid, CFG[rid], data)
        # one entry per product name, so a product sold in several sizes does not fill the strip
        seen, picked = set(), []
        for x in c:
            key = re.sub(r"\W+", " ", x["title"].lower())[:40]
            if key in seen:
                continue
            seen.add(key)
            x["retailer"], x["rid"] = r["name"], rid
            picked.append(x)
            if len(picked) == PER_RETAILER:
                break
        pools.append(picked)
        print(rid, len(c), "eligible,", len(picked), "picked")
    items = []
    for rnd in range(PER_RETAILER):
        layer = sorted((p[rnd] for p in pools if len(p) > rnd), key=lambda x: -x["save"])
        items.extend(layer)
    items = items[:TOTAL]
    if len(items) < 4:
        print("FAIL: only %d featured deals" % len(items))
        sys.exit(1)
    for x in items:
        del x["save"]
    json.dump({"generated": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "items": items},
              open(ROOT + "/data/featured.json", "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print("wrote data/featured.json with", len(items), "deals")


main()
