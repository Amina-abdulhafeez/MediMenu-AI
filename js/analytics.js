/**
 * MediMenu AI — Advanced Analytics Dashboard (13 Interactive Chart.js Graphs) (js/analytics.js)
 * Filters: Today, Last 7 days, Last 30 days, Custom date range.
 * Uses strictly real user data (or clearly labelled Demo Mode seed); never fabricates points.
 */

import { analyzePostMealPatterns, computeBpStats, computeGlucoseStats } from './healthtracker.js';
import { refreshScrollReveals } from './motion.js';
import {
  getActivityLogs,
  getHealthLogs,
  getIsDemoMode,
  getMealDiary,
  getMedDoseLogs,
  getMedications
} from './storage.js';
import { escapeHTML, iconSVG } from './utils.js';

let activeAnalyticsCharts = [];

function destroyAnalyticsCharts() {
  activeAnalyticsCharts.forEach((ch) => {
    try { ch.destroy(); } catch { /* ignore */ }
  });
  activeAnalyticsCharts = [];
}

export function renderAnalyticsView(container, { onExportPdf }) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const weekAgo = new Date(); weekAgo.setDate(weekAgo.getDate() - 6);
  let rangeMode = '7d'; // 'today' | '7d' | '30d' | 'custom'
  let customStart = weekAgo.toISOString().slice(0, 10);
  let customEnd = todayStr;

  function getBounds() {
    if (rangeMode === 'today') return { start: todayStr, end: todayStr };
    if (rangeMode === '7d') {
      const d = new Date(); d.setDate(d.getDate() - 6);
      return { start: d.toISOString().slice(0, 10), end: todayStr };
    }
    if (rangeMode === '30d') {
      const d = new Date(); d.setDate(d.getDate() - 29);
      return { start: d.toISOString().slice(0, 10), end: todayStr };
    }
    return { start: customStart <= customEnd ? customStart : customEnd, end: customEnd };
  }

  function render() {
    destroyAnalyticsCharts();
    const isDemo = getIsDemoMode();
    const { start, end } = getBounds();
    const inRange = (dStr) => {
      const d = (dStr || '').slice(0, 10);
      return d && d >= start && d <= end;
    };

    const logs = getHealthLogs().filter((l) => inRange(l.recordedAt));
    const diary = getMealDiary().filter((m) => inRange(m.date));
    const activities = getActivityLogs().filter((a) => inRange(a.date));
    const meds = getMedications();
    const doseLogs = getMedDoseLogs().filter((dl) => inRange(dl.date));

    const glucoseData = computeGlucoseStats(logs, 'mg/dL').items.slice().reverse();
    const bpData = computeBpStats(logs).items.slice().reverse();
    const hrData = logs
      .filter((l) => l.type === 'heartRate' || (l.type === 'bp' && Number(l.pulse) > 0))
      .map((l) => ({
        recordedAt: l.recordedAt || '',
        value: l.type === 'bp' ? Number(l.pulse) : Number(l.value)
      }))
      .filter((x) => Number.isFinite(x.value) && x.value > 0)
      .sort((a, b) => String(a.recordedAt).localeCompare(String(b.recordedAt)));
    const wtData = logs.filter((l) => l.type === 'weight').slice().reverse();
    const responseData = analyzePostMealPatterns(logs, diary);

    // Group diary by date ascending
    const dateMap = new Map();
    diary.forEach((m) => {
      if (!dateMap.has(m.date)) {
        dateMap.set(m.date, { cal: 0, carbs: 0, fibre: 0, sodium: 0, addedSugar: 0, pkr: 0 });
      }
      const row = dateMap.get(m.date);
      row.cal += Number(m.calories) || 0;
      row.carbs += Number(m.carbohydrates) || 0;
      row.fibre += Number(m.dietaryFibre) || 0;
      row.sodium += Number(m.sodium) || 0;
      row.addedSugar += Number(m.addedSugar) || 0;
      row.pkr += Number(m.pricePKR) || 0;
    });
    const diaryDates = [...dateMap.keys()].sort();

    // Group activity minutes by date
    const actMap = new Map();
    activities.forEach((a) => {
      actMap.set(a.date, (actMap.get(a.date) || 0) + (Number(a.durationMin) || 0));
    });
    const actDates = [...actMap.keys()].sort();

    // Med adherence counts
    const adhCounts = { taken: 0, not_taken: 0, skipped: 0, pending: 0 };
    doseLogs.forEach((d) => {
      if (adhCounts[d.status] !== undefined) adhCounts[d.status] += 1;
    });
    const hasAdh = meds.length > 0 && doseLogs.length > 0;

    const chartConfigs = [
      { id: 'ch-glucose', title: '1. Blood Glucose Trends (mg/dL)', hasData: glucoseData.length > 0 },
      { id: 'ch-bp', title: '2. Blood Pressure Trends (mmHg)', hasData: bpData.length > 0 },
      { id: 'ch-hr', title: '3. Heart Rate History (bpm)', hasData: hrData.length > 0 },
      { id: 'ch-weight', title: '4. Weight History (kg)', hasData: wtData.length > 0 },
      { id: 'ch-calories', title: '5. Daily Calorie Intake (kcal)', hasData: diaryDates.length > 0 },
      { id: 'ch-carbs', title: '6. Carbohydrate Consumption (g)', hasData: diaryDates.length > 0 },
      { id: 'ch-fibre', title: '7. Dietary Fibre Consumption (g)', hasData: diaryDates.length > 0 },
      { id: 'ch-sodium', title: '8. Sodium Consumption (mg)', hasData: diaryDates.length > 0 },
      { id: 'ch-sugar', title: '9. Added Sugar Consumption (g)', hasData: diaryDates.length > 0 },
      { id: 'ch-activity', title: '10. Physical Activity History (min)', hasData: actDates.length > 0 },
      { id: 'ch-meds', title: '11. Medication Adherence Status', hasData: hasAdh },
      { id: 'ch-response', title: '12. Post-Meal Glucose Response (Δ mg/dL)', hasData: responseData.pairedCount > 0 },
      { id: 'ch-spend', title: '13. Food Expenditure History (PKR)', hasData: diaryDates.some((d) => dateMap.get(d).pkr > 0) }
    ];

    container.innerHTML = `
      <div class="view-animate">
        <div class="panel-head" style="margin-bottom:18px;">
          <div>
            <h2 style="margin:0;">Advanced Health & Nutrition Analytics</h2>
            <p class="form-hint" style="margin:4px 0 0;">
              13 live interactive charts across your selected period (${escapeHTML(start)} to ${escapeHTML(end)}).
              ${isDemo ? 'Showing fictional Demo datasets.' : 'Strictly using your recorded device data.'}
            </p>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="analytics-pdf-btn">
            ${iconSVG('fileText', 16)} Open Custom PDF Report Builder
          </button>
        </div>

        <section class="card" style="padding:16px 20px;margin-bottom:22px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
          <div class="segmented-control">
            ${[
              { id: 'today', label: 'Today' },
              { id: '7d', label: 'Last 7 Days' },
              { id: '30d', label: 'Last 30 Days' },
              { id: 'custom', label: 'Custom Range' }
            ].map((f) => `
              <button type="button" class="seg-btn ${rangeMode === f.id ? 'active' : ''}" data-an-range="${f.id}">${f.label}</button>
            `).join('')}
          </div>

          ${rangeMode === 'custom' ? `
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
              <input type="date" id="an-start" class="form-control" style="padding:6px 10px;width:auto;" value="${escapeHTML(customStart)}">
              <span>to</span>
              <input type="date" id="an-end" class="form-control" style="padding:6px 10px;width:auto;" value="${escapeHTML(customEnd)}">
            </div>
          ` : `<span class="badge ${isDemo ? 'badge-amber' : 'badge-mint'}">${isDemo ? 'Fictional Demo Data' : 'Local Records Only'}</span>`}
        </section>

        <div class="analytics-grid-2">
          ${chartConfigs.map((c) => `
            <section class="card dash-panel reveal-on-scroll is-visible">
              <div class="panel-head">
                <h3 style="font-size:1rem;">${escapeHTML(c.title)}</h3>
              </div>
              ${c.hasData ? `
                <div class="chart-box"><canvas id="${c.id}"></canvas></div>
              ` : `
                <div class="empty-state" style="padding:26px 14px;">
                  <p style="margin:0;">No recorded data in this date filter yet.</p>
                </div>
              `}
            </section>
          `).join('')}
        </div>
      </div>
    `;

    container.querySelectorAll('[data-an-range]').forEach((btn) => {
      btn.addEventListener('click', () => { rangeMode = btn.getAttribute('data-an-range'); render(); });
    });
    container.querySelector('#an-start')?.addEventListener('change', (e) => { customStart = e.target.value; render(); });
    container.querySelector('#an-end')?.addEventListener('change', (e) => { customEnd = e.target.value; render(); });
    container.querySelector('#analytics-pdf-btn')?.addEventListener('click', () => {
      if (typeof onExportPdf === 'function') onExportPdf();
    });
    refreshScrollReveals(container);

    if (!window.Chart) return;
    const mkChart = (id, cfg) => {
      const cv = container.querySelector(`#${id}`);
      if (!cv) return;
      activeAnalyticsCharts.push(new window.Chart(cv.getContext('2d'), {
        ...cfg,
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: { duration: 720, easing: 'easeOutQuart' },
          ...(cfg.options || {})
        }
      }));
    };

    if (glucoseData.length) {
      mkChart('ch-glucose', {
        type: 'line',
        data: { labels: glucoseData.map((p) => p.recordedAt.slice(5, 16)), datasets: [{ label: 'mg/dL', data: glucoseData.map((p) => p.disp), borderColor: '#087F68', backgroundColor: 'rgba(8,127,104,0.14)', fill: true, tension: 0.3 }] }
      });
    }
    if (bpData.length) {
      mkChart('ch-bp', {
        type: 'line',
        data: {
          labels: bpData.map((p) => p.recordedAt.slice(5, 16)),
          datasets: [
            { label: 'Systolic', data: bpData.map((p) => p.sys), borderColor: '#E65C5C', tension: 0.3 },
            { label: 'Diastolic', data: bpData.map((p) => p.dia), borderColor: '#087F68', tension: 0.3 }
          ]
        }
      });
    }
    if (hrData.length) {
      mkChart('ch-hr', {
        type: 'line',
        data: { labels: hrData.map((p) => p.recordedAt.slice(5, 16)), datasets: [{ label: 'bpm', data: hrData.map((p) => Number(p.value)), borderColor: '#F59E0B', tension: 0.3 }] }
      });
    }
    if (wtData.length) {
      mkChart('ch-weight', {
        type: 'line',
        data: { labels: wtData.map((p) => p.recordedAt.slice(5, 10)), datasets: [{ label: 'kg', data: wtData.map((p) => Number(p.value)), borderColor: '#0284C7', tension: 0.3 }] }
      });
    }
    if (diaryDates.length) {
      const barCfg = (label, field, color) => ({
        type: 'bar',
        data: { labels: diaryDates.map((d) => d.slice(5)), datasets: [{ label, data: diaryDates.map((d) => Math.round(dateMap.get(d)[field])), backgroundColor: color, borderRadius: 6 }] }
      });
      mkChart('ch-calories', barCfg('Calories (kcal)', 'cal', '#087F68'));
      mkChart('ch-carbs', barCfg('Carbs (g)', 'carbs', '#0284C7'));
      mkChart('ch-fibre', barCfg('Fibre (g)', 'fibre', '#10B981'));
      mkChart('ch-sodium', barCfg('Sodium (mg)', 'sodium', '#E65C5C'));
      mkChart('ch-sugar', barCfg('Added Sugar (g)', 'addedSugar', '#F59E0B'));
      if (diaryDates.some((d) => dateMap.get(d).pkr > 0)) {
        mkChart('ch-spend', barCfg('Food Spend (PKR)', 'pkr', '#102A43'));
      }
    }
    if (actDates.length) {
      mkChart('ch-activity', {
        type: 'bar',
        data: { labels: actDates.map((d) => d.slice(5)), datasets: [{ label: 'Active Minutes', data: actDates.map((d) => actMap.get(d)), backgroundColor: '#087F68', borderRadius: 6 }] }
      });
    }
    if (hasAdh) {
      mkChart('ch-meds', {
        type: 'doughnut',
        data: {
          labels: ['Taken', 'Not Taken', 'Skipped', 'Pending'],
          datasets: [{ data: [adhCounts.taken, adhCounts.not_taken, adhCounts.skipped, adhCounts.pending], backgroundColor: ['#087F68', '#E65C5C', '#F59E0B', '#94A3B8'] }]
        }
      });
    }
    if (responseData.pairedCount > 0) {
      mkChart('ch-response', {
        type: 'bar',
        data: {
          labels: responseData.paired.map((p) => p.mealName.slice(0, 18)),
          datasets: [{ label: 'Observed Glucose Δ (mg/dL)', data: responseData.paired.map((p) => p.deltaMgDl), backgroundColor: responseData.paired.map((p) => p.deltaMgDl > 50 ? '#E65C5C' : '#087F68'), borderRadius: 6 }]
        }
      });
    }
  }

  render();
}
