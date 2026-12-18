/**
 * MediMenu AI — Smart Reminders Manager (js/reminders.js)
 * Categories: medication, glucose, bp, meal, activity, appointment.
 * Includes in-app alerts + opt-in browser notifications with explicit background limitation notice.
 */

import { getIsDemoMode, getReminders, saveReminders } from './storage.js';
import { escapeHTML, iconSVG, showToast } from './utils.js';

const REMINDER_CATEGORIES = [
  { id: 'medication', label: 'Medication Schedule' },
  { id: 'glucose', label: 'Blood Glucose Check' },
  { id: 'bp', label: 'Blood Pressure Recording' },
  { id: 'meal', label: 'Meal Timing' },
  { id: 'activity', label: 'Physical Activity' },
  { id: 'appointment', label: 'Health Appointment' }
];

export function renderRemindersView(container) {
  let editingId = null;
  let filterCat = 'all';

  function render() {
    const todayStr = new Date().toISOString().slice(0, 10);
    const isDemo = getIsDemoMode();
    const allReminders = getReminders();
    const reminders = filterCat === 'all' ? allReminders : allReminders.filter((r) => (r.category || 'medication') === filterCat);
    const editingItem = editingId ? allReminders.find((r) => r.id === editingId) : null;

    const notifSupported = typeof window !== 'undefined' && 'Notification' in window;
    const notifPerm = notifSupported ? window.Notification.permission : 'unsupported';

    const activePendingToday = allReminders.filter((r) => r.active && !(r.completedDates || []).includes(todayStr));

    container.innerHTML = `
      <div class="view-animate">
        <div class="panel-head" style="margin-bottom:18px;">
          <div>
            <h2 style="margin:0;">Smart Health & Dining Reminders</h2>
            <p class="form-hint" style="margin:4px 0 0;">
              Schedule medication, glucose checks, BP recordings, meals, activity & clinician appointments. ${isDemo ? '(Demo reminders shown)' : ''}
            </p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            ${notifSupported ? `
              <button type="button" class="btn btn-secondary btn-sm" id="rem-notif-perm-btn">
                ${iconSVG('bell', 15)} ${notifPerm === 'granted' ? 'Browser Alerts Enabled ✓' : notifPerm === 'denied' ? 'Browser Alerts Blocked' : 'Enable Browser Notifications'}
              </button>
            ` : ''}
            <button type="button" class="btn btn-soft btn-sm" id="rem-test-alert-btn">Test In-App Alert</button>
          </div>
        </div>

        <div class="medical-disclaimer" style="margin-bottom:18px;">
          ${iconSVG('alert', 18)}
          <div>
            <strong>Browser Notification Limitation Notice:</strong> Client-side web reminders run reliably only while your browser/site session is active. Closing your browser or putting the device to sleep can pause scheduled web alerts. Never rely solely on a website reminder for urgent medical schedules.
          </div>
        </div>

        ${activePendingToday.length > 0 ? `
          <section class="card" style="padding:16px 20px;margin-bottom:20px;border-left:4px solid var(--emerald);background:var(--mint-tint);">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
              <div>
                <strong style="color:var(--emerald-dark);">In-App Today Checklist (${activePendingToday.length} active item(s) pending)</strong>
                <div class="form-hint">Next: ${escapeHTML(activePendingToday[0].title || activePendingToday[0].medication)} at ${escapeHTML(activePendingToday[0].time)}</div>
              </div>
              <span class="badge badge-mint">Active In-App</span>
            </div>
          </section>
        ` : ''}

        <div class="dash-grid">
          <section class="card dash-panel">
            <h3>${editingItem ? 'Edit Reminder' : 'Create Reminder'}</h3>
            <form id="smart-reminder-form" class="form-grid" style="margin-top:12px;">
              <div class="form-group">
                <label class="form-label" for="sr-cat">Category</label>
                <select id="sr-cat" class="form-control">
                  ${REMINDER_CATEGORIES.map((c) => `
                    <option value="${c.id}" ${(editingItem?.category || 'medication') === c.id ? 'selected' : ''}>${escapeHTML(c.label)}</option>
                  `).join('')}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label" for="sr-time">Time *</label>
                <input id="sr-time" type="time" class="form-control" value="${escapeHTML(editingItem?.time || '08:30')}" required>
              </div>
              <div class="form-group form-group-full">
                <label class="form-label" for="sr-title">Reminder Title / Note *</label>
                <input id="sr-title" type="text" class="form-control" placeholder="e.g., 2-Hour Post-Lunch Glucose Check or Dr. Clinic Visit"
                  value="${escapeHTML(editingItem ? (editingItem.title || editingItem.medication || '') : '')}" required>
              </div>
              <div class="form-group form-group-full">
                <label class="form-label" for="sr-freq">Frequency</label>
                <select id="sr-freq" class="form-control">
                  ${['Daily', 'Weekdays', 'Twice daily', 'Weekly', 'One-time'].map((f) => `
                    <option value="${f}" ${(editingItem?.frequency || 'Daily') === f ? 'selected' : ''}>${f}</option>
                  `).join('')}
                </select>
              </div>
              <div class="form-group form-group-full" style="flex-direction:row;gap:10px;">
                <button type="submit" class="btn btn-primary">${editingItem ? 'Update Reminder' : 'Save Reminder'}</button>
                ${editingItem ? `<button type="button" class="btn btn-secondary" id="sr-cancel-edit">Cancel</button>` : ''}
              </div>
            </form>
          </section>

          <section class="card dash-panel">
            <div class="panel-head">
              <h3>Scheduled Reminders (${reminders.length})</h3>
              <select id="sr-filter-cat" class="form-control" style="padding:6px 10px;width:auto;">
                <option value="all">All Categories</option>
                ${REMINDER_CATEGORIES.map((c) => `<option value="${c.id}" ${filterCat === c.id ? 'selected' : ''}>${escapeHTML(c.label)}</option>`).join('')}
              </select>
            </div>

            ${reminders.length === 0 ? `
              <div class="empty-state">
                <h4>No reminders in this category</h4>
                <p>Add a reminder on the left to build your daily routine checklist.</p>
              </div>
            ` : `
              <div style="display:grid;gap:10px;max-height:420px;overflow-y:auto;">
                ${reminders.map((r) => {
                  const title = r.title || r.medication || 'Reminder';
                  const catLabel = REMINDER_CATEGORIES.find((c) => c.id === (r.category || 'medication'))?.label || 'General';
                  const doneToday = (r.completedDates || []).includes(todayStr);
                  return `
                    <div class="match-item-card" style="margin:0;">
                      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;">
                        <div>
                          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:4px;">
                            <span class="badge badge-info">${escapeHTML(catLabel)}</span>
                            <span class="badge ${r.active ? 'badge-mint' : 'badge-neutral'}">${r.active ? 'Enabled' : 'Paused'}</span>
                            ${doneToday ? `<span class="badge badge-mint">Completed Today ✓</span>` : ''}
                          </div>
                          <strong>${escapeHTML(title)}</strong>
                          <div class="form-hint">${escapeHTML(r.time)} • ${escapeHTML(r.frequency || 'Daily')}</div>
                        </div>
                        <div style="display:flex;gap:6px;flex-wrap:wrap;">
                          <button type="button" class="btn btn-soft btn-sm" data-sr-complete="${escapeHTML(r.id)}">${doneToday ? 'Undo' : 'Done ✓'}</button>
                          <button type="button" class="btn btn-secondary btn-sm" data-sr-toggle="${escapeHTML(r.id)}">${r.active ? 'Pause' : 'Enable'}</button>
                          <button type="button" class="btn btn-ghost btn-sm" data-sr-edit="${escapeHTML(r.id)}">Edit</button>
                          <button type="button" class="btn btn-ghost btn-sm" data-sr-del="${escapeHTML(r.id)}" aria-label="Delete">${iconSVG('trash', 15)}</button>
                        </div>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            `}
          </section>
        </div>
      </div>
    `;

    container.querySelector('#sr-filter-cat')?.addEventListener('change', (e) => {
      filterCat = e.target.value;
      render();
    });

    container.querySelector('#rem-notif-perm-btn')?.addEventListener('click', async () => {
      if (!notifSupported) return;
      try {
        const perm = await window.Notification.requestPermission();
        if (perm === 'granted') {
          showToast('Browser notifications enabled while this site is open.', 'success');
          new window.Notification('MediMenu AI Reminders Active', { body: 'In-session reminder notifications are enabled.' });
        } else {
          showToast('Notification permission declined. In-app reminders remain active.', 'warning');
        }
        render();
      } catch {
        showToast('Could not request notification permission in this browser.', 'warning');
      }
    });

    container.querySelector('#rem-test-alert-btn')?.addEventListener('click', () => {
      const msg = activePendingToday.length
        ? `Reminder Active: ${activePendingToday[0].title || activePendingToday[0].medication} (${activePendingToday[0].time})`
        : 'All scheduled reminders for today are up to date!';
      showToast(msg, 'info');
      if (notifSupported && window.Notification.permission === 'granted') {
        try { new window.Notification('MediMenu AI Reminder', { body: msg }); } catch { /* ignore */ }
      }
    });

    container.querySelector('#smart-reminder-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const category = container.querySelector('#sr-cat').value;
      const time = container.querySelector('#sr-time').value;
      const title = container.querySelector('#sr-title').value.trim();
      const frequency = container.querySelector('#sr-freq').value;
      if (!title || !time) return;

      const list = [...getReminders()];
      if (editingId) {
        const idx = list.findIndex((r) => r.id === editingId);
        if (idx !== -1) list[idx] = { ...list[idx], category, time, title, medication: title, frequency };
        editingId = null;
        showToast('Reminder updated.', 'success');
      } else {
        list.unshift({
          id: `rem-${Date.now()}`,
          category,
          title,
          medication: title,
          time,
          frequency,
          active: true,
          completedDates: []
        });
        showToast('Reminder scheduled!', 'success');
      }
      saveReminders(list);
      render();
    });

    container.querySelector('#sr-cancel-edit')?.addEventListener('click', () => { editingId = null; render(); });
    container.querySelectorAll('[data-sr-edit]').forEach((b) => {
      b.addEventListener('click', () => { editingId = b.getAttribute('data-sr-edit'); render(); });
    });
    container.querySelectorAll('[data-sr-toggle]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.getAttribute('data-sr-toggle');
        saveReminders(getReminders().map((r) => (r.id === id ? { ...r, active: !r.active } : r)));
        render();
      });
    });
    container.querySelectorAll('[data-sr-complete]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.getAttribute('data-sr-complete');
        saveReminders(getReminders().map((r) => {
          if (r.id !== id) return r;
          const dates = new Set(r.completedDates || []);
          if (dates.has(todayStr)) dates.delete(todayStr);
          else dates.add(todayStr);
          return { ...r, completedDates: [...dates] };
        }));
        render();
      });
    });
    container.querySelectorAll('[data-sr-del]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.getAttribute('data-sr-del');
        saveReminders(getReminders().filter((r) => r.id !== id));
        showToast('Reminder deleted.', 'warning');
        render();
      });
    });
  }

  render();
}
