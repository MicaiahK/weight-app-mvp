console.log("Weight App MVP: JS loaded");
document.body.style.background = "#0b1220";

const STORAGE_KEY = "weightAppMvp_v1";

function showFatal(err) {
  const mountEl = document.getElementById("viewMount") || document.body;
  const msg = err && err.message ? err.message : String(err);
  mountEl.innerHTML = `
    <div style="
      padding:16px;
      border:1px solid rgba(255,255,255,0.2);
      background:rgba(0,0,0,0.65);
      color:#fff;
      border-radius:14px;
      margin:16px 0;
    ">
      <b>App crashed</b>
      <div style="margin-top:8px; white-space:pre-wrap; color:#ff8080;">${escapeHtml(msg)}</div>
      <div style="margin-top:10px; color:#d7eaff; font-size:12px;">
        Please reload after making changes.
      </div>
    </div>
  `;
}

window.addEventListener("error", (e) => {
  try { showFatal(e.error || e.message); } catch {}
});

function defaultState() {
  return {
    onboarded: false,
    profile: {
      name: "",
      age: null,
      height: { feet: null, inches: null },
      weightLbs: null
    },
    goals: {
      targetLossLbsPerWeek: 1.0,
      toleranceLbs: 0.5
    },
    program: {
      trainingStyle: null, // "bodybuilding" | "powerlifting" | "athletic"
      daysPerWeek: null // 3 | 4 | 5
    },
    data: {
      dietLogs: [],
      prRecords: [],
      workoutSessions: []
    }
  };
}

function loadState() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    const s = defaultState();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    return s;
  }
  try {
    const parsed = JSON.parse(raw);
    return { ...defaultState(), ...parsed };
  } catch {
    const s = defaultState();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    return s;
  }
}

function saveState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

const $ = (id) => document.getElementById(id);

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

// ----- routing -----
function getViewFromHash() {
  const h = (location.hash || "").replace("#", "").trim();
  if (!h) return "home";
  if (h === "onboarding") return "onboarding";
  if (h === "home") return "home";
  if (h === "diet") return "diet";
  if (h === "pr") return "pr";
  if (h === "workout") return "workout";
  if (h === "reset") return "reset";
  return "home";
}

function setHash(view) {
  location.hash = view === "home" ? "" : `#${view}`;
}

// ----- header -----
function renderHeader(state, view) {
  const headerEl = document.getElementById("appHeader");
  if (!headerEl) {
    // Don’t hard-crash; show the error in console and stop header rendering.
    console.error("Missing #appHeader in DOM.");
    return;
  }

  const name = state.profile?.name?.trim() ? state.profile.name.trim() : "Welcome";
  const age = state.profile?.age ?? "";
  const feet = state.profile?.height?.feet ?? "";
  const inches = state.profile?.height?.inches ?? "";
  const weight = state.profile?.weightLbs ?? "";

  let heightStr = "";
  if (feet !== "" && inches !== "") heightStr = `${feet}' ${inches}"`;
  else if (feet !== "" || inches !== "") heightStr = `${feet ?? ""} ft ${inches ?? ""} in`;

  const nav = `
    <div class="nav">
      <button class="btn ${view === "home" ? "primary" : ""}" data-go="home">Home</button>
      <button class="btn ${view === "workout" ? "primary" : ""}" data-go="workout">Start workout</button>
      <button class="btn ${view === "diet" ? "primary" : ""}" data-go="diet">Diet logs</button>
      <button class="btn ${view === "pr" ? "primary" : ""}" data-go="pr">PR logs</button>
      <button class="btn danger ${view === "reset" ? "primary" : ""}" data-go="reset">Reset</button>
    </div>
  `;

  if (!state.onboarded) {
    headerEl.innerHTML = `
      <div class="title">
        <div style="font-weight:900">${escapeHtml(name)}</div>
        <div class="meta">Complete onboarding to unlock your program.</div>
      </div>
      <div class="nav">
        <button class="btn primary" data-go="onboarding">Onboarding</button>
      </div>
    `;
  } else {
    headerEl.innerHTML = `
      <div class="title">
        <div style="font-weight:900">${escapeHtml(name)}</div>
        <div class="meta">
          ${age ? `Age: ${escapeHtml(age)}` : "Age: —"} •
          ${heightStr ? `Height: ${escapeHtml(heightStr)}` : "Height: —"} •
          ${weight ? `Weight: ${escapeHtml(weight)} lbs` : "Weight: —"}
        </div>
      </div>
      ${nav}
    `;
  }

  headerEl.querySelectorAll("[data-go]").forEach(btn => {
    btn.onclick = () => setHash(btn.getAttribute("data-go"));
  });
}

// ----- views -----
function renderOnboarding(state) {
  const mountEl = document.getElementById("viewMount");
  if (!mountEl) {
    console.error("Missing #viewMount in DOM.");
    return;
  }

  const step = Number(state.__onboardingStep ?? 1);
  const safeStep = Math.min(4, Math.max(1, step));

  const steps = [
    { n: 1, label: "Profile" },
    { n: 2, label: "Goals" },
    { n: 3, label: "Program" },
    { n: 4, label: "Done" }
  ];

  mountEl.innerHTML = `
    <div class="card">
      <h1>Onboarding</h1>
      <div class="wizardDots">
        ${steps.map(s => `<div class="dot ${s.n === safeStep ? "on" : ""}"></div>`).join("")}
        <div class="muted small">Step ${safeStep} of 4</div>
      </div>

      ${safeStep === 1 ? renderStep1(state) : ""}
      ${safeStep === 2 ? renderStep2(state) : ""}
      ${safeStep === 3 ? renderStep3(state) : ""}
      ${safeStep === 4 ? renderStep4(state) : ""}
    </div>
  `;

  // Event delegation so clicks always work after rerenders
  mountEl.onclick = (e) => {
    const primary = e.target?.closest?.("button.btn.primary[data-primary]");
    const secondary = e.target?.closest?.("button[data-secondary]");

    if (primary) goNext(state, safeStep);
    if (secondary && !secondary.disabled) goBack(state, safeStep);
  };
}


function renderStep1(state) {
  const p = state.profile;
  return `
    <h2>Step 1: Your profile</h2>
    <div class="row">
      <label>
        Name
        <input id="on_name" value="${escapeHtml(p.name || "")}" placeholder="e.g., Alex" />
      </label>
      <label>
        Age
        <input id="on_age" type="number" min="1" step="1" value="${p.age ?? ""}" />
      </label>
    </div>

    <div class="row">
      <label>
        Height (feet)
        <input id="on_feet" type="number" min="0" step="1" value="${p.height.feet ?? ""}" />
      </label>
      <label>
        Height (inches)
        <input id="on_inches" type="number" min="0" max="11" step="1" value="${p.height.inches ?? ""}" />
      </label>
      <label>
        Body weight (lbs)
        <input id="on_weight" type="number" min="0.1" step="0.1" value="${p.weightLbs ?? ""}" />
      </label>
    </div>

    <div class="note">
      We’ll use this info for your program header and weekly tracking.
    </div>

    <hr class="sep" />
    <div class="flexBetween">
      <button class="btn" data-secondary disabled style="opacity:.5">Back</button>
      <button class="btn primary" data-primary>Next</button>
    </div>
  `;
}

function renderStep2(state) {
  const g = state.goals;
  return `
    <h2>Step 2: Your goals</h2>

    <div class="row">
      <label>
        Weekly weight loss goal (lbs/week)
        <input id="on_targetLoss" type="number" min="0" step="0.1" value="${g.targetLossLbsPerWeek ?? 1.0}" />
      </label>
      <label>
        Weekly tolerance (lbs)
        <input id="on_tolerance" type="number" min="0" step="0.1" value="${g.toleranceLbs ?? 0.5}" />
      </label>
    </div>

    <div class="muted small">
      Target rate is how much you aim to lose each week. Tolerance is the “buffer” around your expected average.
    </div>

    <hr class="sep" />
    <div class="flexBetween">
      <button class="btn" data-secondary>Back</button>
      <button class="btn primary" data-primary>Next</button>
    </div>
  `;
}

function renderStep3(state) {
  const prog = state.program;
  return `
    <h2>Step 3: Your program</h2>

    <div class="row">
      <label>
        Training style
        <select id="on_style">
          <option value="" ${!prog.trainingStyle ? "selected" : ""}>Select…</option>
          <option value="bodybuilding" ${prog.trainingStyle === "bodybuilding" ? "selected" : ""}>Bodybuilding</option>
          <option value="powerlifting" ${prog.trainingStyle === "powerlifting" ? "selected" : ""}>Powerlifting</option>
          <option value="athletic" ${prog.trainingStyle === "athletic" ? "selected" : ""}>Athletic</option>
        </select>
      </label>
      <label>
        Days per week
        <select id="on_days">
          <option value="" ${!prog.daysPerWeek ? "selected" : ""}>Select…</option>
          <option value="3" ${prog.daysPerWeek === 3 ? "selected" : ""}>3</option>
          <option value="4" ${prog.daysPerWeek === 4 ? "selected" : ""}>4</option>
          <option value="5" ${prog.daysPerWeek === 5 ? "selected" : ""}>5</option>
        </select>
      </label>
    </div>

    <div class="muted small">
      After you finish onboarding, we’ll generate your training schedule (rolling Mon–Sun cycle).
    </div>

    <hr class="sep" />
    <div class="flexBetween">
      <button class="btn" data-secondary>Back</button>
      <button class="btn primary" data-primary>Next</button>
    </div>
  `;
}

function renderStep4(state) {
  const p = state.profile;
  const g = state.goals;
  const prog = state.program;

  const heightStr = `${p.height.feet}' ${p.height.inches}"`;

  return `
    <h2>Step 4: Confirm</h2>
    <div class="muted">Review your setup:</div>

    <div class="row">
      <div class="card" style="flex:1">
        <div><b>Name:</b> ${escapeHtml(p.name)}</div>
        <div><b>Age:</b> ${escapeHtml(p.age)}</div>
        <div><b>Height:</b> ${escapeHtml(heightStr)}</div>
        <div><b>Current weight:</b> ${escapeHtml(p.weightLbs)} lbs</div>
      </div>
      <div class="card" style="flex:1">
        <div><b>Target loss:</b> ${escapeHtml(g.targetLossLbsPerWeek)} lbs/week</div>
        <div><b>Tolerance:</b> ${escapeHtml(g.toleranceLbs)} lbs</div>
        <div><b>Training:</b> ${escapeHtml(prog.trainingStyle)}</div>
        <div><b>Days/week:</b> ${escapeHtml(prog.daysPerWeek)}</div>
      </div>
    </div>

    <div class="note">
      Next, we’ll generate your workouts and diet plan (MVP foundation).
    </div>

    <hr class="sep" />
    <div class="flexBetween">
      <button class="btn" data-secondary>Back</button>
      <button class="btn primary" data-primary>Finish & go to Home</button>
    </div>
  `;
}

function renderHome(state) {
  const mountEl = document.getElementById("viewMount");
  if (!mountEl) return;

  mountEl.innerHTML = `
    <div class="card">
      <h1>Home</h1>
      <div class="muted small">Choose what you want to do next.</div>

      <hr class="sep"/>

      <div class="row">
        <button class="btn primary" style="flex:1; min-width:220px" data-go2="workout">Start a workout</button>
        <button class="btn" style="flex:1; min-width:220px" data-go2="diet">Diet logs</button>
      </div>

      <div class="row">
        <button class="btn" style="flex:1; min-width:220px" data-go2="pr">PR logs</button>
        <button class="btn" style="flex:1; min-width:220px" data-go2="onboarding">Edit onboarding</button>
      </div>

      <div class="note" style="margin-top:12px">
        This MVP currently focuses on onboarding + app structure.
        Workout/diet/PR screens will be filled in next.
      </div>
    </div>
  `;

  mountEl.querySelectorAll("[data-go2]").forEach(b => {
    b.onclick = () => setHash(b.getAttribute("data-go2"));
  });
}

function renderPlaceholder(title, subtitle) {
  const mountEl = document.getElementById("viewMount");
  if (!mountEl) return;

  mountEl.innerHTML = `
    <div class="card">
      <h1>${escapeHtml(title)}</h1>
      <div class="muted">${escapeHtml(subtitle)}</div>
      <hr class="sep"/>
      <div class="note">
        Screen placeholder. Next we’ll implement the real logic (workouts, diet logs, PR tracking) using your saved onboarding data.
      </div>
    </div>
  `;
}

function renderResetPage(state) {
  const mountEl = document.getElementById("viewMount");
  if (!mountEl) return;

  mountEl.innerHTML = `
    <div class="card">
      <h1>Reset app</h1>
      <div class="muted">This will clear <b>all</b> data stored in this browser for this app.</div>
      <hr class="sep"/>
      <div class="note">To confirm, click “Clear all data”.</div>
      <div style="margin-top:12px">
        <button id="doReset" class="btn danger">Clear all data</button>
      </div>
    </div>
  `;

  const btn = $("#doReset");
  if (btn) {
    btn.onclick = () => {
      if (!confirm("Are you sure you want to clear ALL app data on this device?")) return;
      localStorage.removeItem(STORAGE_KEY);
      location.reload();
    };
  }
}

// ----- onboarding progression (debugged) -----
function goBack(state, step) {
  const next = Math.max(1, step - 1);
  state.__onboardingStep = next;
  saveState(state);
  render();
}

function goNext(state, step) {
  // Step 1: profile
  if (step === 1) {
    const elName = $("#on_name");
    const elAge = $("#on_age");
    const elFeet = $("#on_feet");
    const elInches = $("#on_inches");
    const elWeight = $("#on_weight");

if (!elName || !elAge || !elFeet || !elInches || !elWeight) {
  const ids = ["on_name","on_age","on_feet","on_inches","on_weight"];
  const present = ids.map(id => `${id}:${!!document.getElementById(id)}`).join("\n");
  const stepDom = (document.querySelector("#viewMount h2")?.textContent || "").trim();
  return alert("Profile fields not found.\n\nPresent?\n" + present + "\n\nCurrent heading:\n" + stepDom);
}


    const name = elName.value.trim();
    const age = Number(elAge.value);
    const feet = Number(elFeet.value);
    const inches = Number(elInches.value);
    const weight = Number(elWeight.value);

    if (!name) return alert("Please enter your name.");
    if (!Number.isFinite(age) || age < 1) return alert("Please enter a valid age.");
    if (!Number.isFinite(feet) || feet < 0) return alert("Please enter valid height (feet).");
    if (!Number.isFinite(inches) || inches < 0 || inches > 11) return alert("Please enter valid height (inches 0-11).");
    if (!Number.isFinite(weight) || weight <= 0) return alert("Please enter a valid body weight in lbs.");

    state.profile.name = name;
    state.profile.age = age;
    state.profile.height.feet = feet;
    state.profile.height.inches = inches;
    state.profile.weightLbs = weight;

    state.__onboardingStep = 2;
    saveState(state);
    render();
    return;
  }

  // Step 2: goals
  if (step === 2) {
    const elTarget = $("#on_targetLoss");
    const elTol = $("#on_tolerance");

    if (!elTarget || !elTol) {
      return alert("Goal fields not found. Please go back to Step 2.");
    }

    const target = Number(elTarget.value);
    const tol = Number(elTol.value);

    if (!Number.isFinite(target) || target < 0) return alert("Weekly loss goal must be >= 0.");
    if (!Number.isFinite(tol) || tol < 0) return alert("Tolerance must be >= 0.");

    state.goals.targetLossLbsPerWeek = target;
    state.goals.toleranceLbs = tol;

    state.__onboardingStep = 3;
    saveState(state);
    render();
    return;
  }

  // Step 3: program
  if (step === 3) {
    const elStyle = $("#on_style");
    const elDays = $("#on_days");

    if (!elStyle || !elDays) {
      return alert("Program fields not found. Please go back to Step 3.");
    }

    const style = elStyle.value;
    const days = Number(elDays.value);

    if (!style) return alert("Please select a training style.");
    if (![3, 4, 5].includes(days)) return alert("Please select days per week (3, 4, or 5).");

    state.program.trainingStyle = style;
    state.program.daysPerWeek = days;

    state.__onboardingStep = 4;
    saveState(state);
    render();
    return;
  }

  // Step 4: finish
  if (step === 4) {
    state.onboarded = true;
    state.__onboardingStep = null;

    if (!state.data) state.data = defaultState().data;

    saveState(state);
    setHash("home");
    render();
    return;
  }
}

// ----- main render -----
function render() {
  const state = loadState();
  const view = getViewFromHash();

  // Force onboarding if not onboarded
  if (!state.onboarded && view !== "onboarding" && view !== "reset") {
    setHash("onboarding");
    return;
  }

  renderHeader(state, getViewFromHash());

  const current = getViewFromHash();

  if (!state.onboarded && current !== "reset") {
    if (!state.__onboardingStep) state.__onboardingStep = 1;
    saveState(state);
    renderOnboarding(state);
    return;
  }

  if (current === "onboarding") {
    state.__onboardingStep = 1; // allow editing from start for MVP
    saveState(state);
    renderOnboarding(state);
    return;
  }

  if (current === "home") return renderHome(state);
  if (current === "workout") return renderPlaceholder("Start a workout", "This will list your generated training day for the current schedule.");
  if (current === "diet") return renderPlaceholder("Diet logs", "This will let you track macros + adherence predictions.");
  if (current === "pr") return renderPlaceholder("PR logs", "This will track classic lifts Epley 1RM + strict 3RM/5RM and accessory buckets.");
  if (current === "reset") return renderResetPage(state);

  renderHome(state);
}

window.addEventListener("hashchange", () => render());
render();
