/**
 * MediMenu AI — Motion Controller, Magnetic Buttons & Scroll Storytelling (js/motion.js)
 * Coordinates GSAP + ScrollTrigger (when available) with native IntersectionObserver fallbacks.
 */

let parallaxRaf = null;
let targetPx = 0;
let targetPy = 0;
let curPx = 0;
let curPy = 0;
let scrollObserver = null;
let storyObserver = null;
let gsapScrollTriggers = [];

function prefersReducedMotion() {
  return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function initMotionSystem() {
  if (!window.__mmVisBound) {
    window.__mmVisBound = true;
    document.addEventListener('visibilitychange', () => {
      document.documentElement.classList.toggle('animations-paused', document.hidden);
    });
  }
  refreshScrollReveals();
  initHeroParallax();
}

export function refreshScrollReveals(rootEl = document) {
  const nodes = rootEl.querySelectorAll('.reveal-on-scroll');
  if (!nodes.length) return;

  if (prefersReducedMotion() || !('IntersectionObserver' in window)) {
    nodes.forEach((n) => n.classList.add('is-visible'));
    return;
  }

  if (scrollObserver) scrollObserver.disconnect();
  scrollObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        scrollObserver.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -30px 0px' });

  nodes.forEach((n) => scrollObserver.observe(n));
}

export function animateHeroWords() {
  const words = document.querySelectorAll('#view-landing .word-reveal');
  if (!words.length) return;

  if (prefersReducedMotion()) {
    words.forEach((w) => {
      w.style.opacity = '1';
      w.style.transform = 'none';
    });
    return;
  }

  if (window.gsap) {
    window.gsap.fromTo(
      words,
      { y: 26, opacity: 0 },
      { y: 0, opacity: 1, duration: 0.65, stagger: 0.08, ease: 'power3.out', clearProps: 'transform' }
    );
  } else {
    words.forEach((w, i) => {
      w.style.animation = `wordRevealUp 620ms cubic-bezier(0.22, 1, 0.36, 1) ${i * 75}ms both`;
    });
  }
}

export function initMagneticButtons(rootEl = document) {
  if (prefersReducedMotion()) return;
  const isFine = window.matchMedia && window.matchMedia('(pointer: fine)').matches;
  if (!isFine) return;

  rootEl.querySelectorAll('.btn-magnetic').forEach((btn) => {
    if (btn.dataset.magBound) return;
    btn.dataset.magBound = '1';

    btn.addEventListener('pointermove', (e) => {
      const rect = btn.getBoundingClientRect();
      const dx = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 12;
      const dy = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 10;
      btn.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
    });
    btn.addEventListener('pointerleave', () => {
      btn.style.transform = '';
    });
    btn.addEventListener('pointerdown', () => {
      btn.style.transform = 'scale(0.97)';
    });
    btn.addEventListener('pointerup', () => {
      btn.style.transform = '';
    });
  });
}

export function destroyScrollStory() {
  if (storyObserver) {
    storyObserver.disconnect();
    storyObserver = null;
  }
  gsapScrollTriggers.forEach((st) => {
    try { st.kill(); } catch { /* ignore */ }
  });
  gsapScrollTriggers = [];
}

/**
 * Coordinates the 5-step "How It Works" scroll & click storytelling diorama.
 */
export function initHowItWorksStory() {
  destroyScrollStory();

  const viewport = document.getElementById('story-stage-viewport');
  const steps = document.querySelectorAll('.story-step-item[data-story-step]');
  if (!viewport || !steps.length) return;

  const setStep = (stepNum) => {
    const clean = Math.max(1, Math.min(5, Number(stepNum) || 1));
    viewport.setAttribute('data-active-step', String(clean));
    steps.forEach((el) => {
      const active = Number(el.getAttribute('data-story-step')) === clean;
      el.classList.toggle('is-active', active);
      el.setAttribute('aria-current', active ? 'step' : 'false');
    });
  };

  setStep(1);

  // Accessible click selection for keyboard, touch, & reduced-motion visitors
  steps.forEach((el) => {
    if (!el.dataset.storyClickBound) {
      el.dataset.storyClickBound = '1';
      el.addEventListener('click', () => setStep(el.getAttribute('data-story-step')));
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setStep(el.getAttribute('data-story-step'));
        }
      });
    }
  });

  if (prefersReducedMotion()) return;

  if (window.gsap && window.ScrollTrigger) {
    window.gsap.registerPlugin(window.ScrollTrigger);
    steps.forEach((el) => {
      const stepNum = el.getAttribute('data-story-step');
      const st = window.ScrollTrigger.create({
        trigger: el,
        start: 'top 62%',
        end: 'bottom 38%',
        onEnter: () => setStep(stepNum),
        onEnterBack: () => setStep(stepNum)
      });
      gsapScrollTriggers.push(st);
    });
  } else if ('IntersectionObserver' in window) {
    storyObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          setStep(entry.target.getAttribute('data-story-step'));
        }
      });
    }, { threshold: 0.55 });
    steps.forEach((el) => storyObserver.observe(el));
  }
}

export function initHeroParallax() {
  if (prefersReducedMotion()) return;
  const stage = document.querySelector('[data-parallax-scene]');
  if (!stage) return;

  const isFinePointer = window.matchMedia && window.matchMedia('(pointer: fine)').matches;
  if (!isFinePointer) return;

  if (!stage.dataset.parallaxBound) {
    stage.dataset.parallaxBound = '1';
    stage.addEventListener('pointermove', (e) => {
      const rect = stage.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
      const ny = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
      targetPx = Math.max(-1, Math.min(1, nx));
      targetPy = Math.max(-1, Math.min(1, ny));
      if (!parallaxRaf) tickParallax();
    });
    stage.addEventListener('pointerleave', () => {
      targetPx = 0;
      targetPy = 0;
      if (!parallaxRaf) tickParallax();
    });
  }
}

function tickParallax() {
  const stage = document.querySelector('[data-parallax-scene]');
  if (!stage || document.hidden) {
    parallaxRaf = null;
    return;
  }

  curPx += (targetPx - curPx) * 0.12;
  curPy += (targetPy - curPy) * 0.12;

  stage.querySelectorAll('[data-parallax-depth]').forEach((el) => {
    const depth = Number(el.getAttribute('data-parallax-depth')) || 8;
    const dx = Number((curPx * depth).toFixed(2));
    const dy = Number((curPy * depth).toFixed(2));
    el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
  });

  if (Math.abs(targetPx - curPx) > 0.005 || Math.abs(targetPy - curPy) > 0.005) {
    parallaxRaf = requestAnimationFrame(tickParallax);
  } else {
    parallaxRaf = null;
  }
}

export function flyToBasketEffect(sourceEl, imgSrc = '') {
  if (!sourceEl || prefersReducedMotion()) return;
  const targetNav = document.querySelector('#floating-basket-count, [data-nav-route="nutrition"], [data-nav-route="basket"], [data-nav-route="comparison"]');
  if (!targetNav) return;

  const srcRect = sourceEl.getBoundingClientRect();
  const dstRect = targetNav.getBoundingClientRect();
  if (!srcRect.width || !dstRect.width) return;

  let flyer;
  if (imgSrc) {
    flyer = document.createElement('img');
    flyer.src = imgSrc;
    flyer.alt = '';
    flyer.className = 'fly-basket-photo';
  } else {
    flyer = document.createElement('div');
    flyer.className = 'fly-basket-dot';
  }
  flyer.style.left = `${srcRect.left + srcRect.width / 2 - 18}px`;
  flyer.style.top = `${srcRect.top + srcRect.height / 2 - 18}px`;
  document.body.appendChild(flyer);

  requestAnimationFrame(() => {
    const dx = (dstRect.left + dstRect.width / 2) - (srcRect.left + srcRect.width / 2);
    const dy = (dstRect.top + dstRect.height / 2) - (srcRect.top + srcRect.height / 2);
    flyer.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(0.36) rotate(12deg)`;
    flyer.style.opacity = '0.12';
  });

  setTimeout(() => {
    flyer.remove();
    const bumpTarget = targetNav.closest('button') || targetNav;
    bumpTarget.classList.remove('basket-bounce-pop');
    void bumpTarget.offsetWidth;
    bumpTarget.classList.add('basket-bounce-pop');
    setTimeout(() => bumpTarget.classList.remove('basket-bounce-pop'), 480);
  }, 520);
}

export function animateCountUp(rootEl = document) {
  const nodes = rootEl.querySelectorAll('[data-countup-val]');
  if (!nodes.length) return;
  if (prefersReducedMotion()) return;

  nodes.forEach((el) => {
    if (el.dataset.counted === '1') return;
    el.dataset.counted = '1';
    const raw = Number(el.getAttribute('data-countup-val'));
    if (Number.isNaN(raw)) return;
    const prefix = el.getAttribute('data-countup-prefix') || '';
    const suffix = el.getAttribute('data-countup-suffix') || '';
    const decimals = Number(el.getAttribute('data-countup-decimals')) || 0;
    const duration = 560;
    const t0 = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      const cur = raw * eased;
      el.textContent = `${prefix}${decimals > 0 ? cur.toFixed(decimals) : Math.round(cur)}${suffix}`;
      if (p < 1) requestAnimationFrame(tick);
      else el.textContent = `${prefix}${decimals > 0 ? raw.toFixed(decimals) : Math.round(raw)}${suffix}`;
    };
    requestAnimationFrame(tick);
  });
}
