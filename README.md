# MediMenu AI

> [!TIP]
> **[🚀 Open the live MediMenu AI website →](https://amina-abdulhafeez.github.io/MediMenu-AI/)**
>
> [amina-abdulhafeez.github.io/MediMenu-AI/](https://amina-abdulhafeez.github.io/MediMenu-AI/)  
> Choose **Watch Live Demo** for a guided tour in English or Urdu.

[GitHub repository](https://github.com/Amina-abdulhafeez/MediMenu-AI) · [Project report (PDF)](MediMenu-AI-Report.pdf)

**Scan Smart. Eat Better. Live Healthier.**

**Project Title:** AI-Powered Restaurant Menu Analysis, Personalized Food Ranking and Health Management System for Diabetic, Cardiac & General Wellness Users

| Project details | |
| --- | --- |
| **Student** | Amina Abdul Hafeez |
| **SAP ID** | 70175294 |
| **Course** | Introduction to Artificial Intelligence |
| **Instructor** | Sir Awais Qureshi |

---

## 1. Project Introduction

**MediMenu AI** is a zero-cost, browser-based artificial intelligence and nutrition intelligence platform designed as an Artificial Intelligence semester project. It helps individuals living with diabetes, cardiovascular disease, both conditions, or general wellness goals analyze restaurant menus and packaged food labels, compare meals transparently, track post-meal glucose and blood pressure patterns, and manage daily nutrition privately on their own device.

---

## 2. Problem Statement

People managing diabetes and heart disease regularly encounter difficulty making informed meal decisions outside the home:
1. Most Pakistani and international restaurant menus display dish names and prices without calories, carbohydrates, added sugars, saturated fats, or sodium counts.
2. Hidden sweeteners (sucrose, corn syrup, honey, invert syrup, sweetened chutneys, glazes) and high-sodium sauces are easily overlooked in composite restaurant dishes.
3. Packaged nutrition facts vary between *per serving*, *per 100g*, and *% Daily Value*, making quick comparisons error-prone.
4. Recording how different meals and portion sizes relate to post-meal glucose or blood pressure without uploading sensitive health data to third-party servers is challenging.

---

## 3. Proposed Solution

MediMenu AI runs **100% client-side in any modern web browser** using HTML5, Modern CSS3, Vanilla ES6 modules, and free browser-based libraries with full static hosting and GitHub Pages compatibility (including subdirectory deployments such as `/MediMenu-AI/`):
- **Client-Side Computer Vision & OCR:** Captures or uploads restaurant menus and nutrition labels, enhances clarity locally on an HTML5 `<canvas>`, and extracts text and PKR pricing via **Tesseract.js**.
- **Hybrid NLP Dish Matching:** Resolves misspellings, abbreviations (e.g., `Chkn Biryani` -> `Chicken Biryani`), and cooking-method differences against a **256-dish** database (`data/foods.json`).
- **Transparent Health Ranking & Explanations:** Computes normalized condition-weighted heuristic scores while penalizing incomplete nutrition records rather than replacing missing `null` fields with zero.
- **Health Companion & Pattern Analysis:** Connects scanned menus directly to a Meal Diary, `"I Just Ate"` post-meal two-hour monitoring countdowns, editable medication schedules, and KNN historical meal-response analysis.

---

## 4. Implemented Features

### Experience, Accessibility & Guided Tour
- **12-Second Continuous Cinematic Landing Stage & Motion System ([hero3d.js](js/hero3d.js), [motion.js](js/motion.js)):** Layered photographic `.webp` dishes and ingredients, animated laser scan overlay, self-drawing SVG nutrition connectors, particle FX, GSAP scroll storytelling, magnetic buttons, animated dish flight to basket, and `prefers-reduced-motion` support.
- **Interactive Guided Demo Tour in English & Pakistani Urdu ([voicetour.js](js/voicetour.js)):** Non-intrusive 1.5s landing invitation (`Start Guided Demo` / `Explore Myself`), session-remembered dismissal, language picker (`English` Web Speech / `اردو` pre-recorded neural Pakistani Urdu `ur-PK-UzmaNeural` MP3 tracks in `assets/audio/urdu/` with RTL Urdu subtitles), **Test Voice**, **Voice Speed (`0.85x–1.25x`)**, **Volume**, and **Replay Step** controls.
- **Light & Dark Themes ([dark-mode.css](css/dark-mode.css)):** Responsive desktop navigation + mobile bottom navigation cleanly tested at `375px` to `1366px+`.

### Nutrition & Menu Intelligence
1. **4-Step Patient Health Profile ([profile.js](js/profile.js)):** Supports *Diabetes*, *Heart Disease*, *Both Conditions*, and *General Wellness*, with optional clinician targets, dietary restrictions, cuisines, dislikes, allergies, and consent-gated `localStorage`.
2. **AI Restaurant Menu Scanner + Family Dining ([scanner.js](js/scanner.js)):** Camera capture, gallery upload, drag-and-drop, manual dish entry, OCR editing, individual ranking, and multi-member family compatibility/conflict views.
3. **Smart Budget Planner ([budget.js](js/budget.js)):** Optional PKR dining cap generating *Best Dietary Match*, *Most Affordable*, and *Balanced Value* meal combinations using extracted menu prices.
4. **Clickable 14-Nutrient Analysis & Portion Calculator ([ranking.js](js/ranking.js), [nutrition.js](js/nutrition.js)):** FDA Daily Value High/Moderate/Low indicators (applied only where established DVs exist), provenance badges, `0.5x`–`2x` interactive portion multipliers, and KNN smarter menu alternatives.
5. **Hidden Sugar NLP Detector ([sugardetector.js](js/sugardetector.js)):** Flags named added sugars and culinary sugar sauces/marinades across dishes, labels, comparisons, and baskets.
6. **Nutrition Label Scanner ([labelscanner.js](js/labelscanner.js)):** Separates per-serving, per-100g, and `%DV` data from packaged labels with whole-package calculations and product saving.
7. **Food Comparison Face-Off, Meal Basket Optimizer & Waiter Card ([comparison.js](js/comparison.js)):** Interactive VS comparison, KNN basket swap optimizer with estimated savings & confirmation before replacing dishes, and English + RTL Urdu dietary Waiter Card.
8. **Meal Diary & 7-Day Personalized Diet Planner ([diary.js](js/diary.js), [dietplanner.js](js/dietplanner.js)):** Chronological timeline with time-of-day indicators (`Sunrise` / `Daylight` / `Sunset` / `Moonlight`), macro progress rings, weekly meal generation, and grouped grocery list export.

### Health Companion & Analytics
9. **"What Should I Do Now?" & "I Just Ate" ([whatnow.js](js/whatnow.js), [mealresponse.js](js/mealresponse.js)):** Urgent symptom triage screeners, 8 actionable support cards, timestamp-persisted 2-hour post-meal countdowns, and paired observed before/after glucose records.
10. **Editable Medication & Insulin Schedules ([medications.js](js/medications.js), [healthtracker.js](js/healthtracker.js)):** Multi-medication tracking preserving immutable historical dose snapshots, morning/evening blood pressure tracking with 1-minute rest timer, and physical activity session timer.
11. **13-Chart Health Analytics, Reminders & PDF Reports ([analytics.js](js/analytics.js), [reminders.js](js/reminders.js), [pdfreport.js](js/pdfreport.js)):** Chart.js history visualizations across date windows, in-app reminders, and downloadable custom `jsPDF` health reports.

---

## 5. AI Algorithms Actually Implemented

| Algorithm | Module | Function(s) | Input, Output & Mathematical Logic |
|---|---|---|---|
| **Canvas Image Preprocessing** | [scanner.js](js/scanner.js) | `preprocessImageForOcr` | Scales image canvas, computes perceptual luminance $Y = 0.299R + 0.587G + 0.114B$, contrast stretch $Y' = 1.28(Y - 128) + 128$, and optional binary threshold ($Y' > 145 \rightarrow 255$). |
| **Browser OCR Recognition** | [scanner.js](js/scanner.js), [labelscanner.js](js/labelscanner.js) | `Tesseract.recognize` | Runs client-side Tesseract.js (`v5.1.1`) LSTM OCR to extract menu lines, PKR prices (`Rs.`, `PKR`, `/-`), Nutrition Facts rows, and ingredients. |
| **TF-IDF + Cosine Similarity** | [matching.js](js/matching.js) | `buildTfIdfIndex`, `tfidfCosineSimilarity` | Extracts normalized word unigrams + padded character 3-grams; computes $\text{idf}(t) = \ln\!\left(\frac{1+N}{1+\text{df}(t)}\right)+1$ and cosine similarity $\frac{q \cdot d}{\|q\|\|d\|}$ against the 256-dish corpus. |
| **Levenshtein Fuzzy & Variant Guardrails** | [matching.js](js/matching.js) | `levenshteinDistance`, `matchDishQuery` | Computes dynamic-programming edit similarity $1 - \frac{d(a,b)}{\max(|a|,|b|)}$, blended as $0.40\,\text{cos} + 0.32\,\text{fuzzy} + 0.28\,\text{cov} + \Delta_{\text{method}}$ with $-0.38$ conflict penalties (*fried* vs *grilled*). |
| **Weighted Personalized Heuristic Ranker** | [ranking.js](js/ranking.js) | `scoreFoodForProfile`, `rankFoods` | Aggregates condition-weighted scores over available nutrients $\frac{\sum w_i s_i}{\sum w_i}$, subtracting $-5.5$ per missing nutrient and capping incomplete scores ($\le 38$ when $\ge 5$ core nutrients are missing). |
| **KNN Food Alternatives** | [ranking.js](js/ranking.js) | `findKnnAlternatives` | Min-max normalized 7-nutrient weighted Euclidean distance blended with category match, cuisine affinity, score improvement, and same-menu priority. |
| **Hidden Sugar NLP Detector** | [sugardetector.js](js/sugardetector.js) | `detectHiddenSugars` | Normalized pattern matching across 22 named sweeteners and 16 culinary sugar sources with explicit *sugar-free* / *unsweetened* negation guards. |
| **KNN & Statistical Post-Meal Analysis** | [mealresponse.js](js/mealresponse.js), [whatnow.js](js/whatnow.js), [healthtracker.js](js/healthtracker.js) | `findComparableHistoricalMeals`, `analyzeComprehensiveGlucosePatterns` | 8-feature weighted Euclidean KNN over `[carbs, fibre, protein, fat, portion, preGlucose, interval, activity]` plus descriptive observed mean $\mu$, standard deviation $\sigma$, and min/max deltas. |
| **Rule-Based Safety Triage** | [whatnow.js](js/whatnow.js) | `evaluateClinicalSafetyTriage` | Evaluates high-risk glucose (`<54` or `>=300 mg/dL`), hypertensive crisis (`>=180/120 mmHg`), and acute symptom flags cleanly before standard tracking guidance. |

---

## 6. Dataset Sources & Limitations

- **Curated Dataset ([data/foods.json](data/foods.json)):** `256` Pakistani, Fast Food, Chinese, Continental, Breakfast, Beverage, Salad/Fruit, and Dessert items.
- **Provenance Breakdown:**
  - **`39` Published Composition Records:** Grounded in **USDA FoodData Central** and **Food Composition Table for Pakistan (NARC/FAO)**.
  - **`205` Recipe/Composite Estimates:** Marked explicitly as `"estimated"` culinary estimates.
  - **`12` Partial / Unknown Records:** Missing nutrient values are strictly stored as `null` (`177` null fields total across the dataset) and shown as `Unavailable` — never assumed to be zero.
- **Limitations:** Standard recipe estimates vary significantly across restaurants due to cooking oil type, salt quantity, and serving size differences.

---

## 7. Technologies Used

- **Core:** HTML5, CSS3 (Grid, Flexbox, CSS Custom Properties, Dark Mode), Vanilla JavaScript (ES6 Modules)
- **Client-Side Libraries (Free CDN):** `Tesseract.js 5.1.1`, `Chart.js 4.4.3`, `jsPDF 2.5.2`, `GSAP 3.12.5` + `ScrollTrigger`
- **Voice & Media:** Web Speech API (English) + pre-recorded Pakistani Urdu narration MP3s (`ur-PK-UzmaNeural`, generated with free `edge-tts` for local static playback), optimized transparent `.webp` food photography cutouts (`17.5–146.7 KB`), custom inline SVG artwork
- **Persistence:** Browser `localStorage` & `sessionStorage` with explicit user consent and strict demo isolation

---

## 8. Installation, Running Locally & GitHub Pages Hosting

### Local Execution (No Build Step Required)
```bash
git clone <repository-url>
cd MediMenu-AI
python -m http.server 8080 --bind 127.0.0.1
```
Open **`http://127.0.0.1:8080/`** in any modern browser.

### GitHub Pages Deployment
All stylesheets, ES6 module imports, audio tracks, food images, and JSON datasets use relative paths (e.g., `css/style.css`, `data/foods.json`, `assets/audio/urdu/intro.mp3`), allowing direct deployment either at the root domain or under a repository subdirectory such as **`https://<username>.github.io/MediMenu-AI/`**:
1. Upload all contents of `MediMenu-AI-FINAL` to your GitHub repository root (with `index.html` at root).
2. Enable **Settings -> Pages -> Deploy from a branch** (`main`, `/ (root)`).

### Running Tests
- **Python Static & Dataset Integrity Audits:**
  ```bash
  python tests/verify_phase1.py
  python tests/verify_phase2.py
  python tests/verify_phase3.py
  python tests/verify_phase4.py
  ```
- **Browser ES6 Automated Unit Tests:** Open `tests/unit_tests.html` over your HTTP server (`41 / 41` automated unit assertions covering matching, ranking, %DV rules, OCR parsing, diet planning, budget combinations, medications, timers, safety triage, and KNN pattern calculations).

---

## 9. Privacy, Technical & Medical Safety Limitations

- **No Backend / Zero External Data Transmission:** All profiles, meal diary logs, readings, and uploaded photos remain inside your local browser (`localStorage` only when consented). Anyone sharing an unlocked OS/browser profile could inspect local browser storage unless cleared via **Delete All Personal Data**.
- **Educational Heuristic Only:** MediMenu AI is an academic prototype and **does not** provide medical diagnoses, guarantee allergen safety against cross-contact, predict personal post-meal glucose values, prescribe treatments, or recommend insulin/medication dose changes.
- **Browser Notification & OCR Limits:** Client-side OCR quality depends on photo focus and lighting; post-meal notifications work while the browser permits notifications on an open session.

---

## 10. Future Improvements

- Optional offline Urdu Tesseract traineddata download (`urd`) for handwritten or Urdu-script menus.
- Optional passphrase-encrypted JSON export/import archives.
- Progressive Web App (PWA) service worker caching for low-connectivity restaurant use.
