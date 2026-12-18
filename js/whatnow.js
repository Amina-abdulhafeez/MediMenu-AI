/**
 * MediMenu AI — "WHAT SHOULD I DO NOW?" Actionable Diabetes & Cardiac Assistant (js/whatnow.js)
 *
 * Strictly Educational & Patient-Empowering Boundaries:
 *  - Displays patient's verbatim clinician care instructions & correction plan untouched.
 *  - Never independently calculates extra insulin units, additional tablets, or corrective exercise.
 *  - Never interprets a reading or meal as altering prescribed medication.
 *  - Evaluates serious symptoms & critical readings FIRST and never delays emergency care behind timers.
 */

import { summarizeDiaryRange } from './diary.js';
import { computeBpStats, computeGlucoseStats } from './healthtracker.js';
import {
  computeCountdownState,
  convertGlucoseReading,
  findComparableHistoricalMeals,
  openIJustAteModal,
  openPostMealEntryAndResultModal,
  renderCountdownWidgetHTML,
  wireCountdownWidgets
} from './mealresponse.js';
import { getNextMedicationSummary, normalizeMedication, recordMedicationEvent } from './medications.js';
import {
  getActivityLogs,
  getHealthLogs,
  getIsDemoMode,
  getMealDiary,
  getMedDoseLogs,
  getMedications,
  getPostMealTimers,
  getReminders,
  saveHealthLogs,
  savePostMealTimers,
  saveReminders,
  updateProfileCarePlan
} from './storage.js';
import { detectHiddenSugars } from './sugardetector.js';
import { escapeHTML, iconSVG, showToast } from './utils.js';

let whatNowLearningChart = null;
let whatNowBpChart = null;

export const SYMPTOM_OPTIONS = [
  { id: 'none', label: 'No unusual symptoms right now', urgent: false },
  { id: 'hypo_mild', label: 'Shakiness, sweating, trembling, or sudden hunger', urgent: false, category: 'low_glucose' },
  { id: 'hyper_mild', label: 'Increased thirst or frequent urination', urgent: false, category: 'high_glucose' },
  { id: 'neuro_confusion', label: 'Severe confusion, dizziness, or difficulty staying awake', urgent: true },
  { id: 'dka_signs', label: 'Nausea, vomiting, stomach pain, rapid breathing, or fruity breath', urgent: true },
  { id: 'cardiac_pain', label: 'Chest pain, chest tightness/pressure, or shortness of breath', urgent: true },
  { id: 'stroke_signs', label: 'Face drooping, arm weakness/numbness, slurred speech, or sudden severe vision loss', urgent: true }
];

const uiState = {
  mode: null, // 'glucose' | 'bp'
  intakeOpen: false,
  selectedSymptoms: new Set(['none']),
  draftGlucoseVal: '',
  draftGlucoseUnit: 'mg/dL',
  draftBeforeGlucoseVal: '',
  draftMealName: '',
  draftFoodId: '',
  draftPortion: 1,
  draftMealStartTime: '',
  draftLastInsulinTime: '',
  draftActivityPref: '',
  draftSys: '',
  draftDia: '',
  draftPulse: ''
};

/**
 * Evaluates symptoms and measured readings purely against CDC/ADA/AHA urgent-attention thresholds.
 * Urgent guidance NEVER triggers medication changes and ALWAYS instructs user not to wait on timers.
 */
export function evaluateClinicalSafetyTriage({
  symptomIds = [],
  currentGlucoseMgDl = null,
  systolic = null,
  diastolic = null,
  carePlan = null
} = {}) {
  const symptoms = Array.isArray(symptomIds) ? symptomIds : [...symptomIds];
  const urgentSymptoms = SYMPTOM_OPTIONS.filter((s) => s.urgent && symptoms.includes(s.id));

  const g = Number(currentGlucoseMgDl);
  const sys = Number(systolic);
  const dia = Number(diastolic);

  const severeHypo = Number.isFinite(g) && g > 0 && g < 54;
  const mildHypo = Number.isFinite(g) && g >= 54 && g < 70;
  const severeHyper = Number.isFinite(g) && g >= 300;
  const elevatedHyper = Number.isFinite(g) && g >= 250 && g < 300;
  const hypertensiveCrisis = (Number.isFinite(sys) && sys >= 180) || (Number.isFinite(dia) && dia >= 120);
  const lowBpSymptom = (Number.isFinite(sys) && sys > 0 && sys < 90) && symptoms.some((s) => s !== 'none');

  const isEmergency = urgentSymptoms.length > 0 || severeHypo || severeHyper || hypertensiveCrisis || lowBpSymptom;
  const clinicLabel = carePlan?.clinicianName
    ? `${carePlan.clinicianName}${carePlan.clinicianPhone ? ` (${carePlan.clinicianPhone})` : ''}`
    : 'your healthcare professional or local emergency services';

  if (isEmergency) {
    const reasons = [];
    urgentSymptoms.forEach((s) => reasons.push(s.label));
    if (severeHypo) reasons.push(`Very low glucose reading (${g} mg/dL, below 54 mg/dL — ADA Level 2 hypoglycemia threshold)`);
    if (severeHyper) reasons.push(`Very elevated glucose reading (${g} mg/dL, ≥ 300 mg/dL — ADA severe hyperglycemia threshold)`);
    if (hypertensiveCrisis) reasons.push(`Markedly elevated blood pressure (${sys || '?'}/${dia || '?'} mmHg, ≥ 180/120 mmHg — AHA hypertensive crisis threshold)`);
    if (lowBpSymptom) reasons.push(`Low systolic blood pressure (${sys} mmHg) with active symptoms`);

    return {
      urgent: true,
      level: 'emergency',
      headline: 'Seek Urgent Medical Attention Now',
      reasons,
      actionMessage: `Contact emergency medical services immediately (e.g., 1122 in Pakistan or 911) or reach ${clinicLabel}.`,
      noDelayNotice: 'CRITICAL SAFETY RULE: Never delay emergency medical evaluation waiting on a two-hour countdown timer, physical activity session, or meal check.'
    };
  }

  if (mildHypo || symptoms.includes('hypo_mild')) {
    return {
      urgent: false,
      level: 'low_caution',
      headline: 'Below-Target Glucose Caution (54–69 mg/dL or Hypoglycemia Symptoms)',
      reasons: [
        mildHypo ? `Measured glucose is ${g} mg/dL (below 70 mg/dL).` : 'Shakiness/sweating symptoms selected.'
      ],
      actionMessage: carePlan?.correctionPlanVerbatim
        ? 'Review your clinician-provided care plan & hypoglycemia instructions saved verbatim below, or contact your healthcare professional.'
        : 'Follow your written clinician hypoglycemia plan right away and contact your healthcare team if readings remain below target or symptoms worsen.',
      noDelayNotice: 'Do not wait on a two-hour post-meal timer or start vigorous exercise when experiencing low blood glucose or hypoglycemia symptoms.'
    };
  }

  if (elevatedHyper) {
    return {
      urgent: false,
      level: 'high_caution',
      headline: 'Elevated Glucose Observation (≥ 250 mg/dL)',
      reasons: [`Recorded reading is ${g} mg/dL.`],
      actionMessage: carePlan?.correctionPlanVerbatim
        ? 'Review your verbatim clinician-provided care instructions below or contact your healthcare professional. Monitor closely for nausea, vomiting, abdominal pain, or rapid breathing.'
        : 'Contact your healthcare professional according to your diabetes action plan. Never adjust insulin units or tablets independently based on this tool.',
      noDelayNotice: 'If nausea, vomiting, confusion, or fruity breath occur, seek urgent emergency care immediately.'
    };
  }

  return {
    urgent: false,
    level: 'routine',
    headline: 'Routine Monitoring & Self-Management Support',
    reasons: [],
    actionMessage: 'Review your recorded metrics, consumed meal nutrition, actual medication log, verbatim clinician care plan, and two-hour follow-up schedule below.',
    noDelayNotice: ''
  };
}

/**
 * Requirement 5: Personalized AI Learning Engine (KNN + Statistical Pattern Analysis).
 * Analyzes previously recorded meals, portions, activity logs, and paired glucose readings.
 */
export function analyzeComprehensiveGlucosePatterns(healthLogs = [], mealDiary = [], activities = []) {
  const gLogs = (healthLogs || [])
    .filter((l) => l.type === 'glucose' && l.mealId && Number.isFinite(Number(l.value)) && Number(l.value) > 0)
    .map((l) => {
      const unit = l.measurementUnit || (l.unit === 'mmol/L' ? 'mmol/L' : 'mg/dL');
      return { ...l, mgdl: convertGlucoseReading(l.value, unit, 'mg/dL') };
    });

  const paired = [];
  (mealDiary || []).forEach((meal) => {
    const pre = gLogs.find((g) => g.mealId === meal.id && (g.timingContext === 'Before meal' || g.timingContext === 'Fasting'));
    const post = gLogs.find((g) => g.mealId === meal.id && g.timingContext === 'After meal');
    if (!pre || !post) return;

    const deltaMgDl = Number((post.mgdl - pre.mgdl).toFixed(1));
    const hasActivity = (activities || []).some((a) => a.date === meal.date);
    paired.push({
      mealId: meal.id,
      foodId: meal.foodId || null,
      mealName: meal.name,
      date: meal.date,
      time: meal.time || '',
      carbs: meal.carbohydrates ?? null,
      fibre: meal.dietaryFibre ?? null,
      portion: Number(meal.multiplier || 1) * Number(meal.quantity || 1),
      preMgDl: pre.mgdl,
      postMgDl: post.mgdl,
      deltaMgDl,
      hasActivity
    });
  });

  if (paired.length < 2) {
    return {
      sufficient: false,
      totalObservations: paired.length,
      largerChangeMeals: [],
      smallerChangeMeals: [],
      portionPatternText: 'Log at least 2 meals with paired before & after readings to compare portion-size patterns.',
      activityPatternText: 'Log physical activity sessions alongside meal-response days to observe activity context patterns.',
      meanDelta: null,
      stdDev: null,
      trendDirection: 'Insufficient observations',
      pairedSorted: paired,
      uncertaintyNote: `Only ${paired.length} paired observation recorded so far. Results reflect personal historical logs only and carry high uncertainty with small samples.`
    };
  }

  const byDeltaDesc = [...paired].sort((a, b) => b.deltaMgDl - a.deltaMgDl);
  const byDeltaAsc = [...paired].sort((a, b) => a.deltaMgDl - b.deltaMgDl);
  const deltas = paired.map((p) => p.deltaMgDl);
  const mean = Number((deltas.reduce((a, b) => a + b, 0) / deltas.length).toFixed(1));
  const sd = Number(Math.sqrt(deltas.reduce((s, d) => s + (d - mean) ** 2, 0) / deltas.length).toFixed(1));

  // Portion-size pattern
  const largerPortionOrCarb = paired.filter((p) => p.portion >= 1.5 || (p.carbs !== null && p.carbs >= 65));
  const standardOrLighter = paired.filter((p) => !largerPortionOrCarb.includes(p));
  let portionPatternText = `Observed meals had average portion ${Number((paired.reduce((s, p) => s + p.portion, 0) / paired.length).toFixed(1))}x (mean Δ ${mean >= 0 ? '+' : ''}${mean} mg/dL).`;
  if (largerPortionOrCarb.length && standardOrLighter.length) {
    const avgBig = largerPortionOrCarb.reduce((s, x) => s + x.deltaMgDl, 0) / largerPortionOrCarb.length;
    const avgSmall = standardOrLighter.reduce((s, x) => s + x.deltaMgDl, 0) / standardOrLighter.length;
    portionPatternText = `Higher-carb / larger-portion meals (${largerPortionOrCarb.length} obs) averaged ${avgBig >= 0 ? '+' : ''}${avgBig.toFixed(1)} mg/dL vs. balanced/moderate meals (${standardOrLighter.length} obs) averaging ${avgSmall >= 0 ? '+' : ''}${avgSmall.toFixed(1)} mg/dL.`;
  }

  // Recorded physical activity pattern
  const withAct = paired.filter((p) => p.hasActivity);
  const withoutAct = paired.filter((p) => !p.hasActivity);
  let activityPatternText = 'No activity-day pairings recorded alongside paired meals yet.';
  if (withAct.length && withoutAct.length) {
    const avgWith = withAct.reduce((s, x) => s + x.deltaMgDl, 0) / withAct.length;
    const avgWithout = withoutAct.reduce((s, x) => s + x.deltaMgDl, 0) / withoutAct.length;
    activityPatternText = `Meals on days with recorded activity (${withAct.length} obs) averaged ${avgWith >= 0 ? '+' : ''}${avgWith.toFixed(1)} mg/dL vs. non-activity days (${withoutAct.length} obs) averaging ${avgWithout >= 0 ? '+' : ''}${avgWithout.toFixed(1)} mg/dL.`;
  } else if (withAct.length) {
    const avgWith = withAct.reduce((s, x) => s + x.deltaMgDl, 0) / withAct.length;
    activityPatternText = `All ${withAct.length} paired meal(s) occurred on active days (avg Δ ${avgWith >= 0 ? '+' : ''}${avgWith.toFixed(1)} mg/dL).`;
  }

  // Chronological trend
  const chrono = [...paired].sort((a, b) => a.date.localeCompare(b.date));
  const half = Math.max(1, Math.floor(chrono.length / 2));
  const earlyAvg = chrono.slice(0, half).reduce((s, x) => s + x.deltaMgDl, 0) / half;
  const recentAvg = chrono.slice(half).reduce((s, x) => s + x.deltaMgDl, 0) / Math.max(1, chrono.length - half);
  const trendDiff = recentAvg - earlyAvg;
  const trendDirection = chrono.length >= 3
    ? (trendDiff <= -8 ? 'Recent meal changes trending smaller' : (trendDiff >= 8 ? 'Recent meal changes trending larger' : 'Observed post-meal changes stable'))
    : 'Baseline history forming';

  return {
    sufficient: true,
    totalObservations: paired.length,
    largerChangeMeals: byDeltaDesc.slice(0, 3),
    smallerChangeMeals: byDeltaAsc.slice(0, 3),
    portionPatternText,
    activityPatternText,
    meanDelta: mean,
    stdDev: sd,
    trendDirection,
    pairedSorted: chrono,
    uncertaintyNote: `Based on ${paired.length} paired historical observation(s) (spread ±${sd} mg/dL). Individual responses vary with stress, sleep, hydration, illness, and medication timing; observations describe history only and do not predict future readings.`
  };
}

function openEditVerbatimCareModal({ profile, onSaved }) {
  const cp = profile?.verbatimCarePlan || {};
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.style.zIndex = '9950';
  backdrop.innerHTML = `
    <div class="modal-sheet" style="max-width:640px;padding:24px;">
      <div class="modal-head" style="padding:0 0 12px;border-bottom:1px solid var(--border);margin-bottom:16px;">
        <div>
          <span class="badge badge-mint">${iconSVG('clipboard', 13)} Clinician Instructions</span>
          <h3 style="margin:6px 0 0;">Saved Verbatim Care &amp; Correction Plan</h3>
        </div>
        <button type="button" class="btn-icon" id="wn-care-close" aria-label="Close">${iconSVG('x', 18)}</button>
      </div>
      <form id="wn-care-form" style="display:grid;gap:12px;">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
          <div>
            <label class="form-label" for="wn-c-doc">Healthcare Professional Name</label>
            <input id="wn-c-doc" type="text" class="form-control" value="${escapeHTML(cp.clinicianName || '')}" placeholder="e.g., Dr. S. Ahmed">
          </div>
          <div>
            <label class="form-label" for="wn-c-phone">Clinic / Contact Number</label>
            <input id="wn-c-phone" type="text" class="form-control" value="${escapeHTML(cp.clinicianPhone || '')}" placeholder="Optional phone">
          </div>
        </div>
        <div>
          <label class="form-label" for="wn-c-corr">Diabetes Care &amp; Correction Plan (Saved Verbatim)</label>
          <textarea id="wn-c-corr" rows="3" class="form-control" placeholder="Paste your clinician-provided instructions verbatim">${escapeHTML(cp.correctionPlanVerbatim || '')}</textarea>
        </div>
        <div>
          <label class="form-label" for="wn-c-bp">Cardiac / Blood Pressure Care Instructions (Saved Verbatim)</label>
          <textarea id="wn-c-bp" rows="3" class="form-control" placeholder="Paste your doctor's blood pressure monitoring & follow-up instructions verbatim">${escapeHTML(cp.bpCarePlanVerbatim || '')}</textarea>
        </div>
        <p class="form-hint" style="margin:0;">MediMenu AI stores and displays these instructions verbatim without interpreting or altering your clinician's plan.</p>
        <div style="display:flex;justify-content:flex-end;gap:8px;">
          <button type="button" class="btn btn-secondary btn-sm" id="wn-care-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary btn-sm">${iconSVG('check', 15)} Save Verbatim Care Plan</button>
        </div>
      </form>
    </div>
  `;
  backdrop.querySelector('#wn-care-close').addEventListener('click', () => backdrop.remove());
  backdrop.querySelector('#wn-care-cancel').addEventListener('click', () => backdrop.remove());
  backdrop.querySelector('#wn-care-form').addEventListener('submit', (e) => {
    e.preventDefault();
    updateProfileCarePlan({
      verbatimCarePlan: {
        clinicianName: backdrop.querySelector('#wn-c-doc').value.trim(),
        clinicianPhone: backdrop.querySelector('#wn-c-phone').value.trim(),
        correctionPlanVerbatim: backdrop.querySelector('#wn-c-corr').value.trim(),
        bpCarePlanVerbatim: backdrop.querySelector('#wn-c-bp').value.trim()
      }
    });
    backdrop.remove();
    showToast('Saved clinician care instructions verbatim!', 'success');
    if (typeof onSaved === 'function') onSaved();
  });
  document.body.appendChild(backdrop);
}

/**
 * Renders the prominent "WHAT SHOULD I DO NOW?" Dashboard Assistant directly on Dashboard
 * (or standalone container) with Interactive Assessment, 8 Action Cards, Circular Two-Hour Timer,
 * Blood Pressure Assistant, and Personalized AI Learning Charts.
 */
export function renderWhatShouldIDoNowSection(container, {
  profile,
  foods = [],
  onNavigate,
  onExportPdf = null,
  onRefreshDashboard = null
}) {
  const condition = profile?.condition || 'both';
  if (condition === 'wellness') return; // General Wellness preserves nutrition-first workspace

  if (!uiState.mode || (condition === 'diabetes' && uiState.mode === 'bp') || (condition === 'heart' && uiState.mode === 'glucose')) {
    uiState.mode = condition === 'heart' ? 'bp' : 'glucose';
  }

  const isDemo = getIsDemoMode() || Boolean(profile?.isDemo);
  const logs = getHealthLogs() || [];
  const diary = getMealDiary() || [];
  const meds = (getMedications() || []).map(normalizeMedication);
  const doseLogs = getMedDoseLogs() || [];
  const activities = getActivityLogs() || [];
  const timers = getPostMealTimers() || [];
  const activeTimers = timers.filter((t) => t.status === 'active');
  const todayStr = new Date().toISOString().slice(0, 10);
  const todayDiary = summarizeDiaryRange(diary, todayStr, todayStr);

  const gStats = computeGlucoseStats(logs, 'mg/dL');
  const bpStats = computeBpStats(logs);
  const medSummary = getNextMedicationSummary(meds, doseLogs);
  const learning = analyzeComprehensiveGlucosePatterns(logs, diary, activities);

  // Determine active context values (live intake draft or latest saved observation)
  const effectiveGlucoseMgDl = uiState.draftGlucoseVal
    ? convertGlucoseReading(uiState.draftGlucoseVal, uiState.draftGlucoseUnit, 'mg/dL')
    : (gStats.latest ? gStats.latest.mgdl : null);
  const effectiveSys = uiState.draftSys ? Number(uiState.draftSys) : (bpStats.latest ? bpStats.latest.sys : null);
  const effectiveDia = uiState.draftDia ? Number(uiState.draftDia) : (bpStats.latest ? bpStats.latest.dia : null);

  const triage = evaluateClinicalSafetyTriage({
    symptomIds: [...uiState.selectedSymptoms],
    currentGlucoseMgDl: uiState.mode === 'glucose' ? effectiveGlucoseMgDl : null,
    systolic: uiState.mode === 'bp' ? effectiveSys : (bpStats.latest?.sys || null),
    diastolic: uiState.mode === 'bp' ? effectiveDia : (bpStats.latest?.dia || null),
    carePlan: profile?.verbatimCarePlan
  });

  const latestMeal = diary.find((m) => m.date === todayStr) || diary[0] || null;
  const activeMealName = uiState.draftMealName || latestMeal?.name || 'No recent meal logged';
  const matchedMealFood = foods.find((f) => f.id === (uiState.draftFoodId || latestMeal?.foodId)) || null;
  const knnComparable = findComparableHistoricalMeals(
    {
      foodId: matchedMealFood?.id || latestMeal?.foodId || null,
      mealName: activeMealName,
      carbohydrates: latestMeal?.carbohydrates ?? matchedMealFood?.nutrients?.carbohydrates ?? 45,
      dietaryFibre: latestMeal?.dietaryFibre ?? matchedMealFood?.nutrients?.dietaryFibre ?? 4,
      protein: latestMeal?.protein ?? matchedMealFood?.nutrients?.protein ?? 20,
      totalFat: latestMeal?.totalFat ?? matchedMealFood?.nutrients?.totalFat ?? 12,
      portionMultiplier: Number(uiState.draftPortion) || latestMeal?.multiplier || 1,
      beforeGlucoseMgDl: Number(uiState.draftBeforeGlucoseVal) || gStats.latest?.mgdl || 120,
      intervalMinutes: 120
    },
    logs,
    diary,
    activities,
    3
  );

  const gTargets = profile?.glucoseTargets || {};
  const targetRangeText = (gTargets.fastingMin || gTargets.fastingMax || gTargets.postMealMax)
    ? `Fasting ${gTargets.fastingMin || '--'}–${gTargets.fastingMax || '--'} | Post-meal ≤ ${gTargets.postMealMax || '--'} mg/dL`
    : 'No personal glucose targets configured yet (configure in Profile)';
  const bpTargets = profile?.bpTargets || {};
  const bpTargetText = (bpTargets.systolicMax && bpTargets.diastolicMax)
    ? `Clinician BP Target: < ${bpTargets.systolicMax}/${bpTargets.diastolicMax} mmHg`
    : 'AHA Normal Reference: < 120/80 mmHg (configure personal target in Profile)';

  const weeklyActMin = activities.filter((a) => {
    const w = new Date(); w.setDate(w.getDate() - 6);
    return a.date >= w.toISOString().slice(0, 10);
  }).reduce((s, a) => s + (Number(a.durationMin) || 0), 0);
  const dailyActGoal = Number(profile?.dailyActivityGoalMin || 30);

  const activeCountdown = activeTimers[0] || null;
  const cdState = activeCountdown ? computeCountdownState(activeCountdown) : null;
  const carePlan = profile?.verbatimCarePlan || {};
  const careTextDisplay = uiState.mode === 'bp'
    ? (carePlan.bpCarePlanVerbatim || carePlan.correctionPlanVerbatim || '')
    : (carePlan.correctionPlanVerbatim || carePlan.bpCarePlanVerbatim || '');

  const hsMeal = matchedMealFood ? detectHiddenSugars(matchedMealFood, 1) : null;
  const insulinTimeDisplay = uiState.draftLastInsulinTime || medSummary.lastInsulinLog?.loggedAt || 'Not recorded';

  // Build 8 Personalized Actionable Cards (adapts headlines cleanly to diabetes / heart / both)
  const actionCards = [
    {
      id: 'wn-card-review-glucose',
      title: uiState.mode === 'bp' ? 'Review Blood Pressure' : 'Review My Glucose',
      icon: uiState.mode === 'bp' ? 'heart' : 'droplet',
      badge: uiState.mode === 'bp'
        ? (effectiveSys ? `${effectiveSys}/${effectiveDia} mmHg` : 'No reading')
        : (effectiveGlucoseMgDl ? `${effectiveGlucoseMgDl} mg/dL` : 'No reading'),
      desc: uiState.mode === 'bp'
        ? `${bpTargetText}. Prev avg: ${bpStats.weeklyAvg ? `${bpStats.weeklyAvg.sys}/${bpStats.weeklyAvg.dia}` : 'N/A'}.`
        : `${targetRangeText}. Before meal: ${uiState.draftBeforeGlucoseVal || (gStats.latest?.timingContext === 'Before meal' ? gStats.latest.mgdl : '--')} mg/dL.`,
      cta: uiState.mode === 'bp' ? 'Open BP Log →' : 'Open Glucose Log →',
      nav: uiState.mode === 'bp' ? 'companion:bp' : 'companion:glucose'
    },
    {
      id: 'wn-card-understand-meal',
      title: 'Understand My Meal',
      icon: 'utensils',
      badge: uiState.mode === 'bp' ? `${Math.round(todayDiary.totals.sodium)} mg Na today` : `${latestMeal?.carbohydrates ?? matchedMealFood?.nutrients?.carbohydrates ?? '--'} g carbs`,
      desc: `${activeMealName.slice(0, 42)} (${Number(uiState.draftPortion) || 1}x). ${uiState.mode === 'bp' ? `Today diary total sodium: ${Math.round(todayDiary.totals.sodium)} mg.` : (hsMeal ? `Sugar check: ${hsMeal.titleLabel}. ` : '') + (knnComparable.sufficient ? `Prior similar meals avg Δ ${knnComparable.avgDelta >= 0 ? '+' : ''}${knnComparable.avgDelta} mg/dL.` : '')}`,
      cta: 'Open I Just Ate / Meal Analysis →',
      action: 'open_ija'
    },
    {
      id: 'wn-card-med-history',
      title: 'Review My Medication History',
      icon: 'clock',
      badge: medSummary.lastLog ? `Last: ${medSummary.lastMedName?.slice(0, 18)}` : 'No dose logged',
      desc: `Last insulin/dose time: ${insulinTimeDisplay}. Next reminder: ${medSummary.nextScheduled ? `${medSummary.nextScheduled.name} @ ${medSummary.nextScheduled.reminderTime}` : 'None set'}.`,
      cta: 'Edit Meds & Dose History →',
      nav: 'companion:meds'
    },
    {
      id: 'wn-card-care-plan',
      title: 'View My Prescribed Care Plan',
      icon: 'clipboard',
      badge: careTextDisplay ? 'Verbatim Saved' : 'Add Clinician Plan',
      desc: careTextDisplay
        ? `"${careTextDisplay.slice(0, 96)}${careTextDisplay.length > 96 ? '...' : ''}"`
        : 'Save your existing clinician-provided instructions and correction plan verbatim without AI alteration.',
      cta: careTextDisplay ? 'Read / Edit Verbatim Plan →' : 'Add Verbatim Plan →',
      action: 'edit_care'
    },
    {
      id: 'wn-card-activity',
      title: 'Open My Approved Activity Plan',
      icon: 'activity',
      badge: `${weeklyActMin}/${dailyActGoal * 7} min week`,
      desc: `Preferred activity: ${profile?.activityPreference || 'Walking'}. Educational routine tracker only—never calculated as corrective treatment for abnormal readings.`,
      cta: 'Open Activity Timer →',
      nav: 'companion:activity'
    },
    {
      id: 'wn-card-schedule-check',
      title: uiState.mode === 'bp' ? 'Schedule Follow-Up BP Check' : 'Schedule My Next Glucose Check',
      icon: 'bell',
      badge: cdState ? cdState.formattedRemaining : '2-Hr Configurable',
      desc: cdState
        ? `Active timer ends at ${cdState.targetCheckLabel} (${activeCountdown.isAcceleratedDemo ? '15s Demo' : `${activeCountdown.intervalMinutes}m plan`}).`
        : 'Configure a 2-hour post-meal check (anchored to meal start) or morning/evening BP follow-up reminder.',
      cta: uiState.mode === 'bp' ? 'Set BP Reminder →' : (cdState ? 'Scroll to Timer ↓' : 'Start 2-Hr Check →'),
      action: uiState.mode === 'bp' ? 'schedule_bp_rem' : (cdState ? 'focus_timer' : 'start_2hr_check')
    },
    {
      id: 'wn-card-record-followup',
      title: 'Record Follow-Up Reading',
      icon: 'trendingUp',
      badge: activeCountdown ? 'Pair to Meal' : 'Log Measurement',
      desc: uiState.mode === 'bp'
        ? 'Enter your follow-up or second seated blood pressure reading after 1 minute of quiet rest.'
        : 'Record actual measured post-meal glucose to calculate your observed change and feed personalized learning.',
      cta: uiState.mode === 'bp' ? 'Log BP Reading →' : 'Record Post-Meal Reading →',
      action: uiState.mode === 'bp' ? 'nav_bp' : 'record_followup_gluc'
    },
    {
      id: 'wn-card-contact-pro',
      title: 'Contact Healthcare Professional',
      icon: 'phone',
      badge: carePlan.clinicianPhone || 'Clinical Summary',
      desc: `${carePlan.clinicianName ? `Clinician: ${carePlan.clinicianName}. ` : ''}Export a complete PDF health summary or seek immediate urgent care for warning signs.`,
      cta: 'Export PDF Summary →',
      action: 'export_pdf'
    }
  ];

  container.innerHTML = `
    <section class="whatnow-section card" aria-label="What Should I Do Now Assistant">
      <div class="whatnow-top-bar">
        <div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:6px;">
            <span class="badge badge-mint">${iconSVG('sparkles', 13)} Personalized Monitoring Assistant</span>
            ${isDemo ? `<span class="badge badge-amber">DEMO MODE • Educational Walkthrough</span>` : ''}
          </div>
          <h2 style="margin:0;font-size:1.55rem;">What Should I Do Now?</h2>
          <p class="form-hint" style="margin:4px 0 0;">
            Actionable post-meal glucose &amp; cardiac guidance anchored to your recorded readings and verbatim clinician plan—never prescribes or alters doses.
          </p>
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          ${condition === 'both' ? `
            <div class="segmented-control" role="tablist" aria-label="Assistant Mode">
              <button type="button" class="seg-btn ${uiState.mode === 'glucose' ? 'active' : ''}" data-wn-mode="glucose">Post-Meal / Diabetes</button>
              <button type="button" class="seg-btn ${uiState.mode === 'bp' ? 'active' : ''}" data-wn-mode="bp">Blood Pressure / Cardiac</button>
            </div>
          ` : ''}
          <button type="button" class="btn btn-soft btn-sm" id="wn-toggle-intake-btn">
            ${iconSVG('edit', 14)} ${uiState.intakeOpen ? 'Hide Check-In Inputs' : 'Update Current Check-In'}
          </button>
        </div>
      </div>

      <!-- STEP A: SAFETY-FIRST TRIAGE BANNER (Always evaluated BEFORE timers or routine cards) -->
      <div class="${triage.urgent ? 'emergency-box' : (triage.level === 'routine' ? 'dish-remarks-box' : 'medical-disclaimer')}" style="margin-bottom:18px;">
        <div style="display:flex;align-items:flex-start;gap:12px;">
          <span style="flex-shrink:0;margin-top:2px;">${iconSVG(triage.urgent || triage.level !== 'routine' ? 'alert' : 'shield', 20)}</span>
          <div style="flex:1;">
            <strong style="font-size:1rem;display:block;">${escapeHTML(triage.headline)}</strong>
            ${triage.reasons.length ? `<ul style="margin:6px 0 6px 18px;padding:0;font-size:0.88rem;">${triage.reasons.map((r) => `<li>${escapeHTML(r)}</li>`).join('')}</ul>` : ''}
            <div style="font-size:0.9rem;margin-top:4px;">${escapeHTML(triage.actionMessage)}</div>
            ${triage.noDelayNotice ? `<div style="font-size:0.86rem;font-weight:700;margin-top:6px;">${escapeHTML(triage.noDelayNotice)}</div>` : ''}
          </div>
        </div>
      </div>

      <!-- EXPANDABLE STRUCTURED CHECK-IN PANEL (Req 2 & Req 6 Inputs) -->
      ${uiState.intakeOpen ? `
        <form id="wn-intake-form" class="card" style="padding:18px;background:var(--bg-subtle);margin-bottom:18px;">
          <h3 style="margin:0 0 12px;font-size:1.05rem;">
            ${uiState.mode === 'bp' ? 'Cardiac & Blood Pressure Check-In Inputs' : 'Post-Meal & Glucose Check-In Inputs'}
          </h3>
          <div class="form-grid">
            ${uiState.mode === 'glucose' ? `
              <div class="form-group">
                <label class="form-label" for="wn-cur-gluc">Current Measured Glucose</label>
                <div style="display:flex;gap:6px;">
                  <input id="wn-cur-gluc" type="number" step="0.1" min="1" max="800" class="form-control" value="${escapeHTML(uiState.draftGlucoseVal || (gStats.latest ? gStats.latest.value : ''))}" placeholder="e.g., 146">
                  <select id="wn-cur-unit" class="form-control" style="max-width:105px;">
                    <option value="mg/dL" ${uiState.draftGlucoseUnit === 'mg/dL' ? 'selected' : ''}>mg/dL</option>
                    <option value="mmol/L" ${uiState.draftGlucoseUnit === 'mmol/L' ? 'selected' : ''}>mmol/L</option>
                  </select>
                </div>
              </div>
              <div class="form-group">
                <label class="form-label" for="wn-pre-gluc">Before-Meal Glucose (mg/dL)</label>
                <input id="wn-pre-gluc" type="number" step="0.1" min="1" max="800" class="form-control" value="${escapeHTML(uiState.draftBeforeGlucoseVal)}" placeholder="e.g., 118">
              </div>
              <div class="form-group">
                <label class="form-label" for="wn-meal-sel">Consumed Meal</label>
                <select id="wn-meal-sel" class="form-control">
                  <option value="">-- Latest / Select Dish --</option>
                  ${diary.slice(0, 8).map((m) => `<option value="diary:${escapeHTML(m.id)}" ${activeMealName === m.name ? 'selected' : ''}>Diary: ${escapeHTML(m.name)}</option>`).join('')}
                  ${foods.slice(0, 20).map((f) => `<option value="food:${escapeHTML(f.id)}">${escapeHTML(f.name)}</option>`).join('')}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label" for="wn-portion">Portion &amp; Meal Start Time</label>
                <div style="display:flex;gap:6px;">
                  <select id="wn-portion" class="form-control" style="max-width:110px;">
                    ${[0.5, 1, 1.5, 2].map((p) => `<option value="${p}" ${Number(uiState.draftPortion) === p ? 'selected' : ''}>${p}x</option>`).join('')}
                  </select>
                  <input id="wn-meal-start" type="time" class="form-control" value="${escapeHTML(uiState.draftMealStartTime || new Date().toTimeString().slice(0, 5))}">
                </div>
              </div>
              <div class="form-group">
                <label class="form-label" for="wn-last-insulin">Last Insulin / Med Admin Time</label>
                <input id="wn-last-insulin" type="time" class="form-control" value="${escapeHTML(uiState.draftLastInsulinTime || (medSummary.lastInsulinLog?.loggedAt?.slice(11, 16) || ''))}">
              </div>
              <div class="form-group">
                <label class="form-label" for="wn-pref-act">Preferred Approved Activity</label>
                <input id="wn-pref-act" type="text" class="form-control" value="${escapeHTML(uiState.draftActivityPref || profile?.activityPreference || 'Walking')}">
              </div>
            ` : `
              <div class="form-group">
                <label class="form-label" for="wn-bp-sys">Current Systolic (mmHg)</label>
                <input id="wn-bp-sys" type="number" min="50" max="260" class="form-control" value="${escapeHTML(uiState.draftSys || (bpStats.latest?.sys || ''))}" placeholder="e.g., 128">
              </div>
              <div class="form-group">
                <label class="form-label" for="wn-bp-dia">Current Diastolic (mmHg)</label>
                <input id="wn-bp-dia" type="number" min="30" max="160" class="form-control" value="${escapeHTML(uiState.draftDia || (bpStats.latest?.dia || ''))}" placeholder="e.g., 80">
              </div>
              <div class="form-group">
                <label class="form-label" for="wn-bp-pulse">Pulse (bpm)</label>
                <input id="wn-bp-pulse" type="number" min="35" max="220" class="form-control" value="${escapeHTML(uiState.draftPulse || (bpStats.latest?.pulse || ''))}" placeholder="e.g., 74">
              </div>
              <div class="form-group">
                <label class="form-label">Logged Sodium Today (Meal Diary)</label>
                <div class="form-control" style="background:var(--bg-surface);">${Math.round(todayDiary.totals.sodium)} mg (Clinician limit: ${profile?.clinicianTargets?.sodiumMg || 1500} mg)</div>
              </div>
            `}

            <div class="form-group form-group-full">
              <label class="form-label">Current Symptoms Check (Safety Screen)</label>
              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:6px;">
                ${SYMPTOM_OPTIONS.map((s) => `
                  <label class="manual-dish-item" style="margin:0;padding:8px 10px;cursor:pointer;font-size:0.84rem;justify-content:flex-start;">
                    <input type="checkbox" data-wn-symptom="${s.id}" ${uiState.selectedSymptoms.has(s.id) ? 'checked' : ''} style="accent-color:${s.urgent ? 'var(--coral)' : 'var(--emerald)'};">
                    <span>${escapeHTML(s.label)}</span>
                  </label>
                `).join('')}
              </div>
            </div>

            <div class="form-group form-group-full" style="flex-direction:row;gap:8px;flex-wrap:wrap;">
              <button type="submit" class="btn btn-primary btn-sm">${iconSVG('check', 15)} Apply &amp; Refresh Action Guidance</button>
              <button type="button" class="btn btn-soft btn-sm" id="wn-save-reading-btn">${iconSVG('plus', 15)} Save Current Reading to Log</button>
            </div>
          </div>
        </form>
      ` : ''}

      <!-- STEP B: 8 ACTIONABLE CARDS GRID (Req 3) -->
      <div class="whatnow-cards-grid">
        ${actionCards.map((c) => `
          <article class="whatnow-action-card" id="${escapeHTML(c.id)}">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
              <span class="whatnow-card-icon">${iconSVG(c.icon, 18)}</span>
              <span class="badge badge-neutral" style="font-size:0.72rem;">${escapeHTML(c.badge)}</span>
            </div>
            <h4 style="margin:10px 0 6px;font-size:0.98rem;">${escapeHTML(c.title)}</h4>
            <p class="form-hint" style="margin:0 0 12px;font-size:0.82rem;line-height:1.45;flex:1;">${escapeHTML(c.desc)}</p>
            <button type="button" class="btn btn-soft btn-sm" style="width:100%;" ${c.nav ? `data-wn-nav="${escapeHTML(c.nav)}"` : `data-wn-act="${escapeHTML(c.action)}"`}>
              ${escapeHTML(c.cta)}
            </button>
          </article>
        `).join('')}
      </div>

      <!-- STEP C: INTERACTIVE TWO-HOUR MONITORING OR BLOOD PRESSURE DETAIL PANEL -->
      ${!triage.urgent ? `
        <div class="whatnow-lower-grid">
          ${uiState.mode === 'glucose' ? `
            <section class="card dash-panel" id="wn-timer-panel">
              <div class="panel-head" style="margin-bottom:10px;">
                <div>
                  <span class="badge badge-mint">${iconSVG('clock', 13)} Two-Hour Post-Meal Monitoring</span>
                  <h3 style="margin:6px 0 0;font-size:1.08rem;">Configured Glucose Check Countdown</h3>
                </div>
                ${!activeCountdown ? `<button type="button" class="btn btn-primary btn-sm" id="wn-start-2hr-inline">Start 2-Hr Check</button>` : ''}
              </div>
              <p class="form-hint" style="margin:0 0 10px;">
                Target Range: ${escapeHTML(targetRangeText)} • Medication: ${escapeHTML(medSummary.lastLog ? `${medSummary.lastMedName} (${medSummary.lastLog.loggedAt})` : 'No dose logged today')}
              </p>
              ${activeCountdown ? renderCountdownWidgetHTML(activeCountdown) : `
                <div class="empty-state" style="padding:18px;">
                  <p style="margin:0 0 10px;">No active two-hour post-meal countdown running right now. Start one via "I Just Ate" or click Start 2-Hr Check (never promises glucose normalization within two hours).</p>
                  <button type="button" class="btn btn-soft btn-sm" id="wn-open-ija-from-timer">${iconSVG('utensils', 15)} Open I Just Ate (Includes 15s Demo Option)</button>
                </div>
              `}
            </section>
          ` : `
            <section class="card dash-panel">
              <div class="panel-head" style="margin-bottom:10px;">
                <div>
                  <span class="badge badge-mint">${iconSVG('heart', 13)} Cardiac Blood Pressure Summary</span>
                  <h3 style="margin:6px 0 0;font-size:1.08rem;">BP, Sodium &amp; Historical Trend</h3>
                </div>
                <button type="button" class="btn btn-soft btn-sm" id="wn-bp-reminder-btn">${iconSVG('bell', 14)} Add Follow-Up BP Reminder</button>
              </div>
              <div class="form-hint" style="margin-bottom:10px;">
                Latest: <strong>${bpStats.latest ? `${bpStats.latest.sys}/${bpStats.latest.dia} mmHg` : 'None'}</strong> •
                Weekly Avg: <strong>${bpStats.weeklyAvg ? `${bpStats.weeklyAvg.sys}/${bpStats.weeklyAvg.dia} mmHg` : '--'}</strong> •
                Today Sodium: <strong>${Math.round(todayDiary.totals.sodium)} mg</strong>
              </div>
              ${bpStats.items.length ? `<div class="chart-box" style="height:200px;"><canvas id="wn-bp-trend-chart"></canvas></div>` : `<div class="empty-state" style="padding:18px;"><p>Record blood pressure logs to view your cardiac trend.</p></div>`}
            </section>
          `}

          <!-- STEP D: PERSONALIZED AI LEARNING PATTERNS (Req 5) -->
          <section class="card dash-panel">
            <div class="panel-head" style="margin-bottom:10px;">
              <div>
                <span class="badge badge-info">${iconSVG('analytics', 13)} AI Learning • Historical Observations</span>
                <h3 style="margin:6px 0 0;font-size:1.08rem;">Learned Meal, Portion &amp; Activity Patterns</h3>
              </div>
              <span class="badge badge-neutral">n = ${learning.totalObservations} obs</span>
            </div>

            ${!learning.sufficient ? `
              <div class="empty-state" style="padding:18px;">
                <p>${escapeHTML(learning.uncertaintyNote)}</p>
              </div>
            ` : `
              <div style="display:grid;gap:8px;font-size:0.84rem;margin-bottom:12px;">
                <div class="manual-dish-item" style="display:block;">
                  <strong>Larger Observed Glucose Changes:</strong>
                  <div class="form-hint">${learning.largerChangeMeals.map((m) => `${escapeHTML(m.mealName)} (+${m.deltaMgDl} mg/dL)`).join(' • ')}</div>
                </div>
                <div class="manual-dish-item" style="display:block;">
                  <strong>Smaller Observed Glucose Changes:</strong>
                  <div class="form-hint">${learning.smallerChangeMeals.map((m) => `${escapeHTML(m.mealName)} (${m.deltaMgDl >= 0 ? '+' : ''}${m.deltaMgDl} mg/dL)`).join(' • ')}</div>
                </div>
                <div class="form-hint"><strong>Portion Pattern:</strong> ${escapeHTML(learning.portionPatternText)}</div>
                <div class="form-hint"><strong>Activity Pattern:</strong> ${escapeHTML(learning.activityPatternText)}</div>
                <div class="form-hint"><strong>Trend:</strong> ${escapeHTML(learning.trendDirection)}</div>
              </div>
              <div class="chart-box" style="height:175px;"><canvas id="wn-ai-learning-chart"></canvas></div>
              <p class="form-hint" style="margin:8px 0 0;font-size:0.76rem;">${escapeHTML(learning.uncertaintyNote)}</p>
            `}
          </section>
        </div>
      ` : ''}
    </section>
  `;

  // Wire Mode Switching & Intake Toggle
  container.querySelectorAll('[data-wn-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      uiState.mode = btn.getAttribute('data-wn-mode');
      renderWhatShouldIDoNowSection(container, { profile, foods, onNavigate, onExportPdf, onRefreshDashboard });
    });
  });

  container.querySelector('#wn-toggle-intake-btn')?.addEventListener('click', () => {
    uiState.intakeOpen = !uiState.intakeOpen;
    renderWhatShouldIDoNowSection(container, { profile, foods, onNavigate, onExportPdf, onRefreshDashboard });
  });

  // Symptom mutual exclusivity ('none' vs active symptoms)
  container.querySelectorAll('[data-wn-symptom]').forEach((cb) => {
    cb.addEventListener('change', () => {
      const id = cb.getAttribute('data-wn-symptom');
      if (id === 'none' && cb.checked) {
        uiState.selectedSymptoms = new Set(['none']);
      } else {
        if (cb.checked) {
          uiState.selectedSymptoms.delete('none');
          uiState.selectedSymptoms.add(id);
        } else {
          uiState.selectedSymptoms.delete(id);
          if (uiState.selectedSymptoms.size === 0) uiState.selectedSymptoms.add('none');
        }
      }
      renderWhatShouldIDoNowSection(container, { profile, foods, onNavigate, onExportPdf, onRefreshDashboard });
    });
  });

  // Intake Form Apply & Optional Save Reading
  const syncDraftFromForm = () => {
    if (uiState.mode === 'glucose') {
      uiState.draftGlucoseVal = container.querySelector('#wn-cur-gluc')?.value || '';
      uiState.draftGlucoseUnit = container.querySelector('#wn-cur-unit')?.value || 'mg/dL';
      uiState.draftBeforeGlucoseVal = container.querySelector('#wn-pre-gluc')?.value || '';
      const mealVal = container.querySelector('#wn-meal-sel')?.value || '';
      if (mealVal.startsWith('diary:')) {
        const dObj = diary.find((d) => d.id === mealVal.slice(6));
        if (dObj) { uiState.draftMealName = dObj.name; uiState.draftFoodId = dObj.foodId || ''; }
      } else if (mealVal.startsWith('food:')) {
        const fObj = foods.find((f) => f.id === mealVal.slice(5));
        if (fObj) { uiState.draftMealName = fObj.name; uiState.draftFoodId = fObj.id; }
      }
      uiState.draftPortion = container.querySelector('#wn-portion')?.value || 1;
      uiState.draftMealStartTime = container.querySelector('#wn-meal-start')?.value || '';
      uiState.draftLastInsulinTime = container.querySelector('#wn-last-insulin')?.value || '';
      uiState.draftActivityPref = container.querySelector('#wn-pref-act')?.value || '';
    } else {
      uiState.draftSys = container.querySelector('#wn-bp-sys')?.value || '';
      uiState.draftDia = container.querySelector('#wn-bp-dia')?.value || '';
      uiState.draftPulse = container.querySelector('#wn-bp-pulse')?.value || '';
    }
  };

  container.querySelector('#wn-intake-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    syncDraftFromForm();
    showToast('Updated "What Should I Do Now?" safety & context analysis.', 'success');
    renderWhatShouldIDoNowSection(container, { profile, foods, onNavigate, onExportPdf, onRefreshDashboard });
  });

  container.querySelector('#wn-save-reading-btn')?.addEventListener('click', () => {
    syncDraftFromForm();
    const nowStamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
    if (uiState.mode === 'glucose') {
      const val = Number(uiState.draftGlucoseVal);
      if (!Number.isFinite(val) || val <= 0) {
        showToast('Enter a valid glucose reading to save.', 'error');
        return;
      }
      saveHealthLogs([{
        id: `gluc-wn-${Date.now()}`,
        type: 'glucose',
        value: String(val),
        unit: uiState.draftGlucoseUnit,
        measurementUnit: uiState.draftGlucoseUnit,
        timingContext: 'Random',
        context: `Assistant check-in (${uiState.draftMealName || 'Recent check'})`,
        recordedAt: nowStamp
      }, ...getHealthLogs()]);
      showToast('Saved current glucose reading!', 'success');
    } else {
      const s = Number(uiState.draftSys);
      const d = Number(uiState.draftDia);
      if (!Number.isFinite(s) || !Number.isFinite(d) || s <= d) {
        showToast('Enter valid Systolic > Diastolic blood pressure.', 'error');
        return;
      }
      saveHealthLogs([{
        id: `bp-wn-${Date.now()}`,
        type: 'bp',
        value: `${s}/${d}`,
        systolic: s,
        diastolic: d,
        pulse: uiState.draftPulse ? Number(uiState.draftPulse) : null,
        timeOfDay: new Date().getHours() < 12 ? 'Morning' : 'Evening',
        unit: 'mmHg',
        context: 'Blood Pressure Assistant log',
        recordedAt: nowStamp
      }, ...getHealthLogs()]);
      showToast('Saved blood pressure reading!', 'success');
    }
    if (typeof onRefreshDashboard === 'function') onRefreshDashboard();
  });

  // Wire Action Card Navigation & Actions
  container.querySelectorAll('[data-wn-nav]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [route, tab] = btn.getAttribute('data-wn-nav').split(':');
      if (tab) window.__medimenuCompanionTab = tab;
      if (typeof onNavigate === 'function') onNavigate(route);
    });
  });

  const handleOpenIja = () => openIJustAteModal({
    foods,
    profile,
    initialFood: matchedMealFood,
    onComplete: () => {
      if (typeof onRefreshDashboard === 'function') onRefreshDashboard();
    }
  });

  const startQuickTwoHourTimer = () => {
    const startMs = Date.now();
    const timer = {
      id: `pmt-2hr-${startMs}`,
      isDemo,
      isAcceleratedDemo: false,
      status: 'active',
      mealDiaryId: latestMeal?.id || null,
      mealName: activeMealName !== 'No recent meal logged' ? activeMealName : 'Post-Meal Monitoring Check',
      foodId: matchedMealFood?.id || null,
      mealStartMs: startMs,
      intervalMinutes: 120,
      targetCheckMs: startMs + 120 * 60000,
      beforeGlucoseMgDl: Number(uiState.draftBeforeGlucoseVal) || gStats.latest?.mgdl || null,
      beforeGlucoseRaw: Number(uiState.draftBeforeGlucoseVal) || gStats.latest?.disp || null,
      beforeGlucoseUnit: 'mg/dL',
      medicationTakenNote: medSummary.lastLog ? `${medSummary.lastMedName}` : 'None logged',
      activityNote: 'Routine post-meal check',
      carbohydrates: latestMeal?.carbohydrates ?? null,
      dietaryFibre: latestMeal?.dietaryFibre ?? null,
      notified: false,
      completedAt: null
    };
    savePostMealTimers([timer, ...(getPostMealTimers() || [])]);
    showToast('Started 2-hour post-meal monitoring countdown!', 'success');
    if (typeof onRefreshDashboard === 'function') onRefreshDashboard();
  };

  container.querySelectorAll('[data-wn-act]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const act = btn.getAttribute('data-wn-act');
      if (act === 'open_ija') handleOpenIja();
      else if (act === 'edit_care') {
        openEditVerbatimCareModal({
          profile,
          onSaved: () => {
            if (typeof onRefreshDashboard === 'function') onRefreshDashboard();
          }
        });
      } else if (act === 'start_2hr_check') startQuickTwoHourTimer();
      else if (act === 'focus_timer') container.querySelector('#wn-timer-panel')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      else if (act === 'record_followup_gluc') {
        if (activeCountdown) {
          openPostMealEntryAndResultModal({
            timer: activeCountdown,
            profile,
            foods,
            onComplete: () => { if (typeof onRefreshDashboard === 'function') onRefreshDashboard(); }
          });
        } else {
          window.__medimenuCompanionTab = 'glucose';
          onNavigate('companion');
        }
      } else if (act === 'nav_bp') {
        window.__medimenuCompanionTab = 'bp';
        onNavigate('companion');
      } else if (act === 'schedule_bp_rem') {
        const rems = getReminders() || [];
        saveReminders([{
          id: `rem-bp-${Date.now()}`,
          category: 'bp',
          title: 'Follow-Up Blood Pressure Check (Cardiac Assistant)',
          time: '20:00',
          frequency: 'Daily',
          active: true,
          completedDates: []
        }, ...rems]);
        showToast('Added Follow-Up Blood Pressure Reminder!', 'success');
      } else if (act === 'export_pdf') {
        if (typeof onExportPdf === 'function') onExportPdf();
        else onNavigate('analytics');
      }
    });
  });

  container.querySelector('#wn-start-2hr-inline')?.addEventListener('click', startQuickTwoHourTimer);
  container.querySelector('#wn-open-ija-from-timer')?.addEventListener('click', handleOpenIja);
  container.querySelector('#wn-bp-reminder-btn')?.addEventListener('click', () => {
    saveReminders([{
      id: `rem-bp-${Date.now()}`,
      category: 'bp',
      title: 'Follow-Up Blood Pressure Check (Cardiac Assistant)',
      time: '20:00',
      frequency: 'Daily',
      active: true,
      completedDates: []
    }, ...(getReminders() || [])]);
    showToast('Added Follow-Up Blood Pressure Reminder!', 'success');
  });

  wireCountdownWidgets(container, {
    profile,
    foods,
    onChanged: () => {
      if (typeof onRefreshDashboard === 'function') onRefreshDashboard();
    }
  });

  // Render AI Learning & BP Trend Chart.js graphs
  if (window.Chart) {
    const aiCanvas = container.querySelector('#wn-ai-learning-chart');
    if (aiCanvas && learning.sufficient) {
      if (whatNowLearningChart) whatNowLearningChart.destroy();
      whatNowLearningChart = new window.Chart(aiCanvas.getContext('2d'), {
        type: 'bar',
        data: {
          labels: learning.pairedSorted.map((p) => p.mealName.slice(0, 18)),
          datasets: [{
            label: 'Observed Glucose Change (mg/dL)',
            data: learning.pairedSorted.map((p) => p.deltaMgDl),
            backgroundColor: learning.pairedSorted.map((p) => (p.deltaMgDl > 50 ? '#E65C5C' : (p.deltaMgDl < 0 ? '#0284C7' : '#087F68'))),
            borderRadius: 6
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } }
        }
      });
    }

    const bpCanvas = container.querySelector('#wn-bp-trend-chart');
    if (bpCanvas && bpStats.items.length) {
      if (whatNowBpChart) whatNowBpChart.destroy();
      const pts = [...bpStats.items].slice(0, 12).reverse();
      whatNowBpChart = new window.Chart(bpCanvas.getContext('2d'), {
        type: 'line',
        data: {
          labels: pts.map((p) => p.recordedAt.slice(5, 16)),
          datasets: [
            { label: 'Systolic', data: pts.map((p) => p.sys), borderColor: '#E65C5C', tension: 0.3 },
            { label: 'Diastolic', data: pts.map((p) => p.dia), borderColor: '#087F68', tension: 0.3 }
          ]
        },
        options: { responsive: true, maintainAspectRatio: false }
      });
    }
  }
}
