/**
 * MediMenu AI — Personalized Explainable Food Ranking, FDA DV Detail Modal, Portion Calculator & KNN Alternatives (js/ranking.js)
 * Educational decision-support heuristics only — never medical safety or diagnosis.
 */

import {
  classifyNutrientLevel,
  formatNutrientDisplay,
  generateHealthInsights,
  getDailyTargets,
  getFoodVisualSrc,
  getProvenanceBadge,
  NUTRIENT_LABELS,
  scaleFoodNutrients
} from './nutrition.js';
import { loadProfile } from './storage.js';
import { detectHiddenSugars, renderHiddenSugarCardHTML } from './sugardetector.js';
import { escapeHTML, formatPKR, iconSVG, showToast } from './utils.js';

const CORE_NUTRIENTS = [
  'calories',
  'carbohydrates',
  'protein',
  'dietaryFibre',
  'addedSugar',
  'saturatedFat',
  'transFat',
  'sodium'
];

const KNN_FEATURES = [
  { key: 'calories', weight: 1.0 },
  { key: 'carbohydrates', weight: 1.2 },
  { key: 'protein', weight: 1.0 },
  { key: 'dietaryFibre', weight: 1.1 },
  { key: 'sodium', weight: 1.2 },
  { key: 'saturatedFat', weight: 1.1 },
  { key: 'addedSugar', weight: 1.0 }
];

export function matchUserAllergens(food, userAllergies = []) {
  const tokens = (userAllergies || []).flatMap((a) => {
    const low = String(a).toLowerCase();
    const out = [low];
    if (low.includes('nut') || low.includes('peanut')) out.push('nuts', 'peanuts');
    if (low.includes('dairy') || low.includes('lactose') || low.includes('milk')) out.push('dairy');
    if (low.includes('gluten') || low.includes('wheat')) out.push('gluten');
    if (low.includes('fish') || low.includes('shellfish')) out.push('fish', 'shellfish');
    if (low.includes('egg')) out.push('egg', 'eggs');
    if (low.includes('soy')) out.push('soy');
    if (low.includes('sesame')) out.push('sesame');
    return out;
  });
  return (food?.allergens || []).filter((fa) => tokens.includes(fa.toLowerCase()));
}

export function checkFoodDietCompatibility(food, profile) {
  const dietPref = (profile?.dietPreference || 'none').toLowerCase();
  const foodAllergens = (food?.allergens || []).map((a) => a.toLowerCase());
  let dietMismatch = false;
  let dietReason = '';

  if (dietPref === 'veg' && food?.dietType === 'non-veg') {
    dietMismatch = true;
    dietReason = 'Non-vegetarian dish conflicts with Vegetarian preference';
  } else if (dietPref === 'vegan') {
    if (food?.dietType === 'non-veg' || foodAllergens.some((a) => ['dairy', 'egg', 'fish', 'shellfish'].includes(a))) {
      dietMismatch = true;
      dietReason = 'Contains animal/dairy/egg ingredients (conflicts with Vegan preference)';
    }
  }

  const disliked = (profile?.dislikedFoods || []).map((d) => d.toLowerCase().trim()).filter(Boolean);
  const dishText = `${food?.name || ''} ${(food?.ingredients || []).join(' ')}`.toLowerCase();
  const matchedDisliked = disliked.filter((d) => dishText.includes(d));

  return { dietMismatch, dietReason, matchedDisliked };
}

/**
 * Computes an explainable normalized weighted educational score (0..100) for a food
 * based on the patient's profile, clinician targets, cooking method, and data completeness.
 */
function clamp01(val) {
  return Math.max(0, Math.min(1, val));
}

export function scoreFoodForProfile(food, profileInput = null, multiplier = 1) {
  const profile = profileInput || loadProfile() || { condition: 'both', dietPreference: 'none', allergies: [] };
  const condition = profile.condition || 'both';
  const targets = getDailyTargets(profile);
  const n = scaleFoodNutrients(food, multiplier);

  // Per-meal reference allowances derived from patient targets (~1/3 of daily allowance)
  const mealCarbCap = Math.max(30, targets.carbsG / 3);
  const mealSugarCap = Math.max(6, targets.sugarG / 3);
  const mealFibreGoal = Math.max(6, targets.fibreG / 3);
  const mealSodiumCap = Math.max(350, targets.sodiumMg / 3);
  const mealProteinGoal = Math.max(20, targets.proteinG / 3);

  // Sub-scores in 0..100 (null if data missing)
  const carbScore = n.carbohydrates !== null
    ? (1 - clamp01(n.carbohydrates / (mealCarbCap * 1.65))) * 100
    : null;
  const sugarScore = n.addedSugar !== null
    ? (1 - clamp01(n.addedSugar / (mealSugarCap * 2.5))) * 100
    : null;
  const fibreScore = n.dietaryFibre !== null
    ? clamp01(n.dietaryFibre / mealFibreGoal) * 100
    : null;
  const proteinScore = n.protein !== null
    ? clamp01(n.protein / mealProteinGoal) * 100
    : null;

  const sodiumScore = n.sodium !== null
    ? (1 - clamp01(n.sodium / (mealSodiumCap * 2.2))) * 100
    : null;
  const satFatScore = n.saturatedFat !== null
    ? (1 - clamp01(n.saturatedFat / 15)) * 100
    : null;
  const transFatScore = n.transFat !== null
    ? (n.transFat === 0 ? 100 : n.transFat < 0.5 ? 55 : 10)
    : null;
  const potassiumScore = n.potassium !== null
    ? clamp01(n.potassium / 900) * 100
    : null;

  const method = (food.cookingMethod || '').toLowerCase();
  const methodScore = ['grilled', 'steamed', 'boiled', 'raw / fresh', 'roasted', 'brewed'].includes(method)
    ? 92
    : method === 'baked'
      ? 72
      : ['stir-fried', 'simmered', 'blended'].includes(method)
        ? 58
        : ['deep-fried', 'pan-fried'].includes(method)
          ? 24
          : 50;

  let components = [];
  if (condition === 'diabetes') {
    components = [
      { label: 'Carbs', score: carbScore, weight: 0.36 },
      { label: 'Added Sugar', score: sugarScore, weight: 0.26 },
      { label: 'Fibre', score: fibreScore, weight: 0.22 },
      { label: 'Protein Balance', score: proteinScore, weight: 0.16 }
    ];
  } else if (condition === 'heart') {
    components = [
      { label: 'Sodium', score: sodiumScore, weight: 0.34 },
      { label: 'Saturated Fat', score: satFatScore, weight: 0.28 },
      { label: 'Trans Fat', score: transFatScore, weight: 0.12 },
      { label: 'Fibre & Potassium', score: fibreScore !== null ? (fibreScore * 0.65 + (potassiumScore ?? fibreScore) * 0.35) : potassiumScore, weight: 0.14 },
      { label: 'Cooking Method', score: methodScore, weight: 0.12 }
    ];
  } else if (condition === 'wellness') {
    const calScore = n.calories !== null ? (1 - clamp01(Math.max(0, n.calories - 450) / 550)) * 100 : null;
    components = [
      { label: 'Protein Balance', score: proteinScore, weight: 0.22 },
      { label: 'Dietary Fibre', score: fibreScore, weight: 0.22 },
      { label: 'Added Sugar Moderation', score: sugarScore, weight: 0.18 },
      { label: 'Saturated Fat Moderation', score: satFatScore, weight: 0.14 },
      { label: 'Calorie Balance', score: calScore, weight: 0.12 },
      { label: 'Cooking Method', score: methodScore, weight: 0.12 }
    ];
  } else {
    // 'both' conditions
    components = [
      { label: 'Sodium', score: sodiumScore, weight: 0.24 },
      { label: 'Carbohydrates', score: carbScore, weight: 0.22 },
      { label: 'Saturated Fat', score: satFatScore, weight: 0.18 },
      { label: 'Added Sugar', score: sugarScore, weight: 0.14 },
      { label: 'Fibre', score: fibreScore, weight: 0.12 },
      { label: 'Trans Fat', score: transFatScore, weight: 0.05 },
      { label: 'Cooking Method', score: methodScore, weight: 0.05 }
    ];
  }

  let weightedSum = 0;
  let availableWeight = 0;
  for (const c of components) {
    if (c.score !== null && Number.isFinite(c.score)) {
      weightedSum += c.score * c.weight;
      availableWeight += c.weight;
    }
  }

  // Raw heuristic from available weighted features (if none available, neutral-low 30)
  let rawScore = availableWeight > 0 ? weightedSum / availableWeight : 30;

  // Missing-data guardrail: count missing CORE_NUTRIENTS so incomplete dishes NEVER rank artificially high
  const missingFields = CORE_NUTRIENTS.filter((k) => n[k] === null);
  const missingCount = missingFields.length;
  const completenessPct = Math.round(((CORE_NUTRIENTS.length - missingCount) / CORE_NUTRIENTS.length) * 100);

  if (missingCount > 0) {
    rawScore -= Math.min(36, missingCount * 5.5);
  }
  if (missingCount >= 5 || food.nutritionType === 'unknown') {
    rawScore = Math.min(rawScore, 38);
  } else if (missingCount >= 2) {
    rawScore = Math.min(rawScore, 68);
  }

  // Check dietary preference, allergies & disliked foods
  const { dietMismatch, dietReason, matchedDisliked } = checkFoodDietCompatibility(food, profile);
  const matchedAllergens = matchUserAllergens(food, profile.allergies || []);

  if (dietMismatch) rawScore = Math.min(rawScore, 20);
  if (matchedAllergens.length > 0) rawScore = Math.min(rawScore, 15);
  if (matchedDisliked.length > 0) rawScore = Math.max(12, rawScore - 25);

  const prefCuisines = (profile.preferredCuisines || []).map((c) => c.toLowerCase());
  if (prefCuisines.length && prefCuisines.some((c) => (food.cuisine || '').toLowerCase().includes(c) || c === 'international')) {
    if (!dietMismatch && matchedAllergens.length === 0 && missingCount < 5) {
      rawScore += 3;
    }
  }

  const finalScore = Math.max(1, Math.min(99, Math.round(rawScore)));

  // Category & concise human-readable explanation
  let categoryLabel = 'Moderate Fit';
  let categoryBadgeClass = 'badge-amber';

  if (matchedAllergens.length > 0) {
    categoryLabel = 'Allergen Alert';
    categoryBadgeClass = 'badge-coral';
  } else if (dietMismatch) {
    categoryLabel = 'Diet Mismatch';
    categoryBadgeClass = 'badge-coral';
  } else if (missingCount >= 5) {
    categoryLabel = 'Insufficient Data';
    categoryBadgeClass = 'badge-amber';
  } else if (finalScore >= 75) {
    categoryLabel = 'Strong Match';
    categoryBadgeClass = 'badge-mint';
  } else if (finalScore >= 54) {
    categoryLabel = 'Moderate Fit';
    categoryBadgeClass = 'badge-amber';
  } else if (finalScore >= 36) {
    categoryLabel = 'Smaller Portion Advised';
    categoryBadgeClass = 'badge-amber';
  } else {
    categoryLabel = 'Higher Concern Nutrients';
    categoryBadgeClass = 'badge-coral';
  }

  const reasons = [];
  if (matchedAllergens.length > 0) {
    reasons.push(`Contains declared allergen (${matchedAllergens.join(', ')}); verify cross-contact directly with staff`);
  }
  if (dietMismatch) {
    reasons.push(dietReason);
  }
  if (matchedDisliked.length > 0) {
    reasons.push(`Matches disliked ingredient (${matchedDisliked.join(', ')})`);
  }
  if (missingCount > 0) {
    reasons.push(`${missingCount}/${CORE_NUTRIENTS.length} core nutrients unavailable (capped score)`);
  }
  if (condition !== 'heart' && n.carbohydrates !== null) {
    if (n.carbohydrates <= 25) reasons.push(`lower carbs (${n.carbohydrates} g)`);
    else if (n.carbohydrates > 55) reasons.push(`higher carbs (${n.carbohydrates} g)`);
  }
  if (condition !== 'diabetes' && n.sodium !== null) {
    if (n.sodium <= 380) reasons.push(`lower sodium (${n.sodium} mg)`);
    else if (n.sodium >= 800) reasons.push(`high sodium (${n.sodium} mg)`);
  }
  if (n.saturatedFat !== null && n.saturatedFat >= 10) {
    reasons.push(`elevated sat. fat (${n.saturatedFat} g)`);
  }
  if (n.dietaryFibre !== null && n.dietaryFibre >= 5.5) {
    reasons.push(`rich fibre (${n.dietaryFibre} g)`);
  }

  return {
    score: finalScore,
    categoryLabel,
    categoryBadgeClass,
    completenessPct,
    missingCount,
    dietMismatch,
    matchedAllergens,
    explanation: reasons.length ? reasons.join(' • ') : 'Balanced educational nutrient profile at 1 serving.'
  };
}

/**
 * Ranks & filters a list of foods (with optional per-item price/multiplier metadata).
 */
export function rankFoods(items, profileInput = null, { filterMode = 'recommended', multipliers = {} } = {}) {
  const profile = profileInput || loadProfile();
  const mealBudget = Math.max(400, Math.round((profile?.dailyBudgetPKR || 1800) * 0.6));

  const enriched = items.map((entry) => {
    const food = entry.food || entry;
    const mult = multipliers[food.id] || entry.multiplier || 1;
    const pricePKR = entry.pricePKR ?? food.pricePKR;
    const assessment = scoreFoodForProfile(food, profile, mult);
    const scaled = scaleFoodNutrients(food, mult);
    return {
      ...entry,
      food,
      pricePKR,
      multiplier: mult,
      scaled,
      assessment
    };
  });

  // Base personalized rank order (used to assign Rank #1, #2... cleanly even if sorted differently)
  const byHeuristic = [...enriched].sort((a, b) => b.assessment.score - a.assessment.score);
  byHeuristic.forEach((item, idx) => {
    item.heuristicRank = idx + 1;
  });

  let filtered = [...byHeuristic];
  if (filterMode === 'within-budget') {
    filtered = filtered.filter((item) => item.pricePKR !== null && item.pricePKR <= mealBudget);
  } else if (filterMode === 'lowest-price') {
    filtered.sort((a, b) => (a.pricePKR ?? 999999) - (b.pricePKR ?? 999999));
  } else if (filterMode === 'lowest-sodium') {
    filtered.sort((a, b) => (a.scaled.sodium ?? 999999) - (b.scaled.sodium ?? 999999));
  } else if (filterMode === 'lowest-carbs') {
    filtered.sort((a, b) => (a.scaled.carbohydrates ?? 999999) - (b.scaled.carbohydrates ?? 999999));
  } else if (filterMode === 'highest-fibre') {
    filtered.sort((a, b) => (b.scaled.dietaryFibre ?? -1) - (a.scaled.dietaryFibre ?? -1));
  } else if (filterMode === 'highest-protein') {
    filtered.sort((a, b) => (b.scaled.protein ?? -1) - (a.scaled.protein ?? -1));
  }

  return {
    items: filtered,
    mealBudgetPKR: mealBudget
  };
}

/**
 * Genuine K-Nearest Neighbours (KNN) for identifying nutritionally & structurally similar
 * alternatives with better health alignment. Prioritizes on-menu items; labels off-menu items clearly.
 */
export function findKnnAlternatives(targetFood, allFoods, profileInput = null, { menuFoodIds = [], k = 3 } = {}) {
  if (!targetFood || !allFoods || allFoods.length === 0) return [];
  const profile = profileInput || loadProfile() || {};
  const targetScore = scoreFoodForProfile(targetFood, profile, 1).score;
  const userAllergies = (profile.allergies || []).map((a) => a.toLowerCase());
  const dietPref = (profile.dietPreference || 'none').toLowerCase();
  const menuSet = new Set(menuFoodIds || []);

  // Compute min-max ranges across dataset for normalization
  const ranges = {};
  for (const feat of KNN_FEATURES) {
    const vals = allFoods
      .map((f) => f.nutrients?.[feat.key])
      .filter((v) => v !== null && v !== undefined && Number.isFinite(Number(v)));
    const min = vals.length ? Math.min(...vals) : 0;
    const max = vals.length ? Math.max(...vals) : 1;
    ranges[feat.key] = { min, span: Math.max(1e-6, max - min) };
  }

  const candidates = [];
  for (const f of allFoods) {
    if (f.id === targetFood.id) continue;
    const compat = checkFoodDietCompatibility(f, profile);
    if (compat.dietMismatch || compat.matchedDisliked.length > 0) continue;
    if (matchUserAllergens(f, profile.allergies || []).length > 0) continue;

    const candAssessment = scoreFoodForProfile(f, profile, 1);
    if (candAssessment.missingCount >= 5) continue;
    if (candAssessment.score < targetScore - 4 && targetScore >= 40) continue;

    // Partial normalized weighted Euclidean distance across available shared dimensions
    let sqSum = 0;
    let weightSum = 0;
    for (const feat of KNN_FEATURES) {
      const va = targetFood.nutrients?.[feat.key];
      const vb = f.nutrients?.[feat.key];
      if (va !== null && va !== undefined && vb !== null && vb !== undefined) {
        const { min, span } = ranges[feat.key];
        const normA = (va - min) / span;
        const normB = (vb - min) / span;
        sqSum += feat.weight * (normA - normB) ** 2;
        weightSum += feat.weight;
      }
    }

    const nutrientDist = weightSum > 0 ? Math.sqrt(sqSum / weightSum) : 1.0;
    const sameCategory = f.category === targetFood.category ? 0 : 0.28;
    const sameCuisine = f.cuisine === targetFood.cuisine ? 0 : 0.12;
    const onMenu = menuSet.has(f.id);

    // Lower combined distance is closer; slight preference toward higher-scoring healthier neighbors & on-menu items
    const improvement = Math.max(0, (candAssessment.score - targetScore) / 100);
    const totalDist = nutrientDist * 0.72 + sameCategory * 0.18 + sameCuisine * 0.10 - improvement * 0.22 - (onMenu ? 0.18 : 0);

    // Build clear comparison reason
    const diffs = [];
    if (f.nutrients.sodium !== null && targetFood.nutrients.sodium !== null && f.nutrients.sodium < targetFood.nutrients.sodium - 60) {
      diffs.push(`${Math.round(targetFood.nutrients.sodium - f.nutrients.sodium)} mg less sodium`);
    }
    if (f.nutrients.carbohydrates !== null && targetFood.nutrients.carbohydrates !== null && f.nutrients.carbohydrates < targetFood.nutrients.carbohydrates - 8) {
      diffs.push(`${Math.round(targetFood.nutrients.carbohydrates - f.nutrients.carbohydrates)} g fewer carbs`);
    }
    if (f.nutrients.saturatedFat !== null && targetFood.nutrients.saturatedFat !== null && f.nutrients.saturatedFat < targetFood.nutrients.saturatedFat - 2) {
      diffs.push(`${(targetFood.nutrients.saturatedFat - f.nutrients.saturatedFat).toFixed(1)} g less sat. fat`);
    }
    if (f.nutrients.dietaryFibre !== null && targetFood.nutrients.dietaryFibre !== null && f.nutrients.dietaryFibre > targetFood.nutrients.dietaryFibre + 1.5) {
      diffs.push(`+${(f.nutrients.dietaryFibre - targetFood.nutrients.dietaryFibre).toFixed(1)} g fibre`);
    }

    candidates.push({
      food: f,
      distance: Number(totalDist.toFixed(4)),
      score: candAssessment.score,
      onMenu,
      reason: diffs.length ? diffs.join(' • ') : `Similar ${f.category} option with balanced heuristic profile`
    });
  }

  candidates.sort((a, b) => a.distance - b.distance);
  // Prioritize at least on-menu alternatives when menuFoodIds are present
  const onMenuHits = candidates.filter((c) => c.onMenu);
  const offMenuHits = candidates.filter((c) => !c.onMenu);
  return [...onMenuHits, ...offMenuHits].slice(0, k);
}

/**
 * Renders an accessible, clickable Ranked Dish Card.
 */
export function buildDishCardHTML(food, {
  rankLabel = 'Preview Dish',
  isDemo = false,
  multiplier = 1,
  priceOverridePKR = null,
  assessment = null,
  matchBadgeText = '',
  onDetailAttr = 'data-dish-detail',
  onBasketAttr = 'data-add-basket',
  onCompareAttr = 'data-add-compare',
  onSaveAttr = 'data-toggle-save',
  isSaved = false
} = {}) {
  const n = scaleFoodNutrients(food, multiplier);
  const prov = getProvenanceBadge(food, food.dataConfidence);
  const sodiumInfo = classifyNutrientLevel('sodium', n.sodium);
  const carbInfo = classifyNutrientLevel('carbohydrates', n.carbohydrates);
  const evalResult = assessment || scoreFoodForProfile(food, null, multiplier);
  const price = priceOverridePKR ?? food.pricePKR;

  return `
    <article class="card card-hover dish-card stagger-card">
      <div class="dish-card-media" style="cursor:pointer;" ${onDetailAttr}="${escapeHTML(food.id)}" role="button" tabindex="0" aria-label="View details for ${escapeHTML(food.name)}">
        <img src="${escapeHTML(getFoodVisualSrc(food))}" alt="${escapeHTML(food.name)}" loading="lazy" style="object-fit:contain;background:radial-gradient(circle, rgba(121,76,255,0.08), transparent 72%);padding:8px;">
        <span class="dish-rank-pill">${escapeHTML(rankLabel)}</span>
      </div>
      <div class="dish-card-body">
        <div class="dish-meta-row">
          <div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px;">
              <span class="badge ${evalResult.categoryBadgeClass}">${escapeHTML(evalResult.categoryLabel)} (${evalResult.score}/100)</span>
              <span class="badge ${prov.className}">${escapeHTML(prov.text)}</span>
              ${matchBadgeText ? `<span class="badge badge-info">${escapeHTML(matchBadgeText)}</span>` : ''}
            </div>
            <h4 class="dish-clickable-title" style="margin:0;font-size:1.03rem;" ${onDetailAttr}="${escapeHTML(food.id)}">${escapeHTML(food.name)}</h4>
            <span class="form-hint">${escapeHTML(food.cuisine)} • ${escapeHTML(food.cookingMethod || '')} • ${escapeHTML(food.servingSize?.label || '1 serving')}</span>
          </div>
          <span class="dish-price">${price !== null ? escapeHTML(formatPKR(price)) : 'Price N/A'}</span>
        </div>

        <div class="dish-macros-mini">
          <div class="macro-pill">
            <strong>${n.calories !== null ? n.calories : 'N/A'}</strong>
            <span>kcal</span>
          </div>
          <div class="macro-pill">
            <strong>${n.carbohydrates !== null ? `${n.carbohydrates}g` : 'N/A'}</strong>
            <span>Carbs</span>
          </div>
          <div class="macro-pill">
            <strong>${n.protein !== null ? `${n.protein}g` : 'N/A'}</strong>
            <span>Protein</span>
          </div>
          <div class="macro-pill">
            <strong>${n.sodium !== null ? `${n.sodium}mg` : 'N/A'}</strong>
            <span>Sodium</span>
          </div>
        </div>

        <div>
          <div class="nutrient-row" style="margin-bottom:8px;">
            <div class="nutrient-row-head">
              <span>Sodium</span>
              <span class="badge ${sodiumInfo.badgeClass}">${escapeHTML(sodiumInfo.label)}</span>
            </div>
            <div class="nutrient-bar-track">
              <div class="nutrient-bar-fill level-${sodiumInfo.level}" style="width:${sodiumInfo.barPct}%"></div>
            </div>
          </div>
          <div class="nutrient-row" style="margin-bottom:0;">
            <div class="nutrient-row-head">
              <span>Carbohydrates</span>
              <span class="badge ${carbInfo.badgeClass}">${escapeHTML(carbInfo.label)}</span>
            </div>
            <div class="nutrient-bar-track">
              <div class="nutrient-bar-fill level-${carbInfo.level}" style="width:${carbInfo.barPct}%"></div>
            </div>
          </div>
        </div>

        <div class="dish-remarks-box">
          <strong>${isDemo ? 'Demo Heuristic Note:' : 'Why This Rank:'}</strong>
          <div style="margin-top:4px;">${escapeHTML(evalResult.explanation)}</div>
        </div>

        <div class="dish-actions">
          <button type="button" class="btn btn-primary btn-sm" ${onDetailAttr}="${escapeHTML(food.id)}">
            View Details
          </button>
          <button type="button" class="btn btn-secondary btn-sm" ${onBasketAttr}="${escapeHTML(food.id)}">
            ${iconSVG('basket', 15)} Add
          </button>
          <button type="button" class="btn btn-ghost btn-sm" ${onCompareAttr}="${escapeHTML(food.id)}">
            Compare
          </button>
          <button type="button" class="btn btn-ghost btn-sm" ${onSaveAttr}="${escapeHTML(food.id)}" aria-label="Save dish">
            ${isSaved ? 'Saved' : 'Save'}
          </button>
        </div>
      </div>
    </article>
  `;
}

/**
 * Interactive Full 14-Nutrient Analysis Modal with FDA %DV Indicators,
 * Custom Positive Portion Calculator, Dynamic Heart/Diabetes Insights, & KNN Alternatives.
 */
export function renderDishDetailModal(food, foodsList = [], onAddBasket, options = {}) {
  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot || !food) return;

  const profile = options.profile || loadProfile();
  let currentMultiplier = options.initialMultiplier > 0 ? Number(options.initialMultiplier) : 1;
  const rankLabel = options.rankLabel || 'Dish Analysis';
  const menuFoodIds = options.menuFoodIds || [];
  const pricePKR = options.priceOverridePKR ?? food.pricePKR;

  const renderModal = () => {
    const n = scaleFoodNutrients(food, currentMultiplier);
    const prov = getProvenanceBadge(food, food.dataConfidence);
    const evalPortion = scoreFoodForProfile(food, profile, currentMultiplier);
    const insights = generateHealthInsights(food, n, profile);
    const knnAlts = findKnnAlternatives(food, foodsList, profile, { menuFoodIds, k: 3 });

    const baseGrams = food.servingSize?.grams;
    const scaledGramsText = baseGrams ? `${Math.round(baseGrams * currentMultiplier)} g` : 'Weight N/A';

  const renderRingSVG = (label, val, maxVal, unit, color) => {
      const hasVal = val !== null && val !== undefined && Number.isFinite(Number(val));
      const pct = hasVal ? Math.min(100, Math.round((Number(val) / Math.max(1, maxVal)) * 100)) : 0;
      const circ = 2 * Math.PI * 24;
      const dashOffset = circ - (circ * pct) / 100;
      return `
        <div class="macro-ring-item">
          <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true">
            <circle cx="32" cy="32" r="24" fill="none" stroke="var(--border)" stroke-width="6"/>
            <circle cx="32" cy="32" r="24" fill="none" stroke="${hasVal ? color : 'transparent'}" stroke-width="6"
              stroke-linecap="round" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${dashOffset.toFixed(1)}"
              transform="rotate(-90 32 32)" style="transition:stroke-dashoffset 0.55s cubic-bezier(0.22,1,0.36,1);"/>
            <text x="32" y="36" text-anchor="middle" font-size="11" font-weight="800" fill="currentColor">
              ${hasVal ? val : '—'}
            </text>
          </svg>
          <span style="font-size:0.74rem;font-weight:700;">${escapeHTML(label)}</span>
          <span class="form-hint" style="font-size:0.7rem;">${hasVal ? escapeHTML(unit) : 'Unavailable'}</span>
        </div>
      `;
    };

    const ringSummaryHTML = `
      <div class="macro-rings-row">
        ${renderRingSVG('Calories', n.calories !== null ? Math.round(n.calories) : null, 800, 'kcal', 'var(--violet)')}
        ${renderRingSVG('Protein', n.protein !== null ? n.protein : null, 50, 'g', 'var(--mint-deep)')}
        ${renderRingSVG('Carbs', n.carbohydrates !== null ? n.carbohydrates : null, 90, 'g', 'var(--cyan-deep)')}
        ${renderRingSVG('Fibre', n.dietaryFibre !== null ? n.dietaryFibre : null, 28, 'g', '#10B981')}
        ${renderRingSVG('Sodium', n.sodium !== null ? Math.round(n.sodium) : null, 2300, 'mg', 'var(--coral)')}
      </div>
    `;

    const renderSugarCubesVisual = () => {
      if (n.addedSugar === null || n.addedSugar <= 0) return '';
      const cubes = Math.min(14, Math.max(1, Math.round(n.addedSugar / 4)));
      const isPublished = food.nutritionType === 'published';
      return `
        <div class="sugar-cubes-visual-box">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
            <strong style="font-size:0.86rem;">Visual Sugar Equivalent (~4g per cube)</strong>
            <span class="badge ${isPublished ? 'badge-coral' : 'badge-amber'}">
              ${isPublished ? 'Confirmed Added Sugar' : 'Estimated Reference Added Sugar'}
            </span>
          </div>
          <div class="sugar-cubes-row" aria-label="${cubes} sugar cubes equivalent">
            ${Array.from({ length: cubes }, (_, idx) => `<span class="sugar-cube-3d" style="animation-delay:${idx * 55}ms;" title="~4g sugar cube"></span>`).join('')}
          </div>
          <p class="form-hint" style="margin:6px 0 0;font-size:0.78rem;">
            ${n.addedSugar} g ${isPublished ? 'label-published' : 'estimated reference'} added sugar (approx. ${cubes} standard cube${cubes === 1 ? '' : 's'}) at ${currentMultiplier}x serving.
          </p>
        </div>
      `;
    };

    const nutrientCards = Object.entries(NUTRIENT_LABELS).map(([key, meta]) => {
      const val = n[key];
      const info = classifyNutrientLevel(key, val);
      return `
        <div class="nutrient-row-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
            <span style="font-size:0.86rem;font-weight:700;">${escapeHTML(meta.label)}</span>
            <span class="badge ${info.badgeClass}">${escapeHTML(info.label)}</span>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:6px;">
            <strong style="font-size:1.05rem;">${escapeHTML(formatNutrientDisplay(val, meta.unit))}</strong>
            <span class="form-hint" style="font-size:0.75rem;">${meta.fdaDv ? `FDA DV: ${meta.fdaDv}${meta.unit}` : 'Reference only'}</span>
          </div>
          <div class="nutrient-bar-track">
            <div class="nutrient-bar-fill level-${info.level}" style="width:${info.barPct}%"></div>
          </div>
        </div>
      `;
    }).join('');

    modalRoot.innerHTML = `
      <div class="modal-backdrop" id="dish-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="dish-modal-title">
        <div class="modal-dialog view-animate">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:14px;margin-bottom:18px;">
            <div style="min-width:0;">
              <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px;">
                <span class="badge badge-mint">${escapeHTML(rankLabel)}</span>
                <span class="badge ${prov.className}">${escapeHTML(prov.text)}</span>
                <span class="badge ${evalPortion.categoryBadgeClass}">${escapeHTML(evalPortion.categoryLabel)} (${evalPortion.score}/100)</span>
              </div>
              <h2 id="dish-modal-title" style="margin:6px 0 4px;">${escapeHTML(food.name)}</h2>
              <p class="form-hint" style="margin:0;">
                Serving: ${escapeHTML(food.servingSize?.label || '1 serving')} (${scaledGramsText}) •
                Price: <strong>${pricePKR !== null ? escapeHTML(formatPKR(Math.round(pricePKR * currentMultiplier))) : 'N/A'}</strong> •
                Source: ${food.nutritionUrl
                  ? `<a href="${escapeHTML(food.nutritionUrl)}" target="_blank" rel="noopener noreferrer" style="color:var(--emerald);text-decoration:underline;">${escapeHTML(food.nutritionSource)}</a>`
                  : escapeHTML(food.nutritionSource || 'Estimated Reference')}
              </p>
            </div>
            <button type="button" class="btn-icon" id="close-dish-modal" aria-label="Close dish details">×</button>
          </div>

          <div class="two-col-grid" style="margin-bottom:20px;align-items:start;">
            <div>
              <img src="${escapeHTML(getFoodVisualSrc(food))}" alt="${escapeHTML(food.name)}" style="width:100%;height:210px;object-fit:contain;background:radial-gradient(circle, rgba(121,76,255,0.09), transparent 75%);padding:10px;border-radius:16px;border:1px solid var(--border);margin-bottom:12px;">
              <div class="card" style="padding:14px;border-radius:14px;background:var(--bg-page);">
                <strong style="font-size:0.88rem;display:block;margin-bottom:8px;">
                  Interactive Portion Calculator (${currentMultiplier}x • ${scaledGramsText})
                </strong>
                <div class="portion-pills" style="margin-bottom:10px;">
                  ${[0.5, 1, 1.5, 2].map((m) => `
                    <button type="button" class="portion-btn ${currentMultiplier === m ? 'active' : ''}" data-portion-mult="${m}">
                      ${m} serving${m === 1 ? '' : 's'}
                    </button>
                  `).join('')}
                </div>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <label for="custom-portion-input" class="form-hint" style="margin:0;">Custom portion:</label>
                  <input type="number" id="custom-portion-input" class="form-control" style="width:110px;padding:6px 10px;" min="0.1" max="10" step="0.1" value="${currentMultiplier}">
                  <button type="button" class="btn btn-secondary btn-sm" id="apply-custom-portion-btn">Apply</button>
                </div>
              </div>
            </div>

            <div style="display:grid;gap:12px;">
              ${insights.isWellness ? `
                <div class="dish-remarks-box">
                  <strong style="color:var(--emerald-dark);display:block;margin-bottom:6px;">General Wellness Nutrition Summary</strong>
                  <div style="font-size:0.86rem;display:grid;gap:4px;">
                    <div><strong>Overview:</strong> ${escapeHTML(insights.wellness.summary)}</div>
                    <div><strong>Everyday Balance:</strong> ${escapeHTML(insights.wellness.balanceNote)}</div>
                    <div><strong>Ordering Tip:</strong> ${escapeHTML(insights.wellness.modifications.join(' • '))}</div>
                  </div>
                </div>
              ` : `
                <div class="dish-remarks-box">
                  <strong style="color:var(--emerald-dark);display:block;margin-bottom:6px;">Heart Health Insights</strong>
                  <div style="font-size:0.86rem;display:grid;gap:4px;">
                    <div><strong>Positives:</strong> ${escapeHTML(insights.heart.positives.join(' ') || 'Limited verified positive markers.')}</div>
                    <div><strong>Concerns:</strong> ${escapeHTML(insights.heart.concerns.join(' ') || 'No major sodium/saturated fat alerts at this portion.')}</div>
                    <div><strong>Sodium:</strong> ${escapeHTML(insights.heart.sodiumConsideration)}</div>
                    <div><strong>Saturated Fat:</strong> ${escapeHTML(insights.heart.satFatConsideration)}</div>
                    <div><strong>Order Modifications:</strong> ${escapeHTML(insights.heart.modifications.join(' • '))}</div>
                  </div>
                </div>

                <div class="dish-remarks-box">
                  <strong style="color:var(--emerald-dark);display:block;margin-bottom:6px;">Diabetes Insights</strong>
                  <div style="font-size:0.86rem;display:grid;gap:4px;">
                    <div><strong>Carbohydrates:</strong> ${escapeHTML(insights.diabetes.carbConsideration)}</div>
                    <div><strong>Dietary Fibre:</strong> ${escapeHTML(insights.diabetes.fibreBenefit)}</div>
                    <div><strong>Added Sugar:</strong> ${escapeHTML(insights.diabetes.addedSugarNote)}</div>
                    <div><strong>Portion Guidance:</strong> ${escapeHTML(insights.diabetes.portionGuidance)}</div>
                  </div>
                </div>
              `}

              ${renderHiddenSugarCardHTML(detectHiddenSugars(food, currentMultiplier), true)}
              ${renderSugarCubesVisual()}
            </div>
          </div>

          ${ringSummaryHTML}

          <div class="medical-disclaimer" style="margin-bottom:16px;">
            ${iconSVG('alert', 18)}
            <div>
              <strong>Educational Guidelines Disclaimer:</strong> FDA Daily Value (%DV) indicators are general reference values for nutrients with established Daily Values (≤5% Low, 6–19% Moderate, ≥20% High on a 2,000 kcal reference). Total Sugar, Calories, and Trans Fat do not have %DV thresholds applied. Unavailable values are never treated as zero. MediMenu AI never claims any dish is medically safe.
            </div>
          </div>

          <details class="detail-accordion" open style="margin-bottom:20px;">
            <summary style="cursor:pointer;font-weight:800;font-size:1rem;padding:10px 0;">Full 14-Nutrient Breakdown (${currentMultiplier}x Serving)</summary>
            <div class="nutrient-grid-2" style="margin-top:10px;">
              ${nutrientCards}
            </div>
          </details>

          <div style="margin-bottom:20px;">
            <h3 style="margin:0 0 10px;font-size:1rem;">Smart Food Alternatives (KNN Similarity Model)</h3>
            ${knnAlts.length === 0 ? `
              <p class="form-hint">This item already ranks highly or no lower-concern matches meet your allergy/diet filters.</p>
            ` : `
              <div class="knn-grid">
                ${knnAlts.map((alt) => `
                  <div class="card" style="padding:14px;display:flex;flex-direction:column;justify-content:space-between;gap:8px;">
                    <div>
                      <span class="badge ${alt.onMenu ? 'badge-mint' : 'badge-neutral'}" style="margin-bottom:6px;">
                        ${alt.onMenu ? 'On Scanned Menu' : 'Off-Menu Reference'}
                      </span>
                      <strong style="display:block;font-size:0.92rem;">${escapeHTML(alt.food.name)}</strong>
                      <span class="form-hint">${escapeHTML(formatPKR(alt.food.pricePKR))} • Score ${alt.score}/100</span>
                      <p class="form-hint" style="margin:6px 0 0;font-size:0.8rem;">${escapeHTML(alt.reason)}</p>
                    </div>
                    <button type="button" class="btn btn-soft btn-sm" data-switch-alt="${escapeHTML(alt.food.id)}">Inspect Alternative</button>
                  </div>
                `).join('')}
              </div>
            `}
          </div>

          <div style="display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary" id="close-dish-modal-btn">Close</button>
            <button type="button" class="btn btn-primary" id="modal-add-basket-btn">
              Add (${currentMultiplier}x) to Meal Basket
            </button>
          </div>
        </div>
      </div>
    `;

    const close = () => { modalRoot.innerHTML = ''; };
    modalRoot.querySelector('#close-dish-modal')?.addEventListener('click', close);
    modalRoot.querySelector('#close-dish-modal-btn')?.addEventListener('click', close);
    modalRoot.querySelector('#dish-modal-backdrop')?.addEventListener('click', (e) => {
      if (e.target.id === 'dish-modal-backdrop') close();
    });

    modalRoot.querySelectorAll('[data-portion-mult]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = Number(btn.getAttribute('data-portion-mult'));
        if (Number.isFinite(next) && next > 0) {
          currentMultiplier = next;
          renderModal();
        }
      });
    });

    modalRoot.querySelector('#apply-custom-portion-btn')?.addEventListener('click', () => {
      const val = Number(modalRoot.querySelector('#custom-portion-input')?.value);
      if (!Number.isFinite(val) || val <= 0 || val > 10) {
        showToast('Please enter a valid positive serving multiplier between 0.1 and 10.', 'error');
        return;
      }
      currentMultiplier = Number(val.toFixed(2));
      renderModal();
    });

    modalRoot.querySelectorAll('[data-switch-alt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const altFood = foodsList.find((f) => f.id === btn.getAttribute('data-switch-alt'));
        if (altFood) {
          renderDishDetailModal(altFood, foodsList, onAddBasket, { ...options, initialMultiplier: 1 });
        }
      });
    });

    modalRoot.querySelector('#modal-add-basket-btn')?.addEventListener('click', (e) => {
      if (typeof onAddBasket === 'function') {
        onAddBasket(food.id, currentMultiplier, e.currentTarget);
      }
      close();
    });
  };

  renderModal();
}
