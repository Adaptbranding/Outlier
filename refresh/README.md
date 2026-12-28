# Daily refresh runbook

Run by the scheduled task "Outlier daily refresh (Canadian Tire + Home Hardware + RONA + Mark's + Home Depot + Amazon.ca + Bass Pro + The Brick + Leon's + Sport Chek + Best Buy + Princess Auto)" (6:34 am ET) in the owner's Chrome.
Every request is one the retailer's own site makes: one at a time per site with a 350 ms pause (Mark's: up to 6 at a time with a 150 ms pause, see its section).

## Threshold: 45% (owner, 2026-12-04: "include all deals 45% off or higher")

The cut-off used to be 50% and is now 45% everywhere the scripts check it themselves: the local price checks in `hh_scan.js`, `rona_scan.js`,
`marks_scan.js`, `sc_scan.js`, `hd_scan.js`, `amazon_wide_scan.js`, `amazon_scan.js` (its own `minDiscount` filter stays 50, an untested value would risk a failed request; `amazon_wide_scan.js` reads items anywhere at 45%), `brick_scan.js`, `leons_scan.js`,
`scan.js` and `bb_scan.js`, and the builders (`build_data.py`, `bp_build.py`, `brick_build.py`, `leons_build.py`). The pages default to "45% or more"
(the Discount menu still offers 50 to 90). Two sites filter on their own side first and have no 45% step, so they use their 40% filter and the script keeps 45% and up:
Canadian Tire (`q1=40% and up` in `scan.js`, about 55% more pages than at 50%, so allow about 60 minutes) and Best Buy (the "40% Off or More" facet in `bb_scan.js`).
Dated numbers in the sections below are from earlier scans at 50%.

## Retries, lost tabs and tab count (owner, 2026-12-13: "remove blocks if the first scan fails, try again immediately")

- A scan that stops on a block (403/429/503 or a challenge page) or any other failure is run again at once, in a fresh tab. If the second try
  also fails, try a third time after the other scans have finished (or 15 minutes later). Never solve or try to get past a CAPTCHA/challenge
  page: if one is still there after the retries, report it, so the owner can clear it in their own Chrome (for RONA: open rona.ca and click the
  store name at the top to change store; the check appears there).
- RONA: `rona_scan.js` retries a blocked request once after 15 s, uses its saved store list (`RONA_STORES`) when only the store-list request
  is challenged (2026-12-13: that request was challenged while every list page loaded), and a second paste after a block resumes the scan
  (finished stores are kept).
- NEVER close the first tab of the group (the tab `tabs_context_mcp` with `createIfEmpty:true` opened) until the very end of the run:
  closing it drops the whole tab group and every other scan tab becomes unreachable (seen twice on 2026-12-13: 06:15 and 18:33 UTC, each
  time right after that first tab was closed; closing any other tab never did it). Keep that tab open (use it for the short scans) and close
  it last, after every file is staged.
- A lost tab (Chrome drops the extension's tab group; it happened on 2026-12-02 and twice on 2026-12-13) is not a reason to give up:
  the Canadian Tire, Mark's, Sport Chek, Home Hardware and RONA scans save their file to Downloads by themselves when they finish (names below),
  so wait for the file; if it has not arrived by the time the scan should have finished, start that scan again in a new tab at once.
- Keep at most 4 scan tabs open at once: start the long ones (Canadian Tire, RONA, Mark's, Home Hardware) first, then run the others one at a
  time in a fifth tab as each long one finishes. Nine tabs at once is what preceded the 2026-12-13 tab-group loss.
- Auto-saved file names (date = the day the scan started, UTC): `ct-ontario-outliers-auto-<YYYY-MM-DD>.json`,
  `marks-ontario-outliers-auto-<date>.json`, `sport-chek-ontario-outliers-auto-<date>.json`, `hh-ontario-outliers-auto-<date>.json`
  (RONA: `__RA.file`). A second file of the same name on one day is saved by Chrome as `... (1).json`. Do not download these by hand as well:
  Chrome may block a second download from the same site (the Home Depot clearance file needed a fresh homedepot.ca tab and `localStorage`).
- Check the site actually updated: after the last push, wait about 2 minutes and run
  `gh api "repos/Adaptbranding/Outlier/actions/runs?per_page=3" --jq '.workflow_runs[] | [.id, .head_commit.message[0:40], .status, .conclusion] | @tsv'`.
  If the newest "pages build and deployment" run ended in `failure`, run
  `gh api -X POST repos/Adaptbranding/Outlier/actions/runs/<id>/rerun-failed-jobs` once and check again (2026-12-13: the deploy of the
  Canadian Tire push timed out on GitHub's side, "Timeout reached, aborting!", and the site showed the previous day's Canadian Tire data
  until the next push deployed). `cancelled` runs are normal: a newer push replaced them. Browsers keep a data file for up to 10 minutes
  (GitHub Pages sends max-age=600), so a page can lag a fresh deploy by that much.
- `javascript_tool` sometimes answers "This is not a judgement against javascript_tool. Repeat the identical call once now" when calls go to
  different tabs in a row: repeat the identical call once.

## Amazon.ca: paused (2026-12-13)

The Chrome extension refuses to open amazon.ca ("This site is not allowed due to safety restrictions") since about 2026-12-05, so Amazon was
last scanned on 2026-12-04. At the owner's choice the Amazon page is hidden (`live: false` in `retailers.json`: not in the menu, home page or
Search all) and the nightly task no longer scans it. The data and scripts stay in the repo; set `live` back to true after a successful scan.

## Run all four at the same time

(If your instructions run the retailers one after another instead, follow each retailer's own section below in turn: the Canadian Tire
steps are in the "Canadian Tire" section, not these numbered steps. Everything else here still applies.)

The four retailers are separate websites, so the four scans run side by side, one tab each. Each site still gets exactly the
requests, at the pace, its own section describes; the refresh just takes as long as the slowest scan instead of all of them added
together (three retailers one after another took about 5½ hours before 2026-11-19; Mark's, about 2-3 hours, is now the longest).

1. Open four tabs: Canadian Tire, Home Hardware, RONA and Mark's (URLs in each section below). Start each scan as its section says.
2. Right after starting a scan, paste `refresh/keepalive.js` in the same tab and check `window.__keepState` is `open`
   (Chrome throttles hidden tabs to a crawl; a page holding a WebRTC data channel is exempt). Do this in every tab, Mark's included.
3. Poll the tabs together (one short `javascript_tool` call per tab; each call must return within 45 s), then `sleep 290` in Bash, and repeat.
4. As each scan finishes: export, stage the file from Downloads, build, check, commit only that retailer's data file,
   `git pull --rebase origin main`, push. Then carry on polling the others.

## With agents (how the scheduled task runs)

The main session starts four agents at once, one per retailer, with the prompts in `refresh/agents.md` (COMMON block + that retailer's
block, verbatim). Each agent opens its own tab, runs its scan, exports, stages the file and reports back; it does not touch git. The main
session stays out of the browser and, as each report arrives, builds straight into `data/<retailer>/deals.json`, runs that retailer's checks,
commits only that file, `git pull --rebase origin main` and pushes. If an agent could not stage its file it gives the file name and the
main session stages it. A retailer whose agent reports a block (403/429/503/challenge) is retried at once, and once more later (see "Retries, lost tabs and tab count").

## Every store, every day

- The Canadian Tire, Home Hardware and RONA scans retry, once at the end, any store that had a failed request (Mark's retries the failed
  request itself), and lists the stores still incomplete in its export (`incomplete`).
- `build_data.py` keeps an incomplete store's deals from the file it replaces (so the store never shows up empty because of a failed request)
  and lists it under `stale` with the date of that data. It prints `incomplete_stores` and `stale_stores`: report both.
  A store that is stale two runs in a row needs a look.

## Canadian Tire

1. Open https://www.canadiantire.ca/en/promotions/clearance.html?x1=save_story_range&q1=40%25+and+up in a new tab (never set a store).
2. Run `refresh/hook.js` in the tab, click "Goto Page 2", wait ~5 s, confirm `!!window.__cap2` (the search headers; scan.js no longer needs the PriceAvailability ones).
3. Run `refresh/scan.js` (background job, about 40 minutes). Poll with
   `JSON.stringify({phase:__R.phase,done:__R.done,stores:__R.stores&&__R.stores.length,req:__R.req,errs:__R.errs.length,incomplete:__R.incomplete.length,aborted:__R.aborted||null,finished:__R.finished})`.
4. When finished the scan saves its own file: `__R.file` (`ct-ontario-outliers-auto-<start date>.json`). Only if it is not in Downloads:
   `window.__download(window.__buildExport4(), 'ct-ontario-outliers-' + new Date().toISOString().slice(0,16).replace(/[:T]/g,'-') + '.json')`.
5. Stage that file from Downloads, run `python3 -I refresh/build_data.py <raw.json> data/canadian-tire/deals.json`.
6. Checks before pushing: stores >= 195, items >= 300, dropped.bad_url == 0, with_stock_count > 0, with_image >= 90% of items.
7. Commit only `data/canadian-tire/deals.json` and push to `main`. GitHub Pages redeploys on its own.

How it works: per store, every page of the site's own 50%-and-up clearance search with that store set (120 per page, the most the API
allows). That response already holds the store's price, in-store quantity and sellable flag, so no separate price/stock call is needed
(compared with the PriceAvailability call on 240 products at 2 stores on 2026-11-19: identical; that call capped at 40 products and was
about two thirds of all requests). Categories come from the published data; only new products need the per-store category pages.

## Home Hardware

1. Open https://www.homehardware.ca/en/liquidation/c/13993 in a new tab. If a cookie banner shows, choose "Reject Non-Essential". Do not change the selected store.
2. Paste and run `refresh/hh_scan.js`. It crawls every Ontario store from the store locator, builds the candidate list from every discounted
   item (the whole catalogue read at one store, about 310 pages of 192, plus the site's own on-sale filter at 8 spread-out stores, plus the
   Online Clearance list), then asks for price and stock at each store for those candidates, 200 per request (about an hour in all;
   2026-11-19: 68 minutes, of which the per-store check was 52).
   Poll with `JSON.stringify({phase:__HH.phase,done:__HH.done,total:__HH.total,errs:__HH.errs.length,incomplete:(__HH.incomplete||[]).length,aborted:__HH.aborted,finished:__HH.finished})`.
3. When `finished` is true the scan has saved its own file: `__HH.file` (`hh-ontario-outliers-auto-<date>.json`). Only if it is missing:
   `window.__hhDownload(window.__hhExport(), 'hh-ontario-outliers-' + new Date().toISOString().slice(0,16).replace(/[:T]/g,'-') + '.json')`.
4. Stage that file from Downloads, run `python3 -I refresh/build_data.py <raw.json> data/home-hardware/deals.json hh`.
5. Checks before pushing: stores >= 300, items >= 20, dropped.bad_url == 0, with_image >= 90% of items.
6. Commit only `data/home-hardware/deals.json` and push to `main`.

Store list: the store locator returns every store within a fixed distance, up to the limit asked for; with a limit of 200 the seed grid
covers almost everything, so the crawl only follows up around a query that came back full (385 stores from 138 queries instead of 462).

Request sizes tested 2026-11-19: the catalogue list returns about a third of each 192-slot page (hidden products are filtered after
paging), so stepping by 192 is right. bulk-product-data answers up to 200 items per call (300 ids came back capped at 200, 500 gave a 400);
200 ids per call returned exactly what two calls of 100 did.

## RONA

1. Open https://www.rona.ca/en/promotions/clearance in a new tab. Do not open rona.ca in any other tab while the scan runs: the selected
   store is a cookie shared by every rona.ca tab (a test in another tab once put Welland's clearance under Rodney).
2. Paste `refresh/rona_scan.js` (background job, `window.__RA`; about 75 minutes). Poll with
   `JSON.stringify({phase:__RA.phase,done:__RA.done,total:__RA.total,pages:__RA.pages,errs:__RA.errs.length,incomplete:__RA.incomplete.length,aborted:__RA.aborted,resumed:__RA.resumed,file:__RA.file,finished:__RA.finished})`.
3. When finished, the scan has already saved its file to Downloads by itself: the name is `__RA.file`. (Only if that file is not in
   Downloads: `window.__raDownload(window.__raExport(), __RA.file)`, from a new rona.ca tab if Chrome blocks a second download; see below.)
4. Stage that file from Downloads, run `python3 -I refresh/build_data.py <raw.json> data/rona/deals.json ra`.
5. Checks before pushing: stores >= 100, items >= 3000, dropped.bad_url == 0, with_image >= 90% of items.
6. Commit only `data/rona/deals.json` and push to `main`.

If the scan tab can't be reached (2026-12-02: Chrome dropped the extension's tab group 100 stores in, the scan's results were stuck in that
tab and RONA was not refreshed). Since then the scan saves every finished store in the browser (IndexedDB `ronaScan`, readable from any
rona.ca tab), writes a heartbeat after every page, and downloads its own file when it ends. So:
1. Wait. The lost tab keeps scanning; when it finishes, its file lands in Downloads by itself. Its name is
   `rona-ontario-outliers-<UTC date>-<time>.json` (time = when the scan ended); to learn the exact name, do step 2.
2. Open https://www.rona.ca/en/promotions/clearance in a new tab (opening a page does not change the selected store), paste
   `refresh/keepalive.js`, then `refresh/rona_scan.js` again, and poll as usual:
   - `aborted` says "scan still running in another tab": the lost tab is still working. Nothing was changed; paste again in about 5 minutes.
   - `resumed` is "final": the lost tab finished. `file` is the name of the file it downloaded; stage it (if it is missing, download it from
     this tab with step 3). No request was made to rona.ca.
   - `resumed` is "checkpoint": the lost tab stopped (no heartbeat for 3 minutes). The scan carries on from the next unfinished store in this
     tab (`resumedStores` stores are kept from the checkpoint, nothing is read twice) and downloads the file when it ends.
   This is not a second RONA scan: no store is read twice. A checkpoint older than 12 hours is ignored, so the next night starts fresh.
   If the old tab wakes up after this tab took over, it sees that and stops without touching the store cookie.

Tested offline on 2026-12-02 against a fake rona.ca (80 stores, no request to rona.ca): a tab lost after 25 stores and resumed in a new one,
a takeover of a stalled tab, a second paste after the end and the 12-hour expiry all gave exactly the export of one uninterrupted run; a 403
still stops the scan, saves and downloads the partial file, and a later paste does not retry it.

How it works: every product at 50% off or more with stock at the store, from both places rona.ca lists discounted products (its
Deals & Flyer section has only these two): the clearance list and the weekly deals (added 2026-11-23). Each of the 115 Ontario stores is
selected by cookie (`RonaWCCookie.stores.selected` and `RonaWCCookie.storesize`), and for each store the scan reads its whole clearance list
and the weekly deals with the site's own "In stock at <store>" filter (`searchFilter=inStockStore`), across all departments, 96 items per
page (the most the site allows). Weekly deals are about 25,000 products, but in stock at one store they are about 1,700 at a big store
(18 pages) and a few hundred at a small one; deals here need stock anyway, so the filter loses nothing. Weekly-deal prices differ from
store to store (2026-11-23: Welland vs Etobicoke 89 of 96 the same, Bancroft vs Etobicoke 51 of 71, and the lists themselves differ), so
each store's own list is read. A product on both lists at a store keeps the lower price. The clearance list already shows in-stock items
only, so the filter does not shorten it. About 2,000 clearance pages plus about 900 weekly pages: roughly 75 minutes.
Each product on the lists carries the site's category code (e.g. `01-131`); page 1 of each department, read once at a big-box store, maps
the codes to department names (one code per department): the 18 clearance departments plus the 2 that only weekly deals have (Sports,
Recreation and Toys; Farm Supplies). Items at every scanned store are dropped by build_data.py (they are not outliers). The selected store is
set before every request and checked on every page; a page for the wrong store marks that store incomplete (retried at the end) instead of
mixing data. The original selected store is restored when the job ends. It stops by itself on a 403/429/503 or a challenge page and never
tries to get around one; unfinished stores are listed as incomplete and keep their previous deals.
Trial 2026-11-23 at 4 stores: Etobicoke 1,608 -> 1,637 deals, Welland 877 -> 906, Bancroft 53 -> 55, Rodney 0 -> 4 (weekly deals added 69
store deals); 91 pages in 2 min 18 s, no errors.

(2026-12-13: the owner now wants a failed scan retried at once; see "Retries, lost tabs and tab count". The note below is why retries stay few.)
Once a day only: on 2026-11-19, after two full RONA scans plus tests in one day (several thousand requests within a few hours), rona.ca
started answering every request with a 403 and a challenge page; one scan a day had run without trouble for three days. The block
lifted on its own within about an hour and a half (a third scan then ran cleanly). Avoid extra RONA scans on the same day, and never try
to get past a challenge page (if one shows, the owner can clear it in their own browser).

Before 2026-11-23 RONA read clearance only: rona.ca has no discount filter or discount sort, and reading every store's whole weekly-deals
list (about 280 pages of 3.4 MB per store, the list stops after about page 100 so it has to go department by department) would have been
about 30,000 pages a day. The site's in-stock filter is what makes weekly deals affordable.

## Mark's

Same platform as Canadian Tire (marks.com). The sale lists show one price for every store, so store prices come from the per-store product lookup (`/api/v1/product/api/v1/product/productFamilyList?storeName=<id>`, up to 250 products per request). That lookup returns the option (size or colour) that is stocked at the store, so a product can look cheaper at one store because a discounted option is in stock there. That matches the "discounted for one option only" note on the page, and only options with stock at the store are kept.

1. Open https://www.marks.com/en/sale-clearance/sale.html in a new Chrome tab. Do not change the selected store, and do not open marks.com in a second tab while the scan runs (the store choice is shared between tabs).
2. Run `refresh/marks_hook.js`, then click "Goto Next Page" (page 2) and wait ~5 s. Confirm `!!window.__cap`.
3. Run `refresh/marks_scan.js`, then paste `refresh/keepalive.js` in the same tab and check `window.__keepState` is `open`. Phases: stores, catalogue (everything in sale-clearance, about 5,300 products), screen (whole catalogue at 6 spread-out stores; a product becomes a candidate if it is discounted at any of them), full (each candidate at every other Ontario store). About 2-3 hours. Poll with `JSON.stringify({phase:__R.phase,done:__R.done,total:__R.total,stores:__R.stores&&__R.stores.length,cat:__R.codes.length,cand:__R.cand&&__R.cand.length,errs:__R.errs.length,fatal:__R.fatal,finished:__R.finished})`.
4. When finished the scan saves its own file: `__R.file` (`marks-ontario-outliers-auto-<start date>.json`); only if it is missing: `window.__download(window.__buildExport(), 'marks-ontario-outliers-' + new Date().toISOString().slice(0,16).replace(/[:T]/g,'-') + '.json')` (unique name). Then `indexedDB.deleteDatabase('marksScan')`.
5. Stage the file, run `python3 -I refresh/build_data.py <raw.json> data/marks/deals.json` (the `ct` rules fit Mark's: same `/en/pdp/...html` paths and `product/...` image paths).
6. Checks before pushing: stores >= 120, items >= 50, dropped.bad_url == 0, with_stock_count > 0, with_image >= 90% of items.
7. Commit only `data/marks/deals.json` and push to `main`.

## Sport Chek

Same platform as Canadian Tire and Mark's (sportchek.ca, banner `SC`). Clearance prices are the same at every store, so the "outliers" are items that only some Ontario stores have in stock: the per-store product lookup (`/api/v1/product/api/v1/product/productFamilyList?storeName=<id>&baseStoreId=SC`, up to 250 products per request) returns `fulfillment.quantity` for each store. An item in stock at every Ontario store is left out, like Mark's. Sport Chek has about 84 Ontario stores and about 4,470 clearance products. Checked 2026-12-01: the same 40 items, in the same order and at the same prices, came back for 10 Ontario stores.

1. Open https://www.sportchek.ca/en/sale-clearance/clearance.html in a new Chrome tab. Do not change the selected store, and do not open sportchek.ca in a second tab while the scan runs (the store choice is shared between tabs). Scroll to the top before using the store picker: the page restores its scroll position.
2. Run `refresh/sc_hook.js`, then click "Goto Next Page" (page 2) and wait ~5 s. Confirm `!!window.__cap`.
3. Run `refresh/sc_scan.js`, then paste `refresh/keepalive.js` in the same tab and check `window.__keepState` is `open`. Phases: stores, catalogue (everything in clearance, about 4,470 products), screen (whole catalogue at 6 spread-out stores; a product becomes a candidate if it is 50% off or more at any of them), full (each candidate at every other Ontario store). Poll with `JSON.stringify({phase:__R.phase,done:__R.done,total:__R.total,stores:__R.stores&&__R.stores.length,cat:__R.codes.length,cand:__R.cand&&__R.cand.length,errs:__R.errs.length,fatal:__R.fatal,finished:__R.finished})`.
4. When finished the scan saves its own file: `__R.file` (`sport-chek-ontario-outliers-auto-<start date>.json`); only if it is missing: `window.__download(window.__buildExport(), 'sport-chek-ontario-outliers-' + new Date().toISOString().slice(0,16).replace(/[:T]/g,'-') + '.json')` (unique name). Then `indexedDB.deleteDatabase('scScan')`.
5. Stage the file, run `python3 -I refresh/build_data.py <raw.json> data/sport-chek/deals.json` (the `ct` rules fit: same `/en/pdp/...html` paths and `product/...` image paths).
6. Checks before pushing: stores >= 70, items >= 50, dropped.bad_url == 0, with_stock_count > 0, with_image >= 90% of items.
7. Commit only `data/sport-chek/deals.json` and push to `main`.

Finding a store's id: the store picker changes `?store=<id>` in the address bar (the id is not in the page). Ids seen: Barrie - Park Place 5148, Toronto - Eaton Centre 401, Ottawa - Rideau Centre 5165, Ottawa - St. Laurent 330, London - White Oaks 291, Kingston - Cataraqui 322, Hamilton - Lime Ridge 299, Windsor - Devonshire 394, Sudbury - New Sudbury 353, Kitchener - Fairview Park 377. The scan itself reads every id from the store API.

## Best Buy (bestbuy.ca)

Best Buy Canada prices are the same at every store; what differs is which stores have units for pickup. The scan keeps only items Best Buy sells itself (marketplace sellers are left out), that the site lists at 50% off or more, and that are not Open Box. Best Buy's own "On Clearance" list has no "was" price (regular and sale price are equal), so it is not used. The search API's own facets do the filtering (`discount0enrchstring:50% Off or More;soldandshippedby0enrchstring:Best Buy`, about 540 items). Stock comes from the site's availability endpoint (`/ecomm-api/availability/products`, 40 products x all Ontario locations per request, `quantityOnHand` with `hasInventory`). Express kiosks never hold stock and are left out; Best Buy Mobile and Appliance Clearance Centre locations stay in. An item in stock at every Ontario location is left out.

1. Open https://www.bestbuy.ca/en-ca/collection/best-buy-clearance/113065 in a new Chrome tab, signed out. Any bestbuy.ca page works; the scan is same-origin and never changes the selected store.
2. Paste `refresh/bb_scan.js`, then `refresh/keepalive.js` in the same tab and check `window.__keepState` is `open`. About 3-5 minutes, one request at a time with a 400 ms pause. Phases: stores, list, cats, stock. Poll with `JSON.stringify({phase:__BB.phase,done:__BB.done,total:__BB.total,stores:__BB.stores.length,items:Object.keys(__BB.items).length,cats:Object.keys(__BB.cat).length,stock:Object.keys(__BB.stock).length,errs:__BB.errs.length,fatal:__BB.fatal,fin:__BB.finished})`. A 403/429/503 stops the scan (`fatal`): do not work around it.
3. When `fin` is true: `window.__bbDownload(window.__bbExport(), 'best-buy-ontario-outliers-' + new Date().toISOString().slice(0,16).replace(/[:T]/g,'-') + '.json')` (unique name).
4. Stage the file, run `python3 -I refresh/build_data.py <raw.json> data/best-buy/deals.json bb`.
5. Checks before pushing: stores >= 80, items >= 100, dropped.bad_url == 0, with_stock_count > 0, with_image >= 90% of items, errs == 0 in the export.
6. Commit only `data/best-buy/deals.json` and push to `main`.

On 2026-12-01: 93 Ontario locations, 542 items sold by Best Buy at 50% off or more, 390 in stock at some Ontario location (43 at only one), 150 with no Ontario stock. The "was" price is Best Buy's own regular price and can be inflated.

## Princess Auto (princessauto.com)

Princess Auto Canada prices are the same at every store; what differs is which stores have stock. The site's product list is not in the page HTML: the page asks Constructor.io (`ac.cnstrc.com/browse/...`, no sign-in) and every product comes back with its stock quantity at every store (`availabilityDetails`), so no per-store requests are needed. The scan reads `/api/locations` (23 Ontario stores, province `ON`, the store ids are the same ids used in `availabilityDetails`), then each of the 17 top-level departments (`/browse/groups`) x clearance / on sale / hot buy (`filters[clearance|on_sale|hotbuy]=True`, 100 per page), and keeps items at 45% off or more (sale price, or the price shown, against the regular price) that are in stock (qty > 0) at 1+ Ontario stores. The department is the category. About 1 minute, one request at a time with a 300 ms pause.

1. Open https://www.princessauto.com/en/clearance in a new Chrome tab, signed out, and wait for the product list to load (the scan reads the site's own search key from that page's network log). Does not change the selected store.
2. Paste `refresh/pa_scan.js`. Poll with `JSON.stringify({ph:__PA.phase,done:__PA.done,total:__PA.total,items:Object.keys(__PA.items).length,errs:__PA.errs.length,fatal:__PA.fatal,fin:__PA.finished})` until `fin` is true (`total` is 51: 17 departments x 3).
3. `window.__paDownload(window.__paExport(), 'princess-auto-ontario-outliers-' + new Date().toISOString().slice(0,16).replace(/[:T]/g,'-') + '.json')` (unique name).
4. Stage the file, run `python3 -I refresh/build_data.py <raw.json> data/princess-auto/deals.json pa`.
5. Checks before pushing: stores == 23 (or close), items >= 500, dropped.bad_url == 0, with_stock_count > 0, errs == 0 in the export. About 17% of items have the site's own "no image" placeholder (kept without a photo, `with_image` about 83%).
6. Commit only `data/princess-auto/deals.json` and push to `main`.

On 2026-12-05: 23 Ontario stores, 1,637 items at 45% off or more, 1,391 in stock at some Ontario store (190 at only one), 246 with no Ontario stock, none in stock at every store. The "was" price is Princess Auto's own regular price. Stop if the feed answers 401/403 (the scan stops by itself, `fatal`).

## Amazon.ca

Not a store scan: Amazon has one price for the whole country, so the file has one "store" (Amazon.ca) and the page has no store filters.
Criteria (owner, 2026-11-21): name-brand items anywhere on Amazon.ca (not only its sale list) that are 50% off or more of a list price of $100 or more,
coupons counted, in furniture, outdoor & recreation, camping, hunting, farm equipment (plus electronics, tools and sports from the
sale list). Amazon search has no "% off" filter, so there are two scans, both run from one signed-OUT amazon.ca tab (never sign in):

1. Open https://www.amazon.ca/gp/goldbox, paste `refresh/keepalive.js` (check `window.__keepState` is `open`).
2. Sale list (about 30 s; Electronics, Sports & Outdoors, Tools & Home Improvement, Home & Kitchen, Patio Lawn & Garden): paste `refresh/amazon_scan.js`, poll `window.__AMZ` until `finished`, then
   `window.__amzDownload(window.__amzExport(), 'amazon-sale-' + new Date().toISOString().slice(0,16).replace(/[:T]/g,'-') + '.json')`.
   Check `errs` is empty and every `perDept` is under 480 (Amazon caps a query at 500). If the page was renamed after the sale, set
   `window.__AMZ_PAGE_TYPE` to the new `rankingContext.pageTypeId` first; 0 items with no errors means it is stale.
3. Search scan (about 30-40 min, 380 search pages, one at a time, 800 ms pause): paste `refresh/amazon_wide_scan.js`, poll `window.__AW`
   (`q`, `done` of `total`, `errs`, `aborted`, `finished`). Then
   `window.__awDownload(window.__awItems, 'amazon-wide-' + new Date().toISOString().slice(0,16).replace(/[:T]/g,'-') + '.json')`.
   A CAPTCHA, 403, 429 or 503 stops the scan (`aborted`): do not work around it; report and push nothing.
   (If Chrome stops saving a later download from the same tab, copy the JSON into `localStorage` and download it from a second amazon.ca tab; delete the key after.)
4. Stage both files from Downloads, then
   `python3 -I refresh/amazon_merge.py <wide.json> <raw.json> <sale.json>` and `python3 -I refresh/build_data.py <raw.json> data/amazon/deals.json am`.
5. Checks: items >= 10, dropped.bad_url == 0, with_image >= 90% of items. Commit only `data/amazon/deals.json` and push to `main`.

"Name brand" = one of the first five words of the title is a brand from the `BRANDS` list at the top of `amazon_wide_scan.js` (the one list, used by
the merge for both scans; "...compatible with Husqvarna" accessories do not count). Add brands there. The merge also drops any item priced under 20% of
its list price (over 80% off), which on 2026-11-21 was always a made-up reference price (a $43 organizer "listed" at $4,299). Coupons: a card that already shows "You pay $X ... coupon applied" uses X; "Save N%" or "Save $N" coupons (clip on the
product page) are subtracted from the price; the page says which. The "Was" price is Amazon's reference price and can be inflated; the page says so.
Coverage is the searches in `Q`, not every Amazon product; most 50%-off search results turned out to be rare (about 1 in 400 cards in a pilot).

Added 2026-11-21 (owner: lower the floor to $100 and add hunting gear): the list-price floor is $100 or more in both scans, and `amazon_wide_scan.js` now
has 71 extra hunting queries (clothing, blinds, stands, calls, optics, shooting accessories) plus more hunting brands. To run only those, set
`window.__AW_ONLY_EXTRA = true` before pasting the script (about 15 min); concatenate its `window.__awItems` with the main run's before merging.
The merge picks the brand that starts earliest in the first five words, tags clearly-hunting titles with the Hunting category, uses the link text when a
search card's heading is only the brand, and has a small `EXCLUDE` list for items checked by hand (search-card list price belonged to another variant).

Added 2026-11-23 (owner: large appliances, industrial sinks, cabinets and related products): `amazon_wide_scan.js` has two more query groups, `EXTRA4[10]` (about 55 large-appliance
searches: refrigerators, freezers, washers and dryers, dishwashers, ranges, cooktops, ovens, hoods, air conditioners, dehumidifiers, water heaters) and `EXTRA4[11]` (about 50 sink, faucet,
commercial kitchen, vanity, cabinet, workbench and countertop searches), plus about 50 appliance and kitchen/bath brands. They are categories "Large Appliances" and "Kitchen, Bath & Cabinets"
(`CATS` in `amazon_merge.py`; the indices must match the `Q` keys). The full run is now 728 pages (about 35 min). To run only the new groups set `window.__AW_ONLY_EXTRA4 = true`.
The merge now drops cards whose link has no product name (sponsored cards, whose titles are often just a brand), so `dropped.bad_url` stays 0. First run: only 6 items qualified in the new groups, which is normal, since 50% off at $100+ is rare for appliances.

Added 2026-11-24 (owner: kitchen appliances, outdoor power equipment, snow removal and tools): `EXTRA5` has four more query groups, keys 12 to 15: small kitchen appliances (coffee, air fryers, blenders, cookware, about 58 searches),
outdoor power equipment (mowers, trimmers, blowers, chainsaws, generators, about 56), snow removal (blowers, shovels, plows, ice melt, about 35) and power and hand tools (about 85), plus about 60 more brands. Categories
"Kitchen Appliances", "Outdoor Power Equipment", "Snow Removal" and "Tools" were appended to `CATS` in `amazon_merge.py` (indices 12 to 15). The full run is now 1198 search pages (about 55 min, so allow
for it) plus the 22-page sale list. To run only the new groups set `window.__AW_ONLY_EXTRA5 = true`. First run: 26 kitchen, 3 outdoor power, 7 tool and 0 snow-removal items qualified; 50% off on snow gear is rare in late November.

Added 2026-11-24 (owner: name-brand clothes and name-brand shoes/boots): `EXTRA6` has two more query groups, key 16 (clothing: jackets, parkas, bibs, base layers, jeans, gloves, plus Canada Goose, North Face, Carhartt,
Patagonia, Levi's and similar, about 70 searches) and key 17 (shoes and boots: running, hiking, winter, work, dress, plus Sorel, Merrell, Keen, Timberland, Blundstone, Hoka and similar, about 70), and about 70 clothing and footwear
brands. Categories "Clothing & Accessories" and "Shoes & Boots" are `CATS` 16 and 17 in `amazon_merge.py`. `amazon_scan.js` also reads the deals list's Clothing, Shoes & Accessories department, as its eight sub-departments
(the whole department returned 500 products, Amazon's cap per query); the merge puts footwear titles in Shoes & Boots and drops perfume (that department carries it). To run only the new search groups set
`window.__AW_ONLY_EXTRA6 = true` (about 12 min). The full search run is now about 1474 pages (about 65 min); on 2026-11-24 the new groups were run alone and merged with the same day's other groups.
`__awItems` of two runs can be concatenated (union the `cats` of a repeated ASIN) before merging. The $100 list-price floor applies, so cheaper clothing never shows: 58 clothing and 85 footwear items qualified.

Added 2026-11-24 (owner: automotive, home, garden, pets, health and beauty): `EXTRA7` has five more query groups, about 280 searches. Keys 8 and 9 are home (bedding, rugs, lighting, vacuums, air purifiers, smart home) and garden
(raised beds, hoses, sheds, patio, pool); they use the existing "Home & Kitchen" and "Patio, Lawn & Garden" categories so there are no duplicate categories. Keys 18, 19 and 20 are the new categories Automotive, Pets and
Health & Beauty (`CATS` 18 to 20 in `amazon_merge.py`). `amazon_scan.js` now also reads the deals list departments Automotive, Pet Supplies, Beauty & Personal Care and Health & Personal Care (each well under the 500 cap on 2026-11-24:
23, 19, 57 and 36). Because a search such as "dog fence" returns security cameras, the merge removes Automotive, Pets or Health & Beauty from a search-only item whose title does not look like that category when the item has another
category (`REL_RE`); perfume that turns up in the clothing department or clothing searches is filed under Health & Beauty. To run only these groups set `window.__AW_ONLY_EXTRA7 = true` (about 20 min). The full search run is now
about 2030 pages (about 90 min). Pasting a trimmed script with only the new groups is fine when merging with earlier same-day runs (the merge ignores the scan's own brand field).

Added 2026-11-24 (owner: food and candy): `EXTRA8` has two more query groups, about 160 searches. Key 21 is food (emergency and freeze-dried food, coffee, tea, nuts, snacks, pantry, gift baskets, baby formula) and key 22 is candy
(chocolate, gummies, advent calendars, gift boxes, major candy brands); they are `CATS` 21 and 22 ("Food & Grocery", "Candy & Chocolate") in `amazon_merge.py`, and a food item whose title is clearly candy or chocolate (`CANDY_RE`) is moved to
Candy & Chocolate in both the search and sale-list paths. `amazon_scan.js` also reads the deals list's Grocery & Gourmet Food department (6967215011). To run only these groups set `window.__AW_ONLY_EXTRA8 = true` (about 6 min).
The full search run is now about 2350 pages (about 105 min). The $100 list-price floor still applies, so almost no groceries qualify: after the per-unit-price fix below the first full run found 1 food and 0 candy items (the earlier 43 and 10 were per-unit prices read as list prices).

Fix 2026-11-24 (owner: show real sales, not price per amount): search cards show a per-unit price ("$351.00/100 ml") in the same `.a-price.a-text-price` markup as the struck-through list price, and `amazon_wide_scan.js` was reading
the first one, so items sold by weight, volume or count could show a fake list price (24 cans of soup "listed" at $770). The list price is now read only from `.a-price.a-text-price[data-a-strike="true"]` (the "List:" or "Was:" price).
Every search-sourced item must be re-scanned with the fixed script (a full run, split over two tabs with `window.__KEYS = [0,1,2,3,4,8,9,10,11,12,13]` and `[14,15,16,17,18,19,20,21,22]`, took 40 minutes on 2026-11-24; the script text can be stored once in `localStorage` and run with `(0, eval)(localStorage.__awsrc)` in each tab); the sale-list items come from Amazon's deals API (`basisPrice`) and are not affected.

Scan resilience (2026-11-24): `amazon_wide_scan.js` checkpoints to `localStorage` (`__awck_<keys>`) after every page and saves the final list as `__awck_<keys>_final`. Chrome sometimes drops the extension's tab group mid-scan (about 25 min in); open a fresh amazon.ca tab, set `window.__KEYS` to the same keys and run the stored script again: it resumes from the checkpoint. Delete the `__awck_*` keys when a run is finished so the next run starts clean. With the $1 floor a full run is ~1,160 + ~1,190 pages (~40 min on two tabs) and yields ~1,500 items.

Floor lowered 2026-11-24 (owner: "make the floor start at 1 dollar for all categories"): the $100 list-price minimum is gone. `MIN_LIST` is 1 in `amazon_scan.js` and `amazon_wide_scan.js`, so any item that is 50% off or more
of its list price qualifies (the 80% sanity cap in `amazon_merge.py` and the stricter 65% cap for Food and Candy still apply). The page copy no longer says "$100 or more".

Any brand (owner, 2026-11-21: "any deals 50% off or higher"): set `window.__AW_ANY = true` before pasting `amazon_wide_scan.js` (the 522-page run, about 25 min) and
merge with `python3 -I refresh/amazon_merge.py --any ...`. Unbranded items get a blank brand; the page's Brands filter ("All brands" / "Name brands only")
separates them. Unbranded list prices are the least reliable (many "Smart Watch" style listings show a made-up list price just under the 80% cap).

## Home Depot (all Canadian stores)

Home Depot Canada charges the same price at every store, so the store-level difference is which stores have the item in stock. The page covers all 182 stores in every province (Province filter; the "Online" pseudo-store 7274 is left out by both scripts).

Sales at 50% off or more (about 20 minutes):
1. Open any homedepot.ca page in Chrome (no sign-in needed), paste `refresh/keepalive.js`, then paste `refresh/hd_scan.js`.
2. It pages the sale filters at one base store (Aurora), keeps items 50% or more off, checks price and stock for each at all 182 stores, then reads links, photos and categories. Poll `window.__hd.state` until it is `done` (`error` shows `window.__hd.err`; it stops on any non-200 answer, so do not retry in a loop).
3. Download `window.__raw` as a file (`hd-raw-<date>.json`), stage it, then `python3 -I refresh/build_data.py <raw.json> data/home-depot/deals.json hd`.

Clearance (about 15-20 minutes): badge CLR, search filter `xmv`. homedepot.ca shows no regular price for it, so its discount is unknown; the page lists it as "Clearance" with price and stock only and hides it when the minimum discount is raised above 50%.
4. In the same tab paste `refresh/hd_clearance_scan.js` (three workers over store ranges), poll `window.__cl.state` until `done` (`error`: see `window.__cl.errs`, push nothing for clearance). Download `window.__rawc` as `hd-clear-<date>.json`, stage it, then `python3 -I refresh/build_data.py <raw.json> data/home-depot/clearance.json hdc` and `python3 -I refresh/hd_dedupe.py` (drops clearance items already listed as sales).
5. Checks: sales items >= 40 and `dropped.bad_url == 0`; clearance items >= 20 and `__cl.stats.stores` equals `of`. Commit `data/home-depot/deals.json` and `data/home-depot/clearance.json` together (or just the sales file if clearance failed its checks).

Limits: items on sale only at stores other than the base store are not seen. Regular prices on other sites (homedepot.com in USD) were tried for clearance and are not a reliable base price, so clearance has no percentage.

## New-deal tracking

`build_data.py` keeps each item's first-seen date (row index 9, `YYYY-MM-DD`) by reading the file it is about to overwrite, so always build straight into `data/<retailer>/deals.json` (never a temp path, or every item loses its date and nothing shows as new). Items missing from the previous file get today's date; items from before tracking stay unknown (empty) until the next day. The site's "Show" filter and the search page's "New" badge use that date against each file's `generated` day.

## Bass Pro Shops Canada (basspro.ca)

One online price for the whole site (store 0 in the data), plus a stock list for each of the four Ontario stores: Barrie (code S506), Vaughan (S24), Niagara-on-the-Lake (S82) and Ottawa (S509). basspro.ca's own "Available in Store" filter (`#f-retailstoreinventory=<code>`) works for any store code, so the scan never changes the selected store (about 25 minutes). If Bass Pro opens or renames a store, add its code, name, address and coordinates to `STORES` in `bp_scan.js` and `bp_build.py`.

1. Open https://www.basspro.ca/l/bargain-cave-sale-and-clearance-shop-all in a new tab, signed out. Do not change the selected store. If a cookie banner shows, choose the most private option.
2. Paste `refresh/bp_scan.js` (returns "started"), then `refresh/keepalive.js` and check `window.__keepState` is "open".
3. Poll with `JSON.stringify({phase:__B.phase,page:__B.page,total:__B.total,items:Object.keys(__B.items).length,stores:__B.storeDone,cats:__B.catDone,errs:__B.errs.length,finished:__B.finished})`.
   It pages through the site's own Sale list (108 products per page, about 41 pages), then each store's "Available in Store" list (about 20 pages each, `stores` in the poll), then once per top Category (to label products), about 1.5 s between pages.
   If errs keeps growing or the site shows a challenge page, stop and report; do not work around it.
4. When finished: `window.__download(window.__bpExport(), 'bp-' + new Date().toISOString().slice(0,16).replace(/[:T]/g,'-') + '.json')`.
5. Stage that file from Downloads, run `python3 -I refresh/bp_build.py <raw.json> data/bass-pro/deals.json`. It prints the checks (scanned >= 85% of the list, no scan errors, kept >= 100, images >= 90%, each store's list read in full) and exits 1 if one fails.
6. Commit only `data/bass-pro/deals.json` ("Refresh Bass Pro data YYYY-MM-DD") and push to `main`.

Products that none of the four Ontario stores lists as available are left out (owner, 2026-12-09: "Remove items from bass proshops that have no stock"): `bp_build.py` drops them and prints `no_ontario_stock`. On 2026-12-09 that was 243 of 566, leaving 323.

## The Brick (thebrick.com)

The Brick prices online by "zone", not by store, and every Ontario store belongs to one zone. `refresh/brick_stores.json` lists the 58 Ontario stores with their zone (ZBA, ZBC, ZBO, ZCA, ZFA, ZFF, ZBW); `brick_build.py` gives each store its zone's price, so the page can show what each store's area pays. Product pages and the scan read public JSON from the site, so no store has to be selected (about 30,000 products).

1. Open any page on https://www.thebrick.com (for example /collections/last-chance) in a new tab, signed out. Do not change the postal code. If a cookie banner shows, choose the most private option.
2. Paste `refresh/brick_scan.js` (returns "started"), then `refresh/keepalive.js` and check `window.__keepState` is "open".
3. Poll with `JSON.stringify({phase:__K.phase,cur:__K.cur,pages:__K.pages,seen:__K.seen,keep:Object.keys(__K.items).length,errs:__K.errs.length,fin:__K.fin})`.
   It reads every category feed (`/collections/<handle>/products.json`, 250 products a page) plus the `all` and `last-chance` collections. If `errs` keeps growing or a challenge page shows, stop and report; do not work around it.
4. When `fin` is true: `window.__download(window.__brickExport(), 'brick-' + new Date().toISOString().slice(0,16).replace(/[:T]/g,'-') + '.json')`.
5. Stage that file from Downloads and run `python3 -I refresh/brick_build.py <raw.json> data/brick/deals.json refresh/brick_stores.json`. Checks: scanned at least 25,000 products, no scan errors, kept at least 100, images at least 90%, every store's zone was in the scan. Exit status 1 if one fails.
6. Commit only `data/brick/deals.json` ("Refresh The Brick data YYYY-MM-DD") and push to `main`.

Store list check: the zone map was made on 2026-11-26 by entering each store's postal code in the site header and reading the zone from the cart. Re-check it if The Brick opens or closes stores. Hamilton East was not tested. Prices are online prices; in-store prices may differ, and the page says so.

## Leon's (leons.ca)

Leon's prices online by "zone", like The Brick (the two share a platform), and every Ontario store belongs to one zone. `refresh/leons_stores.json` lists the 44 Ontario stores with their zone (ZOA, ZOB, ZOC, ZOW, 169, and single-store zones such as FCH), address and map position; `leons_build.py` gives each store its zone's price, so the page can show what each store's area pays and Search all can filter by distance. The scan reads the public product feed (`/collections/all/products.json`, 250 products a page, about 4 MB a page, about 18,600 products), so no store has to be selected.

1. Open any page on https://www.leons.ca (for example /collections/clearance) in a new tab, signed out. Do not change the store or postal code. If a cookie banner shows, choose the most private option.
2. Paste `refresh/leons_scan.js` (returns "started"), then `refresh/keepalive.js` and check `window.__keepState` is "open".
3. Poll with `JSON.stringify({phase:__L.phase,cur:__L.cur,pages:__L.pages,seen:__L.seen,keep:Object.keys(__L.items).length,errs:__L.errs.length,fin:__L.fin})` (about 10-15 minutes: the whole catalogue, then the clearance collection).
   If `errs` keeps growing or a challenge page shows, stop and report; do not work around it.
4. When `fin` is true: `window.__download(window.__leonsExport(), 'leons-' + new Date().toISOString().slice(0,16).replace(/[:T]/g,'-') + '.json')`.
5. Stage that file from Downloads and run `python3 -I refresh/leons_build.py <raw.json> data/leons/deals.json refresh/leons_stores.json`. Checks: scanned at least 15,000 products, no scan errors, kept at least 100, images at least 90%, every store's zone was in the scan, "Other" category under 15%. Exit status 1 if one fails. Stock: clearance items carry `clearance-store:<code>` tags naming the stores that hold them (the scan keeps them in `cs`, and the raw file is flagged `stocktags`); the build lists only those stores for such an item and drops an item no Ontario store holds (about half of the 45%+ candidates on 2026-12-18). Leon's feed has no "discontinued" flag, so a discontinued item stays while any store still lists stock. Items without these tags (regular stock) are kept on the rule above, as Leon's shows no per-store stock for them.
6. Commit only `data/leons/deals.json` ("Refresh Leon's data YYYY-MM-DD") and push to `main`.

Store list check: the zone map was made on 2026-11-30 by entering each store's postal code in the site header and reading the zone and store the site picked (the site reloads after each change). Kingston's postal code resolves to the Scarborough store and ZOA zone on the site, so Kingston uses ZOA; the Etobicoke and Oakville stores have Mississauga addresses. Re-check the list if Leon's opens or closes stores (the stores page is /pages/store-listings). Prices are online prices; in-store prices may differ, and the page says so.

## Home page: best deals today

The strip on the home page reads `data/featured.json`, which `tools/build_featured.py` builds from every live retailer's `data/<id>/deals.json` (10 deals, one per store first: 55% to 90% off, regular price $40 or more, a photo, and stock at the featured store where the retailer reports it; ranked by dollars saved). Run it as the last step of the daily refresh, after the retailer files are updated:

    python3 -I tools/build_featured.py .

Commit only `data/featured.json` ("Refresh best deals YYYY-MM-DD") and push to `main`. The page shows nothing wrong if the file is a day old; if it cannot load, the strip hides itself.
