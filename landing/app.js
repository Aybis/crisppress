(() => {
  'use strict';

  const REPO = 'Aybis/crisppress';
  const $ = (id) => document.getElementById(id);

  /* ---------- Headline width follows quality ---------- */
  const headline = $('headline');
  function setHeadlineWidth(q) {
    // quality 100 -> widest (125), quality 1 -> most condensed (~61)
    headline.style.setProperty('--w', String(Math.round(60 + q * 0.65)));
  }

  /* ---------- Demo ---------- */
  const stage = $('stage');
  const preview = $('preview');
  const caption = $('caption');
  const frameMsg = $('frame-msg');
  const slider = $('quality');
  const qualityOut = $('quality-out');
  const origLabel = $('orig-label');
  const origSize = $('orig-size');
  const compSize = $('comp-size');
  const savedEl = $('saved');
  const announce = $('announce');
  const fileInput = $('file');
  const resetBtn = $('reset');
  const fmtInputs = [...document.querySelectorAll('input[name="fmt"]')];

  const MAX_SIDE = 4096;
  const source = document.createElement('canvas');
  let sourceBytes = 0;
  let sourceKind = 'PNG';
  let currentUrl = null;
  let ticket = 0;
  let queued = false;

  const fmtBytes = (n) => {
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
    return `${(n / 1024 / 1024).toFixed(2)} MB`;
  };
  const toBlob = (canvas, type, q) =>
    new Promise((resolve) => canvas.toBlob(resolve, type, q));

  // Deterministic pseudo-random so the sample looks the same on every visit.
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function paintSample() {
    const W = 1600, H = 1000;
    source.width = W; source.height = H;
    const g = source.getContext('2d');
    const rand = rng(20261220);

    const sky = g.createLinearGradient(0, 0, 0, H * 0.7);
    sky.addColorStop(0, '#16213d');
    sky.addColorStop(0.55, '#4a6c97');
    sky.addColorStop(1, '#dcc3a4');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);

    // Sun with a soft halo
    const sun = g.createRadialGradient(1120, 520, 8, 1120, 520, 300);
    sun.addColorStop(0, 'rgba(255,244,222,1)');
    sun.addColorStop(0.12, 'rgba(255,232,196,.95)');
    sun.addColorStop(1, 'rgba(255,214,170,0)');
    g.fillStyle = sun; g.fillRect(0, 0, W, H);

    // Stars
    for (let i = 0; i < 160; i++) {
      g.fillStyle = `rgba(255,255,255,${0.25 + rand() * 0.6})`;
      const s = rand() < 0.1 ? 2 : 1;
      g.fillRect(rand() * W, rand() * H * 0.38, s, s);
    }

    // Ridges
    const layers = [
      { y: 560, amp: 90,  col: '#52698c' },
      { y: 640, amp: 120, col: '#38506f' },
      { y: 730, amp: 140, col: '#243750' },
      { y: 830, amp: 120, col: '#15222f' },
    ];
    layers.forEach((L, li) => {
      const ph = [rand() * 6, rand() * 6, rand() * 6];
      g.beginPath(); g.moveTo(0, H);
      for (let x = 0; x <= W; x += 4) {
        const y = L.y
          - Math.sin(x / 210 + ph[0]) * L.amp * 0.55
          - Math.sin(x / 83 + ph[1]) * L.amp * 0.28
          - Math.sin(x / 31 + ph[2]) * L.amp * 0.1
          - (li * 6);
        g.lineTo(x, y);
      }
      g.lineTo(W, H); g.closePath();
      g.fillStyle = L.col; g.fill();
    });

    // Fine foreground blades: high-frequency detail that exposes lossy artifacts
    g.lineWidth = 1;
    for (let i = 0; i < 2600; i++) {
      const x = rand() * W;
      const base = H - rand() * 150;
      const len = 30 + rand() * 110;
      const lean = (rand() - 0.5) * 40;
      const tone = 18 + Math.floor(rand() * 70);
      g.strokeStyle = `rgba(${tone},${tone + 22},${tone + 14},${0.45 + rand() * 0.5})`;
      g.beginPath(); g.moveTo(x, base);
      g.quadraticCurveTo(x + lean * 0.4, base - len * 0.6, x + lean, base - len);
      g.stroke();
    }

    // Film grain
    const img = g.getImageData(0, 0, W, H);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (rand() - 0.5) * 26;
      d[i] += n; d[i + 1] += n; d[i + 2] += n;
    }
    g.putImageData(img, 0, 0);
  }

  async function loadSample() {
    paintSample();
    const png = await toBlob(source, 'image/png');
    sourceBytes = png ? png.size : 0;
    sourceKind = 'PNG';
    origLabel.textContent = 'Original (PNG)';
    caption.textContent = 'Sample image, 1600 × 1000. Drop your own image here to try it.';
    resetBtn.hidden = true;
    frameMsg.hidden = true;
    render();
  }

  async function loadUserFile(file) {
    frameMsg.hidden = true;
    if (!file || !file.type.startsWith('image/')) {
      showMessage('That file is not an image. Choose a PNG, JPEG or WebP file.');
      return;
    }
    try {
      let bmp;
      try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
      catch { bmp = await createImageBitmap(file); }
      const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
      source.width = Math.max(1, Math.round(bmp.width * scale));
      source.height = Math.max(1, Math.round(bmp.height * scale));
      const g = source.getContext('2d');
      g.clearRect(0, 0, source.width, source.height);
      g.drawImage(bmp, 0, 0, source.width, source.height);
      if (bmp.close) bmp.close();

      sourceBytes = file.size;
      const ext = (file.name.split('.').pop() || file.type.split('/')[1] || 'file').toUpperCase();
      sourceKind = ext.slice(0, 5);
      origLabel.textContent = `Original (${sourceKind})`;
      const capped = scale < 1 ? `, scaled to ${source.width} × ${source.height} for this demo` : '';
      caption.textContent = `${file.name}, ${bmp.width} × ${bmp.height}${capped}.`;
      resetBtn.hidden = false;
      render();
    } catch {
      showMessage('Your browser could not open that file. Try a PNG, JPEG or WebP image.');
    }
  }

  function showMessage(text) {
    frameMsg.textContent = text;
    frameMsg.hidden = false;
  }

  function selectedType() {
    const el = fmtInputs.find((i) => i.checked);
    return el ? el.value : 'image/webp';
  }

  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; render(); });
  }

  async function render() {
    const my = ++ticket;
    const type = selectedType();
    const q = Number(slider.value);
    qualityOut.textContent = String(q);
    setHeadlineWidth(q);

    const blob = await toBlob(source, type, q / 100);
    if (my !== ticket || !blob) return;

    const url = URL.createObjectURL(blob);
    preview.src = url;
    if (currentUrl) URL.revokeObjectURL(currentUrl);
    currentUrl = url;

    origSize.textContent = fmtBytes(sourceBytes);
    compSize.textContent = fmtBytes(blob.size);
    if (sourceBytes > 0) {
      const pct = Math.round((1 - blob.size / sourceBytes) * 100);
      savedEl.textContent = pct >= 0 ? `${pct}% smaller` : `${Math.abs(pct)}% larger`;
      savedEl.style.color = pct >= 0 ? '' : 'var(--ink)';
    } else {
      savedEl.textContent = '–';
    }
  }

  async function detectEncoders() {
    const probe = document.createElement('canvas');
    probe.width = probe.height = 2;
    probe.getContext('2d').fillRect(0, 0, 2, 2);
    for (const input of fmtInputs) {
      const b = await toBlob(probe, input.value, 0.8);
      if (!b || b.type !== input.value) {
        input.disabled = true;
        input.checked = false;
      }
    }
    if (!fmtInputs.some((i) => i.checked)) {
      const first = fmtInputs.find((i) => !i.disabled);
      if (first) first.checked = true;
    }
  }

  slider.addEventListener('input', schedule);
  slider.addEventListener('change', () => {
    announce.textContent = `Quality ${slider.value}. Compressed size ${compSize.textContent}, ${savedEl.textContent}.`;
  });
  fmtInputs.forEach((i) => i.addEventListener('change', schedule));
  fileInput.addEventListener('change', () => { if (fileInput.files[0]) loadUserFile(fileInput.files[0]); fileInput.value = ''; });
  resetBtn.addEventListener('click', loadSample);

  ['dragenter', 'dragover'].forEach((ev) =>
    stage.addEventListener(ev, (e) => { e.preventDefault(); stage.classList.add('is-over'); }));
  ['dragleave', 'drop'].forEach((ev) =>
    stage.addEventListener(ev, (e) => { e.preventDefault(); stage.classList.remove('is-over'); }));
  stage.addEventListener('drop', (e) => {
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) loadUserFile(f);
  });

  detectEncoders().then(loadSample);

  /* ---------- Downloads ---------- */
  const cta = $('cta');
  const ctaNote = $('cta-note');
  const releaseLine = $('release-line');
  const releasesUrl = `https://github.com/${REPO}/releases/latest`;

  function detectOS() {
    const uaData = navigator.userAgentData;
    const plat = ((uaData && uaData.platform) || navigator.platform || '').toLowerCase();
    const ua = navigator.userAgent.toLowerCase();
    if (/android|iphone|ipad|ipod/.test(ua)) return 'other';
    if (plat.includes('mac') || ua.includes('mac os')) return 'mac';
    if (plat.includes('win') || ua.includes('windows')) return 'windows';
    if (plat.includes('linux') || ua.includes('linux') || ua.includes('x11')) return 'linux';
    return 'other';
  }

  async function macIsIntel() {
    try {
      const uaData = navigator.userAgentData;
      if (uaData && uaData.getHighEntropyValues) {
        const v = await uaData.getHighEntropyValues(['architecture']);
        return v.architecture === 'x86';
      }
    } catch { /* fall through */ }
    return false; // Safari and Firefox do not say; most current Macs are Apple silicon
  }

  function classify(name) {
    const n = name.toLowerCase();
    if (n.endsWith('.dmg')) return /aarch64|arm64/.test(n) ? 'mac-arm' : 'mac-intel';
    if (n.endsWith('-setup.exe')) return 'windows';
    if (n.endsWith('.msi')) return 'windows-msi';
    if (n.endsWith('.appimage')) return 'linux';
    if (n.endsWith('.deb')) return 'linux-deb';
    if (n.endsWith('.rpm')) return 'linux-rpm';
    return null;
  }

  function link(a, href) { a.href = href; a.removeAttribute('aria-disabled'); }

  async function initDownloads() {
    const os = detectOS();
    const intel = os === 'mac' ? await macIsIntel() : false;
    const yourKey = os === 'mac' ? (intel ? 'mac-intel' : 'mac-arm') : os;
    const rows = Object.fromEntries(
      [...document.querySelectorAll('#platforms li')].map((li) => [li.dataset.key, li]));
    if (rows[yourKey]) rows[yourKey].classList.add('is-yours');

    const names = { mac: 'macOS', windows: 'Windows', linux: 'Linux' };
    if (names[os]) cta.textContent = `Download for ${names[os]}`;

    let release;
    try {
      const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`,
        { headers: { Accept: 'application/vnd.github+json' } });
      if (res.status === 404) throw new Error('none');
      if (!res.ok) throw new Error(String(res.status));
      release = await res.json();
    } catch (err) {
      const none = err && err.message === 'none';
      releaseLine.textContent = none
        ? 'The first release is not published yet. Check the repository for updates.'
        : 'Could not load release details. The links below open the releases page.';
      document.querySelectorAll('#platforms .btn').forEach((a) => { a.href = releasesUrl; });
      if (none) {
        document.querySelectorAll('#platforms .btn').forEach((a) => {
          a.setAttribute('aria-disabled', 'true'); a.removeAttribute('href'); a.textContent = 'Not published yet';
        });
      }
      cta.href = none ? '#download' : releasesUrl;
      ctaNote.textContent = none ? 'The first release is not published yet.' : 'Opens the releases page.';
      return;
    }

    const assets = {};
    (release.assets || []).forEach((a) => {
      const k = classify(a.name);
      if (k && !assets[k]) assets[k] = a;
    });

    const tag = release.tag_name || '';
    const when = release.published_at ? new Date(release.published_at).toLocaleDateString('en', { year: 'numeric', month: 'long', day: 'numeric' }) : '';
    releaseLine.textContent = `Latest version ${tag}${when ? `, published ${when}` : ''}.`;

    const fill = (key, mainKey, extras) => {
      const li = rows[key]; if (!li) return;
      const main = assets[mainKey];
      const btn = li.querySelector('.btn');
      const sub = li.querySelector('.plat span');
      if (main) {
        link(btn, main.browser_download_url);
        btn.textContent = 'Download';
        btn.setAttribute('aria-label', `Download ${main.name}`);
        sub.textContent = `${main.name}, ${fmtBytes(main.size)}`;
      } else {
        btn.setAttribute('aria-disabled', 'true'); btn.removeAttribute('href');
        btn.textContent = 'Not in this release';
      }
      const grab = li.querySelector('.grab');
      grab.querySelectorAll('.alt').forEach((n) => n.remove());
      extras.forEach(([k, label]) => {
        if (!assets[k]) return;
        const a = document.createElement('a');
        a.className = 'alt'; a.textContent = label; a.href = assets[k].browser_download_url;
        grab.appendChild(a);
      });
    };
    fill('mac-arm', 'mac-arm', []);
    fill('mac-intel', 'mac-intel', []);
    fill('windows', 'windows', [['windows-msi', 'MSI package']]);
    fill('linux', 'linux', [['linux-deb', '.deb'], ['linux-rpm', '.rpm']]);

    const hero = assets[yourKey === 'linux' ? 'linux' : yourKey];
    if (hero) {
      cta.href = hero.browser_download_url;
      ctaNote.textContent = os === 'mac'
        ? `${intel ? 'Intel' : 'Apple silicon'} build, ${fmtBytes(hero.size)}. Using a different Mac? See all downloads.`
        : `${fmtBytes(hero.size)}, version ${tag}.`;
    } else {
      cta.href = '#download';
      ctaNote.textContent = 'Pick your system below.';
    }
  }

  initDownloads();
})();
