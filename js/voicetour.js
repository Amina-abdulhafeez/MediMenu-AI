/**
 * MediMenu AI — AI Voice-Guided Interactive Demo (js/voicetour.js)
 * Phase 7C: 90–110 second 9-step synchronized live product tour powered by
 * the browser Web Speech API (SpeechSynthesis) + automatic timed subtitle fallback,
 * virtual animated cursor, glowing spotlight ring, bilingual EN/UR subtitles & voices,
 * and strict temporary Demo isolation restoring real user state on exit.
 */

import { navigateTo } from './navigation.js';
import {
  enterDemoMode,
  getBasketItems,
  restoreSessionState,
  saveBasketItems,
  snapshotSessionState
} from './storage.js';
import { escapeHTML, iconSVG, showToast } from './utils.js';

const INVITE_SESSION_KEY = 'medimenu_demo_invite_dismissed';

const TOUR_STEPS = [
  {
    id: 1,
    title: 'Introduction',
    route: 'dashboard',
    audioFile: 'assets/audio/urdu/intro.mp3',
    durationMs: 13000,
    en: 'Welcome to MediMenu AI, your intelligent dining companion. Choosing the right food at a restaurant can be challenging, especially when managing diabetes or heart health. MediMenu AI helps make these decisions easier.',
    ur: 'میڈی مینیو اے آئی میں خوش آمدید۔ کیا آپ کسی ریسٹورنٹ میں کھانا آرڈر کرتے وقت یہ سوچتے ہیں کہ کون سا کھانا آپ کی صحت کے لیے بہتر ہو سکتا ہے؟ میڈی مینیو اے آئی آپ کا ذہین ڈائننگ ساتھی ہے، جو ذیابیطس اور دل کی صحت کے مطابق یہ انتخاب آسان بنانے میں آپ کی مدد کرتا ہے۔',
    spotlightSelector: '.dash-hero-card',
    onEnter: async ({ moveCursorTo }) => {
      await waitMs(450);
      await moveCursorTo('#dash-scan-menu-btn');
    }
  },
  {
    id: 2,
    title: 'Health Profile',
    route: 'profile-settings',
    audioFile: 'assets/audio/urdu/profile.mp3',
    durationMs: 10500,
    en: 'Start by creating your personal health profile. MediMenu AI considers your dietary preferences, health conditions and nutritional goals.',
    ur: 'آئیے آپ کے ذاتی ہیلتھ پروفائل سے آغاز کرتے ہیں۔ میڈی مینیو اے آئی آپ کی صحت کی صورتحال، غذائی ترجیحات، الرجی اور روزانہ کے غذائی اہداف کو مدنظر رکھتے ہوئے ہر تجویز کو آپ کے مطابق ترتیب دیتا ہے۔',
    spotlightSelector: '.dash-grid',
    onEnter: async ({ moveCursorTo }) => {
      await waitMs(450);
      await moveCursorTo('#ps-edit-profile-btn');
    }
  },
  {
    id: 3,
    title: 'AI Menu Scanner',
    route: 'scanner',
    audioFile: 'assets/audio/urdu/scanner.mp3',
    durationMs: 11000,
    en: 'Simply capture or upload a restaurant menu. Our system extracts dish names, identifies food items and matches them with nutritional information.',
    ur: 'بس کسی ریسٹورنٹ کے مینو کی تصویر اپ لوڈ کریں یا کیمرے سے اسکین کریں۔ ہمارا سسٹم خودکار طریقے سے ڈش کے نام اور قیمتیں نکالتا ہے اور انہیں غذائی ڈیٹا بیس سے ملا دیتا ہے۔',
    spotlightSelector: '#manual-dish-form',
    onEnter: async ({ moveCursorTo, focusSpotlight }) => {
      await waitMs(650);
      await moveCursorTo('#load-sample-menu-btn', true);
      await waitMs(350);
      focusSpotlight('.manual-dish-list');
    }
  },
  {
    id: 4,
    title: 'Personalized Ranking',
    route: 'scanner',
    audioFile: 'assets/audio/urdu/ranking.mp3',
    durationMs: 11000,
    en: 'Each recognized dish is analyzed and ranked according to your selected health profile, nutritional priorities and budget.',
    ur: 'ہر شناخت شدہ ڈش کا آپ کے ہیلتھ پروفائل، غذائی ترجیحات اور بجٹ کی حد کے مطابق تجزیہ کر کے واضح درجہ بندی کی جاتی ہے، تاکہ بہترین انتخاب سب سے اوپر نظر آئیں۔',
    spotlightSelector: '.top-pick-spotlight',
    onEnter: async ({ moveCursorTo, focusSpotlight }) => {
      await waitMs(450);
      if (!document.querySelector('.manual-dish-item')) {
        document.querySelector('#load-sample-menu-btn')?.click();
        await waitMs(250);
      }
      await moveCursorTo('#analyze-menu-btn', true);
      await waitMs(500);
      focusSpotlight('.top-pick-spotlight');
    }
  },
  {
    id: 5,
    title: 'Detailed Food Analysis',
    route: 'scanner',
    audioFile: 'assets/audio/urdu/nutrition.mp3',
    durationMs: 11500,
    en: 'Explore detailed nutritional information, discover possible hidden sugars and adjust serving sizes to understand how your meal changes.',
    ur: 'اب کسی بھی ڈش کی مکمل غذائی تفصیل دیکھیں، پوشیدہ شکر کے ذرائع پہچانیں، اور سرونگ کا سائز تبدیل کر کے فوراً جانیں کہ آپ کے کھانے کی غذائیت کس طرح بدلتی ہے۔',
    spotlightSelector: '.modal-dialog',
    onEnter: async ({ moveCursorTo, focusSpotlight }) => {
      await waitMs(450);
      await moveCursorTo('.top-pick-spotlight [data-dish-detail], [data-dish-detail]', true);
      await waitMs(400);
      focusSpotlight('.modal-dialog');
      await waitMs(2200);
      await moveCursorTo('[data-portion-mult="1.5"]', true);
      await waitMs(300);
      focusSpotlight('.modal-dialog');
    }
  },
  {
    id: 6,
    title: 'Smart Meal Basket',
    route: 'basket',
    audioFile: 'assets/audio/urdu/basket.mp3',
    durationMs: 11000,
    en: 'Build your complete meal, compare alternatives and discover options that better match your nutritional goals.',
    ur: 'اپنی پسندیدہ ڈشز کو اسمارٹ میل باسکٹ میں شامل کریں، متبادل کھانوں کا موازنہ کریں، اور اپنے صحت کے اہداف اور بجٹ کے مطابق بہتر متبادل دریافت کریں۔',
    spotlightSelector: '.dash-grid',
    onEnter: async ({ moveCursorTo, focusSpotlight, rerenderApp }) => {
      document.querySelector('#close-dish-modal')?.click();
      document.querySelector('.modal-backdrop')?.remove();
      const items = getBasketItems();
      if (!items.length) {
        saveBasketItems([
          { foodId: 'chicken-biryani', multiplier: 1, quantity: 1 },
          { foodId: 'zinger-burger', multiplier: 1, quantity: 1 }
        ]);
        rerenderApp();
      }
      await waitMs(700);
      await moveCursorTo('#optimize-meal-btn', true);
      await waitMs(450);
      focusSpotlight('#workspace-route-outlet');
    }
  },
  {
    id: 7,
    title: 'Health Companion',
    route: 'companion',
    audioFile: 'assets/audio/urdu/health.mp3',
    durationMs: 13000,
    en: 'Your personal health companion helps you record glucose levels, blood pressure, medications, meals and physical activity, allowing you to understand your health patterns over time.',
    ur: 'آپ کا ذاتی ہیلتھ ساتھی آپ کو شوگر، بلڈ پریشر، ادویات، روزانہ کے کھانوں اور جسمانی سرگرمی کا ریکارڈ محفوظ رکھنے میں مدد دیتا ہے، تاکہ آپ وقت کے ساتھ اپنی صحت کے رجحانات سمجھ سکیں۔',
    spotlightSelector: '.health-signature-stage',
    onEnter: async ({ moveCursorTo, focusSpotlight }) => {
      await waitMs(800);
      focusSpotlight('.health-signature-stage');
      await waitMs(3200);
      await moveCursorTo('[data-comp-tab="glucose"]', true);
      await waitMs(400);
      focusSpotlight('#comp-glucose-chart');
    }
  },
  {
    id: 8,
    title: 'Diet Planner',
    route: 'planner',
    audioFile: 'assets/audio/urdu/planner.mp3',
    durationMs: 10000,
    en: 'Create a personalized seven-day meal plan based on your preferences, health priorities and daily budget.',
    ur: 'اپنی غذائی ترجیحات، صحت کی ضروریات اور روزانہ کے بجٹ کے مطابق صرف ایک کلک میں سات دن کا متوازن غذائی پلان اور گروسری لسٹ تیار کریں۔',
    spotlightSelector: '.meal-slots-grid',
    onEnter: async ({ moveCursorTo, focusSpotlight }) => {
      await waitMs(600);
      await moveCursorTo('#gen-week-plan-btn', true);
      await waitMs(450);
      focusSpotlight('.meal-slots-grid');
    }
  },
  {
    id: 9,
    title: 'Final Cinematic Screen',
    route: 'landing',
    audioFile: 'assets/audio/urdu/outro.mp3',
    durationMs: 11500,
    en: 'MediMenu AI brings intelligent food analysis, personalized nutrition and everyday health tracking together in one platform. Eat smart. Live better.',
    ur: 'میڈی مینیو اے آئی ذہین مینو تجزیہ، ذاتی غذائیت اور روزانہ صحت کی نگرانی کو ایک جگہ اکٹھا کرتا ہے۔ اسمارٹ کھائیں، بہتر زندگی گزاریں۔ اب آپ اپنا ذاتی پروفائل بنا کر خود اس کا تجربہ کر سکتے ہیں۔',
    spotlightSelector: '[data-action="get-started"]',
    onEnter: async ({ moveCursorTo, focusSpotlight }) => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      await waitMs(700);
      focusSpotlight('[data-action="get-started"]');
      await moveCursorTo('[data-action="get-started"]');
    }
  }
];

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

let activeTour = null;

function pickPreferredVoice(lang = 'en') {
  if (!('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  if (!voices.length) return null;

  if (lang === 'ur') {
    const urPk = voices.find((v) => v.lang.toLowerCase().includes('ur-pk'));
    const urAny = voices.find((v) => v.lang.toLowerCase().startsWith('ur'));
    return urPk || urAny || null;
  }

  const femaleHints = ['samantha', 'ava', 'allison', 'aria', 'jenny', 'libby', 'sonia', 'zira', 'hazel', 'susan', 'female', 'natural', 'google uk english female'];
  const enVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
  if (!enVoices.length) return null;

  let best = enVoices[0];
  let bestScore = -1;
  enVoices.forEach((v) => {
    const n = `${v.name} ${v.voiceURI}`.toLowerCase();
    let score = 0;
    if (femaleHints.some((h) => n.includes(h))) score += 10;
    if (n.includes('natural') || n.includes('neural') || n.includes('google') || n.includes('online')) score += 5;
    if (v.lang.toLowerCase() === 'en-us' || v.lang.toLowerCase() === 'en-gb') score += 2;
    if (score > bestScore) {
      bestScore = score;
      best = v;
    }
  });
  return best;
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  window.speechSynthesis.addEventListener?.('voiceschanged', () => {
    window.speechSynthesis.getVoices();
  });
}

let previewAudioEl = null;

function stopPreviewAudio() {
  if (previewAudioEl) {
    try {
      previewAudioEl.pause();
      previewAudioEl.currentTime = 0;
    } catch { /* ignore */ }
    previewAudioEl = null;
  }
  if ('speechSynthesis' in window) {
    try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
  }
}

export function testDemoVoice(lang = 'en', rate = 1.0, volume = 1.0, onStatus = null) {
  stopPreviewAudio();
  const cleanVol = Math.max(0, Math.min(1, Number(volume)));
  const cleanRate = Math.max(0.7, Math.min(1.5, Number(rate) || 1.0));

  if (lang === 'ur') {
    const audio = new Audio('assets/audio/urdu/intro.mp3');
    previewAudioEl = audio;
    audio.volume = cleanVol;
    audio.playbackRate = cleanRate;
    const stopClip = setTimeout(() => {
      if (previewAudioEl === audio) stopPreviewAudio();
    }, 6000);
    audio.addEventListener('ended', () => clearTimeout(stopClip));
    audio.play().then(() => {
      if (onStatus) onStatus('Playing Pakistani Urdu narration voice (ur-PK-UzmaNeural).');
    }).catch(() => {
      clearTimeout(stopClip);
      const urVoice = pickPreferredVoice('ur');
      if (urVoice && 'speechSynthesis' in window) {
        const u = new window.SpeechSynthesisUtterance(TOUR_STEPS[0].ur);
        u.voice = urVoice;
        u.lang = urVoice.lang;
        u.rate = cleanRate;
        u.volume = cleanVol;
        window.speechSynthesis.speak(u);
        if (onStatus) onStatus(`Playing system Urdu voice (${urVoice.name}).`);
      } else if (onStatus) {
        onStatus('Urdu MP3 audio requires active HTTP playback or browser permission. RTL Urdu subtitles stay available.');
      }
    });
    return;
  }

  if ('speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function') {
    const u = new window.SpeechSynthesisUtterance('Welcome to MediMenu AI, your intelligent dining companion.');
    const v = pickPreferredVoice('en');
    if (v) u.voice = v;
    u.lang = 'en-US';
    u.rate = cleanRate;
    u.volume = cleanVol;
    window.speechSynthesis.speak(u);
    if (onStatus) onStatus(v ? `Playing English voice (${v.name}).` : 'Playing browser English voice.');
  } else if (onStatus) {
    onStatus('Web Speech synthesis unavailable on this browser — timed subtitles remain ready.');
  }
}

export function openInteractiveDemoIntro({ onBrowseFreeDemo } = {}) {
  dismissLandingDemoInvitation(false);
  document.getElementById('vt-intro-backdrop')?.remove();
  stopPreviewAudio();

  let chosenLang = 'en';
  let chosenRate = 1.0;
  let chosenVolume = 1.0;
  const hasSpeech = 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function';
  if (hasSpeech) window.speechSynthesis.getVoices();

  const backdrop = document.createElement('div');
  backdrop.id = 'vt-intro-backdrop';
  backdrop.className = 'modal-backdrop vt-intro-backdrop';
  backdrop.innerHTML = `
    <div class="modal-dialog vt-intro-dialog" role="dialog" aria-modal="true" aria-labelledby="vt-intro-heading">
      <button type="button" class="btn-icon vt-intro-close" id="vt-intro-close-btn" aria-label="Close introduction">&times;</button>
      <div class="vt-intro-glow" aria-hidden="true"></div>

      <div style="text-align:center;position:relative;z-index:2;">
        <img src="assets/logo.svg" alt="MediMenu AI" style="width:60px;height:60px;margin:0 auto 12px;">
        <span class="badge badge-mint" style="margin-bottom:8px;">Guided Interactive Tour (~95 Seconds)</span>
        <h2 id="vt-intro-heading" style="margin:4px 0 6px;font-size:clamp(1.6rem,3vw,2.15rem);letter-spacing:-0.025em;">Meet MediMenu AI</h2>
        <p style="margin:0 auto 18px;font-size:1.03rem;color:var(--text-secondary);max-width:440px;">
          Choose your narration language to start the guided tour.
        </p>

        <div class="vt-lang-choice-grid" role="group" aria-label="Select narration language">
          <button type="button" class="vt-lang-card active" data-vt-lang="en">
            <strong>English</strong>
            <span>Natural English voice &amp; live captions</span>
          </button>
          <button type="button" class="vt-lang-card" data-vt-lang="ur" dir="rtl">
            <strong>اردو</strong>
            <span>پاکستانی اردو آواز اور سب ٹائٹلز</span>
          </button>
        </div>

        <div class="vt-intro-audio-controls">
          <button type="button" class="btn btn-secondary btn-sm" id="vt-test-voice-btn">&#128266; Test Voice</button>
          <label class="vt-inline-ctrl">
            <span>Speed</span>
            <select id="vt-intro-speed" class="form-control" style="width:auto;padding:5px 8px;font-size:0.82rem;">
              <option value="0.85">0.85x</option>
              <option value="1" selected>1.0x</option>
              <option value="1.15">1.15x</option>
              <option value="1.25">1.25x</option>
            </select>
          </label>
          <label class="vt-inline-ctrl">
            <span>Volume</span>
            <input id="vt-intro-vol" type="range" min="0" max="1" step="0.1" value="1" aria-label="Narration volume" style="width:86px;">
          </label>
        </div>

        <p class="form-hint" id="vt-speech-status" style="margin:10px auto 18px;max-width:470px;min-height:20px;">
          ${hasSpeech
            ? 'Uses natural browser voice (English) or recorded Pakistani Urdu audio (اردو) with isolated demo data.'
            : 'Uses recorded Pakistani Urdu audio or timed interactive subtitles.'}
        </p>

        <div style="display:flex;justify-content:center;gap:12px;flex-wrap:wrap;">
          <button type="button" class="btn btn-primary btn-lg" id="vt-start-tour-btn">
            <span aria-hidden="true">&#9654;</span> Start Voice Tour
          </button>
          <button type="button" class="btn btn-secondary btn-lg" id="vt-browse-demo-btn">
            Explore Demo Workspace
          </button>
        </div>
      </div>
    </div>
  `;

  const close = () => {
    stopPreviewAudio();
    backdrop.remove();
  };
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });
  backdrop.querySelector('#vt-intro-close-btn')?.addEventListener('click', close);

  backdrop.querySelectorAll('[data-vt-lang]').forEach((btn) => {
    btn.addEventListener('click', () => {
      chosenLang = btn.getAttribute('data-vt-lang');
      backdrop.querySelectorAll('[data-vt-lang]').forEach((b) => b.classList.toggle('active', b === btn));
      const hint = backdrop.querySelector('#vt-speech-status');
      if (hint) {
        hint.textContent = chosenLang === 'ur'
          ? 'Pakistani Urdu female voice (ur-PK) with RTL Urdu subtitles ready.'
          : 'English narration voice & synchronized captions ready.';
      }
    });
  });

  backdrop.querySelector('#vt-intro-speed')?.addEventListener('change', (e) => {
    chosenRate = Number(e.target.value) || 1.0;
  });
  backdrop.querySelector('#vt-intro-vol')?.addEventListener('input', (e) => {
    chosenVolume = Number(e.target.value);
  });
  backdrop.querySelector('#vt-test-voice-btn')?.addEventListener('click', () => {
    const hint = backdrop.querySelector('#vt-speech-status');
    testDemoVoice(chosenLang, chosenRate, chosenVolume, (msg) => {
      if (hint) hint.textContent = msg;
    });
  });

  backdrop.querySelector('#vt-browse-demo-btn')?.addEventListener('click', () => {
    close();
    if (typeof onBrowseFreeDemo === 'function') onBrowseFreeDemo();
  });

  backdrop.querySelector('#vt-start-tour-btn')?.addEventListener('click', () => {
    close();
    startVoiceGuidedTour({ lang: chosenLang, rate: chosenRate, volume: chosenVolume });
  });

  document.body.appendChild(backdrop);
}

export function startVoiceGuidedTour({ lang = 'en', rate = 1.0, volume = 1.0 } = {}) {
  dismissLandingDemoInvitation(false);
  stopPreviewAudio();
  stopVoiceGuidedTour({ restore: true });

  const userSnapshot = snapshotSessionState();
  enterDemoMode();

  const tourState = {
    destroyed: false,
    stepIdx: 0,
    paused: false,
    muted: false,
    lang,
    rate: Number(rate) || 1.0,
    volume: typeof volume === 'number' ? volume : 1.0,
    token: 0,
    fallbackTimer: null,
    keepAliveTimer: null,
    activeAudio: null,
    scrollListener: null
  };

  // Mount Spotlight, Virtual Cursor, and Floating Voice Player UI
  const layer = document.createElement('div');
  layer.id = 'voicetour-root';
  layer.innerHTML = `
    <div id="voicetour-spotlight" class="voicetour-spotlight" aria-hidden="true"></div>
    <div id="voicetour-cursor" class="voicetour-cursor" aria-hidden="true">
      <svg width="26" height="26" viewBox="0 0 24 24" fill="#794CFF" stroke="#FFFFFF" stroke-width="1.8">
        <path d="M5 3l14 9-6 1.5-2.5 6z"/>
      </svg>
    </div>

    <aside id="voicetour-player" class="voicetour-player" role="region" aria-label="Interactive Voice Tour Controls">
      <div class="vt-player-top">
        <div class="vt-waveform ${tourState.paused ? '' : 'is-playing'}" id="vt-waveform" aria-hidden="true">
          <span></span><span></span><span></span><span></span><span></span>
        </div>
        <div class="vt-step-meta">
          <strong id="vt-step-title">Step 1 of 9 • Introduction</strong>
          <span class="badge badge-amber" id="vt-audio-source-badge" style="font-size:0.68rem;">Isolated Fictional Demo</span>
        </div>
        <div class="vt-top-right-btns">
          <button type="button" class="hero-ctrl-btn" id="vt-lang-btn" title="Switch English / Urdu voice & subtitles">${lang === 'ur' ? 'اردو / EN' : 'EN / اردو'}</button>
          <button type="button" class="hero-ctrl-btn" id="vt-exit-btn">Exit Demo</button>
        </div>
      </div>

      <div class="vt-subtitle-box" id="vt-subtitle-text" dir="${lang === 'ur' ? 'rtl' : 'ltr'}"></div>

      <div class="vt-progress-track">
        <div class="vt-progress-fill" id="vt-progress-fill" style="width:11%;"></div>
      </div>

      <div class="vt-controls-row">
        <button type="button" class="hero-ctrl-btn" id="vt-prev-btn" aria-label="Previous step">&laquo; Prev</button>
        <button type="button" class="btn btn-primary btn-sm" id="vt-play-pause-btn" aria-label="Pause tour">Pause</button>
        <button type="button" class="hero-ctrl-btn" id="vt-replay-step-btn" title="Replay current explanation">&#8635; Replay Step</button>
        <button type="button" class="hero-ctrl-btn" id="vt-next-btn" aria-label="Next step">Next &raquo;</button>
        <button type="button" class="hero-ctrl-btn" id="vt-restart-btn" aria-label="Restart tour">Restart</button>
        <button type="button" class="hero-ctrl-btn" id="vt-mute-btn" aria-label="Mute narration">Mute</button>
      </div>

      <div class="vt-audio-extras">
        <button type="button" class="hero-ctrl-btn" id="vt-player-test-btn">&#128266; Test Voice</button>
        <label class="vt-mini-ctrl">
          <span>Speed</span>
          <select id="vt-player-speed" aria-label="Voice speed">
            <option value="0.85" ${tourState.rate === 0.85 ? 'selected' : ''}>0.85x</option>
            <option value="1" ${tourState.rate === 1 ? 'selected' : ''}>1.0x</option>
            <option value="1.15" ${tourState.rate === 1.15 ? 'selected' : ''}>1.15x</option>
            <option value="1.25" ${tourState.rate === 1.25 ? 'selected' : ''}>1.25x</option>
          </select>
        </label>
        <label class="vt-mini-ctrl">
          <span>Vol</span>
          <input id="vt-player-vol" type="range" min="0" max="1" step="0.1" value="${tourState.volume}" aria-label="Narration volume">
        </label>
      </div>
    </aside>
  `;
  document.body.appendChild(layer);

  const spotlightEl = document.getElementById('voicetour-spotlight');
  const cursorEl = document.getElementById('voicetour-cursor');
  const waveformEl = document.getElementById('vt-waveform');
  const titleEl = document.getElementById('vt-step-title');
  const audioBadgeEl = document.getElementById('vt-audio-source-badge');
  const subtitleEl = document.getElementById('vt-subtitle-text');
  const progressEl = document.getElementById('vt-progress-fill');
  const playPauseBtn = document.getElementById('vt-play-pause-btn');
  const muteBtn = document.getElementById('vt-mute-btn');
  const langBtn = document.getElementById('vt-lang-btn');

  let currentSpotlightSel = null;

  function updateSpotlightRect(el) {
    if (!spotlightEl || tourState.destroyed) return;
    if (!el) {
      spotlightEl.style.opacity = '0';
      return;
    }
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) {
      spotlightEl.style.opacity = '0';
      return;
    }
    const pad = 10;
    spotlightEl.style.opacity = '1';
    spotlightEl.style.transform = `translate3d(${Math.max(4, r.left - pad)}px, ${Math.max(4, r.top - pad)}px, 0)`;
    spotlightEl.style.width = `${Math.min(window.innerWidth - 12, r.width + pad * 2)}px`;
    spotlightEl.style.height = `${Math.min(window.innerHeight - 12, r.height + pad * 2)}px`;
  }

  function focusSpotlight(selector) {
    currentSpotlightSel = selector;
    const el = selector ? document.querySelector(selector) : null;
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => updateSpotlightRect(el), 360);
    } else {
      updateSpotlightRect(null);
    }
  }

  async function moveCursorTo(selector, shouldClick = false) {
    if (!cursorEl || tourState.destroyed) return;
    const el = document.querySelector(selector);
    if (!el) return;
    const r = el.getBoundingClientRect();
    const tx = r.left + Math.min(r.width * 0.5, 110);
    const ty = r.top + r.height * 0.5;
    cursorEl.style.opacity = '1';
    cursorEl.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0)`;
    await waitMs(480);
    if (tourState.destroyed || tourState.paused) return;
    if (shouldClick) {
      cursorEl.classList.add('is-clicking');
      el.click();
      setTimeout(() => cursorEl?.classList.remove('is-clicking'), 240);
    }
  }

  function clearSpeechAndTimers() {
    clearTimeout(tourState.fallbackTimer);
    clearInterval(tourState.keepAliveTimer);
    if (tourState.activeAudio) {
      try {
        tourState.activeAudio.onended = null;
        tourState.activeAudio.onerror = null;
        tourState.activeAudio.pause();
        tourState.activeAudio.src = '';
      } catch { /* ignore */ }
      tourState.activeAudio = null;
    }
    if ('speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
    }
  }

  function speakCurrentStep(step, stepToken) {
    clearSpeechAndTimers();
    if (tourState.destroyed || tourState.paused) return;

    const text = tourState.lang === 'ur' ? step.ur : step.en;
    const scheduleAdvance = (ms) => {
      tourState.fallbackTimer = setTimeout(() => {
        if (tourState.destroyed || tourState.paused || tourState.token !== stepToken) return;
        if (tourState.stepIdx < TOUR_STEPS.length - 1) {
          goToStep(tourState.stepIdx + 1);
        } else {
          tourState.paused = true;
          waveformEl?.classList.remove('is-playing');
          if (playPauseBtn) playPauseBtn.textContent = 'Replay';
          showToast('Interactive Demo Tour completed!', 'success');
        }
      }, ms);
    };

    const timedDurationMs = Math.round(step.durationMs / Math.max(0.7, tourState.rate));

    // URDU NARRATION: Primary recorded natural Pakistani Urdu audio file, secondary ur-PK/ur-IN SpeechSynthesis.
    // Never pass Urdu script to an English TTS voice!
    if (tourState.lang === 'ur' && !tourState.muted && step.audioFile) {
      try {
        const audio = new Audio(step.audioFile);
        audio.volume = tourState.volume;
        audio.playbackRate = tourState.rate;
        tourState.activeAudio = audio;
        if (audioBadgeEl) audioBadgeEl.textContent = 'Pakistani Urdu Voice (ur-PK)';

        let settled = false;
        const finishAudio = (fallbackNeeded) => {
          if (settled || tourState.destroyed || tourState.token !== stepToken || tourState.paused) return;
          settled = true;
          clearTimeout(tourState.fallbackTimer);
          if (!fallbackNeeded) {
            scheduleAdvance(650);
            return;
          }
          // Try native ur-PK / ur-IN Web Speech ONLY if installed
          const urVoice = pickPreferredVoice('ur');
          if (urVoice && 'speechSynthesis' in window) {
            const utt = new window.SpeechSynthesisUtterance(text);
            utt.voice = urVoice;
            utt.lang = urVoice.lang;
            utt.rate = tourState.rate;
            utt.volume = tourState.volume;
            utt.onend = () => scheduleAdvance(650);
            utt.onerror = () => scheduleAdvance(timedDurationMs);
            window.speechSynthesis.speak(utt);
            if (audioBadgeEl) audioBadgeEl.textContent = `System Urdu (${urVoice.lang})`;
            scheduleAdvance(timedDurationMs + 4000);
          } else {
            if (audioBadgeEl) audioBadgeEl.textContent = 'Urdu Subtitles Active';
            scheduleAdvance(timedDurationMs);
          }
        };

        audio.onended = () => finishAudio(false);
        audio.onerror = () => finishAudio(true);

        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => finishAudio(true));
        }
        // Max safety timeout in case browser audio stalls silently
        scheduleAdvance(Math.max(timedDurationMs + 8000, 18000));
        return;
      } catch {
        // Fall through to ur-PK / subtitle timing
      }
    }

    if (tourState.lang === 'ur') {
      const urVoice = !tourState.muted ? pickPreferredVoice('ur') : null;
      if (urVoice && 'speechSynthesis' in window) {
        const utt = new window.SpeechSynthesisUtterance(text);
        utt.voice = urVoice;
        utt.lang = urVoice.lang;
        utt.rate = tourState.rate;
        utt.volume = tourState.volume;
        utt.onend = () => scheduleAdvance(650);
        utt.onerror = () => scheduleAdvance(timedDurationMs);
        window.speechSynthesis.speak(utt);
        scheduleAdvance(timedDurationMs + 4000);
        return;
      }
      if (audioBadgeEl) audioBadgeEl.textContent = tourState.muted ? 'Muted • Urdu Subtitles' : 'Urdu Subtitles Active';
      scheduleAdvance(timedDurationMs);
      return;
    }

    // ENGLISH NARRATION: Natural female Web Speech voice
    const hasSpeech = !tourState.muted && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function';
    const voice = hasSpeech ? pickPreferredVoice('en') : null;
    if (audioBadgeEl) audioBadgeEl.textContent = tourState.muted ? 'Muted • Subtitles' : 'English Voice • Isolated Demo';

    if (hasSpeech) {
      try {
        const utt = new window.SpeechSynthesisUtterance(text);
        if (voice) utt.voice = voice;
        utt.lang = 'en-US';
        utt.rate = tourState.rate;
        utt.volume = tourState.volume;
        utt.pitch = 1.03;

        const spokenAt = performance.now();
        let ended = false;
        const onSpeechDone = () => {
          if (ended) return;
          ended = true;
          clearInterval(tourState.keepAliveTimer);
          const spokeMs = performance.now() - spokenAt;
          const waitDuration = spokeMs < 1800 ? Math.max(650, timedDurationMs - spokeMs) : 650;
          scheduleAdvance(waitDuration);
        };
        utt.onend = onSpeechDone;
        utt.onerror = onSpeechDone;

        window.speechSynthesis.speak(utt);

        tourState.keepAliveTimer = setInterval(() => {
          if (!tourState.paused && !ended && window.speechSynthesis.speaking) {
            try { window.speechSynthesis.resume(); } catch { /* ignore */ }
          }
        }, 4000);
        scheduleAdvance(timedDurationMs + 5000);
        return;
      } catch {
        // Fallback below
      }
    }

    scheduleAdvance(timedDurationMs);
  }

  async function goToStep(idx) {
    if (tourState.destroyed) return;
    tourState.stepIdx = Math.max(0, Math.min(TOUR_STEPS.length - 1, idx));
    const stepToken = ++tourState.token;
    const step = TOUR_STEPS[tourState.stepIdx];

    if (titleEl) titleEl.textContent = `Step ${tourState.stepIdx + 1} of ${TOUR_STEPS.length} • ${step.title}`;
    if (subtitleEl) {
      subtitleEl.setAttribute('dir', tourState.lang === 'ur' ? 'rtl' : 'ltr');
      subtitleEl.textContent = tourState.lang === 'ur' ? step.ur : step.en;
    }
    if (progressEl) {
      progressEl.style.width = `${Math.round(((tourState.stepIdx + 1) / TOUR_STEPS.length) * 100)}%`;
    }
    if (playPauseBtn) playPauseBtn.textContent = tourState.paused ? 'Resume' : 'Pause';
    waveformEl?.classList.toggle('is-playing', !tourState.paused && !tourState.muted);

    if (step.route === 'companion') {
      window.__medimenuCompanionTab = 'overview';
    }
    navigateTo(step.route);
    await waitMs(120);
    if (tourState.destroyed || tourState.token !== stepToken) return;

    focusSpotlight(step.spotlightSelector);
    speakCurrentStep(step, stepToken);

    if (typeof step.onEnter === 'function') {
      const stale = () => tourState.destroyed || tourState.token !== stepToken;
      step.onEnter({
        moveCursorTo: async (sel, shouldClick = false) => {
          if (stale()) return;
          await moveCursorTo(sel, shouldClick);
        },
        focusSpotlight: (sel) => {
          if (stale()) return;
          focusSpotlight(sel);
        },
        rerenderApp: () => {
          if (stale()) return;
          if (step.route === 'companion') {
      window.__medimenuCompanionTab = 'overview';
    }
    navigateTo(step.route);
        }
      }).catch(() => {});
    }
  }

  tourState.scrollListener = () => {
    if (currentSpotlightSel) {
      updateSpotlightRect(document.querySelector(currentSpotlightSel));
    }
  };
  window.addEventListener('scroll', tourState.scrollListener, true);
  window.addEventListener('resize', tourState.scrollListener);

  // Wire Floating Player Controls
  playPauseBtn?.addEventListener('click', () => {
    if (playPauseBtn.textContent === 'Replay') {
      tourState.paused = false;
      goToStep(0);
      return;
    }
    tourState.paused = !tourState.paused;
    playPauseBtn.textContent = tourState.paused ? 'Resume' : 'Pause';
    waveformEl?.classList.toggle('is-playing', !tourState.paused && !tourState.muted);
    if (tourState.paused) {
      clearSpeechAndTimers();
    } else {
      speakCurrentStep(TOUR_STEPS[tourState.stepIdx], tourState.token);
    }
  });

  document.getElementById('vt-prev-btn')?.addEventListener('click', () => {
    tourState.paused = false;
    goToStep(tourState.stepIdx - 1);
  });
  document.getElementById('vt-replay-step-btn')?.addEventListener('click', () => {
    tourState.paused = false;
    goToStep(tourState.stepIdx);
  });
  document.getElementById('vt-next-btn')?.addEventListener('click', () => {
    tourState.paused = false;
    goToStep(tourState.stepIdx + 1);
  });
  document.getElementById('vt-restart-btn')?.addEventListener('click', () => {
    tourState.paused = false;
    goToStep(0);
  });

  document.getElementById('vt-player-test-btn')?.addEventListener('click', () => {
    const step = TOUR_STEPS[tourState.stepIdx];
    clearSpeechAndTimers();
    if (!tourState.paused) speakCurrentStep(step, tourState.token);
    else testDemoVoice(tourState.lang, tourState.rate, tourState.volume);
  });

  document.getElementById('vt-player-speed')?.addEventListener('change', (e) => {
    tourState.rate = Number(e.target.value) || 1.0;
    if (tourState.activeAudio) tourState.activeAudio.playbackRate = tourState.rate;
    else if (!tourState.paused) speakCurrentStep(TOUR_STEPS[tourState.stepIdx], tourState.token);
  });

  document.getElementById('vt-player-vol')?.addEventListener('input', (e) => {
    tourState.volume = Math.max(0, Math.min(1, Number(e.target.value)));
    if (tourState.activeAudio && !tourState.muted) tourState.activeAudio.volume = tourState.volume;
  });

  muteBtn?.addEventListener('click', () => {
    tourState.muted = !tourState.muted;
    muteBtn.textContent = tourState.muted ? 'Unmute' : 'Mute';
    waveformEl?.classList.toggle('is-playing', !tourState.paused && !tourState.muted);
    if (tourState.muted) {
      clearSpeechAndTimers();
      if (!tourState.paused) speakCurrentStep(TOUR_STEPS[tourState.stepIdx], tourState.token);
    } else if (!tourState.paused) {
      speakCurrentStep(TOUR_STEPS[tourState.stepIdx], tourState.token);
    }
  });

  langBtn?.addEventListener('click', () => {
    tourState.lang = tourState.lang === 'en' ? 'ur' : 'en';
    langBtn.textContent = tourState.lang === 'ur' ? 'اردو / EN' : 'EN / اردو';
    const step = TOUR_STEPS[tourState.stepIdx];
    if (subtitleEl) {
      subtitleEl.setAttribute('dir', tourState.lang === 'ur' ? 'rtl' : 'ltr');
      subtitleEl.textContent = tourState.lang === 'ur' ? step.ur : step.en;
    }
    if (!tourState.paused) speakCurrentStep(step, tourState.token);
  });

  document.getElementById('vt-exit-btn')?.addEventListener('click', () => {
    stopVoiceGuidedTour({ restore: true });
  });

  activeTour = {
    stop({ restore = true } = {}) {
      tourState.destroyed = true;
      tourState.token += 1;
      clearSpeechAndTimers();
      window.removeEventListener('scroll', tourState.scrollListener, true);
      window.removeEventListener('resize', tourState.scrollListener);
      document.getElementById('voicetour-root')?.remove();
      document.querySelector('.modal-backdrop')?.remove();
      if (restore) {
        restoreSessionState(userSnapshot);
        navigateTo('landing');
        showToast('Exited demo tour safely — original data preserved.', 'success');
      }
    }
  };

  goToStep(0);
  return activeTour;
}

export function stopVoiceGuidedTour({ restore = true } = {}) {
  if (activeTour) {
    const t = activeTour;
    activeTour = null;
    t.stop({ restore });
  }
}

let inviteTimer = null;
let inviteResizeHandler = null;

export function dismissLandingDemoInvitation(rememberSession = true) {
  if (inviteTimer) {
    clearTimeout(inviteTimer);
    inviteTimer = null;
  }
  if (inviteResizeHandler) {
    window.removeEventListener('resize', inviteResizeHandler);
    window.removeEventListener('scroll', inviteResizeHandler);
    inviteResizeHandler = null;
  }
  if (rememberSession) {
    try { sessionStorage.setItem(INVITE_SESSION_KEY, '1'); } catch { /* ignore */ }
  }
  document.getElementById('demo-invite-layer')?.remove();
  document.getElementById('hero-watch-demo-btn')?.classList.remove('demo-btn-spotlighted');
}

export function scheduleLandingDemoInvitation({ onBrowseFreeDemo } = {}) {
  dismissLandingDemoInvitation(false);
  try {
    if (sessionStorage.getItem(INVITE_SESSION_KEY) === '1') return;
  } catch { /* ignore */ }

  if (document.getElementById('view-landing')?.classList.contains('hidden')) return;

  inviteTimer = setTimeout(() => {
    const landing = document.getElementById('view-landing');
    const targetBtn = document.getElementById('hero-watch-demo-btn');
    if (!landing || landing.classList.contains('hidden') || !targetBtn) return;
    if (document.getElementById('voicetour-root') || document.getElementById('vt-intro-backdrop')) return;

    targetBtn.classList.add('demo-btn-spotlighted');

    const root = document.createElement('div');
    root.id = 'demo-invite-layer';
    root.className = 'demo-invite-layer';
    root.innerHTML = `
      <div class="demo-invite-ripple" id="demo-invite-ripple" aria-hidden="true"></div>
      <div class="demo-invite-badge" id="demo-invite-play-pill" aria-hidden="true">
        <span class="demo-invite-play-icon">&#9654;</span>
        <span class="vt-waveform is-playing" style="height:16px;"><span></span><span></span><span></span><span></span><span></span></span>
      </div>
      <svg class="demo-invite-arrow-svg" id="demo-invite-arrow" width="110" height="72" viewBox="0 0 110 72" fill="none" aria-hidden="true">
        <path class="demo-arrow-path" d="M 102 58 Q 52 58 20 14" stroke="url(#inviteArrowGrad)" stroke-width="3" stroke-linecap="round"/>
        <path d="M 14 24 L 18 11 L 31 16" stroke="#20D9F5" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        <defs>
          <linearGradient id="inviteArrowGrad" x1="102" y1="58" x2="20" y2="14" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#794CFF"/>
            <stop offset="100%" stop-color="#20D9F5"/>
          </linearGradient>
        </defs>
      </svg>
      <aside class="demo-invite-bubble" id="demo-invite-bubble" role="dialog" aria-label="Interactive guided tour invitation">
        <div class="demo-invite-head">
          <div class="vt-waveform is-playing" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span></div>
          <div>
            <strong>New here? Let me show you around!</strong>
            <span>Experience MediMenu AI in under 2 minutes.</span>
          </div>
          <button type="button" class="demo-invite-x" id="demo-invite-close" aria-label="Dismiss invitation">&times;</button>
        </div>
        <div class="demo-invite-actions">
          <button type="button" class="btn btn-primary btn-sm" id="demo-invite-start">&#9654; Start Guided Demo</button>
          <button type="button" class="btn btn-ghost btn-sm" id="demo-invite-dismiss">Explore Myself</button>
        </div>
      </aside>
    `;
    document.body.appendChild(root);

    const positionInvite = () => {
      const r = targetBtn.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const rippleEl = document.getElementById('demo-invite-ripple');
      const pillEl = document.getElementById('demo-invite-play-pill');
      const arrowEl = document.getElementById('demo-invite-arrow');
      const bubbleEl = document.getElementById('demo-invite-bubble');

      if (rippleEl) {
        rippleEl.style.left = `${r.left + r.width * 0.5}px`;
        rippleEl.style.top = `${r.top + r.height * 0.5}px`;
        rippleEl.style.width = `${r.width + 18}px`;
        rippleEl.style.height = `${r.height + 16}px`;
      }
      const isNarrow = window.innerWidth < 680;
      if (pillEl) {
        if (isNarrow) {
          pillEl.style.left = `${Math.max(14, r.left + 8)}px`;
          pillEl.style.top = `${Math.min(window.innerHeight - 230, r.bottom + 8)}px`;
        } else {
          pillEl.style.left = `${Math.max(14, r.left - 8)}px`;
          pillEl.style.top = `${Math.max(76, r.top - 34)}px`;
        }
      }
      if (arrowEl) {
        arrowEl.style.display = isNarrow ? 'none' : 'block';
        arrowEl.style.left = `${Math.min(window.innerWidth - 120, r.left + r.width * 0.52)}px`;
        arrowEl.style.top = `${Math.min(window.innerHeight - 180, r.bottom + 4)}px`;
      }
      if (bubbleEl) {
        if (isNarrow) {
          bubbleEl.style.left = '12px';
          bubbleEl.style.right = '12px';
          bubbleEl.style.bottom = '14px';
          bubbleEl.style.top = 'auto';
        } else {
          const bRect = bubbleEl.getBoundingClientRect();
          const bh = Math.max(180, bRect.height || 220);
          const bx = Math.min(window.innerWidth - 346, Math.max(16, r.left + r.width * 0.55));
          const by = Math.max(76, Math.min(window.innerHeight - bh - 18, r.bottom + 22));
          bubbleEl.style.left = `${bx}px`;
          bubbleEl.style.top = `${by}px`;
          bubbleEl.style.right = 'auto';
          bubbleEl.style.bottom = 'auto';
        }
      }
    };

    positionInvite();
    inviteResizeHandler = positionInvite;
    window.addEventListener('resize', positionInvite);
    window.addEventListener('scroll', positionInvite, { passive: true });

    root.querySelector('#demo-invite-start')?.addEventListener('click', () => {
      dismissLandingDemoInvitation(true);
      openInteractiveDemoIntro({ onBrowseFreeDemo });
    });
    root.querySelector('#demo-invite-dismiss')?.addEventListener('click', () => dismissLandingDemoInvitation(true));
    root.querySelector('#demo-invite-close')?.addEventListener('click', () => dismissLandingDemoInvitation(true));
  }, 1500);
}

export { TOUR_STEPS };
