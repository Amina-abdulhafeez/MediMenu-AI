/**
 * MediMenu AI — Real Browser Tesseract.js OCR, Individual & Family Dining Mode & Smart Budget Planner (js/scanner.js)
 * NEVER simulates fake OCR or random dish output.
 */

import { buildSmartBudgetCombinations, renderSmartBudgetSectionHTML } from './budget.js';
import { buildTfIdfIndex, matchDishQuery, parseMenuText } from './matching.js';
import { scaleFoodNutrients } from './nutrition.js';
import {
  buildDishCardHTML,
  checkFoodDietCompatibility,
  matchUserAllergens,
  rankFoods,
  renderDishDetailModal,
  scoreFoodForProfile
} from './ranking.js';
import {
  getFamilyMembers,
  getRecentScans,
  getSavedMealIds,
  loadProfile,
  saveFamilyMembers,
  saveRecentScans
} from './storage.js';
import { escapeHTML, formatPKR, iconSVG, showToast } from './utils.js';

const SAMPLE_TEXT_MENU = [
  { name: 'Grilled Herb Chicken & Steamed Greens', pricePKR: 950, source: 'sample' },
  { name: 'Chicken Biryani', pricePKR: 680, source: 'sample' },
  { name: 'Daal Chana', pricePKR: 380, source: 'sample' },
  { name: 'Grilled Fish Fillet', pricePKR: 1450, source: 'sample' },
  { name: 'Zinger Burger', pricePKR: 690, source: 'sample' },
  { name: 'Green Tea Kahwa', pricePKR: 140, source: 'sample' }
];

let scannerState = {
  diningMode: 'individual', // 'individual' | 'family'
  includeSelfInFamily: true,
  activeFamilyMemberIdx: 0,
  imageDataUrl: null,
  imageName: '',
  useThreshold: false,
  cameraActive: false,
  cameraStream: null,
  ocrRunning: false,
  ocrProgressPct: 0,
  ocrStatusText: '',
  ocrRawText: '',
  ocrError: null,
  extractedItems: [],
  matchResults: [],
  analyzedDone: false,
  activeFilter: 'recommended',
  tfIdfCache: null,
  budget: {
    enabled: false,
    maxBudgetPKR: 2500,
    peopleCount: 1,
    includeBeverages: true,
    includeDessert: false,
    taxPct: 0,
    servicePct: 0
  }
};

export function getLastScannedMenuFoods(allFoods = []) {
  if (!scannerState.analyzedDone || !scannerState.matchResults.length) return [];
  const out = [];
  scannerState.matchResults.forEach((res) => {
    if (res.confirmedFoodId) {
      const f = allFoods.find((item) => item.id === res.confirmedFoodId);
      if (f) out.push({ food: f, pricePKR: res.pricePKR ?? f.pricePKR });
    }
  });
  return out;
}

export function stopScannerCamera() {
  if (scannerState.cameraStream) {
    scannerState.cameraStream.getTracks().forEach((t) => t.stop());
    scannerState.cameraStream = null;
  }
  scannerState.cameraActive = false;
}

/**
 * Resizes overly large images, converts to grayscale, enhances contrast,
 * and applies optional adaptive binary thresholding via HTML5 Canvas.
 */
export async function preprocessImageForOcr(imageSrc, { useThreshold = false, maxDim = 1600 } = {}) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        let w = img.naturalWidth || img.width || 960;
        let h = img.naturalHeight || img.height || 1240;

        if (Math.max(w, h) > maxDim) {
          const ratio = maxDim / Math.max(w, h);
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
        } else if (Math.max(w, h) < 700) {
          const ratio = Math.min(2, 900 / Math.max(w, h));
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
        }

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);

        const imgData = ctx.getImageData(0, 0, w, h);
        const data = imgData.data;

        const contrast = 1.28;
        for (let i = 0; i < data.length; i += 4) {
          const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          let adj = (gray - 128) * contrast + 128;
          if (useThreshold) {
            adj = adj > 145 ? 255 : 0;
          } else {
            adj = Math.max(0, Math.min(255, adj));
          }
          data[i] = adj;
          data[i + 1] = adj;
          data[i + 2] = adj;
        }
        ctx.putImageData(imgData, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error('Could not decode image for preprocessing.'));
    img.src = imageSrc;
  });
}

/**
 * Pure multi-member Family Dining analyzer:
 * computes individual rankings per member, shared-compatible dishes,
 * dietary/allergen conflicts, group meal combinations, and estimated bills.
 */
export function analyzeFamilyDining(confirmedEntries, members) {
  if (!members.length || !confirmedEntries.length) {
    return {
      memberRankings: [],
      sharedDishes: [],
      conflicts: [],
      groupCombinations: [],
      hasIncompleteAllergenWarning: false
    };
  }

  const memberRankings = members.map((member) => {
    const ranked = rankFoods(confirmedEntries, member, { filterMode: 'recommended' });
    return { member, items: ranked.items };
  });

  const sharedDishes = [];
  const conflicts = [];
  let hasIncompleteAllergenWarning = false;

  confirmedEntries.forEach((entry) => {
    const { food, pricePKR } = entry;
    if (!food.ingredients || food.ingredients.length === 0 || food.nutritionType === 'unknown') {
      hasIncompleteAllergenWarning = true;
    }

    const perMemberIssues = [];
    const perMemberScores = [];

    members.forEach((m) => {
      const s = scoreFoodForProfile(food, m, 1);
      const compat = checkFoodDietCompatibility(food, m);
      const allergens = matchUserAllergens(food, m.allergies || []);
      perMemberScores.push(s.score);

      if (allergens.length > 0) {
        perMemberIssues.push(`${m.name}: Allergen (${allergens.join(', ')})`);
      } else if (compat.dietMismatch) {
        perMemberIssues.push(`${m.name}: ${compat.dietReason}`);
      } else if (compat.matchedDisliked.length > 0) {
        perMemberIssues.push(`${m.name}: Dislikes ${compat.matchedDisliked.join(', ')}`);
      }
    });

    if (perMemberIssues.length === 0) {
      const avgScore = Math.round(perMemberScores.reduce((a, b) => a + b, 0) / perMemberScores.length);
      const minScore = Math.min(...perMemberScores);
      sharedDishes.push({ food, pricePKR, avgScore, minScore });
    } else {
      conflicts.push({ food, pricePKR, issues: perMemberIssues });
    }
  });

  sharedDishes.sort((a, b) => b.minScore - a.minScore || b.avgScore - a.avgScore);

  // Suggest 2 distinct family table combinations when priced items exist
  const groupCombinations = [];
  // Combo 1: Personalized Individual Top Pick per Member
  const comboIndividualPicks = members.map((m, idx) => {
    const topItem = memberRankings[idx]?.items.find((x) => !x.assessment.dietMismatch && x.assessment.matchedAllergens.length === 0) || memberRankings[idx]?.items[0];
    return topItem ? { memberName: m.name, food: topItem.food, pricePKR: topItem.pricePKR, score: topItem.assessment.score } : null;
  }).filter(Boolean);

  if (comboIndividualPicks.length) {
    const hasMissingPrice = comboIndividualPicks.some((x) => !x.pricePKR);
    const totalBill = comboIndividualPicks.reduce((s, x) => s + (x.pricePKR || 0), 0);
    groupCombinations.push({
      title: 'Best Personalized Per-Member Combo',
      picks: comboIndividualPicks,
      totalBill: hasMissingPrice ? null : totalBill,
      perPerson: hasMissingPrice ? null : Math.round(totalBill / members.length),
      hasMissingPrice
    });
  }

  // Combo 2: Shared Safe-Compatible Platter Set (1 shared dish per 2 diners if available)
  if (sharedDishes.length >= 1) {
    const picks = members.map((m, idx) => {
      const sd = sharedDishes[idx % sharedDishes.length];
      return { memberName: `${m.name} (Shared)`, food: sd.food, pricePKR: sd.pricePKR, score: sd.avgScore };
    });
    const hasMissingPrice = picks.some((x) => !x.pricePKR);
    const totalBill = picks.reduce((s, x) => s + (x.pricePKR || 0), 0);
    groupCombinations.push({
      title: 'Shared Family Table Combination',
      picks,
      totalBill: hasMissingPrice ? null : totalBill,
      perPerson: hasMissingPrice ? null : Math.round(totalBill / members.length),
      hasMissingPrice
    });
  }

  return {
    memberRankings,
    sharedDishes,
    conflicts,
    groupCombinations,
    hasIncompleteAllergenWarning
  };
}

export function renderScannerView(container, {
  foods,
  onAddToBasket,
  onAddToCompare,
  onToggleSave
}) {
  if (!scannerState.tfIdfCache || scannerState.tfIdfCache.foods.length !== foods.length) {
    scannerState.tfIdfCache = buildTfIdfIndex(foods);
  }

  function getActiveFamilyRoster(activeProfile) {
    const stored = getFamilyMembers();
    const extraMembers = stored.filter((m) => !m.isSelf);
    const selfMember = activeProfile ? {
      id: 'fam-self',
      isSelf: true,
      name: `${activeProfile.firstName || 'You'} (Self)`,
      condition: activeProfile.condition || 'both',
      dietPreference: activeProfile.dietPreference || 'none',
      allergies: activeProfile.allergies || [],
      restrictions: activeProfile.restrictions || [],
      dislikedFoods: activeProfile.dislikedFoods || []
    } : null;

    return scannerState.includeSelfInFamily && selfMember
      ? [selfMember, ...extraMembers]
      : extraMembers;
  }

  function handleFile(file) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please select a valid image file (JPG, JPEG, PNG, WebP).', 'error');
      return;
    }
    stopScannerCamera();
    const reader = new FileReader();
    reader.onload = (e) => {
      scannerState.imageDataUrl = e.target.result;
      scannerState.imageName = file.name;
      scannerState.ocrError = null;
      scannerState.ocrRawText = '';
      render();
      showToast('Menu image loaded. Click "Extract Dishes from Photo" to extract dishes.', 'success');
    };
    reader.readAsDataURL(file);
  }

  async function loadSampleMenuImageForOcr() {
    stopScannerCamera();
    try {
      const res = await fetch('assets/images/sample-menu.svg');
      if (!res.ok) throw new Error('Sample menu image unavailable.');
      const svgText = await res.text();
      scannerState.imageDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;
      scannerState.imageName = 'sample-pakistani-menu.svg (18 dishes)';
      scannerState.ocrError = null;
      scannerState.ocrRawText = '';
      render();
      showToast('Sample Pakistani restaurant menu loaded! Click "Extract Dishes from Photo".', 'success');
    } catch (err) {
      showToast(err.message || 'Could not load sample menu image.', 'error');
    }
  }

  async function runMenuOcr() {
    if (!scannerState.imageDataUrl) {
      showToast('Upload a menu image first.', 'warning');
      return;
    }
    if (!window.Tesseract || typeof window.Tesseract.recognize !== 'function') {
      scannerState.ocrError = 'On-device photo text scanner library is not loaded yet (check connection for offline cache or enter dishes manually).';
      render();
      showToast('OCR engine unavailable. Use Manual Menu Entry.', 'error');
      return;
    }

    scannerState.ocrRunning = true;
    scannerState.ocrError = null;
    scannerState.ocrProgressPct = 15;
    scannerState.ocrStatusText = 'Reading your menu...';
    render();

    try {
      const processedUrl = await preprocessImageForOcr(scannerState.imageDataUrl, { useThreshold: scannerState.useThreshold });
      const result = await window.Tesseract.recognize(processedUrl, 'eng', {
        logger: (m) => {
          const st = String(m.status || '').toLowerCase();
          if (st.includes('recognizing')) {
            scannerState.ocrStatusText = 'Identifying dishes...';
          } else if (st.includes('loading') || st.includes('initializing')) {
            scannerState.ocrStatusText = 'Reading your menu...';
          }
          if (typeof m.progress === 'number') scannerState.ocrProgressPct = Math.max(12, Math.round(m.progress * 100));
          const bar = container.querySelector('#ocr-progress-fill');
          const txt = container.querySelector('#ocr-progress-text');
          if (bar) bar.style.width = `${scannerState.ocrProgressPct}%`;
          if (txt) txt.textContent = scannerState.ocrStatusText;
        }
      });

      const rawText = result?.data?.text || '';
      const lineConfidences = (result?.data?.lines || []).map((l) => l.confidence);
      scannerState.ocrRawText = rawText;

      const parsed = parseMenuText(rawText, lineConfidences);
      if (parsed.length === 0) {
        scannerState.ocrError = 'No dish lines were cleanly detected. Try High-Contrast Thresholding or manual entry.';
        showToast('No menu items extracted automatically.', 'warning');
      } else {
        scannerState.extractedItems = parsed;
        scannerState.analyzedDone = false;
        showToast(`Extracted ${parsed.length} menu items! Click "Identify & Rank Menu".`, 'success');
      }
    } catch (err) {
      scannerState.ocrError = `OCR processing failed: ${err.message || 'Unknown error'}. Please use Manual Menu Entry.`;
      showToast('OCR failed — please use Manual Menu Entry.', 'error');
    } finally {
      scannerState.ocrRunning = false;
      scannerState.ocrProgressPct = 100;
      render();
    }
  }

  function runMatchingAndRanking() {
    if (scannerState.extractedItems.length === 0) {
      showToast('Add or extract at least one dish before running AI identification.', 'warning');
      return;
    }

    const index = scannerState.tfIdfCache;
    scannerState.matchResults = scannerState.extractedItems.map((item, idx) => {
      const match = matchDishQuery(item.name, foods, index);
      return {
        rowIdx: idx,
        query: item.name,
        pricePKR: item.pricePKR,
        ocrConfidence: item.ocrConfidence,
        source: item.source || 'manual',
        match,
        confirmedFoodId: match.status === 'matched' ? match.bestMatch.food.id : null
      };
    });
    scannerState.analyzedDone = true;

    const scans = getRecentScans();
    scans.unshift({
      id: `scan-${Date.now()}`,
      title: scannerState.imageName || `${scannerState.diningMode === 'family' ? 'Family' : 'Menu'} Scan (${scannerState.extractedItems.length} items)`,
      date: new Date().toISOString().slice(0, 10),
      itemCount: scannerState.extractedItems.length,
      matchedFoodIds: (scannerState.matchResults || []).map((r) => r.confirmedFoodId).filter(Boolean),
      source: scannerState.ocrRawText ? 'Smart Photo Scan + AI' : 'Manual + AI'
    });
    saveRecentScans(scans.slice(0, 10));

    render();
    showToast('AI identification & personalized ranking complete!', 'success');
  }

  async function startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showToast('Camera API unavailable in this browser. Upload an image instead.', 'warning');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      scannerState.cameraStream = stream;
      scannerState.cameraActive = true;
      render();
      const videoEl = container.querySelector('#scanner-video');
      if (videoEl) videoEl.srcObject = stream;
    } catch {
      showToast('Camera permission denied or unavailable.', 'warning');
    }
  }

  function captureCameraFrame() {
    const videoEl = container.querySelector('#scanner-video');
    if (!videoEl) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoEl.videoWidth || 1280;
    canvas.height = videoEl.videoHeight || 720;
    canvas.getContext('2d').drawImage(videoEl, 0, 0, canvas.width, canvas.height);
    scannerState.imageDataUrl = canvas.toDataURL('image/jpeg', 0.92);
    scannerState.imageName = 'camera-capture.jpg';
    stopScannerCamera();
    render();
    showToast('Photo captured! Click "Extract Dishes from Photo".', 'success');
  }

  function render() {
    const savedIds = getSavedMealIds();
    const activeProfile = loadProfile();
    const familyRoster = getActiveFamilyRoster(activeProfile);
    if (scannerState.diningMode === 'family' && scannerState.budget.peopleCount < Math.max(1, familyRoster.length)) {
      scannerState.budget.peopleCount = Math.max(1, familyRoster.length);
    }

    const confirmedEntries = [];
    const needsConfirmation = [];
    if (scannerState.analyzedDone) {
      scannerState.matchResults.forEach((res) => {
        if (res.confirmedFoodId) {
          const food = foods.find((f) => f.id === res.confirmedFoodId);
          if (food) {
            confirmedEntries.push({
              food,
              pricePKR: res.pricePKR ?? food.pricePKR,
              ocrConfidence: res.ocrConfidence,
              matchInfo: res.match
            });
          }
        } else {
          needsConfirmation.push(res);
        }
      });
    }

    const menuFoodIds = confirmedEntries.map((e) => e.food.id);
    const rankedResult = rankFoods(confirmedEntries, activeProfile, { filterMode: scannerState.activeFilter });

    const familyAnalysis = (scannerState.analyzedDone && scannerState.diningMode === 'family')
      ? analyzeFamilyDining(confirmedEntries, familyRoster)
      : null;

    const budgetProfiles = scannerState.diningMode === 'family' && familyRoster.length ? familyRoster : [activeProfile];
    const budgetResult = (scannerState.budget.enabled && scannerState.analyzedDone && confirmedEntries.length)
      ? buildSmartBudgetCombinations(confirmedEntries, budgetProfiles, scannerState.budget)
      : null;

    const activeFamIdx = Math.min(scannerState.activeFamilyMemberIdx, Math.max(0, (familyAnalysis?.memberRankings.length || 1) - 1));
    const activeFamRanking = familyAnalysis?.memberRankings[activeFamIdx];

    container.innerHTML = `
      <div class="view-animate">
        <div class="panel-head" style="margin-bottom:18px;">
          <div>
            <h2 style="margin:0;">Smart Restaurant Menu Scanner</h2>
            <p class="form-hint" style="margin:4px 0 0;">
              Scan any menu photo or enter dishes to get personalized choices, Family Dining support, & budget planning across ${foods.length} dishes.
            </p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-soft btn-sm" id="load-sample-ocr-img-btn">Try Sample Menu Photo</button>
            <button type="button" class="btn btn-secondary btn-sm" id="load-sample-menu-btn">Load Sample Quick List</button>
          </div>
        </div>

        <!-- Integrated Individual / Family Dining Segmented Control -->
        <div class="card" style="padding:14px 18px;margin-bottom:20px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
          <div class="segmented-control" role="tablist" aria-label="Dining Mode">
            <button type="button" class="seg-btn ${scannerState.diningMode === 'individual' ? 'active' : ''}" data-dining-mode="individual">
              ${iconSVG('scan', 16)} Individual Dining
            </button>
            <button type="button" class="seg-btn ${scannerState.diningMode === 'family' ? 'active' : ''}" data-dining-mode="family">
              ${iconSVG('users', 16)} Family Dining (${familyRoster.length})
            </button>
          </div>
          <span class="form-hint">
            ${scannerState.diningMode === 'family'
              ? 'Ranks one uploaded menu for every family member & highlights allergen/diet conflicts.'
              : `Personalized for ${escapeHTML(activeProfile?.firstName || 'Guest')} (${escapeHTML(activeProfile?.condition || 'both')}).`}
          </span>
        </div>

        ${scannerState.diningMode === 'family' ? `
          <section class="card" style="padding:20px;margin-bottom:20px;border-left:4px solid var(--emerald);">
            <div class="panel-head">
              <div>
                <h3 style="margin:0;">Family Dining Roster (${familyRoster.length} Members)</h3>
                <p class="form-hint" style="margin:4px 0 0;">Include your profile automatically and add dining companions with individual conditions, diets, and allergies.</p>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                <label style="display:inline-flex;align-items:center;gap:6px;font-size:0.86rem;cursor:pointer;">
                  <input type="checkbox" id="fam-include-self" ${scannerState.includeSelfInFamily ? 'checked' : ''}> Include My Profile
                </label>
                <button type="button" class="btn btn-soft btn-sm" id="fam-load-demo-btn">Load Demo Family</button>
              </div>
            </div>

            <!-- Existing Members List -->
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px;margin-bottom:16px;">
              ${familyRoster.map((m) => `
                <div class="family-member-card">
                  <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                    <div>
                      <strong>${escapeHTML(m.name)}</strong>
                      <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:4px;">
                        <span class="badge badge-mint">${escapeHTML(m.condition)}</span>
                        <span class="badge badge-neutral">${escapeHTML(m.dietPreference)}</span>
                      </div>
                    </div>
                    ${!m.isSelf ? `<button type="button" class="btn btn-ghost btn-sm" data-fam-remove="${escapeHTML(m.id)}" aria-label="Remove member">${iconSVG('trash', 15)}</button>` : ''}
                  </div>
                  <div class="form-hint" style="margin-top:6px;">
                    Allergies: ${(m.allergies || []).length ? escapeHTML(m.allergies.join(', ')) : 'None'} •
                    Prefs: ${escapeHTML(m.preferences || 'Balanced')}
                  </div>
                </div>
              `).join('')}
            </div>

            <!-- Add Member Form -->
            <form id="fam-add-form" class="form-grid" style="padding-top:14px;border-top:1px solid var(--border);">
              <div class="form-group">
                <label class="form-label" for="fam-name">Add Member Name / Nickname *</label>
                <input id="fam-name" type="text" class="form-control" placeholder="e.g., Ammi / Bilal" required>
              </div>
              <div class="form-group">
                <label class="form-label" for="fam-cond">Health Condition</label>
                <select id="fam-cond" class="form-control">
                  <option value="diabetes">Diabetes</option>
                  <option value="heart">Heart Disease</option>
                  <option value="both">Both Conditions</option>
                  <option value="wellness">General Wellness</option>
                </select>
              </div>
              <div class="form-group">
                <label class="form-label" for="fam-diet">Dietary Preference</label>
                <select id="fam-diet" class="form-control">
                  <option value="non-veg">Non-Vegetarian</option>
                  <option value="veg">Vegetarian</option>
                  <option value="vegan">Vegan</option>
                  <option value="none">No Preference</option>
                </select>
              </div>
              <div class="form-group">
                <label class="form-label" for="fam-allergy">Allergies (Comma-separated)</label>
                <input id="fam-allergy" type="text" class="form-control" placeholder="e.g., Dairy, Nuts">
              </div>
              <div class="form-group">
                <label class="form-label" for="fam-prefs">Restrictions / Preferences</label>
                <input id="fam-prefs" type="text" class="form-control" placeholder="e.g., Low spice, Grilled items">
              </div>
              <div class="form-group" style="justify-content:flex-end;">
                <button type="submit" class="btn btn-primary">${iconSVG('plus', 16)} Add Member</button>
              </div>
            </form>
          </section>
        ` : ''}

        <div class="scanner-grid">
          <!-- Left: Image Upload & Smart Photo Scan -->
          <section class="card" style="padding:24px;">
            <h3 style="margin:0 0 14px;">1. Menu Image Upload & Text Extraction</h3>
            <input type="file" id="menu-file-input" accept="image/png,image/jpeg,image/webp,image/svg+xml" class="hidden">

            ${scannerState.cameraActive ? `
              <div>
                <video id="scanner-video" class="camera-video" autoplay playsinline muted></video>
                <div style="display:flex;gap:10px;margin-top:12px;">
                  <button type="button" class="btn btn-primary" id="capture-photo-btn">${iconSVG('camera', 18)} Capture Photo</button>
                  <button type="button" class="btn btn-secondary" id="stop-camera-btn">Cancel</button>
                </div>
              </div>
            ` : scannerState.imageDataUrl ? `
              <div>
                <div class="scanner-stage ${scannerState.ocrRunning ? 'is-scanning' : ''}">
                  <span class="scanner-bracket tl" aria-hidden="true"></span>
                  <span class="scanner-bracket tr" aria-hidden="true"></span>
                  <span class="scanner-bracket bl" aria-hidden="true"></span>
                  <span class="scanner-bracket br" aria-hidden="true"></span>
                  <div class="scanner-laser-line" aria-hidden="true"></div>
                  <img src="${scannerState.imageDataUrl}" alt="Uploaded restaurant menu preview" class="scanner-preview-img">
                </div>
                <div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;flex-wrap:wrap;gap:10px;">
                  <span class="form-hint">${escapeHTML(scannerState.imageName)}</span>
                  <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <button type="button" class="btn btn-secondary btn-sm" id="replace-img-btn">Replace</button>
                    <button type="button" class="btn btn-danger-outline btn-sm" id="remove-img-btn">Remove</button>
                  </div>
                </div>
                <div style="margin-top:14px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
                  <label style="display:flex;align-items:center;gap:8px;font-size:0.86rem;cursor:pointer;">
                    <input type="checkbox" id="ocr-threshold-toggle" ${scannerState.useThreshold ? 'checked' : ''}>
                    High-Contrast Clarity Mode
                  </label>
                  <button type="button" class="btn btn-primary" id="run-ocr-btn" ${scannerState.ocrRunning ? 'disabled' : ''}>
                    ${iconSVG('scan', 18)} ${scannerState.ocrRunning ? 'Reading Menu...' : 'Extract Dishes from Photo'}
                  </button>
                </div>
              </div>
            ` : `
              <div class="dropzone" id="menu-dropzone" tabindex="0" role="button" aria-label="Drop menu image or click to upload">
                <div class="dropzone-icon">${iconSVG('upload', 26)}</div>
                <strong style="display:block;font-size:1rem;margin-bottom:6px;">Drag & drop a restaurant menu photo</strong>
                <p class="form-hint" style="margin:0 0 18px;">Supports JPG, JPEG, PNG, WebP. Processed locally in Chrome.</p>
                <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap;">
                  <button type="button" class="btn btn-primary btn-sm" id="upload-img-btn">${iconSVG('upload', 16)} Upload Image</button>
                  <button type="button" class="btn btn-secondary btn-sm" id="open-camera-btn">${iconSVG('camera', 16)} Use Camera</button>
                </div>
              </div>
            `}

            ${scannerState.ocrRunning ? `
              <div class="ocr-progress-box">
                <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.86rem;font-weight:700;">
                  <span id="ocr-progress-text">${escapeHTML(scannerState.ocrStatusText || 'Reading your menu...')}</span>
                  <span class="badge badge-info">On-Device Processing</span>
                </div>
                <div class="ocr-progress-track">
                  <div class="ocr-progress-fill" id="ocr-progress-fill" style="width:${scannerState.ocrProgressPct}%"></div>
                </div>
              </div>
            ` : ''}

            ${scannerState.ocrError ? `<div class="medical-disclaimer" style="margin-top:14px;">${iconSVG('alert', 18)}<div>${escapeHTML(scannerState.ocrError)}</div></div>` : ''}

            ${scannerState.ocrRawText ? `
              <details style="margin-top:12px;">
                <summary class="form-hint" style="cursor:pointer;font-weight:600;">View Extracted Menu Text</summary>
                <pre style="white-space:pre-wrap;font-size:0.78rem;background:var(--bg-subtle);padding:12px;border-radius:10px;margin-top:8px;max-height:180px;overflow:auto;">${escapeHTML(scannerState.ocrRawText)}</pre>
              </details>
            ` : ''}
          </section>

          <!-- Right: Editable Extracted Dishes & Prices -->
          <section class="card" style="padding:24px;">
            <h3 style="margin:0 0 14px;">2. Edit Extracted Dishes & Prices</h3>
            <form id="manual-dish-form" style="display:flex;gap:10px;flex-wrap:wrap;">
              <input type="text" id="manual-dish-name" class="form-control" style="flex:2;min-width:160px;" placeholder="Dish name (e.g. Chkn Biryani)">
              <input type="number" id="manual-dish-price" class="form-control" style="flex:1;min-width:95px;" placeholder="PKR" min="0">
              <button type="submit" class="btn btn-primary">${iconSVG('plus', 17)} Add</button>
            </form>

            ${scannerState.extractedItems.length > 0 ? `
              <div style="margin-top:12px;max-height:320px;overflow-y:auto;padding-right:4px;">
                <ul class="manual-dish-list">
                  ${scannerState.extractedItems.map((item, idx) => `
                    <li class="manual-dish-item scanner-row-reveal" style="--row-i:${idx};gap:8px;flex-wrap:wrap;">
                      <input type="text" class="form-control" style="padding:6px 10px;flex:2;min-width:150px;" value="${escapeHTML(item.name)}" data-edit-dish-name="${idx}" aria-label="Edit dish name">
                      <input type="number" class="form-control" style="padding:6px 8px;width:92px;" value="${item.pricePKR ?? ''}" placeholder="PKR" min="0" data-edit-dish-price="${idx}" aria-label="Edit PKR price">
                      ${typeof item.ocrConfidence === 'number' ? `<span class="badge badge-info">OCR ${item.ocrConfidence}%</span>` : ''}
                      <button type="button" class="btn btn-ghost btn-sm" data-remove-dish="${idx}" aria-label="Remove dish">${iconSVG('trash', 16)}</button>
                    </li>
                  `).join('')}
                </ul>
              </div>
            ` : `
              <div class="empty-state" style="margin-top:16px;">
                <h4>No dishes extracted yet</h4>
                <p>Run OCR on a menu image, click <strong>Load Sample Quick List</strong>, or add items manually above.</p>
              </div>
            `}

            <div style="margin-top:18px;padding-top:16px;border-top:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
              <span class="form-hint">${scannerState.extractedItems.length} dish(es) ready</span>
              <div style="display:flex;gap:8px;">
                ${scannerState.extractedItems.length ? `<button type="button" class="btn btn-ghost btn-sm" id="clear-menu-items-btn">Clear</button>` : ''}
                <button type="button" class="btn btn-primary" id="analyze-menu-btn">
                  ${iconSVG('scan', 18)} Identify & Rank Menu
                </button>
              </div>
            </div>
          </section>
        </div>

        ${renderSmartBudgetSectionHTML(scannerState.budget, budgetResult)}

        ${scannerState.analyzedDone ? `
          ${needsConfirmation.length > 0 ? `
            <section class="card" style="padding:22px;margin-top:22px;border-left:4px solid var(--amber);">
              <div class="panel-head">
                <div>
                  <h3 style="margin:0;">Needs Confirmation / Unknown Items (${needsConfirmation.length})</h3>
                  <p class="form-hint" style="margin:4px 0 0;">Confirm low-confidence OCR matches or unmapped items below.</p>
                </div>
                <span class="badge badge-amber">Action Required</span>
              </div>
              <div style="display:grid;gap:10px;">
                ${needsConfirmation.map((res) => `
                  <div class="match-item-card">
                    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
                      <div>
                        <strong>"${escapeHTML(res.query)}"</strong>
                        <span class="form-hint" style="margin-left:8px;">${res.pricePKR ? escapeHTML(formatPKR(res.pricePKR)) : 'Price N/A'}</span>
                        <div class="match-indicators">
                          ${typeof res.ocrConfidence === 'number' ? `<span class="badge badge-info">OCR ${res.ocrConfidence}%</span>` : ''}
                          <span class="badge badge-amber">Similarity: ${res.match.matchConfidencePct}%</span>
                        </div>
                        <p class="form-hint" style="margin:4px 0 0;">${escapeHTML(res.match.explanation)}</p>
                      </div>
                      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                        <select class="form-control" style="padding:6px 10px;max-width:280px;" data-confirm-select="${res.rowIdx}" aria-label="Select database match">
                          <option value="">-- Choose database match --</option>
                          ${res.match.top3.map((cand) => `<option value="${escapeHTML(cand.food.id)}">${escapeHTML(cand.food.name)} (${Math.round(cand.similarity * 100)}%)</option>`).join('')}
                          <optgroup label="All Database Dishes">
                            ${foods.map((f) => `<option value="${escapeHTML(f.id)}">${escapeHTML(f.name)}</option>`).join('')}
                          </optgroup>
                        </select>
                        <button type="button" class="btn btn-primary btn-sm" data-confirm-apply="${res.rowIdx}">Confirm</button>
                      </div>
                    </div>
                  </div>
                `).join('')}
              </div>
            </section>
          ` : ''}

          ${scannerState.diningMode === 'family' && familyAnalysis ? `
            <!-- Family Dining Analysis Results -->
            <section style="margin-top:26px;">
              <div class="medical-disclaimer" style="margin-bottom:18px;">
                ${iconSVG('alert', 20)}
                <div>
                  <strong>Shared Dish Allergen & Ingredient Warning:</strong> Sharing restaurant dishes NEVER guarantees allergen safety due to shared fryers, gravies, utensils, and cross-contact.
                  ${familyAnalysis.hasIncompleteAllergenWarning ? 'Some scanned dishes have incomplete ingredient records — verify every ingredient directly with kitchen staff.' : ''}
                </div>
              </div>

              <!-- Shared Dishes & Conflicts -->
              <div class="dash-grid" style="margin-bottom:22px;">
                <section class="card dash-panel">
                  <div class="panel-head">
                    <h3>Shared-Compatible Dishes (${familyAnalysis.sharedDishes.length})</h3>
                    <span class="badge badge-mint">No Group Restrictions Flagged</span>
                  </div>
                  ${familyAnalysis.sharedDishes.length === 0 ? `
                    <p class="form-hint">No single dish satisfies every member's dietary and allergy filters simultaneously. Order individually per member below.</p>
                  ` : `
                    <div style="display:grid;gap:8px;">
                      ${familyAnalysis.sharedDishes.map((sd) => `
                        <div class="manual-dish-item">
                          <div>
                            <strong>${escapeHTML(sd.food.name)}</strong>
                            <span class="form-hint" style="display:block;">Group Avg Score: ${sd.avgScore}/100 • Min Member Score: ${sd.minScore}/100</span>
                          </div>
                          <span class="badge badge-mint">${sd.pricePKR ? escapeHTML(formatPKR(sd.pricePKR)) : 'Price N/A'}</span>
                        </div>
                      `).join('')}
                    </div>
                  `}
                </section>

                <section class="card dash-panel">
                  <div class="panel-head">
                    <h3>Dietary & Allergen Conflicts (${familyAnalysis.conflicts.length})</h3>
                    <span class="badge badge-coral">Needs Attention</span>
                  </div>
                  ${familyAnalysis.conflicts.length === 0 ? `
                    <p class="form-hint">No conflicts detected among confirmed dishes for this group.</p>
                  ` : `
                    <div style="display:grid;gap:8px;max-height:240px;overflow-y:auto;">
                      ${familyAnalysis.conflicts.map((c) => `
                        <div class="manual-dish-item" style="align-items:flex-start;">
                          <div>
                            <strong>${escapeHTML(c.food.name)}</strong>
                            <div class="form-hint" style="color:var(--coral);">${escapeHTML(c.issues.join(' | '))}</div>
                          </div>
                        </div>
                      `).join('')}
                    </div>
                  `}
                </section>
              </div>

              <!-- Group Meal Combinations & Cost Per Person -->
              ${familyAnalysis.groupCombinations.length ? `
                <section class="card" style="padding:20px;margin-bottom:22px;">
                  <h3 style="margin:0 0 12px;">Suggested Family Meal Combinations</h3>
                  <div class="two-col-grid">
                    ${familyAnalysis.groupCombinations.map((combo, cIdx) => `
                      <div class="card" style="padding:16px;background:var(--bg-subtle);">
                        <h4 style="margin:0 0 8px;">${escapeHTML(combo.title)}</h4>
                        <ul style="margin:0 0 10px;padding-left:18px;font-size:0.86rem;display:grid;gap:4px;">
                          ${combo.picks.map((p) => `<li><strong>${escapeHTML(p.memberName)}:</strong> ${escapeHTML(p.food.name)} (${p.pricePKR ? formatPKR(p.pricePKR) : 'Price N/A'})</li>`).join('')}
                        </ul>
                        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
                          <strong>
                            ${combo.hasMissingPrice
                              ? 'Total Bill: Price N/A (missing dish price)'
                              : `Total: ${formatPKR(combo.totalBill)} • ~${formatPKR(combo.perPerson)} / person`}
                          </strong>
                          <button type="button" class="btn btn-soft btn-sm" data-fam-add-combo="${cIdx}">Add Group Order to Basket</button>
                        </div>
                      </div>
                    `).join('')}
                  </div>
                </section>
              ` : ''}

              <!-- Member Recommendation Tabs -->
              <div class="panel-head">
                <div>
                  <h3 style="margin:0;">Individual Member Rankings & Nutrition Summary</h3>
                  <p class="form-hint" style="margin:4px 0 0;">Switch member tabs to inspect personalized rankings for each diner.</p>
                </div>
              </div>
              <div class="companion-tabs" role="tablist">
                ${familyAnalysis.memberRankings.map((mr, idx) => `
                  <button type="button" class="tab-btn ${idx === activeFamIdx ? 'active' : ''}" data-fam-tab="${idx}">
                    ${escapeHTML(mr.member.name)} (${escapeHTML(mr.member.condition)})
                  </button>
                `).join('')}
              </div>

              ${activeFamRanking ? `
                <div class="card" style="padding:14px 18px;margin-bottom:16px;background:var(--bg-subtle);">
                  <strong>${escapeHTML(activeFamRanking.member.name)} Summary:</strong>
                  <span class="form-hint">
                    Top match: <strong>${escapeHTML(activeFamRanking.items[0]?.food.name || 'N/A')}</strong> (${activeFamRanking.items[0]?.assessment.score || 0}/100) •
                    Calories range: ${Math.min(...activeFamRanking.items.map((x) => x.scaled.calories ?? 9999))}–${Math.max(...activeFamRanking.items.map((x) => x.scaled.calories ?? 0))} kcal
                  </span>
                </div>
                <div class="dish-cards-grid">
                  ${activeFamRanking.items.map((item) => buildDishCardHTML(item.food, {
                    rankLabel: `Rank #${item.heuristicRank} (${activeFamRanking.member.name})`,
                    priceOverridePKR: item.pricePKR,
                    assessment: item.assessment,
                    isSaved: savedIds.includes(item.food.id)
                  })).join('')}
                </div>
              ` : ''}
            </section>
          ` : `
            <!-- Individual Ranked Menu Cards + Filters -->
            <section style="margin-top:26px;">
              <div class="panel-head">
                <div>
                  <h3 style="margin:0;">Personalized Ranked Menu (${rankedResult.items.length} Confirmed Dishes)</h3>
                  <p class="form-hint" style="margin:4px 0 0;">
                    Educational ranking for ${escapeHTML(activeProfile?.firstName || 'Guest')} (${escapeHTML(activeProfile?.condition || 'both')} • ${escapeHTML(activeProfile?.dietPreference || 'none')}).
                  </p>
                </div>
                <span class="badge badge-mint">Profile Synced</span>
              </div>

              <div class="filter-bar" role="group" aria-label="Menu Sort Options">
                ${[
                  { id: 'recommended', label: 'Recommended First' },
                  { id: 'lowest-price', label: 'Lowest Price' },
                  { id: 'lowest-sodium', label: 'Lowest Sodium' },
                  { id: 'lowest-carbs', label: 'Lowest Carbs' },
                  { id: 'highest-fibre', label: 'Highest Fibre' },
                  { id: 'highest-protein', label: 'Highest Protein' },
                  { id: 'within-budget', label: `Within Meal Budget (≤ PKR ${rankedResult.mealBudgetPKR})` }
                ].map((flt) => `
                  <button type="button" class="filter-pill ${scannerState.activeFilter === flt.id ? 'active' : ''}" data-rank-filter="${flt.id}">
                    ${escapeHTML(flt.label)}
                  </button>
                `).join('')}
              </div>

              ${rankedResult.items.length === 0 ? `
                <div class="card empty-state">
                  <h4>No confirmed dishes match this filter</h4>
                </div>
              ` : `
                ${rankedResult.items[0] ? `
                  <div class="top-pick-spotlight reveal-on-scroll is-visible">
                    <div>
                      <span class="badge" style="background:rgba(56,230,161,0.2);color:#56F2B4;border:1px solid rgba(56,230,161,0.4);margin-bottom:8px;">
                        Top Personalized Pick • #${rankedResult.items[0].heuristicRank}
                      </span>
                      <h4 style="margin:0 0 6px;font-size:1.3rem;">${escapeHTML(rankedResult.items[0].food.name)}</h4>
                      <p style="margin:0 0 12px;color:#DCE3FF;font-size:0.9rem;">${escapeHTML(rankedResult.items[0].assessment.explanation)}</p>
                      <div style="display:flex;gap:8px;flex-wrap:wrap;">
                        <button type="button" class="btn btn-hero-white btn-sm" data-dish-detail="${escapeHTML(rankedResult.items[0].food.id)}">Inspect Nutrients</button>
                        <button type="button" class="btn btn-hero-outline btn-sm" data-add-basket="${escapeHTML(rankedResult.items[0].food.id)}">Add to Basket</button>
                      </div>
                    </div>
                    <div class="spotlight-score-pill">
                      <span style="font-size:0.74rem;text-transform:uppercase;letter-spacing:0.06em;opacity:0.8;">Match Score</span>
                      <strong style="font-size:2rem;line-height:1;">${rankedResult.items[0].assessment.score}</strong>
                      <span style="font-size:0.78rem;">${rankedResult.items[0].pricePKR ? escapeHTML(formatPKR(rankedResult.items[0].pricePKR)) : 'Price N/A'}</span>
                    </div>
                  </div>
                ` : ''}
                <div class="dish-cards-grid">
                  ${rankedResult.items.map((item) => {
                    const mPct = item.matchInfo ? item.matchInfo.matchConfidencePct : null;
                    const ocrTxt = typeof item.ocrConfidence === 'number' ? `Photo Read ${item.ocrConfidence}% • ` : 'Menu List • ';
                    return buildDishCardHTML(item.food, {
                      rankLabel: `Rank #${item.heuristicRank}`,
                      isDemo: false,
                      priceOverridePKR: item.pricePKR,
                      assessment: item.assessment,
                      matchBadgeText: mPct !== null ? `${ocrTxt}Match ${mPct}%` : '',
                      isSaved: savedIds.includes(item.food.id)
                    });
                  }).join('')}
                </div>
              `}
            </section>
          `}
        ` : `
          <section style="margin-top:30px;">
            <div class="panel-head">
              <div>
                <h3 style="margin:0;">Quick Explorer — Database Highlights</h3>
                <p class="form-hint" style="margin:4px 0 0;">Click any dish for 14 nutrients, Hidden Sugar Insights, portion scaling, & KNN alternatives.</p>
              </div>
              <span class="badge badge-neutral">${foods.length} Total Dishes Loaded</span>
            </div>
            <div class="dish-cards-grid">
              ${foods.slice(0, 6).map((food, idx) => buildDishCardHTML(food, {
                rankLabel: `Featured #${idx + 1}`,
                isDemo: true,
                isSaved: savedIds.includes(food.id)
              })).join('')}
            </div>
          </section>
        `}
      </div>
    `;

    // Wire Segmented Dining Mode
    container.querySelectorAll('[data-dining-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        scannerState.diningMode = btn.getAttribute('data-dining-mode');
        if (scannerState.diningMode === 'family') {
          scannerState.budget.peopleCount = Math.max(1, familyRoster.length);
        } else {
          scannerState.budget.peopleCount = 1;
        }
        render();
      });
    });

    // Family Roster controls
    container.querySelector('#fam-include-self')?.addEventListener('change', (e) => {
      scannerState.includeSelfInFamily = e.target.checked;
      render();
    });
    container.querySelector('#fam-load-demo-btn')?.addEventListener('click', () => {
      saveFamilyMembers([
        { id: 'fam-2', isSelf: false, name: 'Sadia (Spouse)', condition: 'heart', dietPreference: 'veg', allergies: ['Dairy / Lactose'], restrictions: ['Low saturated fat'], preferences: 'Salads & Lentils' },
        { id: 'fam-3', isSelf: false, name: 'Zain (Son)', condition: 'wellness', dietPreference: 'non-veg', allergies: [], restrictions: [], preferences: 'Grilled Chicken & Burgers' }
      ]);
      render();
      showToast('Demo family members added!', 'success');
    });
    container.querySelector('#fam-add-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = container.querySelector('#fam-name')?.value.trim();
      if (!name) return;
      const cond = container.querySelector('#fam-cond')?.value || 'wellness';
      const diet = container.querySelector('#fam-diet')?.value || 'none';
      const allergies = (container.querySelector('#fam-allergy')?.value || '').split(',').map((s) => s.trim()).filter(Boolean);
      const prefs = container.querySelector('#fam-prefs')?.value.trim() || '';

      const updated = [...getFamilyMembers().filter((m) => !m.isSelf), {
        id: `fam-${Date.now()}`,
        isSelf: false,
        name,
        condition: cond,
        dietPreference: diet,
        allergies,
        restrictions: [],
        preferences: prefs
      }];
      saveFamilyMembers(updated);
      scannerState.budget.peopleCount = (scannerState.includeSelfInFamily ? 1 : 0) + updated.length;
      render();
      showToast(`Added ${name} to Family Dining roster.`, 'success');
    });
    container.querySelectorAll('[data-fam-remove]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-fam-remove');
        saveFamilyMembers(getFamilyMembers().filter((m) => m.id !== id));
        render();
      });
    });
    container.querySelectorAll('[data-fam-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        scannerState.activeFamilyMemberIdx = Number(btn.getAttribute('data-fam-tab'));
        render();
      });
    });
    container.querySelectorAll('[data-fam-add-combo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cIdx = Number(btn.getAttribute('data-fam-add-combo'));
        const combo = familyAnalysis?.groupCombinations[cIdx];
        if (!combo) return;
        combo.picks.forEach((p) => onAddToBasket(p.food.id, 1));
        showToast(`Added ${combo.title} to Meal Basket!`, 'success');
      });
    });

    // Budget Controls (Instant recalculation)
    container.querySelector('#budget-toggle-cb')?.addEventListener('change', (e) => {
      scannerState.budget.enabled = e.target.checked;
      render();
    });
    const bindBudgetField = (sel, key, isCheckbox = false) => {
      container.querySelector(sel)?.addEventListener('change', (e) => {
        scannerState.budget[key] = isCheckbox ? e.target.checked : Number(e.target.value || 0);
        render();
      });
    };
    bindBudgetField('#budget-max-pkr', 'maxBudgetPKR');
    bindBudgetField('#budget-people', 'peopleCount');
    bindBudgetField('#budget-tax-pct', 'taxPct');
    bindBudgetField('#budget-service-pct', 'servicePct');
    bindBudgetField('#budget-inc-bev', 'includeBeverages', true);
    bindBudgetField('#budget-inc-des', 'includeDessert', true);

    container.querySelectorAll('[data-apply-budget-combo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-apply-budget-combo');
        const chosen = budgetResult?.combinations.find((c) => c.mode === mode);
        if (!chosen) return;
        chosen.items.forEach((x) => {
          for (let q = 0; q < x.quantity; q += 1) onAddToBasket(x.food.id, 1);
        });
        showToast(`Added "${chosen.title}" items to Meal Basket!`, 'success');
      });
    });

    // File input & Dropzone wiring
    const fileInput = container.querySelector('#menu-file-input');
    const dropzone = container.querySelector('#menu-dropzone');
    container.querySelector('#upload-img-btn')?.addEventListener('click', (e) => { e.stopPropagation(); fileInput?.click(); });
    container.querySelector('#replace-img-btn')?.addEventListener('click', () => fileInput?.click());
    container.querySelector('#remove-img-btn')?.addEventListener('click', () => {
      scannerState.imageDataUrl = null;
      scannerState.imageName = '';
      scannerState.ocrRawText = '';
      scannerState.ocrError = null;
      render();
    });
    container.querySelector('#open-camera-btn')?.addEventListener('click', (e) => { e.stopPropagation(); startCamera(); });
    container.querySelector('#capture-photo-btn')?.addEventListener('click', captureCameraFrame);
    container.querySelector('#stop-camera-btn')?.addEventListener('click', () => { stopScannerCamera(); render(); });
    container.querySelector('#ocr-threshold-toggle')?.addEventListener('change', (e) => { scannerState.useThreshold = e.target.checked; });
    container.querySelector('#run-ocr-btn')?.addEventListener('click', runMenuOcr);
    container.querySelector('#load-sample-ocr-img-btn')?.addEventListener('click', loadSampleMenuImageForOcr);

    fileInput?.addEventListener('change', (e) => handleFile(e.target.files?.[0]));
    if (dropzone) {
      dropzone.addEventListener('click', () => fileInput?.click());
      dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('drag-over'); });
      dropzone.addEventListener('dragleave', () => dropzone.classList.remove('drag-over'));
      dropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropzone.classList.remove('drag-over');
        handleFile(e.dataTransfer?.files?.[0]);
      });
    }

    container.querySelector('#load-sample-menu-btn')?.addEventListener('click', () => {
      scannerState.extractedItems = structuredClone(SAMPLE_TEXT_MENU);
      scannerState.analyzedDone = false;
      render();
      showToast('Sample quick list loaded. Click "Identify & Rank Menu".', 'success');
    });

    container.querySelector('#clear-menu-items-btn')?.addEventListener('click', () => {
      scannerState.extractedItems = [];
      scannerState.matchResults = [];
      scannerState.analyzedDone = false;
      render();
    });

    container.querySelector('#manual-dish-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const nameInput = container.querySelector('#manual-dish-name');
      const priceInput = container.querySelector('#manual-dish-price');
      const name = nameInput?.value.trim();
      if (!name) {
        showToast('Please enter a dish name.', 'error');
        return;
      }
      scannerState.extractedItems.push({
        name,
        pricePKR: priceInput?.value ? Number(priceInput.value) : null,
        ocrConfidence: null,
        source: 'manual'
      });
      scannerState.analyzedDone = false;
      render();
    });

    container.querySelectorAll('[data-edit-dish-name]').forEach((input) => {
      input.addEventListener('change', () => {
        const idx = Number(input.getAttribute('data-edit-dish-name'));
        if (scannerState.extractedItems[idx]) {
          scannerState.extractedItems[idx].name = input.value.trim();
          scannerState.analyzedDone = false;
        }
      });
    });

    container.querySelectorAll('[data-edit-dish-price]').forEach((input) => {
      input.addEventListener('change', () => {
        const idx = Number(input.getAttribute('data-edit-dish-price'));
        if (scannerState.extractedItems[idx]) {
          const val = Number(input.value);
          scannerState.extractedItems[idx].pricePKR = Number.isFinite(val) && val > 0 ? val : null;
        }
      });
    });

    container.querySelectorAll('[data-remove-dish]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-remove-dish'));
        scannerState.extractedItems.splice(idx, 1);
        scannerState.analyzedDone = false;
        render();
      });
    });

    container.querySelector('#analyze-menu-btn')?.addEventListener('click', runMatchingAndRanking);

    container.querySelectorAll('[data-confirm-apply]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rowIdx = Number(btn.getAttribute('data-confirm-apply'));
        const sel = container.querySelector(`[data-confirm-select="${rowIdx}"]`);
        const chosenId = sel?.value;
        if (!chosenId) {
          showToast('Select a dish from the dropdown first.', 'warning');
          return;
        }
        const target = scannerState.matchResults.find((r) => r.rowIdx === rowIdx);
        if (target) {
          target.confirmedFoodId = chosenId;
          target.match.status = 'confirmed';
          target.match.matchConfidencePct = 100;
          target.match.explanation = 'User confirmed manually';
          render();
          showToast('Dish confirmed and added to Ranked Menu!', 'success');
        }
      });
    });

    container.querySelectorAll('[data-rank-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        scannerState.activeFilter = btn.getAttribute('data-rank-filter');
        render();
      });
    });

    container.querySelectorAll('[data-dish-detail]').forEach((el) => {
      el.addEventListener('click', () => {
        const fid = el.getAttribute('data-dish-detail');
        const rankedMatch = rankedResult.items.find((x) => x.food.id === fid);
        const food = rankedMatch?.food || foods.find((f) => f.id === fid);
        if (food) {
          const targetProfile = scannerState.diningMode === 'family' && activeFamRanking
            ? activeFamRanking.member
            : activeProfile;
          renderDishDetailModal(food, foods, onAddToBasket, {
            profile: targetProfile,
            menuFoodIds,
            priceOverridePKR: rankedMatch?.pricePKR,
            rankLabel: rankedMatch ? `Rank #${rankedMatch.heuristicRank}` : 'Dish Detail'
          });
        }
      });
    });

    container.querySelectorAll('[data-add-basket]').forEach((btn) => {
      btn.addEventListener('click', () => onAddToBasket(btn.getAttribute('data-add-basket'), 1, btn));
    });
    container.querySelectorAll('[data-add-compare]').forEach((btn) => {
      btn.addEventListener('click', () => onAddToCompare(btn.getAttribute('data-add-compare')));
    });
    container.querySelectorAll('[data-toggle-save]').forEach((btn) => {
      btn.addEventListener('click', () => {
        onToggleSave(btn.getAttribute('data-toggle-save'));
        render();
      });
    });
  }

  render();
}
