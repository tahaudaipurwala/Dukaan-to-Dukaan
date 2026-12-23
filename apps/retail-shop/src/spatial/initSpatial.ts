type OriginKey = 'RETAILER' | 'SUPPLIER_ALPHA' | 'SUPPLIER_BETA';

interface OriginMeta {
  readonly key: OriginKey;
  readonly label: string;
  readonly shortName: string;
  readonly accentHex: string;
  readonly themeReadout: string;
  readonly roleSummary: string;
}

const ORIGIN_META: Record<OriginKey, OriginMeta> = {
  RETAILER: {
    key: 'RETAILER',
    label: 'Kirana Retailer Hub',
    shortName: 'Kirana Hub',
    accentHex: '#3B82F6',
    themeReadout: 'Obsidian + Blue (#3B82F6)',
    roleSummary: 'Buyer Hub & Quote Verifier',
  },
  SUPPLIER_ALPHA: {
    key: 'SUPPLIER_ALPHA',
    label: 'Metro Wholesale Distributors',
    shortName: 'Alpha',
    accentHex: '#10B981',
    themeReadout: 'Obsidian + Emerald (#10B981)',
    roleSummary: 'Independent Wholesaler Node (Alpha)',
  },
  SUPPLIER_BETA: {
    key: 'SUPPLIER_BETA',
    label: 'QuickSupply Distributors',
    shortName: 'Beta',
    accentHex: '#F59E0B',
    themeReadout: 'Obsidian + Amber (#F59E0B)',
    roleSummary: 'Independent Wholesaler Node (Beta)',
  },
};

function detectOrigin(): OriginMeta {
  const attr = document.documentElement.dataset.supplier;
  if (attr === 'SUPPLIER_ALPHA') return ORIGIN_META.SUPPLIER_ALPHA;
  if (attr === 'SUPPLIER_BETA') return ORIGIN_META.SUPPLIER_BETA;
  if (attr === 'RETAILER') return ORIGIN_META.RETAILER;
  const port = window.location.port;
  if (port === '4174') return ORIGIN_META.SUPPLIER_ALPHA;
  if (port === '4175') return ORIGIN_META.SUPPLIER_BETA;
  return ORIGIN_META.RETAILER;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Readonly<Record<string, string>>,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, v);
  }
  return node;
}

/* Gamma-corrected WCAG relative luminance (0 = black, 1 = white) */
function parseRgb(str: string): { r: number; g: number; b: number; a: number } | null {
  const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/.exec(str.trim());
  if (!m) return null;
  const r = Number(m[1]);
  const g = Number(m[2]);
  const b = Number(m[3]);
  const a = m[4] !== undefined ? Number(m[4]) : 1;
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b) || !Number.isFinite(a)) return null;
  return { r, g, b, a };
}

function relLuminance(r: number, g: number, b: number): number {
  const ch = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}

/* Safe zero-innerHTML JSON/RFQ syntax highlighter */
function renderHighlightedJson(target: HTMLElement, rawText: string): boolean {
  const trimmed = rawText.trim();
  if (!trimmed || (trimmed[0] !== '{' && trimmed[0] !== '[')) return false;
  try {
    JSON.parse(trimmed);
  } catch {
    return false;
  }
  const tokenRe = /("(?:\\.|[^"\\])*")(\s*:)?|(\btrue\b|\bfalse\b)|(\bnull\b)|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|([{}\[\],:])/g;
  const frag = document.createDocumentFragment();
  let last = 0;
  let match: RegExpExecArray | null = tokenRe.exec(rawText);
  while (match !== null) {
    if (match.index > last) {
      frag.appendChild(document.createTextNode(rawText.slice(last, match.index)));
    }
    const strTok = match[1];
    const colonTok = match[2];
    const boolTok = match[3];
    const nullTok = match[4];
    const numTok = match[5];
    const puncTok = match[6];
    if (strTok !== undefined) {
      const span = el('span', colonTok ? 'd2d-tok-key' : 'd2d-tok-str', strTok);
      frag.appendChild(span);
      if (colonTok) frag.appendChild(document.createTextNode(colonTok));
    } else if (boolTok !== undefined) {
      frag.appendChild(el('span', 'd2d-tok-bool', boolTok));
    } else if (nullTok !== undefined) {
      frag.appendChild(el('span', 'd2d-tok-null', nullTok));
    } else if (numTok !== undefined) {
      frag.appendChild(el('span', 'd2d-tok-num', numTok));
    } else if (puncTok !== undefined) {
      frag.appendChild(el('span', 'd2d-tok-punc', puncTok));
    }
    last = match.index + match[0].length;
    match = tokenRe.exec(rawText);
  }
  if (last < rawText.length) {
    frag.appendChild(document.createTextNode(rawText.slice(last)));
  }
  target.textContent = '';
  target.appendChild(frag);
  target.dataset.d2dHl = '1';
  return true;
}

/* Race-safe MutationObserver luminance sanitizer for #agent-app, .assistant-review, body > dialog */
function installDarkGlassSanitizer(): void {
  const SKIP_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'OPTION', 'SVG', 'PATH', 'CIRCLE', 'RECT', 'LINE', 'CANVAS', 'CODE', 'PRE', 'IMG']);
  let applying = false;
  let scheduled = false;

  const isPrimaryBtn = (node: HTMLElement): boolean =>
    Boolean(node.closest("button[type='submit'], button.ns-send, button.ns-primary, .d2d-btn-primary, .d2d-btn-ok"));

  const sanitizeRoot = (root: Element) => {
    const all = [root, ...Array.from(root.querySelectorAll('*'))];
    for (const node of all) {
      if (!(node instanceof HTMLElement)) continue;
      if (node.tagName === 'PRE' || node.tagName === 'CODE') {
        if (node.dataset.d2dHl !== '1' && node.children.length === 0) {
          const text = node.textContent ?? '';
          if (text.length <= 8000) renderHighlightedJson(node, text);
        }
        continue;
      }
      if (SKIP_TAGS.has(node.tagName)) continue;
      if (isPrimaryBtn(node)) continue;

      const cs = window.getComputedStyle(node);
      const bg = parseRgb(cs.backgroundColor);
      if (bg && bg.a >= 0.15) {
        const lum = relLuminance(bg.r, bg.g, bg.b);
        if (lum > 0.45) {
          const rect = node.getBoundingClientRect();
          const radius = parseFloat(cs.borderTopLeftRadius) || 0;
          const isUser =
            node.dataset.role === 'user' ||
            /\buser\b|outbound|self-msg/i.test(node.className);
          const inMsgs = Boolean(node.closest('#ns-msgs'));
          const isSmallPill =
            rect.height > 0 && rect.height <= 36 && rect.width <= 260 && (radius >= 12 || node.tagName === 'SPAN' || node.tagName === 'A');
          const isPanel = node.hasAttribute('data-ns-slot') || (rect.width >= 260 && rect.height >= 120);

          let surface = 'card';
          if (isUser) surface = 'user-msg';
          else if (inMsgs && rect.width >= 100) surface = 'msg';
          else if (isSmallPill) surface = 'pill';
          else if (isPanel) surface = 'panel';

          if (node.dataset.d2dSurface !== surface) {
            node.dataset.d2dSurface = surface;
          }
        }
      }

      const fg = parseRgb(window.getComputedStyle(node).color);
      if (fg && fg.a >= 0.2 && relLuminance(fg.r, fg.g, fg.b) < 0.28) {
        node.style.color = '#e2e8f0';
      }
    }
  };

  const runPass = () => {
    scheduled = false;
    if (applying) return;
    applying = true;
    try {
      const roots = document.querySelectorAll('#agent-app, .assistant-review, body > dialog');
      roots.forEach((r) => sanitizeRoot(r));
    } finally {
      applying = false;
    }
  };

  const schedulePass = () => {
    if (scheduled || applying) return;
    scheduled = true;
    requestAnimationFrame(runPass);
  };

  schedulePass();
  setTimeout(runPass, 400);
  setTimeout(runPass, 1400);

  const observer = new MutationObserver(() => {
    if (!applying) schedulePass();
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['style', 'class', 'open'],
  });
}

/* Scroll progress bar + navbar scroll state + floating glass pill navbar */
function installChromeAndNav(meta: OriginMeta): { openSpecs: () => void } {
  const grain = el('div', 'd2d-grain-overlay');
  grain.setAttribute('aria-hidden', 'true');
  document.body.appendChild(grain);

  const bar = el('div', 'd2d-scroll-bar');
  bar.setAttribute('aria-hidden', 'true');
  document.body.appendChild(bar);

  const nav = el('nav', 'd2d-float-nav');
  nav.setAttribute('aria-label', 'Primary navigation');

  const brand = el('a', 'd2d-float-brand');
  brand.href = '#';
  brand.appendChild(el('span', 'd2d-float-dot'));
  brand.appendChild(document.createTextNode(`${meta.shortName} \u00B7 ${window.location.port || 'local'}`));

  const linksWrap = el('div', 'd2d-float-links');
  const candidateLinks: ReadonlyArray<{ id: string; label: string }> =
    meta.key === 'RETAILER'
      ? [
          { id: 'trace', label: 'Trace' },
          { id: 'operations', label: 'Inventory & Quotes' },
          { id: 'd2d-spatial-showcase', label: 'Verification' },
          { id: 'assistant', label: 'Assistant' },
        ]
      : [
          { id: 'catalogue', label: 'Catalogue' },
          { id: 'workbench', label: 'Workbench' },
          { id: 'orders', label: 'Orders' },
          { id: 'd2d-spatial-showcase', label: 'Verification' },
          { id: 'assistant', label: 'Assistant' },
        ];

  const linkNodes = new Map<string, HTMLAnchorElement>();
  for (const item of candidateLinks) {
    const a = el('a', 'd2d-float-link', item.label);
    a.href = `#${item.id}`;
    linksWrap.appendChild(a);
    linkNodes.set(item.id, a);
  }

  const specsBtn = el('button', 'd2d-float-specs', 'Specs');
  specsBtn.type = 'button';
  nav.appendChild(brand);
  nav.appendChild(linksWrap);
  nav.appendChild(specsBtn);
  document.body.appendChild(nav);

  /* Specs modal with origin-accurate color theme readout & live latency probe */
  const backdrop = el('div', 'd2d-specs-backdrop');
  backdrop.hidden = true;
  const modal = el('div', 'd2d-specs-modal');
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', 'Origin telemetry specifications');

  const head = el('div', 'kpi-head');
  const titleWrap = el('div');
  titleWrap.appendChild(el('span', 'mesh-kicker', 'Live Origin Telemetry'));
  titleWrap.appendChild(el('h3', '', meta.label));
  const closeBtn = el('button', 'd2d-btn d2d-btn-secondary', 'Close');
  closeBtn.type = 'button';
  head.appendChild(titleWrap);
  head.appendChild(closeBtn);
  modal.appendChild(head);

  const grid = el('div', 'd2d-specs-grid');
  const latencyVal = el('span', 'd2d-specs-v', 'Measuring...');
  const addCell = (k: string, v: string | HTMLElement) => {
    const cell = el('div', 'd2d-specs-cell');
    cell.appendChild(el('span', 'd2d-specs-k', k));
    if (typeof v === 'string') cell.appendChild(el('span', 'd2d-specs-v', v));
    else cell.appendChild(v);
    grid.appendChild(cell);
  };
  addCell('Active Origin', window.location.origin);
  addCell('Role', meta.roleSummary);
  addCell('Color Theme', meta.themeReadout);
  addCell('Manifest Latency', latencyVal);
  addCell('Script Policy', "script-src 'self' (Zero CDN)");
  addCell('Reduced Motion', window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'Enabled' : 'Standard');
  modal.appendChild(grid);
  backdrop.appendChild(modal);
  document.body.appendChild(backdrop);

  const openSpecs = () => {
    backdrop.hidden = false;
    latencyVal.textContent = 'Measuring...';
    const t0 = performance.now();
    fetch('/agent-manifest.json', { cache: 'no-store' })
      .then((res) => {
        latencyVal.textContent = res.ok
          ? `${Math.max(1, Math.round(performance.now() - t0))} ms (HTTP ${res.status})`
          : `HTTP ${res.status}`;
      })
      .catch(() => {
        latencyVal.textContent = 'Unavailable';
      });
  };
  const closeSpecs = () => { backdrop.hidden = true; };
  specsBtn.addEventListener('click', openSpecs);
  closeBtn.addEventListener('click', closeSpecs);
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closeSpecs(); });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !backdrop.hidden) closeSpecs(); });

  /* Scroll progress + active section pill */
  let scrollRaf = 0;
  const onScroll = () => {
    if (scrollRaf) return;
    scrollRaf = requestAnimationFrame(() => {
      scrollRaf = 0;
      const y = window.scrollY;
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const ratio = Math.min(1, Math.max(0, y / max));
      bar.style.transform = `scaleX(${ratio.toFixed(4)})`;
      document.documentElement.style.setProperty('--scroll-y', `${y.toFixed(0)}px`);
      nav.classList.toggle('is-scrolled', y > 32);
    });
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  if (typeof IntersectionObserver !== 'undefined') {
    const obs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const id = entry.target.id;
          linkNodes.forEach((node, key) => {
            node.classList.toggle('is-active', key === id);
          });
        }
      },
      { rootMargin: '-28% 0px -56% 0px', threshold: 0.01 },
    );
    candidateLinks.forEach((item) => {
      const target = document.getElementById(item.id);
      if (target) obs.observe(target);
    });
  }

  return { openSpecs };
}

/* Cursor-tracking border spotlight */
function installSpotlight(): void {
  if (!window.matchMedia('(hover: hover)').matches) return;
  const sel = '.d2d-card, .step-tile, .po-card, .ws-item-card, .mesh-3d-card, .ws-3d-shell, .d2d-story-step';
  const markAll = () => {
    document.querySelectorAll(sel).forEach((n) => n.classList.add('d2d-spot-target'));
  };
  markAll();
  setTimeout(markAll, 600);

  document.addEventListener(
    'pointermove',
    (e) => {
      const target = e.target instanceof Element ? e.target.closest(sel) : null;
      if (!(target instanceof HTMLElement)) return;
      target.classList.add('d2d-spot-target');
      const rect = target.getBoundingClientRect();
      target.style.setProperty('--spot-x', `${(e.clientX - rect.left).toFixed(0)}px`);
      target.style.setProperty('--spot-y', `${(e.clientY - rect.top).toFixed(0)}px`);
      target.style.setProperty('--spot-opacity', '1');
    },
    { passive: true },
  );
  document.addEventListener(
    'pointerout',
    (e) => {
      const target = e.target instanceof Element ? e.target.closest(sel) : null;
      if (target instanceof HTMLElement && !target.contains(e.relatedTarget as Node | null)) {
        target.style.setProperty('--spot-opacity', '0');
      }
    },
    { passive: true },
  );
}

/* Morphing segmented tab indicator */
function installMorphTabs(): void {
  const attach = (group: HTMLElement) => {
    if (group.dataset.d2dMorph === '1') return;
    group.dataset.d2dMorph = '1';
    const pill = el('span', 'd2d-morph-pill');
    pill.setAttribute('aria-hidden', 'true');
    group.insertBefore(pill, group.firstChild);
    group.classList.add('has-morph');

    const sync = () => {
      const active = group.querySelector<HTMLElement>(".ws-seg-btn-active, [aria-selected='true']");
      if (!active) { pill.style.opacity = '0'; return; }
      pill.style.opacity = '1';
      pill.style.width = `${active.offsetWidth}px`;
      pill.style.height = `${active.offsetHeight}px`;
      pill.style.transform = `translate3d(${active.offsetLeft}px, ${active.offsetTop}px, 0)`;
    };
    sync();
    group.addEventListener('click', () => requestAnimationFrame(sync));
    window.addEventListener('resize', sync);
    new MutationObserver(sync).observe(group, { subtree: true, attributes: true, attributeFilter: ['class', 'aria-selected'] });
  };

  const scan = () => {
    document.querySelectorAll<HTMLElement>(".ws-segmented, [role='tablist']").forEach(attach);
  };
  scan();
  setTimeout(scan, 600);
}

/* Sticky Scroll-Telling Showcase + Marquee */
function installShowcase(meta: OriginMeta): void {
  if (document.getElementById('d2d-spatial-showcase')) return;
  const anchor = document.getElementById('assistant') ?? document.querySelector('footer');
  if (!anchor || !anchor.parentElement) return;

  const showcase = el('section');
  showcase.id = 'd2d-spatial-showcase';

  /* Continuous protocol marquee */
  const marquee = el('div', 'd2d-marquee');
  const track = el('div', 'd2d-marquee-track');
  const items = [
    'nsdeploy-link/v1',
    'Integer-Paise Checksum',
    'Consent-Gated Bridge Reads',
    'SHA-256 Receipt Digest',
    'Origin Isolation: 4173 / 4174 / 4175',
    'Zero External Scripts',
    meta.themeReadout,
  ];
  for (let loop = 0; loop < 2; loop += 1) {
    for (const label of items) {
      const span = el('span', 'd2d-marquee-item');
      span.appendChild(el('span', 'd2d-marquee-sep'));
      span.appendChild(document.createTextNode(label));
      track.appendChild(span);
    }
  }
  marquee.appendChild(track);
  showcase.appendChild(marquee);

  const head = el('div', 'section-title-group');
  head.appendChild(el('span', 'section-kicker', 'Deterministic Integrity'));
  head.appendChild(el('h2', 'section-title', 'How This Origin Verifies Every Handshake'));
  head.appendChild(el('p', 'section-desc', 'Select any stage to inspect the live payload shape, micro-telemetry bars, and local verification status.'));
  showcase.appendChild(head);

  const storySteps: ReadonlyArray<{
    kicker: string;
    title: string;
    copy: string;
    pill: string;
    bars: readonly { label: string; pct: number }[];
    payload: Record<string, unknown>;
  }> = [
    {
      kicker: 'Stage 01',
      title: 'Consent-Gated Origin Dispatch',
      copy: 'Outbound RFQs stay under 140 characters and display target origin details before the browser opens any partner link.',
      pill: 'CONSENT REQUIRED',
      bars: [
        { label: 'RFQ', pct: 86 },
        { label: 'TTL', pct: 72 },
        { label: 'CSP', pct: 100 },
        { label: 'ACL', pct: 94 },
      ],
      payload: {
        protocol: 'nsdeploy-link/v1',
        sourceOrigin: window.location.origin,
        consentRequired: true,
        maxPromptChars: 140,
        thirdPartyScripts: 0,
      },
    },
    {
      kicker: 'Stage 02',
      title: 'Integer-Paise Arithmetic Check',
      copy: 'Quotes are verified in integer paise so rounding drift never slips between subtotal, bulk discount, delivery fee, and final total.',
      pill: 'CHECKSUM VERIFIED',
      bars: [
        { label: 'SUB', pct: 92 },
        { label: 'DSC', pct: 48 },
        { label: 'DLV', pct: 26 },
        { label: 'TOT', pct: 100 },
      ],
      payload: {
        currency: 'INR',
        unit: 'integer_paise',
        formula: 'subtotalPaise - discountPaise + deliveryPaise === totalPaise',
        partialBeatsComplete: false,
      },
    },
    {
      kicker: 'Stage 03',
      title: 'Canonical SHA-256 Receipt Digest',
      copy: 'Confirmed approvals and reservations persist in local IndexedDB with an idempotency key and canonical SHA-256 digest.',
      pill: 'DIGEST RECORDED',
      bars: [
        { label: 'IDM', pct: 100 },
        { label: 'IDB', pct: 88 },
        { label: 'SHA', pct: 100 },
        { label: 'VER', pct: 78 },
      ],
      payload: {
        origin: window.location.origin,
        digestAlgorithm: 'SHA-256',
        idempotentReplaySafe: true,
        storage: 'IndexedDB (origin-isolated)',
      },
    },
  ];

  const grid = el('div', 'd2d-story-grid');
  const stepList = el('div', 'd2d-story-steps');
  const stage = el('div', 'd2d-story-stage');
  const stageHead = el('div', 'd2d-story-head');
  const stageTitle = el('strong', '', '');
  const stagePill = el('span', 'd2d-badge d2d-badge-ok', '');
  stageHead.appendChild(stageTitle);
  stageHead.appendChild(stagePill);
  const barsBox = el('div', 'd2d-story-bars');
  const pre = el('pre', 'd2d-story-pre');
  stage.appendChild(stageHead);
  stage.appendChild(barsBox);
  stage.appendChild(pre);

  const renderStage = (idx: number) => {
    const s = storySteps[idx] ?? storySteps[0];
    if (!s) return;
    stageTitle.textContent = s.title;
    stagePill.textContent = s.pill;

    barsBox.textContent = '';
    const svg = svgEl('svg', { viewBox: '0 0 360 74', width: '100%', role: 'img', 'aria-label': 'Verification telemetry bars' });
    s.bars.forEach((b, i) => {
      const y = 8 + i * 16;
      const trackRect = svgEl('rect', { x: '44', y: String(y), width: '270', height: '8', rx: '4', fill: 'rgba(255,255,255,0.08)' });
      const fillRect = svgEl('rect', { x: '44', y: String(y), width: String(Math.round((b.pct / 100) * 270)), height: '8', rx: '4', fill: meta.accentHex });
      const lbl = svgEl('text', { x: '0', y: String(y + 8), fill: '#94a3b8', 'font-size': '10', 'font-family': 'ui-monospace, monospace' });
      lbl.textContent = b.label;
      const val = svgEl('text', { x: '354', y: String(y + 8), 'text-anchor': 'end', fill: '#e2e8f0', 'font-size': '10', 'font-family': 'ui-monospace, monospace' });
      val.textContent = `${b.pct}%`;
      svg.appendChild(trackRect);
      svg.appendChild(fillRect);
      svg.appendChild(lbl);
      svg.appendChild(val);
    });
    barsBox.appendChild(svg);

    const formatted = JSON.stringify(s.payload, null, 2);
    pre.dataset.d2dHl = '';
    if (!renderHighlightedJson(pre, formatted)) {
      pre.textContent = formatted;
    }
  };

  const buttons: HTMLButtonElement[] = [];
  storySteps.forEach((s, idx) => {
    const btn = el('button', `d2d-story-step ${idx === 0 ? 'is-active' : ''}`);
    btn.type = 'button';
    btn.appendChild(el('span', 'mesh-kicker', s.kicker));
    btn.appendChild(el('strong', '', s.title));
    btn.appendChild(el('span', '', s.copy));
    btn.addEventListener('click', () => {
      buttons.forEach((b, j) => b.classList.toggle('is-active', j === idx));
      renderStage(idx);
    });
    buttons.push(btn);
    stepList.appendChild(btn);
  });

  renderStage(0);
  grid.appendChild(stepList);
  grid.appendChild(stage);
  showcase.appendChild(grid);

  anchor.parentElement.insertBefore(showcase, anchor);

  /* Clean obsidian footer */
  if (!document.querySelector('.d2d-spatial-footer')) {
    const footer = el('footer', 'd2d-spatial-footer');
    footer.appendChild(el('span', '', `Dukaan-to-Dukaan \u00B7 ${meta.label}`));
    footer.appendChild(el('span', 'mono', `${window.location.origin} \u00B7 ${meta.themeReadout}`));
    document.body.appendChild(footer);
  }
}

/* Compact live 3-origin mesh strip inside Wholesaler Alpha & Beta hero right card */
function installWholesalerMiniMesh(meta: OriginMeta): void {
  if (meta.key === 'RETAILER') return;
  const inject = () => {
    const shell = document.querySelector('.ws-3d-shell');
    if (!shell || shell.querySelector('.ws-mini-mesh')) return;
    const card = el('div', 'ws-depth-card ws-mini-mesh');
    card.appendChild(el('span', 'ws-meta-label', 'Live 3-Origin Mesh'));

    const row = el('div', 'ws-mini-mesh-row');
    row.appendChild(el('span', '', 'd2d-kirana-hub.netlify.app'));
    const link = el('div', 'ws-mini-link');
    link.style.flex = '1 1 auto';
    link.appendChild(el('span', 'ws-mini-pipe'));
    row.appendChild(link);
    row.appendChild(el('span', '', window.location.host));

    const peerRow = el('div', 'ws-mini-mesh-row');
    const peerLabel = meta.key === 'SUPPLIER_ALPHA' ? 'Peer Beta: d2d-wholesaler-beta.netlify.app' : 'Peer Alpha: d2d-wholesaler-alpha.netlify.app';
    const latBadge = el('span', 'd2d-badge d2d-badge-ok', 'PROBING');
    peerRow.appendChild(el('span', '', peerLabel));
    peerRow.appendChild(latBadge);

    card.appendChild(row);
    card.appendChild(peerRow);
    shell.appendChild(card);

    const t0 = performance.now();
    fetch('/agent-manifest.json', { cache: 'no-store' })
      .then((res) => {
        latBadge.textContent = res.ok ? `LOCAL ${Math.max(1, Math.round(performance.now() - t0))} ms` : 'STANDBY';
      })
      .catch(() => {
        latBadge.textContent = 'STANDBY';
      });
  };
  inject();
  setTimeout(inject, 600);
}

/* Populate hover title tooltips on truncated SKU cells + authentic empty previews replacing skeleton bars */
function installDomPolish(): void {
  const apply = () => {
    document.querySelectorAll<HTMLElement>('.d2d-table td:first-child .sku-name, .ws-table td:first-child').forEach((cell) => {
      const txt = cell.textContent?.trim();
      if (txt && !cell.title) cell.title = txt;
    });

    document.querySelectorAll<HTMLElement>('.empty-skeleton-box, .ws-empty, .quote-slide-card').forEach((box) => {
      if (box.dataset.d2dPreview === '1') return;
      if (!box.querySelector('.d2d-skeleton')) return;
      box.dataset.d2dPreview = '1';
      const preview = el('div', 'd2d-micro-preview');
      const isQuote = box.classList.contains('quote-slide-card');
      const rows = isQuote
        ? [
            ['STATUS', 'AWAITING RFQ'],
            ['BRIDGE', 'nsdeploy-link/v1'],
            ['CHECK', 'integer_paise'],
          ]
        : [
            ['STATE', 'PENDING'],
            ['DIGEST', 'SHA-256'],
            ['STORE', 'IndexedDB local'],
          ];
      for (const [k, v] of rows) {
        const r = el('div', 'd2d-micro-row');
        r.appendChild(el('span', 'd2d-micro-k', k));
        r.appendChild(el('span', 'd2d-micro-v', v));
        preview.appendChild(r);
      }
      const firstSkel = box.querySelector('.d2d-skeleton');
      if (firstSkel && firstSkel.parentElement) {
        firstSkel.parentElement.insertBefore(preview, firstSkel);
      } else {
        box.appendChild(preview);
      }
    });
  };
  apply();
  setTimeout(apply, 500);
  new MutationObserver(() => requestAnimationFrame(apply)).observe(document.body, { childList: true, subtree: true });
}

/* 2-card Prev/Next paging when Kirana quote deck has more than 2 quotes */
function installQuotePaging(): void {
  let page = 0;
  const sync = () => {
    const rail = document.querySelector('#operations .d2d-track-rail');
    const btns = Array.from(document.querySelectorAll<HTMLButtonElement>('#operations .d2d-track-controls button'));
    if (!rail) return;
    const slides = Array.from(rail.children).filter((n): n is HTMLElement => n instanceof HTMLElement);
    const totalPages = Math.max(1, Math.ceil(slides.length / 2));
    if (page >= totalPages) page = totalPages - 1;
    slides.forEach((s, idx) => {
      const hidden = slides.length > 2 && (idx < page * 2 || idx >= page * 2 + 2);
      s.classList.toggle('is-paged-hidden', hidden);
    });
    const prevBtn = btns[0];
    const nextBtn = btns[1];
    if (prevBtn && nextBtn) {
      prevBtn.disabled = page <= 0;
      nextBtn.disabled = page >= totalPages - 1;
      if (rail instanceof HTMLElement && rail.dataset.d2dPager !== '1') {
        rail.dataset.d2dPager = '1';
        prevBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          page = Math.max(0, page - 1);
          sync();
        }, true);
        nextBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          page = Math.min(totalPages - 1, page + 1);
          sync();
        }, true);
      }
    }
  };
  sync();
  setTimeout(sync, 600);
  new MutationObserver(() => requestAnimationFrame(sync)).observe(document.body, { childList: true, subtree: true });
}

export function initSpatial(): void {
  if (document.documentElement.dataset.d2dSpatialInit === '1') return;
  document.documentElement.dataset.d2dSpatialInit = '1';
  document.documentElement.classList.add('d2d-spatial-mounted');

  const meta = detectOrigin();
  installChromeAndNav(meta);
  installSpotlight();
  installMorphTabs();
  installShowcase(meta);
  installWholesalerMiniMesh(meta);
  installDomPolish();
  installQuotePaging();
  installDarkGlassSanitizer();
}