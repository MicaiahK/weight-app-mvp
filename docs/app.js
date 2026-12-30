// ===== LocalStorage key =====
const KEY = "appState_v1";

// ===== Default state =====
function defaultState() {
  return {
    settings: {
      unit: "lbs",
      targetRateLbsPerWeek: 1.0,  // positive number
      toleranceLbs: 0.5,
      // for bi-weekly changes:
      toleranceLastChangedAt: null, // timestamp ms
      toleranceChangeHistory: [] // { atMs, value, effectiveForWeekStartISO }
    },
    weights: [], // { atMs, weightLbs }
    weeklyCheckins: {} // { [weekStartISO]: { finalized: bool, status, reasonCategoryIds, reasonText, computedAtMs } }
  };
}

function loadState() {
  const raw = localStorage.getItem(KEY);
  if (!raw) {
    const s = defaultState();
    localStorage.setItem(KEY, JSON.stringify(s));
    return s;
  }
  try {
    return { ...defaultState(), ...JSON.parse(raw) };
  } catch {
    const s = defaultState();
    localStorage.setItem(KEY, JSON.stringify(s));
    return s;
  }
}

function saveState(state) {
  localStorage.setItem(KEY, JSON.stringify(state));
}

// ===== Date helpers (device local timezone) =====
function toLocalDateParts(d) {
  return {
    y: d.getFullYear(),
    m: d.getMonth(),
    day: d.getDate(),
  };
}

function getWeekStartMondayLocal(now) {
  // week is Mon..Sun; Monday at 00:00 local
  const d = new Date(now);
  d.setHours(0,0,0,0);

  // JS weekday: Sun=0, Mon=1, ... Sat=6
  const weekday = d.getDay();
  const diffToMonday = (weekday === 0) ? -6 : (1 - weekday);
  d.setDate(d.getDate() + diffToMonday);
  return d;
}

function isoDateLocal(d) {
  // returns YYYY-MM-DD based on local time
  const y = d.getFullYear();
  const m = String(d.getMonth()+1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function addDaysLocal(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function getSunday8pmForWeekStart(weekStartMonday) {
  // weekStartMonday + 6 days at 20:00 local
  const sunday = addDaysLocal(weekStartMonday, 6);
  sunday.setHours(20,0,0,0);
  return sunday;
}

function isFinalNow(now) {
  const weekStart = getWeekStartMondayLocal(now);
  const cutoff = getSunday8pmForWeekStart(weekStart);
  return now >= cutoff;
}

// ===== Math helpers =====
function avg(arr) {
  if (!arr.length) return null;
  return arr.reduce((a,b)=>a+b,0) / arr.length;
}

function computeToleranceEffectiveForWeek(state, weekStartMonday) {
  // Bi-weekly change rule + "apply next week"
  // We store history as effectiveForWeekStartISO at the time of change.
  const weekISO = isoDateLocal(weekStartMonday);

  // Find the last tolerance record whose effective week <= this week
  // Since we apply "next week", it will match exactly.
  const hist = state.settings.toleranceChangeHistory || [];
  const record = hist
    .filter(x => x.effectiveForWeekStartISO === weekISO)
    .slice(-1)[0];

  return record ? record.value : state.settings.toleranceLbs;
}

// ===== Weekly computation =====
function computeWeeklyCheckin(state, now = new Date()) {
  const weekStartMonday = getWeekStartMondayLocal(now);
  const weekStartISO = isoDateLocal(weekStartMonday);

  const prevWeekStart = addDaysLocal(weekStartMonday, -7);
  const prevWeekStartMs = prevWeekStart.getTime();
  const weekStartMs = weekStartMonday.getTime();
  const weekEndMs = addDaysLocal(weekStartMonday, 7).getTime();

  const weightsThis = state.weights.filter(w => {
    return w.atMs >= weekStartMs && w.atMs < weekEndMs;
  }).map(w => w.weightLbs);

  const weightsPrev = state.weights.filter(w => {
    return w.atMs >= prevWeekStartMs && w.atMs < weekStartMs;
  }).map(w => w.weightLbs);

  const thisWeekAvg = avg(weightsThis);
  const lastWeekAvg = avg(weightsPrev);

  const toleranceUsed = computeToleranceEffectiveForWeek(state, weekStartMonday);

  const targetRate = Number(state.settings.targetRateLbsPerWeek || 0);
  const weeklyExpectedChange = -Math.abs(targetRate); // lbs/week loss
  const expectedAvg = (lastWeekAvg == null) ? null : (lastWeekAvg + weeklyExpectedChange);

  const finalCutoff = getSunday8pmForWeekStart(weekStartMonday);
  const finalNow = now >= finalCutoff;
  const evaluationPhase = finalNow ? "FINAL" : "PREVIEW";

  let status = null;
  if (thisWeekAvg == null || expectedAvg == null) {
    status = "WEIGHT_MISSING";
  } else {
    const threshold = expectedAvg + toleranceUsed;
    status = (thisWeekAvg <= threshold) ? "ON_TRACK" : "MISSED";
  }

  return {
    weekStartMonday,
    weekStartISO,
    evaluationPhase,
    thisWeekAvg,
    lastWeekAvg,
    toleranceUsed,
    expectedAvg,
    status
  };
}

// ===== UI =====
const el = (id) => document.getElementById(id);

function renderSummary(state) {
  const now = new Date();
  const c = computeWeeklyCheckin(state, now);

  const saved = state.weeklyCheckins[c.weekStartISO] || null;
  const alreadyFinalized = saved?.finalized === true;

  const phaseLine = `Phase: ${c.evaluationPhase}${c.evaluationPhase === "FINAL" ? "" : " (preview only)"}`;
  const statusColor = c.status === "ON_TRACK" ? "var(--accent)" : (c.status === "MISSED" ? "var(--danger)" : "var(--muted)");

  el("checkinSummary").innerHTML = `
    <div><b>Week:</b> ${c.weekStartISO} (Mon–Sun)</div>
    <div><b>${phaseLine}</b></div>
    <div style="margin-top:6px">
      <div><b>Status:</b> <span style="color:${statusColor};font-weight:800">${c.status}</span></div>
      <div class="muted small">This week avg: ${c.thisWeekAvg == null ? "—" : c.thisWeekAvg.toFixed(2)} lbs</div>
      <div class="muted small">Last week avg: ${c.lastWeekAvg == null ? "—" : c.lastWeekAvg.toFixed(2)} lbs</div>
      <div class="muted small">Expected avg: ${c.expectedAvg == null ? "—" : c.expectedAvg.toFixed(2)} lbs</div>
      <div class="muted small">Tolerance used: ${c.toleranceUsed.toFixed(2)} lbs</div>
      ${
        alreadyFinalized
          ? `<div class="muted small">Reason already submitted for this week.</div>`
          : (c.evaluationPhase === "FINAL" && c.status === "MISSED")
            ? `<div class="muted small">Open check-in to submit your reason.</div>`
            : ``
      }
    </div>
  `;
}

function initSettingsUI(state) {
  el("targetRate").value = state.settings.targetRateLbsPerWeek;
  el("tolerance").value = state.settings.toleranceLbs;
}

function setMsg(msg, isError=false) {
  const m = el("saveMsg");
  m.textContent = msg;
  m.style.color = isError ? "var(--danger)" : "var(--muted)";
}

function formatDateTimeLocal(d) {
  // datetime-local expects "YYYY-MM-DDTHH:mm"
  const pad = (n) => String(n).padStart(2,"0");
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function initWeightTime() {
  const now = new Date();
  el("weightAt").value = formatDateTimeLocal(now);
}

function saveSettings(state) {
  const newTarget = Number(el("targetRate").value);
  const newTol = Number(el("tolerance").value);

  // enforce bi-weekly tolerance change rule (apply next week)
  const now = Date.now();
  const lastChangedAt = state.settings.toleranceLastChangedAt; // ms or null

  // check if tolerance changed
  const oldTol = Number(state.settings.toleranceLbs);

  state.settings.targetRateLbsPerWeek = newTarget;

  if (!Number.isFinite(newTol) || newTol < 0) {
    setMsg("Tolerance must be >= 0", true);
    return;
  }

  if (Math.abs(newTol - oldTol) > 1e-9) {
    if (lastChangedAt && (now < lastChangedAt + 14*24*60*60*1000)) {
      setMsg("Tolerance can only be changed once every 2 weeks.", true);
      return;
    }
    // apply next week
    const nowDate = new Date();
    const weekStart = getWeekStartMondayLocal(nowDate);
    const nextWeekStart = addDaysLocal(weekStart, 7);

    state.settings.toleranceLbs = oldTol; // keep old until effective next week
    state.settings.toleranceLastChangedAt = now;
    state.settings.toleranceChangeHistory = state.settings.toleranceChangeHistory || [];
    state.settings.toleranceChangeHistory.push({
      atMs: now,
      value: newTol,
      effectiveForWeekStartISO: isoDateLocal(nextWeekStart)
    });
  }

  saveState(state);
  setMsg("Saved.", false);
}

const REASONS = [
  { id: "MISS_WORKOUTS", label: "Missed workouts" },
  { id: "NUTRITION_OFF_TRACK", label: "Nutrition off" },
  { id: "POOR_SLEEP", label: "Poor sleep" },
  { id: "INCONSISTENT_TRACKING", label: "Inconsistent tracking" },
  { id: "HIGH_STRESS", label: "High stress" },
  { id: "TRAVEL_DISRUPTED", label: "Travel disrupted" },
  { id: "FATIGUE_LOW_ENERGY", label: "Low energy / fatigue" },
  { id: "OTHER", label: "Other" }
];

let selectedReasonId = null;

function openReasonModal(state) {
  const c = computeWeeklyCheckin(state, new Date());
  if (c.evaluationPhase !== "FINAL" || c.status !== "MISSED") return;

  const saved = state.weeklyCheckins[c.weekStartISO];
  if (saved?.finalized) {
    el("modalMsg").textContent = "Reason already submitted for this week.";
    el("modalMsg").style.color = "var(--muted)";
    el("reasonModal").hidden = true;
    el("modalOverlay").hidden = true;
    return;
  }

  selectedReasonId = null;
  el("otherReason").value = "";
  el("modalMsg").textContent = "";

  const chipRow = el("chipRow");
  chipRow.innerHTML = "";

  REASONS.forEach(r => {
    const div = document.createElement("div");
    div.className = "chip";
    div.textContent = r.label;
    div.onclick = () => {
      selectedReasonId = r.id;
      [...chipRow.children].forEach(ch => ch.classList.remove("selected"));
      div.classList.add("selected");
    };
    chipRow.appendChild(div);
  });

  el("modalOverlay").hidden = false;
  el("reasonModal").hidden = false;
}

function closeModal() {
  el("modalOverlay").hidden = true;
  el("reasonModal").hidden = true;
}

function submitReason(state) {
  const c = computeWeeklyCheckin(state, new Date());
  if (c.evaluationPhase !== "FINAL" || c.status !== "MISSED") return;

  if (!selectedReasonId) {
    el("modalMsg").textContent = "Select a reason.";
    el("modalMsg").style.color = "var(--danger)";
    return;
  }

  const otherText = el("otherReason").value.trim();
  const reasonText = (selectedReasonId === "OTHER") ? otherText : (otherText ? otherText : "");

  state.weeklyCheckins[c.weekStartISO] = {
    finalized: true,
    status: c.status,
    reasonCategoryIds: [selectedReasonId],
    reasonText: reasonText || null,
    computedAtMs: Date.now()
  };

  saveState(state);
  closeModal();
  renderSummary(state);
}

function main() {
  const state = loadState();
  initSettingsUI(state);
  initWeightTime();
  renderSummary(state);

  el("saveSettings").onclick = () => {
    saveSettings(state);
    renderSummary(state);
  };

  el("addWeight").onclick = () => {
    const w = Number(el("weightValue").value);
    const atStr = el("weightAt").value;
    if (!Number.isFinite(w)) return alert("Enter a valid weight.");
    if (!atStr) return alert("Enter logged time.");

    const at = new Date(atStr);
    const atMs = at.getTime();
    if (!Number.isFinite(atMs)) return alert("Invalid time.");

    state.weights.push({ atMs, weightLbs: w });
    saveState(state);

    // keep UI tidy
    el("weightValue").value = "";
    renderSummary(state);
  };

  el("openCheckin").onclick = () => {
    const s2 = loadState(); // refresh in case
    renderSummary(s2);
    openReasonModal(s2);
  };

  el("closeModal").onclick = () => closeModal();
  el("modalOverlay").onclick = () => closeModal();

  el("submitReason").onclick = () => {
    const s2 = loadState();
    submitReason(s2);
  };
}

main();
