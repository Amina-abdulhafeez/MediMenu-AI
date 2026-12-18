import json
import os
import re
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))

PHASE4_FILES = [
    'js/medications.js',
    'js/mealresponse.js',
    'js/dashboard.js',
    'js/healthtracker.js',
    'js/storage.js',
    'js/utils.js',
    'css/dashboard.css',
    'css/dark-mode.css',
    'data/foods.json',
    'tests/unit_tests.html'
]

def main():
    missing = [f for f in PHASE4_FILES if not os.path.exists(os.path.join(ROOT, f))]
    if missing:
        print('FAIL: Missing Phase 4 files:', missing)
        sys.exit(1)

    with open(os.path.join(ROOT, 'data/foods.json'), encoding='utf-8') as f:
        foods = json.load(f).get('foods', [])

    pub = [x for x in foods if x.get('nutritionType') == 'published']
    est = [x for x in foods if x.get('nutritionType') == 'estimated']
    unk = [x for x in foods if x.get('nutritionType') == 'unknown']

    for x in pub:
        src = x.get('nutritionSource', '')
        if any(k in src for k in ['+', 'Composite', 'Model', 'Estimate', 'Reference', 'Standard']):
            print(f'FAIL: Composite/model dish "{x["id"]}" tagged published: {src}')
            sys.exit(1)

    for rel in ['js/scanner.js', 'js/labelscanner.js']:
        txt = open(os.path.join(ROOT, rel), encoding='utf-8').read()
        # Strip JS comments and window.Tesseract API invocations before checking user-facing UI strings
        stripped = re.sub(r'/\*[\s\S]*?\*/', '', txt)
        stripped = stripped.replace('window.Tesseract', '')
        if re.search(r'tesseract\.js|tf-idf|levenshtein', stripped, re.I):
            print(f'FAIL: Technical jargon remaining in patient UI of {rel}')
            sys.exit(1)

    dark_css = open(os.path.join(ROOT, 'css/dark-mode.css'), encoding='utf-8').read()
    if '.hero-eyebrow' not in dark_css:
        print('FAIL: Missing .hero-eyebrow dark-mode contrast override')
        sys.exit(1)

    dash_js = open(os.path.join(ROOT, 'js/dashboard.js'), encoding='utf-8').read()
    if 'basketItems.forEach' in dash_js:
        print('FAIL: Dashboard still mixes Meal Basket items into Daily Nutrition Overview')
        sys.exit(1)

    print(f'PASS: Phase 4 static & provenance checks succeeded! Foods={len(foods)} (Published={len(pub)}, Estimated={len(est)}, Unknown={len(unk)})')

if __name__ == '__main__':
    main()
