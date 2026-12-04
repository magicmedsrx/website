/* Magic Meds Rx — Interactive Institutional PAP Directory
 * Data-driven from data/fpl.json, data/programs.json, data/cards.json, data/resources.json
 */

let MAGIC_STATE = {
	loaded: false,
	fpl: null,
	programs: [],
	allMeds: [],
	cards: null,
	resources: null,
	activeTab: 'meds',
	search: '',
	diseaseFilter: '',
	mfrFilter: '',
	hideRemoved: false,
};

function esc(str) {
	return String(str ?? '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

function fmtMoney(n) {
	return '$' + Math.round(n).toLocaleString('en-US');
}

function calcFplAmount(fpl, hhSize, pct) {
	const base = fpl.baseHousehold1 + Math.max(0, hhSize - 1) * fpl.perAdditionalPerson;
	return Math.round(base * (pct / 100));
}

function fplLabel(prog) {
	if (prog.fplPercents && prog.fplPercents.length > 0) {
		return prog.fplPercents.map((p) => `${p}% FPL`).join(' / ');
	}
	if (prog.fixedIncome && prog.fixedIncome['1']) {
		return `Single ≤ ${fmtMoney(prog.fixedIncome['1'])}`;
	}
	return prog.fplNote || 'See criteria';
}

function renderProgramFplMiniTable(prog, fpl) {
	if (prog.fplPercents && prog.fplPercents.length > 0) {
		const cols = prog.fplPercents;
		let rows = '';
		for (let hh = 1; hh <= 5; hh++) {
			rows += `<tr><td><strong>${hh}</strong></td>${cols
				.map((p) => `<td>${fmtMoney(calcFplAmount(fpl, hh, p))}</td>`)
				.join('')}</tr>`;
		}
		rows += `<tr><td><strong>+1 person</strong></td>${cols
			.map((p) => `<td>+${fmtMoney(fpl.perAdditionalPerson * (p / 100))}</td>`)
			.join('')}</tr>`;
		return `
			<div class="table-wrap">
				<table class="data-table">
					<thead><tr><th>Household Size (${fpl.year} FPL)</th>${cols
						.map((p) => `<th>≤ ${p}% FPL</th>`)
						.join('')}</tr></thead>
					<tbody>${rows}</tbody>
				</table>
			</div>`;
	}
	if (prog.fixedIncome) {
		const entries = Object.entries(prog.fixedIncome);
		return `
			<div class="callout">
				<strong>Income Thresholds:</strong> ${entries
					.map(([k, v]) => `Household of ${k}: ≤ ${fmtMoney(v)}`)
					.join(' · ')}
				${prog.fplNote ? `<br/><small>${esc(prog.fplNote)}</small>` : ''}
			</div>`;
	}
	return prog.fplNote ? `<div class="callout"><strong>Income Criteria:</strong> ${esc(prog.fplNote)}</div>` : '';
}

async function initInstitutionDirectory() {
	if (MAGIC_STATE.loaded) return;
	const content = document.getElementById('instContent');
	if (content) content.innerHTML = '<div class="card">Loading MAGIC directory…</div>';

	try {
		const [fpl, progData, cards, resources] = await Promise.all([
			fetch('./data/fpl.json').then((r) => r.json()),
			fetch('./data/programs.json').then((r) => r.json()),
			fetch('./data/cards.json').then((r) => r.json()),
			fetch('./data/resources.json').then((r) => r.json()),
		]);

		MAGIC_STATE.fpl = fpl;
		MAGIC_STATE.programs = progData.programs || [];
		MAGIC_STATE.cards = cards;
		MAGIC_STATE.resources = resources;

		// Flatten all medications for fast whole-catalog browsing & filtering
		const allMeds = [];
		const diseaseSet = new Set();
		MAGIC_STATE.programs.forEach((p) => {
			(p.medications || []).forEach((m) => {
				(m.diseaseStates || []).forEach((d) => diseaseSet.add(d));
				allMeds.push({
					...m,
					programId: p.id,
					programName: p.name,
					fplLabel: fplLabel(p),
					medicareOopRule: p.medicareOopRule || null,
					fallbackUrl: p.applicationLinks && p.applicationLinks[0] ? p.applicationLinks[0].url : null,
				});
			});
		});
		allMeds.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
		MAGIC_STATE.allMeds = allMeds;
		MAGIC_STATE.loaded = true;

		// Populate filter dropdowns
		const dsSel = document.getElementById('diseaseFilter');
		if (dsSel) {
			Array.from(diseaseSet)
				.sort()
				.forEach((d) => {
					const opt = document.createElement('option');
					opt.value = d;
					opt.textContent = d;
					dsSel.appendChild(opt);
				});
		}

		const mfrSel = document.getElementById('mfrFilter');
		if (mfrSel) {
			MAGIC_STATE.programs.forEach((p) => {
				const opt = document.createElement('option');
				opt.value = p.id;
				opt.textContent = `${p.name} (${p.medications.length})`;
				mfrSel.appendChild(opt);
			});
		}

		// Update header stats & tab counts
		const statsEl = document.getElementById('instStats');
		if (statsEl) {
			const activeCount = allMeds.filter((m) => m.covered).length;
			const removedCount = allMeds.length - activeCount;
			statsEl.textContent = `${activeCount} active PAP medications (${removedCount} removed/struck through) · ${MAGIC_STATE.programs.length} manufacturers · ${fpl.year} HHS FPL auto-calculated · Updated ${progData.lastUpdated}`;
		}
		const tabMeds = document.getElementById('tabCountMeds');
		if (tabMeds) tabMeds.textContent = allMeds.length;
		const tabMfrs = document.getElementById('tabCountMfrs');
		if (tabMfrs) tabMfrs.textContent = MAGIC_STATE.programs.length;
		const tabInh = document.getElementById('tabCountInhalers');
		if (tabInh) tabInh.textContent = cards.inhalers35.items.length;

		wireControls();
		renderActiveTab();
	} catch (err) {
		console.error(err);
		if (content) {
			content.innerHTML = `<div class="card callout-red"><strong>Unable to load directory data.</strong> ${esc(err.message)}<br/>You can still open the <a href="./pdf/institution/${esc(INSTITUTION_PDF_NAME)}" target="_blank">archive PDF</a>.</div>`;
		}
	}
}

function wireControls() {
	document.querySelectorAll('.inst-tab').forEach((btn) => {
		btn.addEventListener('click', () => {
			document.querySelectorAll('.inst-tab').forEach((b) => b.classList.remove('active'));
			btn.classList.add('active');
			MAGIC_STATE.activeTab = btn.dataset.tab;
			renderActiveTab();
		});
	});

	const searchInput = document.getElementById('magicSearch');
	if (searchInput) {
		searchInput.addEventListener('input', (e) => {
			MAGIC_STATE.search = e.target.value.trim().toLowerCase();
			renderActiveTab();
		});
	}

	const dsSel = document.getElementById('diseaseFilter');
	if (dsSel) {
		dsSel.addEventListener('change', (e) => {
			MAGIC_STATE.diseaseFilter = e.target.value;
			if (MAGIC_STATE.activeTab !== 'meds' && MAGIC_STATE.activeTab !== 'manufacturers') {
				switchTab('meds');
			} else {
				renderActiveTab();
			}
		});
	}

	const mfrSel = document.getElementById('mfrFilter');
	if (mfrSel) {
		mfrSel.addEventListener('change', (e) => {
			MAGIC_STATE.mfrFilter = e.target.value;
			renderActiveTab();
		});
	}

	const hideCb = document.getElementById('hideRemoved');
	if (hideCb) {
		hideCb.addEventListener('change', (e) => {
			MAGIC_STATE.hideRemoved = e.target.checked;
			renderActiveTab();
		});
	}

	// Modal close
	const backdrop = document.getElementById('programModal');
	if (backdrop) {
		backdrop.addEventListener('click', (e) => {
			if (e.target === backdrop) closeProgramModal();
		});
	}
	document.addEventListener('keydown', (e) => {
		if (e.key === 'Escape') closeProgramModal();
	});
}

function switchTab(tabName) {
	MAGIC_STATE.activeTab = tabName;
	document.querySelectorAll('.inst-tab').forEach((b) => {
		b.classList.toggle('active', b.dataset.tab === tabName);
	});
	renderActiveTab();
}

function renderActiveTab() {
	const azBar = document.getElementById('azJumpBar');
	const filterRow = document.getElementById('medFilterExtras');
	if (azBar) azBar.style.display = MAGIC_STATE.activeTab === 'meds' ? 'flex' : 'none';
	if (filterRow) {
		filterRow.style.display =
			MAGIC_STATE.activeTab === 'meds' || MAGIC_STATE.activeTab === 'manufacturers' ? 'contents' : 'none';
	}

	if (MAGIC_STATE.activeTab === 'meds') return renderAllMeds();
	if (MAGIC_STATE.activeTab === 'manufacturers') return renderManufacturers();
	if (MAGIC_STATE.activeTab === 'inhalers') return renderInhalers35();
	if (MAGIC_STATE.activeTab === 'cards') return renderCards();
	if (MAGIC_STATE.activeTab === 'fpl') return renderFplAndResources();
}

function renderAllMeds() {
	const content = document.getElementById('instContent');
	const azBar = document.getElementById('azJumpBar');
	const q = MAGIC_STATE.search;
	const ds = MAGIC_STATE.diseaseFilter;
	const mfr = MAGIC_STATE.mfrFilter;

	const filtered = MAGIC_STATE.allMeds.filter((m) => {
		if (MAGIC_STATE.hideRemoved && !m.covered) return false;
		if (mfr && m.programId !== mfr) return false;
		if (ds && !(m.diseaseStates || []).includes(ds)) return false;
		if (q) {
			const hay = `${m.name} ${m.programName} ${(m.diseaseStates || []).join(' ')}`.toLowerCase();
			return hay.includes(q);
		}
		return true;
	});

	// Group alphabetically by first letter
	const groups = {};
	filtered.forEach((m) => {
		const ch = (m.name.match(/[A-Za-z]/) || ['#'])[0].toUpperCase();
		if (!groups[ch]) groups[ch] = [];
		groups[ch].push(m);
	});
	const letters = Object.keys(groups).sort();

	if (azBar) {
		azBar.innerHTML = letters
			.map((l) => `<a class="az-btn" href="#letter-${l}">${l}</a>`)
			.join('');
	}

	if (filtered.length === 0) {
		content.innerHTML = `<div class="card"><strong>No medications matched your filter.</strong> Try clearing the search box or switching tabs (e.g., <em>$35 Inhalers</em> or <em>Free Trial & Copay Cards</em>).</div>`;
		return;
	}

	const html = letters
		.map((letter) => {
			const items = groups[letter];
			const cardsHtml = items
				.map((m) => {
					const appUrl = m.covered ? m.url || m.fallbackUrl : null;
					const oopBadge = m.medicareOopRule
						? `<span class="badge badge-amber" title="${esc(m.medicareOopRule)}">Medicare OOP Rule</span>`
						: '';
					const removedBadge = !m.covered
						? `<span class="badge badge-red">Removed from PAP</span>`
						: '';
					return `
						<div class="med-row ${m.covered ? '' : 'removed'}">
							<div class="med-title">${esc(m.name)}</div>
							<div class="med-meta">
								<span class="badge badge-teal">${esc(m.programName)}</span>
								<span class="badge badge-sky">${esc(m.fplLabel)}</span>
								${oopBadge}
								${removedBadge}
							</div>
							<div class="med-actions">
								<button type="button" onclick="openProgramModal('${esc(m.programId)}')">Criteria &amp; Income</button>
								${
									appUrl
										? `<a class="primary-link" href="${esc(appUrl)}" target="_blank" rel="noopener noreferrer">Application ↗</a>`
										: ''
								}
							</div>
						</div>`;
				})
				.join('');
			return `
				<section class="letter-section" id="letter-${letter}">
					<h2 class="letter-heading">
						<span>${letter}</span>
						<span class="badge badge-teal">${items.length}</span>
					</h2>
					<div class="med-grid">${cardsHtml}</div>
				</section>`;
		})
		.join('');

	content.innerHTML = html;
}

function buildProgramCardHtml(p, isModal = false) {
	const flagsHtml = (p.flags || [])
		.map((fl) => `<span class="badge badge-amber">${esc(fl)}</span>`)
		.join('');

	const oopHtml = p.medicareOopRule
		? `<div class="callout callout-amber"><strong>Medicare Out-of-Pocket Requirement:</strong> ${esc(p.medicareOopRule)}</div>`
		: '';

	const linksHtml = (p.applicationLinks || [])
		.map(
			(lk) =>
				`<a class="btn btn-primary btn-sm" href="${esc(lk.url)}" target="_blank" rel="noopener noreferrer">${esc(
					lk.label
				)} ↗</a>`
		)
		.join('');

	const notesHtml =
		p.notes && p.notes.length
			? `<ul style="margin:0.65rem 0;padding-left:1.25rem;font-size:0.9rem;">${p.notes
					.map((n) => `<li>${esc(n.replace(/^[•\s]+/, ''))}</li>`)
					.join('')}</ul>`
			: '';

	const contactsHtml =
		p.contacts && p.contacts.length
			? `<div style="font-size:0.88rem;color:var(--ink-muted);margin-top:0.45rem;"><strong>Contact / Pharmacy:</strong> ${p.contacts
					.map((c) => esc(c))
					.join(' · ')}</div>`
			: '';

	const medsHtml = (p.medications || [])
		.map((m) => {
			if (!m.covered) {
				return `<span class="med-chip removed" title="No longer covered in PAP">${esc(m.name)}</span>`;
			}
			const u = m.url || (p.applicationLinks[0] ? p.applicationLinks[0].url : null);
			if (u) {
				return `<a class="med-chip" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(m.name)} ↗</a>`;
			}
			return `<span class="med-chip">${esc(m.name)}</span>`;
		})
		.join('');

	const reEnrollHtml = p.reEnrollment
		? `<details class="program-details"><summary>Re-Enrollment Process</summary><pre>${esc(p.reEnrollment)}</pre></details>`
		: '';

	const refillHtml = p.refillProcess
		? `<details class="program-details"><summary>Refill Request Phone Tree / Steps</summary><pre>${esc(p.refillProcess)}</pre></details>`
		: '';

	return `
		<article class="${isModal ? '' : 'program-card'}" id="${isModal ? '' : 'prog-' + esc(p.id)}">
			<div class="program-card-head">
				<div>
					<h2>${esc(p.name)}</h2>
					<div style="font-size:0.88rem;color:var(--ink-muted);">${esc(p.programTitle)}</div>
					<div class="program-pills">
						<span class="badge badge-teal">${esc(fplLabel(p))}</span>
						<span class="badge badge-sky">Insurance: ${esc(p.insurance)}</span>
						<span class="badge badge-green">Delivery: ${esc(p.delivery)}</span>
						<span class="badge badge-teal">Income Proof: ${esc(p.incomeDocRequired)}</span>
						${flagsHtml}
					</div>
				</div>
			</div>
			${oopHtml}
			<div class="program-links">${linksHtml}</div>
			${renderProgramFplMiniTable(p, MAGIC_STATE.fpl)}
			${notesHtml}
			${contactsHtml}
			<div style="margin-top:0.9rem;">
				<strong style="font-size:0.92rem;color:var(--teal-darker);">Medications (${p.medications.filter((m) => m.covered).length} active${
					p.medications.some((m) => !m.covered)
						? `, ${p.medications.filter((m) => !m.covered).length} removed`
						: ''
				}):</strong>
				<div class="program-med-list">${medsHtml}</div>
			</div>
			${reEnrollHtml}
			${refillHtml}
		</article>`;
}

function renderManufacturers() {
	const content = document.getElementById('instContent');
	const q = MAGIC_STATE.search;
	const mfr = MAGIC_STATE.mfrFilter;
	const ds = MAGIC_STATE.diseaseFilter;

	const filtered = MAGIC_STATE.programs.filter((p) => {
		if (mfr && p.id !== mfr) return false;
		if (ds && !p.medications.some((m) => (m.diseaseStates || []).includes(ds))) return false;
		if (q) {
			const hay = `${p.name} ${p.programTitle} ${p.insurance} ${p.medicareOopRule || ''} ${p.medications
				.map((m) => m.name)
				.join(' ')}`.toLowerCase();
			return hay.includes(q);
		}
		return true;
	});

	if (!filtered.length) {
		content.innerHTML = `<div class="card">No manufacturer programs matched your filter.</div>`;
		return;
	}

	content.innerHTML = filtered.map((p) => buildProgramCardHtml(p, false)).join('');
}

function renderInhalers35() {
	const content = document.getElementById('instContent');
	const data = MAGIC_STATE.cards.inhalers35;
	const q = MAGIC_STATE.search;
	const items = data.items.filter((it) => {
		if (!q) return true;
		return `${it.drugClass} ${it.name} ${it.manufacturer}`.toLowerCase().includes(q);
	});

	content.innerHTML = `
		<div class="card">
			<h2 class="section-heading">$35/Month Inhaler Cards (Uninsured &amp; Commercially Insured)</h2>
			<div class="callout">${esc(data.note)}</div>
			<div class="table-wrap">
				<table class="data-table">
					<thead>
						<tr>
							<th>Class</th>
							<th>Inhaler</th>
							<th>Manufacturer</th>
							<th>Direct Savings Card</th>
						</tr>
					</thead>
					<tbody>
						${items
							.map(
								(it) => `
							<tr>
								<td><span class="badge badge-teal">${esc(it.drugClass)}</span></td>
								<td><strong>${esc(it.name)}</strong></td>
								<td>${esc(it.manufacturer)}</td>
								<td><a class="btn btn-primary btn-sm" href="${esc(it.url)}" target="_blank" rel="noopener noreferrer">Open $35 Card ↗</a></td>
							</tr>`
							)
							.join('')}
					</tbody>
				</table>
			</div>
			<ul style="font-size:0.86rem;color:var(--ink-muted);margin:0.75rem 0 0 1.2rem;">
				${data.footnotes.map((f) => `<li>${esc(f)}</li>`).join('')}
			</ul>
		</div>`;
}

function renderCards() {
	const content = document.getElementById('instContent');
	const cards = MAGIC_STATE.cards;
	const q = MAGIC_STATE.search;

	const ftActiveHtml = cards.freeTrialCards.active
		.map(
			(ft) => `
		<div class="feature-card">
			<div>
				<span class="badge badge-green">Active 30-Day Free Trial</span>
				<h3 style="margin-top:0.45rem;">${esc(ft.name)}</h3>
				<p>${esc(ft.drugClass)} — ${esc(ft.eligibility)}</p>
			</div>
			<a class="btn btn-primary btn-sm" href="${esc(ft.url)}" target="_blank" rel="noopener noreferrer">Open Free Trial Card ↗</a>
		</div>`
		)
		.join('');

	const ftDiscHtml = cards.freeTrialCards.discontinuedOrGeneric
		.map(
			(d) => `
		<li style="margin-bottom:0.45rem;">
			<strong><s>${esc(d.name)}</s></strong> — ${esc(d.note)}
			${(d.links || [])
				.map(
					(l) =>
						` <a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" style="font-weight:700;text-decoration:underline;">${esc(
							l.label
						)} ↗</a>`
				)
				.join(' · ')}
		</li>`
		)
		.join('');

	const uninsuredInsHtml = cards.uninsuredInsulinCards
		.map(
			(ins) => `
		<tr>
			<td><strong>${esc(ins.manufacturer)}</strong></td>
			<td>${esc(ins.medications)}</td>
			<td><span class="badge badge-green">${esc(ins.cost)}</span></td>
			<td><a class="btn btn-primary btn-sm" href="${esc(ins.url)}" target="_blank" rel="noopener noreferrer">Open Card ↗</a></td>
		</tr>`
		)
		.join('');

	const copayCatsHtml = cards.copayCards.categories
		.map((cat) => {
			const items = cat.items.filter((it) => {
				if (!q) return true;
				return `${cat.category} ${it.drugClass} ${it.name}`.toLowerCase().includes(q);
			});
			if (!items.length) return '';
			return `
				<h3 style="margin-top:1.25rem;">${esc(cat.category)}</h3>
				<div class="table-wrap">
					<table class="data-table">
						<thead><tr><th>Class</th><th>Medication</th><th>Commercial Copay Card</th></tr></thead>
						<tbody>
							${items
								.map(
									(it) => `
								<tr>
									<td><span class="badge badge-teal">${esc(it.drugClass)}</span></td>
									<td><strong>${esc(it.name)}</strong></td>
									<td><a class="btn btn-secondary btn-sm" href="${esc(it.url)}" target="_blank" rel="noopener noreferrer">Copay Card ↗</a></td>
								</tr>`
								)
								.join('')}
						</tbody>
					</table>
				</div>`;
		})
		.join('');

	content.innerHTML = `
		<div class="card">
			<h2 class="section-heading">Free Trial Cards (Initial 30-Day Fill)</h2>
			<p style="margin-top:0;color:var(--ink-muted);">${esc(cards.freeTrialCards.note)}</p>
			<div class="feature-grid">${ftActiveHtml}</div>
			<details class="program-details">
				<summary>Discontinued Free Trial Cards &amp; Generic Cash Alternatives (Xarelto, Brilinta, Entresto, Farxiga)</summary>
				<ul style="margin:0.65rem 0 0 1.2rem;font-size:0.9rem;">${ftDiscHtml}</ul>
			</details>
		</div>

		<div class="card">
			<h2 class="section-heading">Uninsured $35 Insulin Cards &amp; Commercial Copay Assistance</h2>
			<div class="callout">${esc(cards.copayCards.note)}</div>
			<h3>Uninsured $35 Insulin Programs</h3>
			<div class="table-wrap">
				<table class="data-table">
					<thead><tr><th>Manufacturer</th><th>Insulins Covered</th><th>Cap</th><th>Link</th></tr></thead>
					<tbody>${uninsuredInsHtml}</tbody>
				</table>
			</div>
			${copayCatsHtml || '<p>No copay cards matched your search.</p>'}
		</div>`;
}

function renderFplAndResources() {
	const content = document.getElementById('instContent');
	const fpl = MAGIC_STATE.fpl;
	const pcts = [100, 138, 150, 200, 250, 300, 400, 500];

	let tableRows = '';
	for (let hh = 1; hh <= 8; hh++) {
		tableRows += `<tr><td><strong>${hh}</strong></td>${pcts
			.map((p) => `<td>${fmtMoney(calcFplAmount(fpl, hh, p))}</td>`)
			.join('')}</tr>`;
	}
	tableRows += `<tr><td><strong>Each add'l</strong></td>${pcts
		.map((p) => `<td>+${fmtMoney(fpl.perAdditionalPerson * (p / 100))}</td>`)
		.join('')}</tr>`;

	const resHtml = (MAGIC_STATE.resources.items || [])
		.map((r) => {
			let fplNote = '';
			if (r.fplPercent) {
				fplNote = `<div style="margin:0.45rem 0;"><strong>Auto-updated ${fpl.year} ≤${r.fplPercent}% FPL:</strong> 1 person: ${fmtMoney(
					calcFplAmount(fpl, 1, r.fplPercent)
				)} · 2 persons: ${fmtMoney(calcFplAmount(fpl, 2, r.fplPercent))} · 3 persons: ${fmtMoney(
					calcFplAmount(fpl, 3, r.fplPercent)
				)} · 4 persons: ${fmtMoney(calcFplAmount(fpl, 4, r.fplPercent))}</div>`;
			}
			return `
				<div class="card-sand" style="margin-bottom:0.85rem;padding:1.15rem 1.35rem;">
					<h3 style="margin-bottom:0.35rem;">${esc(r.name)}</h3>
					<p style="margin:0 0 0.45rem 0;font-size:0.93rem;">${esc(r.summary)}</p>
					${fplNote}
					<div style="font-size:0.86rem;color:var(--ink-muted);margin-bottom:0.65rem;">${esc(r.contact)}</div>
					<div style="display:flex;flex-wrap:wrap;gap:0.5rem;">
						${r.links
							.map(
								(l) =>
									`<a class="btn btn-secondary btn-sm" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(
										l.label
									)} ↗</a>`
							)
							.join('')}
					</div>
				</div>`;
		})
		.join('');

	content.innerHTML = `
		<div class="card">
			<h2 class="section-heading">${fpl.year} Federal Poverty Limit (FPL) Eligibility Calculator</h2>
			<p style="margin-top:0;color:var(--ink-muted);">Enter household size and annual gross income to instantly check % of FPL and matching PAP thresholds (auto-computed from <code>data/fpl.json</code>).</p>
			<div class="fpl-calc-box">
				<div>
					<label for="calcHh">Household Size</label>
					<input class="search-input" id="calcHh" type="number" min="1" max="15" value="1" oninput="updateFplCalc()" />
				</div>
				<div>
					<label for="calcIncome">Annual Gross Household Income ($)</label>
					<input class="search-input" id="calcIncome" type="number" min="0" step="500" placeholder="e.g. 38000" oninput="updateFplCalc()" />
				</div>
				<div>
					<label for="calcIns">Insurance Status</label>
					<select class="filter-select" id="calcIns" style="width:100%;" onchange="updateFplCalc()">
						<option value="medicare">Medicare (Part D / MA / A&amp;B)</option>
						<option value="uninsured">Uninsured</option>
					</select>
				</div>
			</div>
			<div id="fplCalcResult"></div>

			<h3>${fpl.year} HHS Federal Poverty Level Reference Table</h3>
			<div class="table-wrap">
				<table class="data-table">
					<thead>
						<tr>
							<th>Household</th>
							${pcts.map((p) => `<th>${p}%${p === 138 ? '*' : p === 150 ? '†' : ''}</th>`).join('')}
						</tr>
					</thead>
					<tbody>${tableRows}</tbody>
				</table>
			</div>
			<small style="color:var(--ink-muted);">*138% = Federal Medicaid threshold · †150% = Medicare Part D Extra Help (LIS) threshold. Base (1 person): ${fmtMoney(
				fpl.baseHousehold1
			)}, +${fmtMoney(fpl.perAdditionalPerson)} per additional person.</small>
		</div>

		<div class="card">
			<details class="program-details" style="margin-top:0;">
				<summary style="font-size:1.05rem;">Additional Resources (Welvista SC, RxOutreach, Walmart $4 List, PAN &amp; HealthWell Foundations)</summary>
				<div style="margin-top:1rem;">${resHtml}</div>
			</details>
		</div>`;
}

function updateFplCalc() {
	const out = document.getElementById('fplCalcResult');
	const hh = Math.max(1, parseInt(document.getElementById('calcHh').value || '1', 10));
	const incRaw = document.getElementById('calcIncome').value;
	const ins = document.getElementById('calcIns').value;
	if (!incRaw) {
		out.innerHTML = '';
		return;
	}
	const inc = parseFloat(incRaw);
	const fpl = MAGIC_STATE.fpl;
	const base100 = calcFplAmount(fpl, hh, 100);
	const pct = Math.round((inc / base100) * 100);

	const qualifying = [];
	MAGIC_STATE.programs.forEach((p) => {
		if (ins === 'medicare' && /uninsured only/i.test(p.insurance)) return;
		if (p.fplPercents && p.fplPercents.length > 0) {
			const maxPct = Math.max(...p.fplPercents);
			if (pct <= maxPct) qualifying.push(`${p.name} (≤${maxPct}%)`);
		} else if (p.fixedIncome && p.fixedIncome[String(hh)]) {
			if (inc <= p.fixedIncome[String(hh)]) qualifying.push(`${p.name} (≤${fmtMoney(p.fixedIncome[String(hh)])})`);
		} else if (/any income/i.test(p.fplNote || '') && ins === 'uninsured') {
			qualifying.push(`${p.name} (Any income)`);
		}
	});

	let extraNote = '';
	if (ins === 'medicare' && pct <= 150) {
		extraNote = `<div class="callout callout-amber"><strong>≤150% FPL Medicare Alert:</strong> Patient may qualify for <strong>Medicare Extra Help (LIS)</strong>. Programs like BMS (Eliquis), J&amp;J (Xarelto), Novartis, and Novo Nordisk require proof of LIS denial before PAP approval. <em>(Note: BI Cares closed new Medicare Part D/MA-PD enrollments eff. Oct 15, 2026.)</em></div>`;
	} else if (ins === 'medicare') {
		extraNote = `<div class="callout callout-amber"><strong>2026/2027 Medicare PAP Reminders:</strong> <strong>Eliquis (BMSPAF)</strong> still requires <strong>3% annual OOP Rx spend</strong> (${fmtMoney(
			inc * 0.03
		)}/yr at this income). <strong>Xarelto (J&amp;J)</strong> removed its 4% OOP spend rule in 2026 (LIS denial if ≤150% FPL). <strong>BI Cares (Jardiance/Stiolto/Spiriva)</strong> closed new Medicare enrollments eff. Oct 15, 2026 (existing Medicare enrollees may renew for 2027 only).</div>`;
	}

	out.innerHTML = `
		<div class="fpl-result">
			<div style="font-size:1.1rem;font-weight:800;color:var(--teal-darker);">
				Household of ${hh} at ${fmtMoney(inc)}/yr = <span class="badge badge-teal" style="font-size:0.95rem;">${pct}% of ${fpl.year} FPL</span>
			</div>
			${extraNote}
			<div style="margin-top:0.65rem;font-size:0.9rem;">
				<strong>Potentially Income-Eligible PAPs (${qualifying.length}):</strong>
				<div class="program-med-list" style="margin-top:0.45rem;">
					${qualifying.map((q) => `<span class="med-chip">${esc(q)}</span>`).join('') || '<span>Above standard FPL cutoffs — consider commercial copay cards, $35 inhalers, GoodRx, or Cost Plus Drugs.</span>'}
				</div>
			</div>
		</div>`;
}

function openProgramModal(programId) {
	const prog = MAGIC_STATE.programs.find((p) => p.id === programId);
	if (!prog) return;
	const modal = document.getElementById('programModal');
	const body = document.getElementById('programModalBody');
	body.innerHTML = buildProgramCardHtml(prog, true);
	modal.classList.add('open');
}

function closeProgramModal() {
	const modal = document.getElementById('programModal');
	if (modal) modal.classList.remove('open');
}
