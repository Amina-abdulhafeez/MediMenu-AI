import json
import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))

REQUIRED_FILES = [
    'index.html',
    'css/style.css',
    'css/dashboard.css',
    'css/responsive.css',
    'css/dark-mode.css',
    'js/app.js',
    'js/navigation.js',
    'js/profile.js',
    'js/dashboard.js',
    'js/scanner.js',
    'js/matching.js',
    'js/nutrition.js',
    'js/ranking.js',
    'js/comparison.js',
    'js/dietplanner.js',
    'js/healthtracker.js',
    'js/storage.js',
    'js/utils.js',
    'data/foods.json',
    'assets/logo.svg',
    'assets/images/sample-menu.svg',
    'assets/images/cat-fastfood.svg',
    'assets/images/cat-chinese.svg',
    'assets/images/cat-breakfast.svg',
    'assets/images/cat-beverage.svg',
    'assets/images/cat-dessert.svg',
    'tests/unit_tests.html',
    'PROJECT_PLAN.md',
    'README.md',
]

NUTRIENT_KEYS = {
    'calories', 'carbohydrates', 'protein', 'dietaryFibre', 'totalSugar',
    'addedSugar', 'totalFat', 'saturatedFat', 'transFat', 'sodium',
    'cholesterol', 'potassium', 'calcium', 'iron'
}

def main():
    missing_files = [f for f in REQUIRED_FILES if not os.path.exists(os.path.join(ROOT, f))]
    if missing_files:
        print('FAIL: Missing required files:', missing_files)
        sys.exit(1)

    with open(os.path.join(ROOT, 'data/foods.json'), encoding='utf-8') as f:
        data = json.load(f)

    foods = data.get('foods', [])
    if len(foods) < 100:
        print(f'FAIL: Expected >= 100 foods, found {len(foods)}')
        sys.exit(1)

    ids = set()
    null_count = 0
    for item in foods:
        fid = item.get('id')
        if not fid or fid in ids:
            print('FAIL: Duplicate or empty ID:', fid)
            sys.exit(1)
        ids.add(fid)

        for req in ('name', 'aliases', 'cuisine', 'category', 'ingredients', 'cookingMethod', 'servingSize', 'nutrients', 'allergens', 'suggestedModifications', 'nutritionSource', 'dataConfidence', 'nutritionType'):
            if req not in item:
                print(f'FAIL: {fid} missing field {req}')
                sys.exit(1)

        if set(item['nutrients'].keys()) != NUTRIENT_KEYS:
            print(f'FAIL: {fid} invalid nutrient keys')
            sys.exit(1)

        for v in item['nutrients'].values():
            if v is None:
                null_count += 1

        img_path = os.path.join(ROOT, item.get('image', ''))
        if not os.path.exists(img_path):
            print(f'FAIL: Missing image asset {img_path} for {fid}')
            sys.exit(1)

    if null_count == 0:
        print('FAIL: Expected explicit null values for unavailable restaurant nutrients.')
        sys.exit(1)

    pub_count = sum(1 for x in foods if x['nutritionType'] == 'published')
    est_count = sum(1 for x in foods if x['nutritionType'] == 'estimated')
    unk_count = sum(1 for x in foods if x['nutritionType'] == 'unknown')

    print(f'PASS: {len(REQUIRED_FILES)} files present, {len(foods)} unique foods validated '
          f'(published={pub_count}, estimated={est_count}, unknown={unk_count}, null_nutrient_fields={null_count}).')

if __name__ == '__main__':
    main()
