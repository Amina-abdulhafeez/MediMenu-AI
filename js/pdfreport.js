/**
 * MediMenu AI — Client-Side Comprehensive jsPDF Health Report Generator (js/pdfreport.js)
 * Features customizable sections, period selector, embedded vector brand emblem,
 * responsive wrapped tables, optional embedded charts, and Medical Limitations Notice.
 */

import { summarizeDiaryRange } from './diary.js';
import { analyzePostMealPatterns, computeBpStats, computeGlucoseStats } from './healthtracker.js';
import {
  getActivityLogs,
  getHealthLogs,
  getIsDemoMode,
  getMealDiary,
  getMedDoseLogs,
  getMedications,
  loadProfile
} from './storage.js';
import { calculateBMI, escapeHTML, formatDateLong, showToast } from './utils.js';

function drawBrandEmblemOnPdf(doc, x, y) {
  // Crisp geometric plate + heart + leaf emblem representing MediMenu AI logo
  doc.setFillColor(8, 127, 104);
  doc.circle(x + 14, y + 14, 14, 'F');
  doc.setFillColor(255, 255, 255);
  doc.circle(x + 14, y + 14, 9.5, 'F');
  doc.setFillColor(8, 127, 104);
  doc.circle(x + 14, y + 14, 5, 'F');
  doc.setFillColor(52, 211, 153);
  doc.circle(x + 21, y + 7, 3.2, 'F');
}

function renderMiniLineChartDataUrl(title, labels, series) {
  if (typeof document === 'undefined' || !labels.length) return null;
  const canvas = document.createElement('canvas');
  canvas.width = 760;
  canvas.height = 240;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#E5EDE9';
  ctx.strokeRect(48, 32, 680, 168);

  ctx.fillStyle = '#102A43';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText(title, 48, 22);

  const allVals = series.flatMap((s) => s.data).filter((v) => Number.isFinite(v));
  if (!allVals.length) return null;
  const minV = Math.min(...allVals) * 0.9;
  const maxV = Math.max(...allVals) * 1.1 || 1;

  series.forEach((s) => {
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    s.data.forEach((val, idx) => {
      const px = 68 + (idx / Math.max(1, s.data.length - 1)) * 640;
      const py = 190 - ((val - minV) / Math.max(1, maxV - minV)) * 145;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    s.data.forEach((val, idx) => {
      const px = 68 + (idx / Math.max(1, s.data.length - 1)) * 640;
      const py = 190 - ((val - minV) / Math.max(1, maxV - minV)) * 145;
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(px, py, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#526575';
      ctx.font = '11px sans-serif';
      ctx.fillText(String(val), px - 10, py - 8);
    });
  });

  ctx.fillStyle = '#526575';
  ctx.font = '11px sans-serif';
  const step = Math.max(1, Math.ceil(labels.length / 6));
  labels.forEach((lb, idx) => {
    if (idx % step === 0) {
      const px = 58 + (idx / Math.max(1, labels.length - 1)) * 640;
      ctx.fillText(String(lb).slice(0, 12), px, 218);
    }
  });

  return canvas.toDataURL('image/png');
}

export function generateSelectedPdfReport(options = {}) {
  if (!window.jspdf || !window.jspdf.jsPDF) {
    showToast('jsPDF library is unavailable offline. Check internet connection.', 'error');
    return false;
  }

  const {
    period = 'all',
    includeProfile = true,
    includeGlucose = true,
    includeBP = true,
    includeHRWeight = true,
    includeDiary = true,
    includeMeds = true,
    includeActivity = true,
    includePatterns = true,
    includeCharts = true
  } = options;

  const todayStr = new Date().toISOString().slice(0, 10);
  let startDate = '';
  if (period === 'today') startDate = todayStr;
  else if (period === '7d') { const d = new Date(); d.setDate(d.getDate() - 6); startDate = d.toISOString().slice(0, 10); }
  else if (period === '30d') { const d = new Date(); d.setDate(d.getDate() - 29); startDate = d.toISOString().slice(0, 10); }

  const inPeriod = (ds) => {
    const d = (ds || '').slice(0, 10);
    if (!startDate) return true;
    return d >= startDate && d <= todayStr;
  };

  const profile = loadProfile() || {};
  const isDemo = getIsDemoMode() || Boolean(profile.isDemo);
  const logs = getHealthLogs().filter((l) => inPeriod(l.recordedAt));
  const diary = getMealDiary().filter((m) => inPeriod(m.date));
  const meds = getMedications();
  const doseLogs = getMedDoseLogs().filter((dl) => inPeriod(dl.date));
  const activities = getActivityLogs().filter((a) => inPeriod(a.date));

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const marginX = 44;
  const contentW = 508;
  let y = 42;

  const ensureSpace = (needed = 40) => {
    if (y + needed > 775) {
      doc.addPage();
      y = 44;
    }
  };

  const sectionHeading = (title) => {
    ensureSpace(46);
    y += 8;
    doc.setFillColor(239, 250, 245);
    doc.rect(marginX, y - 13, contentW, 20, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(5, 91, 74);
    doc.text(title, marginX + 6, y);
    y += 18;
    doc.setTextColor(16, 42, 67);
  };

  const writeWrapped = (text, size = 10, bold = false, color = [16, 42, 67]) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.setTextColor(...color);
    const lines = doc.splitTextToSize(String(text), contentW - 8);
    lines.forEach((ln) => {
      ensureSpace(size + 8);
      doc.text(ln, marginX + 4, y);
      y += size + 4;
    });
  };

  // Header Banner with Vector Logo
  drawBrandEmblemOnPdf(doc, marginX, y - 6);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(8, 127, 104);
  doc.text('MediMenu AI — Personal Health & Dining Report', marginX + 36, y + 8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(82, 101, 117);
  const periodLabel = period === 'today' ? `Today (${todayStr})` : period === '7d' ? 'Last 7 Days' : period === '30d' ? 'Last 30 Days' : 'All Recorded History';
  doc.text(`Generated: ${formatDateLong()} | Period: ${periodLabel} ${isDemo ? '| FICTIONAL DEMO MODE' : ''}`, marginX + 36, y + 24);
  y += 42;
  doc.setDrawColor(8, 127, 104);
  doc.line(marginX, y, marginX + contentW, y);
  y += 14;

  if (includeProfile) {
    sectionHeading('1. Patient Profile Overview');
    const bmi = calculateBMI(profile.heightCm, profile.weightKg);
    writeWrapped(`Name: ${profile.firstName || 'Guest'} | Age: ${profile.age || 'N/A'} | Gender: ${profile.gender || 'Unspecified'} | BMI: ${bmi ? `${bmi} kg/m2` : 'N/A'}`, 10);
    writeWrapped(`Health Focus: ${profile.condition || 'both'} | Diet: ${profile.dietPreference || 'none'} | Goal: ${profile.healthGoal || 'General wellness'} | Daily Budget: PKR ${profile.dailyBudgetPKR || 'N/A'}`, 10);
    writeWrapped(`Allergies: ${(profile.allergies || []).join(', ') || 'None'} | Restrictions: ${(profile.restrictions || []).join(', ') || 'None'}`, 10);
  }

  const gStats = computeGlucoseStats(logs, 'mg/dL');
  if (includeGlucose) {
    sectionHeading(`2. Blood Glucose Records (${gStats.count} entries)`);
    if (gStats.count === 0) {
      writeWrapped('No blood glucose readings recorded in this reporting period.', 10);
    } else {
      writeWrapped(`Weekly Avg: ${gStats.weeklyAvg ?? 'N/A'} mg/dL | Lowest: ${gStats.lowest} mg/dL | Highest: ${gStats.highest} mg/dL`, 10, true);
      gStats.items.slice(0, 12).forEach((g) => {
        writeWrapped(`• ${g.recordedAt} — ${g.mgdl} mg/dL (${g.timingContext || 'Recorded'}) ${g.context ? `[${g.context}]` : ''}`, 9.5);
      });
      if (includeCharts && gStats.items.length >= 2) {
        const pts = [...gStats.items].slice(0, 10).reverse();
        const url = renderMiniLineChartDataUrl('Blood Glucose Trend (mg/dL)', pts.map((p) => p.recordedAt.slice(5, 10)), [{ color: '#087F68', data: pts.map((p) => p.mgdl) }]);
        if (url) {
          ensureSpace(145);
          doc.addImage(url, 'PNG', marginX + 10, y, 470, 136);
          y += 144;
        }
      }
    }
  }

  const bpStats = computeBpStats(logs);
  if (includeBP) {
    sectionHeading(`3. Blood Pressure Records (${bpStats.count} entries)`);
    if (bpStats.count === 0) {
      writeWrapped('No blood pressure readings recorded in this reporting period.', 10);
    } else {
      writeWrapped(`Latest: ${bpStats.latest.sys}/${bpStats.latest.dia} mmHg | Weekly Avg: ${bpStats.weeklyAvg ? `${bpStats.weeklyAvg.sys}/${bpStats.weeklyAvg.dia}` : 'N/A'} mmHg`, 10, true);
      bpStats.items.slice(0, 10).forEach((b) => {
        writeWrapped(`• ${b.recordedAt} (${b.timeOfDay || ''}) — Systolic ${b.sys} / Diastolic ${b.dia} mmHg${b.pulse ? `, Pulse ${b.pulse} bpm` : ''}`, 9.5);
      });
      if (includeCharts && bpStats.items.length >= 2) {
        const pts = [...bpStats.items].slice(0, 10).reverse();
        const url = renderMiniLineChartDataUrl('Systolic (Coral) vs Diastolic (Emerald) mmHg', pts.map((p) => p.recordedAt.slice(5, 10)), [
          { color: '#E65C5C', data: pts.map((p) => p.sys) },
          { color: '#087F68', data: pts.map((p) => p.dia) }
        ]);
        if (url) {
          ensureSpace(145);
          doc.addImage(url, 'PNG', marginX + 10, y, 470, 136);
          y += 144;
        }
      }
    }
  }

  if (includeHRWeight) {
    const hr = logs.filter((l) => l.type === 'heartRate');
    const wt = logs.filter((l) => l.type === 'weight');
    sectionHeading('4. Heart Rate & Weight History');
    writeWrapped(`Heart Rate entries (${hr.length}): ${hr.slice(0, 5).map((h) => `${h.value} bpm (${h.recordedAt.slice(0, 10)})`).join(', ') || 'None recorded'}`, 9.5);
    writeWrapped(`Weight entries (${wt.length}): ${wt.slice(0, 5).map((w) => `${w.value} kg (${w.recordedAt.slice(0, 10)})`).join(', ') || 'None recorded'}`, 9.5);
  }

  if (includeDiary) {
    const dSum = summarizeDiaryRange(diary, startDate || '', todayStr);
    sectionHeading(`5. Meal Diary & Nutritional Consumption (${diary.length} entries)`);
    if (diary.length === 0) {
      writeWrapped('No Meal Diary entries recorded in this reporting period.', 10);
    } else {
      const t = dSum.totals;
      writeWrapped(`Period Totals: ${Math.round(t.calories)} kcal | Carbs ${t.carbohydrates} g | Protein ${t.protein} g | Fibre ${t.dietaryFibre} g | Sodium ${Math.round(t.sodium)} mg | Added Sugar ${t.addedSugar} g | Sat Fat ${t.saturatedFat} g`, 9.5, true);
      if (dSum.incompleteFields.length) {
        writeWrapped(`Data Completeness Note: Some logged items lacked values for ${dSum.incompleteFields.join(', ')}. Totals exclude unavailable fields.`, 9);
      }
      diary.slice(0, 14).forEach((m) => {
        writeWrapped(`• ${m.date} ${m.time} [${m.category}] ${m.name} (${m.multiplier}x) — ${m.calories ?? 'N/A'} kcal, ${m.carbohydrates ?? 'N/A'}g carbs, ${m.sodium ?? 'N/A'}mg Na`, 9);
      });
    }
  }

  if (includeMeds) {
    sectionHeading(`6. Medication Schedule & Adherence (${meds.length} scheduled)`);
    if (meds.length === 0) {
      writeWrapped('No prescribed medication schedules recorded.', 10);
    } else {
      meds.forEach((m) => {
        writeWrapped(`• ${m.name} (${m.amount} ${m.unit}) — ${m.medType}, ${m.frequency} (${m.timing})`, 9.5);
      });
      const takenCount = doseLogs.filter((d) => d.status === 'taken').length;
      writeWrapped(`Logged Dose Records: ${doseLogs.length} entries (${takenCount} Marked Taken).`, 9.5, true);
    }
  }

  if (includeActivity) {
    sectionHeading(`7. Physical Activity History (${activities.length} sessions)`);
    if (activities.length === 0) {
      writeWrapped('No physical activity sessions logged in this period.', 10);
    } else {
      const totMin = activities.reduce((s, a) => s + (Number(a.durationMin) || 0), 0);
      writeWrapped(`Total Logged Active Duration: ${totMin} minutes`, 10, true);
      activities.slice(0, 10).forEach((a) => {
        writeWrapped(`• ${a.date} ${a.time || ''} — ${a.type}: ${a.durationMin} min`, 9.5);
      });
    }
  }

  if (includePatterns) {
    const resp = analyzePostMealPatterns(logs, diary);
    sectionHeading('8. Historical Post-Meal Glucose Patterns');
    if (!resp.sufficient) {
      writeWrapped(resp.message, 9.5);
    } else {
      writeWrapped(resp.patternObservation, 9.5, true);
      writeWrapped(`Range: ${resp.minDelta} to ${resp.maxDelta} mg/dL | Std Dev: +/-${resp.stdDev} mg/dL across ${resp.pairedCount} paired meals.`, 9.5);
    }
  }

  sectionHeading('Medical Limitations & Educational Disclaimer');
  writeWrapped(
    'This report was generated locally on your device by MediMenu AI (a university educational Artificial Intelligence prototype). Nutrition estimates compile USDA, FAO/NARC Pakistan references, and culinary models; unavailable nutrient values are never treated as zero. MediMenu AI does not diagnose medical conditions, prescribe medication or insulin adjustments, predict individual glycemic response, or guarantee restaurant allergen safety. Always consult a qualified clinician.',
    8.8,
    false,
    [130, 45, 25]
  );

  doc.save(`MediMenu-AI-Health-Report-${todayStr}.pdf`);
  showToast('Custom PDF Health Report downloaded!', 'success');
  return true;
}

/**
 * Interactive PDF Section & Period Customizer Modal.
 */
export function openPdfReportModal() {
  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) {
    generateSelectedPdfReport({});
    return;
  }

  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="pdf-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="pdf-modal-title">
      <div class="modal-dialog view-animate" style="max-width:600px;">
        <div class="panel-head">
          <div>
            <span class="badge badge-mint">100% Client-Side jsPDF Export</span>
            <h2 id="pdf-modal-title" style="margin:6px 0 0;">Customize Health Summary PDF</h2>
          </div>
          <button type="button" class="btn-icon" id="close-pdf-modal" aria-label="Close">×</button>
        </div>

        <form id="pdf-options-form" style="display:grid;gap:14px;">
          <div class="form-group">
            <label class="form-label" for="pdf-period">Reporting Period</label>
            <select id="pdf-period" class="form-control">
              <option value="all">All Recorded Data</option>
              <option value="today">Today Only</option>
              <option value="7d" selected>Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
            </select>
          </div>

          <div>
            <span class="form-label" style="display:block;margin-bottom:8px;">Sections to Include</span>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:0.9rem;">
              ${[
                ['pdf-inc-prof', 'Patient Profile Details', true],
                ['pdf-inc-gluc', 'Blood Glucose Records', true],
                ['pdf-inc-bp', 'Blood Pressure History', true],
                ['pdf-inc-hrw', 'Heart Rate & Weight', true],
                ['pdf-inc-diary', 'Meal Diary & Totals', true],
                ['pdf-inc-meds', 'Medication Adherence', true],
                ['pdf-inc-act', 'Physical Activity Log', true],
                ['pdf-inc-pat', 'Post-Meal Response Patterns', true],
                ['pdf-inc-charts', 'Embedded Trend Charts', true]
              ].map(([id, label, chk]) => `
                <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
                  <input type="checkbox" id="${id}" ${chk ? 'checked' : ''}> ${escapeHTML(label)}
                </label>
              `).join('')}
            </div>
          </div>

          <div style="display:flex;justify-content:flex-end;gap:10px;padding-top:12px;border-top:1px solid var(--border);">
            <button type="button" class="btn btn-secondary" id="cancel-pdf-modal">Cancel</button>
            <button type="submit" class="btn btn-primary">Download PDF Report</button>
          </div>
        </form>
      </div>
    </div>
  `;

  const close = () => { modalRoot.innerHTML = ''; };
  modalRoot.querySelector('#close-pdf-modal')?.addEventListener('click', close);
  modalRoot.querySelector('#cancel-pdf-modal')?.addEventListener('click', close);
  modalRoot.querySelector('#pdf-modal-backdrop')?.addEventListener('click', (e) => { if (e.target.id === 'pdf-modal-backdrop') close(); });

  modalRoot.querySelector('#pdf-options-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const ok = generateSelectedPdfReport({
      period: modalRoot.querySelector('#pdf-period').value,
      includeProfile: modalRoot.querySelector('#pdf-inc-prof').checked,
      includeGlucose: modalRoot.querySelector('#pdf-inc-gluc').checked,
      includeBP: modalRoot.querySelector('#pdf-inc-bp').checked,
      includeHRWeight: modalRoot.querySelector('#pdf-inc-hrw').checked,
      includeDiary: modalRoot.querySelector('#pdf-inc-diary').checked,
      includeMeds: modalRoot.querySelector('#pdf-inc-meds').checked,
      includeActivity: modalRoot.querySelector('#pdf-inc-act').checked,
      includePatterns: modalRoot.querySelector('#pdf-inc-pat').checked,
      includeCharts: modalRoot.querySelector('#pdf-inc-charts').checked
    });
    if (ok) close();
  });
}
