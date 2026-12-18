/**
 * MediMenu AI — Phase 1 Unit & Integrity Smoke Tests (tests/smoke.test.mjs)
 * Run with: node tests/smoke.test.mjs
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();

// 1. Verify foods.json schema & no-missing-as-zero rule
const foodsJson = JSON.parse(fs.readFileSync(path.join(root, 'data', 'foods.json'), 'utf8'));
assert.ok(Array.isArray(foodsJson.foods) && foodsJson.foods.length >= 6, 'foods.json must contain dishes');

const requiredFields = [
  'calories', 'carbohydrates', 'protein', 'dietaryFibre',
  'totalSugar', 'addedSugar', 'totalFat', 'saturatedFat',
  'transFat', 'sodium', 'cholesterol', 'potassium', 'calcium', 'iron'
];

let hasExplicitNull = false;
for (const food of foodsJson.foods) {
  assert.ok(food.id && food.name && food.servingSize && food.nutritionSource && food.dataConfidence);
  for (const field of requiredFields) {
    assert.ok(Object.prototype.hasOwnProperty.call(food.nutrients, field), `${food.id} missing ${field}`);
    if (food.nutrients[field] === null) hasExplicitNull = true;
  }
}
assert.ok(hasExplicitNull, 'Database must explicitly represent unavailable nutrients as null rather than 0');

// 2. Verify all required project files exist
const requiredFiles = [
  'index.html',
  'PROJECT_PLAN.md',
  'README.md',
  '.gitignore',
  'assets/logo.svg',
  'css/style.css',
  'css/dashboard.css',
  'css/responsive.css',
  'css/dark-mode.css',
  'js/app.js',
  'js/navigation.js',
  'js/profile.js',
  'js/dashboard.js',
  'js/scanner.js',
  'js/nutrition.js',
  'js/ranking.js',
  'js/comparison.js',
  'js/dietplanner.js',
  'js/healthtracker.js',
  'js/storage.js',
  'js/utils.js'
];

for (const rel of requiredFiles) {
  assert.ok(fs.existsSync(path.join(root, rel)), `Missing required file: ${rel}`);
}

console.log(`PASS: Verified ${foodsJson.foods.length} dishes and all ${requiredFiles.length} core Phase 1 files.`);
