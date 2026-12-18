/**
 * MediMenu AI — Post-Meal Health Analysis ("Understand My Meal Response"),
 * "I Just Ate" 3-Step Flow, Persistent Countdown Timer & KNN Historical Insights (js/mealresponse.js)
 *
 * Strict clinical & academic boundaries:
 * - Presents historical observations from user-confirmed paired readings ONLY.
 * - Never predicts individual future glucose levels.
 * - Never calculates or suggests extra insulin units, tablets, or corrective exercise.
 * - Accelerated presentation timers are explicitly isolated and labelled DEMO MODE.
 */

import { recordMedicationEvent, normalizeMedication } from './medications.js';
import { scaleFoodNutrients } from './nutrition.js';
import {
  getActivityLogs,
  getBasketItems,
  getDietPlan,
  getHealthLogs,
  getIsDemoMode,
  getMealDiary,
  getMedDoseLogs,
  getMedications,
  getPostMealTimers,
  getRecentScans,
  getSavedLabels,
  getSavedMealIds,
  saveHealthLogs,
  saveMealDiary,
  savePostMealTimers
} from './storage.js';
import { confirmActionDialog, escapeHTML, iconSVG, showToast } from './utils.js';

const GLUCOSE_FACTOR = 18.0182;

export function convertGlucoseReading(value, fromUnit, toUnit) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return null;
  if (fromUnit === toUnit) return Number(num.toFixed(1));
  if (fromUnit === 'mmol/L' && toUnit === 'mg/dL') return Number((num * GLUCOSE_FACTOR).toFixed(1));
  if (fromUnit === 'mg/dL' && toUnit === 'mmol/L') return Number((num / GLUCOSE_FACTOR).toFixed(2));
  return null;
}

/**
 * Computes exact countdown progress from persisted timestamps (survives refresh/reopen).
 */
export function computeCountdownState(timer, nowMs = Date.now()) {
  if (!timer) return null;
  const startMs = Number(timer.mealStartMs) || nowMs;
  const targetMs = Number(timer.targetCheckMs) || (startMs + ((Number(timer.intervalMinutes) || 120) * 60000));
  const totalMs = Math.max(1000, targetMs - startMs);
  const elapsedMs = Math.max(0, nowMs - startMs);
  const remainingMs = Math.max(0, targetMs - nowMs);
  const remainingSeconds = Math.ceil(remainingMs / 1000);
  const pctComplete = Math.min(100, Math.max(0, Math.round((elapsedMs / totalMs) * 100)));
  const isDue = remainingMs <= 0 && timer.status === 'active';

  const hrs = Math.floor(remainingSeconds / 3600);
  const mins = Math.floor((remainingSeconds % 3600) / 60);
  const secs = remainingSeconds % 60;
  const formattedRemaining = remainingSeconds <= 0
    ? 'Due Now'
    : (hrs > 0
      ? `${hrs}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`
      : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`);

  const fmtClock = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return {
    totalMs,
    elapsedMs,
    remainingMs,
    remainingSeconds,
    pctComplete,
    isDue,
    formattedRemaining,
    mealStartLabel: fmtClock(startMs),
    targetCheckLabel: fmtClock(targetMs)
  };
}

/**
 * Evaluates all active timers and notifies once per elapsed timer (browser API optional + consent-safe).
 */
export function checkDuePostMealTimers(onDueCallback = null) {
  const timers = getPostMealTimers() || [];
  const now = Date.now();
  let changed = false;

  const updated = timers.map((t) => {
    if (t.status !== 'active') return t;
    if (now >= Number(t.targetCheckMs) && !t.notified) {
      changed = true;
      const msg = `Post-meal glucose check time reached for "${t.mealName}". Please measure and record your actual reading.`;
      showToast(msg, 'warning');
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try {
          new Notification('MediMenu AI — Glucose Check Reminder', { body: msg });
        } catch {
          // Browser restricted notification context; in-app banner remains visible
        }
      }
      if (typeof onDueCallback === 'function') onDueCallback(t);
      return { ...t, notified: true };
    }
    return t;
  });

  if (changed) savePostMealTimers(updated);
  return updated;
}

/**
 * Gathers all historical paired meal + pre/post glucose records and runs weighted KNN similarity
 * over [carbs, fibre, protein, fat, portion, beforeMgDl, intervalMin, activityFlag].
 */
export function findComparableHistoricalMeals(queryCtx, healthLogs, mealDiary, activities = [], k = 3) {
  const gLogs = (healthLogs || [])
    .filter((l) => l.type === 'glucose' && l.mealId && Number.isFinite(Number(l.value)) && Number(l.value) > 0)
    .map((l) => {
      const unit = l.measurementUnit || (l.unit === 'mmol/L' ? 'mmol/L' : 'mg/dL');
      return { ...l, mgdl: convertGlucoseReading(l.value, unit, 'mg/dL') };
    });

  const paired = [];
  (mealDiary || []).forEach((meal) => {
    if (queryCtx?.excludeMealDiaryId && meal.id === queryCtx.excludeMealDiaryId) return;
    const pre = gLogs.find((g) => g.mealId === meal.id && (g.timingContext === 'Before meal' || g.timingContext === 'Fasting'));
    const post = gLogs.find((g) => g.mealId === meal.id && g.timingContext === 'After meal');
    if (!pre || !post) return;

    const actOnDate = (activities || []).some((a) => a.date === meal.date);
    const deltaMgDl = Number((post.mgdl - pre.mgdl).toFixed(1));
    paired.push({
      mealId: meal.id,
      foodId: meal.foodId || null,
      mealName: meal.name,
      date: meal.date,
      carbs: meal.carbohydrates ?? null,
      fibre: meal.dietaryFibre ?? null,
      protein: meal.protein ?? null,
      fat: meal.totalFat ?? null,
      addedSugar: meal.addedSugar ?? null,
      portion: Number(meal.multiplier || 1) * Number(meal.quantity || 1),
      preMgDl: pre.mgdl,
      postMgDl: post.mgdl,
      deltaMgDl,
      intervalMinutes: Number(post.minutesAfterMeal) || 120,
      hasActivity: actOnDate ? 1 : 0
    });
  });

  if (paired.length === 0) {
    return {
      totalPairedCount: 0,
      comparableCount: 0,
      comparableMeals: [],
      avgDelta: null,
      minDelta: null,
      maxDelta: null,
      stdDev: null,
      sufficient: false,
      observationText: 'More recorded meals and paired glucose readings are needed to identify a meaningful pattern.',
      limitationsText: 'No historical paired meal observations have been recorded yet.'
    };
  }

  // Score similarity via weighted normalized Euclidean distance if queryCtx provided
  const qCarbs = queryCtx?.carbohydrates ?? 45;
  const qFibre = queryCtx?.dietaryFibre ?? 4;
  const qProt = queryCtx?.protein ?? 20;
  const qFat = queryCtx?.totalFat ?? 14;
  const qPortion = queryCtx?.portionMultiplier ?? 1;
  const qPre = queryCtx?.beforeGlucoseMgDl ?? 120;
  const qInt = queryCtx?.intervalMinutes ?? 120;
  const qAct = queryCtx?.hasActivity ? 1 : 0;
  const qWords = new Set(String(queryCtx?.mealName || '').toLowerCase().split(/\W+/).filter((w) => w.length > 2));

  const ranked = paired.map((p) => {
    const diffs = [
      (((p.carbs ?? qCarbs) - qCarbs) / 100) * 2.0,
      (((p.fibre ?? qFibre) - qFibre) / 20) * 1.2,
      (((p.protein ?? qProt) - qProt) / 50) * 0.8,
      (((p.fat ?? qFat) - qFat) / 40) * 0.8,
      ((p.portion - qPortion) / 2) * 1.0,
      ((p.preMgDl - qPre) / 150) * 1.1,
      ((p.intervalMinutes - qInt) / 120) * 1.0,
      (p.hasActivity - qAct) * 0.6
    ];
    let dist = Math.sqrt(diffs.reduce((s, d) => s + d * d, 0));

    const pWords = new Set(String(p.mealName || '').toLowerCase().split(/\W+/).filter((w) => w.length > 2));
    const shared = [...qWords].filter((w) => pWords.has(w)).length;
    if (queryCtx?.foodId && p.foodId && queryCtx.foodId === p.foodId) dist *= 0.45;
    else if (shared > 0) dist *= Math.max(0.6, 1 - shared * 0.15);

    const similarityPct = Math.max(15, Math.min(99, Math.round(Math.exp(-dist * 0.7) * 100)));
    return { ...p, knnDistance: Number(dist.toFixed(3)), similarityPct };
  }).sort((a, b) => a.knnDistance - b.knnDistance);

  const comparableMeals = ranked.slice(0, Math.max(1, k));
  const deltas = comparableMeals.map((m) => m.deltaMgDl);
  const avgDelta = Number((deltas.reduce((a, b) => a + b, 0) / deltas.length).toFixed(1));
  const minDelta = Math.min(...deltas);
  const maxDelta = Math.max(...deltas);
  const variance = deltas.reduce((s, d) => s + (d - avgDelta) ** 2, 0) / deltas.length;
  const stdDev = Number(Math.sqrt(variance).toFixed(1));

  const sufficient = paired.length >= 2;
  const observationText = sufficient
    ? `Across ${comparableMeals.length} most comparable recorded meal(s), previously observed glucose changes averaged ${avgDelta >= 0 ? '+' : ''}${avgDelta} mg/dL (range ${minDelta >= 0 ? '+' : ''}${minDelta} to ${maxDelta >= 0 ? '+' : ''}${maxDelta} mg/dL, SD ±${stdDev} mg/dL).`
    : 'More recorded meals and paired glucose readings are needed to identify a meaningful pattern.';

  return {
    totalPairedCount: paired.length,
    comparableCount: comparableMeals.length,
    comparableMeals,
    avgDelta,
    minDelta,
    maxDelta,
    stdDev,
    sufficient,
    observationText,
    limitationsText: 'Historical observations describe past logged readings only. Stress, sleep, hydration, illness, activity timing, and prescribed medication timing also affect glucose. Never treat past averages as predictions or medication instructions.'
  };
}

/**
 * Persists a confirmed post-meal glucose observation cleanly (with duplicate protection)
 * into Health Logs, Meal Diary (if missing), and marks the Post-Meal Timer complete.
 */
export function recordPostMealGlucoseResult({
  timerId,
  afterValue,
  afterUnit = 'mg/dL',
  notes = '',
  intervalOverrideMin = null,
  profile = null
}) {
  const num = Number(afterValue);
  const maxAllowed = afterUnit === 'mmol/L' ? 45 : 800;
  if (!Number.isFinite(num) || num <= 0 || num > maxAllowed) {
    return { error: `Please enter a valid positive reading in ${afterUnit}.` };
  }

  const timers = [...(getPostMealTimers() || [])];
  const timerIdx = timers.findIndex((t) => t.id === timerId);
  if (timerIdx === -1) return { error: 'Monitoring session was not found.' };
  const timer = timers[timerIdx];

  const currentLogs = [...(getHealthLogs() || [])];
  // Prevent duplicate post-meal readings for the same meal monitoring entry
  const duplicate = currentLogs.find(
    (l) => l.type === 'glucose' && l.timingContext === 'After meal' && (l.postMealTimerId === timer.id || (timer.mealDiaryId && l.mealId === timer.mealDiaryId))
  );
  if (duplicate) {
    return { duplicateBlocked: true, existingLog: duplicate };
  }

  const afterMgDl = convertGlucoseReading(num, afterUnit, 'mg/dL');
  const elapsedMinActual = Math.max(1, Math.round((Date.now() - Number(timer.mealStartMs || Date.now())) / 60000));
  const intervalMinutes = Number(intervalOverrideMin) || (timer.isAcceleratedDemo ? timer.intervalMinutes : elapsedMinActual) || timer.intervalMinutes || 120;

  const diary = [...(getMealDiary() || [])];
  let mealDiaryId = timer.mealDiaryId;
  if (!mealDiaryId || !diary.some((d) => d.id === mealDiaryId)) {
    mealDiaryId = `diary-pm-${Date.now()}`;
    const startDt = new Date(Number(timer.mealStartMs) || Date.now());
    diary.unshift({
      id: mealDiaryId,
      date: startDt.toISOString().slice(0, 10),
      time: startDt.toTimeString().slice(0, 5),
      category: 'Lunch',
      foodId: timer.foodId || null,
      name: timer.mealName,
      multiplier: timer.portionMultiplier || 1,
      quantity: timer.quantity || 1,
      pricePKR: timer.pricePKR ?? null,
      calories: timer.calories ?? null,
      protein: timer.protein ?? null,
      carbohydrates: timer.carbohydrates ?? null,
      dietaryFibre: timer.dietaryFibre ?? null,
      totalSugar: timer.totalSugar ?? null,
      addedSugar: timer.addedSugar ?? null,
      sodium: timer.sodium ?? null,
      totalFat: timer.totalFat ?? null,
      saturatedFat: timer.saturatedFat ?? null,
      incompleteFields: [],
      hiddenSugarStatus: timer.addedSugar > 0 ? 'Reported added sugar' : 'See meal record',
      source: timer.isDemo ? 'Demo Post-Meal Flow' : 'I Just Ate Tracker',
      notes: timer.notes || ''
    });
    saveMealDiary(diary);
  }

  // Ensure pre-meal log exists if user entered beforeGlucose in Step 3
  if (timer.beforeGlucoseMgDl && !currentLogs.some((l) => l.mealId === mealDiaryId && (l.timingContext === 'Before meal' || l.timingContext === 'Fasting'))) {
    const startDt = new Date(Number(timer.mealStartMs) || Date.now());
    currentLogs.unshift({
      id: `gluc-pre-${Date.now()}`,
      type: 'glucose',
      value: String(timer.beforeGlucoseRaw || timer.beforeGlucoseMgDl),
      unit: timer.beforeGlucoseUnit || 'mg/dL',
      measurementUnit: timer.beforeGlucoseUnit || 'mg/dL',
      timingContext: 'Before meal',
      mealId: mealDiaryId,
      context: `Before ${timer.mealName}${timer.isDemo ? ' (Demo)' : ''}`,
      recordedAt: `${startDt.toISOString().slice(0, 10)} ${startDt.toTimeString().slice(0, 5)}`
    });
  }

  const nowStr = `${new Date().toISOString().slice(0, 10)} ${new Date().toTimeString().slice(0, 5)}`;
  const afterLog = {
    id: `gluc-post-${Date.now()}`,
    type: 'glucose',
    value: String(num),
    unit: afterUnit,
    measurementUnit: afterUnit,
    timingContext: 'After meal',
    mealId: mealDiaryId,
    postMealTimerId: timer.id,
    minutesAfterMeal: intervalMinutes,
    context: notes || `Post-meal (${intervalMinutes} min) for ${timer.mealName}${timer.isDemo ? ' (Demo)' : ''}`,
    recordedAt: nowStr
  };
  currentLogs.unshift(afterLog);
  saveHealthLogs(currentLogs);

  timers[timerIdx] = {
    ...timer,
    mealDiaryId,
    status: 'completed',
    completedAt: new Date().toISOString(),
    afterGlucoseMgDl: afterMgDl,
    afterGlucoseRaw: num,
    afterGlucoseUnit: afterUnit,
    recordedIntervalMinutes: intervalMinutes
  };
  savePostMealTimers(timers);

  const beforeMgDl = timer.beforeGlucoseMgDl || null;
  const observedDiffMgDl = beforeMgDl !== null ? Number((afterMgDl - beforeMgDl).toFixed(1)) : null;

  const comparableSummary = findComparableHistoricalMeals(
    {
      excludeMealDiaryId: mealDiaryId,
      foodId: timer.foodId,
      mealName: timer.mealName,
      carbohydrates: timer.carbohydrates,
      dietaryFibre: timer.dietaryFibre,
      protein: timer.protein,
      totalFat: timer.totalFat,
      portionMultiplier: timer.portionMultiplier,
      beforeGlucoseMgDl: beforeMgDl,
      intervalMinutes,
      hasActivity: Boolean(timer.activityNote && !/no activity/i.test(timer.activityNote))
    },
    currentLogs,
    diary,
    getActivityLogs(),
    3
  );

  const postMax = profile?.glucoseTargets?.postMealMax ? Number(profile.glucoseTargets.postMealMax) : null;
  let clinicianTargetText = 'No clinician post-meal target configured (MediMenu AI never invents treatment targets).';
  if (postMax) {
    clinicianTargetText = afterMgDl <= postMax
      ? `Clinician post-meal target: ≤ ${postMax} mg/dL (observed reading is within your entered reference threshold).`
      : `Clinician post-meal target: ≤ ${postMax} mg/dL (observed reading is ${Math.round(afterMgDl - postMax)} mg/dL above your entered target).`;
  }

  const urgentWarning = (afterMgDl < 70 || afterMgDl >= 250)
    ? (afterMgDl < 70
      ? 'ADA Reference Notice: Readings under 70 mg/dL (especially <54 mg/dL) may indicate hypoglycemia. Follow your clinician-provided hypoglycemia action plan or seek urgent medical care if symptomatic.'
      : 'ADA/CDC Reference Notice: Very elevated readings (≥250–300 mg/dL), especially with nausea, vomiting, abdominal pain, or fruity breath, require prompt clinician contact or urgent medical evaluation.')
    : null;

  return {
    duplicateBlocked: false,
    timer: timers[timerIdx],
    beforeMgDl,
    afterMgDl,
    observedDiffMgDl,
    intervalMinutes,
    clinicianTargetText,
    comparableSummary,
    medicationContext: timer.medicationTakenNote || 'No medication logged with this meal',
    activityContext: timer.activityNote || 'No activity logged with this meal',
    urgentWarning
  };
}

export function renderCountdownWidgetHTML(timer, nowMs = Date.now()) {
  const st = computeCountdownState(timer, nowMs);
  if (!st) return '';
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (st.pctComplete / 100) * circumference;

  return `
    <article class="countdown-widget-card ${st.isDue ? 'is-due' : ''}" data-pmt-card="${escapeHTML(timer.id)}">
      <div style="display:flex;align-items:center;gap:14px;flex:1;min-width:0;max-width:100%;flex-wrap:wrap;">
        <div class="countdown-svg-wrap" aria-label="Post-meal monitoring countdown">
          <svg width="84" height="84" viewBox="0 0 84 84">
            <circle cx="42" cy="42" r="${radius}" stroke="var(--border-strong)" stroke-width="7" fill="none"></circle>
            <circle cx="42" cy="42" r="${radius}" stroke="${st.isDue ? '#F59E0B' : '#087F68'}" stroke-width="7" fill="none"
              stroke-dasharray="${circumference.toFixed(1)}" stroke-dashoffset="${dashOffset.toFixed(1)}" stroke-linecap="round"></circle>
          </svg>
          <span class="countdown-svg-label" data-pmt-remaining="${escapeHTML(timer.id)}">${escapeHTML(st.formattedRemaining)}</span>
        </div>
        <div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:4px;">
            <span class="badge ${st.isDue ? 'badge-amber' : 'badge-mint'}">${st.isDue ? 'Check Time Reached' : 'Post-Meal Monitoring Active'}</span>
            ${timer.isAcceleratedDemo ? `<span class="badge badge-coral">DEMO MODE • Accelerated Timer</span>` : (timer.isDemo ? `<span class="badge badge-amber">DEMO MODE</span>` : '')}
          </div>
          <strong style="font-size:1rem;">${escapeHTML(timer.mealName)}</strong>
          <div class="form-hint" style="margin-top:2px;">
            Meal started: <strong>${escapeHTML(st.mealStartLabel)}</strong> • Scheduled check: <strong>${escapeHTML(st.targetCheckLabel)}</strong> (${timer.isAcceleratedDemo ? '15s Demo' : `${timer.intervalMinutes} min plan`})
          </div>
          <div class="form-hint" style="margin-top:3px;">
            Meds: ${escapeHTML(timer.medicationTakenNote || 'None logged')} • Activity: ${escapeHTML(timer.activityNote || 'None logged')}
          </div>
        </div>
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        <button type="button" class="btn ${st.isDue ? 'btn-primary' : 'btn-soft'} btn-sm" data-pmt-record="${escapeHTML(timer.id)}">
          ${iconSVG('droplet', 15)} Record Glucose
        </button>
        <button type="button" class="btn btn-ghost btn-sm" data-pmt-dismiss="${escapeHTML(timer.id)}" title="Dismiss reminder timer">
          Dismiss
        </button>
      </div>
    </article>
  `;
}

/**
 * Attaches live tick updates and button actions to all rendered countdown cards inside rootEl.
 */
export function wireCountdownWidgets(rootEl, { profile, foods, onChanged } = {}) {
  rootEl.querySelectorAll('[data-pmt-record]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-pmt-record');
      const timer = (getPostMealTimers() || []).find((t) => t.id === id);
      if (timer) openPostMealEntryAndResultModal({ timer, profile, foods, onComplete: onChanged });
    });
  });

  rootEl.querySelectorAll('[data-pmt-dismiss]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-pmt-dismiss');
      const ok = await confirmActionDialog({
        title: 'Dismiss Monitoring Countdown?',
        message: 'Dismiss this scheduled glucose check timer? (Any meal already saved to Meal Diary stays preserved.)',
        confirmLabel: 'Dismiss Timer',
        dangerous: false
      });
      if (!ok) return;
      savePostMealTimers((getPostMealTimers() || []).filter((t) => t.id !== id));
      showToast('Post-meal countdown dismissed.', 'info');
      if (typeof onChanged === 'function') onChanged();
    });
  });
}

/**
 * Modal for entering actual post-meal glucose reading & immediately showing
 * the personalized Post-Meal Result Panel + Historical KNN Comparison.
 */
export function openPostMealEntryAndResultModal({ timer, profile, foods = [], onComplete = null }) {
  void foods;
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.style.zIndex = '9950';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');

  const meds = (getMedications() || []).map(normalizeMedication);

  function renderFormView() {
    const defaultMin = timer.isAcceleratedDemo ? timer.intervalMinutes : Math.max(15, Math.round((Date.now() - Number(timer.mealStartMs || Date.now())) / 60000));
    backdrop.innerHTML = `
      <div class="modal-sheet" style="max-width:600px;padding:24px;">
        <div class="modal-head" style="padding:0 0 14px;border-bottom:1px solid var(--border);margin-bottom:16px;">
          <div>
            <span class="badge badge-mint">${timer.isDemo ? 'DEMO MODE' : 'Post-Meal Check'}</span>
            <h3 style="margin:6px 0 0;">Record Actual Post-Meal Blood Glucose</h3>
          </div>
          <button type="button" class="btn-icon" id="pm-res-close" aria-label="Close modal">${iconSVG('x', 18)}</button>
        </div>

        <div class="card" style="padding:12px 14px;background:var(--bg-subtle);margin-bottom:16px;">
          <strong>${escapeHTML(timer.mealName)}</strong>
          <div class="form-hint" style="margin-top:2px;">
            Before-meal glucose: <strong>${timer.beforeGlucoseMgDl ? `${timer.beforeGlucoseMgDl} mg/dL` : 'Not recorded'}</strong> •
            Carbs: ${timer.carbohydrates ?? 'N/A'} g • Fibre: ${timer.dietaryFibre ?? 'N/A'} g
          </div>
        </div>

        <form id="pm-after-form" class="form-grid">
          <div class="form-group">
            <label class="form-label" for="pm-after-val">Measured Glucose Reading *</label>
            <input id="pm-after-val" type="number" step="0.1" min="1" max="800" class="form-control" placeholder="${timer.isDemo ? 'e.g., 162' : 'Enter glucometer value'}" required>
          </div>
          <div class="form-group">
            <label class="form-label" for="pm-after-unit">Unit</label>
            <select id="pm-after-unit" class="form-control">
              <option value="mg/dL">mg/dL</option>
              <option value="mmol/L">mmol/L</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="pm-after-interval">Minutes Since Meal Start</label>
            <input id="pm-after-interval" type="number" min="15" max="360" class="form-control" value="${defaultMin}">
          </div>
          <div class="form-group">
            <label class="form-label" for="pm-after-notes">Context / Notes</label>
            <input id="pm-after-notes" type="text" class="form-control" placeholder="e.g., Calm rest or brief walk">
          </div>
          <div class="form-group form-group-full">
            <button type="submit" class="btn btn-primary">${iconSVG('check', 16)} Save Reading &amp; View Meal Response</button>
          </div>
        </form>
        <p class="form-hint" style="margin:12px 0 0;">Educational observation only: MediMenu AI never interprets a glucose reading as instruction to adjust insulin or medications.</p>
      </div>
    `;

    backdrop.querySelector('#pm-res-close').addEventListener('click', () => backdrop.remove());
    backdrop.querySelector('#pm-after-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const val = backdrop.querySelector('#pm-after-val').value;
      const unit = backdrop.querySelector('#pm-after-unit').value;
      const interval = backdrop.querySelector('#pm-after-interval').value;
      const notes = backdrop.querySelector('#pm-after-notes').value.trim();

      const res = recordPostMealGlucoseResult({
        timerId: timer.id,
        afterValue: val,
        afterUnit: unit,
        notes,
        intervalOverrideMin: interval,
        profile
      });
      if (res.error) {
        showToast(res.error, 'error');
        return;
      }
      if (res.duplicateBlocked) {
        showToast('Duplicate post-meal entry prevented — a reading for this meal already exists.', 'warning');
        backdrop.remove();
        return;
      }
      showToast('Saved to Meal Diary, Glucose History, and Health Analytics!', 'success');
      if (typeof onComplete === 'function') onComplete(res);
      renderResultView(res);
    });
  }

  function renderResultView(res) {
    const {
      beforeMgDl,
      afterMgDl,
      observedDiffMgDl,
      intervalMinutes,
      clinicianTargetText,
      comparableSummary,
      medicationContext,
      activityContext,
      urgentWarning
    } = res;

    backdrop.innerHTML = `
      <div class="modal-sheet" style="max-width:740px;padding:26px;">
        <div class="modal-head" style="padding:0 0 14px;border-bottom:1px solid var(--border);margin-bottom:16px;">
          <div>
            <span class="badge badge-mint">${res.timer.isDemo ? 'DEMO MODE • Saved Observation' : 'Saved to Diary & Analytics'}</span>
            <h3 style="margin:6px 0 0;">Post-Meal Observation Summary</h3>
          </div>
          <button type="button" class="btn-icon" id="pm-res-done-x" aria-label="Close modal">${iconSVG('x', 18)}</button>
        </div>

        ${urgentWarning ? `<div class="emergency-box" style="margin-bottom:16px;"><strong>Important Safety Guidance:</strong><br>${escapeHTML(urgentWarning)}</div>` : ''}

        <div class="kpi-grid-6" style="grid-template-columns:repeat(auto-fit,minmax(145px,1fr));margin-bottom:16px;">
          <div class="card kpi-card"><div class="kpi-label">Before Meal</div><div class="kpi-value">${beforeMgDl ?? '--'}</div><div class="kpi-target">mg/dL</div></div>
          <div class="card kpi-card"><div class="kpi-label">After Meal</div><div class="kpi-value">${afterMgDl}</div><div class="kpi-target">mg/dL</div></div>
          <div class="card kpi-card">
            <div class="kpi-label">Observed Diff</div>
            <div class="kpi-value" style="color:${observedDiffMgDl > 50 ? 'var(--coral)' : 'var(--emerald)'};">${observedDiffMgDl !== null ? `${observedDiffMgDl >= 0 ? '+' : ''}${observedDiffMgDl}` : '--'}</div>
            <div class="kpi-target">mg/dL</div>
          </div>
          <div class="card kpi-card"><div class="kpi-label">Interval</div><div class="kpi-value">${intervalMinutes}</div><div class="kpi-target">minutes</div></div>
        </div>

        <div class="dish-remarks-box" style="margin-bottom:14px;">
          <div><strong>Target Comparison:</strong> ${escapeHTML(clinicianTargetText)}</div>
          <div style="margin-top:6px;"><strong>Recorded Context:</strong> Medication: ${escapeHTML(medicationContext)} • Activity: ${escapeHTML(activityContext)}</div>
        </div>

        <div class="card" style="padding:16px;background:var(--bg-subtle);margin-bottom:14px;">
          <strong style="display:block;margin-bottom:6px;">Historical Similar Meals Comparison (${comparableSummary.comparableCount} Comparable)</strong>
          <p class="form-hint" style="margin:0 0 8px;">${escapeHTML(comparableSummary.observationText)}</p>
          ${comparableSummary.comparableMeals.length ? `
            <div class="table-responsive">
              <table style="width:100%;border-collapse:collapse;font-size:0.84rem;">
                <thead><tr style="border-bottom:1px solid var(--border);text-align:left;"><th style="padding:6px;">Date</th><th style="padding:6px;">Comparable Meal</th><th style="padding:6px;">Match</th><th style="padding:6px;">Carbs</th><th style="padding:6px;">Observed Δ</th></tr></thead>
                <tbody>
                  ${comparableSummary.comparableMeals.map((m) => `
                    <tr style="border-bottom:1px solid var(--border);">
                      <td style="padding:6px;">${escapeHTML(m.date)}</td>
                      <td style="padding:6px;font-weight:600;">${escapeHTML(m.mealName)}</td>
                      <td style="padding:6px;">${m.similarityPct}%</td>
                      <td style="padding:6px;">${m.carbs ?? 'N/A'} g</td>
                      <td style="padding:6px;font-weight:700;">${m.deltaMgDl >= 0 ? '+' : ''}${m.deltaMgDl} mg/dL</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          ` : ''}
          <p class="form-hint" style="margin:8px 0 0;font-size:0.78rem;">${escapeHTML(comparableSummary.limitationsText)}</p>
        </div>

        <details style="margin-bottom:16px;">
          <summary class="btn btn-soft btn-sm" style="cursor:pointer;display:inline-flex;">View Clinician-Provided Care Instructions</summary>
          <div class="card" style="padding:14px;margin-top:10px;background:var(--bg-page);">
            ${meds.filter((m) => m.instructions).map((m) => `
              <div style="margin-bottom:6px;font-size:0.86rem;"><strong>${escapeHTML(m.name)}:</strong> ${escapeHTML(m.instructions)}</div>
            `).join('') || '<span class="form-hint">No clinician-provided care instructions entered yet. Add prescription notes in My Health Companion → Medications.</span>'}
            <div class="form-hint" style="margin-top:6px;">Reminder: Follow ONLY your existing clinician instructions; MediMenu AI never suggests dose modifications.</div>
          </div>
        </details>

        <div style="display:flex;justify-content:flex-end;">
          <button type="button" class="btn btn-primary" id="pm-res-done-btn">Done</button>
        </div>
      </div>
    `;
    backdrop.querySelector('#pm-res-done-x').addEventListener('click', () => backdrop.remove());
    backdrop.querySelector('#pm-res-done-btn').addEventListener('click', () => backdrop.remove());
  }

  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) backdrop.remove(); });
  document.body.appendChild(backdrop);
  renderFormView();
}

/**
 * Interactive 3-Step "I Just Ate" Modal:
 *   Step 1: Select Meal from 7 sources (Scanned Dish, Scanned Label, Basket, Saved, Diet Plan, DB Search, Custom)
 *   Step 2: Meal Details, Portion Multiplier, Editable Macronutrients & Meal Start Time
 *   Step 3: Before-Meal Glucose, Actual Meds/Insulin Taken (unchecked by default!), Activity & Persistent Countdown Config
 */
export function openIJustAteModal({ foods = [], profile = null, initialFood = null, onComplete = null } = {}) {
  const isDemo = getIsDemoMode() || Boolean(profile?.isDemo);
  const meds = (getMedications() || []).map(normalizeMedication);
  const todayStr = new Date().toISOString().slice(0, 10);
  const nowHM = new Date().toTimeString().slice(0, 5);

  const state = {
    step: initialFood ? 2 : 1,
    sourceTab: 'search', // 'scanned'|'label'|'basket'|'saved'|'planner'|'search'|'custom'
    searchQuery: '',
    meal: initialFood ? buildMealDraftFromFood(initialFood) : {
      foodId: null,
      name: '',
      category: 'Lunch',
      portionMultiplier: 1,
      quantity: 1,
      date: todayStr,
      startTime: nowHM,
      carbohydrates: '',
      dietaryFibre: '',
      addedSugar: '',
      protein: '',
      totalFat: '',
      sodium: '',
      calories: '',
      totalSugar: '',
      saturatedFat: '',
      pricePKR: null
    },
    beforeGlucoseVal: '',
    beforeGlucoseUnit: 'mg/dL',
    beforeGlucoseTime: nowHM,
    takenMedIds: new Set(), // STRICTLY empty by default so we NEVER assume prescribed meds were taken!
    actualDoseOverrides: {},
    medTakenTime: nowHM,
    activityNote: '',
    notes: '',
    enableCountdown: true,
    timerOption: '120' // '60'|'90'|'120'|'180'|'custom'|'demo15'
  };

  function buildMealDraftFromFood(food, mult = 1, qty = 1) {
    const scaled = scaleFoodNutrients(food, mult * qty);
    return {
      foodId: food.id,
      name: food.name,
      category: 'Lunch',
      portionMultiplier: mult,
      quantity: qty,
      date: todayStr,
      startTime: nowHM,
      calories: scaled.calories ?? '',
      carbohydrates: scaled.carbohydrates ?? '',
      dietaryFibre: scaled.dietaryFibre ?? '',
      addedSugar: scaled.addedSugar ?? '',
      totalSugar: scaled.totalSugar ?? '',
      protein: scaled.protein ?? '',
      totalFat: scaled.totalFat ?? '',
      saturatedFat: scaled.saturatedFat ?? '',
      sodium: scaled.sodium ?? '',
      pricePKR: food.pricePKR ?? null
    };
  }

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.style.zIndex = '9940';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');

  function getSourceCandidates(tabId) {
    if (tabId === 'scanned') {
      const scans = getRecentScans() || [];
      const ids = new Set();
      scans.forEach((s) => (s.matchedFoodIds || []).forEach((id) => ids.add(id)));
      const matched = foods.filter((f) => ids.has(f.id));
      return matched.length ? matched.map((f) => ({ label: `${f.name} (From menu scan)`, sub: `${f.nutrients.carbohydrates ?? '?'}g carbs`, draft: buildMealDraftFromFood(f) }))
        : (isDemo ? foods.slice(0, 6).map((f) => ({ label: `${f.name} (Demo menu item)`, sub: `${f.nutrients.carbohydrates ?? '?'}g carbs`, draft: buildMealDraftFromFood(f) })) : []);
    }
    if (tabId === 'label') {
      return (getSavedLabels() || []).map((lbl) => ({
        label: lbl.productName,
        sub: `${lbl.servingSize || '1 serving'} • ${lbl.nutrientsPerServing?.carbohydrates ?? '?'}g carbs`,
        draft: {
          foodId: null, name: lbl.productName, category: 'Morning snack', portionMultiplier: 1, quantity: 1,
          date: todayStr, startTime: nowHM,
          calories: lbl.nutrientsPerServing?.calories ?? '', carbohydrates: lbl.nutrientsPerServing?.carbohydrates ?? '',
          dietaryFibre: lbl.nutrientsPerServing?.dietaryFibre ?? '', addedSugar: lbl.nutrientsPerServing?.addedSugar ?? '',
          totalSugar: lbl.nutrientsPerServing?.totalSugar ?? '', protein: lbl.nutrientsPerServing?.protein ?? '',
          totalFat: lbl.nutrientsPerServing?.totalFat ?? '', saturatedFat: lbl.nutrientsPerServing?.saturatedFat ?? '',
          sodium: lbl.nutrientsPerServing?.sodium ?? '', pricePKR: null
        }
      }));
    }
    if (tabId === 'basket') {
      return (getBasketItems() || []).map((b) => {
        const f = foods.find((x) => x.id === b.foodId);
        return f ? { label: `${f.name} (Basket ${b.multiplier || 1}x × ${b.quantity || 1})`, sub: `${f.cuisine}`, draft: buildMealDraftFromFood(f, b.multiplier || 1, b.quantity || 1) } : null;
      }).filter(Boolean);
    }
    if (tabId === 'saved') {
      return foods.filter((f) => (getSavedMealIds() || []).includes(f.id)).map((f) => ({ label: f.name, sub: `${f.nutrients.calories ?? '?'} kcal`, draft: buildMealDraftFromFood(f) }));
    }
    if (tabId === 'planner') {
      const plan = getDietPlan();
      if (!plan?.days) return [];
      const seen = new Set();
      const out = [];
      Object.values(plan.days).forEach((daySlots) => {
        Object.values(daySlots || {}).forEach((fid) => {
          if (!fid || seen.has(fid)) return;
          seen.add(fid);
          const f = foods.find((x) => x.id === fid);
          if (f) out.push({ label: f.name, sub: `From Weekly Planner`, draft: buildMealDraftFromFood(f) });
        });
      });
      return out;
    }
    if (tabId === 'search') {
      const q = state.searchQuery.trim().toLowerCase();
      const filtered = q
        ? foods.filter((f) => f.name.toLowerCase().includes(q) || (f.aliases || []).some((a) => a.toLowerCase().includes(q))).slice(0, 12)
        : foods.slice(0, 8);
      return filtered.map((f) => ({ label: f.name, sub: `${f.cuisine} • ${f.nutrients.calories ?? '?'} kcal • ${f.nutrients.carbohydrates ?? '?'}g carbs`, draft: buildMealDraftFromFood(f) }));
    }
    return [];
  }

  function render() {
    const candidates = getSourceCandidates(state.sourceTab);
    const liveComparable = findComparableHistoricalMeals(
      {
        foodId: state.meal.foodId,
        mealName: state.meal.name,
        carbohydrates: Number(state.meal.carbohydrates) || 45,
        dietaryFibre: Number(state.meal.dietaryFibre) || 4,
        protein: Number(state.meal.protein) || 20,
        totalFat: Number(state.meal.totalFat) || 12,
        portionMultiplier: Number(state.meal.portionMultiplier) || 1,
        beforeGlucoseMgDl: convertGlucoseReading(state.beforeGlucoseVal, state.beforeGlucoseUnit, 'mg/dL') || 120,
        intervalMinutes: state.timerOption === 'demo15' ? 120 : (Number(state.timerOption) || 120)
      },
      getHealthLogs(),
      getMealDiary(),
      getActivityLogs(),
      3
    );

    backdrop.innerHTML = `
      <div class="modal-sheet" style="max-width:760px;padding:24px;">
        <div class="modal-head" style="padding:0 0 14px;border-bottom:1px solid var(--border);margin-bottom:16px;">
          <div>
            <span class="badge badge-mint">${iconSVG('utensils', 13)} Understand My Meal Response ${isDemo ? '• DEMO MODE' : ''}</span>
            <h3 style="margin:6px 0 0;">I Just Ate — Log Meal &amp; Start Response Check</h3>
          </div>
          <button type="button" class="btn-icon" id="ija-close" aria-label="Close modal">${iconSVG('x', 18)}</button>
        </div>

        <div class="step-pills-row">
          <div class="step-pill ${state.step === 1 ? 'active' : (state.step > 1 ? 'done' : '')}">1. Select Meal</div>
          <div class="step-pill ${state.step === 2 ? 'active' : (state.step > 2 ? 'done' : '')}">2. Confirm Nutrition</div>
          <div class="step-pill ${state.step === 3 ? 'active' : ''}">3. Glucose, Meds &amp; Timer</div>
        </div>

        <!-- STEP 1 -->
        ${state.step === 1 ? `
          <div class="companion-tabs" style="margin-bottom:14px;padding-bottom:10px;">
            ${[
              ['search', 'Database Search'],
              ['scanned', 'Scanned Menu'],
              ['label', 'Nutrition Label'],
              ['basket', 'Meal Basket'],
              ['saved', 'Saved Meals'],
              ['planner', 'Diet Planner'],
              ['custom', 'Custom Meal']
            ].map(([tid, lbl]) => `
              <button type="button" class="tab-btn ${state.sourceTab === tid ? 'active' : ''}" data-ija-src="${tid}">${lbl}</button>
            `).join('')}
          </div>

          ${state.sourceTab === 'custom' ? `
            <div class="card" style="padding:16px;background:var(--bg-subtle);">
              <div class="form-group">
                <label class="form-label" for="ija-custom-name">Custom Dish or Homemade Meal Name *</label>
                <input id="ija-custom-name" type="text" class="form-control" value="${escapeHTML(state.meal.name)}" placeholder="e.g., Homemade Chapati & Bhindi">
              </div>
              <button type="button" class="btn btn-primary btn-sm" id="ija-custom-next" style="margin-top:12px;">Continue to Meal Details →</button>
            </div>
          ` : `
            ${state.sourceTab === 'search' ? `
              <div class="form-group" style="margin-bottom:12px;">
                <input id="ija-search-box" type="search" class="form-control" value="${escapeHTML(state.searchQuery)}" placeholder="Search 256 dishes (e.g., Biryani, Daal, Oats, Chicken Tikka)...">
              </div>
            ` : ''}
            <div style="display:grid;gap:8px;max-height:300px;overflow-y:auto;">
              ${candidates.map((c, idx) => `
                <button type="button" class="manual-dish-item" style="width:100%;text-align:left;cursor:pointer;" data-ija-pick="${idx}">
                  <div>
                    <strong>${escapeHTML(c.label)}</strong>
                    <div class="form-hint">${escapeHTML(c.sub)}</div>
                  </div>
                  <span class="badge badge-mint">Select →</span>
                </button>
              `).join('') || `<div class="empty-state" style="padding:20px;"><p>No entries found in this source yet. Try Database Search or Custom Meal.</p></div>`}
            </div>
          `}
        ` : ''}

        <!-- STEP 2 -->
        ${state.step === 2 ? `
          <form id="ija-step2-form" class="form-grid">
            <div class="form-group form-group-full">
              <label class="form-label" for="ija-m-name">Meal Name *</label>
              <input id="ija-m-name" type="text" class="form-control" value="${escapeHTML(state.meal.name)}" required>
            </div>
            <div class="form-group">
              <label class="form-label" for="ija-m-cat">Meal Category</label>
              <select id="ija-m-cat" class="form-control">
                ${['Breakfast', 'Morning snack', 'Lunch', 'Evening snack', 'Dinner', 'Additional snacks'].map((c) => `<option value="${c}" ${state.meal.category === c ? 'selected' : ''}>${c}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="ija-m-portion">Portion Multiplier (0.5x – 3x)</label>
              <input id="ija-m-portion" type="number" step="0.25" min="0.25" max="4" class="form-control" value="${state.meal.portionMultiplier}">
            </div>
            <div class="form-group">
              <label class="form-label" for="ija-m-date">Meal Start Date</label>
              <input id="ija-m-date" type="date" class="form-control" value="${escapeHTML(state.meal.date)}" required>
            </div>
            <div class="form-group">
              <label class="form-label" for="ija-m-time">Meal Start Time *</label>
              <input id="ija-m-time" type="time" class="form-control" value="${escapeHTML(state.meal.startTime)}" required>
            </div>

            <div class="form-group"><label class="form-label" for="ija-m-carbs">Carbohydrates (g)</label><input id="ija-m-carbs" type="number" step="0.1" min="0" class="form-control" value="${state.meal.carbohydrates}"></div>
            <div class="form-group"><label class="form-label" for="ija-m-fibre">Dietary Fibre (g)</label><input id="ija-m-fibre" type="number" step="0.1" min="0" class="form-control" value="${state.meal.dietaryFibre}"></div>
            <div class="form-group"><label class="form-label" for="ija-m-sugar">Added Sugar (g)</label><input id="ija-m-sugar" type="number" step="0.1" min="0" class="form-control" value="${state.meal.addedSugar}"></div>
            <div class="form-group"><label class="form-label" for="ija-m-prot">Protein (g)</label><input id="ija-m-prot" type="number" step="0.1" min="0" class="form-control" value="${state.meal.protein}"></div>
            <div class="form-group"><label class="form-label" for="ija-m-fat">Total Fat (g)</label><input id="ija-m-fat" type="number" step="0.1" min="0" class="form-control" value="${state.meal.totalFat}"></div>
            <div class="form-group"><label class="form-label" for="ija-m-sod">Sodium (mg)</label><input id="ija-m-sod" type="number" step="1" min="0" class="form-control" value="${state.meal.sodium}"></div>

            <div class="form-group form-group-full" style="flex-direction:row;justify-content:space-between;margin-top:8px;">
              <button type="button" class="btn btn-secondary" id="ija-back-1">← Change Meal</button>
              <button type="submit" class="btn btn-primary">Next: Health Context &amp; Timer →</button>
            </div>
          </form>
        ` : ''}

        <!-- STEP 3 -->
        ${state.step === 3 ? `
          <form id="ija-step3-form" class="form-grid">
            <div class="form-group">
              <label class="form-label" for="ija-pre-g">Before-Meal Blood Glucose</label>
              <input id="ija-pre-g" type="number" step="0.1" min="1" max="800" class="form-control" value="${escapeHTML(state.beforeGlucoseVal)}" placeholder="Optional (e.g., 122)">
            </div>
            <div class="form-group">
              <label class="form-label" for="ija-pre-unit">Unit &amp; Time</label>
              <div style="display:flex;gap:8px;">
                <select id="ija-pre-unit" class="form-control" style="max-width:120px;">
                  <option value="mg/dL" ${state.beforeGlucoseUnit === 'mg/dL' ? 'selected' : ''}>mg/dL</option>
                  <option value="mmol/L" ${state.beforeGlucoseUnit === 'mmol/L' ? 'selected' : ''}>mmol/L</option>
                </select>
                <input id="ija-pre-time" type="time" class="form-control" value="${escapeHTML(state.beforeGlucoseTime)}">
              </div>
            </div>

            <div class="form-group form-group-full">
              <label class="form-label">Actual Medication / Insulin Taken for This Meal (Confirm Only If Taken)</label>
              <div style="display:grid;gap:8px;">
                ${meds.length ? meds.map((m) => {
                  const checked = state.takenMedIds.has(m.id);
                  return `
                    <label class="manual-dish-item" style="cursor:pointer;margin:0;justify-content:flex-start;">
                      <input type="checkbox" data-ija-med="${escapeHTML(m.id)}" ${checked ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--emerald);">
                      <div style="flex:1;">
                        <strong>${escapeHTML(m.name)}</strong> (${escapeHTML(m.treatmentType === 'Insulin' ? `${m.insulinUnits || m.amount} units` : (m.strength || m.amount))})
                        <span class="form-hint"> — ${escapeHTML(m.timing || m.frequency)}</span>
                      </div>
                    </label>
                  `;
                }).join('') : '<span class="form-hint">No prescribed medications saved yet.</span>'}
              </div>
              <span class="form-hint">We never automatically assume prescribed medications were taken.</span>
            </div>

            <div class="form-group">
              <label class="form-label" for="ija-act-note">Physical Activity Context (Optional)</label>
              <input id="ija-act-note" type="text" class="form-control" value="${escapeHTML(state.activityNote)}" placeholder="e.g., 20-min light walk planned">
            </div>
            <div class="form-group">
              <label class="form-label" for="ija-timer-plan">Post-Meal Glucose Check Timer</label>
              <select id="ija-timer-plan" class="form-control">
                <option value="120" ${state.timerOption === '120' ? 'selected' : ''}>2 Hours Post-Meal (Standard Plan Check)</option>
                <option value="60" ${state.timerOption === '60' ? 'selected' : ''}>1 Hour Post-Meal</option>
                <option value="90" ${state.timerOption === '90' ? 'selected' : ''}>90 Minutes Post-Meal</option>
                <option value="180" ${state.timerOption === '180' ? 'selected' : ''}>3 Hours Post-Meal</option>
                ${isDemo ? `<option value="demo15" ${state.timerOption === 'demo15' ? 'selected' : ''}>DEMO MODE: Accelerated 15-Sec Presentation Timer</option>` : ''}
                <option value="none" ${state.timerOption === 'none' ? 'selected' : ''}>Save Meal Diary Only (No Countdown)</option>
              </select>
            </div>

            <div class="form-group form-group-full">
              <div class="dish-remarks-box" style="padding:12px 14px;">
                <strong>Historical Context Preview (${liveComparable.totalPairedCount} Paired Meals):</strong>
                <div class="form-hint" style="margin-top:4px;">${escapeHTML(liveComparable.observationText)}</div>
              </div>
            </div>

            <div class="form-group form-group-full" style="flex-direction:row;justify-content:space-between;margin-top:6px;">
              <button type="button" class="btn btn-secondary" id="ija-back-2">← Back to Meal Details</button>
              <button type="submit" class="btn btn-primary">${iconSVG('check', 16)} Save Meal &amp; Start Monitoring</button>
            </div>
          </form>
        ` : ''}
      </div>
    `;

    backdrop.querySelector('#ija-close').addEventListener('click', () => backdrop.remove());

    // Step 1 events
    backdrop.querySelectorAll('[data-ija-src]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.sourceTab = btn.getAttribute('data-ija-src');
        render();
      });
    });
    const searchEl = backdrop.querySelector('#ija-search-box');
    if (searchEl) {
      searchEl.addEventListener('input', (e) => {
        state.searchQuery = e.target.value;
        render();
        const box = backdrop.querySelector('#ija-search-box');
        if (box) { box.focus(); box.setSelectionRange(box.value.length, box.value.length); }
      });
    }
    backdrop.querySelectorAll('[data-ija-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const picked = candidates[Number(btn.getAttribute('data-ija-pick'))];
        if (!picked) return;
        state.meal = { ...picked.draft };
        state.step = 2;
        render();
      });
    });
    backdrop.querySelector('#ija-custom-next')?.addEventListener('click', () => {
      const nameVal = backdrop.querySelector('#ija-custom-name').value.trim();
      if (!nameVal) { showToast('Enter a meal name first.', 'warning'); return; }
      state.meal.name = nameVal;
      state.step = 2;
      render();
    });

    // Step 2 events
    backdrop.querySelector('#ija-back-1')?.addEventListener('click', () => { state.step = 1; render(); });
    backdrop.querySelector('#ija-step2-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const numOrNull = (sel) => {
        const raw = backdrop.querySelector(sel).value;
        return raw === '' ? null : Number(raw);
      };
      state.meal.name = backdrop.querySelector('#ija-m-name').value.trim();
      state.meal.category = backdrop.querySelector('#ija-m-cat').value;
      state.meal.portionMultiplier = Number(backdrop.querySelector('#ija-m-portion').value) || 1;
      state.meal.date = backdrop.querySelector('#ija-m-date').value || todayStr;
      state.meal.startTime = backdrop.querySelector('#ija-m-time').value || nowHM;
      state.meal.carbohydrates = numOrNull('#ija-m-carbs');
      state.meal.dietaryFibre = numOrNull('#ija-m-fibre');
      state.meal.addedSugar = numOrNull('#ija-m-sugar');
      state.meal.protein = numOrNull('#ija-m-prot');
      state.meal.totalFat = numOrNull('#ija-m-fat');
      state.meal.sodium = numOrNull('#ija-m-sod');
      state.step = 3;
      render();
    });

    // Step 3 events
    backdrop.querySelector('#ija-back-2')?.addEventListener('click', () => { state.step = 2; render(); });
    backdrop.querySelectorAll('[data-ija-med]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const mid = cb.getAttribute('data-ija-med');
        if (cb.checked) state.takenMedIds.add(mid);
        else state.takenMedIds.delete(mid);
      });
    });

    backdrop.querySelector('#ija-step3-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const preVal = backdrop.querySelector('#ija-pre-g').value;
      const preUnit = backdrop.querySelector('#ija-pre-unit').value;
      const preTime = backdrop.querySelector('#ija-pre-time').value || state.meal.startTime;
      const actNote = backdrop.querySelector('#ija-act-note').value.trim();
      const timerPlan = backdrop.querySelector('#ija-timer-plan').value;

      const preMgDl = preVal ? convertGlucoseReading(preVal, preUnit, 'mg/dL') : null;
      if (preVal && preMgDl === null) {
        showToast('Enter a valid positive before-meal glucose reading.', 'error');
        return;
      }

      // 1. Save Meal Diary entry
      const mealId = `diary-${Date.now()}`;
      const diaryEntry = {
        id: mealId,
        date: state.meal.date,
        time: state.meal.startTime,
        category: state.meal.category,
        foodId: state.meal.foodId,
        name: state.meal.name,
        multiplier: state.meal.portionMultiplier,
        quantity: state.meal.quantity || 1,
        pricePKR: state.meal.pricePKR,
        calories: state.meal.calories === '' ? null : Number(state.meal.calories),
        protein: state.meal.protein === '' ? null : Number(state.meal.protein),
        carbohydrates: state.meal.carbohydrates === '' ? null : Number(state.meal.carbohydrates),
        dietaryFibre: state.meal.dietaryFibre === '' ? null : Number(state.meal.dietaryFibre),
        totalSugar: state.meal.totalSugar === '' ? null : Number(state.meal.totalSugar),
        addedSugar: state.meal.addedSugar === '' ? null : Number(state.meal.addedSugar),
        sodium: state.meal.sodium === '' ? null : Number(state.meal.sodium),
        totalFat: state.meal.totalFat === '' ? null : Number(state.meal.totalFat),
        saturatedFat: state.meal.saturatedFat === '' ? null : Number(state.meal.saturatedFat),
        incompleteFields: [],
        hiddenSugarStatus: state.meal.addedSugar > 0 ? 'Reported added sugar' : 'Meal logged',
        source: isDemo ? 'Demo I Just Ate Flow' : 'Understand My Meal Response',
        notes: actNote || 'Logged via I Just Ate'
      };
      saveMealDiary([diaryEntry, ...(getMealDiary() || [])]);

      // 2. Save Before-Meal Glucose if entered
      if (preMgDl !== null) {
        saveHealthLogs([{
          id: `gluc-pre-${Date.now()}`,
          type: 'glucose',
          value: String(preVal),
          unit: preUnit,
          measurementUnit: preUnit,
          timingContext: 'Before meal',
          mealId,
          context: `Before ${state.meal.name}${isDemo ? ' (Demo)' : ''}`,
          recordedAt: `${state.meal.date} ${preTime}`
        }, ...(getHealthLogs() || [])]);
      }

      // 3. Log confirmed medications ONLY if user explicitly checked them
      const loggedMedLabels = [];
      state.takenMedIds.forEach((mid) => {
        const medObj = meds.find((x) => x.id === mid);
        if (!medObj) return;
        recordMedicationEvent({
          medId: mid,
          med: medObj,
          status: 'taken',
          timeSlot: 'meal',
          mealId,
          actualTime: state.meal.startTime,
          dateStr: state.meal.date
        });
        loggedMedLabels.push(`${medObj.name}${medObj.strength ? ` ${medObj.strength}` : ''}`);
      });

      // 4. Create persistent Post-Meal Countdown Timer if chosen
      if (timerPlan !== 'none') {
        const isAcceleratedDemo = timerPlan === 'demo15';
        const parsedStart = new Date(`${state.meal.date}T${state.meal.startTime}:00`).getTime();
        const mealStartMs = isAcceleratedDemo || !Number.isFinite(parsedStart) ? Date.now() : parsedStart;
        const durationMs = isAcceleratedDemo ? 15000 : (Number(timerPlan) || 120) * 60000;

        const timerRecord = {
          id: `pmt-${Date.now()}`,
          isDemo,
          isAcceleratedDemo,
          status: 'active',
          mealDiaryId: mealId,
          mealName: state.meal.name,
          foodId: state.meal.foodId,
          mealStartMs,
          intervalMinutes: isAcceleratedDemo ? 120 : (Number(timerPlan) || 120),
          targetCheckMs: mealStartMs + durationMs,
          beforeGlucoseMgDl: preMgDl,
          beforeGlucoseRaw: preVal ? Number(preVal) : null,
          beforeGlucoseUnit: preUnit,
          medicationTakenNote: loggedMedLabels.length ? loggedMedLabels.join(', ') : 'No medication logged',
          activityNote: actNote || 'None logged',
          calories: diaryEntry.calories,
          carbohydrates: diaryEntry.carbohydrates,
          dietaryFibre: diaryEntry.dietaryFibre,
          addedSugar: diaryEntry.addedSugar,
          protein: diaryEntry.protein,
          totalFat: diaryEntry.totalFat,
          sodium: diaryEntry.sodium,
          portionMultiplier: state.meal.portionMultiplier,
          pricePKR: diaryEntry.pricePKR,
          notified: false,
          completedAt: null
        };
        savePostMealTimers([timerRecord, ...(getPostMealTimers() || [])]);
      }

      backdrop.remove();
      showToast(
        timerPlan === 'none'
          ? `Logged "${state.meal.name}" to Meal Diary.`
          : (timerPlan === 'demo15'
            ? 'DEMO MODE: 15-second accelerated monitoring countdown started!'
            : 'Saved meal & started persistent post-meal monitoring countdown!'),
        'success'
      );
      if (typeof onComplete === 'function') onComplete(diaryEntry);
    });
  }

  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) backdrop.remove(); });
  document.body.appendChild(backdrop);
  render();
}
