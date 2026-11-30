#!/usr/bin/env python3
"""
Magic Meds Rx — Automated Link & PDF Health Checker
Checks all URLs across data/programs.json, data/cards.json, data/resources.json, and map/states.json.
Usage:
    python3 scripts/check_links.py
"""
import json, ssl, urllib.request, urllib.error, os
from concurrent.futures import ThreadPoolExecutor, as_completed

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def collect_urls():
    sources = {}  # url -> list of labels
    def add(url, label):
        if url and isinstance(url, str) and url.startswith(("http://", "https://")):
            sources.setdefault(url, []).append(label)

    # programs.json
    prog = json.load(open(os.path.join(ROOT, "data/programs.json")))
    for p in prog.get("programs", []):
        for a in p.get("applicationLinks", []):
            add(a.get("url"), f"PAP:{p['name']} ({a.get('label','')[:40]})")
        for m in p.get("medications", []):
            if m.get("covered") and m.get("url"):
                add(m["url"], f"MED:{p['name']} - {m['name'][:40]}")

    # cards.json
    cards = json.load(open(os.path.join(ROOT, "data/cards.json")))
    for ft in cards.get("freeTrialCards", {}).get("active", []):
        add(ft.get("url"), f"FreeTrial:{ft['name']}")
    for inh in cards.get("inhalers35", {}).get("items", []):
        add(inh.get("url"), f"$35Inhaler:{inh['name']}")
    for ins in cards.get("uninsuredInsulinCards", []):
        add(ins.get("url"), f"UninsuredInsulin:{ins['manufacturer']}")
    for cat in cards.get("copayCards", {}).get("categories", []):
        for it in cat.get("items", []):
            add(it.get("url"), f"Copay:{it['name']}")

    # resources.json
    res = json.load(open(os.path.join(ROOT, "data/resources.json")))
    for item in res.get("items", []):
        for lk in item.get("links", []):
            add(lk.get("url"), f"Resource:{item['name']}")

    # map/states.json
    states = json.load(open(os.path.join(ROOT, "map/states.json")))
    for st in states:
        for lk in st.get("links", []):
            add(lk.get("link"), f"Medicaid:{st.get('abbr')} ({lk.get('name','')})")

    return sources

ctx = ssl.create_default_context()
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE

def probe(url):
    headers = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36"}
    for method in ("HEAD", "GET"):
        try:
            req = urllib.request.Request(url, method=method, headers=headers)
            with urllib.request.urlopen(req, timeout=10, context=ctx) as resp:
                return resp.status, resp.geturl(), ""
        except urllib.error.HTTPError as e:
            if method == "HEAD" and e.code in (400, 403, 404, 405, 500, 501):
                continue
            return e.code, getattr(e, "url", url), str(e)
        except Exception as e:
            if method == "HEAD":
                continue
            return 0, url, f"{type(e).__name__}: {str(e)[:100]}"
    return 0, url, "Unknown failure"

def main():
    sources = collect_urls()
    print(f"Checking {len(sources)} unique URLs across Magic Meds Rx data files...")
    broken, blocked, ok = [], [], []
    with ThreadPoolExecutor(max_workers=20) as ex:
        futs = {ex.submit(probe, u): u for u in sorted(sources)}
        for f in as_completed(futs):
            u = futs[f]
            status, final_url, err = f.result()
            entry = {"url": u, "status": status, "final_url": final_url, "error": err, "used_in": sources[u][:3]}
            if 200 <= status < 400:
                ok.append(entry)
            elif status in (401, 403, 406, 429):
                blocked.append(entry)
            else:
                broken.append(entry)

    broken.sort(key=lambda x: (x["status"], x["url"]))
    blocked.sort(key=lambda x: x["url"])
    print(f"\nSUMMARY: {len(ok)} OK | {len(broken)} BROKEN (404/5xx/DNS) | {len(blocked)} BOT-BLOCKED (403/429)")
    if broken:
        print("\n=== BROKEN LINKS TO FIX ===")
        for b in broken:
            print(f"  [{b['status']}] {b['url']}\n       Used in: {', '.join(b['used_in'])}")
    if blocked:
        print(f"\n=== BOT-BLOCKED / MANUAL SPOT-CHECK ({len(blocked)}) ===")
        for b in blocked[:20]:
            print(f"  [{b['status']}] {b['url']} ({b['used_in'][0]})")

if __name__ == "__main__":
    main()
