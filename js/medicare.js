/* ============================================================
   Magic Meds Rx — 2027 Medicare Part D & MA-PD Plan Comparison
   Loads data/medicare_2027.json (CMS Official CY 2027 PUF)
   ============================================================ */

(function () {
	"use strict";

	const STATE = {
		data: null,
		tab: "pdp",       // pdp | ma | guides | extra
		search: "",
		county: "all",    // all | 34239 | 34209
		subtype: "all",   // all | ppo | hmo
		mustCover: "all", // all | eliquis | jardiance | xarelto | ...
		sortBy: "name"    // name (A-Z default!) | premium | drug:<key>
	};

	const BASE_PREMIUM_2027 = 41.33;

	function esc(s) {
		return String(s ?? "")
			.replace(/&/g, "&amp;")
			.replace(/</g, "&lt;")
			.replace(/>/g, "&gt;")
			.replace(/"/g, "&quot;");
	}

	function money(v) {
		const n = Number(v || 0);
		return n === 0 ? "$0" : "$" + n.toFixed(2).replace(/\.00$/, "");
	}

	function renderDrugCell(d) {
		if (!d || !d.covered) {
			return `<td class="mc-cell mc-nc"><span class="mc-nc-pill">Not Covered</span></td>`;
		}
		const flags = [];
		if (d.pa) flags.push("PA");
		if (d.st) flags.push("ST");
		if (d.ql) flags.push("QL");
		const flagHtml = flags.length
			? `<span class="mc-flags">${flags.join(" · ")}</span>`
			: "";
		const rule = d.costType === "copay"
			? `Flat · T${d.tier}`
			: (d.ruleText || `T${d.tier}`);
		const cls = d.costType === "copay" ? "mc-cell mc-copay" : "mc-cell mc-coins";
		return `<td class="${cls}">
			<div class="mc-price">${esc(d.display)}</div>
			<div class="mc-rule">${esc(rule)}</div>
			${flagHtml}
		</td>`;
	}

	function dedLabel(plan) {
		if (!plan.deductible) return `<span class="mc-ded-zero">$0</span>`;
		const ex = plan.dedExemptTiers || [];
		let note = "";
		if (ex.length) {
			note = `<div class="mc-rule">T${ex.join(",")} exempt</div>`;
		}
		return `<div><strong>${money(plan.deductible)}</strong></div>${note}`;
	}

	function filterAndSort(plans, isMa) {
		const q = STATE.search.trim().toLowerCase();
		const filtered = plans.filter((p) => {
			if (isMa && STATE.county !== "all") {
				if (!(p.counties || []).includes(STATE.county)) return false;
			}
			if (isMa && STATE.subtype !== "all") {
				const isPpo = (p.subtype || "").toUpperCase().includes("PPO");
				if (STATE.subtype === "ppo" && !isPpo) return false;
				if (STATE.subtype === "hmo" && isPpo) return false;
			}
			if (STATE.mustCover !== "all") {
				const d = p.drugs && p.drugs[STATE.mustCover];
				if (!d || !d.covered) return false;
			}
			if (q) {
				const hay = `${p.name} ${p.carrier} ${p.id} ${p.subtype}`.toLowerCase();
				if (!hay.includes(q)) return false;
			}
			return true;
		});

		const sb = STATE.sortBy;
		filtered.sort((a, b) => {
			if (sb === "premium") {
				if (a.premium !== b.premium) return a.premium - b.premium;
				return a.name.localeCompare(b.name);
			}
			if (sb.startsWith("drug:")) {
				const dk = sb.slice(5);
				const da = a.drugs[dk];
				const db = b.drugs[dk];
				const va = da && da.covered ? (da.estDollar ?? 9998) : 99999;
				const vb = db && db.covered ? (db.estDollar ?? 9998) : 99999;
				if (va !== vb) return va - vb;
				return a.name.localeCompare(b.name);
			}
			// Default: Alphabetical A–Z by plan name
			return a.name.localeCompare(b.name);
		});
		return filtered;
	}

	function renderTable(plans, isMa) {
		const drugs = STATE.data.drugs;
		const rows = filterAndSort(plans, isMa);
		const xareltoNc = plans.filter((p) => !p.drugs.xarelto || !p.drugs.xarelto.covered).length;

		let summary = `<div class="mc-summary-bar">
			<span>Showing <strong>${rows.length}</strong> of ${plans.length} ${isMa ? "non-SNP Medicare Advantage (MA-PD)" : "Florida Stand-Alone Part D (PDP)"} plans · sorted ${STATE.sortBy === "name" ? "alphabetically (A–Z)" : STATE.sortBy === "premium" ? "by lowest premium" : "by lowest drug cost"}</span>
			<span class="mc-summary-flag">Xarelto 15/20 mg Not Covered on <strong>${xareltoNc}/${plans.length}</strong> plans</span>
		</div>`;

		if (!rows.length) {
			return summary + `<div class="empty-state"><h3>No matching plans</h3><p>Try clearing your filter or selecting a different county/plan type/drug.</p></div>`;
		}

		const shortLabels = {
			stiolto: ["Stiolto", "Respimat"],
			bevespi: ["Bevespi", "Aerosphere"],
			breztri: ["Breztri", "Aerosphere"],
			anoro: ["Anoro", "Ellipta"],
			trelegy: ["Trelegy", "Ellipta"]
		};
		const drugHeaders = drugs.map((d) => {
			const mfpBadge = d.mfp2027 ? `<span class="mc-mfp-tag">2027 MFP</span>` : "";
			const pair = shortLabels[d.key] || [d.label, d.detail];
			return `<th title="${esc(d.label + " — " + d.basis)}">
				<div class="mc-th-name">${esc(pair[0])}</div>
				<div class="mc-th-sub">${esc(pair[1])}</div>
				${mfpBadge}
			</th>`;
		}).join("");

		const bodyRows = rows.map((p) => {
			const countyBadges = isMa
				? `<div class="mc-plan-badges">
					<span class="mc-type-pill">${esc(p.subtype)}</span>
					${(p.counties || []).map((z) => `<span class="mc-zip-pill">${z === "34239" ? "Sarasota 34239" : "Manatee 34209"}</span>`).join("")}
				</div>`
				: `<div class="mc-plan-badges"><span class="mc-type-pill">FL PDP</span><span class="mc-zip-pill">${esc(p.id)}</span></div>`;

			const drugCells = drugs.map((d) => renderDrugCell(p.drugs[d.key])).join("");
			return `<tr>
				<td class="mc-plan-col">
					<a class="mc-plan-link" href="${esc(p.medicareUrl)}" target="_blank" rel="noopener">
						${esc(p.name)} <span aria-hidden="true">↗</span>
					</a>
					<div class="mc-carrier">${esc(p.carrier)}${isMa ? ` · ${esc(p.id)}` : ""}</div>
					${countyBadges}
				</td>
				<td class="mc-num-col"><strong>${money(p.premium)}</strong><div class="mc-rule">/month</div></td>
				<td class="mc-num-col">${dedLabel(p)}</td>
				${drugCells}
			</tr>`;
		}).join("");

		return `${summary}
		<div class="table-wrap mc-table-wrap">
			<table class="data-table mc-table">
				<thead>
					<tr>
						<th class="mc-plan-col">2027 Plan (Click for Medicare.gov)</th>
						<th>Premium</th>
						<th>Deductible</th>
						${drugHeaders}
					</tr>
				</thead>
				<tbody>${bodyRows}</tbody>
			</table>
		</div>`;
	}

	function renderExtraTab() {
		const pharms = STATE.data.preferredPharmacies || [];
		const check = (v, allIn) => allIn
			? `<span class="mc-pharm-all">All in-network</span>`
			: (v ? `<span class="mc-pharm-yes">✓ Preferred</span>` : `<span class="mc-pharm-no">—</span>`);

		const rows = pharms.map((p) => `<tr>
			<td><strong>${esc(p.carrier)}</strong></td>
			<td>${check(p.cvs, p.allInNetwork)}</td>
			<td>${check(p.publix, p.allInNetwork)}</td>
			<td>${check(p.walgreens, p.allInNetwork)}</td>
			<td>${check(p.walmart, p.allInNetwork)}</td>
			<td>${esc(p.mailOrder)}</td>
		</tr>`).join("");

		return `
		<div class="card" style="margin-bottom:1.25rem;">
			<h2 style="margin-top:0;">Preferred Retail &amp; Mail-Order Pharmacies by Carrier</h2>
			<p class="muted" style="margin-bottom:1rem;">Quick reference for preferred retail cost-sharing pharmacies (verify exact network status via each plan's Medicare.gov link).</p>
			<div class="table-wrap">
				<table class="data-table">
					<thead>
						<tr>
							<th>Carrier</th>
							<th>CVS</th>
							<th>Publix</th>
							<th>Walgreens</th>
							<th>Walmart</th>
							<th>Mail Order</th>
						</tr>
					</thead>
					<tbody>${rows}</tbody>
				</table>
			</div>
		</div>

		<div class="card">
			<span class="tag">Archive</span>
			<h3 style="margin-top:0.5rem;">Archived 2026 Florida Comparison PDFs</h3>
			<p class="muted">Prior-year static comparison sheets kept for reference while using the live 2027 CMS-driven comparison tables above.</p>
			<div class="cta-row" style="margin-top:1rem;">
				<a class="btn btn-secondary btn-sm" href="./pdf/viewer.html?file=/pdf/medicare/flpdp04.13.26.pdf&title=2026+Florida+Part+D+Plans+(Archive)" target="_blank" rel="noopener">2026 FL Part D PDF</a>
				<a class="btn btn-secondary btn-sm" href="./pdf/viewer.html?file=/pdf/medicare/flmapd04.13.26.pdf&title=2026+FL+Medicare+Advantage+PDF+(Archive)" target="_blank" rel="noopener">2026 FL MA-PD PDF</a>
			</div>
		</div>`;
	}

	function updateLepCalculator() {
		const inp = document.getElementById("lepMonthsInput");
		const out = document.getElementById("lepResult");
		if (!inp || !out) return;
		const months = Math.max(0, Math.min(240, parseInt(inp.value, 10) || 0));
		const raw = BASE_PREMIUM_2027 * (months * 0.01);
		// CMS rounds to nearest $0.10
		const rounded = Math.round(raw * 10) / 10;
		const annual = rounded * 12;
		out.innerHTML = `${months}% → <strong>$${rounded.toFixed(2)}/mo</strong> ($${annual.toFixed(2)}/yr)`;
	}

	function render() {
		const container = document.getElementById("medicareAppBody");
		const controls = document.getElementById("medicareControls");
		const eduHub = document.getElementById("medicareEducationHub");
		if (!container || !STATE.data) return;

		document.querySelectorAll("[data-mc-tab]").forEach((btn) => {
			const active = btn.getAttribute("data-mc-tab") === STATE.tab;
			btn.classList.toggle("active", active);
			btn.setAttribute("aria-selected", active ? "true" : "false");
		});

		const maFilters = document.getElementById("maOnlyFilters");
		const isTableTab = STATE.tab === "pdp" || STATE.tab === "ma";
		if (controls) controls.style.display = isTableTab ? "" : "none";
		if (maFilters) maFilters.style.display = STATE.tab === "ma" ? "flex" : "none";

		if (STATE.tab === "guides") {
			container.innerHTML = "";
			container.style.display = "none";
			if (eduHub) {
				eduHub.style.marginTop = "0";
				eduHub.scrollIntoView({ behavior: "smooth", block: "start" });
			}
			return;
		}

		container.style.display = "";
		if (eduHub) eduHub.style.marginTop = "2.25rem";

		if (STATE.tab === "pdp") {
			container.innerHTML = renderTable(STATE.data.pdpPlans, false);
		} else if (STATE.tab === "ma") {
			container.innerHTML = renderTable(STATE.data.maPlans, true);
		} else {
			container.innerHTML = renderExtraTab();
		}
	}

	function populateExtraHelp(fpl) {
		if (!fpl) return;
		const fmtInt = (n) => "$" + Math.round(n).toLocaleString("en-US");
		const fmtDec = (n) => "$" + Number(n).toFixed(2);
		const inc1 = Math.round(fpl.baseHousehold1 * 1.5);
		const inc2 = Math.round((fpl.baseHousehold1 + fpl.perAdditionalPerson) * 1.5);
		const setText = (id, html) => {
			const el = document.getElementById(id);
			if (el) el.innerHTML = html;
		};
		setText("ehFplYear", esc(fpl.year));
		setText("ehInc1", `<strong>${fmtInt(inc1)}</strong>`);
		setText("ehInc2", `<strong>${fmtInt(inc2)}</strong>`);

		const eh = fpl.extraHelp;
		if (eh) {
			setText("ehResYear", esc(eh.benefitYear));
			setText("ehResYear2", esc(eh.benefitYear));
			setText("ehCostYear", esc(eh.benefitYear));
			setText("ehRes1", `<strong>${fmtInt(eh.resourceLimitIndividual)}</strong>`);
			setText("ehRes2", `<strong>${fmtInt(eh.resourceLimitCouple)}</strong>`);
			setText("ehPrem", `<strong>${fmtInt(eh.premium)}</strong>`);
			setText("ehDed", `<strong>${fmtInt(eh.deductible)}</strong>`);
			setText("ehGen", `<strong>Up to ${fmtDec(eh.genericCopayMax)}</strong>`);
			setText("ehBrand", `<strong>Up to ${fmtDec(eh.brandCopayMax)}</strong>`);
			setText("ehCap", fmtInt(eh.oopCap));
		}
	}

	async function init() {
		const container = document.getElementById("medicareAppBody");
		const lepInput = document.getElementById("lepMonthsInput");
		if (lepInput) {
			lepInput.addEventListener("input", updateLepCalculator);
			updateLepCalculator();
		}
		if (!container) return;
		try {
			const [res, fplRes] = await Promise.all([
				fetch("./data/medicare_2027.json?v=1.0.0"),
				fetch("./data/fpl.json?v=1.0.0")
			]);
			if (!res.ok) throw new Error("Failed to load 2027 Medicare plan data");
			STATE.data = await res.json();
			if (fplRes.ok) {
				populateExtraHelp(await fplRes.json());
			}

			const pdpCountEl = document.getElementById("pdpCount");
			const maCountEl = document.getElementById("maCount");
			const cmsDateEl = document.getElementById("cmsDataDate");
			if (pdpCountEl) pdpCountEl.textContent = STATE.data.pdpPlans.length;
			if (maCountEl) maCountEl.textContent = STATE.data.maPlans.length;
			if (cmsDateEl) cmsDateEl.textContent = STATE.data.cmsDataDate;

			// Update PPO/HMO dropdown counts dynamically
			const subtypeEl = document.getElementById("mcSubtype");
			if (subtypeEl) {
				const ppoCnt = STATE.data.maPlans.filter((p) => (p.subtype || "").toUpperCase().includes("PPO")).length;
				const hmoCnt = STATE.data.maPlans.length - ppoCnt;
				subtypeEl.options[0].textContent = `Plan Type: All Non-SNP (${STATE.data.maPlans.length})`;
				subtypeEl.options[1].textContent = `Plan Type: PPO / Regional PPO (${ppoCnt})`;
				subtypeEl.options[2].textContent = `Plan Type: HMO / HMO-POS (${hmoCnt})`;
			}

			// Populate Must-Cover & Sort drug dropdowns
			const mustEl = document.getElementById("mcMustCover");
			const sortEl = document.getElementById("mcSortBy");
			if (mustEl) {
				STATE.data.drugs.forEach((d) => {
					const opt = document.createElement("option");
					opt.value = d.key;
					opt.textContent = `Must cover: ${d.label}`;
					mustEl.appendChild(opt);
				});
			}
			if (sortEl) {
				STATE.data.drugs.forEach((d) => {
					const opt = document.createElement("option");
					opt.value = `drug:${d.key}`;
					opt.textContent = `Sort: Lowest ${d.label}`;
					sortEl.appendChild(opt);
				});
			}

			// Wire events
			document.querySelectorAll("[data-mc-tab]").forEach((btn) => {
				btn.addEventListener("click", () => {
					STATE.tab = btn.getAttribute("data-mc-tab");
					render();
				});
			});
			const searchEl = document.getElementById("mcSearch");
			if (searchEl) searchEl.addEventListener("input", (e) => { STATE.search = e.target.value; render(); });
			if (mustEl) mustEl.addEventListener("change", (e) => { STATE.mustCover = e.target.value; render(); });
			if (sortEl) sortEl.addEventListener("change", (e) => { STATE.sortBy = e.target.value; render(); });
			const countyEl = document.getElementById("mcCounty");
			if (countyEl) countyEl.addEventListener("change", (e) => { STATE.county = e.target.value; render(); });
			if (subtypeEl) subtypeEl.addEventListener("change", (e) => { STATE.subtype = e.target.value; render(); });
			const printBtn = document.getElementById("mcPrintBtn");
			if (printBtn) printBtn.addEventListener("click", () => window.print());

			render();
		} catch (err) {
			container.innerHTML = `<div class="callout callout-warn"><strong>Could not load 2027 plan data:</strong> ${esc(err.message)}</div>`;
		}
	}

	document.addEventListener("DOMContentLoaded", init);
})();
