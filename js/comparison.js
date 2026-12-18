/**
 * MediMenu AI — Side-by-Side Food Comparison, Complete Meal Basket, Meal Optimizer & Waiter Card (js/comparison.js)
 */

import { buildSmartBudgetCombinations, renderSmartBudgetSectionHTML } from './budget.js';
import { openIJustAteModal } from './mealresponse.js';
import {
  classifyNutrientLevel,
  formatNutrientDisplay,
  generateHealthInsights,
  getDailyTargets,
  getFoodVisualSrc,
  getProvenanceBadge,
  scaleFoodNutrients
} from './nutrition.js';
import { findKnnAlternatives, scoreFoodForProfile } from './ranking.js';
import {
  getBasketItems,
  getSavedMealIds,
  loadProfile,
  saveBasketItems,
  saveSavedMealIds
} from './storage.js';
import { detectHiddenSugars, renderHiddenSugarCardHTML } from './sugardetector.js';
import { escapeHTML, formatPKR, iconSVG, showToast } from './utils.js';

let compareIds = ['grilled-herb-chicken-greens', 'chicken-biryani-raita'];

export function addToCompareList(foodId) {
  if (!foodId) return;
  if (!compareIds.includes(foodId)) {
    if (compareIds.length >= 2) compareIds.shift();
    compareIds.push(foodId);
  }
}

export function getCompareIds() {
  return [...compareIds];
}

/**
 * Pure comparison helper for side-by-side metrics and incomplete-data guardrail.
 */
export function compareTwoDishes(foodA, foodB, profile = null) {
  if (!foodA || !foodB) return null;
  const scoreA = scoreFoodForProfile(foodA, profile, 1);
  const scoreB = scoreFoodForProfile(foodB, profile, 1);
  const insightsA = generateHealthInsights(foodA, foodA.nutrients, profile);
  const insightsB = generateHealthInsights(foodB, foodB.nutrients, profile);

  const metrics = [
    { key: 'calories', label: 'Calories', unit: 'kcal', lowerBetter: true },
    { key: 'protein', label: 'Protein', unit: 'g', lowerBetter: false },
    { key: 'carbohydrates', label: 'Carbohydrates', unit: 'g', lowerBetter: true },
    { key: 'dietaryFibre', label: 'Dietary Fibre', unit: 'g', lowerBetter: false },
    { key: 'sodium', label: 'Sodium', unit: 'mg', lowerBetter: true },
    { key: 'totalSugar', label: 'Total Sugar', unit: 'g', lowerBetter: true },
    { key: 'saturatedFat', label: 'Saturated Fat', unit: 'g', lowerBetter: true }
  ];

  const rows = metrics.map((m) => {
    const valA = foodA.nutrients?.[m.key] ?? null;
    const valB = foodB.nutrients?.[m.key] ?? null;
    const maxVal = Math.max(valA || 0, valB || 0, 1);
    const diff = valA !== null && valB !== null ? Number((valA - valB).toFixed(1)) : null;
    return {
      ...m,
      valA,
      valB,
      pctA: valA !== null ? Math.min(100, Math.round((valA / maxVal) * 100)) : 0,
      pctB: valB !== null ? Math.min(100, Math.round((valB / maxVal) * 100)) : 0,
      diff
    };
  });

  const incomplete = scoreA.missingCount > 0 || scoreB.missingCount > 0;
  const highlights = [];
  if (foodA.nutrients.sodium !== null && foodB.nutrients.sodium !== null) {
    const d = Math.round(foodB.nutrients.sodium - foodA.nutrients.sodium);
    if (Math.abs(d) >= 50) {
      highlights.push(d > 0
        ? `${foodA.name} has ${d} mg less sodium than ${foodB.name}.`
        : `${foodB.name} has ${Math.abs(d)} mg less sodium than ${foodA.name}.`);
    }
  }
  if (foodA.nutrients.carbohydrates !== null && foodB.nutrients.carbohydrates !== null) {
    const d = Number((foodB.nutrients.carbohydrates - foodA.nutrients.carbohydrates).toFixed(1));
    if (Math.abs(d) >= 5) {
      highlights.push(d > 0
        ? `${foodA.name} contains ${d} g fewer carbohydrates.`
        : `${foodB.name} contains ${Math.abs(d)} g fewer carbohydrates.`);
    }
  }
  if (foodA.nutrients.saturatedFat !== null && foodB.nutrients.saturatedFat !== null) {
    const d = Number((foodB.nutrients.saturatedFat - foodA.nutrients.saturatedFat).toFixed(1));
    if (Math.abs(d) >= 1.5) {
      highlights.push(d > 0
        ? `${foodA.name} has ${d} g less saturated fat.`
        : `${foodB.name} has ${Math.abs(d)} g less saturated fat.`);
    }
  }

  let summaryNote = '';
  if (incomplete) {
    summaryNote = 'One or both dishes contain unavailable nutrient fields; a universal "healthier" winner cannot be claimed with incomplete data.';
  } else if (Math.abs(scoreA.score - scoreB.score) <= 4) {
    summaryNote = 'Both dishes achieve comparable educational alignment scores for your selected profile; review individual sodium, carb, and saturated fat bars above.';
  } else {
    const higher = scoreA.score > scoreB.score ? foodA : foodB;
    summaryNote = `Based purely on available nutrients and your active profile heuristic, ${higher.name} aligns more closely (${Math.max(scoreA.score, scoreB.score)} vs ${Math.min(scoreA.score, scoreB.score)}). This is an educational comparison, not medical advice.`;
  }

  return {
    foodA,
    foodB,
    scoreA,
    scoreB,
    insightsA,
    insightsB,
    rows,
    highlights,
    incomplete,
    summaryNote
  };
}

export function renderComparisonView(container, { foods, onAddToBasket }) {
  const profile = loadProfile();
  let dishA = foods.find((f) => f.id === compareIds[0]) || foods[0];
  let dishB = foods.find((f) => f.id === compareIds[1]) || foods[3] || foods[1];

  function render() {
    const comp = compareTwoDishes(dishA, dishB, profile);

    container.innerHTML = `
      <div class="view-animate">
        <div class="panel-head" style="margin-bottom:20px;">
          <div>
            <h2 style="margin:0;">Side-by-Side Food Comparison</h2>
            <p class="form-hint" style="margin:4px 0 0;">Compare two restaurant dishes across nutrients, cost, heuristic ranking, and condition insights.</p>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="compare-swap-btn">Swap A ↔ B</button>
        </div>

        <section class="card" style="padding:20px;margin-bottom:22px;">
          <div class="comparison-grid">
            <div class="form-group">
              <label class="form-label" for="compare-select-a">Dish A</label>
              <select id="compare-select-a" class="form-control">
                ${foods.map((f) => `<option value="${escapeHTML(f.id)}" ${f.id === dishA?.id ? 'selected' : ''}>${escapeHTML(f.name)} (${formatPKR(f.pricePKR)})</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="compare-select-b">Dish B</label>
              <select id="compare-select-b" class="form-control">
                ${foods.map((f) => `<option value="${escapeHTML(f.id)}" ${f.id === dishB?.id ? 'selected' : ''}>${escapeHTML(f.name)} (${formatPKR(f.pricePKR)})</option>`).join('')}
              </select>
            </div>
          </div>
        </section>

        ${!comp ? `
          <div class="card empty-state">
            <h4>Select two dishes to compare</h4>
          </div>
        ` : `
          <div class="compare-faceoff-grid">
            ${[
              { f: comp.foodA, s: comp.scoreA, otherScore: comp.scoreB.score, ins: comp.insightsA, label: 'Dish A', anim: 'compare-enter-left', isMiddleAfter: true },
              { f: comp.foodB, s: comp.scoreB, otherScore: comp.scoreA.score, ins: comp.insightsB, label: 'Dish B', anim: 'compare-enter-right', isMiddleAfter: false }
            ].map(({ f, s, otherScore, ins, label, anim, isMiddleAfter }) => {
              const prov = getProvenanceBadge(f, f.dataConfidence);
              const isBetterMatch = s.score - otherScore >= 5;
              return `
                <article class="card ${anim} ${isBetterMatch ? 'compare-winner-card' : ''}" style="padding:20px;">
                  <div style="display:flex;gap:14px;align-items:center;margin-bottom:12px;">
                    <img src="${escapeHTML(getFoodVisualSrc(f))}" alt="${escapeHTML(f.name)}" style="width:92px;height:74px;object-fit:contain;background:radial-gradient(circle, rgba(121,76,255,0.08), transparent);padding:4px;border-radius:12px;border:1px solid var(--border);flex-shrink:0;">
                    <div style="min-width:0;">
                      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:4px;">
                        <span class="badge ${s.categoryBadgeClass}">${label}: ${escapeHTML(s.categoryLabel)} (${s.score}/100)</span>
                        ${isBetterMatch ? `<span class="badge badge-mint">Better Profile Fit</span>` : ''}
                        <span class="badge ${prov.className}">${escapeHTML(prov.text)}</span>
                      </div>
                      <h3 style="margin:0;font-size:1.05rem;">${escapeHTML(f.name)}</h3>
                      <span class="form-hint">${escapeHTML(formatPKR(f.pricePKR))} • ${escapeHTML(f.servingSize?.label || '')}</span>
                    </div>
                  </div>
                  <div class="dish-remarks-box" style="margin-bottom:10px;">
                    ${ins.isWellness
                      ? `<div><strong>Wellness Summary:</strong> ${escapeHTML(ins.wellness.summary)} ${escapeHTML(ins.wellness.balanceNote)}</div>`
                      : `<div><strong>Diabetes:</strong> ${escapeHTML(ins.diabetes.carbConsideration)} ${escapeHTML(ins.diabetes.addedSugarNote)}</div>
                         <div style="margin-top:4px;"><strong>Heart:</strong> ${escapeHTML(ins.heart.sodiumConsideration)} ${escapeHTML(ins.heart.satFatConsideration)}</div>`
                    }
                  </div>
                  <div style="margin-bottom:10px;">
                    ${renderHiddenSugarCardHTML(detectHiddenSugars(f, 1), true)}
                  </div>
                  <button type="button" class="btn btn-soft btn-sm" data-comp-basket="${escapeHTML(f.id)}">Add ${label} to Basket</button>
                </article>
                ${isMiddleAfter ? `<div class="compare-vs-badge" aria-hidden="true">VS</div>` : ''}
              `;
            }).join('')}
          </div>

          <section class="card" style="padding:24px;margin-bottom:20px;">
            <h3 style="margin:0 0 14px;">Visual Nutrient & Cost Breakdown</h3>
            <div style="display:grid;gap:14px;">
              ${comp.rows.map((r) => `
                <div style="padding-bottom:12px;border-bottom:1px solid var(--border);">
                  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;flex-wrap:wrap;gap:6px;">
                    <strong>${escapeHTML(r.label)}</strong>
                    <span class="form-hint">
                      ${escapeHTML(comp.foodA.name)}: <strong>${escapeHTML(formatNutrientDisplay(r.valA, r.unit))}</strong> vs
                      ${escapeHTML(comp.foodB.name)}: <strong>${escapeHTML(formatNutrientDisplay(r.valB, r.unit))}</strong>
                    </span>
                  </div>
                  <div style="display:grid;gap:6px;">
                    <div style="display:flex;align-items:center;gap:10px;">
                      <span style="width:52px;font-size:0.78rem;font-weight:700;">Dish A</span>
                      <div class="nutrient-bar-track" style="flex:1;">
                        <div class="nutrient-bar-fill level-low" style="width:${r.pctA}%"></div>
                      </div>
                    </div>
                    <div style="display:flex;align-items:center;gap:10px;">
                      <span style="width:52px;font-size:0.78rem;font-weight:700;">Dish B</span>
                      <div class="nutrient-bar-track" style="flex:1;">
                        <div class="nutrient-bar-fill level-moderate" style="width:${r.pctB}%"></div>
                      </div>
                    </div>
                  </div>
                </div>
              `).join('')}
            </div>

            <div class="medical-disclaimer" style="margin-top:16px;">
              ${iconSVG('alert', 18)}
              <div>
                <strong>Comparison Summary:</strong>
                ${comp.highlights.length ? `<div>${escapeHTML(comp.highlights.join(' '))}</div>` : ''}
                <div style="margin-top:4px;">${escapeHTML(comp.summaryNote)}</div>
              </div>
            </div>
          </section>
        `}
      </div>
    `;

    container.querySelector('#compare-select-a')?.addEventListener('change', (e) => {
      dishA = foods.find((f) => f.id === e.target.value) || dishA;
      compareIds[0] = dishA.id;
      render();
    });
    container.querySelector('#compare-select-b')?.addEventListener('change', (e) => {
      dishB = foods.find((f) => f.id === e.target.value) || dishB;
      compareIds[1] = dishB.id;
      render();
    });
    container.querySelector('#compare-swap-btn')?.addEventListener('click', () => {
      const tmp = dishA;
      dishA = dishB;
      dishB = tmp;
      compareIds = [dishA.id, dishB.id];
      render();
    });
    container.querySelectorAll('[data-comp-basket]').forEach((btn) => {
      btn.addEventListener('click', () => onAddToBasket(btn.getAttribute('data-comp-basket'), 1, btn));
    });
  }

  render();
}

/**
 * Pure Meal Basket totals calculator that strictly tracks missing/unavailable nutrient totals.
 */
export function computeBasketTotals(basketItems, foods) {
  const keys = ['calories', 'carbohydrates', 'protein', 'dietaryFibre', 'totalSugar', 'addedSugar', 'saturatedFat', 'transFat', 'sodium'];
  const totals = {
    calories: 0,
    carbohydrates: 0,
    protein: 0,
    dietaryFibre: 0,
    totalSugar: 0,
    addedSugar: 0,
    saturatedFat: 0,
    transFat: 0,
    sodium: 0,
    pricePKR: 0
  };
  const missingCounts = {};
  keys.forEach((k) => { missingCounts[k] = 0; });

  const enriched = (basketItems || []).map((item, idx) => {
    const food = foods.find((f) => f.id === item.foodId);
    if (!food) return null;
    const mult = Number(item.multiplier) > 0 ? Number(item.multiplier) : 1;
    const qty = Number(item.quantity) > 0 ? Math.round(Number(item.quantity)) : 1;
    const combinedFactor = Number((mult * qty).toFixed(2));
    const scaled = scaleFoodNutrients(food, combinedFactor);

    keys.forEach((k) => {
      if (scaled[k] === null || scaled[k] === undefined) {
        missingCounts[k] += 1;
      } else {
        totals[k] += scaled[k];
      }
    });
    totals.pricePKR += (food.pricePKR || 0) * combinedFactor;

    return { ...item, idx, multiplier: mult, quantity: qty, combinedFactor, food, scaled };
  }).filter(Boolean);

  Object.keys(totals).forEach((k) => {
    totals[k] = Number(totals[k].toFixed(1));
  });

  const incompleteFields = Object.entries(missingCounts)
    .filter(([, count]) => count > 0)
    .map(([k]) => k);

  return { enriched, totals, incompleteFields };
}

/**
 * Optimizes current meal basket by proposing healthier KNN swaps or smaller portions
 * respecting active condition, diet preference, allergies, and daily budget.
 */
export function optimizeMealBasket(basketItems, foods, profile, { menuFoodIds = [] } = {}) {
  const before = computeBasketTotals(basketItems, foods);
  const targets = getDailyTargets(profile);
  const budgetCap = profile?.dailyBudgetPKR || 1800;

  const optimizedItems = [];
  const changes = [];

  for (const entry of before.enriched) {
    const currentScore = scoreFoodForProfile(entry.food, profile, entry.combinedFactor).score;
    const alts = findKnnAlternatives(entry.food, foods, profile, { menuFoodIds, k: 3 });

    // Prefer an alternative that boosts heuristic score by >= 10 points and fits reasonable budget
    const bestAlt = alts.find((a) => (
      a.score >= currentScore + 10
      && (!profile?.dailyBudgetPKR || (a.food.pricePKR || 0) <= budgetCap)
    ));

    if (bestAlt) {
      optimizedItems.push({ foodId: bestAlt.food.id, multiplier: 1, quantity: 1 });
      changes.push({
        type: 'swap',
        fromName: entry.food.name,
        toName: bestAlt.food.name,
        reason: bestAlt.reason,
        onMenu: bestAlt.onMenu
      });
    } else if (
      entry.multiplier > 0.5 && (
        (entry.scaled.sodium !== null && entry.scaled.sodium > targets.sodiumMg * 0.45)
        || (entry.scaled.carbohydrates !== null && entry.scaled.carbohydrates > targets.carbsG * 0.4)
        || (entry.scaled.saturatedFat !== null && entry.scaled.saturatedFat > 10)
      )
    ) {
      const reducedMult = Math.max(0.5, Number((entry.multiplier * 0.5).toFixed(1)));
      optimizedItems.push({ foodId: entry.food.id, multiplier: reducedMult, quantity: 1 });
      changes.push({
        type: 'portion',
        fromName: `${entry.food.name} (${entry.multiplier}x × ${entry.quantity})`,
        toName: `${entry.food.name} (${reducedMult}x)`,
        reason: 'Reduced portion moderates per-meal sodium/carbohydrate/saturated-fat load.',
        onMenu: true
      });
    } else {
      optimizedItems.push({ foodId: entry.food.id, multiplier: entry.multiplier, quantity: entry.quantity });
    }
  }

  const after = computeBasketTotals(optimizedItems, foods);
  return {
    before,
    after,
    optimizedItems,
    changes,
    improved: changes.length > 0
  };
}

export function renderMealBasketView(container, { profile, foods, onNavigate }) {
  let showWaiterCard = false;
  let lastOptimization = null;
  const basketBudgetState = {
    enabled: false,
    maxBudgetPKR: profile?.dailyBudgetPKR || 1500,
    peopleCount: 1,
    includeBeverages: true,
    includeDessert: false,
    taxPct: 0,
    servicePct: 0
  };

  function render() {
    const basket = getBasketItems();
    const targets = getDailyTargets(profile);
    const { enriched, totals, incompleteFields } = computeBasketTotals(basket, foods);
    const budgetCandidates = enriched.length
      ? enriched.map((e) => ({ food: e.food, pricePKR: e.food.pricePKR }))
      : foods.filter((f) => f.pricePKR > 0);
    const basketBudgetResult = basketBudgetState.enabled
      ? buildSmartBudgetCombinations(budgetCandidates, [profile || {}], basketBudgetState)
      : null;

    container.innerHTML = `
      <div class="view-animate">
        <div class="panel-head" style="margin-bottom:20px;">
          <div>
            <h2 style="margin:0;">My Meal Basket & Optimizer</h2>
            <p class="form-hint" style="margin:4px 0 0;">Adjust portions & quantities, optimize your order, and prepare a bilingual waiter card.</p>
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button type="button" class="btn btn-soft btn-sm" id="basket-open-ija-btn" ${enriched.length === 0 ? 'disabled' : ''}>
              ${iconSVG('utensils', 15)} I Just Ate
            </button>
            <button type="button" class="btn btn-secondary btn-sm" id="toggle-waiter-card-btn">
              ${iconSVG('languages', 16)} ${showWaiterCard ? 'Hide Waiter Card' : 'English / Urdu Waiter Card'}
            </button>
            <button type="button" class="btn btn-primary btn-sm" id="optimize-meal-btn" ${enriched.length === 0 ? 'disabled' : ''}>
              Optimize My Meal
            </button>
          </div>
        </div>

        ${showWaiterCard ? renderWaiterCardHTML(profile, enriched) : ''}

        ${lastOptimization ? `
          <section class="card view-animate optimizer-slide-in" style="padding:22px;margin-bottom:22px;border:1.5px solid var(--mint-deep);">
            <div class="panel-head">
              <div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                  <span class="badge badge-mint">Meal Optimization Comparison</span>
                  ${lastOptimization.improved ? (() => {
                    const pDiff = Math.round((lastOptimization.before.totals.pricePKR || 0) - (lastOptimization.after.totals.pricePKR || 0));
                    const kDiff = Math.round((lastOptimization.before.totals.calories || 0) - (lastOptimization.after.totals.calories || 0));
                    const parts = [];
                    if (pDiff > 0) parts.push(`Save ${formatPKR(pDiff)}`);
                    if (kDiff > 0) parts.push(`-${kDiff} kcal`);
                    return parts.length ? `<span class="badge badge-info">Est. ${escapeHTML(parts.join(' • '))}</span>` : '';
                  })() : ''}
                </div>
                <h3 style="margin:6px 0 0;">Before vs. After Optimization</h3>
              </div>
              ${lastOptimization.improved ? `
                <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                  <button type="button" class="btn btn-primary btn-sm" id="apply-optimized-meal-btn">Review &amp; Apply Swap</button>
                </div>
              ` : ''}
            </div>
            <div id="optimizer-confirm-bar" class="hidden" style="padding:12px 14px;border-radius:12px;background:var(--soft-mint);border:1px solid var(--emerald);margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
              <strong style="font-size:0.88rem;color:var(--emerald-dark);">Replace your current basket items with the suggested healthier alternatives?</strong>
              <div style="display:flex;gap:8px;">
                <button type="button" class="btn btn-primary btn-sm" id="confirm-apply-optimized-btn">Confirm Replace</button>
                <button type="button" class="btn btn-ghost btn-sm" id="cancel-apply-optimized-btn">Cancel</button>
              </div>
            </div>

            ${!lastOptimization.improved ? `
              <p class="form-hint">Your current basket is already well aligned with your health profile and budget; no lower-concern swaps needed.</p>
            ` : `
              <div style="display:grid;gap:8px;margin-bottom:14px;">
                ${lastOptimization.changes.map((c) => `
                  <div class="manual-dish-item">
                    <div>
                      <strong>${c.type === 'swap' ? 'Smart Swap:' : 'Portion Adjustment:'}</strong>
                      ${escapeHTML(c.fromName)} → <strong style="color:var(--emerald);">${escapeHTML(c.toName)}</strong>
                      <div class="form-hint">${escapeHTML(c.reason)}</div>
                    </div>
                  </div>
                `).join('')}
              </div>

              <div class="table-responsive">
                <table style="width:100%;border-collapse:collapse;font-size:0.9rem;">
                  <thead>
                    <tr style="border-bottom:2px solid var(--border);text-align:left;">
                      <th style="padding:8px;">Metric</th>
                      <th style="padding:8px;">Before</th>
                      <th style="padding:8px;">After Optimization</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${[
                      ['Calories', `${Math.round(lastOptimization.before.totals.calories)} kcal`, `${Math.round(lastOptimization.after.totals.calories)} kcal`],
                      ['Carbohydrates', `${lastOptimization.before.totals.carbohydrates} g`, `${lastOptimization.after.totals.carbohydrates} g`],
                      ['Dietary Fibre', `${lastOptimization.before.totals.dietaryFibre} g`, `${lastOptimization.after.totals.dietaryFibre} g`],
                      ['Sodium', `${Math.round(lastOptimization.before.totals.sodium)} mg`, `${Math.round(lastOptimization.after.totals.sodium)} mg`],
                      ['Saturated Fat', `${lastOptimization.before.totals.saturatedFat} g`, `${lastOptimization.after.totals.saturatedFat} g`],
                      ['Total Price', formatPKR(Math.round(lastOptimization.before.totals.pricePKR)), formatPKR(Math.round(lastOptimization.after.totals.pricePKR))]
                    ].map(([label, b, a]) => `
                      <tr style="border-bottom:1px solid var(--border);">
                        <td style="padding:8px;font-weight:600;">${label}</td>
                        <td style="padding:8px;">${escapeHTML(b)}</td>
                        <td style="padding:8px;color:var(--emerald);font-weight:700;">${escapeHTML(a)}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            `}
          </section>
        ` : ''}

        <div class="dash-grid">
          <section class="card dash-panel">
            <div class="panel-head">
              <h3>Selected Dishes (${enriched.length})</h3>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" class="btn btn-ghost btn-sm" id="basket-browse-btn">+ Add Dishes</button>
                ${enriched.length > 0 ? `<button type="button" class="btn btn-soft btn-sm" id="basket-save-meal-btn">Save Meal</button>` : ''}
                ${enriched.length > 0 ? `<button type="button" class="btn btn-danger-outline btn-sm" id="basket-clear-btn">Clear</button>` : ''}
              </div>
            </div>
            ${enriched.length === 0 ? `
              <div class="empty-state">
                <div class="empty-state-icon">${iconSVG('basket', 22)}</div>
                <h4>Your meal basket is empty</h4>
                <p>Add dishes from the AI Menu Scanner to calculate combined nutritional totals.</p>
                <button type="button" class="btn btn-primary btn-sm" id="basket-empty-scan">Open AI Menu Scanner</button>
              </div>
            ` : `
              <div style="display:grid;gap:12px;">
                ${enriched.map((item, rIdx) => `
                  <div class="manual-dish-item stagger-card" style="animation-delay:${rIdx * 45}ms;align-items:flex-start;flex-wrap:wrap;gap:10px;">
                    <img src="${escapeHTML(getFoodVisualSrc(item.food))}" alt="${escapeHTML(item.food.name)}" style="width:46px;height:46px;object-fit:contain;border-radius:10px;border:1px solid var(--border);background:var(--bg-page);flex-shrink:0;">
                    <div style="min-width:160px;flex:1;">
                      <strong style="display:block;">${escapeHTML(item.food.name)}</strong>
                      <span class="form-hint">
                        ${item.multiplier}x × ${item.quantity} •
                        ${item.scaled.calories !== null ? `${Math.round(item.scaled.calories)} kcal` : 'kcal N/A'} •
                        ${item.scaled.sodium !== null ? `${Math.round(item.scaled.sodium)} mg Na` : 'Na N/A'} •
                        ${escapeHTML(formatPKR(Math.round((item.food.pricePKR || 0) * item.combinedFactor)))}
                      </span>
                    </div>
                    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                      <select class="form-control" style="padding:5px 8px;width:auto;" data-basket-mult="${item.idx}" aria-label="Serving portion">
                        ${[0.5, 1, 1.5, 2].map((m) => `<option value="${m}" ${item.multiplier === m ? 'selected' : ''}>${m}x size</option>`).join('')}
                      </select>
                      <select class="form-control" style="padding:5px 8px;width:auto;" data-basket-qty="${item.idx}" aria-label="Quantity">
                        ${[1, 2, 3, 4, 5].map((q) => `<option value="${q}" ${item.quantity === q ? 'selected' : ''}>Qty ${q}</option>`).join('')}
                      </select>
                      <button type="button" class="btn btn-ghost btn-sm" data-basket-remove="${item.idx}" aria-label="Remove item">${iconSVG('trash', 16)}</button>
                    </div>
                  </div>
                `).join('')}
              </div>
            `}
          </section>

          <section class="card dash-panel">
            <div class="panel-head">
              <h3>Combined Meal Summary</h3>
              <span class="dish-price">${escapeHTML(formatPKR(Math.round(totals.pricePKR)))}</span>
            </div>

            ${incompleteFields.length > 0 ? `
              <div class="medical-disclaimer" style="margin-bottom:14px;">
                ${iconSVG('alert', 18)}
                <div>
                  <strong>Incomplete Total Warning:</strong> Some dishes lack data for <em>${escapeHTML(incompleteFields.join(', '))}</em>. Totals exclude unavailable values and should not be assumed complete.
                </div>
              </div>
            ` : ''}

            <div style="display:grid;gap:10px;">
              <div class="manual-dish-item"><span>Total Calories</span><strong>${Math.round(totals.calories)} / ${targets.calories} kcal</strong></div>
              <div class="manual-dish-item"><span>Carbohydrates</span><strong>${totals.carbohydrates} / ${targets.carbsG} g</strong></div>
              <div class="manual-dish-item"><span>Added Sugar</span><strong>${totals.addedSugar} / ${targets.sugarG} g</strong></div>
              <div class="manual-dish-item"><span>Protein</span><strong>${totals.protein} / ${targets.proteinG} g</strong></div>
              <div class="manual-dish-item"><span>Dietary Fibre</span><strong>${totals.dietaryFibre} / ${targets.fibreG} g</strong></div>
              <div class="manual-dish-item">
                <span>Sodium</span>
                <strong style="color:${totals.sodium > targets.sodiumMg ? 'var(--coral)' : 'inherit'};">${Math.round(totals.sodium)} / ${targets.sodiumMg} mg</strong>
              </div>
              <div class="manual-dish-item"><span>Saturated Fat</span><strong>${totals.saturatedFat} g</strong></div>
            </div>

            ${enriched.length > 0 ? `
              <div style="margin-top:16px;">
                <h4 style="margin:0 0 8px;">Basket Hidden Sugar Scan</h4>
                <div style="display:grid;gap:8px;">
                  ${enriched.map((item) => {
                    const hs = detectHiddenSugars(item.food, item.combinedFactor);
                    return `
                      <div class="manual-dish-item" style="align-items:flex-start;">
                        <div>
                          <strong>${escapeHTML(item.food.name)}</strong>
                          <span class="form-hint" style="display:block;">${escapeHTML(hs.explanation)}</span>
                        </div>
                        <span class="badge ${hs.badgeClass}">${escapeHTML(hs.titleLabel)}</span>
                      </div>
                    `;
                  }).join('')}
                </div>
              </div>
            ` : ''}
          </section>
        </div>

        ${renderSmartBudgetSectionHTML(basketBudgetState, basketBudgetResult)}
      </div>
    `;

    container.querySelector('#toggle-waiter-card-btn')?.addEventListener('click', () => {
      showWaiterCard = !showWaiterCard;
      render();
    });

    container.querySelector('#optimize-meal-btn')?.addEventListener('click', () => {
      lastOptimization = optimizeMealBasket(getBasketItems(), foods, profile);
      render();
      showToast(lastOptimization.improved ? 'Generated meal optimization comparison!' : 'Basket already aligns well with your targets.', 'success');
    });

    // Smart Budget Planner in Basket
    container.querySelector('#budget-toggle-cb')?.addEventListener('change', (e) => {
      basketBudgetState.enabled = e.target.checked;
      render();
    });
    const bindBB = (sel, key, isCb = false) => {
      container.querySelector(sel)?.addEventListener('change', (e) => {
        basketBudgetState[key] = isCb ? e.target.checked : Number(e.target.value || 0);
        render();
      });
    };
    bindBB('#budget-max-pkr', 'maxBudgetPKR');
    bindBB('#budget-people', 'peopleCount');
    bindBB('#budget-tax-pct', 'taxPct');
    bindBB('#budget-service-pct', 'servicePct');
    bindBB('#budget-inc-bev', 'includeBeverages', true);
    bindBB('#budget-inc-des', 'includeDessert', true);

    container.querySelectorAll('[data-apply-budget-combo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-apply-budget-combo');
        const chosen = basketBudgetResult?.combinations.find((c) => c.mode === mode);
        if (!chosen) return;
        const nextItems = chosen.items.map((x) => ({ foodId: x.food.id, multiplier: 1, quantity: x.quantity }));
        saveBasketItems(nextItems);
        lastOptimization = null;
        render();
        showToast(`Replaced Meal Basket with "${chosen.title}"!`, 'success');
      });
    });

    container.querySelector('#apply-optimized-meal-btn')?.addEventListener('click', () => {
      const bar = container.querySelector('#optimizer-confirm-bar');
      if (bar) {
        bar.classList.remove('hidden');
      } else if (lastOptimization?.optimizedItems) {
        saveBasketItems(lastOptimization.optimizedItems);
        lastOptimization = null;
        render();
        showToast('Optimized meal applied to your basket!', 'success');
      }
    });
    container.querySelector('#confirm-apply-optimized-btn')?.addEventListener('click', () => {
      if (lastOptimization?.optimizedItems) {
        saveBasketItems(lastOptimization.optimizedItems);
        lastOptimization = null;
        render();
        showToast('Optimized meal applied to your basket!', 'success');
      }
    });
    container.querySelector('#cancel-apply-optimized-btn')?.addEventListener('click', () => {
      container.querySelector('#optimizer-confirm-bar')?.classList.add('hidden');
    });

    container.querySelector('#basket-open-ija-btn')?.addEventListener('click', () => {
      openIJustAteModal({ foods, profile, initialFood: enriched[0]?.food || null, onComplete: () => onNavigate('companion') });
    });

    container.querySelector('#basket-browse-btn')?.addEventListener('click', () => onNavigate('scanner'));
    container.querySelector('#basket-empty-scan')?.addEventListener('click', () => onNavigate('scanner'));

    container.querySelector('#basket-save-meal-btn')?.addEventListener('click', () => {
      const saved = new Set(getSavedMealIds());
      enriched.forEach((e) => saved.add(e.food.id));
      saveSavedMealIds([...saved]);
      showToast(`Saved ${enriched.length} meal item(s) to Saved Meals!`, 'success');
    });

    container.querySelector('#basket-clear-btn')?.addEventListener('click', () => {
      saveBasketItems([]);
      lastOptimization = null;
      render();
      showToast('Meal basket cleared.', 'warning');
    });

    container.querySelectorAll('[data-basket-mult]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const idx = Number(sel.getAttribute('data-basket-mult'));
        const items = [...getBasketItems()];
        if (items[idx]) {
          items[idx].multiplier = Number(sel.value);
          saveBasketItems(items);
          lastOptimization = null;
          render();
        }
      });
    });

    container.querySelectorAll('[data-basket-qty]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const idx = Number(sel.getAttribute('data-basket-qty'));
        const items = [...getBasketItems()];
        if (items[idx]) {
          items[idx].quantity = Number(sel.value);
          saveBasketItems(items);
          lastOptimization = null;
          render();
        }
      });
    });

    container.querySelectorAll('[data-basket-remove]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-basket-remove'));
        const items = [...getBasketItems()];
        items.splice(idx, 1);
        saveBasketItems(items);
        lastOptimization = null;
        render();
      });
    });

    // Waiter Card Copy & Download buttons
    const buildWaiterPlainText = () => {
      const allergiesText = (profile?.allergies || []).length ? profile.allergies.join(', ') : 'None';
      const dishesLine = enriched.length
        ? `\nOrder Items:\n${enriched.map((e) => `- ${e.food.name} (${e.multiplier}x, Qty ${e.quantity})`).join('\n')}`
        : '';
      return [
        'MEDIMENU AI — ENGLISH & URDU WAITER INSTRUCTION CARD',
        '====================================================',
        `Guest Allergies: ${allergiesText}`,
        dishesLine,
        '',
        'ENGLISH INSTRUCTIONS:',
        '- Please prepare with minimal salt, light oil/ghee, and no trans-fat margarine.',
        '- Please avoid added sugar, sweet glazes, or sweetened sauces.',
        '- Please serve dressings, chutneys, and gravies on the side.',
        '',
        'URDU INSTRUCTIONS (اردو ہدایات):',
        '- کھانے میں نمک، گھی اور اضافی تیل کم سے کم استعمال کریں۔',
        '- اضافی چینی یا میٹھی چٹنی شامل نہ کریں۔',
        '- چٹنی، ڈریسنگ یا گریوی الگ پیالی میں پیش کریں۔',
        `- الرجی سے پرہیز: ${allergiesText}`
      ].join('\n');
    };

    container.querySelector('#copy-waiter-card-btn')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(buildWaiterPlainText());
        showToast('Waiter Card copied to clipboard!', 'success');
      } catch {
        showToast('Clipboard permission unavailable; use Download Card instead.', 'warning');
      }
    });

    container.querySelector('#download-waiter-card-btn')?.addEventListener('click', () => {
      const blob = new Blob([buildWaiterPlainText()], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'MediMenu-Waiter-Card-EN-UR.txt';
      a.click();
      URL.revokeObjectURL(url);
      showToast('Waiter Card downloaded!', 'success');
    });
  }

  render();
}

export function renderWaiterCardHTML(profile, enrichedBasket = []) {
  const allergyUrduMap = {
    'nuts / peanuts': 'میوہ جات / مونگ پھلی',
    'dairy / lactose': 'دودھ اور ڈیری مصنوعات',
    'gluten / wheat': 'گندم / گلوٹین',
    'eggs': 'انڈے',
    'soy': 'سویا',
    'shellfish / fish': 'مچھلی / شیل فش'
  };
  const rawAllergies = profile?.allergies || [];
  const allergiesText = rawAllergies.length ? rawAllergies.join(', ') : 'None specified';
  const allergiesUrduText = rawAllergies.length
    ? rawAllergies.map((a) => allergyUrduMap[a.toLowerCase()] || a).join('، ')
    : 'کوئی الرجی درج نہیں';
  const condition = profile?.condition || 'both';
  const engNotes = [
    condition === 'diabetes' ? 'Please avoid added sugar, sweet glazes, and sweetened sauces.' : '',
    condition === 'heart' ? 'Please prepare with minimal salt, low oil/ghee, and no trans-fat margarine.' : '',
    condition === 'both' ? 'Please prepare with minimal salt, light oil, and no added sugar or sweet glazes.' : '',
    condition === 'wellness' ? 'Please prepare with fresh balanced oil and minimal artificial additives.' : '',
    `Allergies to strictly avoid: ${allergiesText}.`
  ].filter(Boolean);

  return `
    <section class="card" style="padding:24px;margin-bottom:24px;">
      <div class="panel-head">
        <div>
          <span class="badge badge-mint">Feature 17 • Bilingual Dining Card</span>
          <h3 style="margin:6px 0 0;">English & Urdu Waiter Card</h3>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-secondary btn-sm" id="copy-waiter-card-btn">Copy Card</button>
          <button type="button" class="btn btn-primary btn-sm" id="download-waiter-card-btn">Download Card</button>
        </div>
      </div>
      ${enrichedBasket.length ? `
        <p class="form-hint" style="margin:0 0 12px;">
          Selected dishes: ${escapeHTML(enrichedBasket.map((e) => `${e.food.name} (${e.multiplier}x)`).join(', '))}
        </p>
      ` : ''}
      <div class="waiter-card-bilingual">
        <div class="waiter-card-panel">
          <strong style="display:block;margin-bottom:8px;color:var(--emerald-dark);">For Restaurant Staff (English)</strong>
          <p style="margin:0 0 10px;font-size:0.92rem;">Hello! The guest dining with you manages dietary health targets. We kindly request:</p>
          <ul style="margin:0;padding-left:18px;font-size:0.9rem;display:grid;gap:8px;line-height:1.5;">
            ${engNotes.map((n) => `<li>${escapeHTML(n)}</li>`).join('')}
            <li>Please serve dressings, chutneys, and gravies on the side where possible.</li>
          </ul>
        </div>
        <div class="waiter-card-panel urdu-rtl">
          <strong style="display:block;margin-bottom:8px;color:var(--emerald-dark);">ریستوران عملے کے لیے ہدایات (اردو)</strong>
          <p style="margin:0 0 10px;font-size:1rem;">السلام علیکم! براہ کرم کھانا تیار کرتے وقت درج ذیل غذائی احتیاط کا خیال رکھیں:</p>
          <ul style="margin:0;padding-right:18px;font-size:0.98rem;display:grid;gap:8px;line-height:1.6;">
            <li>کھانے میں نمک، گھی اور اضافی تیل کم سے کم استعمال کریں۔</li>
            <li>اضافی چینی یا میٹھی چٹنی شامل نہ کریں۔</li>
            <li>چٹنی، ڈریسنگ یا گریوی الگ پیالی میں پیش کریں۔</li>
            <li>الرجی سے پرہیز: ${escapeHTML(allergiesUrduText)}</li>
          </ul>
        </div>
      </div>
    </section>
  `;
}
