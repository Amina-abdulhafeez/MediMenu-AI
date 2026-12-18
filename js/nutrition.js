/**
 * MediMenu AI — Nutrition Data Loader, FDA %DV Guidelines, Portion Calculator & Dynamic Insights (js/nutrition.js)
 * CRITICAL RULE: Missing nutritional values (null / undefined) are NEVER treated as 0.
 */

let cachedDatabase = null;

export const NUTRIENT_LABELS = {
  calories: { label: 'Calories', unit: 'kcal', fdaDv: null },
  carbohydrates: { label: 'Carbohydrates', unit: 'g', fdaDv: 275 },
  protein: { label: 'Protein', unit: 'g', fdaDv: 50 },
  dietaryFibre: { label: 'Dietary Fibre', unit: 'g', fdaDv: 28 },
  totalSugar: { label: 'Total Sugar', unit: 'g', fdaDv: null },
  addedSugar: { label: 'Added Sugar', unit: 'g', fdaDv: 50 },
  totalFat: { label: 'Total Fat', unit: 'g', fdaDv: 78 },
  saturatedFat: { label: 'Saturated Fat', unit: 'g', fdaDv: 20 },
  transFat: { label: 'Trans Fat', unit: 'g', fdaDv: null },
  sodium: { label: 'Sodium', unit: 'mg', fdaDv: 2300 },
  cholesterol: { label: 'Cholesterol', unit: 'mg', fdaDv: 300 },
  potassium: { label: 'Potassium', unit: 'mg', fdaDv: 4700 },
  calcium: { label: 'Calcium', unit: 'mg', fdaDv: 1300 },
  iron: { label: 'Iron', unit: 'mg', fdaDv: 18 }
};

export async function loadFoodDatabase() {
  if (cachedDatabase) return cachedDatabase;
  const dbUrl = new URL('../data/foods.json', import.meta.url).href;
  const response = await fetch(dbUrl);
  if (!response.ok) {
    throw new Error(`Failed to load local nutrition database (${response.status})`);
  }
  const data = await response.json();
  cachedDatabase = data.foods || [];
  return cachedDatabase;
}

export function getCachedFoods() {
  return cachedDatabase || [];
}

export function scaleNutrientValue(value, multiplier = 1) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return null;
  const safeMult = Number(multiplier);
  if (!Number.isFinite(safeMult) || safeMult <= 0) return null;
  return Number((Number(value) * safeMult).toFixed(1));
}

export function scaleFoodNutrients(food, multiplier = 1) {
  const scaled = {};
  const src = food?.nutrients || {};
  Object.keys(NUTRIENT_LABELS).forEach((key) => {
    scaled[key] = scaleNutrientValue(src[key], multiplier);
  });
  return scaled;
}

export function formatNutrientDisplay(value, unit = '') {
  if (value === null || value === undefined) {
    return 'Unavailable';
  }
  return unit ? `${value} ${unit}` : String(value);
}

/**
 * Classifies per-serving nutrient levels strictly using documented FDA % Daily Value thresholds
 * (<=5% DV = Low, 6-19% DV = Moderate, >=20% DV = High) ONLY for nutrients with established FDA DVs.
 * Nutrients without established FDA Daily Values (calories, totalSugar, transFat) never receive Low/Moderate/High DV badges.
 */
export function classifyNutrientLevel(nutrientKey, value) {
  if (value === null || value === undefined) {
    return {
      level: 'unavailable',
      label: 'Unavailable',
      badgeClass: 'badge-neutral',
      dvPct: null,
      barPct: 0,
      hasFdaDv: Boolean(NUTRIENT_LABELS[nutrientKey]?.fdaDv)
    };
  }

  const meta = NUTRIENT_LABELS[nutrientKey];
  if (!meta || !meta.fdaDv) {
    const approxRef = nutrientKey === 'calories' ? 2000 : nutrientKey === 'totalSugar' ? 50 : 2;
    const barPct = Math.min(100, Math.round((Number(value) / approxRef) * 100));
    return {
      level: 'neutral',
      label: 'No FDA %DV',
      badgeClass: 'badge-neutral',
      dvPct: null,
      barPct,
      hasFdaDv: false
    };
  }

  const dvPct = Math.round((Number(value) / meta.fdaDv) * 100);
  const barPct = Math.min(100, dvPct);

  // Beneficial nutrients (protein, dietaryFibre, potassium, calcium, iron): High is positive
  const beneficial = ['protein', 'dietaryFibre', 'potassium', 'calcium', 'iron'].includes(nutrientKey);

  if (dvPct <= 5) {
    return {
      level: beneficial ? 'moderate' : 'low',
      label: `Low (${dvPct}% DV)`,
      badgeClass: beneficial ? 'badge-neutral' : 'badge-mint',
      dvPct,
      barPct,
      hasFdaDv: true
    };
  }
  if (dvPct >= 20) {
    return {
      level: beneficial ? 'low' : 'high',
      label: `High (${dvPct}% DV)`,
      badgeClass: beneficial ? 'badge-mint' : 'badge-coral',
      dvPct,
      barPct,
      hasFdaDv: true
    };
  }
  return {
    level: 'moderate',
    label: `Moderate (${dvPct}% DV)`,
    badgeClass: 'badge-amber',
    dvPct,
    barPct,
    hasFdaDv: true
  };
}

export function getDailyTargets(profile) {
  const custom = profile?.clinicianTargets || {};
  const condition = profile?.condition || 'both';
  return {
    calories: Number(custom.calories) || (condition === 'wellness' ? 2000 : 1900),
    proteinG: Number(custom.proteinG) || 80,
    carbsG: Number(custom.carbsG) || (condition === 'heart' || condition === 'wellness' ? 215 : 175),
    fibreG: Number(custom.fibreG) || 28,
    sodiumMg: Number(custom.sodiumMg) || (condition === 'diabetes' ? 1800 : condition === 'wellness' ? 2000 : 1500),
    sugarG: Number(custom.sugarG) || (condition === 'wellness' ? 35 : 30)
  };
}

export function getProvenanceBadge(foodOrType, confidence) {
  const typeVal = typeof foodOrType === 'object'
    ? (foodOrType.nutritionType || foodOrType.provenance || 'estimated')
    : foodOrType;
  const confVal = typeof foodOrType === 'object' ? (foodOrType.dataConfidence || 'moderate') : confidence;

  if (typeVal === 'unknown' || confVal === 'low') {
    return { text: 'Incomplete / Unverified Data', className: 'badge-amber' };
  }
  if (typeVal === 'published' || typeVal === 'verified') {
    return { text: 'Published Reference Data', className: 'badge-mint' };
  }
  return { text: 'Estimated Recipe Data', className: 'badge-info' };
}

/**
 * Generates dynamic, dish-specific Heart Health & Diabetes insights directly from
 * scaled nutrient quantities, ingredients, cooking method, and user targets.
 */
export function generateHealthInsights(food, scaledNutrients, profile) {
  const n = scaledNutrients || food?.nutrients || {};
  const targets = getDailyTargets(profile);
  const method = (food?.cookingMethod || 'Prepared').toLowerCase();
  const ingredientsText = (food?.ingredients || []).join(', ');
  const mods = food?.suggestedModifications || [];

  // ---- HEART HEALTH INSIGHTS ----
  const heartPositives = [];
  const heartConcerns = [];

  if (n.sodium !== null) {
    const naDv = Math.round((n.sodium / 2300) * 100);
    const targetPct = Math.round((n.sodium / targets.sodiumMg) * 100);
    if (n.sodium <= 115) {
      heartPositives.push(`Very low sodium (${n.sodium} mg, ${naDv}% FDA DV).`);
    } else if (n.sodium <= 460) {
      heartPositives.push(`Moderate sodium (${n.sodium} mg, ${naDv}% FDA DV; ~${targetPct}% of your ${targets.sodiumMg} mg daily reference).`);
    } else {
      heartConcerns.push(`High sodium load (${n.sodium} mg, ${naDv}% FDA DV; ~${targetPct}% of your ${targets.sodiumMg} mg daily target).`);
    }
  } else {
    heartConcerns.push('Sodium data is unavailable for this item; restaurant seasoning salt cannot be estimated.');
  }

  if (n.saturatedFat !== null) {
    const satDv = Math.round((n.saturatedFat / 20) * 100);
    if (n.saturatedFat <= 2.5) {
      heartPositives.push(`Low saturated fat (${n.saturatedFat} g, ${satDv}% FDA DV).`);
    } else if (n.saturatedFat >= 5) {
      heartConcerns.push(`Elevated saturated fat (${n.saturatedFat} g, ${satDv}% FDA DV).`);
    }
  } else {
    heartConcerns.push('Saturated fat information is unavailable.');
  }

  if (n.transFat !== null) {
    if (n.transFat === 0) heartPositives.push('Reported trans fat is 0 g in reference composition.');
    else if (n.transFat > 0) heartConcerns.push(`Contains ${n.transFat} g trans fat; limit commercial frying/shortening oils.`);
  } else {
    heartConcerns.push('Trans fat is unavailable (common where restaurant ghee/shortening varies).');
  }

  if (n.potassium !== null && n.potassium >= 470) {
    heartPositives.push(`Good potassium source (${n.potassium} mg, ${Math.round((n.potassium / 4700) * 100)}% FDA DV).`);
  }
  if (n.dietaryFibre !== null && n.dietaryFibre >= 5) {
    heartPositives.push(`Provides ${n.dietaryFibre} g dietary fibre.`);
  }
  if (['deep-fried', 'pan-fried'].includes(method)) {
    heartConcerns.push(`${food.cookingMethod} preparation typically adds frying oils and higher energy density.`);
  } else if (['grilled', 'steamed', 'boiled', 'raw / fresh', 'roasted'].includes(method)) {
    heartPositives.push(`${food.cookingMethod} preparation avoids heavy deep-frying fat.`);
  }

  const sodiumConsideration = n.sodium === null
    ? 'Sodium is unavailable; ask staff to prepare with minimal added salt or soy sauce.'
    : `${n.sodium} mg sodium per selected portion (~${Math.round((n.sodium / targets.sodiumMg) * 100)}% of ${targets.sodiumMg} mg/day target).`;

  const satFatConsideration = n.saturatedFat === null
    ? 'Saturated fat is unavailable; check whether butter, cream, or ghee is used.'
    : `${n.saturatedFat} g saturated fat (${Math.round((n.saturatedFat / 20) * 100)}% of 20 g FDA DV).`;

  // ---- DIABETES INSIGHTS ----
  let carbConsideration = 'Carbohydrate value is unavailable; verify flour/rice/sugar ingredients before ordering.';
  if (n.carbohydrates !== null) {
    const netCarbs = n.dietaryFibre !== null ? Math.max(0, Number((n.carbohydrates - n.dietaryFibre).toFixed(1))) : null;
    const targetPct = Math.round((n.carbohydrates / targets.carbsG) * 100);
    carbConsideration = `${n.carbohydrates} g total carbs (~${targetPct}% of ${targets.carbsG} g/day target` +
      (netCarbs !== null ? `; ~${netCarbs} g net carbs after subtracting ${n.dietaryFibre} g fibre).` : ').');
  }

  let fibreBenefit = 'Dietary fibre value is unavailable.';
  if (n.dietaryFibre !== null) {
    if (n.dietaryFibre >= 5.6) {
      fibreBenefit = `High fibre (${n.dietaryFibre} g, ${Math.round((n.dietaryFibre / 28) * 100)}% DV) helps slow carbohydrate digestion alongside ingredients (${ingredientsText || 'whole foods'}).`;
    } else if (n.dietaryFibre >= 2.5) {
      fibreBenefit = `Moderate fibre (${n.dietaryFibre} g); pairing with a leafy salad can improve satiety.`;
    } else {
      fibreBenefit = `Low fibre (${n.dietaryFibre} g); refined grains or liquids may absorb rapidly without a high-fibre side.`;
    }
  }

  let addedSugarNote = 'Added sugar breakdown is unavailable for this restaurant item.';
  if (n.addedSugar !== null) {
    const pctTarget = Math.round((n.addedSugar / targets.sugarG) * 100);
    addedSugarNote = n.addedSugar === 0
      ? '0 g added sugar reported in reference nutrition.'
      : `${n.addedSugar} g added sugar (${Math.round((n.addedSugar / 50) * 100)}% FDA DV; ~${pctTarget}% of ${targets.sugarG} g/day goal).`;
  }

  let portionGuidance = 'Use 0.5x–1x portion while monitoring total daily carbohydrates.';
  if (n.carbohydrates !== null) {
    if (n.carbohydrates > 55 || (n.addedSugar !== null && n.addedSugar > 15)) {
      portionGuidance = `Consider a 0.5x serving or sharing to keep meal carbohydrates closer to ~${Math.round(n.carbohydrates * 0.5)} g.`;
    } else if (n.carbohydrates <= 25 && (n.protein || 0) >= 15) {
      portionGuidance = `Lower carbohydrate density (${n.carbohydrates} g) with ${n.protein} g protein at this serving size.`;
    } else {
      portionGuidance = `At ${n.carbohydrates} g carbs, balance against other starches (roti, rice, sweet drinks) in the same meal.`;
    }
  }

  let wellnessBalance = null;
  if (profile?.condition === 'wellness') {
    const proNote = n.protein !== null ? `${n.protein} g protein` : 'protein N/A';
    const fibNote = n.dietaryFibre !== null ? `${n.dietaryFibre} g fibre` : 'fibre N/A';
    const calNote = n.calories !== null ? `${n.calories} kcal` : 'calories N/A';
    wellnessBalance = {
      summary: `Provides ${calNote} (${proNote}, ${fibNote}) via ${food?.cookingMethod || 'standard'} preparation.`,
      balanceNote: n.addedSugar !== null && n.addedSugar > 12
        ? `Contains ${n.addedSugar} g added sugar; balancing with whole foods or a 0.5x treat portion works well.`
        : 'Balanced everyday choice; pair with fresh vegetables or whole grains for sustained energy.',
      modifications: mods.length ? mods : ['Enjoy mindfully with a fresh salad or water on the side.']
    };
  }

  return {
    isWellness: profile?.condition === 'wellness',
    wellness: wellnessBalance,
    heart: {
      positives: heartPositives,
      concerns: heartConcerns,
      sodiumConsideration,
      satFatConsideration,
      modifications: mods.length ? mods : ['Request light oil/salt preparation and dressings on the side.']
    },
    diabetes: {
      carbConsideration,
      fibreBenefit,
      addedSugarNote,
      portionGuidance,
      modifications: mods.length ? mods : ['Ask for unsweetened preparation and pair with fibrous vegetables.']
    }
  };
}

/**
 * Resolves the highest-quality real photographic food cutout for matching culinary categories,
 * falling back cleanly to the dish record's default asset for beverages/packaged items.
 */
export function getFoodVisualSrc(food) {
  if (!food) return 'assets/images/food/dish-tikka-photo.webp';
  const name = `${food.name || ''} ${food.id || ''}`.toLowerCase();
  const cat = String(food.category || '').toLowerCase();

  if (/\bbiryani\b|\bpulao\b|\bfried rice\b/.test(name)) return 'assets/images/food/dish-biryani-photo.webp';
  if (/\bsalmon\b|\bgrilled fish\b|\bfish\b/.test(name)) return 'assets/images/food/dish-salmon-photo.webp';
  if (/\bfruit\b|\bmango\b(?! shake)|\bapple\b|\bmelon\b|\bberries\b/.test(name)) return 'assets/images/food/dish-fruit-photo.webp';
  if (/\bsalad\b|\bkachumber\b|\bgreens\b|\bbhindi\b|\bmixed veg|\bpalak\b/.test(name) || cat.includes('salad')) {
    return 'assets/images/food/dish-salad-photo.webp';
  }
  if (cat.includes('breakfast') || /\boats\b|\bomelette\b|\begg\b|\bbread\b|\bpancake\b|\bhalwa puri\b/.test(name)) {
    return 'assets/images/food/dish-breakfast-photo.webp';
  }
  if (/\btikka\b|\bkarahi\b|\bhandi\b|\bgrilled chicken\b|\bsteak\b|\bkebab\b|\bboti\b|\bnihari\b|\bhaleem\b/.test(name)) {
    return 'assets/images/food/dish-tikka-photo.webp';
  }
  return food.image || 'assets/images/food/dish-tikka-photo.webp';
}
