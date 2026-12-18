/**
 * MediMenu AI — Nutrition Label Scanner Page (js/labelscanner.js)
 * Dedicated packaged-food label OCR scanner with multi-format unit separation
 * (per-serving vs per-100g vs %DV), editable verification, Hidden Sugar insights,
 * Serving & Whole-Package calculators, Comparison, Meal Diary export & Save Product.
 */

import {
  classifyNutrientLevel,
  formatNutrientDisplay,
  generateHealthInsights,
  NUTRIENT_LABELS
} from './nutrition.js';
import { preprocessImageForOcr } from './scanner.js';
import {
  getMealDiary,
  getSavedLabels,
  loadProfile,
  saveMealDiary,
  saveSavedLabels
} from './storage.js';
import { detectHiddenSugars, renderHiddenSugarCardHTML } from './sugardetector.js';
import { escapeHTML, iconSVG, showToast } from './utils.js';

const PACKAGE_CATEGORIES = [
  'Biscuits',
  'Chocolates',
  'Bread',
  'Cereals',
  'Chips',
  'Juices',
  'Milk Products',
  'Soft Drinks',
  'Other Packaged Foods'
];

const LABEL_FIELDS = [
  { key: 'calories', label: 'Calories', unit: 'kcal', rx: /\b(?:calories|energy)(?![a-zA-Z])([^\n]*)/i },
  { key: 'carbohydrates', label: 'Total Carbohydrates', unit: 'g', rx: /\b(?:total\s+)?carbohydrates?(?![a-zA-Z])([^\n]*)/i },
  { key: 'totalSugar', label: 'Total Sugar', unit: 'g', rx: /\b(?:total\s+)?sugars?(?![a-zA-Z])([^\n]*)/i },
  { key: 'addedSugar', label: 'Added Sugar', unit: 'g', rx: /\b(?:added\s+sugars?|includes?\s+added\s+sugars?)(?![a-zA-Z])([^\n]*)/i },
  { key: 'protein', label: 'Protein', unit: 'g', rx: /\bprotein(?![a-zA-Z])([^\n]*)/i },
  { key: 'dietaryFibre', label: 'Dietary Fibre', unit: 'g', rx: /\b(?:dietary\s+)?fib(?:re|er)(?![a-zA-Z])([^\n]*)/i },
  { key: 'totalFat', label: 'Total Fat', unit: 'g', rx: /\btotal\s+fat(?![a-zA-Z])([^\n]*)/i },
  { key: 'saturatedFat', label: 'Saturated Fat', unit: 'g', rx: /\bsaturated\s+fat(?![a-zA-Z])([^\n]*)/i },
  { key: 'transFat', label: 'Trans Fat', unit: 'g', rx: /\btrans\s+fat(?![a-zA-Z])([^\n]*)/i },
  { key: 'sodium', label: 'Sodium', unit: 'mg', rx: /\bsodium(?![a-zA-Z])([^\n]*)/i },
  { key: 'cholesterol', label: 'Cholesterol', unit: 'mg', rx: /\bcholesterol(?![a-zA-Z])([^\n]*)/i },
  { key: 'potassium', label: 'Potassium', unit: 'mg', rx: /\bpotassium(?![a-zA-Z])([^\n]*)/i },
  { key: 'calcium', label: 'Calcium', unit: 'mg', rx: /\bcalcium(?![a-zA-Z])([^\n]*)/i },
  { key: 'iron', label: 'Iron', unit: 'mg', rx: /\biron(?![a-zA-Z])([^\n]*)/i }
];

let labelState = {
  imageDataUrl: null,
  imageName: '',
  cameraActive: false,
  cameraStream: null,
  useThreshold: false,
  ocrRunning: false,
  ocrProgressPct: 0,
  ocrStatusText: '',
  ocrRawText: '',
  ocrError: null,
  draftProduct: createEmptyDraft(),
  confirmedAnalyzed: false,
  calcMode: 'serving', // 'serving' | 'whole'
  servingMult: 1,
  compareProductId: ''
};

function createEmptyDraft() {
  return {
    productName: '',
    category: 'Biscuits',
    servingSize: '',
    servingsPerContainer: 1,
    basisMode: 'perServing', // 'perServing' | 'per100g'
    nutrientsPerServing: {
      calories: null, carbohydrates: null, totalSugar: null, addedSugar: null,
      protein: null, dietaryFibre: null, totalFat: null, saturatedFat: null,
      transFat: null, sodium: null, cholesterol: null, potassium: null, calcium: null, iron: null
    },
    nutrientsPer100g: {
      calories: null, carbohydrates: null, totalSugar: null, addedSugar: null,
      protein: null, dietaryFibre: null, totalFat: null, saturatedFat: null,
      transFat: null, sodium: null, cholesterol: null, potassium: null, calcium: null, iron: null
    },
    ingredients: '',
    allergens: ''
  };
}

/**
 * Extracts a numeric nutrient value with explicit unit handling (kcal, g, mg, mcg),
 * ignoring % Daily Value tokens so e.g. "Sodium 125 mg 5%" extracts 125 (mg), never 5!
 */
function extractMeasurementFromTail(tail, targetUnit) {
  if (!tail) return null;
  // Strip %DV tokens and trailing % column numbers first
  const withoutPct = tail
    .replace(/\b\d+(?:\.\d+)?\s*%/g, ' ')
    .replace(/\(\s*\d+\s*%\s*\)/g, ' ');

  // Prefer explicit unit match first so %DV digits lacking '%' are never concatenated or chosen over measurement
  let m = withoutPct.match(/(\d+(?:[.,]\d+)?)\s*(kcal|kj|mcg|ug|mg|g)\b/i);
  if (!m) {
    // Handle common Tesseract OCR substitution where 'g' directly after a digit becomes '9' (e.g. '19.59' -> '19.5')
    if (targetUnit === 'g') {
      const ocrNine = withoutPct.match(/\b(\d+(?:[.,]\d))9\b/);
      if (ocrNine) return Number(ocrNine[1].replace(',', '.'));
    }
    m = withoutPct.match(/(\d+(?:[.,]\d+)?)/);
  }
  if (!m) return null;

  let val = Number(m[1].replace(',', '.'));
  if (!Number.isFinite(val)) return null;
  const foundUnit = (m[2] || '').toLowerCase();

  if (targetUnit === 'kcal' && foundUnit === 'kj') {
    val = Math.round(val / 4.184);
  } else if (targetUnit === 'mg' && (foundUnit === 'mcg' || foundUnit === 'ug')) {
    val = Number((val / 1000).toFixed(3));
  } else if (targetUnit === 'mg' && foundUnit === 'g') {
    val = Number((val * 1000).toFixed(1));
  } else if (targetUnit === 'g' && foundUnit === 'mg') {
    val = Number((val / 1000).toFixed(2));
  }
  return Number(val.toFixed(2));
}

/**
 * Parses Nutrition Facts text from packaged foods into separate per-serving / per-100g structures
 * while keeping % Daily Values separate and preserving missing fields as null.
 */
export function parseNutritionLabelText(rawText) {
  const out = createEmptyDraft();
  if (!rawText || typeof rawText !== 'string') return out;

  const prodMatch = rawText.match(/\bproduct\s*:\s*([^\n]+)/i);
  if (prodMatch) out.productName = prodMatch[1].trim();

  const servMatch = rawText.match(/\bserving\s+size\s*:?\s*([^\n]+)/i);
  if (servMatch) out.servingSize = servMatch[1].trim();

  const countMatch = rawText.match(/\bservings?\s+per\s+(?:container|pack|box|bag)\s*:?\s*(\d+(?:\.\d+)?)/i);
  if (countMatch) {
    const cnt = Number(countMatch[1]);
    if (Number.isFinite(cnt) && cnt > 0) out.servingsPerContainer = cnt;
  }

  const hasPer100gOnly = /\bper\s*100\s*g\b/i.test(rawText) && !/\bper\s*serving\b/i.test(rawText);
  out.basisMode = hasPer100gOnly ? 'per100g' : 'perServing';

  const lines = rawText.split(/\r?\n/);
  for (const line of lines) {
    // Handle dual-column labels (Per Serving | Per 100g) or single column
    for (const field of LABEL_FIELDS) {
      const m = line.match(field.rx);
      if (m) {
        const tail = m[1] || '';
        // If line contains multiple measurements (non-%), check if Per 100g column exists
        const cleanTail = tail.replace(/\b\d+(?:\.\d+)?\s*%/g, ' ');
        const allMatches = [...cleanTail.matchAll(/(\d+(?:[.,]\d+)?)\s*(kcal|kj|mcg|ug|mg|g)?\b/gi)];

        const primaryVal = extractMeasurementFromTail(tail, field.unit);
        if (hasPer100gOnly) {
          if (out.nutrientsPer100g[field.key] === null) out.nutrientsPer100g[field.key] = primaryVal;
        } else {
          if (out.nutrientsPerServing[field.key] === null) out.nutrientsPerServing[field.key] = primaryVal;
          if (allMatches.length >= 2 && /\bper\s*100\s*g\b/i.test(rawText)) {
            const secondVal = extractMeasurementFromTail(allMatches[1][0], field.unit);
            out.nutrientsPer100g[field.key] = secondVal;
          }
        }
      }
    }
  }

  // Extract Ingredients & Allergens multi-line blocks cleanly
  const ingMatch = rawText.match(/\bingredients?\s*:?\s*([\s\S]*?)(?=\n\s*allergens?\b|\n\s*contains\b|$)/i);
  if (ingMatch) {
    out.ingredients = ingMatch[1].replace(/\s+/g, ' ').trim();
  }

  const allgMatch = rawText.match(/\b(?:allergens?|contains)\s*:?\s*([^\n]+(?:\n(?![A-Z\s]{4,}:)[^\n]+)*)/i);
  if (allgMatch) {
    out.allergens = allgMatch[1].replace(/\s+/g, ' ').trim();
  }

  return out;
}

export function stopLabelCamera() {
  if (labelState.cameraStream) {
    labelState.cameraStream.getTracks().forEach((t) => t.stop());
    labelState.cameraStream = null;
  }
  labelState.cameraActive = false;
}

export function renderLabelScannerView(container) {
  const profile = loadProfile();

  function handleFile(file) {
    if (!file || !file.type.startsWith('image/')) {
      showToast('Please select a valid packaged food label image (PNG, JPG, WebP).', 'error');
      return;
    }
    stopLabelCamera();
    const reader = new FileReader();
    reader.onload = (e) => {
      labelState.imageDataUrl = e.target.result;
      labelState.imageName = file.name;
      labelState.ocrError = null;
      render();
      showToast('Label image loaded. Click "Extract Label Facts".', 'success');
    };
    reader.readAsDataURL(file);
  }

  async function loadSampleLabelImage() {
    stopLabelCamera();
    try {
      const res = await fetch('assets/images/sample-label.svg');
      if (!res.ok) throw new Error('Sample label image unavailable.');
      const svgText = await res.text();
      labelState.imageDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;
      labelState.imageName = 'sample-packaged-biscuit-label.svg';
      labelState.ocrError = null;
      render();
      showToast('Sample Nutrition Label loaded! Click "Extract Label Facts".', 'success');
    } catch (err) {
      showToast(err.message || 'Could not load sample label.', 'error');
    }
  }

  async function runLabelOcr() {
    if (!labelState.imageDataUrl) {
      showToast('Upload a packaged food label image first.', 'warning');
      return;
    }
    if (!window.Tesseract || typeof window.Tesseract.recognize !== 'function') {
      labelState.ocrError = 'Photo text reader is unavailable offline. Please enter label values manually.';
      render();
      return;
    }

    labelState.ocrRunning = true;
    labelState.ocrError = null;
    labelState.ocrProgressPct = 5;
    labelState.ocrStatusText = 'Preprocessing nutrition label...';
    render();

    try {
      const processed = await preprocessImageForOcr(labelState.imageDataUrl, { useThreshold: labelState.useThreshold });
      const result = await window.Tesseract.recognize(processed, 'eng', {
        logger: (m) => {
          if (m.status) labelState.ocrStatusText = m.status.replace(/_/g, ' ');
          if (typeof m.progress === 'number') labelState.ocrProgressPct = Math.max(8, Math.round(m.progress * 100));
          const bar = container.querySelector('#label-ocr-fill');
          const txt = container.querySelector('#label-ocr-text');
          if (bar) bar.style.width = `${labelState.ocrProgressPct}%`;
          if (txt) txt.textContent = `${labelState.ocrStatusText} (${labelState.ocrProgressPct}%)`;
        }
      });

      const rawText = result?.data?.text || '';
      labelState.ocrRawText = rawText;
      const parsed = parseNutritionLabelText(rawText);
      const preservedCategory = labelState.draftProduct.category;
      labelState.draftProduct = { ...parsed, category: preservedCategory };
      labelState.confirmedAnalyzed = false;
      showToast('Label values extracted! Verify the editable table below before analysis.', 'success');
    } catch (err) {
      labelState.ocrError = `Label OCR failed: ${err.message}. Enter fields manually below.`;
    } finally {
      labelState.ocrRunning = false;
      labelState.ocrProgressPct = 100;
      render();
    }
  }

  function buildActiveScaledNutrients() {
    const src = labelState.draftProduct.basisMode === 'per100g'
      ? labelState.draftProduct.nutrientsPer100g
      : labelState.draftProduct.nutrientsPerServing;
    const mult = labelState.calcMode === 'whole'
      ? (Number(labelState.draftProduct.servingsPerContainer) || 1)
      : (Number(labelState.servingMult) > 0 ? Number(labelState.servingMult) : 1);

    const scaled = {};
    Object.keys(NUTRIENT_LABELS).forEach((k) => {
      const v = src[k];
      scaled[k] = (v !== null && v !== undefined && Number.isFinite(Number(v)))
        ? Number((Number(v) * mult).toFixed(1))
        : null;
    });
    return { scaled, mult };
  }

  function render() {
    const savedLabels = getSavedLabels();
    const draft = labelState.draftProduct;
    const activeNutrientsSrc = draft.basisMode === 'per100g' ? draft.nutrientsPer100g : draft.nutrientsPerServing;
    const { scaled, mult } = buildActiveScaledNutrients();
    const compareProd = savedLabels.find((p) => p.id === labelState.compareProductId) || null;

    const syntheticFoodForAnalysis = {
      name: draft.productName || 'Packaged Food Product',
      cookingMethod: 'Packaged',
      ingredients: draft.ingredients ? draft.ingredients.split(',').map((s) => s.trim()).filter(Boolean) : [],
      nutrients: activeNutrientsSrc
    };
    const insights = generateHealthInsights(syntheticFoodForAnalysis, scaled, profile);
    const hiddenSugar = detectHiddenSugars(syntheticFoodForAnalysis, mult);

    container.innerHTML = `
      <div class="view-animate">
        <div class="panel-head" style="margin-bottom:20px;">
          <div>
            <h2 style="margin:0;">Nutrition Label Scanner (Packaged Foods)</h2>
            <p class="form-hint" style="margin:4px 0 0;">
              Scan biscuits, chocolates, bread, cereals, chips, juices, milk & soft drinks right in your browser. Separate from restaurant menus.
            </p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-soft btn-sm" id="load-sample-label-btn">Load Sample Label (OCR Test)</button>
            <button type="button" class="btn btn-secondary btn-sm" id="reset-label-btn">Scan Again / Reset</button>
          </div>
        </div>

        <div class="scanner-grid">
          <!-- Left: Image Upload, Camera, OCR -->
          <section class="card" style="padding:24px;">
            <h3 style="margin:0 0 14px;">1. Capture or Upload Package Label</h3>
            <input type="file" id="label-file-input" accept="image/png,image/jpeg,image/webp,image/svg+xml" class="hidden">

            ${labelState.cameraActive ? `
              <div>
                <video id="label-video" class="camera-video" autoplay playsinline muted></video>
                <div style="display:flex;gap:10px;margin-top:12px;">
                  <button type="button" class="btn btn-primary" id="label-capture-btn">${iconSVG('camera', 18)} Capture Label</button>
                  <button type="button" class="btn btn-secondary" id="label-stop-cam-btn">Cancel</button>
                </div>
              </div>
            ` : labelState.imageDataUrl ? `
              <div>
                <div class="scanner-stage ${labelState.ocrRunning ? 'is-scanning' : ''}" style="transition:transform 350ms ease;">
                  <span class="scanner-bracket tl" aria-hidden="true"></span>
                  <span class="scanner-bracket tr" aria-hidden="true"></span>
                  <span class="scanner-bracket bl" aria-hidden="true"></span>
                  <span class="scanner-bracket br" aria-hidden="true"></span>
                  <div class="scanner-laser-line" aria-hidden="true"></div>
                  <img src="${labelState.imageDataUrl}" alt="Packaged food nutrition label preview" class="scanner-preview-img" style="transition:transform 380ms cubic-bezier(0.22,1,0.36,1);">
                </div>
                <div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;flex-wrap:wrap;gap:10px;">
                  <span class="form-hint">${escapeHTML(labelState.imageName)}</span>
                  <div style="display:flex;gap:8px;">
                    <button type="button" class="btn btn-secondary btn-sm" id="label-replace-btn">Replace</button>
                    <button type="button" class="btn btn-danger-outline btn-sm" id="label-remove-img-btn">Remove Image</button>
                  </div>
                </div>
                <div style="margin-top:14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
                  <label style="display:flex;align-items:center;gap:8px;font-size:0.86rem;cursor:pointer;">
                    <input type="checkbox" id="label-threshold-cb" ${labelState.useThreshold ? 'checked' : ''}> High-Contrast Clarity
                  </label>
                  <button type="button" class="btn btn-primary" id="run-label-ocr-btn" ${labelState.ocrRunning ? 'disabled' : ''}>
                    ${iconSVG('scan', 18)} ${labelState.ocrRunning ? 'Reading Label...' : 'Extract Label Facts'}
                  </button>
                </div>
              </div>
            ` : `
              <div class="dropzone" id="label-dropzone" tabindex="0" role="button">
                <div class="dropzone-icon">${iconSVG('upload', 26)}</div>
                <strong style="display:block;font-size:1rem;margin-bottom:6px;">Drag & drop Nutrition Facts label</strong>
                <p class="form-hint" style="margin:0 0 18px;">Keep camera close & well-lit around Nutrition Facts + Ingredients list.</p>
                <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap;">
                  <button type="button" class="btn btn-primary btn-sm" id="label-upload-btn">${iconSVG('upload', 16)} Upload Image</button>
                  <button type="button" class="btn btn-secondary btn-sm" id="label-camera-btn">${iconSVG('camera', 16)} Camera</button>
                </div>
              </div>
            `}

            ${labelState.ocrRunning ? `
              <div class="ocr-progress-box">
                <span id="label-ocr-text" style="font-size:0.84rem;font-weight:700;">${escapeHTML(labelState.ocrStatusText || 'Reading package nutrition label...')}</span>
                <div class="ocr-progress-track"><div class="ocr-progress-fill" id="label-ocr-fill" style="width:${labelState.ocrProgressPct}%"></div></div>
              </div>
            ` : ''}

            ${labelState.ocrError ? `<div class="medical-disclaimer" style="margin-top:14px;">${iconSVG('alert', 18)}<div>${escapeHTML(labelState.ocrError)}</div></div>` : ''}

            ${labelState.ocrRawText ? `
              <details style="margin-top:12px;">
                <summary class="form-hint" style="cursor:pointer;font-weight:600;">View Raw Label OCR Output</summary>
                <pre style="white-space:pre-wrap;font-size:0.78rem;background:var(--bg-subtle);padding:12px;border-radius:10px;margin-top:8px;max-height:180px;overflow:auto;">${escapeHTML(labelState.ocrRawText)}</pre>
              </details>
            ` : ''}
          </section>

          <!-- Right: Editable Confirmation Table Before Analysis -->
          <section class="card" style="padding:24px;">
            <h3 style="margin:0 0 14px;">2. Confirm Extracted Label Values</h3>
            <p class="form-hint" style="margin:0 0 14px;">Leave unavailable fields blank — missing quantities remain Unavailable and are never treated as zero.</p>

            <div class="form-grid" style="margin-bottom:14px;">
              <div class="form-group">
                <label class="form-label" for="lbl-name">Product Name *</label>
                <input id="lbl-name" type="text" class="form-control" placeholder="e.g., Digestive Biscuit" value="${escapeHTML(draft.productName)}">
              </div>
              <div class="form-group">
                <label class="form-label" for="lbl-cat">Category</label>
                <select id="lbl-cat" class="form-control">
                  ${PACKAGE_CATEGORIES.map((c) => `<option value="${escapeHTML(c)}" ${draft.category === c ? 'selected' : ''}>${escapeHTML(c)}</option>`).join('')}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label" for="lbl-serv-size">Serving Size</label>
                <input id="lbl-serv-size" type="text" class="form-control" placeholder="e.g., 2 biscuits (30g)" value="${escapeHTML(draft.servingSize)}">
              </div>
              <div class="form-group">
                <label class="form-label" for="lbl-serv-count">Servings Per Container</label>
                <input id="lbl-serv-count" type="number" min="0.5" max="100" step="0.5" class="form-control" value="${escapeHTML(draft.servingsPerContainer)}">
              </div>
              <div class="form-group form-group-full">
                <span class="form-label">Extracted Unit Basis</span>
                <div class="segmented-control">
                  <button type="button" class="seg-btn ${draft.basisMode === 'perServing' ? 'active' : ''}" data-lbl-basis="perServing">Per Serving</button>
                  <button type="button" class="seg-btn ${draft.basisMode === 'per100g' ? 'active' : ''}" data-lbl-basis="per100g">Per 100g</button>
                </div>
              </div>
            </div>

            <div class="table-responsive" style="max-height:280px;overflow-y:auto;border:1px solid var(--border);border-radius:12px;">
              <table style="width:100%;border-collapse:collapse;font-size:0.86rem;">
                <thead>
                  <tr style="background:var(--bg-subtle);border-bottom:1px solid var(--border);text-align:left;">
                    <th style="padding:8px 10px;">Nutrient</th>
                    <th style="padding:8px 10px;">Value (${draft.basisMode === 'per100g' ? 'Per 100g' : 'Per Serving'})</th>
                    <th style="padding:8px 10px;">Unit</th>
                  </tr>
                </thead>
                <tbody>
                  ${LABEL_FIELDS.map((f) => `
                    <tr style="border-bottom:1px solid var(--border);">
                      <td style="padding:6px 10px;font-weight:600;">${escapeHTML(f.label)}</td>
                      <td style="padding:5px 10px;">
                        <input type="number" step="0.01" min="0" class="form-control" style="padding:5px 8px;width:110px;"
                          placeholder="Unavailable" data-lbl-nut="${f.key}"
                          value="${activeNutrientsSrc[f.key] !== null && activeNutrientsSrc[f.key] !== undefined ? activeNutrientsSrc[f.key] : ''}">
                      </td>
                      <td style="padding:6px 10px;">${escapeHTML(f.unit)}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>

            <div class="form-grid" style="margin-top:12px;">
              <div class="form-group form-group-full">
                <label class="form-label" for="lbl-ingredients">Ingredients List</label>
                <textarea id="lbl-ingredients" rows="2" class="form-control" placeholder="Paste or verify ingredients (used by Hidden Sugar Detector)">${escapeHTML(draft.ingredients)}</textarea>
              </div>
              <div class="form-group form-group-full">
                <label class="form-label" for="lbl-allergens">Allergen Statement</label>
                <input id="lbl-allergens" type="text" class="form-control" placeholder="e.g., Contains Wheat, Milk" value="${escapeHTML(draft.allergens)}">
              </div>
            </div>

            <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:10px;">
              <button type="button" class="btn btn-primary" id="confirm-label-analyze-btn">Analyze Confirmed Label →</button>
            </div>
          </section>
        </div>

        ${labelState.confirmedAnalyzed ? `
          <!-- Label Analysis Results -->
          <section class="card" style="padding:24px;margin-top:24px;">
            <div class="panel-head">
              <div>
                <span class="badge badge-mint">${escapeHTML(draft.category)} • ${draft.basisMode === 'per100g' ? 'Per 100g Basis' : escapeHTML(draft.servingSize || 'Per Serving')}</span>
                <h3 style="margin:6px 0 0;font-size:1.35rem;">${escapeHTML(draft.productName || 'Packaged Food Product')}</h3>
                ${draft.allergens ? `<p class="form-hint" style="margin:4px 0 0;color:var(--coral);font-weight:700;">Allergens: ${escapeHTML(draft.allergens)}</p>` : ''}
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" class="btn btn-soft btn-sm" id="lbl-save-product-btn">Save Product</button>
                <button type="button" class="btn btn-primary btn-sm" id="lbl-add-diary-btn">Add to Meal Diary</button>
              </div>
            </div>

            <!-- Serving & Whole-Package Calculator -->
            <div class="card" style="padding:16px;background:var(--bg-subtle);margin-bottom:18px;">
              <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
                <div class="segmented-control">
                  <button type="button" class="seg-btn ${labelState.calcMode === 'serving' ? 'active' : ''}" data-lbl-calcmode="serving">Serving Calculator</button>
                  <button type="button" class="seg-btn ${labelState.calcMode === 'whole' ? 'active' : ''}" data-lbl-calcmode="whole">Whole Package (${draft.servingsPerContainer} servings)</button>
                </div>
                ${labelState.calcMode === 'serving' ? `
                  <div class="portion-pills">
                    ${[0.5, 1, 1.5, 2].map((m) => `
                      <button type="button" class="portion-btn ${labelState.servingMult === m ? 'active' : ''}" data-lbl-mult="${m}">${m}x</button>
                    `).join('')}
                    <input type="number" id="lbl-custom-mult" class="form-control" style="width:90px;padding:6px 8px;" min="0.1" max="20" step="0.1" value="${labelState.servingMult}">
                    <button type="button" class="btn btn-secondary btn-sm" id="lbl-apply-mult-btn">Apply</button>
                  </div>
                ` : `
                  <strong style="color:var(--emerald-dark);">Showing Whole-Package Totals (${mult} servings)</strong>
                `}
              </div>
            </div>

            <div class="two-col-grid" style="margin-bottom:20px;">
              ${renderHiddenSugarCardHTML(hiddenSugar, false)}
              <div class="dish-remarks-box">
                ${insights.isWellness ? `
                  <strong style="color:var(--emerald-dark);display:block;margin-bottom:6px;">General Wellness Label Insights</strong>
                  <div>${escapeHTML(insights.wellness.summary)}</div>
                  <div style="margin-top:4px;">${escapeHTML(insights.wellness.balanceNote)}</div>
                ` : `
                  <strong style="color:var(--emerald-dark);display:block;margin-bottom:6px;">Condition-Specific Label Remarks</strong>
                  <div><strong>Diabetes:</strong> ${escapeHTML(insights.diabetes.carbConsideration)} ${escapeHTML(insights.diabetes.addedSugarNote)}</div>
                  <div style="margin-top:4px;"><strong>Heart Health:</strong> ${escapeHTML(insights.heart.sodiumConsideration)} ${escapeHTML(insights.heart.satFatConsideration)}</div>
                `}
              </div>
            </div>

            <h4 style="margin:0 0 10px;">Nutrient Breakdown (${mult}×)</h4>
            <div class="nutrient-grid-2" style="margin-bottom:20px;">
              ${LABEL_FIELDS.map((f, idx) => {
                const val = scaled[f.key];
                const info = classifyNutrientLevel(f.key, val);
                const isKeyFocus = (f.key === 'totalSugar' || f.key === 'addedSugar' || f.key === 'sodium') && val !== null;
                return `
                  <div class="nutrient-row-card stagger-card ${isKeyFocus ? 'label-highlight-pulse' : ''}" style="animation-delay:${idx * 35}ms;">
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;">
                      <span style="font-weight:700;font-size:0.86rem;">${escapeHTML(f.label)}</span>
                      <span class="badge ${info.badgeClass}">${escapeHTML(info.label)}</span>
                    </div>
                    <strong style="font-size:1.04rem;display:block;margin-bottom:6px;">${escapeHTML(formatNutrientDisplay(val, f.unit))}</strong>
                    <div class="nutrient-bar-track"><div class="nutrient-bar-fill level-${info.level}" style="width:${info.barPct}%"></div></div>
                  </div>
                `;
              }).join('')}
            </div>

            <!-- Compare Another Product -->
            <div class="card" style="padding:18px;background:var(--bg-subtle);">
              <div class="panel-head">
                <h4 style="margin:0;">Compare Another Packaged Product</h4>
                <select id="lbl-compare-select" class="form-control" style="max-width:300px;padding:6px 10px;">
                  <option value="">-- Choose a saved product to compare --</option>
                  ${savedLabels.map((p) => `<option value="${escapeHTML(p.id)}" ${p.id === labelState.compareProductId ? 'selected' : ''}>${escapeHTML(p.productName)}</option>`).join('')}
                </select>
              </div>
              ${compareProd ? `
                <div class="table-responsive">
                  <table style="width:100%;border-collapse:collapse;font-size:0.88rem;">
                    <thead>
                      <tr style="border-bottom:2px solid var(--border);text-align:left;">
                        <th style="padding:8px;">Nutrient (Per Serving)</th>
                        <th style="padding:8px;">${escapeHTML(draft.productName || 'Current Product')}</th>
                        <th style="padding:8px;">${escapeHTML(compareProd.productName)}</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${['calories', 'carbohydrates', 'totalSugar', 'addedSugar', 'dietaryFibre', 'saturatedFat', 'sodium', 'protein'].map((k) => {
                        const meta = NUTRIENT_LABELS[k];
                        return `
                          <tr style="border-bottom:1px solid var(--border);">
                            <td style="padding:7px 8px;font-weight:600;">${escapeHTML(meta.label)}</td>
                            <td style="padding:7px 8px;">${escapeHTML(formatNutrientDisplay(activeNutrientsSrc[k], meta.unit))}</td>
                            <td style="padding:7px 8px;">${escapeHTML(formatNutrientDisplay(compareProd.nutrientsPerServing?.[k] ?? null, meta.unit))}</td>
                          </tr>
                        `;
                      }).join('')}
                    </tbody>
                  </table>
                </div>
              ` : `<p class="form-hint" style="margin:0;">Save products to your local list to compare Nutrition Facts side-by-side.</p>`}
            </div>
          </section>
        ` : ''}
      </div>
    `;

    // Wire events
    const syncDraftHeader = () => {
      draft.productName = container.querySelector('#lbl-name')?.value.trim() || '';
      draft.category = container.querySelector('#lbl-cat')?.value || 'Biscuits';
      draft.servingSize = container.querySelector('#lbl-serv-size')?.value.trim() || '';
      const cnt = Number(container.querySelector('#lbl-serv-count')?.value);
      draft.servingsPerContainer = Number.isFinite(cnt) && cnt > 0 ? cnt : 1;
      draft.ingredients = container.querySelector('#lbl-ingredients')?.value || '';
      draft.allergens = container.querySelector('#lbl-allergens')?.value || '';
      container.querySelectorAll('[data-lbl-nut]').forEach((inp) => {
        const k = inp.getAttribute('data-lbl-nut');
        const raw = inp.value.trim();
        activeNutrientsSrc[k] = raw === '' ? null : (Number.isFinite(Number(raw)) ? Number(raw) : null);
      });
    };

    const fileInput = container.querySelector('#label-file-input');
    const dropzone = container.querySelector('#label-dropzone');
    container.querySelector('#label-upload-btn')?.addEventListener('click', (e) => { e.stopPropagation(); fileInput?.click(); });
    container.querySelector('#label-replace-btn')?.addEventListener('click', () => fileInput?.click());
    container.querySelector('#label-remove-img-btn')?.addEventListener('click', () => {
      labelState.imageDataUrl = null;
      labelState.imageName = '';
      render();
    });
    container.querySelector('#reset-label-btn')?.addEventListener('click', () => {
      stopLabelCamera();
      labelState.imageDataUrl = null;
      labelState.ocrRawText = '';
      labelState.draftProduct = createEmptyDraft();
      labelState.confirmedAnalyzed = false;
      render();
    });
    container.querySelector('#load-sample-label-btn')?.addEventListener('click', loadSampleLabelImage);
    container.querySelector('#run-label-ocr-btn')?.addEventListener('click', runLabelOcr);
    container.querySelector('#label-threshold-cb')?.addEventListener('change', (e) => { labelState.useThreshold = e.target.checked; });

    fileInput?.addEventListener('change', (e) => handleFile(e.target.files?.[0]));
    if (dropzone) {
      dropzone.addEventListener('click', () => fileInput?.click());
      dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('drag-over'); });
      dropzone.addEventListener('dragleave', () => dropzone.classList.remove('drag-over'));
      dropzone.addEventListener('drop', (e) => { e.preventDefault(); dropzone.classList.remove('drag-over'); handleFile(e.dataTransfer?.files?.[0]); });
    }

    container.querySelector('#label-camera-btn')?.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!navigator.mediaDevices?.getUserMedia) {
        showToast('Camera unavailable. Upload a photo instead.', 'warning');
        return;
      }
      try {
        labelState.cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        labelState.cameraActive = true;
        render();
        const vid = container.querySelector('#label-video');
        if (vid) vid.srcObject = labelState.cameraStream;
      } catch {
        showToast('Camera permission denied.', 'warning');
      }
    });
    container.querySelector('#label-stop-cam-btn')?.addEventListener('click', () => { stopLabelCamera(); render(); });
    container.querySelector('#label-capture-btn')?.addEventListener('click', () => {
      const vid = container.querySelector('#label-video');
      if (!vid) return;
      const canvas = document.createElement('canvas');
      canvas.width = vid.videoWidth || 1280;
      canvas.height = vid.videoHeight || 720;
      canvas.getContext('2d').drawImage(vid, 0, 0, canvas.width, canvas.height);
      labelState.imageDataUrl = canvas.toDataURL('image/jpeg', 0.92);
      labelState.imageName = 'label-capture.jpg';
      stopLabelCamera();
      render();
    });

    container.querySelectorAll('[data-lbl-basis]').forEach((btn) => {
      btn.addEventListener('click', () => {
        syncDraftHeader();
        const nextBasis = btn.getAttribute('data-lbl-basis');
        if (nextBasis !== draft.basisMode) {
          const fromMap = draft.basisMode === 'per100g' ? draft.nutrientsPer100g : draft.nutrientsPerServing;
          const toMap = nextBasis === 'per100g' ? draft.nutrientsPer100g : draft.nutrientsPerServing;
          const toEmpty = Object.values(toMap).every((v) => v === null || v === undefined);
          const gmMatch = (draft.servingSize || '').match(/(\d+(?:\.\d+)?)\s*g\b/i);
          const servGrams = gmMatch ? Number(gmMatch[1]) : null;
          if (toEmpty && servGrams > 0) {
            const scale = nextBasis === 'per100g' ? (100 / servGrams) : (servGrams / 100);
            Object.keys(fromMap).forEach((k) => {
              if (fromMap[k] !== null && fromMap[k] !== undefined) {
                toMap[k] = Number((Number(fromMap[k]) * scale).toFixed(1));
              }
            });
          }
          draft.basisMode = nextBasis;
        }
        render();
      });
    });

    container.querySelector('#confirm-label-analyze-btn')?.addEventListener('click', () => {
      syncDraftHeader();
      if (!draft.productName) draft.productName = `${draft.category} Product`;
      labelState.confirmedAnalyzed = true;
      render();
      showToast('Nutrition label analyzed!', 'success');
    });

    container.querySelectorAll('[data-lbl-calcmode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        labelState.calcMode = btn.getAttribute('data-lbl-calcmode');
        render();
      });
    });
    container.querySelectorAll('[data-lbl-mult]').forEach((btn) => {
      btn.addEventListener('click', () => {
        labelState.servingMult = Number(btn.getAttribute('data-lbl-mult'));
        render();
      });
    });
    container.querySelector('#lbl-apply-mult-btn')?.addEventListener('click', () => {
      const val = Number(container.querySelector('#lbl-custom-mult')?.value);
      if (!Number.isFinite(val) || val <= 0 || val > 20) {
        showToast('Enter a positive serving count between 0.1 and 20.', 'error');
        return;
      }
      labelState.servingMult = Number(val.toFixed(2));
      render();
    });

    container.querySelector('#lbl-save-product-btn')?.addEventListener('click', () => {
      const current = [...getSavedLabels()];
      const prodObj = {
        id: `lbl-${Date.now()}`,
        productName: draft.productName || 'Packaged Food',
        category: draft.category,
        servingSize: draft.servingSize || '1 serving',
        servingsPerContainer: draft.servingsPerContainer,
        nutrientsPerServing: { ...activeNutrientsSrc },
        ingredients: draft.ingredients,
        allergens: draft.allergens,
        savedAt: new Date().toISOString().slice(0, 10)
      };
      current.unshift(prodObj);
      saveSavedLabels(current.slice(0, 30));
      labelState.compareProductId = prodObj.id;
      showToast(`Saved "${prodObj.productName}" to Saved Products!`, 'success');
      render();
    });

    container.querySelector('#lbl-add-diary-btn')?.addEventListener('click', () => {
      const today = new Date().toISOString().slice(0, 10);
      const timeNow = new Date().toTimeString().slice(0, 5);
      const missing = Object.keys(NUTRIENT_LABELS).filter((k) => scaled[k] === null);
      const diary = [...getMealDiary()];
      diary.unshift({
        id: `diary-${Date.now()}`,
        date: today,
        time: timeNow,
        category: 'Morning snack',
        foodId: null,
        name: `${draft.productName || 'Packaged Food'} (${labelState.calcMode === 'whole' ? 'Whole Pack' : `${mult}x`})`,
        multiplier: mult,
        quantity: 1,
        pricePKR: null,
        calories: scaled.calories,
        protein: scaled.protein,
        carbohydrates: scaled.carbohydrates,
        dietaryFibre: scaled.dietaryFibre,
        totalSugar: scaled.totalSugar,
        addedSugar: scaled.addedSugar,
        sodium: scaled.sodium,
        totalFat: scaled.totalFat,
        saturatedFat: scaled.saturatedFat,
        incompleteFields: missing,
        hiddenSugarStatus: hiddenSugar.titleLabel,
        source: 'Nutrition Label Scanner',
        notes: draft.servingSize ? `Label serving: ${draft.servingSize}` : ''
      });
      saveMealDiary(diary);
      showToast('Added packaged product to Meal Diary!', 'success');
    });

    container.querySelector('#lbl-compare-select')?.addEventListener('change', (e) => {
      labelState.compareProductId = e.target.value;
      render();
    });
  }

  render();
}
