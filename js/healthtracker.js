/**
 * MediMenu AI — Comprehensive "My Health Companion" Module (js/healthtracker.js)
 * Submodules A (Glucose), B (Medications & Insulin), C (Understand My Meal Response),
 * D (Blood Pressure Management), E (Physical Activity Timer & Planner), F (Safety & Privacy).
 * Strict safety boundaries: Never diagnoses, prescribes, or adjusts medication/exercise doses.
 */

import { renderSignatureHealthStageHTML } from './healthvisuals.js';
import { summarizeDiaryRange } from './diary.js';
import {
  findComparableHistoricalMeals,
  openIJustAteModal,
  renderCountdownWidgetHTML,
  wireCountdownWidgets
} from './mealresponse.js';
import { renderMedicationSubmodule } from './medications.js';
import { getDailyTargets } from './nutrition.js';
import {
  deleteAllHealthRecords,
  deleteAllPersonalData,
  exitDemoMode,
  exportAllPersonalData,
  getActivityLogs,
  getIsDemoMode,
  getMealDiary,
  getMedDoseLogs,
  getMedications,
  getHealthLogs,
  getPostMealTimers,
  hasStorageConsent,
  loadProfile,
  resetDemoMode,
  saveActivityLogs,
  saveHealthLogs,
  saveMedDoseLogs,
  saveMedications
} from './storage.js';
import { calculateBMI, confirmActionDialog, escapeHTML, iconSVG, showToast } from './utils.js';

const GLUCOSE_FACTOR = 18.0182;

let glucoseChartInstance = null;
let mealRespChartInstance = null;
let bpChartInstance = null;
let activityIntervalId = null;
let bpIntervalId = null;

const trackerUiState = {
  activeTab: 'overview', // 'overview'|'glucose'|'meds'|'response'|'bp'|'activity'|'safety'
  visualMode: 'heart',
  glucoseDisplayUnit: 'mg/dL',
  editingLogId: null,
  editingMedId: null,
  draftTreatmentType: null,
  timerSeconds: 0,
  timerState: 'idle', // 'idle' | 'running' | 'paused'
  timerActivityType: 'Walking',
  customActivityName: '',
  bpTimerSeconds: 60,
  bpTimerRunning: false
};

export function convertGlucose(value, fromUnit, toUnit) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return null;
  if (fromUnit === toUnit) return Number(num.toFixed(1));
  if (fromUnit === 'mmol/L' && toUnit === 'mg/dL') return Number((num * GLUCOSE_FACTOR).toFixed(1));
  if (fromUnit === 'mg/dL' && toUnit === 'mmol/L') return Number((num / GLUCOSE_FACTOR).toFixed(2));
  return null;
}

export function computeGlucoseStats(logs, displayUnit = 'mg/dL') {
  const todayStr = new Date().toISOString().slice(0, 10);
  const weekStart = new Date();
  weekStart.setDate(weekStart.getDate() - 6);
  const weekStr = weekStart.toISOString().slice(0, 10);

  const valid = (logs || [])
    .filter((l) => l.type === 'glucose' && Number.isFinite(Number(l.value)) && Number(l.value) > 0)
    .map((l) => {
      const srcUnit = l.measurementUnit || (l.unit === 'mmol/L' ? 'mmol/L' : 'mg/dL');
      const mgdl = convertGlucose(l.value, srcUnit, 'mg/dL');
      const disp = convertGlucose(mgdl, 'mg/dL', displayUnit);
      return { ...l, mgdl, disp, dateOnly: (l.recordedAt || '').slice(0, 10) };
    });

  if (!valid.length) {
    return { count: 0, latest: null, dailyAvg: null, weeklyAvg: null, highest: null, lowest: null, items: [] };
  }

  const todayVals = valid.filter((x) => x.dateOnly === todayStr).map((x) => x.disp);
  const weekVals = valid.filter((x) => x.dateOnly >= weekStr).map((x) => x.disp);
  const allVals = valid.map((x) => x.disp);
  const avg = (arr) => (arr.length ? Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1)) : null);

  return {
    count: valid.length,
    latest: valid[0],
    dailyAvg: avg(todayVals),
    weeklyAvg: avg(weekVals),
    highest: Number(Math.max(...allVals).toFixed(1)),
    lowest: Number(Math.min(...allVals).toFixed(1)),
    items: valid
  };
}

/**
 * Computes observed pre-meal vs post-meal glucose changes and descriptive statistics (mean, SD, range).
 * Never predicts outcomes or claims causation.
 */
export function analyzePostMealPatterns(logs, diaryEntries) {
  const gLogs = (logs || [])
    .filter((l) => l.type === 'glucose' && l.mealId && Number.isFinite(Number(l.value)) && Number(l.value) > 0)
    .map((l) => {
      const srcUnit = l.measurementUnit || (l.unit === 'mmol/L' ? 'mmol/L' : 'mg/dL');
      return { ...l, mgdl: convertGlucose(l.value, srcUnit, 'mg/dL') };
    });

  const paired = [];
  (diaryEntries || []).forEach((meal) => {
    const pre = gLogs.find((g) => g.mealId === meal.id && (g.timingContext === 'Before meal' || g.timingContext === 'Fasting'));
    const post = gLogs.find((g) => g.mealId === meal.id && g.timingContext === 'After meal');
    if (pre && post) {
      const deltaMgDl = Number((post.mgdl - pre.mgdl).toFixed(1));
      paired.push({
        mealId: meal.id,
        mealName: meal.name,
        date: meal.date,
        carbs: meal.carbohydrates,
        fibre: meal.dietaryFibre,
        addedSugar: meal.addedSugar,
        portion: meal.multiplier || 1,
        preMgDl: pre.mgdl,
        postMgDl: post.mgdl,
        deltaMgDl,
        minutesAfterMeal: post.minutesAfterMeal || 120
      });
    }
  });

  if (paired.length < 2) {
    return {
      sufficient: false,
      pairedCount: paired.length,
      paired,
      message: 'More recorded meals and paired pre/post-meal glucose readings are needed to identify a meaningful pattern.'
    };
  }

  const deltas = paired.map((p) => p.deltaMgDl);
  const mean = deltas.reduce((a, b) => a + b, 0) / deltas.length;
  const variance = deltas.reduce((s, x) => s + (x - mean) ** 2, 0) / deltas.length;
  const sd = Math.sqrt(variance);
  const minDelta = Math.min(...deltas);
  const maxDelta = Math.max(...deltas);

  // Compare carbohydrate-heavy/rice meals vs lower-carb meals purely descriptively
  const riceOrHighCarb = paired.filter((p) => /rice|biryani|pulao|naan/i.test(p.mealName) || (p.carbs !== null && p.carbs >= 65));
  const lighterCarb = paired.filter((p) => !riceOrHighCarb.includes(p));
  let patternObservation = `Across ${paired.length} paired meal observations, the average observed glucose change was ${mean >= 0 ? '+' : ''}${mean.toFixed(1)} mg/dL (SD ${sd.toFixed(1)} mg/dL).`;
  if (riceOrHighCarb.length > 0 && lighterCarb.length > 0) {
    const avgHigh = riceOrHighCarb.reduce((s, x) => s + x.deltaMgDl, 0) / riceOrHighCarb.length;
    const avgLow = lighterCarb.reduce((s, x) => s + x.deltaMgDl, 0) / lighterCarb.length;
    if (avgHigh > avgLow + 8) {
      patternObservation = `In your recorded entries, rice or higher-carbohydrate meals were associated with larger observed glucose changes (avg +${avgHigh.toFixed(1)} mg/dL across ${riceOrHighCarb.length} meal(s)) than lower-carb/balanced meals (avg +${avgLow.toFixed(1)} mg/dL across ${lighterCarb.length} meal(s)).`;
    }
  }

  return {
    sufficient: true,
    pairedCount: paired.length,
    paired,
    meanDelta: Number(mean.toFixed(1)),
    stdDev: Number(sd.toFixed(1)),
    minDelta,
    maxDelta,
    patternObservation
  };
}

export function computeBpStats(logs) {
  const valid = (logs || []).filter((l) => l.type === 'bp' && Number(l.systolic || String(l.value).split('/')[0]) > 0)
    .map((l) => {
      const parts = String(l.value || '').split('/');
      const sys = Number(l.systolic || parts[0]);
      const dia = Number(l.diastolic || parts[1]);
      return { ...l, sys, dia, dateOnly: (l.recordedAt || '').slice(0, 10) };
    })
    .filter((x) => Number.isFinite(x.sys) && Number.isFinite(x.dia) && x.sys > x.dia);

  if (!valid.length) return { count: 0, latest: null, weeklyAvg: null, monthlyAvg: null, morningAvg: null, eveningAvg: null, items: [] };

  const d7 = new Date(); d7.setDate(d7.getDate() - 6);
  const d30 = new Date(); d30.setDate(d30.getDate() - 29);
  const s7 = d7.toISOString().slice(0, 10);
  const s30 = d30.toISOString().slice(0, 10);

  const avgPair = (arr) => arr.length ? {
    sys: Math.round(arr.reduce((s, x) => s + x.sys, 0) / arr.length),
    dia: Math.round(arr.reduce((s, x) => s + x.dia, 0) / arr.length)
  } : null;

  return {
    count: valid.length,
    latest: valid[0],
    weeklyAvg: avgPair(valid.filter((x) => x.dateOnly >= s7)),
    monthlyAvg: avgPair(valid.filter((x) => x.dateOnly >= s30)),
    morningAvg: avgPair(valid.filter((x) => x.timeOfDay === 'Morning')),
    eveningAvg: avgPair(valid.filter((x) => x.timeOfDay === 'Evening')),
    items: valid
  };
}

/**
 * Logs a medication status with accidental duplicate-logging protection for Taken doses on the same date.
 */
export function recordMedicationStatus(medId, status, doseLogsInput = null, dateStr = null) {
  const date = dateStr || new Date().toISOString().slice(0, 10);
  const current = [...(doseLogsInput !== null ? doseLogsInput : getMedDoseLogs())];

  const existingToday = current.find((d) => d.medicationId === medId && d.date === date);
  if (existingToday && existingToday.status === 'taken' && status === 'taken') {
    return { duplicateBlocked: true, logs: current };
  }

  if (existingToday) {
    existingToday.status = status;
    existingToday.loggedAt = new Date().toISOString().slice(0, 16).replace('T', ' ');
  } else {
    current.unshift({
      id: `dl-${Date.now()}-${Math.floor(Math.random() * 100)}`,
      medicationId: medId,
      date,
      status,
      loggedAt: new Date().toISOString().slice(0, 16).replace('T', ' ')
    });
  }

  if (doseLogsInput === null) saveMedDoseLogs(current);
  return { duplicateBlocked: false, logs: current };
}

export function renderHealthTrackerView(container, { foods = [], initialTab = null, focusReminders = false, onExportPdf = null, onNavigate = null } = {}) {
  void focusReminders;
  if (initialTab) trackerUiState.activeTab = initialTab;

  function formatTimerDisplay(sec) {
    const m = Math.floor(sec / 60).toString().padStart(2, '0');
    const s = (sec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  }

  function render() {
    const profile = loadProfile() || { condition: 'both' };
    const condition = profile.condition || 'both';
    const isDemo = getIsDemoMode();
    const logs = getHealthLogs();
    const diary = getMealDiary();
    const meds = getMedications();
    const doseLogs = getMedDoseLogs();
    const activities = getActivityLogs();
    const todayStr = new Date().toISOString().slice(0, 10);

    const showGlucose = ['diabetes', 'both'].includes(condition);
    const showBP = ['heart', 'both'].includes(condition);
    const showMeds = condition !== 'wellness';

    const tabs = [{ id: 'overview', label: 'Overview', icon: 'dashboard' }];
    if (showGlucose) {
      tabs.push({ id: 'glucose', label: 'Blood Glucose', icon: 'droplet' });
      tabs.push({ id: 'response', label: 'Meal Response', icon: 'sparkles' });
    }
    if (showBP) {
      tabs.push({ id: 'bp', label: 'Blood Pressure', icon: 'heart' });
    }
    if (showMeds) {
      tabs.push({ id: 'meds', label: 'Medications & Insulin', icon: 'clock' });
    }
    tabs.push({ id: 'activity', label: 'Activity Planner', icon: 'activity' });
    tabs.push({ id: 'safety', label: 'Safety & Privacy', icon: 'shield' });

    if (!tabs.some((t) => t.id === trackerUiState.activeTab)) {
      trackerUiState.activeTab = 'overview';
    }

    const gStats = computeGlucoseStats(logs, trackerUiState.glucoseDisplayUnit);
    const bpStats = computeBpStats(logs);
    const latestHr = logs.find((l) => l.type === 'heartRate');
    const latestWt = logs.find((l) => l.type === 'weight');
    const bmi = calculateBMI(profile.heightCm, latestWt ? latestWt.value : profile.weightKg);
    const postMealAnalysis = analyzePostMealPatterns(logs, diary);

    const weekStart = new Date(); weekStart.setDate(weekStart.getDate() - 6);
    const weekStr = weekStart.toISOString().slice(0, 10);
    const weeklyActMin = activities.filter((a) => a.date >= weekStr).reduce((s, a) => s + (Number(a.durationMin) || 0), 0);
    const actGoal = Number(profile.dailyActivityGoalMin || 30) * 7;

    const todayDiary = summarizeDiaryRange(diary, todayStr, todayStr);
    const todayTakenCount = meds.filter((m) => doseLogs.some((d) => d.medicationId === m.id && d.date === todayStr && d.status === 'taken')).length;
    const adherencePct = meds.length ? Math.round((todayTakenCount / meds.length) * 100) : null;

    container.innerHTML = `
      <div class="view-animate">
        <div class="panel-head" style="margin-bottom:16px;">
          <div>
            <h2 style="margin:0;">My Health Companion</h2>
            <p class="form-hint" style="margin:4px 0 0;">
              Tailored for <strong>${escapeHTML(condition === 'wellness' ? 'General Wellness' : condition === 'both' ? 'Diabetes & Heart Health' : condition)}</strong> •
              ${isDemo ? 'Viewing clearly labelled fictional Demo data' : 'Private local device tracking'}
            </p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${showGlucose ? `<button type="button" class="btn btn-soft btn-sm" id="comp-open-ija-btn">${iconSVG('utensils', 15)} I Just Ate</button>` : ''}
            ${isDemo ? `<button type="button" class="btn btn-secondary btn-sm" id="comp-reset-demo-btn">Reset Demo Data</button>` : ''}
            <button type="button" class="btn btn-primary btn-sm" id="comp-export-pdf-btn">${iconSVG('fileText', 16)} Export PDF Report</button>
          </div>
        </div>

        <div class="companion-tabs" role="tablist" aria-label="Health Companion Submodules">
          ${tabs.map((t) => `
            <button type="button" class="tab-btn ${trackerUiState.activeTab === t.id ? 'active' : ''}" data-comp-tab="${t.id}">
              ${iconSVG(t.icon, 15)} ${escapeHTML(t.label)}
            </button>
          `).join('')}
        </div>

        <!-- TAB 1: OVERVIEW -->
        ${trackerUiState.activeTab === 'overview' ? `
          ${renderSignatureHealthStageHTML({
            condition,
            visualMode: trackerUiState.visualMode,
            gStats,
            displayUnit: trackerUiState.glucoseDisplayUnit,
            bpStats,
            latestHr,
            todaySodiumMg: todayDiary.totals.sodium || 0,
            weeklyActivityMin: weeklyActMin,
            weeklyGoalMin: actGoal,
            todayCalories: todayDiary.totals.calories || 0,
            caloriesGoal: getDailyTargets(profile).calories,
            mealResponseCount: postMealAnalysis.paired.length
          })}

          <div class="health-cards-grid">
            ${showGlucose ? `
              <article class="card health-metric-card">
                <div class="health-metric-header"><span class="badge badge-mint">Blood Glucose</span>${iconSVG('droplet', 19)}</div>
                <strong style="font-size:1.55rem;">${gStats.latest ? `${gStats.latest.disp} ${trackerUiState.glucoseDisplayUnit}` : 'No reading'}</strong>
                <div class="form-hint" style="margin-top:4px;">${gStats.latest ? `${escapeHTML(gStats.latest.timingContext || '')} • Weekly Avg ${gStats.weeklyAvg ?? 'N/A'}` : 'Record readings in Blood Glucose tab'}</div>
              </article>
            ` : ''}
            ${showBP ? `
              <article class="card health-metric-card">
                <div class="health-metric-header"><span class="badge badge-mint">Blood Pressure</span>${iconSVG('heart', 19)}</div>
                <strong style="font-size:1.55rem;">${bpStats.latest ? `${bpStats.latest.sys} / ${bpStats.latest.dia} mmHg` : 'No reading'}</strong>
                <div class="form-hint" style="margin-top:4px;">${bpStats.latest ? `${escapeHTML(bpStats.latest.timeOfDay || '')} • Pulse ${bpStats.latest.pulse || 'N/A'} bpm` : 'Record readings in Blood Pressure tab'}</div>
              </article>
            ` : ''}
            ${showBP ? `
              <article class="card health-metric-card">
                <div class="health-metric-header"><span class="badge badge-mint">Today's Sodium</span>${iconSVG('analytics', 19)}</div>
                <strong style="font-size:1.55rem;">${Math.round(todayDiary.totals.sodium)} mg</strong>
                <div class="form-hint" style="margin-top:4px;">Recorded across ${todayDiary.entries.length} Meal Diary entry(s)</div>
              </article>
            ` : ''}
            <article class="card health-metric-card">
              <div class="health-metric-header"><span class="badge badge-mint">Weight & BMI</span>${iconSVG('activity', 19)}</div>
              <strong style="font-size:1.55rem;">${latestWt ? `${escapeHTML(latestWt.value)} kg` : `${escapeHTML(profile.weightKg || '--')} kg`}</strong>
              <div class="form-hint" style="margin-top:4px;">BMI: ${bmi ? `${bmi} kg/m²` : 'N/A'} • Resting HR: ${latestHr ? `${latestHr.value} bpm` : 'N/A'}</div>
            </article>
            <article class="card health-metric-card">
              <div class="health-metric-header"><span class="badge badge-mint">Weekly Activity</span>${iconSVG('activity', 19)}</div>
              <strong style="font-size:1.55rem;">${weeklyActMin} / ${actGoal} min</strong>
              <div class="form-hint" style="margin-top:4px;">Preferred: ${escapeHTML(profile.activityPreference || 'Walking')}</div>
            </article>
            ${showMeds ? `
              <article class="card health-metric-card">
                <div class="health-metric-header"><span class="badge badge-mint">Today's Adherence</span>${iconSVG('clock', 19)}</div>
                <strong style="font-size:1.55rem;">${adherencePct !== null ? `${adherencePct}%` : 'No schedule'}</strong>
                <div class="form-hint" style="margin-top:4px;">${meds.length ? `${todayTakenCount}/${meds.length} scheduled taken today` : 'Add prescribed schedule in Medications tab'}</div>
              </article>
            ` : ''}
          </div>

          <div class="dash-grid">
            <section class="card dash-panel">
              <h3>Quick Weight &amp; Resting Heart Rate Log</h3>
              <form id="ov-wt-hr-form" class="form-grid" style="margin-top:12px;">
                <div class="form-group">
                  <label class="form-label" for="ov-log-type">Metric</label>
                  <select id="ov-log-type" class="form-control">
                    <option value="weight">Body Weight (kg)</option>
                    <option value="heartRate">Resting Heart Rate (bpm)</option>
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label" for="ov-log-val">Reading *</label>
                  <input id="ov-log-val" type="number" step="0.1" min="20" max="260" class="form-control" placeholder="e.g., 74.5 or 72" required>
                </div>
                <div class="form-group form-group-full">
                  <button type="submit" class="btn btn-primary btn-sm">Save Measurement</button>
                </div>
              </form>
            </section>

            <section class="card dash-panel">
              <h3>Clinician Targets &amp; Safety Notice</h3>
              <p class="form-hint" style="line-height:1.6;">
                My Health Companion is an educational personal tracking aid only. Fasting &amp; post-meal targets are separated and configured only from your clinician-provided plan. It never diagnoses conditions, prescribes insulin or medication changes, or predicts post-meal blood glucose.
              </p>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" class="btn btn-soft btn-sm" data-comp-tab="safety">Read Safety &amp; Emergency Guidance →</button>
                <button type="button" class="btn btn-secondary btn-sm" id="ov-edit-targets-btn">Edit Clinician Targets</button>
              </div>
            </section>
          </div>
          ${(getPostMealTimers() || []).filter((t) => t.status === 'active').length ? `
            <div style="margin-top:16px;">
              ${(getPostMealTimers() || []).filter((t) => t.status === 'active').map((t) => renderCountdownWidgetHTML(t)).join('')}
            </div>
          ` : ''}
        ` : ''}

        <!-- TAB A: BLOOD GLUCOSE MONITORING -->
        ${trackerUiState.activeTab === 'glucose' ? `
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;flex-wrap:wrap;gap:10px;">
            <div class="segmented-control">
              <button type="button" class="seg-btn ${trackerUiState.glucoseDisplayUnit === 'mg/dL' ? 'active' : ''}" data-gluc-unit="mg/dL">Display mg/dL</button>
              <button type="button" class="seg-btn ${trackerUiState.glucoseDisplayUnit === 'mmol/L' ? 'active' : ''}" data-gluc-unit="mmol/L">Display mmol/L</button>
            </div>
            <span class="form-hint">
              ${profile.glucoseTargets?.fastingMax || profile.glucoseTargets?.postMealMax
                ? (() => {
                  const u = trackerUiState.glucoseDisplayUnit;
                  const fmtT = (val) => (val ? (u === 'mmol/L' ? convertGlucose(val, 'mg/dL', 'mmol/L') : val) : '--');
                  return `Doctor Targets: Fasting ${fmtT(profile.glucoseTargets.fastingMin)}–${fmtT(profile.glucoseTargets.fastingMax)} ${u} | Post-meal ≤ ${fmtT(profile.glucoseTargets.postMealMax)} ${u}`;
                })()
                : 'No personal glucose target entered (none invented automatically).'}
            </span>
          </div>

          <div class="kpi-grid-6" style="margin-bottom:20px;">
            <div class="card kpi-card"><div class="kpi-label">Latest</div><div class="kpi-value">${gStats.latest ? gStats.latest.disp : '--'}</div><div class="kpi-target">${trackerUiState.glucoseDisplayUnit}</div></div>
            <div class="card kpi-card"><div class="kpi-label">Daily Avg</div><div class="kpi-value">${gStats.dailyAvg ?? '--'}</div><div class="kpi-target">${trackerUiState.glucoseDisplayUnit}</div></div>
            <div class="card kpi-card"><div class="kpi-label">Weekly Avg</div><div class="kpi-value">${gStats.weeklyAvg ?? '--'}</div><div class="kpi-target">${trackerUiState.glucoseDisplayUnit}</div></div>
            <div class="card kpi-card"><div class="kpi-label">Highest</div><div class="kpi-value">${gStats.highest ?? '--'}</div><div class="kpi-target">${trackerUiState.glucoseDisplayUnit}</div></div>
            <div class="card kpi-card"><div class="kpi-label">Lowest</div><div class="kpi-value">${gStats.lowest ?? '--'}</div><div class="kpi-target">${trackerUiState.glucoseDisplayUnit}</div></div>
            <div class="card kpi-card"><div class="kpi-label">Count</div><div class="kpi-value">${gStats.count}</div><div class="kpi-target">Readings</div></div>
          </div>

          <div class="dash-grid">
            <section class="card dash-panel">
              <h3>${trackerUiState.editingLogId ? 'Edit Glucose Reading' : 'Log Blood Glucose Reading'}</h3>
              <form id="glucose-form" class="form-grid" style="margin-top:12px;">
                <div class="form-group">
                  <label class="form-label" for="gl-val">Reading Value *</label>
                  <input id="gl-val" type="number" step="0.1" min="1" max="900" class="form-control" placeholder="e.g., 124 or 6.9" required>
                </div>
                <div class="form-group">
                  <label class="form-label" for="gl-unit">Entry Unit</label>
                  <select id="gl-unit" class="form-control">
                    <option value="mg/dL">mg/dL</option>
                    <option value="mmol/L">mmol/L</option>
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label" for="gl-date">Date</label>
                  <input id="gl-date" type="date" class="form-control" value="${todayStr}" required>
                </div>
                <div class="form-group">
                  <label class="form-label" for="gl-time">Time</label>
                  <input id="gl-time" type="time" class="form-control" value="${new Date().toTimeString().slice(0, 5)}" required>
                </div>
                <div class="form-group">
                  <label class="form-label" for="gl-timing">Timing Context</label>
                  <select id="gl-timing" class="form-control">
                    <option value="Fasting">Fasting</option>
                    <option value="Before meal">Before meal</option>
                    <option value="After meal">After meal</option>
                    <option value="Bedtime">Bedtime</option>
                    <option value="Random">Random reading</option>
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label" for="gl-meal">Associated Meal (Optional)</label>
                  <select id="gl-meal" class="form-control">
                    <option value="">-- None --</option>
                    ${diary.slice(0, 20).map((m) => `<option value="${escapeHTML(m.id)}">${escapeHTML(m.date)} • ${escapeHTML(m.name)}</option>`).join('')}
                  </select>
                </div>
                <div class="form-group form-group-full">
                  <label class="form-label" for="gl-notes">Notes</label>
                  <input id="gl-notes" type="text" class="form-control" placeholder="e.g., 2h post-lunch check">
                </div>
                <div class="form-group form-group-full" style="flex-direction:row;gap:8px;">
                  <button type="submit" class="btn btn-primary">${trackerUiState.editingLogId ? 'Update Reading' : 'Save Glucose Reading'}</button>
                  ${trackerUiState.editingLogId ? `<button type="button" class="btn btn-secondary" id="gl-cancel-edit">Cancel</button>` : ''}
                </div>
              </form>
            </section>

            <section class="card dash-panel">
              <h3>Glucose Trend (${trackerUiState.glucoseDisplayUnit})</h3>
              ${gStats.items.length ? `<div class="chart-box"><canvas id="comp-glucose-chart"></canvas></div>` : `<div class="empty-state"><p>Log readings to plot your glucose trend.</p></div>`}
              <div style="display:grid;gap:8px;max-height:220px;overflow-y:auto;margin-top:14px;">
                ${gStats.items.map((item) => `
                  <div class="manual-dish-item">
                    <div>
                      <strong>${item.disp} ${trackerUiState.glucoseDisplayUnit}</strong>
                      <span class="badge badge-neutral" style="margin-left:6px;">${escapeHTML(item.timingContext || 'Recorded')}</span>
                      <div class="form-hint">${escapeHTML(item.recordedAt)} • ${escapeHTML(item.context || '')}</div>
                    </div>
                    <div style="display:flex;gap:6px;">
                      <button type="button" class="btn btn-ghost btn-sm" data-edit-gluc="${escapeHTML(item.id)}">Edit</button>
                      <button type="button" class="btn btn-ghost btn-sm" data-del-log="${escapeHTML(item.id)}">${iconSVG('trash', 15)}</button>
                    </div>
                  </div>
                `).join('')}
              </div>
            </section>
          </div>
        ` : ''}

        <!-- TAB C: UNDERSTAND MY MEAL RESPONSE -->
        ${trackerUiState.activeTab === 'response' ? `
          <section class="card" style="padding:24px;">
            <div class="panel-head">
              <div>
                <h3 style="margin:0;">Understand My Meal Response (Post-Meal Glucose Pattern Analysis)</h3>
                <p class="form-hint" style="margin:4px 0 0;">Connects Meal Diary entries with recorded Pre-Meal and Post-Meal glucose observations via KNN historical comparison.</p>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" class="btn btn-primary btn-sm" id="resp-open-ija-btn">${iconSVG('utensils', 15)} I Just Ate</button>
                <button type="button" class="btn btn-soft btn-sm" id="resp-goto-reminders-btn">Post-Meal Check Reminders</button>
              </div>
            </div>

            ${(getPostMealTimers() || []).filter((t) => t.status === 'active').length ? `
              <div style="margin-bottom:18px;">
                ${(getPostMealTimers() || []).filter((t) => t.status === 'active').map((t) => renderCountdownWidgetHTML(t)).join('')}
              </div>
            ` : ''}

            ${!postMealAnalysis.sufficient ? `
              <div class="empty-state">
                <div class="empty-state-icon">${iconSVG('sparkles', 22)}</div>
                <h4>Insufficient Paired Data</h4>
                <p>${escapeHTML(postMealAnalysis.message)}</p>
                <p class="form-hint">Currently found <strong>${postMealAnalysis.pairedCount}</strong> meal(s) with both a Before-meal and After-meal glucose reading linked.</p>
              </div>
            ` : `
              <div class="kpi-grid-6" style="grid-template-columns:repeat(auto-fit,minmax(160px,1fr));margin-bottom:18px;">
                <div class="card kpi-card"><div class="kpi-label">Paired Meals</div><div class="kpi-value">${postMealAnalysis.pairedCount}</div></div>
                <div class="card kpi-card"><div class="kpi-label">Avg Change</div><div class="kpi-value">${postMealAnalysis.meanDelta >= 0 ? '+' : ''}${postMealAnalysis.meanDelta}</div><div class="kpi-target">mg/dL</div></div>
                <div class="card kpi-card"><div class="kpi-label">Std Deviation</div><div class="kpi-value">±${postMealAnalysis.stdDev}</div><div class="kpi-target">mg/dL</div></div>
                <div class="card kpi-card"><div class="kpi-label">Range</div><div class="kpi-value">${postMealAnalysis.minDelta}–${postMealAnalysis.maxDelta}</div><div class="kpi-target">mg/dL Δ</div></div>
              </div>

              <div class="dish-remarks-box" style="margin-bottom:18px;">
                <strong>Educational Observation:</strong> ${escapeHTML(postMealAnalysis.patternObservation)}
                <div class="form-hint" style="margin-top:6px;">Limitation: Many factors beyond food (medication timing, activity, stress, illness, hydration) influence blood glucose. MediMenu AI does not claim causation or predict future readings.</div>
              </div>

              <div class="chart-box" style="margin-bottom:18px;"><canvas id="comp-response-chart"></canvas></div>

              <div class="table-responsive">
                <table style="width:100%;border-collapse:collapse;font-size:0.88rem;">
                  <thead>
                    <tr style="border-bottom:2px solid var(--border);text-align:left;">
                      <th style="padding:8px;">Date</th>
                      <th style="padding:8px;">Meal</th>
                      <th style="padding:8px;">Carbs / Fibre</th>
                      <th style="padding:8px;">Pre-Meal</th>
                      <th style="padding:8px;">Post-Meal</th>
                      <th style="padding:8px;">Observed Δ</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${postMealAnalysis.paired.map((p) => `
                      <tr style="border-bottom:1px solid var(--border);">
                        <td style="padding:8px;">${escapeHTML(p.date)}</td>
                        <td style="padding:8px;font-weight:600;">${escapeHTML(p.mealName)}</td>
                        <td style="padding:8px;">${p.carbs ?? 'N/A'}g / ${p.fibre ?? 'N/A'}g</td>
                        <td style="padding:8px;">${p.preMgDl} mg/dL</td>
                        <td style="padding:8px;">${p.postMgDl} mg/dL</td>
                        <td style="padding:8px;font-weight:700;color:${p.deltaMgDl > 50 ? 'var(--coral)' : 'var(--emerald)'};">${p.deltaMgDl >= 0 ? '+' : ''}${p.deltaMgDl} mg/dL</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            `}
          </section>
        ` : ''}

        <!-- TAB B: MEDICATION & INSULIN TRACKER -->
        ${trackerUiState.activeTab === 'meds' ? `<div id="meds-submodule-slot"></div>` : ''}

        <!-- TAB D: BLOOD PRESSURE MANAGEMENT -->
        ${trackerUiState.activeTab === 'bp' ? `
          <div class="kpi-grid-6" style="grid-template-columns:repeat(auto-fit,minmax(160px,1fr));margin-bottom:20px;">
            <div class="card kpi-card"><div class="kpi-label">Latest BP</div><div class="kpi-value">${bpStats.latest ? `${bpStats.latest.sys}/${bpStats.latest.dia}` : '--'}</div><div class="kpi-target">mmHg</div></div>
            <div class="card kpi-card"><div class="kpi-label">Weekly Avg</div><div class="kpi-value">${bpStats.weeklyAvg ? `${bpStats.weeklyAvg.sys}/${bpStats.weeklyAvg.dia}` : '--'}</div><div class="kpi-target">mmHg</div></div>
            <div class="card kpi-card"><div class="kpi-label">Monthly Avg</div><div class="kpi-value">${bpStats.monthlyAvg ? `${bpStats.monthlyAvg.sys}/${bpStats.monthlyAvg.dia}` : '--'}</div><div class="kpi-target">mmHg</div></div>
            <div class="card kpi-card"><div class="kpi-label">Morning vs Evening</div><div class="kpi-value" style="font-size:1.1rem;">${bpStats.morningAvg ? `${bpStats.morningAvg.sys}/${bpStats.morningAvg.dia}` : '--'} vs ${bpStats.eveningAvg ? `${bpStats.eveningAvg.sys}/${bpStats.eveningAvg.dia}` : '--'}</div><div class="kpi-target">Pattern</div></div>
            <div class="card kpi-card"><div class="kpi-label">Today Sodium</div><div class="kpi-value">${Math.round(todayDiary.totals.sodium)}</div><div class="kpi-target">mg logged</div></div>
          </div>

          <div class="dash-grid">
            <section class="card dash-panel">
              <div class="panel-head" style="margin-bottom:8px;">
                <h3 style="margin:0;">Log Blood Pressure &amp; Pulse</h3>
                <button type="button" class="btn btn-soft btn-sm" id="bp-1min-toggle-btn">
                  ${iconSVG('clock', 15)} ${trackerUiState.bpTimerRunning ? `1-Min Rest: ${trackerUiState.bpTimerSeconds}s (Stop)` : '1-Min Second Reading Timer'}
                </button>
              </div>
              <p class="form-hint" style="margin:0 0 12px;">
                ${profile.bpTargets?.systolicMax ? `Doctor Target: < ${profile.bpTargets.systolicMax}/${profile.bpTargets.diastolicMax} mmHg` : 'AHA Reference: Normal BP < 120/80 mmHg (educational info only).'}
              </p>
              ${trackerUiState.bpTimerRunning ? `
                <div class="bp-timer-pill" style="margin-bottom:12px;">
                  ${iconSVG('clock', 16)}
                  <span id="bp-1min-display">Wait 1 minute before 2nd seated reading: ${trackerUiState.bpTimerSeconds}s</span>
                </div>
              ` : ''}
              <form id="bp-form" class="form-grid">
                <div class="form-group"><label class="form-label" for="bp-sys">Systolic 1 (mmHg) *</label><input id="bp-sys" type="number" min="60" max="260" class="form-control" placeholder="124" required></div>
                <div class="form-group"><label class="form-label" for="bp-dia">Diastolic 1 (mmHg) *</label><input id="bp-dia" type="number" min="40" max="160" class="form-control" placeholder="80" required></div>
                <div class="form-group"><label class="form-label" for="bp-sys-2">Systolic 2 (Optional Avg)</label><input id="bp-sys-2" type="number" min="60" max="260" class="form-control" placeholder="Optional 2nd check"></div>
                <div class="form-group"><label class="form-label" for="bp-dia-2">Diastolic 2 (Optional Avg)</label><input id="bp-dia-2" type="number" min="40" max="160" class="form-control" placeholder="Optional 2nd check"></div>
                <div class="form-group"><label class="form-label" for="bp-pulse">Pulse (bpm)</label><input id="bp-pulse" type="number" min="35" max="220" class="form-control" placeholder="72"></div>
                <div class="form-group"><label class="form-label" for="bp-tod">Time of Day</label><select id="bp-tod" class="form-control"><option value="Morning">Morning</option><option value="Evening">Evening</option></select></div>
                <div class="form-group"><label class="form-label" for="bp-date">Date</label><input id="bp-date" type="date" class="form-control" value="${todayStr}" required></div>
                <div class="form-group"><label class="form-label" for="bp-time">Time</label><input id="bp-time" type="time" class="form-control" value="${new Date().toTimeString().slice(0, 5)}" required></div>
                <div class="form-group form-group-full"><label class="form-label" for="bp-notes">Notes / Linked Activity</label><input id="bp-notes" type="text" class="form-control" placeholder="Seated 5 mins quiet rest"></div>
                <div class="form-group form-group-full"><button type="submit" class="btn btn-primary">Save Blood Pressure</button></div>
              </form>
              <p class="form-hint" style="margin:10px 0 0;">
                AHA Sodium Context: Today's Meal Diary logs ${Math.round(todayDiary.totals.sodium)} mg sodium. We compare diet &amp; BP trends descriptively only without medication changes or causal claims.
              </p>
            </section>

            <section class="card dash-panel">
              <h3>Systolic & Diastolic History</h3>
              ${bpStats.items.length ? `<div class="chart-box"><canvas id="comp-bp-chart"></canvas></div>` : `<div class="empty-state"><p>Log readings to view your blood pressure history chart.</p></div>`}
              <div style="display:grid;gap:8px;max-height:200px;overflow-y:auto;margin-top:14px;">
                ${bpStats.items.map((b) => `
                  <div class="manual-dish-item">
                    <div>
                      <strong>Systolic ${b.sys} / Diastolic ${b.dia} mmHg</strong> ${b.pulse ? `• Pulse ${b.pulse} bpm` : ''}
                      <div class="form-hint">${escapeHTML(b.recordedAt)} • ${escapeHTML(b.timeOfDay || '')} • ${escapeHTML(b.context || '')}</div>
                    </div>
                    <button type="button" class="btn btn-ghost btn-sm" data-del-log="${escapeHTML(b.id)}">${iconSVG('trash', 15)}</button>
                  </div>
                `).join('')}
              </div>
            </section>
          </div>
        ` : ''}

        <!-- TAB E: PHYSICAL ACTIVITY PLANNER & LIVE TIMER -->
        ${trackerUiState.activeTab === 'activity' ? `
          <div class="dash-grid">
            <section class="card dash-panel">
              <div class="panel-head">
                <h3>Activity Timer & Session Logger</h3>
                <span class="badge badge-mint">Weekly Goal: ${weeklyActMin}/${actGoal} min</span>
              </div>
              <div class="card" style="padding:18px;text-align:center;background:var(--bg-subtle);margin-bottom:16px;">
                <div class="timer-display" id="act-timer-display">${formatTimerDisplay(trackerUiState.timerSeconds)}</div>
                <div style="display:flex;justify-content:center;gap:8px;margin-top:12px;flex-wrap:wrap;">
                  ${trackerUiState.timerState === 'idle' ? `<button type="button" class="btn btn-primary btn-sm" id="act-start-btn">${iconSVG('play', 15)} Start</button>` : ''}
                  ${trackerUiState.timerState === 'running' ? `<button type="button" class="btn btn-secondary btn-sm" id="act-pause-btn">${iconSVG('pause', 15)} Pause</button>` : ''}
                  ${trackerUiState.timerState === 'paused' ? `<button type="button" class="btn btn-primary btn-sm" id="act-resume-btn">${iconSVG('play', 15)} Resume</button>` : ''}
                  ${trackerUiState.timerState !== 'idle' ? `
                    <button type="button" class="btn btn-soft btn-sm" id="act-stop-use-btn">${iconSVG('square', 15)} Finish &amp; Fill</button>
                    <button type="button" class="btn btn-danger-outline btn-sm" id="act-cancel-btn">${iconSVG('x', 15)} Cancel</button>
                  ` : ''}
                </div>
              </div>

              <form id="activity-form" class="form-grid">
                <div class="form-group">
                  <label class="form-label" for="act-type">Activity Type</label>
                  <select id="act-type" class="form-control">
                    ${['Walking', 'Cycling', 'Yoga', 'Stretching', 'Indoor activity', 'Custom activity'].map((a) => `
                      <option value="${escapeHTML(a)}" ${trackerUiState.timerActivityType === a ? 'selected' : ''}>${escapeHTML(a)}</option>
                    `).join('')}
                  </select>
                </div>
                ${trackerUiState.timerActivityType === 'Custom activity' ? `
                  <div class="form-group">
                    <label class="form-label" for="act-custom-name">Custom Activity Name *</label>
                    <input id="act-custom-name" type="text" class="form-control" value="${escapeHTML(trackerUiState.customActivityName)}" placeholder="e.g., Swimming or Gardening" required>
                  </div>
                ` : ''}
                <div class="form-group">
                  <label class="form-label" for="act-dur">Duration (Minutes) *</label>
                  <input id="act-dur" type="number" min="1" max="360" class="form-control" value="${Math.max(10, Math.round(trackerUiState.timerSeconds / 60))}" required>
                </div>
                <div class="form-group"><label class="form-label" for="act-date">Date</label><input id="act-date" type="date" class="form-control" value="${todayStr}" required></div>
                <div class="form-group"><label class="form-label" for="act-time">Time</label><input id="act-time" type="time" class="form-control" value="${new Date().toTimeString().slice(0, 5)}"></div>
                <div class="form-group"><label class="form-label" for="act-pre-g">Pre-Exercise Glucose (Optional)</label><input id="act-pre-g" type="number" step="0.1" class="form-control" placeholder="mg/dL"></div>
                <div class="form-group"><label class="form-label" for="act-post-g">Post-Exercise Glucose (Optional)</label><input id="act-post-g" type="number" step="0.1" class="form-control" placeholder="mg/dL"></div>
                <div class="form-group form-group-full"><button type="submit" class="btn btn-primary">Save Activity Session</button></div>
              </form>
              <p class="form-hint" style="margin:10px 0 0;">Educational tracker only — never use exercise duration as a corrective treatment for abnormally high or low readings.</p>
            </section>

            <section class="card dash-panel">
              <h3>Completed Activity History (${activities.length})</h3>
              <div class="nutrient-bar-track" style="height:10px;margin-bottom:14px;">
                <div class="nutrient-bar-fill level-low" style="width:${Math.min(100, Math.round((weeklyActMin / Math.max(1, actGoal)) * 100))}%"></div>
              </div>
              ${activities.length === 0 ? `<div class="empty-state"><p>Start the timer or log an activity session.</p></div>` : `
                <div style="display:grid;gap:8px;max-height:360px;overflow-y:auto;">
                  ${activities.map((a) => `
                    <div class="manual-dish-item">
                      <div>
                        <strong>${escapeHTML(a.type)} — ${a.durationMin} min</strong>
                        <div class="form-hint">${escapeHTML(a.date)} ${escapeHTML(a.time || '')}${a.preGlucose ? ` • Pre: ${escapeHTML(a.preGlucose)} / Post: ${escapeHTML(a.postGlucose || '--')}` : ''}</div>
                      </div>
                      <button type="button" class="btn btn-ghost btn-sm" data-del-act="${escapeHTML(a.id)}">${iconSVG('trash', 15)}</button>
                    </div>
                  `).join('')}
                </div>
              `}
            </section>
          </div>
        ` : ''}

        <!-- TAB F: HEALTH SAFETY & PRIVACY -->
        ${trackerUiState.activeTab === 'safety' ? `
          <div class="dash-grid">
            <section class="card dash-panel">
              <h3>Academic Disclaimer & Authoritative References</h3>
              <p class="form-hint" style="line-height:1.65;">
                MediMenu AI is a university AI & healthcare informatics educational prototype. It does not diagnose diseases, prescribe medications, adjust insulin, or guarantee allergen or clinical safety. General reference thresholds follow:
              </p>
              <ul class="check-list">
                <li>${iconSVG('check', 16)} <span><strong>CDC</strong> (Centers for Disease Control & Prevention — Diabetes & Blood Pressure Education)</span></li>
                <li>${iconSVG('check', 16)} <span><strong>ADA</strong> (American Diabetes Association Standards of Care)</span></li>
                <li>${iconSVG('check', 16)} <span><strong>AHA</strong> (American Heart Association — Sodium & Saturated Fat Guidelines)</span></li>
                <li>${iconSVG('check', 16)} <span><strong>FDA</strong> (2,000 kcal Daily Value Reference Framework)</span></li>
              </ul>

              <div class="emergency-box" style="margin-top:14px;">
                <strong>Emergency Guidance Notice:</strong>
                <div style="font-size:0.86rem;margin-top:6px;">
                  Never wait on a website for urgent symptoms. Seek immediate emergency medical attention (call local emergency services, e.g., <strong>1122</strong> in Pakistan or 911) if experiencing chest pain/pressure, trouble breathing, severe confusion/dizziness, signs of stroke (face drooping, arm weakness, speech difficulty), or severe hypoglycemia/hyperglycemia symptoms.
                </div>
              </div>
            </section>

            <section class="card dash-panel">
              <h3>Local Device Storage & Privacy Controls</h3>
              <p class="form-hint" style="line-height:1.6;">
                <strong>Storage Consent Status:</strong> ${hasStorageConsent() ? 'Persisted locally on this device' : 'Temporary session only (not saved after reload)'}.
                <br>All data stays in your browser profile and is never uploaded to GitHub or any external server. Notice: anyone sharing the same unlocked computer & browser profile can access locally saved data.
              </p>
              <div style="display:grid;gap:10px;margin-top:14px;">
                <button type="button" class="btn btn-primary" id="priv-export-json-btn">${iconSVG('download', 16)} Export All Personal Data (.json)</button>
                <button type="button" class="btn btn-secondary" id="priv-clear-health-btn">Delete All Health & Diary Records (Keep Profile)</button>
                ${isDemo ? `<button type="button" class="btn btn-soft" id="priv-exit-demo-btn">Clear & Exit Demo Mode</button>` : ''}
                <button type="button" class="btn btn-danger-outline" id="priv-delete-everything-btn">Delete Profile & All Local Data</button>
              </div>
            </section>
          </div>
        ` : ''}
      </div>
    `;

    // Global tab switching & top controls
    container.querySelectorAll('[data-comp-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        trackerUiState.activeTab = btn.getAttribute('data-comp-tab');
        render();
      });
    });
    container.querySelectorAll('[data-health-visual]').forEach((btn) => {
      btn.addEventListener('click', () => {
        trackerUiState.visualMode = btn.getAttribute('data-health-visual');
        render();
      });
    });
    container.querySelector('#comp-export-pdf-btn')?.addEventListener('click', () => {
      if (typeof onExportPdf === 'function') onExportPdf();
      else if (typeof onNavigate === 'function') onNavigate('analytics');
    });
    container.querySelector('#comp-reset-demo-btn')?.addEventListener('click', () => {
      resetDemoMode();
      showToast('Fictional Demo Data restored cleanly.', 'success');
      render();
    });
    container.querySelector('#resp-goto-reminders-btn')?.addEventListener('click', () => {
      if (typeof onNavigate === 'function') onNavigate('reminders');
    });
    container.querySelector('#ov-edit-targets-btn')?.addEventListener('click', () => {
      if (typeof onNavigate === 'function') onNavigate('profile-settings');
    });
    const openIjaFromCompanion = () => openIJustAteModal({ foods, profile, onComplete: render });
    container.querySelector('#comp-open-ija-btn')?.addEventListener('click', openIjaFromCompanion);
    container.querySelector('#resp-open-ija-btn')?.addEventListener('click', openIjaFromCompanion);

    wireCountdownWidgets(container, { profile, foods, onChanged: render });

    const medsSlot = container.querySelector('#meds-submodule-slot');
    if (medsSlot) {
      renderMedicationSubmodule(medsSlot, { onUpdated: render, uiState: trackerUiState });
    }

    // Overview quick log
    container.querySelector('#ov-wt-hr-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const type = container.querySelector('#ov-log-type').value;
      const val = Number(container.querySelector('#ov-log-val').value);
      if (!Number.isFinite(val) || val <= 0) return;
      saveHealthLogs([{
        id: `log-${Date.now()}`,
        type,
        value: String(val),
        unit: type === 'weight' ? 'kg' : 'bpm',
        context: 'Quick companion log',
        recordedAt: new Date().toISOString().slice(0, 16).replace('T', ' ')
      }, ...getHealthLogs()]);
      showToast('Saved reading.', 'success');
      render();
    });

    // Glucose events
    container.querySelectorAll('[data-gluc-unit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        trackerUiState.glucoseDisplayUnit = btn.getAttribute('data-gluc-unit');
        render();
      });
    });

    const glucForm = container.querySelector('#glucose-form');
    if (glucForm) {
      if (trackerUiState.editingLogId) {
        const tgt = logs.find((l) => l.id === trackerUiState.editingLogId);
        if (tgt) {
          glucForm.querySelector('#gl-val').value = tgt.value;
          glucForm.querySelector('#gl-unit').value = tgt.measurementUnit || 'mg/dL';
          glucForm.querySelector('#gl-timing').value = tgt.timingContext || 'Random';
          glucForm.querySelector('#gl-meal').value = tgt.mealId || '';
          glucForm.querySelector('#gl-notes').value = tgt.context || '';
        }
      }
      glucForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const val = Number(glucForm.querySelector('#gl-val').value);
        const unit = glucForm.querySelector('#gl-unit').value;
        const date = glucForm.querySelector('#gl-date').value || todayStr;
        const time = glucForm.querySelector('#gl-time').value || '08:00';
        const timingContext = glucForm.querySelector('#gl-timing').value;
        const mealId = glucForm.querySelector('#gl-meal').value || null;
        const notes = glucForm.querySelector('#gl-notes').value.trim();

        const maxAllowed = unit === 'mmol/L' ? 45 : 800;
        if (!Number.isFinite(val) || val <= 0 || val > maxAllowed) {
          showToast(`Enter a valid positive glucose value in ${unit} (<= ${maxAllowed}).`, 'error');
          return;
        }

        const current = [...getHealthLogs()];
        if (trackerUiState.editingLogId) {
          const idx = current.findIndex((l) => l.id === trackerUiState.editingLogId);
          if (idx !== -1) {
            current[idx] = { ...current[idx], value: String(val), unit, measurementUnit: unit, timingContext, mealId, context: notes, recordedAt: `${date} ${time}` };
          }
          trackerUiState.editingLogId = null;
          showToast('Glucose reading updated.', 'success');
        } else {
          current.unshift({
            id: `gluc-${Date.now()}`,
            type: 'glucose',
            value: String(val),
            unit,
            measurementUnit: unit,
            timingContext,
            mealId,
            context: notes,
            recordedAt: `${date} ${time}`,
            minutesAfterMeal: timingContext === 'After meal' ? 120 : null
          });
          showToast('Glucose reading recorded!', 'success');
        }
        saveHealthLogs(current);
        render();
      });
    }
    container.querySelector('#gl-cancel-edit')?.addEventListener('click', () => { trackerUiState.editingLogId = null; render(); });
    container.querySelectorAll('[data-edit-gluc]').forEach((btn) => {
      btn.addEventListener('click', () => { trackerUiState.editingLogId = btn.getAttribute('data-edit-gluc'); render(); });
    });

    // Generic delete reading with confirmation
    container.querySelectorAll('[data-del-log]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-del-log');
        const ok = await confirmActionDialog({
          title: 'Delete Health Record?',
          message: 'Remove this logged measurement from your personal health history?'
        });
        if (!ok) return;
        saveHealthLogs(getHealthLogs().filter((l) => l.id !== id));
        showToast('Reading deleted.', 'warning');
        render();
      });
    });

    // Blood pressure 1-minute rest timer + optional 2nd reading averaging
    container.querySelector('#bp-1min-toggle-btn')?.addEventListener('click', () => {
      if (trackerUiState.bpTimerRunning) {
        trackerUiState.bpTimerRunning = false;
        if (bpIntervalId) clearInterval(bpIntervalId);
        bpIntervalId = null;
        trackerUiState.bpTimerSeconds = 60;
        render();
      } else {
        trackerUiState.bpTimerRunning = true;
        trackerUiState.bpTimerSeconds = 60;
        render();
        bpIntervalId = setInterval(() => {
          trackerUiState.bpTimerSeconds -= 1;
          const el = document.getElementById('bp-1min-display');
          if (trackerUiState.bpTimerSeconds <= 0) {
            clearInterval(bpIntervalId);
            bpIntervalId = null;
            trackerUiState.bpTimerRunning = false;
            trackerUiState.bpTimerSeconds = 60;
            showToast('1 minute complete — ready to enter your second seated blood pressure reading!', 'success');
            render();
          } else if (el) {
            el.textContent = `Wait 1 minute before 2nd seated reading: ${trackerUiState.bpTimerSeconds}s`;
          }
        }, 1000);
      }
    });

    container.querySelector('#bp-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const sys1 = Number(container.querySelector('#bp-sys').value);
      const dia1 = Number(container.querySelector('#bp-dia').value);
      const sys2Raw = container.querySelector('#bp-sys-2')?.value;
      const dia2Raw = container.querySelector('#bp-dia-2')?.value;
      const pulse = container.querySelector('#bp-pulse').value;
      const timeOfDay = container.querySelector('#bp-tod').value;
      const date = container.querySelector('#bp-date').value || todayStr;
      const time = container.querySelector('#bp-time').value || '08:00';
      const notes = container.querySelector('#bp-notes').value.trim();

      if (!Number.isFinite(sys1) || !Number.isFinite(dia1) || sys1 <= dia1 || sys1 < 60 || dia1 < 35) {
        showToast('Please enter valid Systolic > Diastolic mmHg values.', 'error');
        return;
      }
      let finalSys = sys1;
      let finalDia = dia1;
      let avgNote = notes;
      if (sys2Raw && dia2Raw) {
        const s2 = Number(sys2Raw);
        const d2 = Number(dia2Raw);
        if (Number.isFinite(s2) && Number.isFinite(d2) && s2 > d2) {
          finalSys = Math.round((sys1 + s2) / 2);
          finalDia = Math.round((dia1 + d2) / 2);
          avgNote = `${notes ? `${notes} • ` : ''}Avg of 2 readings (${sys1}/${dia1} & ${s2}/${d2})`;
        }
      }
      saveHealthLogs([{
        id: `bp-${Date.now()}`,
        type: 'bp',
        value: `${finalSys}/${finalDia}`,
        systolic: finalSys,
        diastolic: finalDia,
        pulse: pulse ? Number(pulse) : null,
        timeOfDay,
        unit: 'mmHg',
        context: avgNote,
        recordedAt: `${date} ${time}`
      }, ...getHealthLogs()]);
      if (finalSys >= 180 || finalDia >= 120) {
        showToast('AHA Urgent Notice: Readings >=180/120 mmHg require prompt medical evaluation. Never wait on a website if you have symptoms.', 'error');
      } else {
        showToast('Blood pressure reading saved.', 'success');
      }
      render();
    });

    // Physical activity Start / Pause / Resume / Finish & Fill / Cancel + Custom type
    container.querySelector('#act-type')?.addEventListener('change', (e) => {
      trackerUiState.timerActivityType = e.target.value;
      render();
    });
    const runActivityTick = () => {
      if (activityIntervalId) clearInterval(activityIntervalId);
      trackerUiState.timerState = 'running';
      activityIntervalId = setInterval(() => {
        trackerUiState.timerSeconds += 1;
        const disp = document.getElementById('act-timer-display');
        if (disp) disp.textContent = formatTimerDisplay(trackerUiState.timerSeconds);
      }, 1000);
    };
    container.querySelector('#act-start-btn')?.addEventListener('click', () => {
      if (trackerUiState.timerState === 'running') return;
      runActivityTick();
      showToast('Activity timer started.', 'success');
      render();
    });
    container.querySelector('#act-pause-btn')?.addEventListener('click', () => {
      trackerUiState.timerState = 'paused';
      if (activityIntervalId) clearInterval(activityIntervalId);
      activityIntervalId = null;
      showToast('Activity timer paused.', 'info');
      render();
    });
    container.querySelector('#act-resume-btn')?.addEventListener('click', () => {
      runActivityTick();
      showToast('Activity timer resumed.', 'success');
      render();
    });
    container.querySelector('#act-cancel-btn')?.addEventListener('click', () => {
      trackerUiState.timerState = 'idle';
      trackerUiState.timerSeconds = 0;
      if (activityIntervalId) clearInterval(activityIntervalId);
      activityIntervalId = null;
      showToast('Activity timer cancelled.', 'warning');
      render();
    });
    container.querySelector('#act-stop-use-btn')?.addEventListener('click', () => {
      trackerUiState.timerState = 'idle';
      if (activityIntervalId) clearInterval(activityIntervalId);
      activityIntervalId = null;
      const mins = Math.max(1, Math.round(trackerUiState.timerSeconds / 60));
      trackerUiState.timerSeconds = 0;
      render();
      const durInp = container.querySelector('#act-dur');
      if (durInp) durInp.value = mins;
      showToast(`Finished timer and filled ${mins} minute(s) below!`, 'success');
    });
    container.querySelector('#activity-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const selType = container.querySelector('#act-type').value;
      const customName = container.querySelector('#act-custom-name')?.value.trim();
      const type = selType === 'Custom activity' && customName ? customName : selType;
      const durationMin = Number(container.querySelector('#act-dur').value);
      const date = container.querySelector('#act-date').value || todayStr;
      const time = container.querySelector('#act-time').value;
      const preGlucose = container.querySelector('#act-pre-g').value;
      const postGlucose = container.querySelector('#act-post-g').value;
      if (!Number.isFinite(durationMin) || durationMin <= 0) return;

      saveActivityLogs([{
        id: `act-${Date.now()}`,
        type,
        durationMin,
        goalMin: profile.dailyActivityGoalMin || 30,
        date,
        time,
        preGlucose,
        postGlucose
      }, ...getActivityLogs()]);
      showToast(`Logged ${durationMin} min of ${type}!`, 'success');
      render();
    });
    container.querySelectorAll('[data-del-act]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-del-act');
        const ok = await confirmActionDialog({
          title: 'Delete Activity Session?',
          message: 'Remove this physical activity log from your history?'
        });
        if (!ok) return;
        saveActivityLogs(getActivityLogs().filter((a) => a.id !== id));
        showToast('Activity record deleted.', 'warning');
        render();
      });
    });

    // Privacy & Data Export controls
    container.querySelector('#priv-export-json-btn')?.addEventListener('click', () => {
      const payload = JSON.stringify(exportAllPersonalData(), null, 2);
      const blob = new Blob([payload], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `MediMenu-AI-Personal-Export-${todayStr}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Personal data exported as JSON!', 'success');
    });
    container.querySelector('#priv-clear-health-btn')?.addEventListener('click', () => {
      deleteAllHealthRecords();
      showToast('All health, medication, activity, and diary records deleted.', 'warning');
      render();
    });
    container.querySelector('#priv-exit-demo-btn')?.addEventListener('click', () => {
      exitDemoMode();
      if (typeof onNavigate === 'function') onNavigate('landing');
    });
    container.querySelector('#priv-delete-everything-btn')?.addEventListener('click', () => {
      deleteAllPersonalData();
      showToast('All profile and health data permanently deleted.', 'warning');
      if (typeof onNavigate === 'function') onNavigate('landing');
    });

    // Render Chart.js canvases for active tabs
    if (window.Chart) {
      const gCanvas = container.querySelector('#comp-glucose-chart');
      if (gCanvas && gStats.items.length) {
        if (glucoseChartInstance) glucoseChartInstance.destroy();
        const pts = [...gStats.items].slice(0, 14).reverse();
        glucoseChartInstance = new window.Chart(gCanvas.getContext('2d'), {
          type: 'line',
          data: {
            labels: pts.map((p) => p.recordedAt.slice(5, 16)),
            datasets: [{
              label: `Blood Glucose (${trackerUiState.glucoseDisplayUnit})`,
              data: pts.map((p) => p.disp),
              borderColor: '#087F68',
              backgroundColor: 'rgba(8, 127, 104, 0.14)',
              fill: true,
              tension: 0.3
            }]
          },
          options: { responsive: true, maintainAspectRatio: false }
        });
      }

      const rCanvas = container.querySelector('#comp-response-chart');
      if (rCanvas && postMealAnalysis.sufficient) {
        if (mealRespChartInstance) mealRespChartInstance.destroy();
        mealRespChartInstance = new window.Chart(rCanvas.getContext('2d'), {
          type: 'bar',
          data: {
            labels: postMealAnalysis.paired.map((p) => p.mealName.slice(0, 22)),
            datasets: [{
              label: 'Observed Post-Meal Change (mg/dL)',
              data: postMealAnalysis.paired.map((p) => p.deltaMgDl),
              backgroundColor: postMealAnalysis.paired.map((p) => (p.deltaMgDl > 50 ? '#E65C5C' : '#087F68')),
              borderRadius: 6
            }]
          },
          options: { responsive: true, maintainAspectRatio: false }
        });
      }

      const bCanvas = container.querySelector('#comp-bp-chart');
      if (bCanvas && bpStats.items.length) {
        if (bpChartInstance) bpChartInstance.destroy();
        const pts = [...bpStats.items].slice(0, 14).reverse();
        bpChartInstance = new window.Chart(bCanvas.getContext('2d'), {
          type: 'line',
          data: {
            labels: pts.map((p) => p.recordedAt.slice(5, 16)),
            datasets: [
              { label: 'Systolic (mmHg)', data: pts.map((p) => p.sys), borderColor: '#E65C5C', tension: 0.3 },
              { label: 'Diastolic (mmHg)', data: pts.map((p) => p.dia), borderColor: '#087F68', tension: 0.3 }
            ]
          },
          options: { responsive: true, maintainAspectRatio: false }
        });
      }
    }
  }

  render();
}
