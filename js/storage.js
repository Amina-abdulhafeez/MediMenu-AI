/**
 * MediMenu AI — Consent-Gated Local Storage, Migration & Rich Demo Mode Isolation (js/storage.js)
 * Personal health data is never uploaded and is only persisted locally with explicit consent.
 */

const KEYS = {
  CONSENT: 'medimenu_storage_consent',
  THEME: 'medimenu_theme',
  PROFILE: 'medimenu_patient_profile',
  HEALTH_LOGS: 'medimenu_health_logs',
  MEDICATIONS: 'medimenu_medications',
  MED_LOGS: 'medimenu_med_dose_logs',
  ACTIVITIES: 'medimenu_activity_logs',
  MEAL_DIARY: 'medimenu_meal_diary',
  SAVED_LABELS: 'medimenu_saved_labels',
  FAMILY: 'medimenu_family_members',
  REMINDERS: 'medimenu_med_reminders',
  SAVED_MEALS: 'medimenu_saved_meals',
  BASKET: 'medimenu_meal_basket',
  SCANS: 'medimenu_recent_scans',
  DIET_PLAN: 'medimenu_diet_plan',
  POST_MEAL_TIMERS: 'medimenu_post_meal_timers'
};

function offsetDateStr(daysAgo = 0) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

let sessionStore = {
  profile: null,
  healthLogs: [],
  medications: [],
  medDoseLogs: [],
  activities: [],
  mealDiary: [],
  savedLabels: [],
  familyMembers: [],
  reminders: [],
  savedMeals: [],
  basket: [],
  scans: [],
  dietPlan: null,
  postMealTimers: []
};

let isDemoMode = false;

export const DEMO_PROFILE = {
  isDemo: true,
  firstName: 'Tariq (Demo)',
  age: 54,
  gender: 'Male',
  preferredLanguage: 'Bilingual (English & Urdu)',
  heightCm: 173,
  weightKg: 79,
  condition: 'both', // 'diabetes' | 'heart' | 'both' | 'wellness'
  diabetesType: 'Type 2',
  highBP: true,
  highCholesterol: true,
  dietPreference: 'non-veg',
  allergies: ['Nuts / Peanuts'],
  restrictions: ['Low Sodium', 'Avoid Deep-Fried'],
  preferredCuisine: 'Pakistani & Continental',
  preferredCuisines: ['Pakistani', 'International'],
  spicePreference: 'Medium',
  dislikedFoods: ['Bitter Gourd'],
  healthGoal: 'Weight management',
  activityPreference: 'Walking',
  activityLevel: 'Moderate',
  dailyActivityGoalMin: 35,
  dailyBudgetPKR: 1800,
  preferredMealsPerDay: 4,
  glucoseTargets: {
    fastingMin: 80,
    fastingMax: 130,
    postMealMax: 180
  },
  bpTargets: {
    systolicMax: 130,
    diastolicMax: 80
  },
  clinicianTargets: {
    calories: 1850,
    carbsG: 180,
    sodiumMg: 1500,
    sugarG: 25,
    proteinG: 85,
    fibreG: 28
  },
  verbatimCarePlan: {
    clinicianName: 'Dr. S. Ahmed (Demo Endocrinologist)',
    clinicianPhone: '+92-42-000-DEMO (Fictional)',
    correctionPlanVerbatim: 'Fictional Demo Plan: Measure fasting and 2-hour post-meal glucose daily. Follow prescribed Metformin 500 mg with meals and Basal Insulin 10 units at bedtime. If reading is < 70 mg/dL, follow clinic Rule of 15 fast-acting carbohydrate protocol and recheck in 15 minutes. Call clinic if readings exceed 250 mg/dL twice.',
    bpCarePlanVerbatim: 'Fictional Demo BP Plan: Sit quietly for 5 minutes with back supported before checking BP; repeat 1 minute later. Keep daily sodium under 1,500 mg and take Atorvastatin 20 mg as prescribed.',
    generalNotes: 'Bring 7-day glucose and BP log to clinic review.'
  },
  consentGiven: false,
  updatedAt: '2026-12-17T09:00:00Z'
};

export function buildDemoSeed() {
  const d0 = offsetDateStr(0);
  const d1 = offsetDateStr(1);
  const d2 = offsetDateStr(2);
  const d3 = offsetDateStr(3);
  const d4 = offsetDateStr(4);
  const d5 = offsetDateStr(5);
  const d6 = offsetDateStr(6);

  return {
    profile: structuredClone(DEMO_PROFILE),
    mealDiary: [
      {
        id: 'demo-diary-1',
        date: d0,
        time: '08:15',
        category: 'Breakfast',
        foodId: 'rolled-oats-porridge',
        name: 'Rolled Oats Porridge (Unsweetened)',
        multiplier: 1,
        quantity: 1,
        pricePKR: 320,
        calories: 195, protein: 7.6, carbohydrates: 32, dietaryFibre: 4.5,
        totalSugar: 4.8, addedSugar: 0, sodium: 55, totalFat: 3.8, saturatedFat: 0.7,
        incompleteFields: [],
        hiddenSugarStatus: 'Natural sugars only',
        source: 'Demo Meal Diary',
        notes: 'Paired with black tea without sugar (Demo)'
      },
      {
        id: 'demo-diary-2',
        date: d0,
        time: '13:30',
        category: 'Lunch',
        foodId: 'moong-daal-chapati-kachumber',
        name: 'Yellow Moong Daal, Whole Wheat Chapati & Salad',
        multiplier: 1,
        quantity: 1,
        pricePKR: 420,
        calories: 415, protein: 18.5, carbohydrates: 61, dietaryFibre: 11.4,
        totalSugar: 4.2, addedSugar: 0, sodium: 520, totalFat: 9.8, saturatedFat: 2.1,
        incompleteFields: ['transFat'],
        hiddenSugarStatus: 'No added sugar reported',
        source: 'Demo Menu Scan',
        notes: 'Requested light oil tarka (Demo)'
      },
      {
        id: 'demo-diary-3',
        date: d1,
        time: '13:45',
        category: 'Lunch',
        foodId: 'chicken-biryani-raita',
        name: 'Chicken Biryani',
        multiplier: 1,
        quantity: 1,
        pricePKR: 680,
        calories: 760, protein: 31, carbohydrates: 88, dietaryFibre: 3.2,
        totalSugar: 5.6, addedSugar: null, sodium: 1180, totalFat: 30.5, saturatedFat: 9.8,
        incompleteFields: ['addedSugar', 'transFat'],
        hiddenSugarStatus: 'Unknown ingredient breakdown',
        source: 'Demo Menu Scan',
        notes: 'Rice-based restaurant lunch (Demo)'
      },
      {
        id: 'demo-diary-4',
        date: d2,
        time: '20:00',
        category: 'Dinner',
        foodId: 'chicken-pulao',
        name: 'Chicken Pulao',
        multiplier: 1,
        quantity: 1,
        pricePKR: 620,
        calories: 650, protein: 28, carbohydrates: 78, dietaryFibre: 2.4,
        totalSugar: 2.5, addedSugar: 0, sodium: 980, totalFat: 24, saturatedFat: 6.8,
        incompleteFields: ['transFat'],
        hiddenSugarStatus: 'No added sugar reported',
        source: 'Demo Menu Scan',
        notes: 'Evening rice dish (Demo)'
      },
      {
        id: 'demo-diary-5',
        date: d3,
        time: '20:15',
        category: 'Dinner',
        foodId: 'grilled-herb-chicken-greens',
        name: 'Grilled Herb Chicken & Steamed Greens',
        multiplier: 1,
        quantity: 1,
        pricePKR: 950,
        calories: 365, protein: 42, carbohydrates: 14, dietaryFibre: 5.2,
        totalSugar: 3.8, addedSugar: 0, sodium: 410, totalFat: 14.5, saturatedFat: 3.1,
        incompleteFields: [],
        hiddenSugarStatus: 'No added sugar reported',
        source: 'Demo Menu Scan',
        notes: 'Grilled protein & vegetables (Demo)'
      },
      {
        id: 'demo-diary-6',
        date: d4,
        time: '13:30',
        category: 'Lunch',
        foodId: 'chicken-tikka-brown-rice-platter',
        name: 'Grilled Chicken Platter with Brown Basmati & Broccoli',
        multiplier: 1,
        quantity: 1,
        pricePKR: 890,
        calories: 445, protein: 39, carbohydrates: 39, dietaryFibre: 6.4,
        totalSugar: 3.1, addedSugar: 0, sodium: 470, totalFat: 13, saturatedFat: 2.6,
        incompleteFields: [],
        hiddenSugarStatus: 'No added sugar reported',
        source: 'Demo Menu Scan',
        notes: 'Controlled portion platter (Demo)'
      }
    ],
    healthLogs: [
      { id: 'demo-g-1', type: 'glucose', value: '116', unit: 'mg/dL', measurementUnit: 'mg/dL', timingContext: 'Fasting', context: 'Morning fasting (Demo)', recordedAt: `${d0} 07:30`, mealId: null },
      { id: 'demo-g-2', type: 'glucose', value: '122', unit: 'mg/dL', measurementUnit: 'mg/dL', timingContext: 'Before meal', context: 'Pre-lunch before Daal & Chapati (Demo)', recordedAt: `${d0} 13:20`, mealId: 'demo-diary-2' },
      { id: 'demo-g-3', type: 'glucose', value: '154', unit: 'mg/dL', measurementUnit: 'mg/dL', timingContext: 'After meal', context: '2h Post-lunch Daal & Chapati (Demo)', recordedAt: `${d0} 15:30`, mealId: 'demo-diary-2', minutesAfterMeal: 120 },
      { id: 'demo-g-4', type: 'glucose', value: '124', unit: 'mg/dL', measurementUnit: 'mg/dL', timingContext: 'Before meal', context: 'Pre-lunch before Chicken Biryani (Demo)', recordedAt: `${d1} 13:30`, mealId: 'demo-diary-3' },
      { id: 'demo-g-5', type: 'glucose', value: '198', unit: 'mg/dL', measurementUnit: 'mg/dL', timingContext: 'After meal', context: '2h Post-lunch Chicken Biryani (Demo)', recordedAt: `${d1} 15:45`, mealId: 'demo-diary-3', minutesAfterMeal: 120 },
      { id: 'demo-g-6', type: 'glucose', value: '121', unit: 'mg/dL', measurementUnit: 'mg/dL', timingContext: 'Before meal', context: 'Pre-dinner before Chicken Pulao (Demo)', recordedAt: `${d2} 19:50`, mealId: 'demo-diary-4' },
      { id: 'demo-g-7', type: 'glucose', value: '186', unit: 'mg/dL', measurementUnit: 'mg/dL', timingContext: 'After meal', context: '2h Post-dinner Chicken Pulao (Demo)', recordedAt: `${d2} 22:00`, mealId: 'demo-diary-4', minutesAfterMeal: 120 },
      { id: 'demo-g-8', type: 'glucose', value: '118', unit: 'mg/dL', measurementUnit: 'mg/dL', timingContext: 'Before meal', context: 'Pre-dinner before Grilled Chicken (Demo)', recordedAt: `${d3} 20:05`, mealId: 'demo-diary-5' },
      { id: 'demo-g-9', type: 'glucose', value: '139', unit: 'mg/dL', measurementUnit: 'mg/dL', timingContext: 'After meal', context: '2h Post-dinner Grilled Chicken (Demo)', recordedAt: `${d3} 22:15`, mealId: 'demo-diary-5', minutesAfterMeal: 120 },

      { id: 'demo-bp-1', type: 'bp', value: '128/80', systolic: 128, diastolic: 80, pulse: 74, timeOfDay: 'Morning', unit: 'mmHg', context: 'Morning seated check (Demo)', recordedAt: `${d0} 08:00` },
      { id: 'demo-bp-2', type: 'bp', value: '132/82', systolic: 132, diastolic: 82, pulse: 76, timeOfDay: 'Evening', unit: 'mmHg', context: 'Evening reading (Demo)', recordedAt: `${d1} 20:30` },
      { id: 'demo-bp-3', type: 'bp', value: '126/78', systolic: 126, diastolic: 78, pulse: 72, timeOfDay: 'Morning', unit: 'mmHg', context: 'Morning rest (Demo)', recordedAt: `${d2} 08:15` },
      { id: 'demo-bp-4', type: 'bp', value: '134/84', systolic: 134, diastolic: 84, pulse: 78, timeOfDay: 'Evening', unit: 'mmHg', context: 'Post-commute (Demo)', recordedAt: `${d4} 19:45` },

      { id: 'demo-hr-1', type: 'heartRate', value: '74', unit: 'bpm', context: 'Resting morning (Demo)', recordedAt: `${d0} 08:05` },
      { id: 'demo-hr-2', type: 'heartRate', value: '72', unit: 'bpm', context: 'Resting morning (Demo)', recordedAt: `${d2} 08:15` },

      { id: 'demo-wt-1', type: 'weight', value: '79.0', unit: 'kg', context: 'Morning check (Demo)', recordedAt: `${d0} 07:45` },
      { id: 'demo-wt-2', type: 'weight', value: '79.4', unit: 'kg', context: 'Weekly check (Demo)', recordedAt: `${d5} 07:45` }
    ],
    medications: [
      {
        id: 'demo-med-1',
        name: 'Metformin',
        treatmentType: 'Oral Medication',
        medType: 'Oral Tablet',
        strength: '500 mg',
        tabletQuantity: '1 tablet',
        amount: '500',
        unit: 'mg',
        insulinName: '',
        insulinType: '',
        insulinUnits: '',
        morningDose: '1 tablet (500 mg)',
        afternoonDose: '',
        eveningDose: '1 tablet (500 mg)',
        bedtimeDose: '',
        frequency: 'Twice daily',
        timing: 'With breakfast & dinner',
        conditionFocus: 'diabetes',
        startDate: d6,
        effectiveDate: d6,
        endDate: '',
        instructions: 'Take after breakfast and dinner as prescribed by clinician (Fictional Demo)',
        reminderTime: '08:30',
        updatedAt: `${d6}T08:00:00Z`
      },
      {
        id: 'demo-med-2',
        name: 'Atorvastatin',
        treatmentType: 'Oral Medication',
        medType: 'Oral Tablet',
        strength: '20 mg',
        tabletQuantity: '1 tablet',
        amount: '20',
        unit: 'mg',
        insulinName: '',
        insulinType: '',
        insulinUnits: '',
        morningDose: '',
        afternoonDose: '',
        eveningDose: '',
        bedtimeDose: '1 tablet (20 mg)',
        frequency: 'Once daily',
        timing: 'Before bedtime',
        conditionFocus: 'heart',
        startDate: d6,
        effectiveDate: d6,
        endDate: '',
        instructions: 'Evening dose as prescribed by clinician (Fictional Demo)',
        reminderTime: '21:30',
        updatedAt: `${d6}T08:00:00Z`
      },
      {
        id: 'demo-med-3',
        name: 'Insulin Glargine (Example Entry)',
        treatmentType: 'Insulin',
        medType: 'Insulin',
        strength: '100 IU/mL',
        tabletQuantity: '',
        amount: '10',
        unit: 'units',
        insulinName: 'Basal Glargine Pen',
        insulinType: 'Long-acting basal',
        insulinUnits: '10',
        morningDose: '',
        afternoonDose: '',
        eveningDose: '',
        bedtimeDose: '10 units',
        frequency: 'Once daily',
        timing: 'Bedtime',
        conditionFocus: 'diabetes',
        startDate: d6,
        effectiveDate: d6,
        endDate: '',
        instructions: 'Follow prescribed dose schedule only (Fictional Demo)',
        reminderTime: '22:00',
        updatedAt: `${d6}T08:00:00Z`
      }
    ],
    medDoseLogs: [
      { id: 'demo-dl-1', medicationId: 'demo-med-1', medNameSnapshot: 'Metformin (500 mg)', doseTaken: '1 tablet (500 mg)', timeSlot: 'morning', date: d0, status: 'taken', loggedAt: `${d0} 08:32` },
      { id: 'demo-dl-2', medicationId: 'demo-med-1', medNameSnapshot: 'Metformin (500 mg)', doseTaken: '1 tablet (500 mg)', timeSlot: 'morning', date: d1, status: 'taken', loggedAt: `${d1} 08:40` },
      { id: 'demo-dl-3', medicationId: 'demo-med-2', medNameSnapshot: 'Atorvastatin (20 mg)', doseTaken: '1 tablet (20 mg)', timeSlot: 'bedtime', date: d1, status: 'taken', loggedAt: `${d1} 21:35` },
      { id: 'demo-dl-4', medicationId: 'demo-med-3', medNameSnapshot: 'Insulin Glargine (Example Entry)', doseTaken: '10 units', timeSlot: 'bedtime', date: d1, status: 'taken', loggedAt: `${d1} 22:05` }
    ],
    activities: [
      { id: 'demo-act-1', type: 'Walking', durationMin: 35, goalMin: 35, date: d0, time: '18:00', preGlucose: '142', postGlucose: '126', notes: 'Evening park walk (Demo)' },
      { id: 'demo-act-2', type: 'Walking', durationMin: 30, goalMin: 35, date: d2, time: '17:45', preGlucose: '', postGlucose: '', notes: 'Brisk pace (Demo)' },
      { id: 'demo-act-3', type: 'Stretching', durationMin: 20, goalMin: 35, date: d4, time: '07:15', preGlucose: '', postGlucose: '', notes: 'Morning mobility routine (Demo)' }
    ],
    reminders: [
      { id: 'demo-rem-1', category: 'medication', title: 'Metformin 500mg — Breakfast dose (Demo)', time: '08:30', frequency: 'Daily', active: true, completedDates: [d0] },
      { id: 'demo-rem-2', category: 'glucose', title: '2-Hour Post-Lunch Glucose Check (Demo)', time: '15:30', frequency: 'Daily', active: true, completedDates: [] },
      { id: 'demo-rem-3', category: 'bp', title: 'Evening Blood Pressure Check (Demo)', time: '20:30', frequency: 'Daily', active: true, completedDates: [] },
      { id: 'demo-rem-4', category: 'activity', title: 'Evening 30-min Brisk Walk (Demo)', time: '18:00', frequency: 'Daily', active: true, completedDates: [] }
    ],
    savedMeals: ['grilled-herb-chicken-greens', 'moong-daal-chapati-kachumber'],
    savedLabels: [
      {
        id: 'demo-label-1',
        productName: 'Wholegrain Digestive Oats Biscuit (Demo Label)',
        category: 'Biscuits',
        servingSize: '2 biscuits (30 g)',
        servingsPerContainer: 8,
        nutrientsPerServing: {
          calories: 142, carbohydrates: 19.5, totalSugar: 6.2, addedSugar: 5.5,
          protein: 2.3, dietaryFibre: 2.1, totalFat: 6.0, saturatedFat: 2.7,
          transFat: 0, sodium: 125, cholesterol: 0, potassium: 75, calcium: 18, iron: 0.9
        },
        ingredients: 'Whole wheat flour (54%), rolled oats (14%), palm oil, cane sugar, invert sugar syrup, malt extract, salt, raising agents.',
        allergens: 'Contains Gluten (Wheat). May contain traces of Milk and Nuts.',
        savedAt: d0
      }
    ],
    familyMembers: [
      { id: 'fam-self', isSelf: true, name: 'Tariq (Self - Demo)', condition: 'both', dietPreference: 'non-veg', allergies: ['Nuts / Peanuts'], restrictions: ['Low sodium'], preferences: 'Grilled BBQ & Daal' },
      { id: 'fam-2', isSelf: false, name: 'Sadia (Spouse - Demo)', condition: 'heart', dietPreference: 'veg', allergies: ['Dairy / Lactose'], restrictions: ['Low saturated fat'], preferences: 'Salads & Lentils' },
      { id: 'fam-3', isSelf: false, name: 'Zain (Son - Demo)', condition: 'wellness', dietPreference: 'non-veg', allergies: [], restrictions: [], preferences: 'Burgers & Grilled Chicken' }
    ],
    basket: [{ foodId: 'salmon-quinoa-harvest-bowl', multiplier: 1, quantity: 1 }],
    scans: [
      {
        id: 'demo-scan-1',
        title: 'Lahore Darbar Demo Menu (18 dishes)',
        date: d0,
        itemCount: 18,
        source: 'Demo Pakistani Menu'
      }
    ],
    dietPlan: null,
    postMealTimers: [
      {
        id: 'demo-pmt-1',
        isDemo: true,
        isAcceleratedDemo: false,
        status: 'active',
        mealDiaryId: 'demo-diary-6',
        mealName: 'Grilled Chicken Platter with Brown Basmati & Broccoli (Demo)',
        foodId: 'chicken-tikka-brown-rice-platter',
        mealStartMs: Date.now() - 25 * 60 * 1000,
        intervalMinutes: 120,
        targetCheckMs: Date.now() + 95 * 60 * 1000,
        beforeGlucoseMgDl: 122,
        beforeGlucoseRaw: 122,
        beforeGlucoseUnit: 'mg/dL',
        medicationTakenNote: 'Metformin 500 mg logged (Morning dose)',
        activityNote: 'No activity logged yet',
        calories: 445,
        carbohydrates: 39,
        dietaryFibre: 6.4,
        addedSugar: 0,
        protein: 39,
        totalFat: 13,
        sodium: 470,
        portionMultiplier: 1,
        notified: false,
        completedAt: null
      }
    ]
  };
}

/**
 * Safely migrates legacy Phase 1/2 profile objects into the Phase 3 4-step schema.
 */
export function migrateProfile(raw) {
  if (!raw) return null;
  const cuisines = Array.isArray(raw.preferredCuisines) && raw.preferredCuisines.length
    ? raw.preferredCuisines
    : (raw.preferredCuisine ? [raw.preferredCuisine.split('&')[0].trim()] : ['Pakistani']);

  return {
    gender: '',
    preferredLanguage: 'English',
    diabetesType: '',
    highBP: false,
    highCholesterol: false,
    restrictions: [],
    preferredCuisines: cuisines,
    spicePreference: 'Medium',
    dislikedFoods: [],
    healthGoal: raw.condition === 'wellness' ? 'General wellness' : 'Weight maintenance',
    activityPreference: 'Walking',
    activityLevel: 'Moderate',
    dailyActivityGoalMin: 30,
    preferredMealsPerDay: 4,
    glucoseTargets: { fastingMin: '', fastingMax: '', postMealMax: '' },
    bpTargets: { systolicMax: '', diastolicMax: '' },
    verbatimCarePlan: { clinicianName: '', clinicianPhone: '', correctionPlanVerbatim: '', bpCarePlanVerbatim: '', generalNotes: '' },
    ...raw,
    verbatimCarePlan: {
      clinicianName: '', clinicianPhone: '', correctionPlanVerbatim: '', bpCarePlanVerbatim: '', generalNotes: '',
      ...(raw.verbatimCarePlan || {})
    },
    clinicianTargets: {
      calories: '', carbsG: '', sodiumMg: '', sugarG: '', proteinG: '', fibreG: '',
      ...(raw.clinicianTargets || {})
    }
  };
}

export function hasStorageConsent() {
  try {
    return localStorage.getItem(KEYS.CONSENT) === 'true';
  } catch {
    return false;
  }
}

export function setStorageConsent(consent) {
  try {
    if (consent) {
      localStorage.setItem(KEYS.CONSENT, 'true');
    } else {
      localStorage.removeItem(KEYS.CONSENT);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function getThemePreference() {
  try {
    const saved = localStorage.getItem(KEYS.THEME);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore
  }
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function setThemePreference(theme) {
  try {
    localStorage.setItem(KEYS.THEME, theme);
  } catch {
    // Ignore
  }
}

export function enterDemoMode() {
  isDemoMode = true;
  sessionStore = buildDemoSeed();
  return sessionStore.profile;
}

export function resetDemoMode() {
  return enterDemoMode();
}

export function exitDemoMode() {
  isDemoMode = false;
  sessionStore = {
    profile: null,
    healthLogs: [],
    medications: [],
    medDoseLogs: [],
    activities: [],
    mealDiary: [],
    savedLabels: [],
    familyMembers: [],
    reminders: [],
    savedMeals: [],
    basket: [],
    scans: [],
    dietPlan: null,
    postMealTimers: []
  };
}

export function getIsDemoMode() {
  return isDemoMode;
}

export function snapshotSessionState() {
  return {
    wasDemo: isDemoMode,
    sessionStore: structuredClone(sessionStore),
    hash: window.location.hash || '#/landing'
  };
}

export function restoreSessionState(snap) {
  if (!snap) {
    exitDemoMode();
    return;
  }
  isDemoMode = Boolean(snap.wasDemo);
  sessionStore = structuredClone(snap.sessionStore);
}

function readPersisted(key, fallback) {
  if (isDemoMode || !hasStorageConsent()) return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writePersisted(key, value) {
  if (isDemoMode || !hasStorageConsent()) return false;
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadProfile() {
  if (isDemoMode) return migrateProfile(sessionStore.profile);
  const persisted = readPersisted(KEYS.PROFILE, null);
  if (persisted) {
    sessionStore.profile = migrateProfile(persisted);
    return sessionStore.profile;
  }
  return migrateProfile(sessionStore.profile);
}

export function saveProfile(profile, persistConsent) {
  isDemoMode = false;
  setStorageConsent(Boolean(persistConsent));
  const cleanProfile = migrateProfile({
    ...profile,
    isDemo: false,
    consentGiven: Boolean(persistConsent),
    updatedAt: new Date().toISOString()
  });
  sessionStore.profile = cleanProfile;

  if (persistConsent) {
    writePersisted(KEYS.PROFILE, cleanProfile);
    writePersisted(KEYS.HEALTH_LOGS, sessionStore.healthLogs);
    writePersisted(KEYS.MEDICATIONS, sessionStore.medications);
    writePersisted(KEYS.MED_LOGS, sessionStore.medDoseLogs);
    writePersisted(KEYS.ACTIVITIES, sessionStore.activities);
    writePersisted(KEYS.MEAL_DIARY, sessionStore.mealDiary);
    writePersisted(KEYS.SAVED_LABELS, sessionStore.savedLabels);
    writePersisted(KEYS.FAMILY, sessionStore.familyMembers);
    writePersisted(KEYS.REMINDERS, sessionStore.reminders);
    writePersisted(KEYS.SAVED_MEALS, sessionStore.savedMeals);
    writePersisted(KEYS.BASKET, sessionStore.basket);
    writePersisted(KEYS.DIET_PLAN, sessionStore.dietPlan);
    writePersisted(KEYS.POST_MEAL_TIMERS, sessionStore.postMealTimers);
  }
  return cleanProfile;
}

/**
 * Updates clinician care plan / targets on the active session or consented local profile cleanly.
 */
export function updateProfileCarePlan({ verbatimCarePlan = null, glucoseTargets = null, bpTargets = null } = {}) {
  const existing = loadProfile() || {};
  const merged = migrateProfile({
    ...existing,
    ...(glucoseTargets ? { glucoseTargets: { ...(existing.glucoseTargets || {}), ...glucoseTargets } } : {}),
    ...(bpTargets ? { bpTargets: { ...(existing.bpTargets || {}), ...bpTargets } } : {}),
    ...(verbatimCarePlan ? { verbatimCarePlan: { ...(existing.verbatimCarePlan || {}), ...verbatimCarePlan } } : {}),
    updatedAt: new Date().toISOString()
  });
  sessionStore.profile = merged;
  if (!isDemoMode && hasStorageConsent()) {
    writePersisted(KEYS.PROFILE, merged);
  }
  return merged;
}

export function getHealthLogs() {
  return isDemoMode ? sessionStore.healthLogs : (hasStorageConsent() ? readPersisted(KEYS.HEALTH_LOGS, sessionStore.healthLogs) : sessionStore.healthLogs);
}
export function saveHealthLogs(logs) {
  sessionStore.healthLogs = logs;
  writePersisted(KEYS.HEALTH_LOGS, logs);
}

export function getMedications() {
  return isDemoMode ? sessionStore.medications : (hasStorageConsent() ? readPersisted(KEYS.MEDICATIONS, sessionStore.medications) : sessionStore.medications);
}
export function saveMedications(meds) {
  sessionStore.medications = meds;
  writePersisted(KEYS.MEDICATIONS, meds);
}

export function getMedDoseLogs() {
  return isDemoMode ? sessionStore.medDoseLogs : (hasStorageConsent() ? readPersisted(KEYS.MED_LOGS, sessionStore.medDoseLogs) : sessionStore.medDoseLogs);
}
export function saveMedDoseLogs(logs) {
  sessionStore.medDoseLogs = logs;
  writePersisted(KEYS.MED_LOGS, logs);
}

export function getActivityLogs() {
  return isDemoMode ? sessionStore.activities : (hasStorageConsent() ? readPersisted(KEYS.ACTIVITIES, sessionStore.activities) : sessionStore.activities);
}
export function saveActivityLogs(logs) {
  sessionStore.activities = logs;
  writePersisted(KEYS.ACTIVITIES, logs);
}

export function getMealDiary() {
  return isDemoMode ? sessionStore.mealDiary : (hasStorageConsent() ? readPersisted(KEYS.MEAL_DIARY, sessionStore.mealDiary) : sessionStore.mealDiary);
}
export function saveMealDiary(entries) {
  sessionStore.mealDiary = entries;
  writePersisted(KEYS.MEAL_DIARY, entries);
}

export function getSavedLabels() {
  return isDemoMode ? sessionStore.savedLabels : (hasStorageConsent() ? readPersisted(KEYS.SAVED_LABELS, sessionStore.savedLabels) : sessionStore.savedLabels);
}
export function saveSavedLabels(labels) {
  sessionStore.savedLabels = labels;
  writePersisted(KEYS.SAVED_LABELS, labels);
}

export function getFamilyMembers() {
  return isDemoMode ? sessionStore.familyMembers : (hasStorageConsent() ? readPersisted(KEYS.FAMILY, sessionStore.familyMembers) : sessionStore.familyMembers);
}
export function saveFamilyMembers(members) {
  sessionStore.familyMembers = members;
  writePersisted(KEYS.FAMILY, members);
}

export function getReminders() {
  return isDemoMode ? sessionStore.reminders : (hasStorageConsent() ? readPersisted(KEYS.REMINDERS, sessionStore.reminders) : sessionStore.reminders);
}
export function saveReminders(reminders) {
  sessionStore.reminders = reminders;
  writePersisted(KEYS.REMINDERS, reminders);
}

export function getSavedMealIds() {
  return isDemoMode ? sessionStore.savedMeals : (hasStorageConsent() ? readPersisted(KEYS.SAVED_MEALS, sessionStore.savedMeals) : sessionStore.savedMeals);
}
export function saveSavedMealIds(ids) {
  sessionStore.savedMeals = ids;
  writePersisted(KEYS.SAVED_MEALS, ids);
}

export function getBasketItems() {
  return isDemoMode ? sessionStore.basket : (hasStorageConsent() ? readPersisted(KEYS.BASKET, sessionStore.basket) : sessionStore.basket);
}
export function saveBasketItems(items) {
  sessionStore.basket = items;
  writePersisted(KEYS.BASKET, items);
}

export function getRecentScans() {
  return isDemoMode ? sessionStore.scans : (hasStorageConsent() ? readPersisted(KEYS.SCANS, sessionStore.scans) : sessionStore.scans);
}
export function saveRecentScans(scans) {
  sessionStore.scans = scans;
  writePersisted(KEYS.SCANS, scans);
}

export function getDietPlan() {
  return isDemoMode ? sessionStore.dietPlan : (hasStorageConsent() ? readPersisted(KEYS.DIET_PLAN, sessionStore.dietPlan) : sessionStore.dietPlan);
}
export function saveDietPlan(plan) {
  sessionStore.dietPlan = plan;
  writePersisted(KEYS.DIET_PLAN, plan);
}

export function getPostMealTimers() {
  return isDemoMode ? sessionStore.postMealTimers : (hasStorageConsent() ? readPersisted(KEYS.POST_MEAL_TIMERS, sessionStore.postMealTimers) : sessionStore.postMealTimers);
}
export function savePostMealTimers(timers) {
  sessionStore.postMealTimers = timers;
  writePersisted(KEYS.POST_MEAL_TIMERS, timers);
}

export function deleteAllHealthRecords() {
  sessionStore.healthLogs = [];
  sessionStore.medications = [];
  sessionStore.medDoseLogs = [];
  sessionStore.activities = [];
  sessionStore.mealDiary = [];
  sessionStore.reminders = [];
  sessionStore.postMealTimers = [];
  [KEYS.HEALTH_LOGS, KEYS.MEDICATIONS, KEYS.MED_LOGS, KEYS.ACTIVITIES, KEYS.MEAL_DIARY, KEYS.REMINDERS, KEYS.POST_MEAL_TIMERS].forEach((k) => {
    try { localStorage.removeItem(k); } catch { /* ignore */ }
  });
}

export function exportAllPersonalData() {
  return {
    exportedAt: new Date().toISOString(),
    isDemoMode,
    profile: loadProfile(),
    mealDiary: getMealDiary(),
    healthLogs: getHealthLogs(),
    medications: getMedications(),
    medDoseLogs: getMedDoseLogs(),
    activities: getActivityLogs(),
    reminders: getReminders(),
    savedLabels: getSavedLabels(),
    savedMeals: getSavedMealIds(),
    dietPlan: getDietPlan(),
    postMealTimers: getPostMealTimers()
  };
}

export function deleteAllPersonalData() {
  isDemoMode = false;
  sessionStore = {
    profile: null,
    healthLogs: [],
    medications: [],
    medDoseLogs: [],
    activities: [],
    mealDiary: [],
    savedLabels: [],
    familyMembers: [],
    reminders: [],
    savedMeals: [],
    basket: [],
    scans: [],
    dietPlan: null,
    postMealTimers: []
  };
  try {
    Object.values(KEYS).forEach((key) => {
      if (key !== KEYS.THEME) localStorage.removeItem(key);
    });
  } catch {
    // Ignore
  }
}
