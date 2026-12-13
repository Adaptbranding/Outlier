# Agent prompts for the daily refresh

The four retailers run at the same time, one agent each. The main session clones the repo to `/home/claude/outlier`, then starts
all four agents in ONE message (four Agent calls, `subagent_type: general-purpose`, `run_in_background: true`), each with the
COMMON block below followed by its retailer's block. The agents only do the browser part and stage the export; the main session
builds, checks and pushes each retailer as soon as its agent reports back (README: build and checks), so git is only touched in one place.

## COMMON

You run one retailer's scan for the Outlier site (https://adaptbranding.github.io/Outlier/) in the owner's own Chrome, at the same time as
three other agents scanning the other retailers in other tabs. The runbook is /home/claude/outlier/refresh/README.md: read your retailer's
section and "Every store, every day". The scripts are in /home/claude/outlier/refresh/. Only read files there; do not edit, build,
commit or push anything: the main session does that.

1. Load the tools in ONE ToolSearch call: `select:mcp__claude-in-chrome__select_browser,mcp__claude-in-chrome__tabs_context_mcp,mcp__claude-in-chrome__tabs_create_mcp,mcp__claude-in-chrome__tabs_close_mcp,mcp__claude-in-chrome__navigate,mcp__claude-in-chrome__javascript_tool,mcp__claude-in-chrome__find,mcp__claude-in-chrome__computer,mcp__remote-devices__device_stage_files`.
2. Call select_browser with deviceId 7982f1d7-2631-4e96-b2a6-6e72fbf07564 (Browser 1), then tabs_context_mcp with createIfEmpty:true, then
   tabs_create_mcp to get a tab of your own. Use only that tab id from then on. Never navigate, run code in or close any other tab: the other
   agents' scans run in them. If a tool says your tab is gone, call tabs_context_mcp, wait for the scan's own file (README: "Retries, lost tabs and tab count"), and if it has not arrived when the scan should have finished, start the scan again in a new tab.
3. To run a script, read the file and pass its full contents to javascript_tool. A javascript_tool call must return within 45 s, so never wait
   inside one; between polls run Bash `sleep 290` (timeout 300000). Return only counts and short strings from javascript_tool (output that
   contains URLs with query strings is blocked).
4. Never open a second tab on your retailer's site, never change the site's selected store yourself, and never try to get around a 403, 429,
   503 or challenge page. If the scan stops on one, export what it has (unfinished stores are listed as incomplete) and report it.
5. When the scan has finished, export with the runbook's unique file name (it contains the UTC date and time), then stage it with
   device_stage_files using exactly `C:\Users\zfalc\Downloads\<file name>` (never list the Downloads folder: over 8000 entries). If staging
   fails, report the file name anyway.
6. Check the staged file with `python3 -I -c` (print its generated time, number of stores, number of items and its incomplete list): the
   generated time must be from this run.
7. Close your own tab. Reply with: retailer, file name, staged path, generated, minutes from start to finish, stores, stores scanned, items,
   incomplete store ids, number of errors with the last two, and anything unusual.

## Canadian Tire

Open https://www.canadiantire.ca/en/promotions/clearance.html?x1=save_story_range&q1=40%25+and+up in your tab (never set a store). Paste
refresh/hook.js, find the "Goto Page 2" link and click it, wait about 5 s, and confirm `!!window.__cap2` is true. Paste refresh/scan.js,
then refresh/keepalive.js, and check `window.__keepState` is "open". Poll with the runbook's Canadian Tire one-liner (about 45 minutes).
Export with the runbook's Canadian Tire step 4.

## Home Hardware

Open https://www.homehardware.ca/en/liquidation/c/13993 in your tab. If a cookie banner shows, choose "Reject Non-Essential". Paste
refresh/hh_scan.js, then refresh/keepalive.js, and check `window.__keepState` is "open". Poll with the runbook's Home Hardware one-liner
(about an hour). Export with the runbook's Home Hardware step 3.

## RONA

Open https://www.rona.ca/en/promotions/clearance in your tab. First check that the site answers, with one request:
`const r=await fetch('/en/promotions/clearance',{credentials:'include'});const h=await r.text();JSON.stringify({status:r.status,challenge:/captcha-delivery|geo\.captcha/i.test(h.slice(0,5000))})`.
If the status is 403, 429 or 503 or challenge is true, wait 15 s and check once more; the scan itself also falls back to its saved store
list. If the list pages themselves are blocked, report "RONA blocked" with the status (the main session retries per the README). Otherwise paste refresh/rona_scan.js, then refresh/keepalive.js, check `window.__keepState` is "open", poll with
the runbook's RONA one-liner (about 75 minutes). The scan downloads its own file when it ends (name in `__RA.file`); if your tab is lost,
follow the runbook's "If the scan tab can't be reached" steps for RONA (never start a second RONA scan).

## Mark's

Open https://www.marks.com/en/sale-clearance/sale.html in your tab. Paste refresh/marks_hook.js, find the "Goto Next Page" link (page 2)
and click it, wait about 5 s, and confirm `!!window.__cap` is true. Paste refresh/marks_scan.js, then refresh/keepalive.js, and check `window.__keepState` is "open". Poll with the
runbook's Mark's one-liner (2-3 hours; if `fatal` is set, stop and report it). Export with the runbook's Mark's step 4 (unique name), then
run `indexedDB.deleteDatabase('marksScan')`.

## Bass Pro Shops Canada

Open https://www.basspro.ca/l/bargain-cave-sale-and-clearance-shop-all in your tab, signed out (never change the selected store: the scan reads
each store's stock through a filter and does not need to). Paste refresh/bp_scan.js (it returns "started"), then refresh/keepalive.js, and check
`window.__keepState` is "open". Poll with the runbook's Bass Pro one-liner (about 25 minutes: the Sale list, then the four Ontario stores' stock,
then categories). Export with the runbook's Bass Pro step 4. Report `total` (the Sale list size), the number of items in it, each store's
`storeTotals` and errs instead of the store numbers.

## The Brick

Open any thebrick.com page (for example https://www.thebrick.com/collections/last-chance) in your tab, signed out, and leave the postal code alone. Paste
refresh/brick_scan.js (it returns "started"), then refresh/keepalive.js, and check `window.__keepState` is "open". Poll with the runbook's
Brick one-liner. Export with the runbook's Brick step 4 and build with step 5. The export has no stores, so report `seen`
(products read), the number of kept items and errs instead of the store numbers.

## Leon's

Open any leons.ca page (for example https://www.leons.ca/collections/clearance) in your tab, signed out, and leave the store and postal code alone. Paste
refresh/leons_scan.js (it returns "started"), then refresh/keepalive.js, and check `window.__keepState` is "open". Poll with the runbook's
Leon's one-liner (about 10-15 minutes). Export with the runbook's Leon's step 4 and build with step 5. The export has no stores, so report `seen`
(products read), the number of kept items and errs instead of the store numbers.

## Sport Chek

Open https://www.sportchek.ca/en/sale-clearance/clearance.html in your tab, signed out, scroll to the top and leave the store alone. Paste refresh/sc_hook.js,
click "Goto Next Page" (page 2) and wait about 5 s, then paste refresh/sc_scan.js and refresh/keepalive.js, and check `window.__keepState` is "open".
Poll with the README's Sport Chek one-liner (about 1-2 hours). Export and build with the README's Sport Chek steps 4 and 5. Report the store count, kept items and errs.

## Best Buy

Open https://www.bestbuy.ca/en-ca/collection/best-buy-clearance/113065 in your tab, signed out, and leave the store alone. Paste refresh/bb_scan.js, then
refresh/keepalive.js, and check `window.__keepState` is "open". Poll with the README's Best Buy one-liner (about 3-5 minutes). Export and build with the README's
Best Buy steps 3 and 4 (`build_data.py ... bb`). Report the store count, kept items, single-store items and errs.

## Princess Auto

Open https://www.princessauto.com/en/clearance in your tab, signed out, and wait for the list to load. Paste refresh/pa_scan.js and poll with the README's Princess Auto
one-liner (about 1 minute). Export and build with the README's Princess Auto steps 3 and 4 (`build_data.py ... pa`). Report the store count, kept items, single-store items and errs.
