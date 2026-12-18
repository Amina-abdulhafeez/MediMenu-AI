/**
 * MediMenu AI — Smart Budget Planner & Family Dining Combination Engine (js/budget.js)
 * Shared by AI Menu Scanner (Individual & Family Dining) and My Meal Basket.
 * Never invents missing prices and never conceals over-budget differences.
 */

import { checkFoodDietCompatibility, matchUserAllergens, scoreFoodForProfile } from './ranking.js';
import { escapeHTML, formatPKR, iconSVG } from './utils.js';

function getEffectiveTotals(items, peopleCount, taxPct = 0, servicePct = 0) {
  const subtotal = items.reduce((s, x) => s + (x.pricePKR * x.quantity), 0);
  const taxAmt = subtotal * (Number(taxPct) / 100);
  const serviceAmt = subtotal * (Number(servicePct) / 100);
  const totalBill = Number((subtotal + taxAmt + serviceAmt).toFixed(0));
  const perPerson = Number((totalBill / Math.max(1, peopleCount)).toFixed(0));

  const nutrition = { calories: 0, carbohydrates: 0, protein: 0, dietaryFibre: 0, sodium: 0, saturatedFat: 0 };
  let hasIncomplete = false;
  items.forEach(({ food, quantity }) => {
    const n = food.nutrients || {};
    Object.keys(nutrition).forEach((k) => {
      if (n[k] === null || n[k] === undefined) hasIncomplete = true;
      else nutrition[k] += Number(n[k]) * quantity;
    });
  });
  Object.keys(nutrition).forEach((k) => {
    nutrition[k] = Number(nutrition[k].toFixed(1));
  });

  return { subtotal, taxAmt: Math.round(taxAmt), serviceAmt: Math.round(serviceAmt), totalBill, perPerson, nutrition, hasIncomplete };
}

function isDessert(f) {
  return f.category === 'Desserts';
}
function isBeverage(f) {
  return f.category === 'Beverages';
}

/**
 * Generates up to 3 budget-aware combinations (Best Dietary Match, Most Affordable, Balanced Value)
 * for either 1 individual profile or a group of family members.
 */
export function buildSmartBudgetCombinations(menuEntries, profiles, options = {}) {
  const maxBudgetPKR = Number(options.maxBudgetPKR) || 0;
  const peopleCount = Math.max(1, Number(options.peopleCount) || profiles.length || 1);
  const includeBeverages = Boolean(options.includeBeverages);
  const includeDessert = Boolean(options.includeDessert);
  const taxPct = Math.max(0, Number(options.taxPct) || 0);
  const servicePct = Math.max(0, Number(options.servicePct) || 0);

  if (maxBudgetPKR <= 0) {
    return { valid: false, reason: 'Please enter a valid maximum budget greater than 0 PKR.', combinations: [] };
  }

  const feeFactor = 1 + (taxPct + servicePct) / 100;
  const maxPreTaxBudget = maxBudgetPKR / feeFactor;

  // Keep only entries with genuine known prices
  const pricedEntries = (menuEntries || [])
    .map((entry) => {
      const food = entry.food || entry;
      const hasExplicitPrice = Object.prototype.hasOwnProperty.call(entry, 'pricePKR');
      const pricePKR = hasExplicitPrice ? entry.pricePKR : food.pricePKR;
      return { food, pricePKR };
    })
    .filter((e) => e.pricePKR !== null && e.pricePKR !== undefined && Number(e.pricePKR) > 0);

  const unpricedCount = (menuEntries || []).length - pricedEntries.length;
  if (pricedEntries.length === 0) {
    return {
      valid: false,
      reason: 'No dishes with known PKR prices are available. Missing prices are never invented — add PKR prices to optimize by budget.',
      combinations: []
    };
  }

  // Evaluate compatibility & average score across all profiles
  const scoredPool = pricedEntries.map((entry) => {
    const memberEvals = profiles.map((p) => {
      const s = scoreFoodForProfile(entry.food, p, 1);
      const compat = checkFoodDietCompatibility(entry.food, p);
      const allergens = matchUserAllergens(entry.food, p.allergies || []);
      return { score: s.score, compatible: !compat.dietMismatch && allergens.length === 0 };
    });
    const avgScore = Math.round(memberEvals.reduce((s, e) => s + e.score, 0) / Math.max(1, memberEvals.length));
    const allCompatible = memberEvals.every((e) => e.compatible);
    const anyCompatible = memberEvals.some((e) => e.compatible);
    return { ...entry, avgScore, allCompatible, anyCompatible };
  });

  // Prefer strictly compatible mains for mains selection
  const mains = scoredPool.filter((e) => !isBeverage(e.food) && !isDessert(e.food) && (peopleCount > 1 ? e.anyCompatible : e.allCompatible));
  const beverages = includeBeverages ? scoredPool.filter((e) => isBeverage(e.food) && (peopleCount > 1 ? e.anyCompatible : e.allCompatible)) : [];
  const desserts = includeDessert ? scoredPool.filter((e) => isDessert(e.food) && (peopleCount > 1 ? e.anyCompatible : e.allCompatible)) : [];

  const mainSource = mains.length > 0 ? mains : scoredPool.filter((e) => !isBeverage(e.food) && !isDessert(e.food));
  if (mainSource.length === 0) {
    return {
      valid: false,
      reason: 'No priced main dishes match the dietary preferences and allergy exclusions in this selection.',
      combinations: []
    };
  }

  const minMain = [...mainSource].sort((a, b) => a.pricePKR - b.pricePKR)[0];
  const minTotalForPeople = Math.round(minMain.pricePKR * peopleCount * feeFactor);

  if (minTotalForPeople > maxBudgetPKR) {
    return {
      valid: false,
      overByPKR: minTotalForPeople - maxBudgetPKR,
      reason: `Budget insufficient: Minimum compatible meal order for ${peopleCount} diner(s) (${minMain.food.name} × ${peopleCount} + ${taxPct}% tax + ${servicePct}% service) is ${formatPKR(minTotalForPeople)}, exceeding your ${formatPKR(maxBudgetPKR)} budget by ${formatPKR(minTotalForPeople - maxBudgetPKR)}.`,
      combinations: []
    };
  }

  function assembleCombo(mode, title, badgeText) {
    const picked = new Map();
    const addDish = (entry) => {
      if (!entry) return;
      const cur = picked.get(entry.food.id);
      if (cur) cur.quantity += 1;
      else picked.set(entry.food.id, { food: entry.food, pricePKR: entry.pricePKR, quantity: 1, avgScore: entry.avgScore });
    };

    // Sort main candidates differently per strategy
    const orderedMains = [...mainSource].sort((a, b) => {
      if (mode === 'dietary') return b.avgScore - a.avgScore || a.pricePKR - b.pricePKR;
      if (mode === 'affordable') return a.pricePKR - b.pricePKR || b.avgScore - a.avgScore;
      // balanced value: combine normalized score and inverse price
      const maxP = Math.max(...mainSource.map((m) => m.pricePKR), 1);
      const valA = 0.6 * (a.avgScore / 100) + 0.4 * (1 - a.pricePKR / maxP);
      const valB = 0.6 * (b.avgScore / 100) + 0.4 * (1 - b.pricePKR / maxP);
      return valB - valA;
    });

    let runningPreTax = 0;
    // Assign 1 main per person within pre-tax budget (rotate variety in balanced/dietary when affordable)
    for (let i = 0; i < peopleCount; i += 1) {
      const remainingSlots = peopleCount - i - 1;
      const maxForThisSlot = maxPreTaxBudget - runningPreTax - remainingSlots * minMain.pricePKR;
      const eligible = orderedMains.filter((m) => m.pricePKR <= maxForThisSlot);
      const chosen = mode === 'affordable'
        ? (eligible[0] || minMain)
        : (eligible.find((m) => !picked.has(m.food.id)) || eligible[0] || minMain);
      addDish(chosen);
      runningPreTax += chosen.pricePKR;
    }

    // Add beverages if requested & affordable
    if (includeBeverages && beverages.length > 0) {
      const orderedBev = [...beverages].sort((a, b) => mode === 'affordable' ? a.pricePKR - b.pricePKR : b.avgScore - a.avgScore);
      for (let i = 0; i < peopleCount; i += 1) {
        const bev = orderedBev.find((b) => runningPreTax + b.pricePKR <= maxPreTaxBudget);
        if (bev) {
          addDish(bev);
          runningPreTax += bev.pricePKR;
        }
      }
    }

    // Add dessert if requested & affordable (shared or per-person depending on remaining budget)
    if (includeDessert && desserts.length > 0) {
      const orderedDes = [...desserts].sort((a, b) => mode === 'affordable' ? a.pricePKR - b.pricePKR : b.avgScore - a.avgScore);
      const des = orderedDes.find((d) => runningPreTax + d.pricePKR <= maxPreTaxBudget);
      if (des) {
        addDish(des);
        runningPreTax += des.pricePKR;
      }
    }

    const items = [...picked.values()];
    const totals = getEffectiveTotals(items, peopleCount, taxPct, servicePct);
    const avgComboScore = Math.round(
      items.reduce((s, x) => s + x.avgScore * x.quantity, 0) / Math.max(1, items.reduce((s, x) => s + x.quantity, 0))
    );

    return {
      mode,
      title,
      badgeText,
      items,
      ...totals,
      remainingPKR: maxBudgetPKR - totals.totalBill,
      avgScore: avgComboScore
    };
  }

  const combos = [
    assembleCombo('dietary', 'Best Dietary Match', 'Highest Health Fit'),
    assembleCombo('affordable', 'Most Affordable', 'Lowest Cost'),
    assembleCombo('balanced', 'Balanced Value', 'Health + Cost')
  ];

  // Deduplicate identical combinations while keeping distinct choices clear
  const uniqueCombos = [];
  const seenKeys = new Set();
  combos.forEach((c) => {
    const sig = c.items.map((x) => `${x.food.id}:${x.quantity}`).sort().join('|');
    if (!seenKeys.has(sig)) {
      seenKeys.add(sig);
      uniqueCombos.push(c);
    } else if (uniqueCombos.length < 3) {
      uniqueCombos.push({ ...c, title: `${c.title} (Matches Optimal)` });
    }
  });

  return {
    valid: true,
    unpricedCount,
    combinations: uniqueCombos
  };
}

/**
 * Renders interactive Smart Budget Planner UI block cleanly inside Scanner or Meal Basket.
 */
export function renderSmartBudgetSectionHTML(budgetState, result) {
  const topPick = result?.valid && result.combinations?.[0] ? result.combinations[0] : null;
  const maxB = Math.max(1, Number(budgetState.maxBudgetPKR) || 2500);
  const usedPct = topPick ? Math.min(100, Math.round((topPick.totalBill / maxB) * 100)) : 0;
  const ringCirc = 2 * Math.PI * 20;
  const ringDash = ringCirc - (ringCirc * usedPct) / 100;

  return `
    <section class="card" style="padding:20px;margin-top:20px;border:1.5px solid var(--border-strong);">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
        <div style="display:flex;align-items:center;gap:12px;">
          ${budgetState.enabled && topPick ? `
            <svg width="50" height="50" viewBox="0 0 50 50" aria-label="Budget utilization">
              <circle cx="25" cy="25" r="20" fill="none" stroke="var(--border)" stroke-width="5"/>
              <circle cx="25" cy="25" r="20" fill="none" stroke="var(--violet)" stroke-width="5" stroke-linecap="round"
                stroke-dasharray="${ringCirc.toFixed(1)}" stroke-dashoffset="${ringDash.toFixed(1)}" transform="rotate(-90 25 25)"/>
              <text x="25" y="29" text-anchor="middle" font-size="10" font-weight="800" fill="currentColor">${usedPct}%</text>
            </svg>
          ` : ''}
          <div>
            <strong style="display:inline-flex;align-items:center;gap:8px;font-size:1.04rem;">
              ${iconSVG('wallet', 18)} Smart Budget Planner
            </strong>
            <p class="form-hint" style="margin:3px 0 0;">Optimize menu combinations within your exact PKR ceiling using actual dish prices.</p>
          </div>
        </div>
        <label style="display:inline-flex;align-items:center;gap:8px;font-weight:700;font-size:0.9rem;cursor:pointer;">
          <input type="checkbox" id="budget-toggle-cb" ${budgetState.enabled ? 'checked' : ''}>
          Set My Dining Budget
        </label>
      </div>

      ${budgetState.enabled ? `
        <div class="form-grid" style="margin-top:16px;padding-top:16px;border-top:1px solid var(--border);">
          <div class="form-group">
            <label class="form-label" for="budget-max-pkr">Maximum Total Budget (PKR)</label>
            <input id="budget-max-pkr" type="number" min="100" max="200000" step="50" class="form-control" value="${escapeHTML(budgetState.maxBudgetPKR)}">
          </div>
          <div class="form-group">
            <label class="form-label" for="budget-people">Number of People</label>
            <input id="budget-people" type="number" min="1" max="20" class="form-control" value="${escapeHTML(budgetState.peopleCount)}">
          </div>
          <div class="form-group">
            <label class="form-label" for="budget-tax-pct">Optional Tax (%)</label>
            <input id="budget-tax-pct" type="number" min="0" max="40" step="0.5" class="form-control" value="${escapeHTML(budgetState.taxPct)}">
          </div>
          <div class="form-group">
            <label class="form-label" for="budget-service-pct">Optional Service Charge (%)</label>
            <input id="budget-service-pct" type="number" min="0" max="30" step="0.5" class="form-control" value="${escapeHTML(budgetState.servicePct)}">
          </div>
          <div class="form-group form-group-full" style="flex-direction:row;gap:18px;flex-wrap:wrap;">
            <label style="display:inline-flex;align-items:center;gap:6px;font-size:0.88rem;cursor:pointer;">
              <input type="checkbox" id="budget-inc-bev" ${budgetState.includeBeverages ? 'checked' : ''}> Include Beverages
            </label>
            <label style="display:inline-flex;align-items:center;gap:6px;font-size:0.88rem;cursor:pointer;">
              <input type="checkbox" id="budget-inc-des" ${budgetState.includeDessert ? 'checked' : ''}> Include Dessert
            </label>
          </div>
        </div>

        ${result ? (!result.valid ? `
          <div class="medical-disclaimer" style="margin-top:16px;">
            ${iconSVG('alert', 18)}
            <div>${escapeHTML(result.reason)}</div>
          </div>
        ` : `
          ${result.unpricedCount > 0 ? `<p class="form-hint" style="margin:10px 0 0;">Note: ${result.unpricedCount} menu item(s) had missing prices and were excluded from budget calculations.</p>` : ''}
          <div class="budget-cards-grid" style="margin-top:16px;">
            ${result.combinations.map((c) => `
              <article class="card" style="padding:16px;display:flex;flex-direction:column;justify-content:space-between;gap:10px;background:var(--bg-subtle);">
                <div>
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:6px;">
                    <span class="badge badge-mint">${escapeHTML(c.badgeText)}</span>
                    <span class="form-hint">Score ~${c.avgScore}/100</span>
                  </div>
                  <h4 style="margin:0 0 8px;">${escapeHTML(c.title)}</h4>
                  <ul style="margin:0 0 10px;padding-left:16px;font-size:0.84rem;display:grid;gap:4px;">
                    ${c.items.map((x) => `
                      <li>${escapeHTML(x.food.name)} × ${x.quantity} (${escapeHTML(formatPKR(x.pricePKR * x.quantity))})</li>
                    `).join('')}
                  </ul>
                  <div style="font-size:0.82rem;border-top:1px solid var(--border);padding-top:8px;display:grid;gap:3px;">
                    <div>Subtotal: ${escapeHTML(formatPKR(c.subtotal))} | Tax/Svc: ${escapeHTML(formatPKR(c.taxAmt + c.serviceAmt))}</div>
                    <div><strong>Total: ${escapeHTML(formatPKR(c.totalBill))}</strong> • Per Person: <strong>${escapeHTML(formatPKR(c.perPerson))}</strong></div>
                    <div style="color:var(--emerald-dark);font-weight:700;">Remaining: ${escapeHTML(formatPKR(c.remainingPKR))}</div>
                    <div class="form-hint" style="margin-top:4px;">
                      ~${Math.round(c.nutrition.calories)} kcal • ${c.nutrition.carbohydrates}g carbs • ${Math.round(c.nutrition.sodium)}mg Na
                      ${c.hasIncomplete ? ' (partial nutrients)' : ''}
                    </div>
                  </div>
                </div>
                <button type="button" class="btn btn-primary btn-sm" data-apply-budget-combo="${c.mode}">Add Combination to Basket</button>
              </article>
            `).join('')}
          </div>
        `) : ''}
      ` : ''}
    </section>
  `;
}
