#!/usr/bin/env python3
"""
Magic Meds Rx — CMS CY 2027 Medicare Part D & MA-PD Plan Comparison Builder
Builds data/medicare_2027.json directly from CMS's official Monthly Prescription Drug Plan
Formulary & Pharmacy Network PUF for Florida PDPs and Sarasota (34239) + Manatee (34209)
non-SNP Medicare Advantage (MA-PD) PPO & HMO plans.

Re-run annually (every October for next plan year, or Jan 20 when CMS drops the Q1 Pricing PUF).
"""
import glob, os, json, re

CMS_DIR = "/tmp/cms_2027"
OUT_PATH = "/home/kyle/Projects/magicmedsrx-website/data/medicare_2027.json"

TARGET_RXCUI = {
    "1364447": "eliquis",
    "1545664": "jardiance",
    "1545668": "jardiance",
    "1232088": "xarelto",
    "1232084": "xarelto",
    "1651275": "stiolto",
    "1790644": "bevespi",
    "2387331": "breztri",
    "1487528": "anoro",
    "1945048": "trelegy",
    "2395775": "trelegy",
}

DRUG_META = [
    {"key": "eliquis", "label": "Eliquis", "detail": "5 mg (60 tabs)", "mfp2027": True, "base30": 255.43, "basis": "2027 CMS MFP ($255.43 / 60 tabs)"},
    {"key": "jardiance", "label": "Jardiance", "detail": "10/25 mg (30 tabs)", "mfp2027": True, "base30": 209.33, "basis": "2027 CMS MFP ($209.33 / 30 tabs)"},
    {"key": "xarelto", "label": "Xarelto", "detail": "15/20 mg (30 tabs)", "mfp2027": False, "base30": 639.45, "basis": "Deselected Jan 1, 2027 — live Medicare.gov 34239 retail ~$635–$644 (CVS/Walgreens)"},
    {"key": "stiolto", "label": "Stiolto Respimat", "detail": "1 inhaler", "mfp2027": False, "base30": 465.74, "basis": "CMS Q3 2026 median negotiated 30-day price (~$466)"},
    {"key": "bevespi", "label": "Bevespi Aerosphere", "detail": "1 inhaler", "mfp2027": False, "base30": 435.91, "basis": "CMS Q3 2026 median negotiated 30-day price (~$436)"},
    {"key": "breztri", "label": "Breztri Aerosphere", "detail": "1 inhaler", "mfp2027": False, "base30": 657.93, "basis": "CMS Q3 2026 median negotiated 30-day price (~$658)"},
    {"key": "anoro", "label": "Anoro Ellipta", "detail": "1 inhaler", "mfp2027": False, "base30": 476.05, "basis": "CMS Q3 2026 median negotiated 30-day price (~$476; 2028 MFP $130)"},
    {"key": "trelegy", "label": "Trelegy Ellipta", "detail": "1 inhaler", "mfp2027": True, "base30": 175.00, "basis": "2027 CMS MFP ($175.00 / 30 days)"},
]
DRUG_BY_KEY = {d["key"]: d for d in DRUG_META}

SARASOTA = "10570"
MANATEE = "10400"
FL_PDP = "11"
FL_MA = "09"

def detect_plan_subtype(name, cid):
    n = name.upper()
    if cid.startswith("S"):
        return "PDP"
    if "REGIONAL PPO" in n or cid.startswith("R"):
        return "Regional PPO"
    if "PPO" in n:
        return "PPO"
    if "HMO-POS" in n or "HMO POS" in n:
        return "HMO-POS"
    if "HMO" in n:
        return "HMO"
    return "MA-PD"

def medicare_gov_url(cid, pid, seg, is_ma=False, counties=None):
    ptype = "PLAN_TYPE_MAPD" if is_ma else "PLAN_TYPE_PDP"
    # Default to Sarasota County (FIPS 12115, ZIP 34239); use Manatee (FIPS 12081, ZIP 34209) if Manatee-only
    if counties and "34239" not in counties and "34209" in counties:
        fips, zcode = "12081", "34209"
    else:
        fips, zcode = "12115", "34239"
    return f"https://www.medicare.gov/plan-compare/#/plan-details/2027-{cid}-{pid}-{int(seg)}?plan_type={ptype}&fips={fips}&zip={zcode}&lang=en&year=2027&page=1"

def main():
    plan_file = glob.glob(os.path.join(CMS_DIR, "plan information*"))[0]
    form_file = glob.glob(os.path.join(CMS_DIR, "basic drugs formulary*"))[0]
    cost_file = glob.glob(os.path.join(CMS_DIR, "beneficiary cost*"))[0]

    pdp_plans = {}
    ma_plans = {}

    with open(plan_file, encoding="latin-1") as f:
        hdr = f.readline().strip().split("|")
        for line in f:
            r = dict(zip(hdr, line.strip().split("|")))
            if r.get("PLAN_SUPPRESSED_YN") == "Y":
                continue
            cid, pid, seg = r["CONTRACT_ID"], r["PLAN_ID"], r["SEGMENT_ID"]
            key = f"{cid}-{pid}-{seg}"
            snp = r.get("SNP", "0").strip()
            if cid.startswith("S") and r.get("PDP_REGION_CODE") == FL_PDP:
                pdp_plans[key] = r
            elif (cid.startswith("H") or cid.startswith("R")) and snp in ("0", ""):
                # Exclude any stray SNP names just in case
                if any(tag in r["PLAN_NAME"].upper() for tag in ("D-SNP", "C-SNP", "I-SNP", "SNP")):
                    continue
                c_code = r.get("COUNTY_CODE")
                is_s = (c_code == SARASOTA) or (cid.startswith("R") and r.get("MA_REGION_CODE") == FL_MA)
                is_m = (c_code == MANATEE) or (cid.startswith("R") and r.get("MA_REGION_CODE") == FL_MA)
                if is_s or is_m:
                    if key not in ma_plans:
                        ma_plans[key] = dict(r)
                        ma_plans[key]["counties"] = set()
                    if is_s:
                        ma_plans[key]["counties"].add("34239")
                    if is_m:
                        ma_plans[key]["counties"].add("34209")

    all_plan_keys = set(pdp_plans) | set(ma_plans)
    needed_forms = {r["FORMULARY_ID"] for r in list(pdp_plans.values()) + list(ma_plans.values())}

    form_drugs = {}
    with open(form_file, encoding="latin-1") as f:
        f.readline()
        for line in f:
            parts = line.strip().split("|")
            if len(parts) < 12 or parts[0] not in needed_forms:
                continue
            rxcui = parts[3]
            if rxcui in TARGET_RXCUI:
                dk = TARGET_RXCUI[rxcui]
                if (parts[0], dk) not in form_drugs or rxcui in ("1232088", "1545664", "1945048"):
                    form_drugs[(parts[0], dk)] = {
                        "tier": int(parts[5]),
                        "ql": parts[6] == "Y",
                        "pa": parts[9] == "Y",
                        "st": parts[10] == "Y",
                        "selected": parts[11] == "Y",
                    }

    tier_costs = {}
    ded_exempt = {}
    with open(cost_file, encoding="latin-1") as f:
        hdr = f.readline().strip().split("|")
        for line in f:
            r = dict(zip(hdr, line.strip().split("|")))
            key = f"{r['CONTRACT_ID']}-{r['PLAN_ID']}-{r['SEGMENT_ID']}"
            if key not in all_plan_keys:
                continue
            if r.get("COVERAGE_LEVEL") == "1" and r.get("DAYS_SUPPLY") == "1":
                t = int(r["TIER"])
                if r.get("DED_APPLIES_YN") == "N":
                    ded_exempt.setdefault(key, set()).add(t)
                ct = int(r.get("COST_TYPE_PREF") or 0)
                amt = float(r.get("COST_AMT_PREF") or 0)
                pref_used = True
                if ct == 0:
                    ct = int(r.get("COST_TYPE_NONPREF") or 0)
                    amt = float(r.get("COST_AMT_NONPREF") or 0)
                    pref_used = False
                tier_costs[(key, t)] = {
                    "type": ct,
                    "amt": amt,
                    "pref": pref_used,
                    "dedApplies": r.get("DED_APPLIES_YN") == "Y",
                }

    def build_plan_entry(key, p, is_ma=False):
        cid, pid, seg = p["CONTRACT_ID"], p["PLAN_ID"], p["SEGMENT_ID"]
        fid = p["FORMULARY_ID"]
        exempt = sorted(ded_exempt.get(key, set()))
        drugs_out = {}
        for dm in DRUG_META:
            dk = dm["key"]
            fd = form_drugs.get((fid, dk))
            if not fd:
                drugs_out[dk] = {"covered": False}
                continue
            tc = tier_costs.get((key, fd["tier"]), {"type": 0, "amt": 0, "dedApplies": True})
            ct, amt = tc["type"], tc["amt"]
            entry = {
                "covered": True,
                "tier": fd["tier"],
                "pa": fd["pa"],
                "st": fd["st"],
                "ql": fd["ql"],
                "dedApplies": tc.get("dedApplies", True),
            }
            if ct == 1:
                # Exact flat dollar copay!
                entry["costType"] = "copay"
                entry["copay"] = round(amt, 2)
                entry["estDollar"] = round(amt, 2)
                entry["display"] = f"${amt:.0f}" if amt == int(amt) else f"${amt:.2f}"
            elif ct == 2:
                pct = amt * 100.0 if amt <= 1.0 else amt
                est = round(dm["base30"] * (pct / 100.0), 2)
                entry["costType"] = "coins"
                entry["pct"] = round(pct, 1)
                entry["estDollar"] = est
                entry["isEstimate"] = True
                entry["display"] = f"~${est:.0f}"
                entry["ruleText"] = f"{pct:.0f}% (T{fd['tier']})"
            else:
                entry["costType"] = "other"
                entry["display"] = f"Tier {fd['tier']}"
            drugs_out[dk] = entry

        out = {
            "id": f"{cid}-{pid}-{int(seg)}",
            "name": p["PLAN_NAME"],
            "carrier": p["CONTRACT_NAME"],
            "subtype": detect_plan_subtype(p["PLAN_NAME"], cid),
            "premium": round(float(p["PREMIUM"] or 0), 2),
            "deductible": round(float(p["DEDUCTIBLE"] or 0), 2),
            "dedExemptTiers": exempt,
            "medicareUrl": medicare_gov_url(cid, pid, seg, is_ma=is_ma, counties=p.get("counties")),
            "drugs": drugs_out,
        }
        if is_ma:
            out["counties"] = sorted(p["counties"])
        return out

    pdps = [build_plan_entry(k, v, False) for k, v in pdp_plans.items()]
    pdps.sort(key=lambda x: (x["premium"], x["name"]))

    mas = [build_plan_entry(k, v, True) for k, v in ma_plans.items()]
    mas.sort(key=lambda x: (0 if "PPO" in x["subtype"] else 1, x["premium"], x["name"]))

    preferred_pharmacies = [
        {"carrier": "Cigna / HealthSpring", "cvs": True, "publix": True, "walgreens": True, "walmart": True, "mailOrder": "Express Scripts", "allInNetwork": False},
        {"carrier": "Florida Blue", "cvs": False, "publix": False, "walgreens": False, "walmart": False, "mailOrder": "Amazon Pharmacy", "allInNetwork": True},
        {"carrier": "Humana", "cvs": False, "publix": True, "walgreens": False, "walmart": True, "mailOrder": "CenterWell Pharmacy", "allInNetwork": False},
        {"carrier": "Aetna / SilverScript", "cvs": False, "publix": False, "walgreens": False, "walmart": False, "mailOrder": "CVS Caremark", "allInNetwork": True},
        {"carrier": "UnitedHealthcare / AARP", "cvs": False, "publix": True, "walgreens": True, "walmart": True, "mailOrder": "Optum Rx", "allInNetwork": False},
        {"carrier": "Wellcare", "cvs": True, "publix": True, "walgreens": True, "walmart": False, "mailOrder": "Express Scripts", "allInNetwork": False},
    ]

    payload = {
        "contractYear": 2027,
        "cmsDataDate": "2026-11-30",
        "sourceNote": "Generated directly from CMS Official CY 2027 Monthly Prescription Drug Plan Formulary & Beneficiary Cost PUF (2027_20261130). Flat copays are exact 2027 plan amounts. Coinsurance dollar figures (~$) multiply each plan's exact 2027 preferred-retail coinsurance % by the official 2027 CMS Maximum Fair Price (Eliquis $255.43/60ct, Jardiance $209.33/30ct, Trelegy $175/inhaler) or CMS negotiated 30-day pricing (non-MFP inhalers & post-MFP Xarelto ~$600 est.). Always confirm exact pharmacy-specific pricing via the Medicare.gov plan link.",
        "zips": {"34239": "Sarasota County, FL", "34209": "Manatee County, FL"},
        "drugs": DRUG_META,
        "pdpPlans": pdps,
        "maPlans": mas,
        "preferredPharmacies": preferred_pharmacies,
    }

    with open(OUT_PATH, "w") as f:
        json.dump(payload, f, indent=2)

    print(f"Wrote {OUT_PATH}: {len(pdps)} FL PDPs, {len(mas)} Sarasota/Manatee non-SNP MA-PDs")
    # Print quick MA-PD breakdown
    ppos = sum(1 for m in mas if "PPO" in m["subtype"])
    hmos = len(mas) - ppos
    print(f"  MA-PDs: {ppos} PPOs, {hmos} HMOs/HMO-POS")
    for m in mas[:8]:
        print(f"    {m['id']} ({m['subtype']}, {m['counties']}) ${m['premium']}/mo ded=${m['deductible']} | {m['name']} | Eliq:{m['drugs']['eliquis'].get('display','NC')} Xar:{m['drugs']['xarelto'].get('display','NC')} Trel:{m['drugs']['trelegy'].get('display','NC')}")

if __name__ == "__main__":
    main()
