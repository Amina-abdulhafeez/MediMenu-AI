/**
 * MediMenu AI — Serene Home Dashboard (js/dashboard.js)
 * Stage B Visual Redesign:
 *  - Spacious, clutter-free Home workspace: Personalized greeting, Signature Hero plate,
 *    max 3 profile-adapted Today's Overview metrics, and latest 2 Recent Activity items + View All.
 *  - Deep analytics, forms, medication tables, and charts stay in dedicated sections.
 *  - Non-wellness profiles get an immediate 1-click "What Should I Do Now?" interactive modal + live timer continuity.
 *  - Strict Rule: Consumed nutrition totals come ONLY from Meal Diary entries (never Meal Basket).
 */

import { summarizeDiaryRange } from './diary.js';
import { computeBpStats, computeGlucoseStats } from './healthtracker.js';
import {
  openIJustAteModal,
  renderCountdownWidgetHTML,
  wireCountdownWidgets
} from './mealresponse.js';
import { getNextMedicationSummary } from './medications.js';
import { getDailyTargets } from './nutrition.js';
import { renderWhatShouldIDoNowSection } from './whatnow.js';
import {
  getActivityLogs,
  getHealthLogs,
  getIsDemoMode,
  getMealDiary,
  getMedDoseLogs,
  getMedications,
  getPostMealTimers,
  getRecentScans,
  loadProfile
} from './storage.js';
import { escapeHTML, formatDateLong, getGreetingByHour, iconSVG } from './utils.js';

function openWhatNowModal({ profile, foods, onNavigate, onExportPdf, onRefreshDashboard }) {
  document.querySelector('.whatnow-modal-backdrop')?.remove();
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop whatnow-modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal-dialog modal-dialog-xl" role="dialog" aria-modal="true" aria-label="What Should I Do Now Assistant">
      <div class="modal-head">
        <div>
          <span class="badge badge-violet" style="margin-bottom:6px;">Personalized Support</span>
          <h3 style="margin:0;">What Should I Do Now?</h3>
        </div>
        <button type="button" class="btn-icon" id="whatnow-modal-close" aria-label="Close modal">${iconSVG('x', 18)}</button>
      </div>
      <div id="whatnow-modal-body"></div>
    </div>
  `;
  const close = () => backdrop.remove();
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });
  backdrop.querySelector('#whatnow-modal-close')?.addEventListener('click', close);
  document.body.appendChild(backdrop);

  const slot = backdrop.querySelector('#whatnow-modal-body');
  if (slot) {
    renderWhatShouldIDoNowSection(slot, {
      profile,
      foods,
      onNavigate: (r) => {
        close();
        onNavigate(r);
      },
      onExportPdf,
      onRefreshDashboard: () => {
        close();
        onRefreshDashboard?.();
      }
    });
  }
}

export function renderDashboardView(container, {
  profile,
  foods,
  onNavigate,
  onAddToBasket,
  onAddToCompare,
  onToggleSave,
  onExportPdf = null
}) {
  const isDemo = getIsDemoMode() || Boolean(profile?.isDemo);
  const condition = profile?.condition || 'both';
  const showGlucose = condition === 'diabetes' || condition === 'both';
  const showBP = condition === 'heart' || condition === 'both';

  const targets = getDailyTargets(profile);
  const healthLogs = getHealthLogs() || [];
  const meds = getMedications() || [];
  const doseLogs = getMedDoseLogs() || [];
  const activities = getActivityLogs() || [];
  const recentScans = getRecentScans() || [];
  const todayStr = new Date().toISOString().slice(0, 10);
  const diaryEntries = getMealDiary() || [];
  const todayDiary = summarizeDiaryRange(diaryEntries, todayStr, todayStr);
  const activeTimers = (getPostMealTimers() || []).filter((t) => t.status === 'active');

  const gStats = computeGlucoseStats(healthLogs, 'mg/dL');
  const bpStats = computeBpStats(healthLogs);
  const medSummary = getNextMedicationSummary(meds, doseLogs);
  const todayActivityMin = activities
    .filter((a) => (a.date || a.recordedAt || '').slice(0, 10) === todayStr)
    .reduce((acc, a) => acc + (Number(a.durationMin) || 0), 0);

  // Max 3 concise metrics in Today's Overview tailored strictly to active profile
  const overviewMetrics = [];
  if (condition === 'diabetes') {
    overviewMetrics.push({
      label: 'Latest Glucose',
      value: gStats.latest ? `${gStats.latest.mgdl} mg/dL` : 'Not logged',
      sub: gStats.latest ? `${gStats.latest.context || 'Reading'} recorded` : 'Tap Log in My Health',
      accent: 'cyan',
      route: 'companion',
      tab: 'glucose'
    });
    overviewMetrics.push({
      label: 'Carbohydrates Today',
      value: `${Number((todayDiary.totals.carbohydrates || 0).toFixed(1))} g`,
      sub: `${targets.carbsG} g daily reference • ${(todayDiary.entries || []).length} meals`,
      accent: 'mint',
      route: 'diary'
    });
    overviewMetrics.push({
      label: 'Next Medication',
      value: medSummary?.nextMed ? medSummary.nextMed.name : (meds.length ? 'Schedule set' : 'None configured'),
      sub: medSummary?.nextTime || (meds.length ? 'On track today' : 'Manage in My Health'),
      accent: 'violet',
      route: 'companion',
      tab: 'meds'
    });
  } else if (condition === 'heart') {
    overviewMetrics.push({
      label: 'Blood Pressure',
      value: bpStats.latest ? `${bpStats.latest.sys}/${bpStats.latest.dia}` : 'Not logged',
      sub: (bpStats.latest?.pulse || bpStats.latest?.hr) ? `Resting HR ${bpStats.latest.pulse || bpStats.latest.hr} bpm` : 'Record BP in My Health',
      accent: 'coral',
      route: 'companion',
      tab: 'bp'
    });
    overviewMetrics.push({
      label: 'Sodium Today',
      value: `${Math.round(todayDiary.totals.sodium || 0)} mg`,
      sub: `${targets.sodiumMg} mg daily guidance • ${(todayDiary.entries || []).length} meals`,
      accent: 'mint',
      route: 'diary'
    });
    overviewMetrics.push({
      label: 'Daily Activity',
      value: `${todayActivityMin} min`,
      sub: `Goal ${profile?.dailyActivityGoalMin || 30} min`,
      accent: 'orange',
      route: 'companion',
      tab: 'activity'
    });
  } else if (condition === 'both') {
    overviewMetrics.push({
      label: 'Glucose & BP',
      value: gStats.latest
        ? `${gStats.latest.mgdl} mg/dL${bpStats.latest ? ` • ${bpStats.latest.sys}/${bpStats.latest.dia}` : ''}`
        : (bpStats.latest ? `${bpStats.latest.sys}/${bpStats.latest.dia} mmHg` : 'No readings yet'),
      sub: `${showGlucose && showBP ? 'Diabetes & Heart Focus' : ''}`,
      accent: 'coral',
      route: 'companion',
      tab: 'overview'
    });
    overviewMetrics.push({
      label: 'Meals & Carbs Today',
      value: `${Math.round(todayDiary.totals.calories || 0)} kcal`,
      sub: `${Number((todayDiary.totals.carbohydrates || 0).toFixed(1))} g carbs • ${Math.round(todayDiary.totals.sodium || 0)} mg Na`,
      accent: 'mint',
      route: 'diary'
    });
    overviewMetrics.push({
      label: 'Medication Schedule',
      value: medSummary?.nextMed ? medSummary.nextMed.name : (meds.length ? 'Scheduled' : 'Not set'),
      sub: medSummary?.nextTime || `${todayActivityMin} min activity today`,
      accent: 'violet',
      route: 'companion',
      tab: 'meds'
    });
  } else {
    // General Wellness
    overviewMetrics.push({
      label: 'Calories Consumed',
      value: `${Math.round(todayDiary.totals.calories || 0)} kcal`,
      sub: `${targets.calories} kcal daily goal • ${(todayDiary.entries || []).length} meals`,
      accent: 'violet',
      route: 'diary'
    });
    overviewMetrics.push({
      label: 'Protein & Fibre',
      value: `${Number((todayDiary.totals.protein || 0).toFixed(1))} g / ${Number((todayDiary.totals.dietaryFibre || 0).toFixed(1))} g`,
      sub: `Target ${targets.proteinG} g protein • ${targets.fibreG} g fibre`,
      accent: 'mint',
      route: 'diary'
    });
    overviewMetrics.push({
      label: 'Physical Activity',
      value: `${todayActivityMin} min`,
      sub: `${profile?.activityPreference || 'Walking'} (${profile?.dailyActivityGoalMin || 30} min goal)`,
      accent: 'orange',
      route: 'companion',
      tab: 'activity'
    });
  }

  // Strictly latest 2 items in Recent Activity (from Diary, Health Logs, or Menu Scans)
  const activityFeed = [];
  diaryEntries.slice(0, 3).forEach((d) => {
    activityFeed.push({
      sortKey: `${d.date || ''}T${d.time || '00:00'}`,
      title: d.foodName || 'Logged Meal',
      meta: `${d.mealType || 'Meal'} • ${d.calories != null ? `${Math.round(d.calories)} kcal` : 'Nutrition partial'}`,
      icon: 'utensils',
      route: 'diary'
    });
  });
  healthLogs.slice(0, 3).forEach((h) => {
    activityFeed.push({
      sortKey: h.recordedAt || '',
      title: h.type === 'glucose'
        ? `Glucose Reading: ${h.value} ${h.measurementUnit || 'mg/dL'}`
        : h.type === 'bp'
          ? `Blood Pressure: ${h.sys}/${h.dia} mmHg`
          : 'Health Reading Recorded',
      meta: `${(h.recordedAt || '').slice(0, 10)} • ${h.context || 'My Health'}`,
      icon: h.type === 'bp' ? 'heart' : 'activity',
      route: 'companion'
    });
  });
  recentScans.slice(0, 2).forEach((s) => {
    activityFeed.push({
      sortKey: s.scannedAt || '',
      title: `Menu Scan (${s.dishCount || (s.dishes || []).length || 0} dishes)`,
      meta: `${(s.scannedAt || '').slice(0, 10)} • ${s.mode === 'family' ? 'Family Dining' : 'Individual'}`,
      icon: 'scan',
      route: 'scanner'
    });
  });
  activityFeed.sort((a, b) => String(b.sortKey).localeCompare(String(a.sortKey)));
  const latestTwo = activityFeed.slice(0, 2);

  const hr = new Date().getHours();
  const skyMeta = hr >= 5 && hr < 12
    ? { cls: 'sky-morning', label: 'Morning Sunlight' }
    : hr >= 12 && hr < 17
      ? { cls: 'sky-day', label: 'Clear Daylight' }
      : hr >= 17 && hr < 21
        ? { cls: 'sky-evening', label: 'Evening Glow' }
        : { cls: 'sky-night', label: 'Nighttime Calm' };

  container.innerHTML = `
    <div class="dash-serene-shell view-animate">
      <!-- Greeting + Time-Sensitive Sky Visual + Contextual Quick Actions -->
      <div class="dash-top-row">
        <div>
          <span class="dash-sky-pill ${skyMeta.cls}"><span class="dash-sky-orb" aria-hidden="true"></span>${skyMeta.label}</span>
          <span class="dash-date-eyebrow" style="display:block;">${escapeHTML(formatDateLong())}${isDemo ? ' • Demo Mode' : ''}</span>
          <h1 class="dash-greeting-title">${getGreetingByHour()}, ${escapeHTML(profile.firstName)}</h1>
        </div>
        <div class="dash-top-actions">
          ${condition !== 'wellness' ? `
            <button type="button" class="btn btn-soft btn-sm" id="dash-open-whatnow-modal-btn">
              ${iconSVG('sparkles', 16)} What Should I Do Now?
            </button>
          ` : ''}
          <button type="button" class="btn btn-secondary btn-sm" id="comp-open-ija-top">
            ${iconSVG('utensils', 16)} I Just Ate
          </button>
        </div>
      </div>

      <!-- Signature Hero Banner Card -->
      <section class="dash-hero-card reveal-on-scroll is-visible" aria-label="Menu Scanner Launch">
        <div class="dash-hero-copy">
          <span class="badge" style="background:rgba(56,230,161,0.18);color:#56F2B4;border:1px solid rgba(56,230,161,0.35);margin-bottom:14px;">
            Intelligent Menu Analysis
          </span>
          <h2>What's on the menu today?</h2>
          <p>
            Scan any restaurant menu photo or enter dishes manually to receive personalized food rankings,
            transparent nutrition insights, and safer portion guidance.
          </p>
          <div class="dash-hero-actions">
            <button type="button" class="btn btn-hero-white" id="dash-scan-menu-btn">
              ${iconSVG('scan', 18)} Scan Menu
            </button>
            <button type="button" class="btn btn-hero-outline" id="dash-manual-entry-btn">
              ${iconSVG('plus', 17)} Enter Food Manually
            </button>
          </div>
        </div>

        <div class="dash-hero-visual">
          <div class="dash-hero-halo" aria-hidden="true"></div>
          <div class="dash-steam-layer" aria-hidden="true">
            <span class="dash-steam-wisp"></span>
            <span class="dash-steam-wisp"></span>
            <span class="dash-steam-wisp"></span>
          </div>
          <img src="assets/images/food/dish-tikka-photo.webp" alt="Grilled Chicken Tikka and fresh vegetables" class="dash-hero-plate-img">
          <div class="dash-hero-mini-chip">
            <span class="hero-dot dot-mint"></span> Personalized Ranking Ready
          </div>
        </div>
      </section>

      ${activeTimers.length > 0 ? `
        <section style="margin-bottom:24px;">
          ${activeTimers.slice(0, 1).map((t) => renderCountdownWidgetHTML(t)).join('')}
        </section>
      ` : ''}

      <!-- Compact Today's Overview (Max 3 Metrics) -->
      <section class="dash-overview-section reveal-on-scroll is-visible" aria-label="Today's Overview">
        <div class="panel-head" style="margin-bottom:14px;">
          <h2 class="section-compact-title">Today's Overview</h2>
          <button type="button" class="btn btn-ghost btn-sm" id="dash-open-insights-btn">View Insights →</button>
        </div>
        <div class="dash-overview-3">
          ${overviewMetrics.slice(0, 3).map((m, idx) => {
            const numMatch = String(m.value || '').match(/^(\d+(?:\.\d+)?)\s*(.*)$/);
            const hasCountup = Boolean(numMatch && !String(m.value).includes('/') && !String(m.value).includes('•'));
            const pct = m.label.includes('Activity')
              ? Math.min(100, Math.round((todayActivityMin / Math.max(1, profile?.dailyActivityGoalMin || 30)) * 100))
              : m.label.includes('Calories')
                ? Math.min(100, Math.round(((todayDiary.totals.calories || 0) / Math.max(1, targets.calories)) * 100))
                : m.label.includes('Sodium')
                  ? Math.min(100, Math.round(((todayDiary.totals.sodium || 0) / Math.max(1, targets.sodiumMg)) * 100))
                  : m.label.includes('Carb')
                    ? Math.min(100, Math.round(((todayDiary.totals.carbohydrates || 0) / Math.max(1, targets.carbsG)) * 100))
                    : 68;
            const ringLen = 100.53;
            const ringOff = (ringLen - (ringLen * pct) / 100).toFixed(1);
            return `
            <button type="button" class="card dash-kpi-compact accent-${m.accent} stagger-card" style="animation-delay:${idx * 70}ms;display:flex;justify-content:space-between;align-items:center;gap:12px;" data-overview-nav="${m.route}" ${m.tab ? `data-overview-tab="${m.tab}"` : ''}>
              <div style="text-align:left;min-width:0;flex:1;">
                <span class="kpi-compact-label">${escapeHTML(m.label)}</span>
                <strong class="kpi-compact-value" ${hasCountup ? `data-countup-val="${numMatch[1]}" data-countup-decimals="${numMatch[1].includes('.') ? 1 : 0}" data-countup-suffix="${escapeHTML(numMatch[2] ? ' ' + numMatch[2] : '')}"` : ''}>${escapeHTML(m.value)}</strong>
                <span class="kpi-compact-sub">${escapeHTML(m.sub)}</span>
              </div>
              <svg width="42" height="42" viewBox="0 0 42 42" style="flex-shrink:0;" aria-hidden="true">
                <circle cx="21" cy="21" r="16" fill="none" stroke="var(--border)" stroke-width="4"/>
                <circle cx="21" cy="21" r="16" fill="none" stroke="currentColor" stroke-width="4" stroke-dasharray="${ringLen}" stroke-dashoffset="${ringOff}" stroke-linecap="round" transform="rotate(-90 21 21)" style="transition:stroke-dashoffset 650ms ease;"/>
              </svg>
            </button>`;
          }).join('')}
        </div>
      </section>

      <!-- Compact Recent Activity (Latest 2 + View All) -->
      <section class="card dash-recent-panel reveal-on-scroll is-visible" aria-label="Recent Activity">
        <div class="panel-head" style="margin-bottom:14px;">
          <h2 class="section-compact-title">Recent Activity</h2>
          <button type="button" class="btn btn-ghost btn-sm" id="dash-view-all-activity-btn">View All →</button>
        </div>
        ${latestTwo.length > 0 ? `
          <div class="dash-recent-2">
            ${latestTwo.map((item) => `
              <button type="button" class="recent-row-item" data-recent-nav="${item.route}">
                <span class="recent-row-icon">${iconSVG(item.icon, 18)}</span>
                <span class="recent-row-text">
                  <strong>${escapeHTML(item.title)}</strong>
                  <span>${escapeHTML(item.meta)}</span>
                </span>
                <span class="recent-row-arrow">${iconSVG('arrowRight', 16)}</span>
              </button>
            `).join('')}
          </div>
        ` : `
          <div class="empty-state" style="padding:22px 16px;">
            <h4>No recent activity recorded today</h4>
            <p>Start by scanning a restaurant menu, logging a meal, or recording a reading in My Health.</p>
            <button type="button" class="btn btn-soft btn-sm" id="dash-empty-ija-btn">Record First Meal</button>
          </div>
        `}
      </section>
    </div>
  `;

  const refreshDash = () => {
    const latestProf = loadProfile() || profile;
    renderDashboardView(container, {
      profile: latestProf,
      foods,
      onNavigate,
      onAddToBasket,
      onAddToCompare,
      onToggleSave,
      onExportPdf
    });
  };

  container.querySelector('#dash-open-whatnow-modal-btn')?.addEventListener('click', () => {
    openWhatNowModal({ profile, foods, onNavigate, onExportPdf, onRefreshDashboard: refreshDash });
  });

  const launchIJustAte = () => openIJustAteModal({ foods, profile, onComplete: refreshDash });
  container.querySelector('#comp-open-ija-top')?.addEventListener('click', launchIJustAte);
  container.querySelector('#dash-empty-ija-btn')?.addEventListener('click', launchIJustAte);

  container.querySelector('#dash-scan-menu-btn')?.addEventListener('click', () => onNavigate('scanner'));
  container.querySelector('#dash-manual-entry-btn')?.addEventListener('click', () => {
    window.__medimenuFocusManualEntry = true;
    onNavigate('scanner');
  });
  container.querySelector('#dash-open-insights-btn')?.addEventListener('click', () => onNavigate('analytics'));
  container.querySelector('#dash-view-all-activity-btn')?.addEventListener('click', () => onNavigate('diary'));

  container.querySelectorAll('[data-overview-nav]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.getAttribute('data-overview-tab');
      if (tab) window.__medimenuCompanionTab = tab;
      onNavigate(btn.getAttribute('data-overview-nav'));
    });
  });

  container.querySelectorAll('[data-recent-nav]').forEach((btn) => {
    btn.addEventListener('click', () => onNavigate(btn.getAttribute('data-recent-nav')));
  });

  wireCountdownWidgets(container, { profile, foods, onChanged: refreshDash });
}
