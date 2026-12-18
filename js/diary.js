/**
 * MediMenu AI — Complete Daily Meal Diary & Intake Analytics (js/diary.js)
 * Connects Scanned Menus, Nutrition Labels, Manual Search, & Saved/Basket Meals.
 */

import { openIJustAteModal } from './mealresponse.js';
import { getDailyTargets, getFoodVisualSrc, scaleFoodNutrients } from './nutrition.js';
import { getLastScannedMenuFoods } from './scanner.js';
import {
  getBasketItems,
  getIsDemoMode,
  getMealDiary,
  getSavedLabels,
  getSavedMealIds,
  loadProfile,
  saveMealDiary
} from './storage.js';
import { detectHiddenSugars } from './sugardetector.js';
import { escapeHTML, formatPKR, iconSVG, showToast } from './utils.js';

export const DIARY_CATEGORIES = [
  'Breakfast',
  'Morning snack',
  'Lunch',
  'Evening snack',
  'Dinner',
  'Additional snacks'
];

const TRACKED_KEYS = [
  'calories', 'protein', 'carbohydrates', 'dietaryFibre',
  'totalSugar', 'addedSugar', 'sodium', 'totalFat', 'saturatedFat'
];

let diaryChartInstance = null;

/**
 * Computes summed nutrition totals, missing-field flags, and expenditure across any date window.
 */
export function summarizeDiaryRange(entries, startDate, endDate) {
  const filtered = (entries || []).filter((e) => {
    if (!e.date) return false;
    if (startDate && e.date < startDate) return false;
    if (endDate && e.date > endDate) return false;
    return true;
  });

  const totals = {
    calories: 0, protein: 0, carbohydrates: 0, dietaryFibre: 0,
    totalSugar: 0, addedSugar: 0, sodium: 0, totalFat: 0, saturatedFat: 0,
    spentPKR: 0
  };
  const incompleteSet = new Set();

  filtered.forEach((e) => {
    TRACKED_KEYS.forEach((k) => {
      if (e[k] === null || e[k] === undefined || Number.isNaN(Number(e[k]))) {
        incompleteSet.add(k);
      } else {
        totals[k] += Number(e[k]);
      }
    });
    if (Array.isArray(e.incompleteFields)) {
      e.incompleteFields.forEach((f) => incompleteSet.add(f));
    }
    if (e.pricePKR !== null && e.pricePKR !== undefined) {
      totals.spentPKR += Number(e.pricePKR) || 0;
    }
  });

  Object.keys(totals).forEach((k) => {
    totals[k] = Number(totals[k].toFixed(1));
  });

  return {
    entries: filtered,
    totals,
    incompleteFields: [...incompleteSet]
  };
}

export function buildDiaryEntryFromFood(food, {
  date,
  time,
  category = 'Lunch',
  multiplier = 1,
  quantity = 1,
  source = 'Manual Food Search',
  notes = '',
  priceOverridePKR = null
}) {
  const factor = Number(multiplier) * Number(quantity);
  const scaled = scaleFoodNutrients(food, factor);
  const incompleteFields = TRACKED_KEYS.filter((k) => scaled[k] === null);
  const hs = detectHiddenSugars(food, factor);
  const unitPrice = priceOverridePKR ?? food.pricePKR;

  return {
    id: `diary-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    date: date || new Date().toISOString().slice(0, 10),
    time: time || new Date().toTimeString().slice(0, 5),
    category,
    foodId: food.id,
    name: food.name,
    multiplier: Number(multiplier),
    quantity: Number(quantity),
    pricePKR: unitPrice ? Math.round(unitPrice * factor) : null,
    calories: scaled.calories,
    protein: scaled.protein,
    carbohydrates: scaled.carbohydrates,
    dietaryFibre: scaled.dietaryFibre,
    totalSugar: scaled.totalSugar,
    addedSugar: scaled.addedSugar,
    sodium: scaled.sodium,
    totalFat: scaled.totalFat,
    saturatedFat: scaled.saturatedFat,
    incompleteFields,
    hiddenSugarStatus: hs.titleLabel,
    source,
    notes
  };
}

function renderCircularRing(label, value, target, unit) {
  const pct = target > 0 ? Math.min(100, Math.round((value / target) * 100)) : 0;
  const r = 32;
  const circ = 2 * Math.PI * r;
  const offset = circ - (pct / 100) * circ;
  const color = pct > 98 ? 'var(--coral)' : pct > 75 ? 'var(--amber)' : 'var(--emerald)';

  return `
    <div class="card ring-card">
      <div class="circular-ring">
        <svg width="78" height="78" viewBox="0 0 78 78">
          <circle cx="39" cy="39" r="${r}" fill="none" stroke="var(--border)" stroke-width="7"/>
          <circle cx="39" cy="39" r="${r}" fill="none" stroke="${color}" stroke-width="7"
            stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}" stroke-linecap="round"/>
        </svg>
        <span class="circular-ring-val">${pct}%</span>
      </div>
      <strong style="font-size:0.9rem;">${escapeHTML(label)}</strong>
      <span class="form-hint">${Math.round(value)} / ${target} ${escapeHTML(unit)}</span>
    </div>
  `;
}

export function renderMealDiaryView(container, { foods, onNavigate }) {
  const todayStr = new Date().toISOString().slice(0, 10);
  let selectedDate = todayStr;
  let periodView = 'daily'; // 'daily' | 'weekly' | 'monthly'
  let addMethod = 'search'; // 'search' | 'scanned' | 'labels' | 'saved'
  let searchQuery = '';
  let editingEntryId = null;

  function getWindowBounds() {
    if (periodView === 'daily') return { start: selectedDate, end: selectedDate, label: selectedDate };
    const end = selectedDate;
    const d = new Date(`${selectedDate}T00:00:00`);
    d.setDate(d.getDate() - (periodView === 'weekly' ? 6 : 29));
    return { start: d.toISOString().slice(0, 10), end, label: `${d.toISOString().slice(0, 10)} to ${end}` };
  }

  function render() {
    const profile = loadProfile();
    const targets = getDailyTargets(profile);
    const isDemo = getIsDemoMode();
    const allEntries = getMealDiary();
    const bounds = getWindowBounds();
    const summary = summarizeDiaryRange(allEntries, bounds.start, bounds.end);

    const timeline = [...summary.entries].sort((a, b) => (
      a.date === b.date ? a.time.localeCompare(b.time) : b.date.localeCompare(a.date)
    ));

    const daysCount = periodView === 'daily' ? 1 : (periodView === 'weekly' ? 7 : 30);
    const periodMultiplier = periodView === 'daily' ? 1 : daysCount;

    const scannedMenuFoods = getLastScannedMenuFoods(foods);
    const savedLabels = getSavedLabels();
    const savedMealFoods = foods.filter((f) => getSavedMealIds().includes(f.id));
    const basketItems = getBasketItems();

    const searchMatches = searchQuery.trim()
      ? foods.filter((f) => f.name.toLowerCase().includes(searchQuery.trim().toLowerCase()) || (f.aliases || []).some((a) => a.toLowerCase().includes(searchQuery.trim().toLowerCase()))).slice(0, 12)
      : foods.slice(0, 8);

    const editingItem = editingEntryId ? allEntries.find((e) => e.id === editingEntryId) : null;

    container.innerHTML = `
      <div class="view-animate">
        <div class="panel-head" style="margin-bottom:18px;">
          <div>
            <h2 style="margin:0;">Daily Meal Diary & Nutrition Log</h2>
            <p class="form-hint" style="margin:4px 0 0;">
              Record meals from scanned menus, food labels, searches, or saved baskets. ${isDemo ? '(Demo entries shown)' : ''}
            </p>
          </div>
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary btn-sm" id="diary-open-ija-btn">${iconSVG('utensils', 15)} I Just Ate</button>
            <input type="date" id="diary-date-picker" class="form-control" style="padding:7px 10px;width:auto;" value="${escapeHTML(selectedDate)}" aria-label="Select diary date">
            <div class="segmented-control">
              ${['daily', 'weekly', 'monthly'].map((pv) => `
                <button type="button" class="seg-btn ${periodView === pv ? 'active' : ''}" data-diary-period="${pv}">
                  ${pv.charAt(0).toUpperCase() + pv.slice(1)}
                </button>
              `).join('')}
            </div>
          </div>
        </div>

        <!-- Circular Progress Rings (5 Core Targets) -->
        <div class="ring-grid">
          ${renderCircularRing('Calories', summary.totals.calories, targets.calories * periodMultiplier, 'kcal')}
          ${renderCircularRing('Protein', summary.totals.protein, targets.proteinG * periodMultiplier, 'g')}
          ${renderCircularRing('Carbs', summary.totals.carbohydrates, targets.carbsG * periodMultiplier, 'g')}
          ${renderCircularRing('Fibre', summary.totals.dietaryFibre, targets.fibreG * periodMultiplier, 'g')}
          ${renderCircularRing('Sodium', summary.totals.sodium, targets.sodiumMg * periodMultiplier, 'mg')}
        </div>

        <!-- Extended Totals Strip & Incomplete Flag -->
        <section class="card" style="padding:18px 20px;margin-bottom:22px;">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
            <div>
              <strong>${escapeHTML(bounds.label)}</strong> (${timeline.length} entries) •
              <span class="form-hint">
                Total Sugar: <strong>${summary.totals.totalSugar} g</strong> •
                Added Sugar: <strong>${summary.totals.addedSugar} g</strong> (goal ≤ ${targets.sugarG * periodMultiplier} g) •
                Total Fat: <strong>${summary.totals.totalFat} g</strong> •
                Sat Fat: <strong>${summary.totals.saturatedFat} g</strong> •
                Est. Cost: <strong>${escapeHTML(formatPKR(Math.round(summary.totals.spentPKR)))}</strong>
              </span>
            </div>
            ${summary.incompleteFields.length > 0 ? `<span class="badge badge-amber">Incomplete data: ${escapeHTML(summary.incompleteFields.join(', '))}</span>` : `<span class="badge badge-mint">All tracked nutrients complete</span>`}
          </div>
        </section>

        <div class="dash-grid" style="margin-bottom:24px;">
          <!-- Left: 4 Methods to Add Meal Entry -->
          <section class="card dash-panel">
            <div class="panel-head">
              <h3>${editingItem ? 'Edit Meal Entry' : 'Add Meal Entry'}</h3>
              <div class="segmented-control">
                <button type="button" class="seg-btn ${addMethod === 'search' ? 'active' : ''}" data-add-method="search">Search</button>
                <button type="button" class="seg-btn ${addMethod === 'scanned' ? 'active' : ''}" data-add-method="scanned">Menus</button>
                <button type="button" class="seg-btn ${addMethod === 'labels' ? 'active' : ''}" data-add-method="labels">Labels</button>
                <button type="button" class="seg-btn ${addMethod === 'saved' ? 'active' : ''}" data-add-method="saved">Saved/Basket</button>
              </div>
            </div>

            ${editingItem ? `
              <form id="diary-edit-form" class="form-grid">
                <div class="form-group form-group-full">
                  <label class="form-label" for="de-name">Food Name</label>
                  <input id="de-name" type="text" class="form-control" value="${escapeHTML(editingItem.name)}" required>
                </div>
                <div class="form-group">
                  <label class="form-label" for="de-date">Date</label>
                  <input id="de-date" type="date" class="form-control" value="${escapeHTML(editingItem.date)}" required>
                </div>
                <div class="form-group">
                  <label class="form-label" for="de-time">Time</label>
                  <input id="de-time" type="time" class="form-control" value="${escapeHTML(editingItem.time)}" required>
                </div>
                <div class="form-group">
                  <label class="form-label" for="de-cat">Meal Category</label>
                  <select id="de-cat" class="form-control">
                    ${DIARY_CATEGORIES.map((c) => `<option value="${escapeHTML(c)}" ${editingItem.category === c ? 'selected' : ''}>${escapeHTML(c)}</option>`).join('')}
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label" for="de-notes">Notes</label>
                  <input id="de-notes" type="text" class="form-control" value="${escapeHTML(editingItem.notes || '')}">
                </div>
                <div class="form-group form-group-full" style="flex-direction:row;gap:10px;">
                  <button type="submit" class="btn btn-primary btn-sm">Update Entry</button>
                  <button type="button" class="btn btn-secondary btn-sm" id="de-cancel-btn">Cancel</button>
                </div>
              </form>
            ` : `
              <div class="form-grid" style="margin-bottom:14px;">
                <div class="form-group">
                  <label class="form-label" for="diary-entry-cat">Meal Category</label>
                  <select id="diary-entry-cat" class="form-control">
                    ${DIARY_CATEGORIES.map((c) => `<option value="${escapeHTML(c)}">${escapeHTML(c)}</option>`).join('')}
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label" for="diary-entry-time">Time</label>
                  <input id="diary-entry-time" type="time" class="form-control" value="${new Date().toTimeString().slice(0, 5)}">
                </div>
                <div class="form-group">
                  <label class="form-label" for="diary-entry-mult">Portion Size</label>
                  <select id="diary-entry-mult" class="form-control">
                    <option value="0.5">0.5 serving</option>
                    <option value="1" selected>1 serving</option>
                    <option value="1.5">1.5 servings</option>
                    <option value="2">2 servings</option>
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label" for="diary-entry-qty">Quantity</label>
                  <input id="diary-entry-qty" type="number" min="1" max="10" class="form-control" value="1">
                </div>
                <div class="form-group form-group-full">
                  <label class="form-label" for="diary-entry-notes">Optional Notes</label>
                  <input id="diary-entry-notes" type="text" class="form-control" placeholder="e.g., Less oil, light salt">
                </div>
              </div>

              ${addMethod === 'search' ? `
                <div style="margin-bottom:12px;">
                  <input type="text" id="diary-search-input" class="form-control" placeholder="Search ${foods.length} foods (e.g., Biryani, Daal, Oats)..." value="${escapeHTML(searchQuery)}">
                </div>
                <div style="display:grid;gap:8px;max-height:220px;overflow-y:auto;">
                  ${searchMatches.map((f) => `
                    <div class="manual-dish-item">
                      <div>
                        <strong>${escapeHTML(f.name)}</strong>
                        <span class="form-hint" style="display:block;">${f.nutrients.calories ?? 'N/A'} kcal • ${f.nutrients.carbohydrates ?? 'N/A'}g carbs • ${f.nutrients.sodium ?? 'N/A'}mg Na</span>
                      </div>
                      <button type="button" class="btn btn-soft btn-sm" data-diary-add-food="${escapeHTML(f.id)}" data-diary-src="Manual Food Search">+ Log</button>
                    </div>
                  `).join('')}
                </div>
              ` : ''}

              ${addMethod === 'scanned' ? `
                ${scannedMenuFoods.length === 0 ? `
                  <div class="empty-state" style="padding:18px;">
                    <p>No active restaurant menu scan in this session yet.</p>
                    <button type="button" class="btn btn-secondary btn-sm" id="diary-goto-scanner">Open AI Menu Scanner</button>
                  </div>
                ` : `
                  <div style="display:grid;gap:8px;max-height:240px;overflow-y:auto;">
                    ${scannedMenuFoods.map((entry) => `
                      <div class="manual-dish-item">
                        <div>
                          <strong>${escapeHTML(entry.food.name)}</strong>
                          <span class="form-hint" style="display:block;">Menu Price: ${entry.pricePKR ? formatPKR(entry.pricePKR) : 'N/A'}</span>
                        </div>
                        <button type="button" class="btn btn-soft btn-sm" data-diary-add-food="${escapeHTML(entry.food.id)}" data-diary-src="Scanned Restaurant Menu">+ Log</button>
                      </div>
                    `).join('')}
                  </div>
                `}
              ` : ''}

              ${addMethod === 'labels' ? `
                ${savedLabels.length === 0 ? `
                  <div class="empty-state" style="padding:18px;">
                    <p>No saved packaged food labels yet.</p>
                    <button type="button" class="btn btn-secondary btn-sm" id="diary-goto-labels">Open Nutrition Label Scanner</button>
                  </div>
                ` : `
                  <div style="display:grid;gap:8px;max-height:240px;overflow-y:auto;">
                    ${savedLabels.map((lbl) => `
                      <div class="manual-dish-item">
                        <div>
                          <strong>${escapeHTML(lbl.productName)}</strong>
                          <span class="form-hint" style="display:block;">${escapeHTML(lbl.category)} • ${lbl.nutrientsPerServing?.calories ?? 'N/A'} kcal</span>
                        </div>
                        <button type="button" class="btn btn-soft btn-sm" data-diary-add-label="${escapeHTML(lbl.id)}">+ Log</button>
                      </div>
                    `).join('')}
                  </div>
                `}
              ` : ''}

              ${addMethod === 'saved' ? `
                <div style="display:grid;gap:10px;">
                  ${basketItems.length > 0 ? `
                    <button type="button" class="btn btn-primary btn-sm" id="diary-import-basket-btn">Import Entire Meal Basket (${basketItems.length} item(s))</button>
                  ` : ''}
                  ${savedMealFoods.length === 0 && basketItems.length === 0 ? `
                    <div class="empty-state" style="padding:18px;"><p>Save dishes or add to Meal Basket to log them quickly here.</p></div>
                  ` : `
                    <div style="display:grid;gap:8px;max-height:210px;overflow-y:auto;">
                      ${savedMealFoods.map((f) => `
                        <div class="manual-dish-item">
                          <div><strong>${escapeHTML(f.name)}</strong></div>
                          <button type="button" class="btn btn-soft btn-sm" data-diary-add-food="${escapeHTML(f.id)}" data-diary-src="Saved Meals">+ Log</button>
                        </div>
                      `).join('')}
                    </div>
                  `}
                </div>
              ` : ''}
            `}
          </section>

          <!-- Right: Macro Distribution Chart + Chronological Timeline -->
          <section class="card dash-panel">
            <div class="panel-head">
              <h3>Daily Macro Chart & Timeline</h3>
              <span class="badge badge-mint">${timeline.length} Meals</span>
            </div>

            ${timeline.length > 0 ? `
              <div class="chart-box" style="height:210px;margin-bottom:16px;">
                <canvas id="diary-macro-chart"></canvas>
              </div>
              <div class="diary-timeline-rail" style="max-height:330px;overflow-y:auto;">
                ${timeline.map((item, idx) => {
                  const hour = Number(String(item.time || '12:00').split(':')[0]) || 12;
                  const phase = hour >= 5 && hour < 12
                    ? { label: 'Sunrise', cls: 'sky-morning' }
                    : hour >= 12 && hour < 17
                      ? { label: 'Daylight', cls: 'sky-day' }
                      : hour >= 17 && hour < 21
                        ? { label: 'Sunset', cls: 'sky-evening' }
                        : { label: 'Moonlight', cls: 'sky-night' };
                  const matchedFood = item.foodId ? foods.find((f) => f.id === item.foodId) : null;
                  const thumb = matchedFood ? getFoodVisualSrc(matchedFood) : 'assets/images/food/dish-biryani-photo.webp';
                  return `
                  <div class="manual-dish-item stagger-card" style="align-items:flex-start;flex-wrap:wrap;gap:10px;animation-delay:${idx * 50}ms;border-left:3px solid var(--violet);">
                    <img src="${escapeHTML(thumb)}" alt="${escapeHTML(item.name)}" style="width:42px;height:42px;object-fit:contain;border-radius:10px;border:1px solid var(--border);background:var(--bg-page);flex-shrink:0;">
                    <div style="min-width:160px;flex:1;">
                      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:3px;">
                        <span class="dash-sky-pill ${phase.cls}" style="margin:0;padding:2px 8px;font-size:0.7rem;"><span class="dash-sky-orb" style="width:8px;height:8px;"></span>${phase.label}</span>
                        <span class="badge badge-mint">${escapeHTML(item.category)}</span>
                        <span class="form-hint">${escapeHTML(item.date)} • ${escapeHTML(item.time)}</span>
                        <span class="badge badge-neutral">${escapeHTML(item.source)}</span>
                      </div>
                      <strong style="display:block;">${escapeHTML(item.name)} (${item.multiplier}x × ${item.quantity})</strong>
                      <span class="form-hint">
                        ${item.calories ?? 'N/A'} kcal • ${item.carbohydrates ?? 'N/A'}g carbs • ${item.sodium ?? 'N/A'}mg Na
                        ${item.notes ? ` • ${escapeHTML(item.notes)}` : ''}
                      </span>
                    </div>
                    <div style="display:flex;gap:5px;">
                      <button type="button" class="btn btn-ghost btn-sm" data-diary-dup="${escapeHTML(item.id)}" title="Duplicate">Copy</button>
                      <button type="button" class="btn btn-ghost btn-sm" data-diary-edit="${escapeHTML(item.id)}">Edit</button>
                      <button type="button" class="btn btn-ghost btn-sm" data-diary-del="${escapeHTML(item.id)}" aria-label="Delete">${iconSVG('trash', 15)}</button>
                    </div>
                  </div>
                `; }).join('')}
              </div>
            ` : `
              <div class="empty-state">
                <div class="empty-state-icon">${iconSVG('bookOpen', 22)}</div>
                <h4>No meals logged for ${escapeHTML(bounds.label)}</h4>
                <p>Select a food on the left to build your timeline and daily nutritional overview.</p>
              </div>
            `}
          </section>
        </div>
      </div>
    `;

    // Wire events
    container.querySelector('#diary-date-picker')?.addEventListener('change', (e) => {
      selectedDate = e.target.value || todayStr;
      render();
    });
    container.querySelectorAll('[data-diary-period]').forEach((btn) => {
      btn.addEventListener('click', () => {
        periodView = btn.getAttribute('data-diary-period');
        render();
      });
    });
    container.querySelectorAll('[data-add-method]').forEach((btn) => {
      btn.addEventListener('click', () => {
        addMethod = btn.getAttribute('data-add-method');
        render();
      });
    });
    container.querySelector('#diary-search-input')?.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      const listContainer = container.querySelector('#diary-search-input')?.parentElement?.nextElementSibling;
      // Re-render smoothly keeping cursor focus if needed
      render();
      const restored = container.querySelector('#diary-search-input');
      if (restored) {
        restored.focus();
        restored.setSelectionRange(searchQuery.length, searchQuery.length);
      }
      void listContainer;
    });

    const getFormInputs = () => ({
      date: selectedDate,
      time: container.querySelector('#diary-entry-time')?.value || '12:00',
      category: container.querySelector('#diary-entry-cat')?.value || 'Lunch',
      multiplier: Number(container.querySelector('#diary-entry-mult')?.value || 1),
      quantity: Math.max(1, Number(container.querySelector('#diary-entry-qty')?.value || 1)),
      notes: container.querySelector('#diary-entry-notes')?.value.trim() || ''
    });

    container.querySelectorAll('[data-diary-add-food]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const fid = btn.getAttribute('data-diary-add-food');
        const src = btn.getAttribute('data-diary-src') || 'Manual Food Search';
        const food = foods.find((f) => f.id === fid);
        if (!food) return;
        const entry = buildDiaryEntryFromFood(food, { ...getFormInputs(), source: src });
        saveMealDiary([entry, ...getMealDiary()]);
        showToast(`Logged ${food.name} to Meal Diary!`, 'success');
        render();
      });
    });

    container.querySelectorAll('[data-diary-add-label]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lid = btn.getAttribute('data-diary-add-label');
        const lbl = getSavedLabels().find((l) => l.id === lid);
        if (!lbl) return;
        const cfg = getFormInputs();
        const fSynthetic = {
          id: lbl.id,
          name: lbl.productName,
          ingredients: lbl.ingredients ? lbl.ingredients.split(',').map((s) => s.trim()) : [],
          nutrients: lbl.nutrientsPerServing || {}
        };
        const entry = buildDiaryEntryFromFood(fSynthetic, { ...cfg, source: 'Nutrition Label Scanner' });
        saveMealDiary([entry, ...getMealDiary()]);
        showToast(`Logged ${lbl.productName} to Meal Diary!`, 'success');
        render();
      });
    });

    container.querySelector('#diary-import-basket-btn')?.addEventListener('click', () => {
      const cfg = getFormInputs();
      const added = [];
      getBasketItems().forEach((b) => {
        const food = foods.find((f) => f.id === b.foodId);
        if (food) {
          added.push(buildDiaryEntryFromFood(food, {
            ...cfg,
            multiplier: b.multiplier || 1,
            quantity: b.quantity || 1,
            source: 'Meal Basket Import'
          }));
        }
      });
      if (added.length) {
        saveMealDiary([...added, ...getMealDiary()]);
        showToast(`Imported ${added.length} basket item(s) to Meal Diary!`, 'success');
        render();
      }
    });

    container.querySelector('#diary-goto-scanner')?.addEventListener('click', () => onNavigate('scanner'));
    container.querySelector('#diary-goto-labels')?.addEventListener('click', () => onNavigate('label-scanner'));

    container.querySelectorAll('[data-diary-dup]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-diary-dup');
        const orig = getMealDiary().find((e) => e.id === id);
        if (!orig) return;
        const copy = { ...orig, id: `diary-${Date.now()}`, date: selectedDate, notes: `${orig.notes ? orig.notes + ' ' : ''}(Copy)` };
        saveMealDiary([copy, ...getMealDiary()]);
        showToast(`Duplicated ${orig.name} onto ${selectedDate}.`, 'success');
        render();
      });
    });

    container.querySelectorAll('[data-diary-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-diary-del');
        saveMealDiary(getMealDiary().filter((e) => e.id !== id));
        showToast('Meal diary entry deleted.', 'warning');
        render();
      });
    });

    container.querySelectorAll('[data-diary-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        editingEntryId = btn.getAttribute('data-diary-edit');
        render();
      });
    });
    container.querySelector('#de-cancel-btn')?.addEventListener('click', () => { editingEntryId = null; render(); });
    container.querySelector('#diary-edit-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const updated = getMealDiary().map((entry) => {
        if (entry.id !== editingEntryId) return entry;
        return {
          ...entry,
          name: container.querySelector('#de-name')?.value.trim() || entry.name,
          date: container.querySelector('#de-date')?.value || entry.date,
          time: container.querySelector('#de-time')?.value || entry.time,
          category: container.querySelector('#de-cat')?.value || entry.category,
          notes: container.querySelector('#de-notes')?.value.trim() || ''
        };
      });
      saveMealDiary(updated);
      editingEntryId = null;
      showToast('Meal entry updated.', 'success');
      render();
    });

    container.querySelector('#diary-open-ija-btn')?.addEventListener('click', () => {
      openIJustAteModal({ foods, profile, onComplete: render });
    });

    // Render Chart.js Macro Split
    const canvas = container.querySelector('#diary-macro-chart');
    if (canvas && window.Chart && timeline.length > 0) {
      if (diaryChartInstance) diaryChartInstance.destroy();
      diaryChartInstance = new window.Chart(canvas.getContext('2d'), {
        type: 'bar',
        data: {
          labels: ['Protein (g)', 'Carbs (g)', 'Fibre (g)', 'Total Sugar (g)', 'Total Fat (g)'],
          datasets: [{
            label: bounds.label,
            data: [
              summary.totals.protein,
              summary.totals.carbohydrates,
              summary.totals.dietaryFibre,
              summary.totals.totalSugar,
              summary.totals.totalFat
            ],
            backgroundColor: ['#087F68', '#0284C7', '#10B981', '#F59E0B', '#64748B'],
            borderRadius: 8
          }]
        },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }
      });
    }
  }

  render();
}
