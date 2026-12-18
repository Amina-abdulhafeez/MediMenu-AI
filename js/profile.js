/**
 * MediMenu AI — Expanded 4-Step Patient Profile Onboarding & Editing (js/profile.js)
 * Supports Diabetes, Heart Disease, Both Conditions, & General Wellness,
 * dynamic optional medical fields, dietary preferences/restrictions/dislikes,
 * lifestyle goals, and backward-compatible profile preservation.
 */

import {
  deleteAllPersonalData,
  enterDemoMode,
  getIsDemoMode,
  hasStorageConsent,
  loadProfile,
  migrateProfile,
  saveProfile
} from './storage.js';
import { calculateBMI, escapeHTML, iconSVG, showToast } from './utils.js';

const ALLERGY_OPTIONS = [
  'Nuts / Peanuts',
  'Dairy / Lactose',
  'Gluten / Wheat',
  'Fish / Shellfish',
  'Eggs',
  'Soy',
  'Sesame'
];

const RESTRICTION_OPTIONS = [
  'Halal Only',
  'Low Sodium',
  'Avoid Deep-Fried',
  'Low Cholesterol',
  'Dairy-Free',
  'Gluten-Light'
];

const CUISINE_OPTIONS = [
  'Pakistani',
  'Chinese',
  'Italian',
  'Arabic',
  'International'
];

export function renderOnboardingView(container, { onComplete, onBackLanding, isEditing = false }) {
  const rawExisting = loadProfile();
  const isDemo = getIsDemoMode();
  const existing = rawExisting && !isDemo ? migrateProfile(rawExisting) : null;

  const draft = {
    // Step 1
    firstName: existing?.firstName || '',
    age: existing?.age || '',
    heightCm: existing?.heightCm || '',
    weightKg: existing?.weightKg || '',
    gender: existing?.gender || '',
    preferredLanguage: existing?.preferredLanguage || 'English',
    // Step 2
    condition: existing?.condition || '',
    diabetesType: existing?.diabetesType || '',
    highBP: Boolean(existing?.highBP),
    highCholesterol: Boolean(existing?.highCholesterol),
    allergies: existing ? [...(existing.allergies || [])] : [],
    restrictions: existing ? [...(existing.restrictions || [])] : [],
    glucoseTargets: {
      fastingMin: existing?.glucoseTargets?.fastingMin || '',
      fastingMax: existing?.glucoseTargets?.fastingMax || '',
      postMealMax: existing?.glucoseTargets?.postMealMax || ''
    },
    bpTargets: {
      systolicMax: existing?.bpTargets?.systolicMax || '',
      diastolicMax: existing?.bpTargets?.diastolicMax || ''
    },
    clinicianTargets: {
      calories: existing?.clinicianTargets?.calories || '',
      carbsG: existing?.clinicianTargets?.carbsG || '',
      sodiumMg: existing?.clinicianTargets?.sodiumMg || '',
      sugarG: existing?.clinicianTargets?.sugarG || '',
      proteinG: existing?.clinicianTargets?.proteinG || '',
      fibreG: existing?.clinicianTargets?.fibreG || ''
    },
    // Step 3
    dietPreference: existing?.dietPreference || '',
    preferredCuisines: existing?.preferredCuisines?.length ? [...existing.preferredCuisines] : ['Pakistani'],
    spicePreference: existing?.spicePreference || 'Medium',
    dislikedFoodsText: Array.isArray(existing?.dislikedFoods) ? existing.dislikedFoods.join(', ') : '',
    // Step 4
    healthGoal: existing?.healthGoal || 'General wellness',
    activityPreference: existing?.activityPreference || 'Walking',
    activityLevel: existing?.activityLevel || 'Moderate',
    dailyActivityGoalMin: existing?.dailyActivityGoalMin || 30,
    dailyBudgetPKR: existing?.dailyBudgetPKR || 1500,
    preferredMealsPerDay: existing?.preferredMealsPerDay || 4,
    consentChecked: hasStorageConsent()
  };

  let step = 1;
  let errors = {};

  function validateStep(currentStep) {
    errors = {};
    if (currentStep === 1) {
      if (!draft.firstName || draft.firstName.trim().length < 2) {
        errors.firstName = 'Please enter your first name (at least 2 characters).';
      }
      const age = Number(draft.age);
      if (!age || age < 12 || age > 110) {
        errors.age = 'Please enter a valid age between 12 and 110.';
      }
      const height = Number(draft.heightCm);
      if (!height || height < 90 || height > 240) {
        errors.heightCm = 'Please enter height in cm (90–240 cm).';
      }
      const weight = Number(draft.weightKg);
      if (!weight || weight < 25 || weight > 250) {
        errors.weightKg = 'Please enter weight in kg (25–250 kg).';
      }
    } else if (currentStep === 2) {
      if (!['diabetes', 'heart', 'both', 'wellness'].includes(draft.condition)) {
        errors.condition = 'Please select one of the four health profile options.';
      }
    } else if (currentStep === 3) {
      if (!['veg', 'non-veg', 'vegan', 'none'].includes(draft.dietPreference)) {
        errors.dietPreference = 'Please select your dietary preference.';
      }
    } else if (currentStep === 4) {
      if (draft.dailyBudgetPKR !== '' && draft.dailyBudgetPKR !== null) {
        const budget = Number(draft.dailyBudgetPKR);
        if (!Number.isFinite(budget) || budget < 150 || budget > 100000) {
          errors.dailyBudgetPKR = 'If entered, daily PKR budget should be between 150 and 100,000.';
        }
      }
    }
    return Object.keys(errors).length === 0;
  }

  function captureCurrentInputs() {
    if (step === 1) {
      draft.firstName = container.querySelector('#prof-firstName')?.value.trim() || '';
      draft.age = container.querySelector('#prof-age')?.value || '';
      draft.heightCm = container.querySelector('#prof-heightCm')?.value || '';
      draft.weightKg = container.querySelector('#prof-weightKg')?.value || '';
      draft.gender = container.querySelector('#prof-gender')?.value || '';
      draft.preferredLanguage = container.querySelector('#prof-language')?.value || 'English';
    } else if (step === 2) {
      if (draft.condition === 'diabetes' || draft.condition === 'both') {
        draft.diabetesType = container.querySelector('#prof-diabetes-type')?.value || '';
        draft.glucoseTargets = {
          fastingMin: container.querySelector('#prof-gluc-fast-min')?.value || '',
          fastingMax: container.querySelector('#prof-gluc-fast-max')?.value || '',
          postMealMax: container.querySelector('#prof-gluc-post-max')?.value || ''
        };
      }
      if (draft.condition === 'heart' || draft.condition === 'both') {
        draft.highBP = Boolean(container.querySelector('#prof-high-bp')?.checked);
        draft.highCholesterol = Boolean(container.querySelector('#prof-high-chol')?.checked);
        draft.bpTargets = {
          systolicMax: container.querySelector('#prof-bp-sys')?.value || '',
          diastolicMax: container.querySelector('#prof-bp-dia')?.value || ''
        };
      }
      draft.clinicianTargets = {
        calories: container.querySelector('#prof-target-cal')?.value || '',
        carbsG: container.querySelector('#prof-target-carbs')?.value || '',
        sodiumMg: container.querySelector('#prof-target-sodium')?.value || '',
        sugarG: container.querySelector('#prof-target-sugar')?.value || '',
        proteinG: container.querySelector('#prof-target-protein')?.value || '',
        fibreG: container.querySelector('#prof-target-fibre')?.value || ''
      };
    } else if (step === 3) {
      draft.spicePreference = container.querySelector('#prof-spice')?.value || 'Medium';
      draft.dislikedFoodsText = container.querySelector('#prof-dislikes')?.value || '';
    } else if (step === 4) {
      draft.healthGoal = container.querySelector('#prof-goal')?.value || 'General wellness';
      draft.activityPreference = container.querySelector('#prof-act-pref')?.value || 'Walking';
      draft.activityLevel = container.querySelector('#prof-act-level')?.value || 'Moderate';
      draft.dailyActivityGoalMin = container.querySelector('#prof-act-min')?.value || 30;
      draft.dailyBudgetPKR = container.querySelector('#prof-budget')?.value || '';
      draft.preferredMealsPerDay = Number(container.querySelector('#prof-meals-per-day')?.value || 4);
      draft.consentChecked = Boolean(container.querySelector('#prof-consent')?.checked);
    }
  }

  function render() {
    const bmi = calculateBMI(draft.heightCm, draft.weightKg);
    const showDiabetesFields = draft.condition === 'diabetes' || draft.condition === 'both';
    const showHeartFields = draft.condition === 'heart' || draft.condition === 'both';

    container.innerHTML = `
      <div class="onboarding-shell view-animate">
        <div class="onboarding-topbar">
          <a href="#/landing" class="brand-lockup" id="onb-back-landing">
            <img src="assets/logo.svg" alt="MediMenu AI">
            <div class="brand-text">
              <span class="brand-name">MediMenu AI</span>
              <span class="brand-tagline">Private Local Profile</span>
            </div>
          </a>
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
            <button type="button" class="btn btn-soft btn-sm" id="onb-try-demo">Try Demo Profile</button>
            ${isEditing ? `<button type="button" class="btn btn-secondary btn-sm" id="onb-cancel-edit">Back to Dashboard</button>` : ''}
          </div>
        </div>

        <div class="card onboarding-card">
          <div style="margin-bottom:20px;">
            <span class="badge badge-mint">${isEditing ? 'Update Health Profile' : '4-Step Personalization'}</span>
            <h1 style="margin:10px 0 6px;font-size:1.72rem;">${isEditing ? 'Edit Your Health & Wellness Profile' : 'Create Your Personalized Profile'}</h1>
            <p class="form-hint" style="margin:0;font-size:0.92rem;">
              No email registration required. Medical fields are optional and stored only on your device with consent.
            </p>
          </div>

          <div class="stepper" role="tablist" aria-label="Profile Steps">
            ${[
              { num: 1, title: 'Personal Info' },
              { num: 2, title: 'Medical Info' },
              { num: 3, title: 'Diet & Cuisines' },
              { num: 4, title: 'Goals & Lifestyle' }
            ].map((s) => `
              <div class="stepper-item ${step === s.num ? 'active' : step > s.num ? 'completed' : ''}">
                <span class="stepper-num">${step > s.num ? '✓' : s.num}</span>
                <span>${s.title}</span>
              </div>
            `).join('')}
          </div>

          <form id="onboarding-form" novalidate>
            ${step === 1 ? `
              <div class="form-grid">
                <div class="form-group">
                  <label class="form-label" for="prof-firstName">First Name *</label>
                  <input id="prof-firstName" type="text" class="form-control ${errors.firstName ? 'is-invalid' : ''}"
                    placeholder="e.g., Ayesha" value="${escapeHTML(draft.firstName)}" autocomplete="given-name">
                  ${errors.firstName ? `<span class="field-error">${escapeHTML(errors.firstName)}</span>` : ''}
                </div>

                <div class="form-group">
                  <label class="form-label" for="prof-age">Age (Years) *</label>
                  <input id="prof-age" type="number" min="12" max="110" class="form-control ${errors.age ? 'is-invalid' : ''}"
                    placeholder="e.g., 45" value="${escapeHTML(draft.age)}">
                  ${errors.age ? `<span class="field-error">${escapeHTML(errors.age)}</span>` : ''}
                </div>

                <div class="form-group">
                  <label class="form-label" for="prof-heightCm">Height (cm) *</label>
                  <input id="prof-heightCm" type="number" min="90" max="240" class="form-control ${errors.heightCm ? 'is-invalid' : ''}"
                    placeholder="e.g., 168" value="${escapeHTML(draft.heightCm)}">
                  ${errors.heightCm ? `<span class="field-error">${escapeHTML(errors.heightCm)}</span>` : ''}
                </div>

                <div class="form-group">
                  <label class="form-label" for="prof-weightKg">Weight (kg) *</label>
                  <input id="prof-weightKg" type="number" min="25" max="250" step="0.1" class="form-control ${errors.weightKg ? 'is-invalid' : ''}"
                    placeholder="e.g., 72" value="${escapeHTML(draft.weightKg)}">
                  ${errors.weightKg ? `<span class="field-error">${escapeHTML(errors.weightKg)}</span>` : ''}
                </div>

                <div class="form-group">
                  <label class="form-label" for="prof-gender">Gender (Optional)</label>
                  <select id="prof-gender" class="form-control">
                    ${['', 'Female', 'Male', 'Prefer not to say'].map((g) => `
                      <option value="${escapeHTML(g)}" ${draft.gender === g ? 'selected' : ''}>${g || 'Optional — Not specified'}</option>
                    `).join('')}
                  </select>
                </div>

                <div class="form-group">
                  <label class="form-label" for="prof-language">Preferred Language</label>
                  <select id="prof-language" class="form-control">
                    ${['English', 'Bilingual (English & Urdu)', 'Urdu'].map((lang) => `
                      <option value="${escapeHTML(lang)}" ${draft.preferredLanguage === lang ? 'selected' : ''}>${escapeHTML(lang)}</option>
                    `).join('')}
                  </select>
                </div>

                <div class="form-group form-group-full">
                  <span class="form-label">Calculated BMI Preview</span>
                  <div id="prof-bmi-preview" class="form-control" style="background:var(--bg-subtle);border-style:dashed;">
                    ${bmi ? `${bmi} kg/m² (Informational reference only)` : 'Enter height and weight to view BMI'}
                  </div>
                </div>
              </div>
            ` : ''}

            ${step === 2 ? `
              <div>
                <p class="form-label" style="margin-top:0;">Select Your Health Profile *</p>
                <div class="selectable-grid-4" style="margin-bottom:18px;">
                  <button type="button" class="selectable-card ${draft.condition === 'diabetes' ? 'selected' : ''}" data-condition="diabetes">
                    <span class="selectable-card-icon">${iconSVG('droplet', 20)}</span>
                    <strong>Diabetes</strong>
                    <span class="form-hint">Prioritizes carbohydrates, added sugar, hidden sugars & fibre balance.</span>
                  </button>

                  <button type="button" class="selectable-card ${draft.condition === 'heart' ? 'selected' : ''}" data-condition="heart">
                    <span class="selectable-card-icon">${iconSVG('heart', 20)}</span>
                    <strong>Heart Disease</strong>
                    <span class="form-hint">Prioritizes sodium, saturated fat, trans fat, potassium & cooking method.</span>
                  </button>

                  <button type="button" class="selectable-card ${draft.condition === 'both' ? 'selected' : ''}" data-condition="both">
                    <span class="selectable-card-icon">${iconSVG('activity', 20)}</span>
                    <strong>Both Conditions</strong>
                    <span class="form-hint">Balanced cardio-metabolic guidance for blood sugar and blood pressure.</span>
                  </button>

                  <button type="button" class="selectable-card ${draft.condition === 'wellness' ? 'selected' : ''}" data-condition="wellness">
                    <span class="selectable-card-icon">${iconSVG('sparkles', 20)}</span>
                    <strong>General Wellness</strong>
                    <span class="form-hint">Balanced everyday nutrition, protein, fibre & sugar moderation without disease alerts.</span>
                  </button>
                </div>
                ${errors.condition ? `<p class="field-error" style="margin-bottom:14px;">${escapeHTML(errors.condition)}</p>` : ''}

                <div class="form-grid">
                  ${showDiabetesFields ? `
                    <div class="form-group">
                      <label class="form-label" for="prof-diabetes-type">Diabetes Type (Optional)</label>
                      <select id="prof-diabetes-type" class="form-control">
                        ${['', 'Type 2', 'Type 1', 'Prediabetes', 'Gestational', 'Prefer not to say'].map((t) => `
                          <option value="${escapeHTML(t)}" ${draft.diabetesType === t ? 'selected' : ''}>${t || 'Optional — Not specified'}</option>
                        `).join('')}
                      </select>
                    </div>
                    <div class="form-group">
                      <label class="form-label" for="prof-gluc-fast-min">Clinician Fasting Glucose Range (mg/dL, Optional)</label>
                      <div style="display:flex;gap:8px;">
                        <input id="prof-gluc-fast-min" type="number" min="40" max="200" class="form-control" placeholder="Min (e.g. 80)" value="${escapeHTML(draft.glucoseTargets.fastingMin)}">
                        <input id="prof-gluc-fast-max" type="number" min="70" max="300" class="form-control" placeholder="Max (e.g. 130)" value="${escapeHTML(draft.glucoseTargets.fastingMax)}">
                      </div>
                    </div>
                    <div class="form-group">
                      <label class="form-label" for="prof-gluc-post-max">Clinician 2h Post-Meal Glucose Cap (mg/dL, Optional)</label>
                      <input id="prof-gluc-post-max" type="number" min="100" max="350" class="form-control" placeholder="Optional (e.g. 180)" value="${escapeHTML(draft.glucoseTargets.postMealMax)}">
                    </div>
                  ` : ''}

                  ${showHeartFields ? `
                    <div class="form-group">
                      <span class="form-label">Cardiovascular Notes (Optional)</span>
                      <div style="display:flex;gap:14px;flex-wrap:wrap;padding-top:6px;">
                        <label style="display:flex;align-items:center;gap:6px;font-size:0.9rem;cursor:pointer;">
                          <input type="checkbox" id="prof-high-bp" ${draft.highBP ? 'checked' : ''}> High Blood Pressure
                        </label>
                        <label style="display:flex;align-items:center;gap:6px;font-size:0.9rem;cursor:pointer;">
                          <input type="checkbox" id="prof-high-chol" ${draft.highCholesterol ? 'checked' : ''}> High Cholesterol
                        </label>
                      </div>
                    </div>
                    <div class="form-group">
                      <label class="form-label">Clinician Blood Pressure Target (mmHg, Optional)</label>
                      <div style="display:flex;gap:8px;">
                        <input id="prof-bp-sys" type="number" min="80" max="200" class="form-control" placeholder="Systolic (e.g. 130)" value="${escapeHTML(draft.bpTargets.systolicMax)}">
                        <input id="prof-bp-dia" type="number" min="50" max="130" class="form-control" placeholder="Diastolic (e.g. 80)" value="${escapeHTML(draft.bpTargets.diastolicMax)}">
                      </div>
                    </div>
                  ` : ''}

                  ${draft.condition === 'wellness' ? `
                    <div class="form-group form-group-full">
                      <div class="dish-remarks-box">
                        <strong>General Wellness Profile Active:</strong> MediMenu AI will provide balanced nutrition scoring (protein, whole foods, dietary fibre, moderate sodium & added sugar) without clinical disease-management modules.
                      </div>
                    </div>
                  ` : ''}

                  <div class="form-group form-group-full">
                    <span class="form-label">Food Allergies (Optional — select any that apply)</span>
                    <div class="chip-group">
                      ${ALLERGY_OPTIONS.map((allergy) => `
                        <button type="button" class="chip-btn ${draft.allergies.includes(allergy) ? 'selected' : ''}" data-allergy="${escapeHTML(allergy)}">${escapeHTML(allergy)}</button>
                      `).join('')}
                    </div>
                  </div>

                  <div class="form-group form-group-full">
                    <span class="form-label">Additional Dietary Restrictions (Optional)</span>
                    <div class="chip-group">
                      ${RESTRICTION_OPTIONS.map((r) => `
                        <button type="button" class="chip-btn ${draft.restrictions.includes(r) ? 'selected' : ''}" data-restriction="${escapeHTML(r)}">${escapeHTML(r)}</button>
                      `).join('')}
                    </div>
                  </div>

                  <div class="form-group form-group-full" style="margin-top:4px;">
                    <span class="form-label">Optional Clinician-Provided Daily Nutritional Targets</span>
                    <span class="form-hint">Leave blank to use general reference guidelines.</span>
                  </div>
                  <div class="form-group">
                    <label class="form-label" for="prof-target-cal">Calories (kcal/day)</label>
                    <input id="prof-target-cal" type="number" min="900" max="4000" class="form-control" placeholder="Optional (e.g. 1900)" value="${escapeHTML(draft.clinicianTargets.calories)}">
                  </div>
                  <div class="form-group">
                    <label class="form-label" for="prof-target-carbs">Carbohydrates (g/day)</label>
                    <input id="prof-target-carbs" type="number" min="40" max="400" class="form-control" placeholder="Optional (e.g. 180)" value="${escapeHTML(draft.clinicianTargets.carbsG)}">
                  </div>
                  <div class="form-group">
                    <label class="form-label" for="prof-target-sodium">Sodium Limit (mg/day)</label>
                    <input id="prof-target-sodium" type="number" min="500" max="3500" class="form-control" placeholder="Optional (e.g. 1500)" value="${escapeHTML(draft.clinicianTargets.sodiumMg)}">
                  </div>
                  <div class="form-group">
                    <label class="form-label" for="prof-target-sugar">Added Sugar Limit (g/day)</label>
                    <input id="prof-target-sugar" type="number" min="0" max="100" class="form-control" placeholder="Optional (e.g. 25)" value="${escapeHTML(draft.clinicianTargets.sugarG)}">
                  </div>
                  <div class="form-group">
                    <label class="form-label" for="prof-target-protein">Protein Target (g/day)</label>
                    <input id="prof-target-protein" type="number" min="25" max="250" class="form-control" placeholder="Optional (e.g. 80)" value="${escapeHTML(draft.clinicianTargets.proteinG)}">
                  </div>
                  <div class="form-group">
                    <label class="form-label" for="prof-target-fibre">Dietary Fibre Target (g/day)</label>
                    <input id="prof-target-fibre" type="number" min="10" max="80" class="form-control" placeholder="Optional (e.g. 28)" value="${escapeHTML(draft.clinicianTargets.fibreG)}">
                  </div>
                </div>
              </div>
            ` : ''}

            ${step === 3 ? `
              <div class="form-grid">
                <div class="form-group form-group-full">
                  <span class="form-label">Dietary Preference *</span>
                  <div class="selectable-grid-4">
                    <button type="button" class="selectable-card ${draft.dietPreference === 'veg' ? 'selected' : ''}" data-diet="veg">
                      <strong>Vegetarian</strong>
                      <span class="form-hint">Plant & dairy/egg dishes</span>
                    </button>
                    <button type="button" class="selectable-card ${draft.dietPreference === 'non-veg' ? 'selected' : ''}" data-diet="non-veg">
                      <strong>Non-Vegetarian</strong>
                      <span class="form-hint">Poultry, fish, meat & veg</span>
                    </button>
                    <button type="button" class="selectable-card ${draft.dietPreference === 'vegan' ? 'selected' : ''}" data-diet="vegan">
                      <strong>Vegan</strong>
                      <span class="form-hint">100% plant-based (no meat, dairy, eggs)</span>
                    </button>
                    <button type="button" class="selectable-card ${draft.dietPreference === 'none' ? 'selected' : ''}" data-diet="none">
                      <strong>No Preference</strong>
                      <span class="form-hint">All menu cuisines & dishes</span>
                    </button>
                  </div>
                  ${errors.dietPreference ? `<span class="field-error">${escapeHTML(errors.dietPreference)}</span>` : ''}
                </div>

                <div class="form-group form-group-full">
                  <span class="form-label">Preferred Cuisines (Select all that apply)</span>
                  <div class="chip-group">
                    ${CUISINE_OPTIONS.map((c) => `
                      <button type="button" class="chip-btn ${draft.preferredCuisines.includes(c) ? 'selected' : ''}" data-cuisine="${escapeHTML(c)}">${escapeHTML(c)} food</button>
                    `).join('')}
                  </div>
                </div>

                <div class="form-group">
                  <label class="form-label" for="prof-spice">Spice Preference</label>
                  <select id="prof-spice" class="form-control">
                    ${['Mild', 'Medium', 'Spicy'].map((sp) => `
                      <option value="${escapeHTML(sp)}" ${draft.spicePreference === sp ? 'selected' : ''}>${escapeHTML(sp)}</option>
                    `).join('')}
                  </select>
                </div>

                <div class="form-group">
                  <label class="form-label" for="prof-dislikes">Disliked Foods (Comma-separated, Optional)</label>
                  <input id="prof-dislikes" type="text" class="form-control" placeholder="e.g., Bitter Gourd, Okra, Brinjal" value="${escapeHTML(draft.dislikedFoodsText)}">
                </div>
              </div>
            ` : ''}

            ${step === 4 ? `
              <div class="form-grid">
                <div class="form-group">
                  <label class="form-label" for="prof-goal">Primary Health & Lifestyle Goal</label>
                  <select id="prof-goal" class="form-control">
                    ${['General wellness', 'Weight maintenance', 'Weight management', 'Balanced restaurant dining'].map((g) => `
                      <option value="${escapeHTML(g)}" ${draft.healthGoal === g ? 'selected' : ''}>${escapeHTML(g)}</option>
                    `).join('')}
                  </select>
                </div>

                <div class="form-group">
                  <label class="form-label" for="prof-act-pref">Physical Activity Preference</label>
                  <select id="prof-act-pref" class="form-control">
                    ${['Walking', 'Cycling', 'Yoga', 'Stretching', 'Indoor exercise', 'Mixed'].map((a) => `
                      <option value="${escapeHTML(a)}" ${draft.activityPreference === a ? 'selected' : ''}>${escapeHTML(a)}</option>
                    `).join('')}
                  </select>
                </div>

                <div class="form-group">
                  <label class="form-label" for="prof-act-level">Current Activity Level</label>
                  <select id="prof-act-level" class="form-control">
                    ${['Light (mostly seated)', 'Moderate (daily walks)', 'Active (regular workouts)'].map((lvl) => `
                      <option value="${escapeHTML(lvl.split(' ')[0])}" ${draft.activityLevel === lvl.split(' ')[0] ? 'selected' : ''}>${escapeHTML(lvl)}</option>
                    `).join('')}
                  </select>
                </div>

                <div class="form-group">
                  <label class="form-label" for="prof-act-min">Daily Activity Goal (Minutes)</label>
                  <input id="prof-act-min" type="number" min="10" max="180" step="5" class="form-control" value="${escapeHTML(draft.dailyActivityGoalMin)}">
                </div>

                <div class="form-group">
                  <label class="form-label" for="prof-budget">Optional Daily Food Budget (PKR)</label>
                  <input id="prof-budget" type="number" min="150" max="100000" step="50" class="form-control ${errors.dailyBudgetPKR ? 'is-invalid' : ''}"
                    placeholder="Optional (e.g., 1500)" value="${escapeHTML(draft.dailyBudgetPKR)}">
                  ${errors.dailyBudgetPKR ? `<span class="field-error">${escapeHTML(errors.dailyBudgetPKR)}</span>` : ''}
                </div>

                <div class="form-group">
                  <label class="form-label" for="prof-meals-per-day">Preferred Number of Meals / Day</label>
                  <select id="prof-meals-per-day" class="form-control">
                    ${[3, 4, 5, 6].map((n) => `
                      <option value="${n}" ${Number(draft.preferredMealsPerDay) === n ? 'selected' : ''}>${n} meals / snacks</option>
                    `).join('')}
                  </select>
                </div>

                <div class="form-group form-group-full">
                  <label class="consent-box" for="prof-consent">
                    <input type="checkbox" id="prof-consent" ${draft.consentChecked ? 'checked' : ''}>
                    <div>
                      <strong style="display:block;font-size:0.92rem;">Local Browser Storage Consent (Optional)</strong>
                      <span class="form-hint">
                        Save my profile, meal diary, and health companion logs in this browser's <code>localStorage</code>.
                        Data is never sent to GitHub or external servers, though anyone using this same browser profile on this device can view it.
                      </span>
                    </div>
                  </label>
                </div>
              </div>
            ` : ''}

            <div style="display:flex;justify-content:space-between;align-items:center;margin-top:26px;padding-top:20px;border-top:1px solid var(--border);gap:12px;flex-wrap:wrap;">
              <div style="display:flex;gap:10px;flex-wrap:wrap;">
                ${step > 1
                  ? `<button type="button" class="btn btn-secondary" id="step-prev-btn">Previous</button>`
                  : `<button type="button" class="btn btn-ghost" id="step-back-landing-btn">Back to Home</button>`}
                ${existing ? `<button type="button" class="btn btn-danger-outline" id="delete-all-data-btn">Delete All Personal Data</button>` : ''}
              </div>

              ${step < 4
                ? `<button type="button" class="btn btn-primary" id="step-next-btn">Next Step →</button>`
                : `<button type="submit" class="btn btn-primary" id="save-profile-btn">${isEditing ? 'Save Changes' : 'Save & Open Dashboard'}</button>`}
            </div>
          </form>
        </div>
      </div>
    `;

    // Wire events
    const updateLiveBMI = () => {
      const liveBmi = calculateBMI(
        container.querySelector('#prof-heightCm')?.value,
        container.querySelector('#prof-weightKg')?.value
      );
      const bmiEl = container.querySelector('#prof-bmi-preview');
      if (bmiEl) {
        bmiEl.textContent = liveBmi ? `${liveBmi} kg/m² (Informational reference only)` : 'Enter height and weight to view BMI';
      }
    };
    container.querySelector('#prof-heightCm')?.addEventListener('input', updateLiveBMI);
    container.querySelector('#prof-weightKg')?.addEventListener('input', updateLiveBMI);

    container.querySelector('#onb-back-landing')?.addEventListener('click', (e) => {
      e.preventDefault();
      onBackLanding();
    });
    container.querySelector('#step-back-landing-btn')?.addEventListener('click', onBackLanding);
    container.querySelector('#onb-cancel-edit')?.addEventListener('click', onComplete);

    container.querySelector('#onb-try-demo')?.addEventListener('click', () => {
      enterDemoMode();
      showToast('Loaded fictional Demo Profile (Tariq). All demo data stays isolated.', 'warning');
      onComplete();
    });

    container.querySelectorAll('[data-condition]').forEach((card) => {
      card.addEventListener('click', () => {
        captureCurrentInputs();
        draft.condition = card.getAttribute('data-condition');
        errors.condition = '';
        render();
      });
    });

    container.querySelectorAll('[data-diet]').forEach((card) => {
      card.addEventListener('click', () => {
        captureCurrentInputs();
        draft.dietPreference = card.getAttribute('data-diet');
        errors.dietPreference = '';
        render();
      });
    });

    container.querySelectorAll('[data-allergy]').forEach((chip) => {
      chip.addEventListener('click', () => {
        captureCurrentInputs();
        const val = chip.getAttribute('data-allergy');
        draft.allergies = draft.allergies.includes(val)
          ? draft.allergies.filter((a) => a !== val)
          : [...draft.allergies, val];
        render();
      });
    });

    container.querySelectorAll('[data-restriction]').forEach((chip) => {
      chip.addEventListener('click', () => {
        captureCurrentInputs();
        const val = chip.getAttribute('data-restriction');
        draft.restrictions = draft.restrictions.includes(val)
          ? draft.restrictions.filter((r) => r !== val)
          : [...draft.restrictions, val];
        render();
      });
    });

    container.querySelectorAll('[data-cuisine]').forEach((chip) => {
      chip.addEventListener('click', () => {
        captureCurrentInputs();
        const val = chip.getAttribute('data-cuisine');
        draft.preferredCuisines = draft.preferredCuisines.includes(val)
          ? draft.preferredCuisines.filter((c) => c !== val)
          : [...draft.preferredCuisines, val];
        render();
      });
    });

    container.querySelector('#step-prev-btn')?.addEventListener('click', () => {
      captureCurrentInputs();
      step = Math.max(1, step - 1);
      errors = {};
      render();
    });

    container.querySelector('#step-next-btn')?.addEventListener('click', () => {
      captureCurrentInputs();
      if (validateStep(step)) {
        step += 1;
        render();
      } else {
        render();
      }
    });

    container.querySelector('#delete-all-data-btn')?.addEventListener('click', () => {
      deleteAllPersonalData();
      showToast('All personal data deleted from this browser.', 'warning');
      onBackLanding();
    });

    container.querySelector('#onboarding-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      captureCurrentInputs();
      if (!validateStep(4)) {
        render();
        return;
      }

      const dislikedFoods = (draft.dislikedFoodsText || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      saveProfile({
        firstName: draft.firstName,
        age: Number(draft.age),
        heightCm: Number(draft.heightCm),
        weightKg: Number(draft.weightKg),
        gender: draft.gender,
        preferredLanguage: draft.preferredLanguage,
        condition: draft.condition,
        diabetesType: draft.diabetesType,
        highBP: draft.highBP,
        highCholesterol: draft.highCholesterol,
        allergies: draft.allergies,
        restrictions: draft.restrictions,
        glucoseTargets: draft.glucoseTargets,
        bpTargets: draft.bpTargets,
        clinicianTargets: draft.clinicianTargets,
        dietPreference: draft.dietPreference,
        preferredCuisines: draft.preferredCuisines,
        preferredCuisine: draft.preferredCuisines.join(' & ') || 'Pakistani',
        spicePreference: draft.spicePreference,
        dislikedFoods,
        healthGoal: draft.healthGoal,
        activityPreference: draft.activityPreference,
        activityLevel: draft.activityLevel,
        dailyActivityGoalMin: Number(draft.dailyActivityGoalMin) || 30,
        dailyBudgetPKR: draft.dailyBudgetPKR ? Number(draft.dailyBudgetPKR) : 1500,
        preferredMealsPerDay: Number(draft.preferredMealsPerDay) || 4
      }, draft.consentChecked);

      showToast(
        draft.consentChecked ? 'Profile saved locally on your device.' : 'Profile active for this session only.',
        'success'
      );
      onComplete();
    });
  }

  render();
}
