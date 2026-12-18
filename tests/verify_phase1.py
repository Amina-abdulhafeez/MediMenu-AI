"""
MediMenu AI — Phase 1 Integrity & Schema Verification (tests/verify_phase1.py)
Run with: python tests/verify_phase1.py
"""

import json
import os
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

required_files = [
    "index.html",
    "PROJECT_PLAN.md",
    "README.md",
    ".gitignore",
    "assets/logo.svg",
    "assets/icons/icons.svg",
    "assets/images/hero-bowl.svg",
    "assets/images/scanner-platter.svg",
    "assets/images/dish-daal-roti.svg",
    "assets/images/dish-grilled-chicken.svg",
    "assets/images/dish-salmon-salad.svg",
    "assets/images/dish-biryani.svg",
    "css/style.css",
    "css/dashboard.css",
    "css/responsive.css",
    "css/dark-mode.css",
    "js/app.js",
    "js/navigation.js",
    "js/profile.js",
    "js/dashboard.js",
    "js/scanner.js",
    "js/nutrition.js",
    "js/ranking.js",
    "js/comparison.js",
    "js/dietplanner.js",
    "js/healthtracker.js",
    "js/storage.js",
    "js/utils.js",
    "data/foods.json",
]

for rel in required_files:
    full = os.path.join(ROOT, rel)
    assert os.path.exists(full), f"Missing required file: {rel}"
    if rel.endswith(".svg"):
        ET.parse(full)

with open(os.path.join(ROOT, "data/foods.json"), "r", encoding="utf-8") as f:
    db = json.load(f)

foods = db.get("foods", [])
assert len(foods) >= 6, "Expected at least 6 dishes in foods.json"

required_nutrients = [
    "calories", "carbohydrates", "protein", "dietaryFibre",
    "totalSugar", "addedSugar", "totalFat", "saturatedFat",
    "transFat", "sodium", "cholesterol", "potassium", "calcium", "iron"
]

saw_null = False
for dish in foods:
    assert dish.get("servingSize"), f"{dish.get('id')} missing servingSize"
    assert dish.get("nutritionSource"), f"{dish.get('id')} missing nutritionSource"
    assert dish.get("dataConfidence"), f"{dish.get('id')} missing dataConfidence"
    img_path = os.path.join(ROOT, dish.get("image", ""))
    assert os.path.exists(img_path), f"Missing image for {dish.get('id')}: {dish.get('image')}"
    nutrients = dish.get("nutrients", {})
    for field in required_nutrients:
        assert field in nutrients, f"{dish.get('id')} missing nutrient {field}"
        if nutrients[field] is None:
            saw_null = True

assert saw_null, "Database must explicitly use null for unavailable nutrients"
print(f"PASS: All {len(required_files)} files and {len(foods)} food entries verified.")
