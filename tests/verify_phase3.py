import json
import os
import re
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
    'js/sugardetector.js',
    'js/budget.js',
    'js/labelscanner.js',
    'js/diary.js',
    'js/nutrition.js',
    'js/ranking.js',
    'js/comparison.js',
    'js/dietplanner.js',
    'js/healthtracker.js',
    'js/analytics.js',
    'js/reminders.js',
    'js/pdfreport.js',
    'js/storage.js',
    'js/utils.js',
    'data/foods.json',
    'assets/logo.svg',
    'assets/images/sample-menu.svg',
    'assets/images/sample-label.svg',
    'tests/unit_tests.html',
    'PROJECT_PLAN.md',
    'README.md',
]

EXPECTED_NAV_IDS = [
    'dashboard', 'scanner', 'label-scanner', 'comparison', 'basket',
    'diary', 'planner', 'companion', 'analytics', 'reminders', 'saved', 'profile-settings'
]

def main():
    missing = [f for f in REQUIRED_FILES if not os.path.exists(os.path.join(ROOT, f))]
    if missing:
        print('FAIL: Missing Phase 3 files:', missing)
        sys.exit(1)

    with open(os.path.join(ROOT, 'js/navigation.js'), encoding='utf-8') as nf:
        nav_src = nf.read()
    nav_ids = re.findall(r"\{\s*id:\s*'([^']+)'", nav_src.split('MOBILE_NAV_ITEMS')[0])
    if nav_ids != EXPECTED_NAV_IDS:
        print('FAIL: Navigation order mismatch:', nav_ids, 'expected:', EXPECTED_NAV_IDS)
        sys.exit(1)

    with open(os.path.join(ROOT, 'data/foods.json'), encoding='utf-8') as f:
        foods = json.load(f).get('foods', [])
    if len(foods) < 100:
        print('FAIL: Expected >= 100 foods in database.')
        sys.exit(1)

    print(f'PASS: All {len(REQUIRED_FILES)} Phase 3 files verified, 12 sidebar routes exact, {len(foods)} foods intact.')

if __name__ == '__main__':
    main()
