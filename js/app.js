/**
 * MediMenu AI — Application Bootstrap & Global State Coordinator (js/app.js)
 */

import { renderAnalyticsView } from './analytics.js';
import {
  addToCompareList,
  renderComparisonView,
  renderMealBasketView,
  renderWaiterCardHTML
} from './comparison.js';
import { renderDashboardView } from './dashboard.js';
import { renderMealDiaryView } from './diary.js';
import { renderDietPlannerView } from './dietplanner.js';
import { renderHealthTrackerView } from './healthtracker.js';
import { renderLabelScannerView, stopLabelCamera } from './labelscanner.js';
import { checkDuePostMealTimers, computeCountdownState } from './mealresponse.js';
const { destroyHero3D, mountHero3D } = window.MediMenuHero;
import {
  animateCountUp,
  animateHeroWords,
  destroyScrollStory,
  flyToBasketEffect,
  initHowItWorksStory,
  initMagneticButtons,
  initMotionSystem,
  refreshScrollReveals
} from './motion.js';
import {
  APP_NAV_ITEMS,
  getPrimaryGroupForRoute,
  initNavigation,
  MOBILE_NAV_ITEMS,
  navigateTo,
  parseHashRoute,
  PRIMARY_NAV_GROUPS
} from './navigation.js';
import { getFoodVisualSrc, loadFoodDatabase } from './nutrition.js';
import { openPdfReportModal } from './pdfreport.js';
import { renderOnboardingView } from './profile.js';
import { buildDishCardHTML, renderDishDetailModal } from './ranking.js';
import { renderRemindersView } from './reminders.js';
import { renderScannerView, stopScannerCamera } from './scanner.js';
import { dismissLandingDemoInvitation, openInteractiveDemoIntro, scheduleLandingDemoInvitation } from './voicetour.js';
import {
  deleteAllPersonalData,
  enterDemoMode,
  exitDemoMode,
  getBasketItems,
  getIsDemoMode,
  getPostMealTimers,
  getSavedMealIds,
  getThemePreference,
  hasStorageConsent,
  loadProfile,
  resetDemoMode,
  saveBasketItems,
  saveSavedMealIds,
  setThemePreference
} from './storage.js';
import { calculateBMI, escapeHTML, formatDateLong, getGreetingByHour, iconSVG, showToast } from './utils.js';

let foodsDB = [];
let currentTheme = 'light';
let cachedLandingHTML = '';

function applyTheme(theme) {
  currentTheme = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', currentTheme);
  setThemePreference(currentTheme);

  document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
    btn.innerHTML = iconSVG(currentTheme === 'dark' ? 'sun' : 'moon', 19);
    btn.setAttribute('aria-label', currentTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
    btn.setAttribute('title', currentTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
  });

  const psThemeHint = document.getElementById('ps-theme-mode-hint');
  if (psThemeHint) {
    psThemeHint.textContent = `Currently using ${currentTheme === 'dark' ? 'Dark' : 'Light'} Mode`;
  }
}

function toggleTheme() {
  applyTheme(currentTheme === 'dark' ? 'light' : 'dark');
}

function getConditionLabel(cond) {
  if (cond === 'diabetes') return 'Diabetes Focus';
  if (cond === 'heart') return 'Heart-Health Focus';
  if (cond === 'wellness') return 'General Wellness';
  return 'Diabetes & Heart Focus';
}

function handleAddToBasket(foodId, multiplier = 1, sourceEl = null) {
  const items = [...getBasketItems()];
  const existing = items.find((i) => i.foodId === foodId && Number(i.multiplier) === Number(multiplier));
  if (existing) {
    existing.quantity = (existing.quantity || 1) + 1;
  } else {
    items.push({ foodId, multiplier, quantity: 1 });
  }
  saveBasketItems(items);
  const food = foodsDB.find((f) => f.id === foodId);
  if (sourceEl) flyToBasketEffect(sourceEl, food ? getFoodVisualSrc(food) : '');
  showToast(`Added ${food ? food.name : 'dish'} (${multiplier}x) to Meal Basket.`, 'success');
  updateBasketBadge();
}

function handleAddToCompare(foodId) {
  addToCompareList(foodId);
  const food = foodsDB.find((f) => f.id === foodId);
  showToast(`Added ${food ? food.name : 'dish'} to Comparison.`, 'success');
}

function handleToggleSave(foodId) {
  const current = [...getSavedMealIds()];
  const exists = current.includes(foodId);
  const updated = exists ? current.filter((id) => id !== foodId) : [...current, foodId];
  saveSavedMealIds(updated);
  showToast(exists ? 'Removed from Saved Meals.' : 'Saved to your meals.', exists ? 'warning' : 'success');
}

function updateBasketBadge() {
  const count = getBasketItems().length;
  ['sidebar-basket-count', 'floating-basket-count'].forEach((id) => {
    const badge = document.getElementById(id);
    if (badge) {
      badge.textContent = String(count);
      badge.classList.toggle('hidden', count === 0);
    }
  });
}

function renderSavedMealsView(container) {
  const savedIds = getSavedMealIds();
  const savedFoods = foodsDB.filter((f) => savedIds.includes(f.id));

  container.innerHTML = `
    <div class="view-animate">
      <div class="panel-head" style="margin-bottom:20px;">
        <div>
          <h2 style="margin:0;">Saved Meals (${savedFoods.length})</h2>
          <p class="form-hint" style="margin:4px 0 0;">Quick access to dishes you bookmarked for dining out.</p>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="saved-goto-scanner">Explore More Dishes</button>
      </div>

      ${savedFoods.length === 0 ? `
        <div class="card empty-state">
          <div class="empty-state-icon">${iconSVG('bookmark', 22)}</div>
          <h4>No saved meals yet</h4>
          <p>Click "Save" on any dish card in the Menu Scanner or Dashboard to bookmark it here.</p>
          <button type="button" class="btn btn-primary btn-sm" id="saved-empty-btn">Open Menu Scanner</button>
        </div>
      ` : `
        <div class="dish-cards-grid">
          ${savedFoods.map((food) => buildDishCardHTML(food, {
            rankLabel: 'Saved Dish',
            isDemo: getIsDemoMode(),
            isSaved: true
          })).join('')}
        </div>
      `}
    </div>
  `;

  container.querySelector('#saved-goto-scanner')?.addEventListener('click', () => navigateTo('scanner'));
  container.querySelector('#saved-empty-btn')?.addEventListener('click', () => navigateTo('scanner'));

  container.querySelectorAll('[data-dish-detail]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const food = foodsDB.find((f) => f.id === btn.getAttribute('data-dish-detail'));
      if (food) renderDishDetailModal(food, foodsDB, handleAddToBasket);
    });
  });
  container.querySelectorAll('[data-add-basket]').forEach((btn) => {
    btn.addEventListener('click', () => handleAddToBasket(btn.getAttribute('data-add-basket'), 1));
  });
  container.querySelectorAll('[data-add-compare]').forEach((btn) => {
    btn.addEventListener('click', () => handleAddToCompare(btn.getAttribute('data-add-compare')));
  });
  container.querySelectorAll('[data-toggle-save]').forEach((btn) => {
    btn.addEventListener('click', () => {
      handleToggleSave(btn.getAttribute('data-toggle-save'));
      renderSavedMealsView(container);
    });
  });
}

function renderProfileSettingsView(container, profile) {
  const isDemo = getIsDemoMode() || Boolean(profile?.isDemo);
  const bmi = calculateBMI(profile?.heightCm, profile?.weightKg);

  container.innerHTML = `
    <div class="view-animate">
      <div class="panel-head" style="margin-bottom:20px;">
        <div>
          <h2 style="margin:0;">Profile & Privacy Settings</h2>
          <p class="form-hint" style="margin:4px 0 0;">Manage your health profile, theme, bilingual waiter card, and local browser storage.</p>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <button type="button" class="btn btn-primary btn-sm" id="ps-edit-profile-btn">
            ${isDemo ? 'Create Real Profile' : 'Edit Profile'}
          </button>
          <button type="button" class="btn btn-danger-outline btn-sm" id="ps-delete-all-btn">
            Delete All Personal Data
          </button>
        </div>
      </div>

      <div class="dash-grid" style="margin-bottom:24px;">
        <section class="card dash-panel">
          <h3 style="margin:0 0 14px;">Patient Profile Summary</h3>
          <div style="display:grid;gap:10px;">
            <div class="manual-dish-item"><span>First Name</span><strong>${escapeHTML(profile?.firstName || 'Guest')}</strong></div>
            <div class="manual-dish-item"><span>Age / Height / Weight</span><strong>${escapeHTML(profile?.age)} yrs • ${escapeHTML(profile?.heightCm)} cm • ${escapeHTML(profile?.weightKg)} kg ${bmi ? `(BMI ${bmi})` : ''}</strong></div>
            <div class="manual-dish-item"><span>Health Focus</span><strong>${escapeHTML(getConditionLabel(profile?.condition))}</strong></div>
            <div class="manual-dish-item"><span>Goal & Activity</span><strong>${escapeHTML(profile?.healthGoal || 'General wellness')} • ${escapeHTML(profile?.activityPreference || 'Walking')} (${escapeHTML(profile?.dailyActivityGoalMin || 30)} min/day)</strong></div>
            <div class="manual-dish-item"><span>Dietary Preference</span><strong>${escapeHTML(profile?.dietPreference === 'none' ? 'No Preference' : (profile?.dietPreference === 'veg' ? 'Vegetarian' : profile?.dietPreference === 'non-veg' ? 'Non-Vegetarian' : profile?.dietPreference === 'vegan' ? 'Vegan' : (profile?.dietPreference || 'No Preference')))} • ${escapeHTML(profile?.spicePreference || 'Medium')} spice</strong></div>
            <div class="manual-dish-item"><span>Preferred Cuisines</span><strong>${escapeHTML((profile?.preferredCuisines || []).join(', ') || profile?.preferredCuisine || 'Pakistani')}</strong></div>
            <div class="manual-dish-item"><span>Allergies</span><strong>${escapeHTML((profile?.allergies || []).join(', ') || 'None specified')}</strong></div>
            <div class="manual-dish-item"><span>Disliked Foods</span><strong>${escapeHTML((profile?.dislikedFoods || []).join(', ') || 'None specified')}</strong></div>
            <div class="manual-dish-item"><span>Daily Budget</span><strong>PKR ${escapeHTML(profile?.dailyBudgetPKR || 1500)}</strong></div>
          </div>
        </section>

        <section class="card dash-panel">
          <h3 style="margin:0 0 14px;">Appearance & Data Storage</h3>
          <div style="display:grid;gap:14px;">
            <div class="manual-dish-item">
              <div>
                <strong>Theme Mode</strong>
                <span class="form-hint" id="ps-theme-mode-hint" style="display:block;">Currently using ${currentTheme === 'dark' ? 'Dark' : 'Light'} Mode</span>
              </div>
              <button type="button" class="btn btn-secondary btn-sm" id="ps-toggle-theme-btn">Toggle Dark / Light</button>
            </div>
            <div class="manual-dish-item">
              <div>
                <strong>Local Browser Storage</strong>
                <span class="form-hint" style="display:block;">
                  ${isDemo ? 'Demo Mode (temporary, nothing persisted)' : hasStorageConsent() ? 'Persisted locally with your consent' : 'Session-only memory'}
                </span>
              </div>
              <span class="badge ${hasStorageConsent() ? 'badge-mint' : 'badge-neutral'}">${hasStorageConsent() ? 'Consented' : 'Session Only'}</span>
            </div>
            <div class="medical-disclaimer">
              ${iconSVG('alert', 18)}
              <span>Your health data never leaves your browser. MediMenu AI requires no email account and has no backend server.</span>
            </div>
          </div>
        </section>
      </div>

      ${renderWaiterCardHTML(profile)}
    </div>
  `;

  container.querySelector('#ps-edit-profile-btn')?.addEventListener('click', () => {
    if (isDemo) exitDemoMode();
    navigateTo('onboarding');
  });
  container.querySelector('#ps-toggle-theme-btn')?.addEventListener('click', () => {
    toggleTheme();
    renderProfileSettingsView(container, profile);
  });
  container.querySelector('#ps-delete-all-btn')?.addEventListener('click', () => {
    deleteAllPersonalData();
    showToast('All personal data removed from this browser.', 'warning');
    navigateTo('landing');
  });
}

function renderAppShell(route) {
  const landingEl = document.getElementById('view-landing');
  const onboardingEl = document.getElementById('view-onboarding');
  const appEl = document.getElementById('view-app');

  stopScannerCamera();
  stopLabelCamera();

  if (route !== 'landing') {
    dismissLandingDemoInvitation(false);
    destroyHero3D();
    destroyScrollStory();
  }

  if (route === 'landing') {
    if (!landingEl.innerHTML.trim() && cachedLandingHTML) {
      landingEl.innerHTML = cachedLandingHTML;
      wireLandingInteractions();
      applyTheme(currentTheme);
    }
    landingEl.classList.remove('hidden');
    onboardingEl.classList.add('hidden');
    onboardingEl.innerHTML = '';
    appEl.classList.add('hidden');
    appEl.innerHTML = '';
    const anchor = window.location.hash && !window.location.hash.startsWith('#/') ? window.location.hash.slice(1) : '';
    if (anchor) {
      document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth' });
    }
    return;
  }

  window.scrollTo({ top: 0, behavior: 'auto' });

  if (route === 'onboarding' || route === 'onboarding-edit') {
    landingEl.classList.add('hidden');
    landingEl.innerHTML = '';
    onboardingEl.classList.remove('hidden');
    appEl.classList.add('hidden');
    appEl.innerHTML = '';
    renderOnboardingView(onboardingEl, {
      isEditing: route === 'onboarding-edit' || Boolean(loadProfile() && !getIsDemoMode()),
      onComplete: () => navigateTo('dashboard'),
      onBackLanding: () => navigateTo('landing')
    });
    return;
  }

  // App workspace routes require either a real profile or active demo mode
  let profile = loadProfile();
  if (!profile) {
    navigateTo('onboarding');
    return;
  }

  landingEl.classList.add('hidden');
  landingEl.innerHTML = '';
  onboardingEl.classList.add('hidden');
  onboardingEl.innerHTML = '';
  appEl.classList.remove('hidden');

  const activeRoute = APP_NAV_ITEMS.some((i) => i.id === route) ? route : 'dashboard';
  const activeGroup = getPrimaryGroupForRoute(activeRoute);
  const isDemo = getIsDemoMode() || Boolean(profile?.isDemo);
  const initials = (profile.firstName || 'U').trim().charAt(0).toUpperCase();
  const basketCount = getBasketItems().length;

  appEl.innerHTML = `
    <div class="app-shell">
      <!-- Desktop Floating Navigation Bar (>= 960px) -->
      <header class="floating-top-nav-wrap">
        <div class="floating-top-nav">
          <a href="#/landing" class="brand-lockup" id="floating-brand-link">
            <img src="assets/logo.svg" alt="MediMenu AI">
            <div class="brand-text">
              <span class="brand-name">MediMenu AI</span>
            </div>
          </a>

          <nav class="floating-nav-links" aria-label="Primary Navigation">
            ${PRIMARY_NAV_GROUPS.map((group) => `
              <button type="button" class="floating-nav-link ${activeGroup.id === group.id ? 'active' : ''}" data-nav-route="${group.defaultRoute}" title="${escapeHTML(group.label)}">
                ${iconSVG(group.icon, 16)}
                <span>${escapeHTML(group.label)}</span>
                ${group.id === 'nutrition' ? `<span id="floating-basket-count" class="floating-nav-badge ${basketCount === 0 ? 'hidden' : ''}">${basketCount}</span>` : ''}
              </button>
            `).join('')}
          </nav>

          <div class="floating-nav-actions">
            <button type="button" class="btn-watch-demo-nav btn-watch-demo-compact" data-action="watch-demo" title="Launch Guided Demo Tour" aria-label="Watch Guided Demo">
              <span class="nav-demo-dot" aria-hidden="true"></span> Demo
            </button>
            <span class="badge ${isDemo ? 'badge-amber' : 'badge-mint'} floating-cond-badge">${escapeHTML(getConditionLabel(profile.condition))}</span>
            <button type="button" class="btn-icon" data-theme-toggle aria-label="Toggle dark mode">
              ${iconSVG(currentTheme === 'dark' ? 'sun' : 'moon', 18)}
            </button>
            <button type="button" class="profile-pill" id="header-profile-btn" title="Profile & Settings">
              <span class="profile-avatar profile-avatar-pop">${escapeHTML(initials)}</span>
              <span class="profile-pill-text">${escapeHTML(profile.firstName)}</span>
            </button>
          </div>
        </div>
      </header>

      <div class="app-main">
        ${activeGroup.subRoutes.length > 1 ? `
          <div class="workspace-subnav" role="navigation" aria-label="${escapeHTML(activeGroup.label)} Sections">
            <div class="workspace-subnav-pills">
              ${activeGroup.subRoutes.map((sub) => `
                <button type="button" class="subnav-pill ${activeRoute === sub.id ? 'active' : ''}" data-nav-route="${sub.id}">
                  ${iconSVG(sub.icon, 15)}
                  <span>${escapeHTML(sub.label)}</span>
                  ${sub.id === 'basket' && basketCount > 0 ? `<span class="subnav-count">${basketCount}</span>` : ''}
                </button>
              `).join('')}
            </div>
          </div>
        ` : ''}

        <main class="app-content" id="app-workspace-content">
          ${isDemo ? `
            <div class="demo-banner">
              <span>Demo Mode Active — Fictional profile (${escapeHTML(profile.firstName)}), sample diary, glucose/BP patterns & family data.</span>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" class="btn btn-secondary btn-sm" id="reset-demo-banner-btn">Reset Demo</button>
                <button type="button" class="btn btn-primary btn-sm" id="exit-demo-create-btn">Create My Real Profile</button>
              </div>
            </div>
          ` : ''}
          <div id="workspace-route-outlet"></div>
        </main>
      </div>

      <!-- Mobile Bottom Navigation (<= 959px) -->
      <nav class="mobile-bottom-nav" aria-label="Mobile Quick Navigation">
        ${MOBILE_NAV_ITEMS.map((item) => `
          <button type="button" class="mobile-nav-btn ${activeGroup.subRoutes.some((s) => s.id === item.id) || activeRoute === item.id ? 'active' : ''}" data-nav-route="${item.id}">
            ${iconSVG(item.icon, 18)}
            <span>${escapeHTML(item.label)}</span>
          </button>
        `).join('')}
      </nav>
    </div>
  `;

  appEl.querySelectorAll('[data-nav-route]').forEach((btn) => {
    btn.addEventListener('click', () => {
      navigateTo(btn.getAttribute('data-nav-route'));
    });
  });

  appEl.querySelector('#header-profile-btn')?.addEventListener('click', () => navigateTo('profile-settings'));
  appEl.querySelector('#exit-demo-create-btn')?.addEventListener('click', () => {
    exitDemoMode();
    navigateTo('onboarding');
  });
  appEl.querySelector('#reset-demo-banner-btn')?.addEventListener('click', () => {
    resetDemoMode();
    showToast('Demo Mode reset to initial sample dataset.', 'success');
    renderAppShell(activeRoute);
  });
  appEl.querySelectorAll('[data-theme-toggle]').forEach((btn) => btn.addEventListener('click', toggleTheme));
  appEl.querySelectorAll('[data-action="watch-demo"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openInteractiveDemoIntro({
        onBrowseFreeDemo: () => {
          enterDemoMode();
          showToast('Demo Mode launched with fictional profile (Tariq).', 'warning');
          renderAppShell(activeRoute);
        }
      });
    });
  });

  // Render active workspace route
  const outlet = appEl.querySelector('#workspace-route-outlet');
  if (!outlet) return;

  if (activeRoute === 'dashboard') {
    renderDashboardView(outlet, {
      profile,
      foods: foodsDB,
      onNavigate: navigateTo,
      onAddToBasket: handleAddToBasket,
      onAddToCompare: handleAddToCompare,
      onToggleSave: handleToggleSave,
      onExportPdf: openPdfReportModal
    });
  } else if (activeRoute === 'scanner') {
    renderScannerView(outlet, {
      foods: foodsDB,
      onAddToBasket: handleAddToBasket,
      onAddToCompare: handleAddToCompare,
      onToggleSave: handleToggleSave
    });
  } else if (activeRoute === 'label-scanner') {
    renderLabelScannerView(outlet);
  } else if (activeRoute === 'comparison') {
    renderComparisonView(outlet, {
      foods: foodsDB,
      onAddToBasket: handleAddToBasket
    });
  } else if (activeRoute === 'basket') {
    renderMealBasketView(outlet, {
      profile,
      foods: foodsDB,
      onNavigate: navigateTo
    });
  } else if (activeRoute === 'diary') {
    renderMealDiaryView(outlet, {
      foods: foodsDB,
      onNavigate: navigateTo
    });
  } else if (activeRoute === 'planner') {
    renderDietPlannerView(outlet, { profile, foods: foodsDB });
  } else if (activeRoute === 'companion' || activeRoute === 'tracker') {
    const requestedTab = window.__medimenuCompanionTab || null;
    window.__medimenuCompanionTab = null;
    renderHealthTrackerView(outlet, {
      foods: foodsDB,
      initialTab: requestedTab,
      onExportPdf: openPdfReportModal,
      onNavigate: navigateTo
    });
  } else if (activeRoute === 'reminders') {
    renderRemindersView(outlet);
  } else if (activeRoute === 'analytics') {
    renderAnalyticsView(outlet, { onExportPdf: openPdfReportModal });
  } else if (activeRoute === 'saved') {
    renderSavedMealsView(outlet);
  } else if (activeRoute === 'profile-settings') {
    renderProfileSettingsView(outlet, profile);
  }
  refreshScrollReveals(appEl);
  animateCountUp(appEl);
}

function wireLandingInteractions() {
  document.querySelectorAll('[data-action="get-started"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      dismissLandingDemoInvitation(true);
      const existing = loadProfile();
      if (existing && !getIsDemoMode()) {
        navigateTo('dashboard');
      } else {
        navigateTo('onboarding');
      }
    });
  });

  document.querySelectorAll('[data-action="try-demo"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      dismissLandingDemoInvitation(true);
      enterDemoMode();
      showToast('Demo Mode launched with fictional profile (Tariq).', 'warning');
      navigateTo('dashboard');
    });
  });

  const openDemoIntro = () => {
    openInteractiveDemoIntro({
      onBrowseFreeDemo: () => {
        enterDemoMode();
        showToast('Demo Mode launched with fictional profile (Tariq).', 'warning');
        navigateTo('dashboard');
      }
    });
  };

  document.querySelectorAll('[data-action="watch-demo"]').forEach((btn) => {
    btn.addEventListener('click', openDemoIntro);
  });

  scheduleLandingDemoInvitation({
    onBrowseFreeDemo: () => {
      enterDemoMode();
      showToast('Demo Mode launched with fictional profile (Tariq).', 'warning');
      navigateTo('dashboard');
    }
  });

  document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
    btn.addEventListener('click', toggleTheme);
  });

  const mobileNavBtn = document.getElementById('landing-mobile-menu-btn');
  const navLinks = document.getElementById('landing-nav-links');
  mobileNavBtn?.addEventListener('click', () => {
    navLinks?.classList.toggle('mobile-open');
  });
  navLinks?.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => navLinks.classList.remove('mobile-open'));
  });

  // Hero & Scroll Storytelling Animations
  animateHeroWords();
  initMagneticButtons();
  mountHero3D({
    onExploreAlternatives: (foodId = 'beef-burger') => {
      const targetFood = foodsDB.find((f) => f.id === foodId) || foodsDB.find((f) => /burger/i.test(f.name));
      if (!targetFood) {
        enterDemoMode();
        navigateTo('scanner');
        return;
      }
      renderDishDetailModal(targetFood, foodsDB, handleAddToBasket, {
        profile: loadProfile() || { condition: 'both', allergies: [], dailyBudgetPKR: 1500 },
        rankLabel: 'Video Analysis • USDA Reference'
      });
    }
  });
  initHowItWorksStory();

  // FAQ Accordions
  document.querySelectorAll('.faq-trigger').forEach((trigger) => {
    trigger.addEventListener('click', () => {
      const expanded = trigger.getAttribute('aria-expanded') === 'true';
      const panelId = trigger.getAttribute('aria-controls');
      const panel = panelId ? document.getElementById(panelId) : null;
      trigger.setAttribute('aria-expanded', String(!expanded));
      const signEl = trigger.querySelector('span:last-child');
      if (signEl) signEl.textContent = expanded ? '+' : '−';
      if (panel) panel.classList.toggle('hidden', expanded);
    });
  });
}

async function bootstrap() {
  const landingEl = document.getElementById('view-landing');
  if (landingEl) {
    cachedLandingHTML = landingEl.innerHTML;
  }
  applyTheme(getThemePreference());
  wireLandingInteractions();

  try {
    foodsDB = await loadFoodDatabase();
  } catch (err) {
    console.error(err);
    showToast('Could not load local food database. Please run via a local HTTP server.', 'error');
  }

  initNavigation((route) => {
    renderAppShell(route);
  });

  // Global persistent post-meal countdown ticker (updates live countdown labels & triggers due reminders)
  setInterval(() => {
    const updatedTimers = checkDuePostMealTimers(() => {
      const route = parseHashRoute();
      if (route === 'dashboard' || route === 'companion' || route === 'tracker') {
        renderAppShell(route);
      }
    });
    const nowMs = Date.now();
    (updatedTimers || []).forEach((t) => {
      if (t.status !== 'active') return;
      const st = computeCountdownState(t, nowMs);
      document.querySelectorAll(`[data-pmt-remaining="${CSS.escape(t.id)}"]`).forEach((el) => {
        el.textContent = st.formattedRemaining;
      });
    });
  }, 1000);

  initMotionSystem();
  renderAppShell(parseHashRoute());
}

bootstrap();
