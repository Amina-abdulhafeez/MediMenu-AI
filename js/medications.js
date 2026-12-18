/**
 * MediMenu AI — Editable Medication & Insulin Schedule Module (js/medications.js)
 * Cleanly separates:
 *   1. Current Prescribed Medication & Insulin Schedule (editable without rewriting past logs)
 *   2. Actual Medication Taken Today (user-confirmed only, duplicate-protected)
 *   3. Historical Medication Dose Records (immutable snapshots)
 * Strictly never calculates or recommends insulin units, extra tablets, or treatment changes.
 */

import { getMedDoseLogs, getMedications, loadProfile, saveMedDoseLogs, saveMedications, updateProfileCarePlan } from './storage.js';
import { confirmActionDialog, escapeHTML, iconSVG, showToast } from './utils.js';

export function normalizeMedication(raw) {
  if (!raw) return null;
  const treatmentType = raw.treatmentType || (raw.medType === 'Insulin' ? 'Insulin' : 'Oral Medication');
  const strength = raw.strength || (raw.amount && raw.unit && raw.unit !== 'units' ? `${raw.amount} ${raw.unit}` : '');
  const insulinUnits = raw.insulinUnits || (treatmentType === 'Insulin' ? raw.amount || '' : '');
  return {
    treatmentType,
    medType: raw.medType || (treatmentType === 'Insulin' ? 'Insulin' : 'Oral Tablet'),
    name: raw.name || '',
    strength,
    tabletQuantity: raw.tabletQuantity || (treatmentType !== 'Insulin' ? '1 tablet' : ''),
    insulinName: raw.insulinName || (treatmentType === 'Insulin' ? raw.name || '' : ''),
    insulinType: raw.insulinType || '',
    insulinUnits,
    morningDose: raw.morningDose || '',
    afternoonDose: raw.afternoonDose || '',
    eveningDose: raw.eveningDose || '',
    bedtimeDose: raw.bedtimeDose || '',
    amount: raw.amount || insulinUnits || strength || '',
    unit: raw.unit || (treatmentType === 'Insulin' ? 'units' : 'mg'),
    frequency: raw.frequency || 'Once daily',
    timing: raw.timing || '',
    reminderTime: raw.reminderTime || '08:00',
    effectiveDate: raw.effectiveDate || raw.startDate || new Date().toISOString().slice(0, 10),
    startDate: raw.startDate || raw.effectiveDate || new Date().toISOString().slice(0, 10),
    endDate: raw.endDate || '',
    instructions: raw.instructions || '',
    correctionPlanText: raw.correctionPlanText || '',
    conditionFocus: raw.conditionFocus || 'both',
    revisionCount: Number(raw.revisionCount) || 0,
    updatedAt: raw.updatedAt || '',
    ...raw
  };
}

export function summarizePrescribedSchedule(m) {
  const med = normalizeMedication(m);
  if (!med) return '';
  const slots = [];
  if (med.morningDose) slots.push(`Morning: ${med.morningDose}`);
  if (med.afternoonDose) slots.push(`Afternoon: ${med.afternoonDose}`);
  if (med.eveningDose) slots.push(`Evening: ${med.eveningDose}`);
  if (med.bedtimeDose) slots.push(`Bedtime: ${med.bedtimeDose}`);
  if (slots.length) return slots.join(' | ');
  if (med.treatmentType === 'Insulin') {
    return `${med.insulinUnits || med.amount} ${med.unit || 'units'}${med.timing ? ` (${med.timing})` : ''}`;
  }
  return `${med.tabletQuantity ? `${med.tabletQuantity} ` : ''}${med.strength || `${med.amount} ${med.unit}`}`.trim();
}

export function getNextMedicationSummary(medsRaw, doseLogs) {
  const meds = (medsRaw || []).map(normalizeMedication);
  const logs = doseLogs || [];
  const lastLog = logs.find((d) => d.status === 'taken') || logs[0] || null;
  const lastMedName = lastLog
    ? (lastLog.medNameSnapshot || meds.find((m) => m.id === lastLog.medicationId)?.name || 'Recorded Dose')
    : null;

  const nowHM = new Date().toTimeString().slice(0, 5);
  const withTime = meds
    .filter((m) => m.reminderTime)
    .sort((a, b) => a.reminderTime.localeCompare(b.reminderTime));
  const upcoming = withTime.find((m) => m.reminderTime >= nowHM) || withTime[0] || null;

    const withInsulin = meds.filter((m) => m.treatmentType === 'Insulin').map((m) => m.id);
  const lastInsulinLog = logs.find((d) => d.status === 'taken' && (withInsulin.includes(d.medicationId) || /insulin/i.test(d.medNameSnapshot || ''))) || null;

  return {
    lastLog,
    lastMedName,
    lastInsulinLog,
    nextScheduled: upcoming
  };
}

/**
 * Records an actual medication status event while preserving an immutable snapshot
 * of medication name and dose taken, and preventing duplicate 'taken' logs on the same date/slot.
 */
export function recordMedicationEvent({
  medId,
  med = null,
  status = 'taken',
  timeSlot = 'daily',
  actualDoseText = '',
  actualTime = '',
  mealId = null,
  doseLogsInput = null,
  dateStr = null
}) {
  const date = dateStr || new Date().toISOString().slice(0, 10);
  const current = [...(doseLogsInput !== null ? doseLogsInput : getMedDoseLogs())];
  const resolvedMed = med ? normalizeMedication(med) : normalizeMedication((getMedications() || []).find((x) => x.id === medId));

  const existing = current.find(
    (d) => d.medicationId === medId && d.date === date && (d.timeSlot || 'daily') === timeSlot
  );
  if (existing && existing.status === 'taken' && status === 'taken') {
    return { duplicateBlocked: true, logs: current };
  }

  const timeNow = actualTime || new Date().toTimeString().slice(0, 5);
  const loggedAt = `${date} ${timeNow}`;
  const snapshotName = resolvedMed
    ? `${resolvedMed.name}${resolvedMed.strength ? ` (${resolvedMed.strength})` : ''}`
    : 'Recorded Medication';
  const snapshotDose = actualDoseText || (resolvedMed ? summarizePrescribedSchedule(resolvedMed) : '');

  if (existing) {
    existing.status = status;
    existing.loggedAt = loggedAt;
    existing.doseTaken = snapshotDose || existing.doseTaken;
    existing.medNameSnapshot = existing.medNameSnapshot || snapshotName;
    if (mealId) existing.mealId = mealId;
  } else {
    current.unshift({
      id: `dl-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      medicationId: medId,
      medNameSnapshot: snapshotName,
      doseTaken: snapshotDose,
      timeSlot,
      mealId: mealId || null,
      date,
      status,
      loggedAt
    });
  }

  if (doseLogsInput === null) saveMedDoseLogs(current);
  return { duplicateBlocked: false, logs: current };
}

export function saveOrUpdateMedicationSchedule(formPayload, editingId = null) {
  const meds = [...getMedications()];
  const todayStr = new Date().toISOString().slice(0, 10);
  const treatmentType = formPayload.treatmentType || 'Oral Medication';
  const isInsulin = treatmentType === 'Insulin';

  const normalized = normalizeMedication({
    id: editingId || `med-${Date.now()}`,
    treatmentType,
    medType: isInsulin ? 'Insulin' : 'Oral Tablet',
    name: isInsulin ? (formPayload.insulinName || formPayload.name) : formPayload.name,
    strength: formPayload.strength || '',
    tabletQuantity: formPayload.tabletQuantity || '',
    insulinName: formPayload.insulinName || '',
    insulinType: formPayload.insulinType || '',
    insulinUnits: formPayload.insulinUnits || '',
    morningDose: formPayload.morningDose || '',
    afternoonDose: formPayload.afternoonDose || '',
    eveningDose: formPayload.eveningDose || '',
    bedtimeDose: formPayload.bedtimeDose || '',
    amount: isInsulin ? (formPayload.insulinUnits || formPayload.strength) : (formPayload.strength || formPayload.tabletQuantity),
    unit: isInsulin ? 'units' : (formPayload.strength?.includes('mcg') ? 'mcg' : 'mg'),
    frequency: formPayload.frequency || 'Custom schedule',
    timing: formPayload.timing || '',
    reminderTime: formPayload.reminderTime || '08:00',
    effectiveDate: formPayload.effectiveDate || todayStr,
    startDate: formPayload.effectiveDate || todayStr,
    endDate: formPayload.endDate || '',
    instructions: formPayload.instructions || '',
    correctionPlanText: formPayload.correctionPlanText || '',
    updatedAt: new Date().toISOString()
  });

  if (editingId) {
    const idx = meds.findIndex((x) => x.id === editingId);
    if (idx !== -1) {
      normalized.revisionCount = (Number(meds[idx].revisionCount) || 0) + 1;
      meds[idx] = normalized;
    } else {
      meds.unshift(normalized);
    }
  } else {
    normalized.revisionCount = 0;
    meds.unshift(normalized);
  }

  saveMedications(meds);
  return normalized;
}

/**
 * Renders the upgraded Part 2 Medication & Insulin Management panel inside containerEl.
 */
export function renderMedicationSubmodule(containerEl, { onUpdated, uiState }) {
  const meds = (getMedications() || []).map(normalizeMedication);
  const doseLogs = getMedDoseLogs() || [];
  const todayStr = new Date().toISOString().slice(0, 10);
  const todayTakenCount = meds.filter((m) => doseLogs.some((d) => d.medicationId === m.id && d.date === todayStr && d.status === 'taken')).length;
  const adherencePct = meds.length ? Math.round((todayTakenCount / meds.length) * 100) : null;

  const editingMed = uiState.editingMedId ? meds.find((m) => m.id === uiState.editingMedId) : null;
  const fTreatment = editingMed?.treatmentType || uiState.draftTreatmentType || 'Oral Medication';

  containerEl.innerHTML = `
    <div class="medical-disclaimer" style="margin-bottom:18px;">
      ${iconSVG('shield', 18)}
      <div>
        <strong>Prescription Safety Boundary:</strong> Track ONLY your existing prescribed medications and insulin schedules. MediMenu AI never calculates, recommends, or adjusts insulin units or tablet doses based on food, glucose, or blood pressure readings. Editing a prescription preserves all past dose logs unchanged.
      </div>
    </div>

    <div class="dash-grid">
      <!-- 1. Add / Edit Prescribed Medication & Insulin Form -->
      <section class="card dash-panel">
        <div class="panel-head" style="margin-bottom:10px;">
          <h3 style="margin:0;">${editingMed ? `Edit Prescribed Schedule: ${escapeHTML(editingMed.name)}` : 'Add Prescribed Medication / Insulin'}</h3>
          ${editingMed ? `<button type="button" class="btn btn-secondary btn-sm" id="med-cancel-edit-btn">Cancel Edit</button>` : ''}
        </div>
        <p class="form-hint" style="margin:0 0 12px;">
          ${editingMed ? 'Updating this schedule saves your new prescription effective date while keeping historical taken-dose logs intact.' : 'Enter details exactly as printed on your clinician prescription.'}
        </p>

        <form id="med-schedule-form-v4" class="form-grid">
          <div class="form-group">
            <label class="form-label" for="med4-treatment">Treatment Type *</label>
            <select id="med4-treatment" class="form-control">
              <option value="Oral Medication" ${fTreatment === 'Oral Medication' ? 'selected' : ''}>Oral Medication (Tablet / Capsule)</option>
              <option value="Insulin" ${fTreatment === 'Insulin' ? 'selected' : ''}>Insulin</option>
              <option value="Other Prescribed" ${fTreatment === 'Other Prescribed' ? 'selected' : ''}>Other Prescribed Therapy</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="med4-effective">Prescription Effective Date</label>
            <input id="med4-effective" type="date" class="form-control" value="${escapeHTML(editingMed?.effectiveDate || todayStr)}">
          </div>

          <div class="form-group">
            <label class="form-label" for="med4-name">Medication Name *</label>
            <input id="med4-name" type="text" class="form-control" value="${escapeHTML(editingMed?.name || '')}" placeholder="e.g., Metformin, Atorvastatin, Lisinopril" required>
          </div>
          <div class="form-group">
            <label class="form-label" for="med4-strength">Medication Strength</label>
            <input id="med4-strength" type="text" class="form-control" value="${escapeHTML(editingMed?.strength || '')}" placeholder="e.g., 500 mg, 20 mg, 100 IU/mL">
          </div>

          <div class="form-group">
            <label class="form-label" for="med4-qty">Prescribed Tablet Quantity</label>
            <input id="med4-qty" type="text" class="form-control" value="${escapeHTML(editingMed?.tabletQuantity || '')}" placeholder="e.g., 1 tablet, 0.5 tablet">
          </div>
          <div class="form-group">
            <label class="form-label" for="med4-timing">Prescribed Timing</label>
            <input id="med4-timing" type="text" class="form-control" value="${escapeHTML(editingMed?.timing || '')}" placeholder="e.g., Before meals / With dinner">
          </div>

          ${fTreatment === 'Insulin' ? `
            <div class="form-group">
              <label class="form-label" for="med4-ins-name">Insulin Name</label>
              <input id="med4-ins-name" type="text" class="form-control" value="${escapeHTML(editingMed?.insulinName || '')}" placeholder="e.g., Insulin Glargine / Rapid Pen">
            </div>
            <div class="form-group">
              <label class="form-label" for="med4-ins-type">Insulin Type</label>
              <select id="med4-ins-type" class="form-control">
                ${['', 'Long-acting basal', 'Rapid-acting bolus', 'Intermediate (NPH)', 'Premixed'].map((t) => `<option value="${t}" ${editingMed?.insulinType === t ? 'selected' : ''}>${t || '-- Select Insulin Type --'}</option>`).join('')}
              </select>
            </div>
            <div class="form-group form-group-full">
              <label class="form-label" for="med4-ins-units">Prescribed Insulin Units (Per Doctor Order)</label>
              <input id="med4-ins-units" type="text" class="form-control" value="${escapeHTML(editingMed?.insulinUnits || '')}" placeholder="e.g., 10 units">
            </div>
          ` : ''}

          <div class="form-group">
            <label class="form-label" for="med4-am">Morning Prescribed Dose</label>
            <input id="med4-am" type="text" class="form-control" value="${escapeHTML(editingMed?.morningDose || '')}" placeholder="e.g., 1 tablet or 6 units">
          </div>
          <div class="form-group">
            <label class="form-label" for="med4-aft">Afternoon Prescribed Dose</label>
            <input id="med4-aft" type="text" class="form-control" value="${escapeHTML(editingMed?.afternoonDose || '')}" placeholder="Optional">
          </div>
          <div class="form-group">
            <label class="form-label" for="med4-eve">Evening Prescribed Dose</label>
            <input id="med4-eve" type="text" class="form-control" value="${escapeHTML(editingMed?.eveningDose || '')}" placeholder="e.g., 1 tablet">
          </div>
          <div class="form-group">
            <label class="form-label" for="med4-bed">Bedtime Prescribed Dose</label>
            <input id="med4-bed" type="text" class="form-control" value="${escapeHTML(editingMed?.bedtimeDose || '')}" placeholder="e.g., 10 units">
          </div>

          <div class="form-group">
            <label class="form-label" for="med4-freq">Frequency</label>
            <input id="med4-freq" type="text" class="form-control" value="${escapeHTML(editingMed?.frequency || 'Once daily')}" placeholder="Once daily / Twice daily / Custom">
          </div>
          <div class="form-group">
            <label class="form-label" for="med4-rem">Next Reminder Time</label>
            <input id="med4-rem" type="time" class="form-control" value="${escapeHTML(editingMed?.reminderTime || '08:00')}">
          </div>

          <div class="form-group form-group-full">
            <label class="form-label" for="med4-instr">Doctor-Provided Instructions (Optional)</label>
            <input id="med4-instr" type="text" class="form-control" value="${escapeHTML(editingMed?.instructions || '')}" placeholder="Copy notes from prescription">
          </div>

          <div class="form-group form-group-full">
            <label class="form-label" for="med4-corr-plan">Saved Clinician Correction Plan (Verbatim, Optional)</label>
            <textarea id="med4-corr-plan" rows="2" class="form-control" placeholder="Paste your clinician's written correction plan or hypoglycemia protocol verbatim (never modified or recalculated by AI)">${escapeHTML(editingMed?.correctionPlanText || '')}</textarea>
          </div>

          <div class="form-group form-group-full" style="flex-direction:row;gap:8px;">
            <button type="submit" class="btn btn-primary">${iconSVG(editingMed ? 'check' : 'plus', 16)} ${editingMed ? 'Update Prescribed Schedule' : 'Save Prescribed Schedule'}</button>
          </div>
        </form>
      </section>

      <!-- Right Column: 1. Current Schedule + 2. Actual Taken Today + 3. Verbatim Plan + 4. Historical Records -->
      <div style="display:grid;gap:18px;align-content:start;">
        <section class="card dash-panel">
          <div class="panel-head">
            <h3 style="margin:0;">1. Current Schedule &amp; 2. Actual Taken Today</h3>
            <span class="badge badge-mint">${adherencePct !== null ? `${adherencePct}% Logged Taken Today` : 'No Schedules'}</span>
          </div>

          ${meds.length === 0 ? `<div class="empty-state"><p>Add your prescribed medication or insulin schedule on the left.</p></div>` : `
            <div style="display:grid;gap:12px;">
              ${meds.map((m) => {
                const todayLogs = doseLogs.filter((d) => d.medicationId === m.id && d.date === todayStr);
                const latestToday = todayLogs[0];
                const curStatus = latestToday?.status || 'pending';
                const lastEver = doseLogs.find((d) => d.medicationId === m.id && d.status === 'taken');
                return `
                  <div class="match-item-card" style="margin:0;">
                    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap;">
                      <div>
                        <strong>${escapeHTML(m.name)}</strong>
                        ${m.strength ? `<span class="badge badge-neutral" style="margin-left:4px;">${escapeHTML(m.strength)}</span>` : ''}
                        <span class="badge badge-info" style="margin-left:4px;">${escapeHTML(m.treatmentType)}</span>
                        <div class="form-hint" style="margin-top:4px;">${escapeHTML(summarizePrescribedSchedule(m))}</div>
                        <div class="form-hint">
                          Timing: ${escapeHTML(m.timing || m.frequency)} • Reminder ${escapeHTML(m.reminderTime)} • Effective ${escapeHTML(m.effectiveDate)}
                          ${m.revisionCount > 0 ? ` • Edited (${m.revisionCount}x)` : ''}
                        </div>
                        <div class="form-hint">Last taken record: ${lastEver ? `${escapeHTML(lastEver.loggedAt)} (${escapeHTML(lastEver.doseTaken || 'Logged')})` : 'None recorded yet'}</div>
                        ${m.instructions ? `<div class="form-hint" style="color:var(--emerald-dark);font-weight:600;margin-top:2px;">Doctor note: ${escapeHTML(m.instructions)}</div>` : ''}
                        ${m.correctionPlanText ? `<div class="form-hint" style="margin-top:2px;"><strong>Verbatim correction note:</strong> ${escapeHTML(m.correctionPlanText)}</div>` : ''}
                      </div>
                      <div style="display:flex;gap:4px;">
                        <button type="button" class="btn btn-secondary btn-sm" data-edit-med="${escapeHTML(m.id)}" title="Edit medication prescription">${iconSVG('edit', 14)} Edit Medication</button>
                        <button type="button" class="btn btn-ghost btn-sm" data-del-med="${escapeHTML(m.id)}" title="Delete schedule" aria-label="Delete schedule">${iconSVG('trash', 15)}</button>
                      </div>
                    </div>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px;align-items:center;">
                      <span class="form-hint" style="font-weight:600;">Actual today:</span>
                      ${['taken', 'not_taken', 'skipped', 'pending'].map((st) => `
                        <button type="button" class="portion-btn ${curStatus === st ? 'active' : ''}" data-med4-status="${escapeHTML(m.id)}:${st}">
                          ${st.replace('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
                        </button>
                      `).join('')}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          `}
          ${meds.length ? `
            <form id="med-actual-log-form" class="card" style="padding:14px;background:var(--bg-subtle);margin-top:14px;">
              <strong style="display:block;font-size:0.88rem;margin-bottom:8px;">Record Specific Dose Taken &amp; Administration Time</strong>
              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;align-items:end;">
                <div>
                  <label class="form-label" for="act-dose-med">Medication</label>
                  <select id="act-dose-med" class="form-control">
                    ${meds.map((m) => `<option value="${escapeHTML(m.id)}">${escapeHTML(m.name)}</option>`).join('')}
                  </select>
                </div>
                <div>
                  <label class="form-label" for="act-dose-amt">Actual Dose Taken</label>
                  <input id="act-dose-amt" type="text" class="form-control" placeholder="e.g., 10 units / 500 mg">
                </div>
                <div>
                  <label class="form-label" for="act-dose-time">Admin Time</label>
                  <input id="act-dose-time" type="time" class="form-control" value="${new Date().toTimeString().slice(0, 5)}">
                </div>
                <div>
                  <label class="form-label" for="act-dose-slot">Time Slot</label>
                  <select id="act-dose-slot" class="form-control">
                    <option value="morning">Morning</option>
                    <option value="afternoon">Afternoon</option>
                    <option value="evening">Evening</option>
                    <option value="bedtime">Bedtime</option>
                    <option value="meal">With Meal</option>
                  </select>
                </div>
                <button type="submit" class="btn btn-primary btn-sm">Log Dose</button>
              </div>
            </form>
          ` : ''}
        </section>

        <section class="card dash-panel">
          <div class="panel-head" style="margin-bottom:10px;">
            <h3 style="margin:0;">Clinician Care Plan &amp; Correction Instructions (Verbatim)</h3>
          </div>
          <form id="med-verbatim-care-form" style="display:grid;gap:10px;">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
              <div>
                <label class="form-label" for="care-clinician-name">Clinician Name</label>
                <input id="care-clinician-name" type="text" class="form-control" value="${escapeHTML(loadProfile()?.verbatimCarePlan?.clinicianName || '')}" placeholder="e.g., Dr. A. Khan">
              </div>
              <div>
                <label class="form-label" for="care-clinician-phone">Clinic Phone</label>
                <input id="care-clinician-phone" type="text" class="form-control" value="${escapeHTML(loadProfile()?.verbatimCarePlan?.clinicianPhone || '')}" placeholder="Optional phone number">
              </div>
            </div>
            <div>
              <label class="form-label" for="care-verbatim-corr">Glucose Correction Plan / Protocol (Verbatim)</label>
              <textarea id="care-verbatim-corr" rows="2" class="form-control" placeholder="Save your doctor's exact written instructions verbatim">${escapeHTML(loadProfile()?.verbatimCarePlan?.correctionPlanVerbatim || '')}</textarea>
            </div>
            <div>
              <button type="submit" class="btn btn-soft btn-sm">${iconSVG('check', 15)} Save Verbatim Plan</button>
            </div>
          </form>
        </section>

        <section class="card dash-panel">
          <div class="panel-head" style="margin-bottom:10px;">
            <h3 style="margin:0;">3. Historical Medication Dose Records (${doseLogs.length})</h3>
            <span class="form-hint">Preserved even after prescription edits</span>
          </div>
          <div style="display:grid;gap:8px;max-height:240px;overflow-y:auto;">
            ${doseLogs.slice(0, 15).map((dl) => {
              const liveMed = meds.find((m) => m.id === dl.medicationId);
              const label = dl.medNameSnapshot || liveMed?.name || 'Medication';
              return `
                <div class="manual-dish-item">
                  <div>
                    <strong>${escapeHTML(label)}</strong>
                    ${dl.doseTaken ? `<span class="form-hint"> • Dose: ${escapeHTML(dl.doseTaken)}</span>` : ''}
                    <div class="form-hint">${escapeHTML(dl.loggedAt)}${dl.timeSlot ? ` • Slot: ${escapeHTML(dl.timeSlot)}` : ''}</div>
                  </div>
                  <div style="display:flex;align-items:center;gap:6px;">
                    <span class="badge ${dl.status === 'taken' ? 'badge-mint' : dl.status === 'skipped' ? 'badge-amber' : 'badge-neutral'}">${escapeHTML(dl.status.replace('_', ' '))}</span>
                    <button type="button" class="btn btn-ghost btn-sm" data-del-doselog="${escapeHTML(dl.id)}" aria-label="Delete dose record">${iconSVG('trash', 14)}</button>
                  </div>
                </div>
              `;
            }).join('') || '<span class="form-hint">No medication dose history recorded yet.</span>'}
          </div>
        </section>
      </div>
    </div>
  `;

  // Re-render form smoothly when switching Oral Medication <-> Insulin
  containerEl.querySelector('#med4-treatment')?.addEventListener('change', (e) => {
    uiState.draftTreatmentType = e.target.value;
    renderMedicationSubmodule(containerEl, { onUpdated, uiState });
  });

  containerEl.querySelector('#med-cancel-edit-btn')?.addEventListener('click', () => {
    uiState.editingMedId = null;
    uiState.draftTreatmentType = null;
    renderMedicationSubmodule(containerEl, { onUpdated, uiState });
  });

  containerEl.querySelector('#med-schedule-form-v4')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const treatmentType = containerEl.querySelector('#med4-treatment').value;
    const payload = {
      treatmentType,
      name: containerEl.querySelector('#med4-name').value.trim(),
      strength: containerEl.querySelector('#med4-strength').value.trim(),
      tabletQuantity: containerEl.querySelector('#med4-qty').value.trim(),
      timing: containerEl.querySelector('#med4-timing').value.trim(),
      insulinName: containerEl.querySelector('#med4-ins-name')?.value.trim() || '',
      insulinType: containerEl.querySelector('#med4-ins-type')?.value || '',
      insulinUnits: containerEl.querySelector('#med4-ins-units')?.value.trim() || '',
      morningDose: containerEl.querySelector('#med4-am').value.trim(),
      afternoonDose: containerEl.querySelector('#med4-aft').value.trim(),
      eveningDose: containerEl.querySelector('#med4-eve').value.trim(),
      bedtimeDose: containerEl.querySelector('#med4-bed').value.trim(),
      frequency: containerEl.querySelector('#med4-freq').value.trim(),
      reminderTime: containerEl.querySelector('#med4-rem').value,
      effectiveDate: containerEl.querySelector('#med4-effective').value,
      instructions: containerEl.querySelector('#med4-instr').value.trim(),
      correctionPlanText: containerEl.querySelector('#med4-corr-plan')?.value.trim() || ''
    };

    if (!payload.name) {
      showToast('Please enter a medication name.', 'error');
      return;
    }

    const saved = saveOrUpdateMedicationSchedule(payload, uiState.editingMedId);
    showToast(
      uiState.editingMedId
        ? `Updated ${saved.name} schedule — historical dose records retained.`
        : `Added ${saved.name} to prescribed schedule.`,
      'success'
    );
    uiState.editingMedId = null;
    uiState.draftTreatmentType = null;
    onUpdated();
  });

  containerEl.querySelectorAll('[data-edit-med]').forEach((btn) => {
    btn.addEventListener('click', () => {
      uiState.editingMedId = btn.getAttribute('data-edit-med');
      uiState.draftTreatmentType = null;
      renderMedicationSubmodule(containerEl, { onUpdated, uiState });
      containerEl.querySelector('#med4-name')?.focus();
    });
  });

  containerEl.querySelectorAll('[data-del-med]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-del-med');
      const tgt = meds.find((m) => m.id === id);
      const ok = await confirmActionDialog({
        title: 'Delete Medication Schedule?',
        message: `Remove "${tgt?.name || 'this schedule'}" from your current prescribed list? Past logged doses remain in history unless deleted separately.`
      });
      if (!ok) return;
      saveMedications(getMedications().filter((m) => m.id !== id));
      if (uiState.editingMedId === id) uiState.editingMedId = null;
      showToast('Medication schedule deleted.', 'warning');
      onUpdated();
    });
  });

  containerEl.querySelectorAll('[data-med4-status]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [medId, st] = btn.getAttribute('data-med4-status').split(':');
      const medObj = meds.find((m) => m.id === medId);
      const res = recordMedicationEvent({ medId, med: medObj, status: st, timeSlot: 'daily' });
      if (res.duplicateBlocked) {
        showToast('Duplicate dose blocked: this schedule is already marked Taken today.', 'warning');
      } else {
        showToast(`Recorded actual medication status: "${st.replace('_', ' ')}".`, 'success');
        onUpdated();
      }
    });
  });

  containerEl.querySelector('#med-actual-log-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const medId = containerEl.querySelector('#act-dose-med').value;
    const amt = containerEl.querySelector('#act-dose-amt').value.trim();
    const tm = containerEl.querySelector('#act-dose-time').value;
    const slot = containerEl.querySelector('#act-dose-slot').value;
    const medObj = meds.find((m) => m.id === medId);
    const res = recordMedicationEvent({
      medId,
      med: medObj,
      status: 'taken',
      timeSlot: slot,
      actualDoseText: amt || undefined,
      actualTime: tm
    });
    if (res.duplicateBlocked) {
      showToast(`Duplicate blocked: "${slot}" slot for ${medObj?.name || 'medication'} is already logged Taken today.`, 'warning');
      return;
    }
    showToast(`Recorded actual dose for ${medObj?.name || 'medication'} at ${tm}.`, 'success');
    onUpdated();
  });

  containerEl.querySelector('#med-verbatim-care-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    updateProfileCarePlan({
      verbatimCarePlan: {
        clinicianName: containerEl.querySelector('#care-clinician-name').value.trim(),
        clinicianPhone: containerEl.querySelector('#care-clinician-phone').value.trim(),
        correctionPlanVerbatim: containerEl.querySelector('#care-verbatim-corr').value.trim()
      }
    });
    showToast('Saved clinician-provided care instructions verbatim.', 'success');
    onUpdated();
  });

  containerEl.querySelectorAll('[data-del-doselog]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-del-doselog');
      const ok = await confirmActionDialog({
        title: 'Delete Dose History Entry?',
        message: 'Permanently delete this historical medication log record?'
      });
      if (!ok) return;
      saveMedDoseLogs(getMedDoseLogs().filter((dl) => dl.id !== id));
      showToast('Dose history record deleted.', 'warning');
      onUpdated();
    });
  });
}
