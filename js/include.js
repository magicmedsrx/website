function getCookie(cookieName) {
	const name = cookieName + '=';
	const decodedCookie = decodeURIComponent(document.cookie);
	const ca = decodedCookie.split(';');
	for (let i = 0; i < ca.length; i++) {
		let c = ca[i].trim();
		if (c.indexOf(name) === 0) {
			return c.substring(name.length, c.length);
		}
	}
	return '';
}

function setCookie(cookieName, cookieValue, exDays) {
	const d = new Date();
	d.setTime(d.getTime() + exDays * 24 * 60 * 60 * 1000);
	const expires = 'Expires=' + d.toUTCString();
	const secureFlag = location.protocol === 'https:' ? '; Secure' : '';
	document.cookie =
		cookieName +
		'=' +
		cookieValue +
		'; ' +
		expires +
		'; Path=/; SameSite=Strict' +
		secureFlag;
}

function removeCookie() {
	const secureFlag = location.protocol === 'https:' ? '; Secure' : '';
	document.cookie =
		'Authentication=; Expires=Thu, 01 Jan 1970 00:00:00 UTC; Path=/; SameSite=Strict' +
		secureFlag;
	document.cookie =
		'Authentication=; Expires=Thu, 01 Jan 1970 00:00:00 UTC; Path=/institution.html; SameSite=Strict' +
		secureFlag;
	location.href = '/';
}

function checkCookie(authenticated = false) {
	if (getCookie('Authentication') === 'true' || authenticated) {
		const loginBox = document.getElementById('userInput');
		if (loginBox) loginBox.style.display = 'none';

		const appRoot = document.getElementById('institutionApp');
		if (appRoot) {
			appRoot.style.display = 'block';
			if (typeof initInstitutionDirectory === 'function') {
				initInstitutionDirectory();
			}
		}

		const navLinks = document.getElementById('navLinks');
		if (navLinks && !document.getElementById('logOut')) {
			const logOut = document.createElement('button');
			logOut.id = 'logOut';
			logOut.type = 'button';
			logOut.textContent = 'Log Out';
			logOut.onclick = removeCookie;
			navLinks.appendChild(logOut);
		}
	}
}

function searchArray(username, password) {
	for (let i = 0; i < CREDENTIALS.length; i++) {
		if (CREDENTIALS[i][0] === username) {
			return CREDENTIALS[i][1] === password;
		}
	}
	return null;
}

function validateCredentials() {
	const username = document.getElementById('username').value.trim();
	const password = document.getElementById('password').value;
	const errEl = document.getElementById('loginError');

	const sResult = searchArray(username, password);
	if (sResult === true) {
		if (errEl) errEl.style.display = 'none';
		setCookie('Authentication', 'true', 29);
		checkCookie(true);
	} else {
		const msg = sResult === false ? 'Incorrect password.' : 'Username not found.';
		if (errEl) {
			errEl.textContent = msg;
			errEl.style.display = 'block';
		} else {
			alert(msg);
		}
	}
}

function isMobile() {
	return /Android|webOS|iPhone|iPad|iPod|BlackBerry|BB|PlayBook|IEMobile|Windows Phone|Kindle|Silk|Opera Mini/i.test(
		navigator.userAgent
	);
}

function mkNavBar() {
	const navbar = document.getElementById('navContainer');
	if (!navbar) return;

	const path = window.location.pathname.split('/').pop() || 'index.html';
	const scope = path.split('.')[0] || 'index';
	const isSubdir = window.location.pathname.includes('/pdf/');
	const prefix = isSubdir ? '../' : './';

	const links = [
		{ href: prefix + 'index.html', match: ['index', ''], text: 'Home' },
		{ href: prefix + 'about.html', match: ['about'], text: 'About' },
		{ href: prefix + 'institution.html', match: ['institution'], text: 'Institutions' },
		{ href: prefix + 'medicare.html', match: ['medicare'], text: 'Medicare' },
		{ href: prefix + 'medicaid.html', match: ['medicaid'], text: 'Medicaid' },
		{ href: prefix + 'va.html', match: ['va'], text: 'VA' },
		{ href: prefix + 'uniteus.html', match: ['uniteus'], text: 'Unite Us' },
		{ href: prefix + 'goodrx.html', match: ['goodrx'], text: 'GoodRx & Cost Plus' },
		{
			href: 'https://youtu.be/fY1GZmP2tQY',
			text: 'Training Video',
			target: '_blank',
			scoped_to: 'institution',
			cls: 'nav-training',
		},
	];

	const inner = document.createElement('div');
	inner.className = 'nav-inner';

	const brand = document.createElement('a');
	brand.className = 'nav-brand';
	brand.href = prefix + 'index.html';
	brand.innerHTML = `<img src="${prefix}img/logo.jpg.webp" alt="MAGIC Meds Rx" /><span>MAGIC Meds Rx</span>`;
	inner.appendChild(brand);

	const toggle = document.createElement('button');
	toggle.className = 'nav-toggle';
	toggle.type = 'button';
	toggle.setAttribute('aria-label', 'Toggle navigation');
	toggle.textContent = '☰ Menu';
	inner.appendChild(toggle);

	const linkWrap = document.createElement('div');
	linkWrap.className = 'nav-links';
	linkWrap.id = 'navLinks';

	links.forEach((link) => {
		if (link.scoped_to && link.scoped_to !== scope) return;
		const a = document.createElement('a');
		a.href = link.href;
		a.textContent = link.text;
		if (link.target) {
			a.target = link.target;
			a.rel = 'noopener noreferrer';
		}
		if (link.cls) a.classList.add(link.cls);
		if (link.match && link.match.includes(scope)) {
			a.classList.add('nav-active');
		}
		linkWrap.appendChild(a);
	});

	toggle.addEventListener('click', () => {
		linkWrap.classList.toggle('open');
	});

	inner.appendChild(linkWrap);
	navbar.innerHTML = '';
	navbar.appendChild(inner);
}

function mkFooter() {
	const footer = document.getElementById('footerContainer');
	if (!footer) return;
	const isSubdir = window.location.pathname.includes('/pdf/');
	const prefix = isSubdir ? '../' : './';

	footer.innerHTML = `
		<div class="footer-inner">
			<strong>M.A.G.I.C. Meds Rx — Medication Assistance Guide for Improving Care</strong>
			<div>Questions or institutional onboarding? <a href="mailto:MagicMedsRx@gmail.com">MagicMedsRx@gmail.com</a></div>
			<div class="footer-links">
				<a href="${prefix}about.html">About</a>
				<a href="${prefix}institution.html">Institutions</a>
				<a href="${prefix}medicare.html">Medicare</a>
				<a href="${prefix}medicaid.html">Medicaid</a>
				<a href="${prefix}hipaa.html">HIPAA Statement</a>
			</div>
			<small style="opacity:0.8;">© ${new Date().getFullYear()} Kyle Ames, PharmD, BCPS · Clinical Pharmacy Resource</small>
		</div>
	`;
}

async function loadPDF() {
	const params = new URLSearchParams(document.location.search);
	const fileName = params.get('file');
	const iframeContainer = document.getElementById('iframeContainer');

	const displayError = (message) => {
		const error = document.createElement('h1');
		error.classList.add('pdfError');
		error.textContent = `Error: ${message}`;
		iframeContainer.appendChild(error);
	};

	if (!fileName) return displayError('No file specified.');

	try {
		const response = await fetch(fileName, { method: 'HEAD' });
		if (!response.ok) return displayError('Specified file does not exist.');
	} catch (err) {
		return displayError(`Unable to load file: ${err.message}`);
	}

	const iframe = document.createElement('iframe');
	iframe.src = `${fileName}#toolbar=0`;
	iframeContainer.appendChild(iframe);
}

function fillMedicareLinks() {
	const links = [
		{ id: 'medicareextrahelp', dir: 'medicare', pdf: medicareextrahelp },
		{ id: 'pdppreview', dir: 'medicare', pdf: pdppreview },
		{ id: 'mapdpreview', dir: 'medicare', pdf: mapdpreview },
	];

	links.forEach((link) => {
		const element = document.getElementById(link.id);
		if (!element) return;
		if (isMobile()) {
			element.setAttribute('href', `./pdf/${link.dir}/${link.pdf}#toolbar=0`);
		} else {
			element.setAttribute('href', `./pdf/viewer.html?file=${link.dir}/${link.pdf}`);
		}
	});
}
