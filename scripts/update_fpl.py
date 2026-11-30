#!/usr/bin/env python3
"""
Magic Meds Rx — Annual Federal Poverty Level (FPL) Updater
Updates data/fpl.json in one command; every manufacturer income table,
FPL calculator, and Welvista/RxOutreach threshold updates automatically site-wide.

Usage:
    python3 scripts/update_fpl.py --year 2027 --base 16500 --inc 5900
"""
import argparse, json, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FPL_PATH = os.path.join(ROOT, "data/fpl.json")

def main():
    ap = argparse.ArgumentParser(description="Update annual HHS FPL thresholds in data/fpl.json")
    ap.add_argument("--year", type=int, required=True, help="FPL guideline year (e.g. 2027)")
    ap.add_argument("--base", type=int, required=True, help="100% FPL for household of 1 (e.g. 15960)")
    ap.add_argument("--inc", type=int, required=True, help="100% FPL increment per additional person (e.g. 5680)")
    args = ap.parse_args()

    data = json.load(open(FPL_PATH))
    data["year"] = args.year
    data["baseHousehold1"] = args.base
    data["perAdditionalPerson"] = args.inc

    with open(FPL_PATH, "w") as f:
        json.dump(data, f, indent=2)
        f.write("\n")

    print(f"Updated data/fpl.json for {args.year}:")
    for pct in (100, 138, 150, 250, 300, 400, 500):
        hh1 = round(args.base * pct / 100)
        hh2 = round((args.base + args.inc) * pct / 100)
        hh4 = round((args.base + 3 * args.inc) * pct / 100)
        print(f"  {pct:3d}% FPL -> HH1: ${hh1:,} | HH2: ${hh2:,} | HH4: ${hh4:,}")

if __name__ == "__main__":
    main()
