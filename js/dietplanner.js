/**
 * MediMenu AI — Personalized 7-Day Weekly Diet Planner (js/dietplanner.js)
 * Adapts to health profile, allergies, disliked foods, cuisine preferences, PKR budget & data completeness.
 */

import { buildDiaryEntryFromFood } from './diary.js';
import { openIJustAteModal } from './mealresponse.js';
import { getDailyTargets, getFoodVisualSrc } from './nutrition.js';
import { checkFoodDietCompatibility, matchUserAllergens, scoreFoodForProfile } from './ranking.js';
import {
  getDietPlan,
  getIsDemoMode,
  getMealDiary,
  getSavedMealIds,
  saveDietPlan,
  saveMealDiary,
  saveSavedMealIds
} from './storage.js';
import { escapeHTML, formatPKR, iconSVG, showToast } from './utils.js';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MEAL_SLOTS = [
  { key: 'breakfast', label: 'Breakfast', time: '08:00', cats: ['Breakfast', 'Salads & Healthy Meals'] },
  { key: 'morningSnack', label: 'Morning Snack', time: '11:00', cats: ['Salads & Healthy Meals', 'Beverages'] },
  { key: 'lunch', label: 'Lunch', time: '13:30', cats: ['Pakistani Cuisine', 'Chinese & Continental', 'Salads & Healthy Meals'] },
  { key: 'eveningSnack', label: 'Evening Snack', time: '17:00', cats: ['Beverages', 'Salads & Healthy Meals'] },
  { key: 'dinner', label: 'Dinner', time: '20:00', cats: ['Chinese & Continental', 'Pakistani Cuisine', 'Salads & Healthy Meals'] }
];

/**
 * Pure day-plan generator respecting profile, allergies, dislikes, cuisine prefs, budget & variety.
 */
export function buildBalancedDayPlan(foods, profile, usedCounts = new Map()) {
  const budgetCap = Number(profile?.dailyBudgetPKR) || 2000;
  const userAllergies = profile?.allergies || [];

  const compatible = foods
    .map((f) => {
      const compat = checkFoodDietCompatibility(f, profile);
      const allergens = matchUserAllergens(f, userAllergies);
      const evalRes = scoreFoodForProfile(f, profile, 1);
      return {
        food: f,
        score: evalRes.score,
        missingCount: evalRes.missingCount,
        valid: !compat.dietMismatch && compat.matchedDisliked.length === 0 && allergens.length === 0 && evalRes.missingCount < 5
      };
    })
    .filter((x) => x.valid);

  if (compatible.length === 0) {
    return {
      ok: false,
      error: `Could not generate meals satisfying all combined requirements (${profile?.dietPreference || 'diet'}, allergies: ${(userAllergies).join(', ') || 'none'}, disliked foods: ${(profile?.dislikedFoods || []).join(', ') || 'none'}).`
    };
  }

  const dayPlan = {};
  let spentToday = 0;

  MEAL_SLOTS.forEach((slot) => {
    const remainingBudget = Math.max(120, budgetCap - spentToday);
    let pool = compatible.filter((x) => slot.cats.includes(x.food.category));
    if (pool.length === 0) pool = compatible;

    // For main meals (Breakfast / Lunch / Dinner), prefer substantive dishes (>= 220 kcal) when available
    if (['breakfast', 'lunch', 'dinner'].includes(slot.key)) {
      const hearty = pool.filter((x) => (x.food.nutrients?.calories ?? 0) >= 220);
      if (hearty.length) pool = hearty;
    }

    // Prefer items within remaining daily budget and with lowest reuse frequency
    const budgetedPool = pool.filter((x) => !x.food.pricePKR || x.food.pricePKR <= remainingBudget);
    const activePool = budgetedPool.length ? budgetedPool : pool;

    activePool.sort((a, b) => {
      const useA = usedCounts.get(a.food.id) || 0;
      const useB = usedCounts.get(b.food.id) || 0;
      const adjA = a.score - useA * 18;
      const adjB = b.score - useB * 18;
      return adjB - adjA;
    });

    const pick = activePool[0]?.food;
    if (pick) {
      usedCounts.set(pick.id, (usedCounts.get(pick.id) || 0) + 1);
      spentToday += pick.pricePKR || 0;
      dayPlan[slot.key] = {
        foodId: pick.id,
        name: pick.name,
        pricePKR: pick.pricePKR ?? null,
        calories: pick.nutrients.calories ?? null,
        carbs: pick.nutrients.carbohydrates ?? null,
        protein: pick.nutrients.protein ?? null,
        sodium: pick.nutrients.sodium ?? null,
        incomplete: Object.values(pick.nutrients).some((v) => v === null),
        eaten: false
      };
    }
  });

  return { ok: true, dayPlan };
}

export function renderDietPlannerView(container, { profile, foods }) {
  let activeDay = 'Mon';
  let weeklyPlan = getDietPlan() || {};
  let showGroceryModal = false;
  let lastConstraintNotice = '';

  // Seed Demo Plan automatically if in Demo Mode and plan is empty
  if (getIsDemoMode() && Object.keys(weeklyPlan).length === 0 && foods.length > 0) {
    const used = new Map();
    DAYS.forEach((d) => {
      const res = buildBalancedDayPlan(foods, profile, used);
      if (res.ok) weeklyPlan[d] = res.dayPlan;
    });
    saveDietPlan(weeklyPlan);
  }

  function sumDay(dayMeals) {
    const totals = { calories: 0, carbs: 0, protein: 0, sodium: 0, pricePKR: 0, completeSlots: 0, totalSlots: 0 };
    if (!dayMeals) return totals;
    Object.values(dayMeals).forEach((m) => {
      if (!m) return;
      totals.totalSlots += 1;
      if (!m.incomplete) totals.completeSlots += 1;
      totals.calories += Number(m.calories) || 0;
      totals.carbs += Number(m.carbs) || 0;
      totals.protein += Number(m.protein) || 0;
      totals.sodium += Number(m.sodium) || 0;
      totals.pricePKR += Number(m.pricePKR) || 0;
    });
    return totals;
  }

  function buildGroceryList() {
    const ingMap = new Map();
    const IGNORE_ADDITIVES = new Set(['phosphoric acid', 'artificial sweeteners', 'caramel color', 'carbonated water', 'purified water', 'water', 'ice']);
    DAYS.forEach((d) => {
      const slots = weeklyPlan[d] || {};
      Object.values(slots).forEach((m) => {
        if (!m?.foodId) return;
        const food = foods.find((f) => f.id === m.foodId);
        (food?.ingredients || []).forEach((ing) => {
          let clean = String(ing).trim().toLowerCase().replace(/^fresh\s+/, '');
          if (!clean || IGNORE_ADDITIVES.has(clean)) return;
          if (clean === 'cooking oil') clean = 'olive / cooking oil';
          ingMap.set(clean, (ingMap.get(clean) || 0) + 1);
        });
      });
    });
    return [...ingMap.entries()].sort((a, b) => b[1] - a[1]);
  }

  function render() {
    const isDemo = getIsDemoMode();
    const targets = getDailyTargets(profile);
    const dayMeals = weeklyPlan[activeDay] || {};
    const summary = sumDay(dayMeals);
    const weeklyCost = DAYS.reduce((acc, d) => acc + sumDay(weeklyPlan[d]).pricePKR, 0);
    const groceryItems = showGroceryModal ? buildGroceryList() : [];

    container.innerHTML = `
      <div class="view-animate">
        <div class="panel-head" style="margin-bottom:18px;">
          <div>
            <h2 style="margin:0;">Personalized 7-Day Diet Planner</h2>
            <p class="form-hint" style="margin:4px 0 0;">
              Uses ${escapeHTML(profile?.condition || 'both')} priorities, allergies, dislikes, cuisine prefs & ${escapeHTML(formatPKR(profile?.dailyBudgetPKR || 1500))}/day target.
            </p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary btn-sm" id="gen-week-plan-btn">${iconSVG('calendar', 16)} Generate Weekly Plan</button>
            <button type="button" class="btn btn-secondary btn-sm" id="regen-day-btn">Regenerate ${activeDay}</button>
            <button type="button" class="btn btn-soft btn-sm" id="toggle-grocery-btn">Generate Grocery List</button>
            <button type="button" class="btn btn-ghost btn-sm" id="print-plan-btn">${iconSVG('printer', 16)} Print</button>
          </div>
        </div>

        ${lastConstraintNotice ? `
          <div class="medical-disclaimer" style="margin-bottom:16px;">
            ${iconSVG('alert', 18)} <div>${escapeHTML(lastConstraintNotice)}</div>
          </div>
        ` : ''}

        <!-- 7-Day Interactive Calendar Strip -->
        <div class="week-strip" role="tablist" aria-label="Monday to Sunday">
          ${DAYS.map((day) => `
            <button type="button" class="day-tab ${activeDay === day ? 'active' : ''}" data-plan-day="${day}">
              <strong style="display:block;font-size:0.95rem;">${day}</strong>
              <span style="font-size:0.75rem;opacity:0.85;">${weeklyPlan[day] ? `${Object.keys(weeklyPlan[day]).length} meals` : 'Empty'}</span>
            </button>
          `).join('')}
        </div>

        <!-- Daily & Weekly Summary -->
        <section class="card" style="padding:20px;margin-bottom:22px;">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:14px;">
            <div>
              <span class="badge ${isDemo ? 'badge-amber' : 'badge-mint'}">${activeDay} Nutrition & Cost</span>
              <h3 style="margin:6px 0 0;">Completeness: ${summary.completeSlots}/${summary.totalSlots || 5} Meals Complete</h3>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:16px;font-size:0.88rem;">
              <div><strong>${Math.round(summary.calories)}</strong> / ${targets.calories} kcal</div>
              <div><strong>${summary.carbs.toFixed(0)}g</strong> / ${targets.carbsG}g Carbs</div>
              <div><strong>${summary.protein.toFixed(0)}g</strong> / ${targets.proteinG}g Protein</div>
              <div><strong>${Math.round(summary.sodium)}mg</strong> / ${targets.sodiumMg}mg Na</div>
              <div><strong>Day Cost:</strong> ${escapeHTML(formatPKR(summary.pricePKR))}</div>
              <div><strong>Week Est:</strong> ${escapeHTML(formatPKR(weeklyCost))}</div>
            </div>
          </div>
        </section>

        ${showGroceryModal ? `
          <section class="card" style="padding:20px;margin-bottom:22px;border:1.5px solid var(--emerald);">
            <div class="panel-head">
              <h3>Weekly Grocery & Ingredient List (${groceryItems.length} ingredients)</h3>
              <button type="button" class="btn btn-ghost btn-sm" id="close-grocery-btn">Hide</button>
            </div>
            ${groceryItems.length === 0 ? `<p class="form-hint">Generate a weekly plan first to build your ingredient list.</p>` : `
              <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:8px;">
                ${groceryItems.map(([ing, count], gIdx) => `
                  <div class="manual-dish-item scanner-row-reveal" style="--row-i:${Math.min(gIdx, 12)};padding:8px 12px;">
                    <span style="text-transform:capitalize;">${escapeHTML(ing)}</span>
                    <span class="badge badge-neutral">${count}×</span>
                  </div>
                `).join('')}
              </div>
            `}
          </section>
        ` : ''}

        <!-- 5 Daily Meal Slots -->
        <div class="meal-slots-grid planner-day-animate">
          ${MEAL_SLOTS.map((slot, sIdx) => {
            const meal = dayMeals[slot.key];
            const mealFood = meal?.foodId ? foods.find((f) => f.id === meal.foodId) : null;
            return `
              <article class="card meal-slot-card stagger-card" style="--stagger-i:${sIdx};">
                <div class="panel-head" style="margin-bottom:10px;">
                  <div>
                    <span class="badge badge-neutral">${escapeHTML(slot.time)}</span>
                    ${meal?.eaten ? `<span class="badge badge-mint" style="margin-left:6px;">Eaten ✓</span>` : ''}
                    <h4 style="margin:6px 0 0;font-size:1.02rem;">${escapeHTML(slot.label)}</h4>
                  </div>
                  <button type="button" class="btn btn-soft btn-sm" data-replace-slot="${slot.key}">
                    ${meal ? 'Replace Meal' : '+ Assign'}
                  </button>
                </div>
                ${meal ? `
                  <div style="display:flex;gap:12px;align-items:center;padding:12px;border-radius:12px;background:var(--bg-page);border:1px solid var(--border);margin-bottom:10px;">
                    <img src="${escapeHTML(mealFood ? getFoodVisualSrc(mealFood) : 'assets/images/food/dish-tikka-photo.webp')}" alt="${escapeHTML(meal.name)}" style="width:46px;height:46px;object-fit:contain;border-radius:10px;border:1px solid var(--border);flex-shrink:0;">
                    <div style="min-width:0;flex:1;">
                      <strong style="display:block;margin-bottom:4px;">${escapeHTML(meal.name)}</strong>
                      <span class="form-hint">
                        ${meal.calories ?? 'N/A'} kcal • ${meal.carbs ?? 'N/A'}g carbs • ${meal.protein ?? 'N/A'}g protein • ${meal.sodium ?? 'N/A'}mg Na • ${meal.pricePKR ? formatPKR(meal.pricePKR) : 'Price N/A'}
                      </span>
                    </div>
                  </div>
                  <div style="display:flex;gap:6px;flex-wrap:wrap;">
                    <button type="button" class="btn btn-primary btn-sm" data-slot-eaten="${slot.key}">${meal.eaten ? 'Undo Eaten' : 'Mark as Eaten'}</button>
                    <button type="button" class="btn btn-soft btn-sm" data-slot-ija="${slot.key}">${iconSVG('utensils', 14)} Track Response</button>
                    <button type="button" class="btn btn-secondary btn-sm" data-slot-diary="${slot.key}">Add to Diary</button>
                    <button type="button" class="btn btn-ghost btn-sm" data-slot-save="${slot.key}">Save Meal</button>
                  </div>
                ` : `
                  <div class="empty-state" style="padding:16px;">
                    <p style="margin:0;">No meal assigned for ${escapeHTML(slot.label)} on ${activeDay}.</p>
                  </div>
                `}
              </article>
            `;
          }).join('')}
        </div>
      </div>
    `;

    // Wire events
    container.querySelectorAll('[data-plan-day]').forEach((btn) => {
      btn.addEventListener('click', () => { activeDay = btn.getAttribute('data-plan-day'); render(); });
    });

    container.querySelector('#gen-week-plan-btn')?.addEventListener('click', () => {
      const used = new Map();
      let failedMsg = '';
      DAYS.forEach((d) => {
        const res = buildBalancedDayPlan(foods, profile, used);
        if (res.ok) weeklyPlan[d] = res.dayPlan;
        else failedMsg = res.error;
      });
      lastConstraintNotice = failedMsg;
      if (!failedMsg) {
        saveDietPlan(weeklyPlan);
        showToast('Generated balanced 7-day plan matching your profile & budget!', 'success');
      }
      render();
    });

    container.querySelector('#regen-day-btn')?.addEventListener('click', () => {
      const res = buildBalancedDayPlan(foods, profile, new Map());
      if (res.ok) {
        weeklyPlan[activeDay] = res.dayPlan;
        lastConstraintNotice = '';
        saveDietPlan(weeklyPlan);
        showToast(`Regenerated ${activeDay} meal schedule.`, 'success');
      } else {
        lastConstraintNotice = res.error;
      }
      render();
    });

    container.querySelector('#toggle-grocery-btn')?.addEventListener('click', () => { showGroceryModal = !showGroceryModal; render(); });
    container.querySelector('#close-grocery-btn')?.addEventListener('click', () => { showGroceryModal = false; render(); });
    container.querySelector('#print-plan-btn')?.addEventListener('click', () => window.print());

    container.querySelectorAll('[data-replace-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slotKey = btn.getAttribute('data-replace-slot');
        const currentName = weeklyPlan[activeDay]?.[slotKey]?.name;
        const slotMeta = MEAL_SLOTS.find((s) => s.key === slotKey);
        const pool = foods.filter((f) => (
          f.name !== currentName
          && (!slotMeta || slotMeta.cats.includes(f.category))
          && !checkFoodDietCompatibility(f, profile).dietMismatch
          && matchUserAllergens(f, profile?.allergies || []).length === 0
        ));
        if (!pool.length) {
          showToast('No additional compatible swap fits your strict diet/allergy settings.', 'warning');
          return;
        }
        pool.sort((a, b) => scoreFoodForProfile(b, profile, 1).score - scoreFoodForProfile(a, profile, 1).score);
        const pick = pool[Math.min(pool.length - 1, Math.floor(Math.random() * Math.min(4, pool.length)))];
        if (!weeklyPlan[activeDay]) weeklyPlan[activeDay] = {};
        weeklyPlan[activeDay][slotKey] = {
          foodId: pick.id,
          name: pick.name,
          pricePKR: pick.pricePKR ?? null,
          calories: pick.nutrients.calories ?? null,
          carbs: pick.nutrients.carbohydrates ?? null,
          protein: pick.nutrients.protein ?? null,
          sodium: pick.nutrients.sodium ?? null,
          incomplete: Object.values(pick.nutrients).some((v) => v === null),
          eaten: false
        };
        saveDietPlan(weeklyPlan);
        showToast(`Replaced ${slotKey} with ${pick.name}.`, 'success');
        render();
      });
    });

    container.querySelectorAll('[data-slot-eaten]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slotKey = btn.getAttribute('data-slot-eaten');
        const meal = weeklyPlan[activeDay]?.[slotKey];
        if (!meal) return;
        meal.eaten = !meal.eaten;
        saveDietPlan(weeklyPlan);
        render();
      });
    });

    container.querySelectorAll('[data-slot-diary]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slotKey = btn.getAttribute('data-slot-diary');
        const meal = weeklyPlan[activeDay]?.[slotKey];
        const food = foods.find((f) => f.id === meal?.foodId);
        const slotMeta = MEAL_SLOTS.find((s) => s.key === slotKey);
        if (!food) return;
        const entry = buildDiaryEntryFromFood(food, {
          date: new Date().toISOString().slice(0, 10),
          time: slotMeta?.time || '12:00',
          category: slotMeta?.label || 'Lunch',
          source: 'Diet Planner'
        });
        saveMealDiary([entry, ...getMealDiary()]);
        showToast(`Logged ${food.name} to Meal Diary!`, 'success');
      });
    });

    container.querySelectorAll('[data-slot-ija]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slotKey = btn.getAttribute('data-slot-ija');
        const meal = weeklyPlan[activeDay]?.[slotKey];
        const food = foods.find((f) => f.id === meal?.foodId);
        if (!food) return;
        openIJustAteModal({ foods, profile, initialFood: food });
      });
    });

    container.querySelectorAll('[data-slot-save]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slotKey = btn.getAttribute('data-slot-save');
        const meal = weeklyPlan[activeDay]?.[slotKey];
        if (!meal?.foodId) return;
        const saved = new Set(getSavedMealIds());
        saved.add(meal.foodId);
        saveSavedMealIds([...saved]);
        showToast(`Saved ${meal.name} to Saved Meals!`, 'success');
      });
    });
  }

  render();
}
