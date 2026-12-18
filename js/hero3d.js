(() => {
'use strict';
/**
 * MediMenu AI — Phase 9B Cinematic Multilayer Burger Video + Botanical Tikka Engine (js/hero3d.js)
 *
 * Timeline (14.8s Drift-Free Loop synchronized to `<video>.currentTime` & `requestVideoFrameCallback`):
 *  - Scene 01 (0.0 - 1.5s): Food Detection — 3-layer seamless flame burger + champagne gold brackets & scan
 *  - Scene 02 (1.5 - 3.0s): Ingredient Analysis — 4 accurate warm ivory/gold SVG connectors (Bun->Carbs, Cheese->Fat, Patty->Protein, Lettuce->Fibre)
 *  - Scene 03 (3.0 - 4.5s): Burger Assembly — Labels retract, gold points converge, expanding amber-gold impact ring
 *  - Scene 04 (4.5 - 9.2s): Nutrition Reveal — Whole-meal USDA `beef-burger` cards outside food + compact Insights panel (brief hold 8.0-9.2s)
 *  - Transition (8.6 - 9.8s): Billowing smoke sweep & amber-to-forest-green lighting shift (1000ms)
 *  - Scene 05 (9.2 - 14.8s): Uncropped Centered Grilled Chicken Tikka & Fresh Vegetables + Health Visuals
 */

const BURGER_HOLD_START = 8.0;
const TIKKA_START = 9.2;
const HEALTH_SUB_START = 12.1;
const CYCLE_DURATION = 14.8;

const SCENES = [
  { start: 0.0, end: 1.5, num: '01', label: 'Food Detection', wordA: 'KNOW YOUR', wordB: 'BITE', mood: 'burger' },
  { start: 1.5, end: 3.0, num: '02', label: 'Ingredient Analysis', wordA: 'KNOW YOUR', wordB: 'BITE', mood: 'burger' },
  { start: 3.0, end: 4.5, num: '03', label: 'Burger Assembly', wordA: 'KNOW YOUR', wordB: 'BITE', mood: 'burger' },
  { start: 4.5, end: 9.2, num: '04', label: 'Nutrition Reveal', wordA: 'KNOW YOUR', wordB: 'BITE', mood: 'burger' },
  { start: 9.2, end: 14.8, num: '05', label: 'Grilled Tikka & Balanced Meal', wordA: 'FRESH. GRILLED.', wordB: 'BALANCED.', mood: 'tikka' }
];

// Calibrated to actual portrait 9:16 assets/videos/burger.mp4 frame coordinates — 4 non-crossing connectors strictly inside food parts
const BURGER_INGREDIENTS = [
  {
    id: 'bun',
    title: 'Burger Bun',
    nutrient: 'Carbohydrates',
    color: '#FFF2DB',
    vx: 0.44,
    vyStart: 0.165,
    vyAssemble: 0.26,
    pos: [0.12, 0.18],
    mPos: [0.22, 0.14],
    staggerStart: 1.48
  },
  {
    id: 'cheese',
    title: 'Cheese',
    nutrient: 'Fat',
    color: '#FFD477',
    vx: 0.56,
    vyStart: 0.275,
    vyAssemble: 0.36,
    pos: [0.88, 0.24],
    mPos: [0.78, 0.16],
    staggerStart: 1.62
  },
  {
    id: 'patty',
    title: 'Meat Patty',
    nutrient: 'Protein',
    color: '#FFB648',
    vx: 0.42,
    vyStart: 0.37,
    vyAssemble: 0.445,
    pos: [0.12, 0.44],
    mPos: [0.22, 0.35],
    staggerStart: 1.76
  },
  {
    id: 'lettuce',
    title: 'Lettuce & Veggies',
    nutrient: 'Dietary Fibre',
    color: '#9EC65B',
    vx: 0.57,
    vyStart: 0.70,
    vyAssemble: 0.61,
    pos: [0.88, 0.62],
    mPos: [0.78, 0.42],
    staggerStart: 1.90
  }
];

// Whole-meal USDA `beef-burger` values from data/foods.json (240 g Est. serving) — positioned cleanly outside burger silhouette (Desktop margins, Mobile below-food rows)
const BURGER_NUTRIENTS = [
  { id: 'cal', label: 'Calories', unit: 'kcal', target: 610, decimals: 0, pct: 31, color: '#FF7624', pos: [0.12, 0.16], mPos: [0.14, 354], tip: 'Whole burger est. 610 kcal per 240 g serving (USDA ref.)' },
  { id: 'pro', label: 'Protein', unit: 'g', target: 31.0, decimals: 0, pct: 62, color: '#FFB648', pos: [0.12, 0.32], mPos: [0.38, 354], tip: 'Whole burger est. 31 g protein (62% of 50 g DV ref.)' },
  { id: 'carb', label: 'Carbs', unit: 'g', target: 41.0, decimals: 0, pct: 15, color: '#FFF2DB', pos: [0.12, 0.48], mPos: [0.62, 354], tip: 'Whole burger est. 41 g carbohydrates (15% of 275 g DV ref.)' },
  { id: 'fat', label: 'Total Fat', unit: 'g', target: 35.0, decimals: 0, pct: 45, color: '#FFD477', pos: [0.12, 0.64], mPos: [0.86, 354], tip: 'Whole burger est. 35 g total fat including 14.2 g saturated fat' },
  { id: 'fib', label: 'Fibre', unit: 'g', target: 2.0, decimals: 1, pct: 7, color: '#9EC65B', pos: [0.88, 0.14], mPos: [0.25, 418], tip: 'Whole burger est. 2.0 g dietary fibre from lettuce & tomato' },
  { id: 'sod', label: 'Sodium', unit: 'mg', target: 1160, decimals: 0, pct: 50, color: '#FF7624', pos: [0.88, 0.28], mPos: [0.50, 418], tip: 'Whole burger est. 1,160 mg sodium — 50% Daily Value (High Sodium awareness)' },
  { id: 'sug', label: 'Sugar', unit: 'g', target: 7.2, decimals: 1, pct: 22, color: '#FFF2DB', pos: [0.88, 0.42], mPos: [0.75, 418], tip: 'Whole burger est. 7.2 g total sugar across bun and sauce' }
];

// Outer-orbit botanical vegetable & herb cutouts around Grilled Chicken Tikka (never covering central chicken pieces)
const TIKKA_INGREDIENT_SPECS = [
  { id: 'ing-cor1', src: 'assets/images/food/ing-coriander.webp', alt: 'Fresh coriander sprig', basePos: [-0.40, -0.34], enterFrom: [-0.54, -0.46], speed: 0.9, rotSpeed: 18, blur: 0, size: 68 },
  { id: 'ing-tom1', src: 'assets/images/food/ing-tomato.webp', alt: 'Cherry tomato cutout', basePos: [0.41, -0.32], enterFrom: [0.54, -0.44], speed: 0.85, rotSpeed: 24, blur: 0, size: 64 },
  { id: 'ing-lem1', src: 'assets/images/food/ing-lemon.webp', alt: 'Fresh lemon slice', basePos: [0.42, 0.26], enterFrom: [0.54, 0.40], speed: 1.05, rotSpeed: -20, blur: 0, size: 66 },
  { id: 'ing-bro1', src: 'assets/images/food/ing-broccoli.webp', alt: 'Steamed broccoli floret', basePos: [-0.41, 0.22], enterFrom: [-0.54, 0.36], speed: 0.95, rotSpeed: 16, blur: 0, size: 74 },
  { id: 'ing-cuc1', src: 'assets/images/food/ing-cucumber.webp', alt: 'Sliced cucumber wheels', basePos: [0.39, -0.02], enterFrom: [0.54, 0.04], speed: 0.88, rotSpeed: -18, blur: 0, size: 68 }
];

let activeHeroController = null;

function clamp(v, min = 0, max = 1) {
  return Math.max(min, Math.min(max, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function easeOutCubic(x) {
  const t = clamp(x);
  return 1 - Math.pow(1 - t, 3);
}

function easeOutBack(x) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const t = clamp(x);
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function mountHero3D({ onExploreAlternatives } = {}) {
  destroyHero3D();

  const heroSection = document.getElementById('top');
  const stageEl = document.getElementById('hero-3d-stage');
  const bgCanvas = document.getElementById('hero-burger-bg-canvas');
  const videoWrap = document.getElementById('hero-burger-video-wrap');
  const burgerVideo = document.getElementById('hero-burger-video');
  const plateTikka = document.getElementById('hero-plate-tikka');
  const platesWrap = stageEl?.querySelector('.hero-plates-wrap');
  const plateShadow = document.getElementById('hero-plate-shadow-real');
  const goldSweep = document.getElementById('hero-gold-shimmer');
  const ingLayer = document.getElementById('hero-ingredients-layer');
  const fxCanvas = document.getElementById('hero-fx-canvas');
  const scanBeam = document.getElementById('hero-scanner-laser');
  const scanBrackets = document.getElementById('burger-scan-brackets');
  const impactRing = document.getElementById('burger-impact-ring');
  const aiStatusEl = document.getElementById('burger-ai-status');
  const aiStatusText = document.getElementById('burger-ai-status-text');
  const svgLinesEl = document.getElementById('hero-svg-lines');
  const ingOverlayEl = document.getElementById('burger-ing-overlay');
  const nutOverlayEl = document.getElementById('hero-explosion-overlay');
  const insightsPanel = document.getElementById('burger-insights-panel');
  const altBtn = document.getElementById('burger-explore-alt-btn');
  const altCardEl = document.getElementById('hero-alt-transform-card');
  const healthDuoEl = document.getElementById('hero-health-duo');
  const healthCaptionEl = document.getElementById('hero-health-caption');
  const posterWordA = document.getElementById('hero-bg-word-a');
  const posterWordB = document.getElementById('hero-bg-word-b');
  const sceneBadgeEl = document.getElementById('hero-scene-pill');
  const pauseBtn = document.getElementById('hero-pause-btn');
  const replayBtn = document.getElementById('hero-replay-btn');
  const tooltipEl = document.getElementById('hero-hover-tooltip');

  if (!stageEl || !burgerVideo || !plateTikka) return null;

  const isReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const state = {
    destroyed: false,
    paused: isReducedMotion,
    elapsed: isReducedMotion ? 6.2 : 0.0,
    lastEpochMs: performance.now(),
    videoDuration: 8.0,
    pointerX: 0,
    pointerY: 0,
    targetX: 0,
    targetY: 0,
    selectedCalloutId: null,
    rafId: null,
    rvfcId: null,
    wallTimerId: null,
    cleanups: []
  };

  if (altBtn) {
    const onAltClick = () => {
      if (typeof onExploreAlternatives === 'function') onExploreAlternatives('beef-burger');
    };
    altBtn.addEventListener('click', onAltClick);
    state.cleanups.push(() => altBtn.removeEventListener('click', onAltClick));
  }

  // Outer-orbit herb & vegetable cutouts for Scene 2 Tikka
  const tikkaIngNodes = [];
  if (ingLayer) {
    ingLayer.innerHTML = '';
    TIKKA_INGREDIENT_SPECS.forEach((spec) => {
      const img = document.createElement('img');
      img.src = spec.src;
      img.alt = spec.alt;
      img.className = 'cinema-ing-cutout';
      img.style.width = `${spec.size}px`;
      img.style.height = 'auto';
      img.loading = 'eager';
      img.style.filter = 'drop-shadow(0 12px 18px rgba(0, 0, 0, 0.36))';
      ingLayer.appendChild(img);
      tikkaIngNodes.push({ el: img, spec });
    });
  }

  // Ingredient Connectors & Gold Anchor Points (1.5 - 3.1s)
  const ingLabelNodes = {};
  const ingLineNodes = {};
  const ingDotNodes = {};
  if (ingOverlayEl && svgLinesEl) {
    ingOverlayEl.innerHTML = '';
    svgLinesEl.innerHTML = '';

    BURGER_INGREDIENTS.forEach((ing) => {
      const pill = document.createElement('div');
      pill.className = 'burger-ing-label';
      pill.innerHTML = `
        <span class="hero-3d-callout-dot" style="background:${ing.color};"></span>
        <span>
          <strong>${ing.title}</strong>
          <small>${ing.nutrient}</small>
        </span>
      `;
      ingOverlayEl.appendChild(pill);
      ingLabelNodes[ing.id] = pill;

      const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      line.setAttribute('fill', 'none');
      line.setAttribute('stroke', ing.color);
      line.setAttribute('stroke-width', '1.35');
      line.setAttribute('stroke-linecap', 'round');
      line.setAttribute('stroke-linejoin', 'round');
      line.setAttribute('stroke-dasharray', '260');
      line.setAttribute('stroke-dashoffset', '260');
      line.setAttribute('opacity', '0');
      svgLinesEl.appendChild(line);
      ingLineNodes[ing.id] = line;

      const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      dot.setAttribute('r', '4.2');
      dot.setAttribute('fill', '#FFD477');
      dot.setAttribute('stroke', '#FFF2DB');
      dot.setAttribute('stroke-width', '1.6');
      dot.setAttribute('opacity', '0');
      svgLinesEl.appendChild(dot);
      ingDotNodes[ing.id] = dot;
    });
  }

  // 7 Whole-Meal Nutritional Cards (4.5 - 9.2s) — NO false individual ingredient lines
  const nutCardNodes = {};
  const ringLen = 2 * Math.PI * 11;
  if (nutOverlayEl) {
    nutOverlayEl.innerHTML = '';
    BURGER_NUTRIENTS.forEach((c) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'burger-nutrient-card';
      btn.setAttribute('data-callout-id', c.id);
      btn.innerHTML = `
        <svg class="burger-nut-ring" viewBox="0 0 28 28" aria-hidden="true">
          <circle cx="14" cy="14" r="11" fill="none" stroke="rgba(255,242,219,0.16)" stroke-width="2.6"/>
          <circle data-arc cx="14" cy="14" r="11" fill="none" stroke="${c.color}" stroke-width="2.6"
                  stroke-dasharray="${ringLen.toFixed(1)}" stroke-dashoffset="${ringLen.toFixed(1)}"
                  stroke-linecap="round" transform="rotate(-90 14 14)"/>
        </svg>
        <span class="burger-nut-meta">
          <small>${c.label} <em>(Est.)</em></small>
          <strong data-val>0 ${c.unit}</strong>
        </span>
      `;
      btn.addEventListener('click', () => {
        state.selectedCalloutId = state.selectedCalloutId === c.id ? null : c.id;
        Object.entries(nutCardNodes).forEach(([k, el]) => el.classList.toggle('is-focused', k === state.selectedCalloutId));
        if (tooltipEl) {
          tooltipEl.textContent = `${c.label}: ${c.tip}`;
          tooltipEl.classList.toggle('is-visible', Boolean(state.selectedCalloutId));
        }
      });
      nutOverlayEl.appendChild(btn);
      nutCardNodes[c.id] = btn;
    });
  }

  // Layer 1 Synchronized Blurred Background Video Canvas + Layer 2/Smoke FX Canvas
  const bgCtx = bgCanvas ? bgCanvas.getContext('2d', { alpha: false }) : null;
  const fxCtx = fxCanvas ? fxCanvas.getContext('2d') : null;

  // Sparse realistic embers (max 12 subtle motes) + smooth smoke lobes for transition & depth
  const emberSeeds = Array.from({ length: 12 }, (_, i) => ({
    phase: i / 12,
    xRel: 0.22 + ((i * 37) % 56) / 100,
    size: 1.4 + (i % 3) * 0.7,
    color: i % 2 === 0 ? '#FFB648' : '#FF7624'
  }));
  const smokeLobes = Array.from({ length: 14 }, (_, i) => ({
    phase: i / 14,
    xRel: 0.14 + (i % 7) * 0.12,
    yRel: 0.25 + Math.floor(i / 7) * 0.42,
    rad: 64 + (i % 4) * 28
  }));
  const steamSeeds = Array.from({ length: 16 }, (_, i) => ({
    phase: i / 16,
    xOff: ((i % 5) - 2) * 24,
    size: 26 + (i % 4) * 12
  }));
  const particleSeeds = Array.from({ length: 18 }, (_, i) => ({
    phase: i / 18,
    lane: (i % 3) - 1,
    r: 2.2 + (i % 3) * 1.1,
    color: i % 3 === 0 ? '#A7CF64' : i % 3 === 1 ? '#F5D66B' : '#FFF4DF'
  }));

  const resizeCanvas = () => {
    if (!stageEl) return;
    const w = stageEl.clientWidth || 680;
    const h = stageEl.clientHeight || 560;
    if (bgCanvas) {
      // Half-res buffer keeps Gaussian blur smooth on ordinary laptops
      bgCanvas.width = Math.max(160, Math.round(w * 0.5));
      bgCanvas.height = Math.max(140, Math.round(h * 0.5));
    }
    if (fxCanvas) {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      fxCanvas.width = w * dpr;
      fxCanvas.height = h * dpr;
      fxCtx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  };
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);
  state.cleanups.push(() => window.removeEventListener('resize', resizeCanvas));

  const onPointerMove = (e) => {
    const rect = stageEl.getBoundingClientRect();
    state.targetX = clamp(((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2, -1, 1);
    state.targetY = clamp(((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2, -1, 1);
    const glow = stageEl.querySelector('.hero-cursor-glow');
    if (glow) {
      glow.style.opacity = '1';
      glow.style.transform = `translate3d(${e.clientX - rect.left - 140}px, ${e.clientY - rect.top - 140}px, 0)`;
    }
  };
  const onPointerLeave = () => {
    state.targetX = 0;
    state.targetY = 0;
    const glow = stageEl.querySelector('.hero-cursor-glow');
    if (glow) glow.style.opacity = '0';
  };
  stageEl.addEventListener('pointermove', onPointerMove);
  stageEl.addEventListener('pointerleave', onPointerLeave);

  burgerVideo.muted = true;
  burgerVideo.playsInline = true;
  burgerVideo.loop = false;
  burgerVideo.controls = false;

  const onLoadedMeta = () => {
    if (Number.isFinite(burgerVideo.duration) && burgerVideo.duration > 1) {
      state.videoDuration = burgerVideo.duration;
    }
    if (isReducedMotion) {
      try {
        burgerVideo.currentTime = Math.min(state.videoDuration - 0.2, 6.2);
        burgerVideo.pause();
      } catch { /* ignore */ }
    }
  };
  burgerVideo.addEventListener('loadedmetadata', onLoadedMeta);
  state.cleanups.push(() => burgerVideo.removeEventListener('loadedmetadata', onLoadedMeta));

  const syncVideoPlayState = (targetT) => {
    if (state.paused || document.hidden) {
      if (!burgerVideo.paused) burgerVideo.pause();
      return;
    }
    const maxVidT = Math.min(BURGER_HOLD_START, Math.max(0.5, state.videoDuration - 0.08));
    if (targetT < maxVidT) {
      if (targetT < 0.35 && burgerVideo.currentTime > 1.0) {
        try { burgerVideo.currentTime = targetT; } catch { /* ignore */ }
      } else if (burgerVideo.readyState >= 2 && Math.abs(burgerVideo.currentTime - targetT) > 0.45) {
        try { burgerVideo.currentTime = targetT; } catch { /* ignore */ }
      }
      if (burgerVideo.paused) {
        burgerVideo.play().catch(() => {});
      }
    } else if (!burgerVideo.paused) {
      burgerVideo.pause();
    }
  };

  if (!state.paused) burgerVideo.play().catch(() => {});

  const onVisChange = () => {
    if (document.hidden) burgerVideo.pause();
    else if (!state.paused && state.elapsed < BURGER_HOLD_START) burgerVideo.play().catch(() => {});
    state.lastEpochMs = performance.now();
  };
  document.addEventListener('visibilitychange', onVisChange);
  state.cleanups.push(() => document.removeEventListener('visibilitychange', onVisChange));

  function updateControlsUI() {
    const cur = SCENES.find((s) => state.elapsed >= s.start && state.elapsed < s.end) || SCENES[0];
    if (sceneBadgeEl) sceneBadgeEl.textContent = `Scene ${cur.num} • ${cur.label}`;
    if (pauseBtn) {
      pauseBtn.innerHTML = state.paused
        ? '<span aria-hidden="true">&#9654;</span> Play Animation'
        : '<span aria-hidden="true">&#10074;&#10074; Pause</span>';
      pauseBtn.setAttribute('aria-label', state.paused ? 'Play animation' : 'Pause animation');
    }
    stageEl.querySelectorAll('[data-scene-jump]').forEach((dot) => {
      dot.classList.toggle('active', dot.getAttribute('data-scene-jump') === cur.num);
    });

    const isHealthSub = state.elapsed >= HEALTH_SUB_START;
    const desiredA = isHealthSub ? 'FRESH. GRILLED.' : cur.wordA;
    const desiredB = isHealthSub ? 'BALANCED.' : cur.wordB;
    const desiredMood = isHealthSub ? 'health' : cur.mood;

    if (posterWordA && posterWordA.textContent !== desiredA) posterWordA.textContent = desiredA;
    if (posterWordB && posterWordB.textContent !== desiredB) posterWordB.textContent = desiredB;
    if (heroSection && heroSection.getAttribute('data-cinema-mood') !== desiredMood) {
      heroSection.setAttribute('data-cinema-mood', desiredMood);
    }
  }

  const jumpToTime = (nextT) => {
    state.elapsed = clamp(nextT, 0, CYCLE_DURATION - 0.05);
    state.lastEpochMs = performance.now();
    if (state.elapsed < BURGER_HOLD_START) {
      try {
        burgerVideo.currentTime = Math.min(state.elapsed, state.videoDuration - 0.05);
      } catch { /* ignore */ }
      if (!state.paused) burgerVideo.play().catch(() => {});
    } else if (state.elapsed < TIKKA_START) {
      try {
        burgerVideo.currentTime = Math.max(0, state.videoDuration - 0.06);
        burgerVideo.pause();
      } catch { /* ignore */ }
    } else {
      burgerVideo.pause();
    }
    renderAtTime(state.elapsed);
    updateControlsUI();
  };

  const onPause = () => {
    state.paused = !state.paused;
    state.lastEpochMs = performance.now();
    if (state.paused) burgerVideo.pause();
    else if (state.elapsed < BURGER_HOLD_START) burgerVideo.play().catch(() => {});
    updateControlsUI();
  };
  const onReplay = () => {
    state.paused = false;
    jumpToTime(0.0);
  };
  pauseBtn?.addEventListener('click', onPause);
  replayBtn?.addEventListener('click', onReplay);
  stageEl.querySelectorAll('[data-scene-jump]').forEach((dot) => {
    dot.addEventListener('click', () => {
      const found = SCENES.find((s) => s.num === dot.getAttribute('data-scene-jump'));
      if (found) jumpToTime(found.start + 0.15);
    });
  });

  state.cleanups.push(() => {
    pauseBtn?.removeEventListener('click', onPause);
    replayBtn?.removeEventListener('click', onReplay);
    stageEl.removeEventListener('pointermove', onPointerMove);
    stageEl.removeEventListener('pointerleave', onPointerLeave);
  });

  function renderAtTime(t) {
    const w = stageEl.clientWidth || 680;
    const h = stageEl.clientHeight || 560;
    const compact = w < 600;
    const cyc = (t / CYCLE_DURATION) * Math.PI * 2;

    state.pointerX += (state.targetX - state.pointerX) * 0.08;
    state.pointerY += (state.targetY - state.pointerY) * 0.08;
    const tiltY = state.pointerX * 5;
    const tiltX = -state.pointerY * 4;

    // Smooth ~1000ms transition curves
    const burgerFadeOut = smoothstep(8.7, TIKKA_START, t);

    const burgerOpacity = 1 - burgerFadeOut;

    // LAYER 1: Draw live synchronized video frame onto blurred cover background canvas
    if (bgCanvas && bgCtx) {
      bgCanvas.style.display = 'block';
      bgCanvas.style.opacity = String((burgerOpacity * 0.94).toFixed(2));
      const bw = bgCanvas.width;
      const bh = bgCanvas.height;
      if (burgerOpacity > 0.02 && burgerVideo.readyState >= 2 && burgerVideo.videoWidth > 0) {
        const vwNat = burgerVideo.videoWidth;
        const vhNat = burgerVideo.videoHeight;
        // Overscan inside canvas so blurred edges never bleed inward or push DOM rect beyond stage
        const scale = Math.max(bw / vwNat, bh / vhNat) * 1.18;
        const dw = vwNat * scale;
        const dh = vhNat * scale;
        const dx = (bw - dw) * 0.5;
        const dy = (bh - dh) * 0.5;
        bgCtx.drawImage(burgerVideo, dx, dy, dw, dh);
      } else {
        bgCtx.fillStyle = '#24120B';
        bgCtx.fillRect(0, 0, bw, bh);
      }
    }

    // LAYER 3: Sharp Feathered Foreground Video
    const snapPulse = Math.sin(clamp((t - 3.18) / 0.55) * Math.PI) * 0.03;
    if (videoWrap) {
      videoWrap.style.visibility = burgerOpacity > 0 ? "visible" : "hidden";
      videoWrap.style.opacity = String(burgerOpacity.toFixed(3));
      const vScale = 1 - burgerFadeOut * 0.08 + snapPulse;
      videoWrap.style.transform = `perspective(1100px) scale(${vScale.toFixed(3)}) rotateX(${tiltX.toFixed(2)}deg) rotateY(${tiltY.toFixed(2)}deg)`;
    }

    // Measure actual rendered video box inside stage for exact keyframed ingredient anchors
    const stageRect = stageEl.getBoundingClientRect();
    const vRect = burgerVideo.getBoundingClientRect();
    const vx0 = vRect.width > 20 ? (vRect.left - stageRect.left) : w * 0.28;
    const vy0 = vRect.height > 20 ? (vRect.top - stageRect.top) : h * 0.06;
    const vw = vRect.width > 20 ? vRect.width : w * 0.44;
    const vh = vRect.height > 20 ? vRect.height : h * 0.78;

    // Top Status Pill (0.0 - 9.0s)
    const statusAlpha = smoothstep(0.05, 0.35, t) * (1 - smoothstep(8.7, 9.2, t));
    if (aiStatusEl && aiStatusText) {
      aiStatusEl.style.opacity = String(statusAlpha.toFixed(2));
      if (t < 1.5) aiStatusText.textContent = 'Detecting ingredients...';
      else if (t < 3.0) aiStatusText.textContent = 'Mapping ingredient nutrients...';
      else if (t < 4.5) aiStatusText.textContent = 'Analysing nutritional composition...';
      else aiStatusText.textContent = 'Nutrition Analysis Complete';
    }

    // Champagne Gold Brackets (0.0 - 4.4s)
    if (scanBrackets) {
      const brAlpha = smoothstep(0.05, 0.45, t) * (1 - smoothstep(4.2, 4.7, t));
      const brExpand = t < 1.5 ? lerp(1.06, 0.98, easeOutCubic(t / 1.5)) : lerp(0.98, 0.92, smoothstep(3.0, 4.1, t));
      scanBrackets.style.opacity = String(brAlpha.toFixed(2));
      scanBrackets.style.transform = `scale(${brExpand.toFixed(3)})`;
    }

    // Thin Warm Amber Scan Beam (0.1 - 1.55s & brief 3.1 - 4.0s assembly confirm)
    const scanSweepAlpha = Math.max(
      smoothstep(0.08, 0.3, t) * (1 - smoothstep(1.38, 1.65, t)),
      smoothstep(3.15, 3.4, t) * (1 - smoothstep(3.9, 4.25, t)) * 0.65
    );
    if (scanBeam) {
      scanBeam.style.opacity = String(scanSweepAlpha.toFixed(2));
      const sy = vy0 + (Math.sin(t * 3.0) * 0.5 + 0.5) * (vh * 0.78);
      scanBeam.style.transform = `translate3d(0, ${sy.toFixed(1)}px, 0)`;
    }

    // Expanding Gold-Orange Assembly Energy Ring (3.15 - 4.25s)
    if (impactRing) {
      const impP = clamp((t - 3.15) / 1.0);
      const impAlpha = smoothstep(3.15, 3.35, t) * (1 - smoothstep(3.75, 4.25, t));
      impactRing.style.opacity = String(impAlpha.toFixed(2));
      impactRing.style.transform = `translate(-50%, -50%) scale(${lerp(0.35, 2.25, easeOutCubic(impP)).toFixed(2)})`;
    }

    // Ingredient Tracking Points & 1.35px Gold/Ivory Leader Lines (4 exact ingredient targets)
    const dotGroupAlpha = smoothstep(0.15, 0.55, t) * (1 - smoothstep(3.5, 4.05, t));
    const convergeP = smoothstep(3.0, 3.7, t);
    const assembleDropP = Math.pow(smoothstep(1.25, 2.95, t), 0.86);
    const labelOut = smoothstep(2.85, 3.2, t);

    BURGER_INGREDIENTS.forEach((ing) => {
      const dot = ingDotNodes[ing.id];
      const line = ingLineNodes[ing.id];
      const pill = ingLabelNodes[ing.id];

      const curVy = lerp(ing.vyStart, ing.vyAssemble, assembleDropP);
      const rawX = vx0 + vw * ing.vx;
      const rawY = vy0 + vh * curVy;
      const ax = lerp(rawX, vx0 + vw * 0.50, convergeP);
      const ay = lerp(rawY, vy0 + vh * 0.50, convergeP);

      if (dot) {
        dot.setAttribute('cx', ax.toFixed(1));
        dot.setAttribute('cy', ay.toFixed(1));
        dot.setAttribute('opacity', String(dotGroupAlpha.toFixed(2)));
      }

      const lblIn = smoothstep(ing.staggerStart, ing.staggerStart + 0.25, t);
      const lblAlpha = clamp(lblIn * (1 - labelOut), 0, 1);
      const lx = compact ? clamp(w * ing.mPos[0], 68, w - 68) : clamp(w * ing.pos[0], 82, w - 82);
      const ly = compact ? clamp(h * ing.mPos[1], 56, 290) : clamp(h * ing.pos[1], 62, h - 108);

      if (pill) {
        pill.style.opacity = String(lblAlpha.toFixed(2));
        pill.style.transform = `translate3d(${lx.toFixed(1)}px, ${ly.toFixed(1)}px, 0) translate(-50%, -50%) scale(${(0.90 + lblAlpha * 0.10).toFixed(3)})`;
      }
      if (line) {
        if (lblAlpha <= 0.02) {
          line.setAttribute('opacity', '0');
        } else {
          // Short horizontal leader from card toward food edge, then crisp angled/curved reach onto ingredient anchor
          const isLeft = lx < ax;
          const elbowX = isLeft ? Math.min(ax - 8, lx + (compact ? 42 : 76)) : Math.max(ax + 8, lx - (compact ? 42 : 76));
          const midX = (ax + elbowX) * 0.5;
          line.setAttribute('d', `M ${lx.toFixed(1)} ${ly.toFixed(1)} L ${elbowX.toFixed(1)} ${ly.toFixed(1)} Q ${midX.toFixed(1)} ${ly.toFixed(1)} ${ax.toFixed(1)} ${ay.toFixed(1)}`);
          line.setAttribute('opacity', String((lblAlpha * 0.92).toFixed(2)));
          line.setAttribute('stroke-dashoffset', String(Math.round(260 * (1 - lblIn))));
        }
      }
    });

    // Whole-Meal Nutrition Cards (4.5 - 9.2s) — Clean outer margins on Desktop, Below-Food rows on Mobile
    const nutGroupOut = smoothstep(8.7, 9.25, t);
    if (nutGroupOut >= 0.85 && state.selectedCalloutId) {
      state.selectedCalloutId = null;
      if (tooltipEl) tooltipEl.classList.remove('is-visible');
      Object.values(nutCardNodes).forEach((el) => el.classList.remove('is-focused'));
    }

    BURGER_NUTRIENTS.forEach((c, idx) => {
      const btn = nutCardNodes[c.id];
      if (!btn) return;
      const stagger = 4.45 + idx * 0.12;
      const cardIn = smoothstep(stagger, stagger + 0.28, t);
      const cardAlpha = clamp(cardIn * (1 - nutGroupOut), 0, 1);

      if (cardAlpha <= 0.02) {
        btn.style.opacity = '0';
        btn.style.pointerEvents = 'none';
        return;
      }

      const px = compact ? clamp(w * c.mPos[0], 46, w - 46) : clamp(w * c.pos[0], 82, w - 82);
      const py = compact ? c.mPos[1] : clamp(h * c.pos[1], 58, h - 82);

      btn.style.opacity = String(cardAlpha.toFixed(2));
      btn.style.pointerEvents = 'auto';
      btn.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) translate(-50%, -50%) scale(${(0.88 + cardAlpha * 0.12).toFixed(3)})`;

      const countP = easeOutCubic(clamp((t - stagger) / 1.0));
      const valEl = btn.querySelector('[data-val]');
      if (valEl) {
        const val = c.target * countP;
        const formatted = c.decimals > 0 ? val.toFixed(c.decimals) : Math.round(val).toLocaleString('en-US');
        valEl.textContent = `${formatted} ${c.unit}`;
      }
      const arcEl = btn.querySelector('[data-arc]');
      if (arcEl) {
        const curOff = ringLen * (1 - (c.pct / 100) * countP);
        arcEl.setAttribute('stroke-dashoffset', curOff.toFixed(1));
      }
    });

    // Compact Warm-Glass Insights Panel Outside Food Silhouette (4.9 - 9.2s)
    if (insightsPanel) {
      const insAlpha = smoothstep(4.85, 5.30, t) * (1 - smoothstep(8.7, 9.2, t));
      insightsPanel.style.opacity = String(insAlpha.toFixed(2));
      insightsPanel.style.pointerEvents = insAlpha > 0.35 ? 'auto' : 'none';
      insightsPanel.style.transform = `translate3d(0, ${((1 - insAlpha) * 14).toFixed(1)}px, 0)`;
    }

    // ------------------------------------------------------------------
    // SCENE 2 (9.2 - 14.8s): CENTERED UNCROPED GRILLED CHICKEN TIKKA & BOTANICAL HERBS
    // ------------------------------------------------------------------
    const tikkaEnter = smoothstep(TIKKA_START, 9.85, t);
    const healthShift = smoothstep(12.0, 12.75, t);
    const tikkaExit = smoothstep(14.1, 14.75, t);
    const tikOpacity = clamp(tikkaEnter * (1 - tikkaExit), 0, 1);

    // Keep entire circular plate horizontally dead-center with equal breathing room on both left and right sides
    const tikScale = lerp(0.84, 1.0, easeOutBack(clamp((t - 9.05) / 0.85))) - (compact ? 0 : healthShift * 0.08);
    const tikX = 0;
    const tikY = Math.sin(t * 2.0) * 3;
    const tikRotZ = lerp(-8, 0, tikkaEnter) + Math.sin(cyc) * 2.2;

    if (platesWrap) {
      platesWrap.style.visibility = tikOpacity > 0 ? "visible" : "hidden";
      platesWrap.style.opacity = String(tikOpacity.toFixed(3));
    }
    // Fade only the parent, keeping the plate and its backing together.
    plateTikka.style.opacity = "1";
    plateTikka.style.transform = `perspective(1100px) translate3d(${tikX.toFixed(1)}px, ${tikY.toFixed(1)}px, 0) scale(${tikScale.toFixed(3)}) rotateZ(${tikRotZ.toFixed(2)}deg) rotateX(${tiltX.toFixed(2)}deg) rotateY(${tiltY.toFixed(2)}deg)`;

    if (plateShadow) {
      plateShadow.style.opacity = String((tikOpacity * 0.56).toFixed(2));
      plateShadow.style.transform = `translate3d(${tikX.toFixed(1)}px, 0, 0)`;
    }

    if (goldSweep) {
      const sw = smoothstep(9.9, 10.3, t) * (1 - smoothstep(11.3, 11.7, t));
      const swPos = lerp(-120, 120, clamp((t - 9.9) / 1.7));
      goldSweep.style.opacity = String((sw * 0.65).toFixed(2));
      goldSweep.style.transform = `translate3d(${swPos}%, 0, 0) rotate(22deg)`;
    }

    // Orbit herbs/vegetables cleanly in outer corner perimeter (never over central chicken pieces)
    tikkaIngNodes.forEach(({ el, spec }, idx) => {
      const maskAlpha = tikOpacity * (1 - smoothstep(12.0, 12.6, t));
      const enterFactor = smoothstep(9.1, 10.1, t);
      const bx = lerp(spec.enterFrom[0], spec.basePos[0], easeOutCubic(enterFactor));
      const by = lerp(spec.enterFrom[1], spec.basePos[1], easeOutCubic(enterFactor));
      const floatX = Math.sin(cyc * spec.speed + idx * 1.4) * 12 + state.pointerX * (10 + idx * 2);
      const floatY = Math.cos(cyc * spec.speed * 1.1 + idx * 1.1) * 10 + state.pointerY * (10 + idx * 2);
      const rot = (t * spec.rotSpeed) % 360;
      const cx = (w * 0.5) + bx * (w * 0.88) + floatX;
      const cy = (compact ? 195 : h * 0.48) + by * ((compact ? 260 : h * 0.80)) + floatY;
      el.style.opacity = String(clamp(maskAlpha, 0, 1).toFixed(2));
      el.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0) translate(-50%, -50%) rotate(${rot.toFixed(1)}deg) scale(${(compact ? 0.64 : 1.0).toFixed(2)})`;
    });

    if (altCardEl) {
      const altA = smoothstep(9.6, 10.0, t) * (1 - smoothstep(11.7, 12.2, t));
      altCardEl.style.opacity = String(altA.toFixed(2));
      altCardEl.style.transform = `translate3d(0, ${((1 - altA) * 14).toFixed(1)}px, 0)`;
    }

    const healthAlpha = smoothstep(12.1, 12.6, t) * (1 - smoothstep(14.1, 14.7, t));
    if (healthDuoEl) {
      healthDuoEl.style.opacity = String(healthAlpha.toFixed(2));
      const scaleH = 0.86 + healthAlpha * 0.14;
      healthDuoEl.style.transform = `translate3d(0, ${(Math.sin(t * 2.4) * 5).toFixed(1)}px, 0) scale(${scaleH.toFixed(3)})`;
    }
    if (healthCaptionEl) {
      healthCaptionEl.style.opacity = String(healthAlpha.toFixed(2));
    }

    // LAYER 2 & TRANSITION ENVIRONMENTAL FX CANVAS (Subtle Embers + Billowing Smoke Transition + Tikka Steam + ECG)
    if (fxCtx) {
      fxCtx.clearRect(0, 0, w, h);

      // 1) Very subtle warm embers during Burger flames scene (0.2 - 9.1s)
      const emberGroupAlpha = smoothstep(0.2, 0.9, t) * (1 - smoothstep(8.6, 9.2, t));
      if (emberGroupAlpha > 0.02) {
        emberSeeds.forEach((eb, i) => {
          const p = (eb.phase + t * 0.18) % 1;
          const x = w * eb.xRel + Math.sin(p * 6 + i) * 14;
          const y = h * (0.86 - p * 0.72);
          const a = emberGroupAlpha * Math.sin(p * Math.PI) * 0.45;
          fxCtx.globalAlpha = a;
          fxCtx.fillStyle = eb.color;
          fxCtx.beginPath();
          fxCtx.arc(x, y, eb.size, 0, Math.PI * 2);
          fxCtx.fill();
        });
        fxCtx.globalAlpha = 1;
      }

      // 2) Billowing Environmental Smoke Sweep (~1000ms transition between Burger -> Tikka and Loop Restart)
      const transSmokeA = Math.max(
        smoothstep(8.5, 9.15, t) * (1 - smoothstep(9.35, 10.05, t)),
        smoothstep(14.05, 14.5, t)
      );
      if (transSmokeA > 0.02) {
        smokeLobes.forEach((sm, idx) => {
          const drift = ((t * 0.35 + sm.phase) % 1) * 40 - 20;
          const sx = w * sm.xRel + drift;
          const sy = h * sm.yRel - (idx % 2 === 0 ? 12 : -10);
          const op = transSmokeA * 0.16;
          const grad = fxCtx.createRadialGradient(sx, sy, 6, sx, sy, sm.rad * 1.45);
          grad.addColorStop(0, `rgba(255, 242, 219, ${op.toFixed(3)})`);
          grad.addColorStop(0.55, `rgba(255, 182, 72, ${(op * 0.45).toFixed(3)})`);
          grad.addColorStop(1, 'rgba(16, 12, 9, 0)');
          fxCtx.fillStyle = grad;
          fxCtx.beginPath();
          fxCtx.arc(sx, sy, sm.rad * 1.45, 0, Math.PI * 2);
          fxCtx.fill();
        });
      }

      // 3) Soft natural rising steam over Grilled Chicken Tikka (9.6 - 14.2s)
      const steamActive = smoothstep(9.6, 10.2, t) * (1 - smoothstep(13.6, 14.3, t)) * 0.55;
      if (steamActive > 0.02) {
        const originX = (w * 0.5) + tikX * 0.4;
        const originY = compact ? 185 : h * 0.44;
        steamSeeds.forEach((st) => {
          const p = (st.phase + t * 0.32) % 1;
          const x = originX + st.xOff + Math.sin(p * 6 + t * 1.9) * 14;
          const y = originY - p * (compact ? 95 : h * 0.28);
          const rad = st.size * (0.7 + p * 1.25);
          const op = steamActive * Math.sin(p * Math.PI) * 0.18;
          const g = fxCtx.createRadialGradient(x, y, 2, x, y, rad);
          g.addColorStop(0, `rgba(255, 244, 223, ${op.toFixed(3)})`);
          g.addColorStop(1, 'rgba(255, 244, 223, 0)');
          fxCtx.fillStyle = g;
          fxCtx.beginPath();
          fxCtx.arc(x, y, rad, 0, Math.PI * 2);
          fxCtx.fill();
        });
      }

      // 4) Preserved Botanical ECG & Nutrient Particles during Health Sub-scene (12.1 - 14.7s)
      if (healthAlpha > 0.02) {
        fxCtx.save();
        fxCtx.strokeStyle = `rgba(167, 207, 100, ${(healthAlpha * 0.82).toFixed(2)})`;
        fxCtx.lineWidth = 2.0;
        fxCtx.beginPath();
        const ecgX0 = w * 0.54;
        const ecgW = w * 0.36;
        const ecgY = compact ? 350 : h * 0.54;
        for (let i = 0; i <= 48; i += 1) {
          const u = i / 48;
          const phase = (u + (1 - (t * 0.58) % 1)) % 1;
          let dy = 0;
          if (phase > 0.44 && phase < 0.50) dy = -10;
          else if (phase >= 0.50 && phase < 0.54) dy = 20;
          else if (phase >= 0.54 && phase < 0.59) dy = -28;
          else if (phase >= 0.59 && phase < 0.63) dy = 12;
          const px = ecgX0 + u * ecgW;
          const py = ecgY + dy * healthAlpha;
          if (i === 0) fxCtx.moveTo(px, py);
          else fxCtx.lineTo(px, py);
        }
        fxCtx.stroke();
        fxCtx.restore();

        particleSeeds.forEach((pt) => {
          const p = (pt.phase + t * 0.48) % 1;
          const x0 = w * 0.38;
          const y0 = (compact ? 195 : h * 0.48) + pt.lane * 16;
          const x1 = w * 0.74;
          const y1 = pt.lane >= 0 ? (compact ? 310 : h * 0.42) : (compact ? 340 : h * 0.54);
          const cx = w * 0.54;
          const cy = (compact ? 220 : h * 0.30) + pt.lane * 18;
          const inv = 1 - p;
          const px = inv * inv * x0 + 2 * inv * p * cx + p * p * x1;
          const py = inv * inv * y0 + 2 * inv * p * cy + p * p * y1;
          fxCtx.globalAlpha = healthAlpha * Math.sin(p * Math.PI);
          fxCtx.fillStyle = pt.color;
          fxCtx.beginPath();
          fxCtx.arc(px, py, pt.r, 0, Math.PI * 2);
          fxCtx.fill();
        });
        fxCtx.globalAlpha = 1;
      }
    }
  }

  function advanceTimeline(mediaTimeOverride = null) {
    const now = performance.now();
    const dt = clamp((now - state.lastEpochMs) / 1000, 0, 0.25);
    state.lastEpochMs = now;

    if (state.paused || document.hidden) return;

    // Monotonic wall-clock progression prevents stalls if the video decoder buffers or pauses
    state.elapsed += dt;
    if (state.elapsed < BURGER_HOLD_START && typeof mediaTimeOverride === 'number') {
      const diff = mediaTimeOverride - state.elapsed;
      if (diff > 0.02 && diff < 0.35 && !burgerVideo.paused && !burgerVideo.ended) {
        state.elapsed = Math.min(BURGER_HOLD_START - 0.02, mediaTimeOverride);
      }
    }
    if (state.elapsed >= CYCLE_DURATION) {
      state.elapsed = 0.0;
      try {
        burgerVideo.currentTime = 0;
        burgerVideo.play().catch(() => {});
      } catch { /* ignore */ }
    }

    syncVideoPlayState(state.elapsed);
    updateControlsUI();
  }

  if (typeof burgerVideo.requestVideoFrameCallback === 'function') {
    const onVideoFrame = (_now, metadata) => {
      if (state.destroyed) return;
      if (!state.paused && !document.hidden && state.elapsed < BURGER_HOLD_START && typeof metadata?.mediaTime === 'number') {
        advanceTimeline(metadata.mediaTime);
        renderAtTime(state.elapsed);
      }
      state.rvfcId = burgerVideo.requestVideoFrameCallback(onVideoFrame);
    };
    state.rvfcId = burgerVideo.requestVideoFrameCallback(onVideoFrame);
  }

  function loop() {
    if (state.destroyed) return;
    advanceTimeline();
    renderAtTime(state.elapsed);
    state.rafId = requestAnimationFrame(loop);
  }

  updateControlsUI();
  renderAtTime(state.elapsed);
  state.rafId = requestAnimationFrame(loop);

  state.wallTimerId = setInterval(() => {
    if (state.destroyed || state.paused) return;
    advanceTimeline();
    renderAtTime(state.elapsed);
  }, 120);

  activeHeroController = {
    destroy() {
      state.destroyed = true;
      try { burgerVideo.pause(); } catch { /* ignore */ }
      if (state.rafId) cancelAnimationFrame(state.rafId);
      if (state.wallTimerId) clearInterval(state.wallTimerId);
      if (state.rvfcId && typeof burgerVideo.cancelVideoFrameCallback === 'function') {
        try { burgerVideo.cancelVideoFrameCallback(state.rvfcId); } catch { /* ignore */ }
      }
      state.cleanups.forEach((fn) => {
        try { fn(); } catch { /* ignore */ }
      });
    },
    getElapsed: () => state.elapsed
  };

  return activeHeroController;
}

function destroyHero3D() {
  if (activeHeroController) {
    activeHeroController.destroy();
    activeHeroController = null;
  }
}

window.MediMenuHero = { mountHero3D, destroyHero3D };
if (location.protocol === 'file:') {
  const hint = document.createElement('div');
  hint.textContent = 'Ad preview only. For the full website, open the local server or GitHub Pages link.';
  hint.style.cssText = 'padding:6px;text-align:center;font:14px system-ui;background:#17172c;color:white';
  document.body.append(hint);
  mountHero3D();
}
})();
