/**
 * MediMenu AI — Signature "My Health" Interactive Visualizations (js/healthvisuals.js)
 *
 * Strictly Illustrative Visualizations:
 *  - Heart Health: Translucent layered Coral/Violet/Blue anatomical heart SVG + animated ECG pulse waveform
 *    displaying ONLY actual recorded BP, heart rate, and sodium intake.
 *  - Diabetes: Luminous Cyan/Violet floating glucose droplet + recorded readings, weekly trends & reminders.
 *  - Both Conditions: Instant toggle between Heart & Glucose signature views.
 *  - General Wellness: Orbital harmony visual summarizing recorded meals, fibre, and weekly physical activity.
 *
 * Never implies continuous live biometric monitoring or fabricates readings.
 */

import { escapeHTML } from './utils.js';

function heartSvgMarkup() {
  return `
    <div class="health-visual-center">
      <svg class="heart-beat-svg" width="210" height="220" viewBox="0 0 210 220" role="img" aria-label="Illustrative anatomical heart health graphic">
        <defs>
          <radialGradient id="heartCoreGrad" cx="38%" cy="32%" r="70%">
            <stop offset="0%" stop-color="#FF587E" stop-opacity="0.92"/>
            <stop offset="48%" stop-color="#794CFF" stop-opacity="0.88"/>
            <stop offset="100%" stop-color="#20D9F5" stop-opacity="0.72"/>
          </radialGradient>
          <linearGradient id="vesselBlueGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#20D9F5" stop-opacity="0.9"/>
            <stop offset="100%" stop-color="#794CFF" stop-opacity="0.7"/>
          </linearGradient>
          <radialGradient id="heartSpecular" cx="30%" cy="24%" r="35%">
            <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.65"/>
            <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <!-- Outer Atmospheric Glow -->
        <ellipse cx="105" cy="122" rx="76" ry="74" fill="#794CFF" opacity="0.20"/>
        <!-- Aorta & Superior Vessels -->
        <path d="M95 54 C92 32, 102 22, 118 22 C136 22, 144 38, 138 62" fill="none" stroke="url(#vesselBlueGrad)" stroke-width="15" stroke-linecap="round"/>
        <path d="M75 62 C70 42, 74 30, 86 28" fill="none" stroke="#FF587E" stroke-width="10" stroke-linecap="round" opacity="0.82"/>
        <path d="M112 22 L112 12 M126 24 L130 14" stroke="#20D9F5" stroke-width="6" stroke-linecap="round" opacity="0.85"/>
        <!-- Translucent Chamber Silhouette -->
        <path d="M104 68 C74 52, 42 74, 44 114 C46 154, 82 186, 110 202 C142 186, 174 150, 170 108 C166 72, 132 52, 104 68 Z"
              fill="url(#heartCoreGrad)" stroke="rgba(255,255,255,0.42)" stroke-width="2"/>
        <!-- Specular Gloss Overlay -->
        <path d="M104 72 C78 60, 50 78, 52 114 C54 146, 82 174, 106 190 Z" fill="url(#heartSpecular)"/>
        <!-- Inner Vascular Filaments -->
        <path d="M106 72 C102 104, 96 134, 82 164 M106 106 C122 118, 138 138, 146 160 M104 126 C92 134, 72 138, 58 134"
              fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="2.2" stroke-linecap="round"/>
      </svg>

      <!-- ECG Waveform Overlay -->
      <svg width="240" height="44" viewBox="0 0 240 44" style="margin-top:-12px;" aria-hidden="true">
        <path class="ecg-trace-path"
              d="M0 24 L54 24 L66 24 L74 14 L82 34 L94 4 L106 40 L116 24 L132 24 L142 18 L152 24 L240 24"
              fill="none" stroke="#20D9F5" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
      <span class="health-illustrative-note">Illustrative Visualization • Displays Recorded Readings Only</span>
    </div>
  `;
}

function glucoseDropletSvgMarkup() {
  return `
    <div class="health-visual-center">
      <svg class="droplet-float-svg" width="200" height="220" viewBox="0 0 200 220" role="img" aria-label="Illustrative glucose droplet graphic">
        <defs>
          <radialGradient id="dropGrad" cx="38%" cy="38%" r="68%">
            <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.9"/>
            <stop offset="28%" stop-color="#20D9F5" stop-opacity="0.92"/>
            <stop offset="72%" stop-color="#794CFF" stop-opacity="0.88"/>
            <stop offset="100%" stop-color="#38E6A1" stop-opacity="0.85"/>
          </radialGradient>
        </defs>
        <!-- Orbiting Glowing Particles -->
        <circle cx="42" cy="84" r="5" fill="#20D9F5" opacity="0.75"/>
        <circle cx="158" cy="112" r="4" fill="#38E6A1" opacity="0.8"/>
        <circle cx="144" cy="54" r="6" fill="#794CFF" opacity="0.65"/>
        <circle cx="58" cy="172" r="4" fill="#FF587E" opacity="0.55"/>
        <!-- Luminous Outer Halo -->
        <circle cx="100" cy="128" r="66" fill="#20D9F5" opacity="0.16"/>
        <!-- Sculptural Droplet -->
        <path d="M100 26 C100 26, 156 96, 156 136 C156 168, 131 192, 100 192 C69 192, 44 168, 44 136 C44 96, 100 26, 100 26 Z"
              fill="url(#dropGrad)" stroke="rgba(255,255,255,0.5)" stroke-width="2"/>
        <!-- Flowing Glucose Particles inside Droplet -->
        <g class="droplet-flow-particles">
          <circle cx="88" cy="148" r="4.5" fill="#FFFFFF" opacity="0.62"/>
          <circle cx="114" cy="130" r="3.5" fill="#38E6A1" opacity="0.78"/>
          <circle cx="98" cy="112" r="3" fill="#FFFFFF" opacity="0.70"/>
          <circle cx="118" cy="158" r="5" fill="#20D9F5" opacity="0.58"/>
        </g>
        <!-- Specular Reflection -->
        <ellipse cx="80" cy="116" rx="12" ry="26" transform="rotate(-18 80 116)" fill="#FFFFFF" opacity="0.32"/>
      </svg>
      <span class="health-illustrative-note">Illustrative Visualization • Displays Recorded Readings Only</span>
    </div>
  `;
}

function wellnessOrbitSvgMarkup({ caloriesPct = 0, activityPct = 0 }) {
  const c1 = 2 * Math.PI * 76;
  const o1 = c1 - (c1 * Math.min(100, Math.max(8, caloriesPct))) / 100;
  const c2 = 2 * Math.PI * 56;
  const o2 = c2 - (c2 * Math.min(100, Math.max(10, activityPct))) / 100;

  return `
    <div class="health-visual-center">
      <svg width="210" height="210" viewBox="0 0 210 210" role="img" aria-label="Illustrative wellness balance rings">
        <g class="wellness-orbit-ring" style="transform-origin:105px 105px;">
          <circle cx="105" cy="105" r="90" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="1.5" stroke-dasharray="6 8"/>
          <circle cx="195" cy="105" r="5" fill="#38E6A1"/>
          <circle cx="15" cy="105" r="4" fill="#20D9F5"/>
        </g>
        <circle cx="105" cy="105" r="76" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="10"/>
        <circle cx="105" cy="105" r="76" fill="none" stroke="#38E6A1" stroke-width="10" stroke-linecap="round"
                stroke-dasharray="${c1.toFixed(1)}" stroke-dashoffset="${o1.toFixed(1)}" transform="rotate(-90 105 105)"/>
        <circle cx="105" cy="105" r="56" fill="none" stroke="rgba(255,255,255,0.10)" stroke-width="10"/>
        <circle cx="105" cy="105" r="56" fill="none" stroke="#794CFF" stroke-width="10" stroke-linecap="round"
                stroke-dasharray="${c2.toFixed(1)}" stroke-dashoffset="${o2.toFixed(1)}" transform="rotate(-90 105 105)"/>
        <text x="105" y="100" text-anchor="middle" fill="#FFFFFF" font-size="14" font-weight="800">Wellness</text>
        <text x="105" y="118" text-anchor="middle" fill="#BCC5EB" font-size="11" font-weight="600">Nutrition &amp; Activity</text>
      </svg>
      <span class="health-illustrative-note">Illustrative Visualization • Displays Recorded Logs Only</span>
    </div>
  `;
}

/**
 * Renders the Stage D signature visual panel inside My Health Companion's Overview tab.
 */
export function renderSignatureHealthStageHTML({
  condition = 'both',
  visualMode = 'heart',
  gStats,
  displayUnit = 'mg/dL',
  bpStats,
  latestHr,
  todaySodiumMg = 0,
  weeklyActivityMin = 0,
  weeklyGoalMin = 210,
  todayCalories = 0,
  caloriesGoal = 2000,
  mealResponseCount = 0
}) {
  const showToggle = condition === 'both';
  const activeVisual = condition === 'heart'
    ? 'heart'
    : condition === 'diabetes'
      ? 'glucose'
      : condition === 'wellness'
        ? 'wellness'
        : (visualMode === 'glucose' ? 'glucose' : 'heart');

  const visualMarkup = activeVisual === 'heart'
    ? heartSvgMarkup()
    : activeVisual === 'glucose'
      ? glucoseDropletSvgMarkup()
      : wellnessOrbitSvgMarkup({
        caloriesPct: caloriesGoal ? Math.round((todayCalories / caloriesGoal) * 100) : 0,
        activityPct: weeklyGoalMin ? Math.round((weeklyActivityMin / weeklyGoalMin) * 100) : 0
      });

  const rightCards = activeVisual === 'heart'
    ? `
      <div class="health-metric-glass">
        <span>Latest Blood Pressure</span>
        <strong>${bpStats?.latest ? `${bpStats.latest.sys}/${bpStats.latest.dia} mmHg` : 'Not recorded'}</strong>
      </div>
      <div class="health-metric-glass">
        <span>Resting Heart Rate</span>
        <strong>${latestHr ? `${escapeHTML(latestHr.value)} bpm` : (bpStats?.latest?.pulse ? `${bpStats.latest.pulse} bpm` : 'Not recorded')}</strong>
      </div>
      <div class="health-metric-glass">
        <span>Today's Recorded Sodium</span>
        <strong>${Math.round(todaySodiumMg)} mg</strong>
      </div>
      <div class="health-metric-glass">
        <span>Weekly Activity</span>
        <strong>${weeklyActivityMin} / ${weeklyGoalMin} min</strong>
      </div>
    `
    : activeVisual === 'glucose'
      ? `
        <div class="health-metric-glass">
          <span>Latest Blood Glucose</span>
          <strong>${gStats?.latest ? `${gStats.latest.disp} ${escapeHTML(displayUnit)}` : 'Not recorded'}</strong>
        </div>
        <div class="health-metric-glass">
          <span>Weekly Average</span>
          <strong>${gStats?.weeklyAvg != null ? `${gStats.weeklyAvg} ${escapeHTML(displayUnit)}` : 'No weekly data'}</strong>
        </div>
        <div class="health-metric-glass">
          <span>Meal Response Observations</span>
          <strong>${mealResponseCount} paired record(s)</strong>
        </div>
        <div class="health-metric-glass">
          <span>Weekly Activity</span>
          <strong>${weeklyActivityMin} / ${weeklyGoalMin} min</strong>
        </div>
      `
      : `
        <div class="health-metric-glass">
          <span>Calories Consumed Today</span>
          <strong>${Math.round(todayCalories)} / ${caloriesGoal} kcal</strong>
        </div>
        <div class="health-metric-glass">
          <span>Weekly Activity Progress</span>
          <strong>${weeklyActivityMin} / ${weeklyGoalMin} min</strong>
        </div>
        <div class="health-metric-glass">
          <span>Today's Sodium Intake</span>
          <strong>${Math.round(todaySodiumMg)} mg</strong>
        </div>
      `;

  return `
    <section class="health-signature-stage reveal-on-scroll is-visible" aria-label="Personalized Health Visualization">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:14px;">
        <div>
          <span class="badge" style="background:rgba(255,255,255,0.14);color:#F8F9FF;border:1px solid rgba(255,255,255,0.22);">
            ${activeVisual === 'heart' ? 'Cardiovascular Overview' : activeVisual === 'glucose' ? 'Glucose Monitoring Overview' : 'Wellness Harmony Overview'}
          </span>
        </div>
        ${showToggle ? `
          <div class="segmented-control" style="background:rgba(255,255,255,0.10);border-color:rgba(255,255,255,0.18);">
            <button type="button" class="seg-btn ${activeVisual === 'heart' ? 'active' : ''}" data-health-visual="heart" style="${activeVisual === 'heart' ? 'background:#FF587E;color:#fff;' : 'color:#DCE3FF;'}">
              Heart View
            </button>
            <button type="button" class="seg-btn ${activeVisual === 'glucose' ? 'active' : ''}" data-health-visual="glucose" style="${activeVisual === 'glucose' ? 'background:#20D9F5;color:#06202A;' : 'color:#DCE3FF;'}">
              Glucose View
            </button>
          </div>
        ` : ''}
      </div>

      <div class="health-signature-grid">
        ${visualMarkup}
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:12px;">
          ${rightCards}
        </div>
      </div>
    </section>
  `;
}
