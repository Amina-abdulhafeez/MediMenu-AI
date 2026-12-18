# MediMenu AI — 30 University Viva Questions & Source-Grounded Answers

### Section A: Problem Statement & System Design

**Q1. What core problem does MediMenu AI solve?**  
Restaurants rarely display calories, carbohydrates, added sugars, saturated fats, or sodium on menus, making dining difficult for diabetic and cardiac patients. MediMenu AI scans restaurant menus and packaged labels in the browser, identifies dishes against a 256-food nutrition database, ranks foods by health profile, and tracks daily meals, glucose/BP patterns, and verbatim clinician care plans locally without a paid server.

**Q2. Why did you choose a zero-backend, browser-only ES6 architecture?**  
Because personal health data (glucose readings, blood pressure, prescriptions) is sensitive, keeping all processing inside client-side ES6 modules and consent-gated `localStorage` eliminates server data leaks, avoids hosting costs, works seamlessly on GitHub Pages, and guarantees zero API-key dependencies.

**Q3. How does MediMenu AI handle routing without a server framework like React Router?**  
In `js/navigation.js`, `parseHashRoute()` and `navigateTo()` map `#/` hash routes (e.g., `#/dashboard`, `#/scanner`, `#/companion`) across 12 workspace views while keeping standard page fragment anchors like `#features` and `#how-it-works` working on the Landing Page.

**Q4. How is patient data protected in Demo Mode versus a Real Profile?**  
In `js/storage.js`, Demo Mode (`enterDemoMode()`) loads fictional seed data (`Tariq (Demo)`) exclusively into in-memory `sessionStore` (`isDemoMode = true`), never writing to `localStorage`. Real profiles only persist via `writePersisted()` if `hasStorageConsent()` is explicitly `true`, and `deleteAllPersonalData()` wipes all health keys on request.

**Q5. How is the codebase structured for maintainability?**  
Modular ES6 JavaScript files isolate responsibilities cleanly: UI views (`dashboard.js`, `whatnow.js`, `scanner.js`, `labelscanner.js`, `diary.js`, `dietplanner.js`, `analytics.js`, `reminders.js`), AI/math engines (`matching.js`, `ranking.js`, `sugardetector.js`, `budget.js`, `mealresponse.js`, `nutrition.js`), persistence (`storage.js`, `medications.js`), and report generation (`pdfreport.js`).

---

### Section B: Browser OCR & NLP Dish Matching

**Q6. How does MediMenu AI extract text from menu photos without a paid cloud OCR API?**  
It uses **Canvas preprocessing** (`preprocessImageForOcr` in `js/scanner.js`) followed by **Tesseract.js v5** (`window.Tesseract.recognize(processedUrl, 'eng')`) executing LSTM-based Optical Character Recognition locally inside the browser.

**Q7. Why do we preprocess images before running OCR, and what math is used?**  
Camera photos have glare, low contrast, and extreme dimensions. `preprocessImageForOcr` normalizes dimensions (`<= 1600px`), converts RGB to perceptual luminance $Y = 0.299R + 0.587G + 0.114B$, stretches contrast by $Y' = 1.28(Y - 128) + 128$, and optionally applies binary thresholding ($Y' > 145 \rightarrow 255$).

**Q8. How does `parseMenuText` in `js/matching.js` separate dish names from Pakistani PKR prices and menu noise?**  
Regular expressions extract currencies like `Rs. 450`, `PKR 1,850`, `450/-`, and trailing numbers after dotted leaders (`......`), while `HEADER_OR_NOISE_PATTERNS` and `PURE_CATEGORY_HEADINGS` filter out restaurant names, addresses, phone numbers, and headers like `"MENU Men"` or `"Price List"`.

**Q9. Why do you combine TF-IDF Cosine Similarity with Levenshtein Distance in `matchDishQuery`?**  
TF-IDF cosine similarity (over word unigrams and padded character 3-grams) captures multi-word token importance across the 256-food index, while Levenshtein dynamic-programming edit distance handles spelling typos (`"Chiken Karahi"` -> `"Chicken Karahi"`). Combining them with abbreviation expansion (`ABBREVIATION_MAP`: `chkn -> chicken`, `brgr -> burger`) yields accurate matching (`matched >= 72%`, `confirm 45–71%`, `unknown < 45%`).

**Q10. How do you prevent dangerous dish confusion such as matching "Fried Chicken" to "Grilled Chicken"?**  
`matchDishQuery` applies `CRITICAL_CONTRAST_PAIRS` (including `fried/grilled`, `diet/regular`, `unsweetened/sweetened`, `salted/sweet`, `chicken/beef`). Any query-document conflict receives a `-0.38` score penalty, ensuring nutritionally different cooking methods never falsely auto-match.

---

### Section C: Nutrition Science, Ranking & Alternatives

**Q11. Why does `data/foods.json` store unknown nutrients as `null` instead of `0`?**  
Treating an unmeasured nutrient (like restaurant trans fat or unverified added sugar) as `0` falsely implies the nutrient is absent—which is hazardous for cardiac and diabetic patients. Every missing field stays `null` and renders explicitly as `"Unavailable"`.

**Q12. How do you prevent dishes with missing nutrition data from ranking first?**  
In `scoreFoodForProfile` (`js/ranking.js`), each missing core nutrient deducts `5.5` points (up to `36`), dishes missing 2–4 core nutrients are capped at `<= 68`, and dishes with `>= 5` missing core nutrients or `"unknown"` provenance are strictly capped at `<= 38 / 100`.

**Q13. How does the ranking engine weight nutrients differently for Diabetes vs. Heart Disease vs. General Wellness?**  
- **Diabetes:** Carbs (`0.36`), Added Sugar (`0.26`), Fibre (`0.22`), Protein Balance (`0.16`).  
- **Heart Disease:** Sodium (`0.34`), Saturated Fat (`0.28`), Fibre & Potassium (`0.14`), Trans Fat (`0.12`), Cooking Method (`0.12`).  
- **Both Conditions:** Balanced combination (`0.24` Na, `0.22` Carbs, `0.18` Sat Fat, `0.14` Added Sugar, `0.12` Fibre, `0.05` Trans Fat, `0.05` Cooking Method).  
- **General Wellness:** Balanced protein (`0.22`), fibre (`0.22`), added sugar (`0.18`), saturated fat (`0.14`), calories (`0.12`), and cooking method (`0.12`) without disease alerts.

**Q14. How do you audit published vs. estimated nutritional data?**  
In `data/foods.json`, only `39` single-food/standard records directly from USDA FoodData Central or the Food Composition Table for Pakistan are tagged `"published"`. All `205` culinary combinations and restaurant portion models are tagged `"estimated"`, and `12` incomplete items are `"unknown"`.

**Q15. How are High, Moderate, and Low nutrient indicators determined?**  
`classifyNutrientLevel` (`js/nutrition.js`) uses FDA 2,000 kcal Daily Value guidelines strictly for nutrients with established Daily Values: `<= 5% DV` = Low, `6%–19% DV` = Moderate, and `>= 20% DV` = High. Total Sugar intentionally omits an FDA `%DV` label because no universal `%DV` exists for total sugar.

**Q16. How does the K-Nearest Neighbours (`findKnnAlternatives`) algorithm recommend swaps?**  
It min-max normalizes 7 shared nutritional dimensions (`calories`, `carbohydrates`, `protein`, `dietaryFibre`, `sodium`, `saturatedFat`, `addedSugar`), computes weighted Euclidean distance over non-null features, adds category/cuisine similarity, gives an on-menu preference bonus (`-0.18`), and filters out allergens or diet mismatches.

**Q17. How does the Hidden Sugar Detector (`detectHiddenSugars`) avoid false positives?**  
It checks normalized ingredient lists against 22 named sweeteners (`HFCS`, `sucrose`, `invert syrup`, `cane sugar`, etc.) and 16 culinary sugar sources (`ketchup`, `sweet chutney`, `glazes`), guards against negation phrases (`"no added sugar"`, `"unsweetened"`), and classifies output honestly into *Confirmed Added Sugar*, *Potential Culinary Sugar Source*, *Naturally Occurring Sugars Only*, or *Unknown*.

**Q18. How does the Nutrition Label Scanner distinguish Per Serving vs. Per 100g vs. `% Daily Value`?**  
In `js/labelscanner.js`, `extractMeasurementFromTail` first strips `%` Daily Value tokens (`\d+%`) so percentages are never confused with grams/milligrams, supports dual-column Per Serving / Per 100g extraction, converts units (`kJ -> kcal`, `mcg -> mg`), and guards against OCR `"g" -> "9"` trailing digit confusion.

---

### Section D: Group Dining, Budgeting, Planning & Localization

**Q19. How does Family Dining Mode detect conflicts and prevent unsafe assumptions?**  
`analyzeFamilyDining` (`js/scanner.js`) evaluates every menu dish individually against each family member's health focus, diet type, dislikes, and allergies. Dishes with zero issues appear in `Shared-Compatible Dishes`, conflicts are flagged per member, and incomplete recipes trigger an explicit warning that cross-contact cannot be guaranteed without staff confirmation.

**Q20. How does the Smart Budget Planner generate up to 3 combinations?**  
`buildSmartBudgetCombinations` (`js/budget.js`) uses only confirmed PKR dish prices (plus user-configured tax and service charge percentages) to construct *Best Dietary Match*, *Most Affordable*, and *Balanced Value*. If the budget is insufficient, it calculates exact PKR shortfall instead of hiding excess cost or inventing prices.

**Q21. How does Optimize My Meal (`optimizeMealBasket`) improve a basket?**  
For each basket dish, `optimizeMealBasket` (`js/comparison.js`) searches KNN alternatives that score at least `+10` heuristic points higher within budget; if no better swap fits, it recommends halving (`0.5x`) high-sodium/high-carb portions and shows a side-by-side Before/After nutrient & PKR table.

**Q22. How did you handle RTL Urdu rendering in the Waiter Card?**  
In `css/dashboard.css` (`.urdu-rtl`), `direction: rtl; text-align: right;` wraps the Urdu instructions inside `renderWaiterCardHTML`, and `js/comparison.js` maps allergies to Urdu equivalents while preserving LTR English instructions side-by-side for staff clarity.

**Q23. Why does Daily Nutrition Overview ignore items sitting inside My Meal Basket?**  
Because putting dishes in a planning basket does not mean the patient ate them. During our Phase 4 audit, we strictly decoupled `Meal Diary` (actually consumed meals, used for Dashboard Nutrition Overview) from `My Meal Basket` (planned/candidate orders).

---

### Section E: Phase 4 & Phase 5 Health Companion & "What Should I Do Now?"

**Q24. How does the two-hour post-meal countdown stay accurate after refreshing the browser?**  
Instead of storing an ephemeral JavaScript counter variable, `js/mealresponse.js` persists exact epoch timestamps (`mealStartMs` and `targetCheckMs`) via `savePostMealTimers()`. On every load and 1-second tick (`computeCountdownState`), remaining time is recomputed directly from `targetCheckMs - Date.now()`.

**Q25. How do editable medication records keep historical accuracy?**  
When `recordMedicationEvent` (`js/medications.js`) logs a dose, it writes immutable `medNameSnapshot` and `doseTaken` strings into `medDoseLogs`. Editing a prescription later via `saveOrUpdateMedicationSchedule` updates the active schedule (`revisionCount += 1`) without mutating historical log snapshots, while blocking duplicate `taken` taps on the same `(medicationId, date, timeSlot)`.

**Q26. What does Personalized AI Learning (`analyzeComprehensiveGlucosePatterns` & `findComparableHistoricalMeals`) compute, and why does it never predict future glucose?**  
It runs weighted 8-feature Euclidean KNN over `[carbs, fibre, protein, fat, portion, beforeMgDl, intervalMinutes, hasActivity]` and computes paired historical statistics (larger vs. smaller change meals, portion patterns, activity-day averages, and SD $\sigma$). Because stress, sleep, illness, and medication absorption vary, medical ethics forbid predicting a future glucose number from food alone; we report past observations and uncertainty honestly.

**Q27. How does `"What Should I Do Now?"` ensure clinical safety?**  
`evaluateClinicalSafetyTriage` (`js/whatnow.js`) runs first on every check-in. If dangerous symptoms (chest pain, shortness of breath, stroke signs, severe confusion, DKA signs) or critical readings (`< 54` or `>= 300 mg/dL`, `BP >= 180/120 mmHg`) are present, it elevates an urgent CDC/ADA/AHA emergency card, hides routine timers, and explicitly instructs users **never to delay urgent medical care** waiting on a countdown timer.

**Q28. Does MediMenu AI ever calculate insulin doses or tell patients to alter tablets?**  
**No.** Both MediMenu AI and `"What Should I Do Now?"` strictly forbid independent insulin, tablet, or corrective exercise calculations. Patients save their doctor's existing instructions and correction plan **verbatim** (`verbatimCarePlan`), and the app displays those words untouched.

**Q29. How are PDF Health Reports generated locally?**  
`js/pdfreport.js` uses **jsPDF v2** cleanly inside the browser to draw vector branding, selected profile details, date-filtered glucose/BP/weight/medication/activity tables, Meal Diary summaries, post-meal observations, embedded Chart.js canvases, and the educational medical disclaimer with automatic pagination.

**Q30. How did you verify GitHub Pages compatibility?**  
Every asset, stylesheet, ES6 module, SVG food image, and JSON fetch uses lowercase relative paths (`assets/...`, `data/foods.json`, `./js/...`) verified by automated Python script `audit_deployment.py` (`0` hardcoded localhost URLs, `0` case mismatches), works on a static file server (`http.server`), and uses zero server-side dependencies.
