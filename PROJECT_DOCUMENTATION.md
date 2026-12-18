# MediMenu AI — Project Documentation (Viva Preparation Guide)

**Project Title:** AI-Powered Restaurant Menu Analysis, Personalized Food Ranking and Health Management System for Diabetic, Cardiac & General Wellness Users  
**Tagline:** *Scan Smart. Eat Better. Live Healthier.*

---

## 1. Plain-Language Summary (What Problem Does MediMenu AI Solve?)

When diabetic or cardiac patients eat at a restaurant or pick packaged snacks, they rarely get complete nutrition numbers on the menu. Traditional calorie-counting apps ask users to type every ingredient manually and assume empty nutrition fields equal zero.

**MediMenu AI** solves this right inside any browser:
1. A user creates a private local profile choosing **Diabetes**, **Heart Disease**, **Both Conditions**, or **General Wellness**, along with allergies, diet preference, budget (PKR), and optional clinician-provided targets & verbatim care plans.
2. They photograph a **restaurant menu** (or **packaged nutrition label**), or type dishes manually. Client-side AI extracts dish names and PKR prices, matches abbreviated/misspelled names (`"Chkn Biryani"` $\rightarrow$ `"Chicken Biryani"`) against a **256-food dataset**, and ranks choices transparently with clear reasons.
3. Missing nutrients (`null`) are always shown honestly as **`Unavailable`**—never hidden as `0`—and dishes missing too much data are automatically capped so unknown items never falsely appear healthy.
4. For everyday diabetes & cardiac self-management, **"What Should I Do Now?"** and **My Health Companion** link logged meals (**Meal Diary**), confirmed actual medications, persistent **Two-Hour Post-Meal Check Countdowns**, **Blood Pressure + Dietary Sodium tracking**, an interactive **Activity Timer**, and **13 Analytics Charts** with **PDF Report Export**—all strictly offline-capable and private on the user's device.

---

## 2. How Each Core System Module Works

### Module A: Menu Photo Recognition & Preprocessing (`js/scanner.js` + `js/matching.js`)
- **Canvas Preprocessing (`preprocessImageForOcr`):** Scales oversized photos down to max `1600px` (or upscales small images to `900px`), converts color pixels to perceptual grayscale ($0.299R + 0.587G + 0.114B$), boosts contrast by `1.28x`, and optionally applies binary thresholding (`> 145`).
- **Tesseract.js Browser OCR:** Runs free open-source OCR directly inside the browser tab with live progress feedback (`0–100%`).
- **Noise Filtering & Price Extraction (`parseMenuText`):** Strips addresses, phone numbers, tax lines, and non-food headings (such as `"MENU Men"` or `"Price List"`) while recognizing `Rs. 450`, `PKR 450`, `450/-`, `Rs 1,200`, dotted leaders, and plain trailing prices.
- **Hybrid NLP Matching (`matchDishQuery`):** Combines TF-IDF cosine similarity (over word unigrams and character 3-grams), Levenshtein edit similarity, token overlap, and a Pakistani food abbreviation dictionary (`chkn`, `makhni`, `brgr`). Critical contrast guardrails (`-0.38` penalty) prevent dangerous swaps like *Fried Chicken* matching *Grilled Chicken* or *Regular Cola* matching *Diet Cola*. Items below `72%` similarity enter a **Needs Confirmation** section showing the top 3 candidates.

### Module B: Explainable Ranking, FDA Thresholds & Hidden Sugar NLP (`js/ranking.js`, `js/nutrition.js`, `js/sugardetector.js`)
- **Profile-Specific Scoring (`scoreFoodForProfile`):** Computes weighted scores from normalized nutrient subscores tailored to Diabetes (carbohydrates, added sugar, fibre, protein balance), Heart Disease (sodium, saturated fat, trans fat, fibre/potassium, cooking method), Both, or Balanced General Wellness.
- **Missing-Data Guardrail:** Each missing core nutrient reduces the score by `5.5` points; items with $\ge 5$ missing core nutrients or `"unknown"` provenance are capped at `<= 38 / 100`.
- **FDA Daily Value Classification (`classifyNutrientLevel`):** Uses FDA 2,000 kcal Daily Value guidelines strictly for nutrients that have official Daily Values ($\le 5\%$ DV = *Low*, $6\%\text{–}19\%$ = *Moderate*, $\ge 20\%$ = *High*), never inventing thresholds for total sugar.
- **Hidden Sugar Detector (`detectHiddenSugars`):** Scans ingredient strings and sugar fields across 22 named added sweeteners (sucrose, HFCS, invert sugar, honey, molasses, malt syrup) and 16 culinary sources (ketchup, sweet chutney, glazes) to separate *Confirmed Added Sugar*, *Potential Culinary Sugar Source*, *Naturally Occurring Sugars Only*, and *Unknown*.

### Module C: Alternatives, Budget Optimization, Waiter Card & Diet Planner (`js/comparison.js`, `js/budget.js`, `js/dietplanner.js`)
- **K-Nearest Neighbours Alternatives (`findKnnAlternatives`):** Uses 7 normalized nutrient dimensions plus category and cuisine affinity, prioritizing available menu items first while offering healthier alternatives.
- **Smart Budget Combinations (`buildSmartBudgetCombinations`):** Computes *Best Dietary Match*, *Most Affordable*, and *Balanced Value* combos using only real known PKR prices, including optional tax and service charges, and explains exact PKR shortfalls when a budget is too low.
- **English & Urdu Waiter Card (`renderWaiterCardHTML`):** Produces an editable/downloadable bilingual card displaying guest allergies and preparation notes in LTR English and proper RTL Urdu.
- **7-Day Weekly Planner (`buildBalancedDayPlan`):** Fills Monday–Sunday (`Breakfast`, `Morning snack`, `Lunch`, `Evening snack`, `Dinner`), enforces vegetarian/vegan/allergy/dislike filters, encourages meal variety across the week, generates an aggregated grocery ingredient list, and supports one-click `Mark as Eaten` or `Track Response`.

### Module D: "What Should I Do Now?", Post-Meal Learning & My Health Companion (`js/whatnow.js`, `js/mealresponse.js`, `js/medications.js`, `js/healthtracker.js`)
- **Safety-First Triage (`evaluateClinicalSafetyTriage`):** Checks warning symptoms (`chest pain`, `stroke signs`, `severe confusion`, `DKA signs`) and extreme readings (`< 54` or `>= 300 mg/dL`, `>= 180/120 mmHg`) FIRST and explicitly prohibits delaying emergency care behind countdown timers or activity checks.
- **Editable Medication Schedules & Immutable Logs (`medications.js`):** Users can add, edit, or delete schedules (including strength, tablet count, insulin type/units, AM/PM/bedtime doses, and verbatim correction plans). Editing a prescription never mutates historical `medDoseLogs` snapshots (`medNameSnapshot`, `doseTaken`), and duplicate `taken` entries per date/slot are blocked.
- **Persistent Post-Meal Countdown & KNN Historical Analysis (`mealresponse.js`, `whatnow.js`):** Computes remaining check time from saved `mealStartMs` + `targetCheckMs` timestamps (surviving page reloads), plus a `15-second` Demo-only accelerated timer for live viva walkthroughs. After recording a follow-up reading, **KNN (`k = 3`)** retrieves the user's most similar historical meals across macros, portions, baseline glucose, interval, and activity days, reporting historical averages and uncertainty (`±SD`) without ever predicting future glucose or altering prescribed doses.

---

## 3. Clinical Safety, Ethics & Privacy Boundaries

1. **Zero Medication / Dosing Calculations:** The software never recommends extra insulin units, additional tablets, dose adjustments, or exercise duration to "correct" high glucose or high blood pressure.
2. **Honest Missing-Data Representation:** Missing values remain `null` and display as `"Unavailable"`.
3. **Educational Provenance:** The `256` foods in `data/foods.json` distinguish `39` direct published standard records (USDA FoodData Central / Pakistan Food Composition Table) from `205` recipe/culinary estimates and `12` partial/unknown records.
4. **Device-Only Privacy (`js/storage.js`):** No external backend, no database server, and no analytics tracker receives health records. Persistence happens only in browser `localStorage` with explicit user consent, and Fictional Demo Data (`Tariq (Demo)`) stays completely isolated in session memory.
