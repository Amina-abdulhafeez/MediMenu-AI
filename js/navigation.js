/**
 * MediMenu AI — 6-Destination Primary Navigation & Full Legacy Hash Route Router (js/navigation.js)
 * Retains every existing #/ route while grouping workspace views into 6 intuitive destinations:
 *   1. Home | 2. Scan | 3. My Nutrition | 4. My Health | 5. Insights | 6. Profile
 */

export const APP_NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
  { id: 'scanner', label: 'AI Menu Scanner', icon: 'scan' },
  { id: 'label-scanner', label: 'Nutrition Label Scanner', icon: 'tag' },
  { id: 'comparison', label: 'Food Comparison', icon: 'compare' },
  { id: 'basket', label: 'My Meal Basket', icon: 'basket' },
  { id: 'diary', label: 'Meal Diary', icon: 'bookOpen' },
  { id: 'planner', label: 'Diet Planner', icon: 'calendar' },
  { id: 'companion', label: 'My Health Companion', icon: 'heart' },
  { id: 'analytics', label: 'Analytics', icon: 'analytics' },
  { id: 'reminders', label: 'Reminders', icon: 'bell' },
  { id: 'saved', label: 'Saved Meals', icon: 'bookmark' },
  { id: 'profile-settings', label: 'Profile & Settings', icon: 'settings' }
];

export const MOBILE_NAV_ITEMS = [
  { id: 'dashboard', label: 'Home', icon: 'dashboard' },
  { id: 'scanner', label: 'Scan', icon: 'scan' },
  { id: 'basket', label: 'Nutrition', icon: 'utensils' },
  { id: 'companion', label: 'Health', icon: 'heart' },
  { id: 'analytics', label: 'Insights', icon: 'analytics' },
  { id: 'profile-settings', label: 'Profile', icon: 'settings' }
];

export const PRIMARY_NAV_GROUPS = [
  {
    id: 'home',
    label: 'Home',
    icon: 'dashboard',
    defaultRoute: 'dashboard',
    subRoutes: []
  },
  {
    id: 'scan',
    label: 'Scan',
    icon: 'scan',
    defaultRoute: 'scanner',
    subRoutes: [
      { id: 'scanner', label: 'Restaurant Menu Scanner', icon: 'scan' },
      { id: 'label-scanner', label: 'Nutrition Label Scanner', icon: 'tag' }
    ]
  },
  {
    id: 'nutrition',
    label: 'My Nutrition',
    icon: 'utensils',
    defaultRoute: 'basket',
    subRoutes: [
      { id: 'basket', label: 'Meal Basket', icon: 'basket' },
      { id: 'comparison', label: 'Food Comparison', icon: 'compare' },
      { id: 'diary', label: 'Meal Diary', icon: 'bookOpen' },
      { id: 'planner', label: 'Diet Planner', icon: 'calendar' },
      { id: 'saved', label: 'Saved Meals', icon: 'bookmark' }
    ]
  },
  {
    id: 'health',
    label: 'My Health',
    icon: 'heart',
    defaultRoute: 'companion',
    subRoutes: [
      { id: 'companion', label: 'Health Companion', icon: 'heart' },
      { id: 'reminders', label: 'Reminders', icon: 'bell' }
    ]
  },
  {
    id: 'insights',
    label: 'Insights',
    icon: 'analytics',
    defaultRoute: 'analytics',
    subRoutes: [
      { id: 'analytics', label: 'Analytics & Trends', icon: 'analytics' },
      { id: 'pdf-report', label: 'PDF Health Reports', icon: 'fileText', isAction: true }
    ]
  },
  {
    id: 'profile',
    label: 'Profile',
    icon: 'settings',
    defaultRoute: 'profile-settings',
    subRoutes: [
      { id: 'profile-settings', label: 'Preferences, Family & Privacy', icon: 'settings' }
    ]
  }
];

export function getPrimaryGroupForRoute(routeId) {
  const normalized = routeId === 'tracker' ? 'companion' : routeId;
  return PRIMARY_NAV_GROUPS.find((g) => (
    g.defaultRoute === normalized || g.subRoutes.some((sr) => sr.id === normalized)
  )) || PRIMARY_NAV_GROUPS[0];
}

export function initNavigation(onRouteChange) {
  window.addEventListener('hashchange', () => {
    const route = parseHashRoute();
    onRouteChange(route);
  });
}

export function parseHashRoute() {
  const h = window.location.hash || '';
  if (!h || h === '#' || !h.startsWith('#/')) return 'landing';
  const raw = h.replace(/^#\/?/, '').trim();
  if (!raw || raw === 'landing') return 'landing';
  if (raw === 'tracker') return 'companion';
  return raw;
}

export function navigateTo(routeId) {
  const normalized = routeId === 'tracker' ? 'companion' : routeId;
  const targetHash = `#/${normalized}`;
  if (window.location.hash === targetHash) {
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    window.location.hash = targetHash;
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
