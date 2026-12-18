/**
 * MediMenu AI — Hidden Sugar Detector NLP Module (js/sugardetector.js)
 * Integrated into Dish Analysis, Nutrition Label Scanner, Food Comparison, and Meal Basket.
 */

import { escapeHTML, iconSVG } from './utils.js';

export const NAMED_ADDED_SUGARS = [
  { term: 'high fructose corn syrup', label: 'High Fructose Corn Syrup (HFCS)' },
  { term: 'corn syrup', label: 'Corn Syrup' },
  { term: 'glucose syrup', label: 'Glucose Syrup' },
  { term: 'fructose syrup', label: 'Fructose Syrup' },
  { term: 'invert sugar', label: 'Invert Sugar' },
  { term: 'malt syrup', label: 'Malt Syrup' },
  { term: 'rice syrup', label: 'Rice Syrup' },
  { term: 'agave syrup', label: 'Agave Syrup' },
  { term: 'brown sugar', label: 'Brown Sugar' },
  { term: 'cane sugar', label: 'Cane Sugar' },
  { term: 'sugar syrup', label: 'Sugar Syrup' },
  { term: 'sucrose', label: 'Sucrose' },
  { term: 'dextrose', label: 'Dextrose' },
  { term: 'maltose', label: 'Maltose' },
  { term: 'honey', label: 'Honey' },
  { term: 'molasses', label: 'Molasses' },
  { term: 'jaggery', label: 'Jaggery / Gur' },
  { term: 'maple syrup', label: 'Maple Syrup' },
  { term: 'glucose-fructose', label: 'Glucose-Fructose' },
  { term: 'liquid glucose', label: 'Liquid Glucose' },
  { term: 'refined sugar', label: 'Refined Sugar' },
  { term: 'sugar', label: 'Sugar / Added Sweetener' }
];

export const CULINARY_HIDDEN_SOURCES = [
  { term: 'ketchup', label: 'Ketchup (often sweetened with sugar/corn syrup)' },
  { term: 'chili sauce', label: 'Commercial Chili / Sweet-Chili Sauce' },
  { term: 'bbq sauce', label: 'Barbecue Glaze / Sauce' },
  { term: 'sweetened yogurt', label: 'Sweetened Yogurt Base' },
  { term: 'chutney', label: 'Tamarind or Sweet Restaurant Chutney' },
  { term: 'tamarind', label: 'Tamarind Reduction (frequently sweetened)' },
  { term: 'vinaigrette', label: 'Bottled Dressing / Vinaigrette' },
  { term: 'dressing', label: 'Salad Dressing (sugar often added)' },
  { term: 'marinade', label: 'Glazed or Commercial Marinade' },
  { term: 'glaze', label: 'Sweet Cooking Glaze' },
  { term: 'condensed milk', label: 'Sweetened Condensed Milk' },
  { term: 'custard powder', label: 'Flavored Custard Mix' },
  { term: 'mayonnaise', label: 'Commercial Mayonnaise (trace/added sugar varies)' },
  { term: 'mayo', label: 'Commercial Mayo Sauce' },
  { term: 'teriyaki', label: 'Teriyaki Sauce' },
  { term: 'caramel', label: 'Caramel Coloring / Syrup' }
];

function normalizeIngredientText(input) {
  if (!input) return '';
  const raw = Array.isArray(input) ? input.join(', ') : String(input);
  return raw
    .toLowerCase()
    .replace(/[()[\]{};]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Analyzes ingredients, dish name, and added/total sugar fields to classify
 * Confirmed Added Sugar vs Potential Recipe Source vs Naturally Occurring vs Unknown.
 */
export function detectHiddenSugars(item, multiplier = 1) {
  const ingText = normalizeIngredientText(item?.ingredients);
  const nameText = normalizeIngredientText(item?.name || item?.productName);
  const combinedText = `${ingText} ${nameText}`.trim();

  const rawAdded = item?.nutrients?.addedSugar ?? item?.nutrientsPerServing?.addedSugar ?? null;
  const rawTotal = item?.nutrients?.totalSugar ?? item?.nutrientsPerServing?.totalSugar ?? null;

  const mult = Number(multiplier) > 0 ? Number(multiplier) : 1;
  const addedSugarG = rawAdded !== null && rawAdded !== undefined ? Number((Number(rawAdded) * mult).toFixed(1)) : null;
  const totalSugarG = rawTotal !== null && rawTotal !== undefined ? Number((Number(rawTotal) * mult).toFixed(1)) : null;

  // Guard against false-positive match on explicit "no sugar" / "unsweetened" / "zero sugar"
  const explicitlySugarFree = /\b(no added sugar|no sugar|unsweetened|sugar-free|sugar free|zero sugar)\b/.test(combinedText);

  const matchedNamed = [];
  if (!explicitlySugarFree && ingText) {
    // Match multi-word sweetener terms first, only matching bare "sugar" if not preceded by "no " / "zero "
    for (const s of NAMED_ADDED_SUGARS) {
      if (s.term === 'sugar') {
        if (/\b(?:added\s+)?sugar\b/.test(ingText) && !/\b(?:no|zero|without|free)\s+(?:added\s+)?sugar\b/.test(ingText) && matchedNamed.length === 0) {
          matchedNamed.push(s.label);
        }
      } else if (ingText.includes(s.term)) {
        matchedNamed.push(s.label);
      }
    }
  }

  const matchedCulinary = [];
  if (!explicitlySugarFree) {
    for (const c of CULINARY_HIDDEN_SOURCES) {
      if (combinedText.includes(c.term)) {
        matchedCulinary.push(c.label);
      }
    }
  }

  const hasKnownIngredients = Boolean(ingText && !ingText.includes('unspecified') && !ingText.includes('proprietary'));
  let classification = 'unknown';
  let badgeClass = 'badge-neutral';
  let titleLabel = 'Unknown Ingredient / Sugar Breakdown';
  let explanation = 'Ingredient and added-sugar quantities are unavailable; ask the restaurant or check packaging before assuming zero added sugar.';
  let identifiedIngredients = [];

  if (matchedNamed.length > 0 || (addedSugarG !== null && addedSugarG > 0)) {
    classification = 'confirmed';
    badgeClass = 'badge-coral';
    titleLabel = 'Confirmed Added Sugar';
    identifiedIngredients = matchedNamed.length ? matchedNamed : ['Reported Added Sugar'];
    explanation = matchedNamed.length
      ? `Detected named sweetener ingredient(s): ${matchedNamed.join(', ')}.`
      : 'Nutrition profile reports added sugar in this item.';
  } else if (matchedCulinary.length > 0) {
    classification = 'potential';
    badgeClass = 'badge-amber';
    titleLabel = 'Potential Culinary Sugar Source';
    identifiedIngredients = matchedCulinary;
    explanation = 'Prepared with sauces, marinades, dressings, or chutneys where exact added sugar varies by kitchen recipe.';
  } else if (addedSugarG === 0 && hasKnownIngredients) {
    classification = 'natural';
    badgeClass = 'badge-mint';
    titleLabel = (totalSugarG !== null && totalSugarG > 0) ? 'Naturally Occurring Sugars Only' : 'No Added Sugar Identified';
    identifiedIngredients = totalSugarG > 0 ? ['Intrinsic fruit/milk sugars'] : ['None detected'];
    explanation = totalSugarG > 0
      ? `Contains ${totalSugarG} g total natural sugar (such as fructose/lactose) with 0 g reported added sugar.`
      : 'No added sweeteners or hidden sugar sauces detected in listed ingredients.';
  } else if (addedSugarG === null && hasKnownIngredients && matchedNamed.length === 0 && matchedCulinary.length === 0) {
    classification = 'unknown';
    badgeClass = 'badge-amber';
    titleLabel = 'Added Sugar Quantity Unavailable';
    identifiedIngredients = ['Ingredient recipe may vary'];
    explanation = 'While no obvious sweetener word appeared, exact added sugar grams are unavailable in reference data.';
  }

  const mods = Array.isArray(item?.suggestedModifications) && item.suggestedModifications.length
    ? item.suggestedModifications[0]
    : (classification === 'confirmed' || classification === 'potential'
      ? 'Request sauces, glazes, chutneys, or dressings on the side or choose unsweetened preparation.'
      : 'Confirm preparation with staff or review full label.');

  return {
    classification, // 'confirmed' | 'potential' | 'natural' | 'unknown'
    badgeClass,
    titleLabel,
    identifiedIngredients,
    addedSugarText: addedSugarG !== null ? `${addedSugarG} g` : 'Quantity unavailable (not calculated)',
    totalSugarText: totalSugarG !== null ? `${totalSugarG} g` : 'Unavailable',
    explanation,
    modification: mods
  };
}

export function renderHiddenSugarCardHTML(detection, compact = false) {
  const safeClass = detection.classification === 'natural' ? 'safe-natural' : '';
  return `
    <div class="sugar-insights-card ${safeClass}" ${compact ? 'style="padding:12px 14px;"' : ''}>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
        <strong style="display:inline-flex;align-items:center;gap:6px;font-size:${compact ? '0.88rem' : '0.96rem'};">
          ${iconSVG('droplet', 16)} Hidden Sugar Insights
        </strong>
        <span class="badge ${detection.badgeClass}">${escapeHTML(detection.titleLabel)}</span>
      </div>
      <div style="font-size:${compact ? '0.82rem' : '0.86rem'};display:grid;gap:4px;">
        <div><strong>Identified Source:</strong> ${escapeHTML(detection.identifiedIngredients.length ? detection.identifiedIngredients.join(', ') : 'Unavailable')}</div>
        <div><strong>Added Sugar Quantity:</strong> ${escapeHTML(detection.addedSugarText)} <span class="form-hint">(Total Sugar: ${escapeHTML(detection.totalSugarText)})</span></div>
        <div><strong>Analysis:</strong> ${escapeHTML(detection.explanation)}</div>
        ${!compact ? `<div><strong>Suggested Modification:</strong> ${escapeHTML(detection.modification)}</div>` : ''}
      </div>
    </div>
  `;
}
