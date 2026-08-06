/* ==========================================================================
   SmartHire AI - Shared JavaScript (all pages)
   Vanilla JS + Supabase backend. No frameworks.
   Uses localStorage for the current-user id + theme persistence.
   ========================================================================== */

/* When loaded as an ES module, function names are not global by default,
   so inline onclick="..." attributes in the HTML would not find them.
   We attach every handler used by the HTML to window so they stay callable. */
const handlers = {
  openLoginModal, closeLoginModal, handleContactForm, handleAuth,
  toggleAuthMode, logoutUser, toggleSidebar, showSection, handleResumeUpload,
  startMockInterview, downloadReport, toggleTheme, showToast,
  renderDonutChart, renderLineChart,
  handleSendOtp, togglePasswordVisibility,
  openForgotPasswordModal, closeForgotPasswordModal,
  handleForgotSendOtp, handleResetPassword,
};
Object.keys(handlers).forEach(name => { window[name] = handlers[name]; });

/* ---------- SUPABASE CLIENT ---------- */
const SUPABASE_URL = (window.__ENV && window.__ENV.SUPABASE_URL) || "";
const SUPABASE_KEY = (window.__ENV && window.__ENV.SUPABASE_KEY) || "";
const supabaseClient = window.supabase && SUPABASE_URL && SUPABASE_KEY
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY)
  : null;

/* ---------- API BASE ---------- */
const API_BASE = "/api";

/* ---------- STORAGE KEYS ---------- */
const STORAGE_KEYS = {
  userId:   "smartHireUserId",
  username: "smartHireUsername",
  role:     "smartHireRole",
  loggedIn: "smartHireLoggedIn",
  theme:    "smartHireTheme"
};

/* Colours for the donut chart slices */
const donutColors = ["#6366f1", "#0ea5e9", "#a855f7", "#10b981"];

/* ==========================================================================
   1. THEME (dark / light) — works on every page
   ========================================================================== */
function applyTheme(theme) {
  if (theme === "dark") {
    document.body.classList.add("dark");
  } else {
    document.body.classList.remove("dark");
  }
}

function toggleTheme() {
  const isDark = document.body.classList.toggle("dark");
  localStorage.setItem(STORAGE_KEYS.theme, isDark ? "dark" : "light");
  syncThemeToggles(isDark);
}

function syncThemeToggles(isDark) {
  const settingsToggle = document.getElementById("settingsThemeToggle");
  if (settingsToggle) settingsToggle.checked = isDark;
}

function initTheme() {
  const saved = localStorage.getItem(STORAGE_KEYS.theme) || "light";
  applyTheme(saved);
  syncThemeToggles(saved === "dark");
}

/* ==========================================================================
   2. LANDING PAGE — mobile nav + login modal + contact form
   ========================================================================== */
function toggleMobileNav() {
  const nav = document.getElementById("navLinks");
  if (nav) nav.classList.toggle("mobile-open");
}

function openLoginModal() {
  const modal = document.getElementById("loginModal");
  if (modal) modal.classList.add("active");
}
function closeLoginModal() {
  const modal = document.getElementById("loginModal");
  if (modal) modal.classList.remove("active");
}

/* Contact form — saves to the contact_messages table */
async function handleContactForm(event) {
  event.preventDefault();
  const name    = document.getElementById("contactName").value.trim();
  const email   = document.getElementById("contactEmail").value.trim();
  const message = document.getElementById("contactMessage").value.trim();
  const feedback = document.getElementById("contactFeedback");

  if (!name || !email || !message) {
    if (feedback) feedback.textContent = "Please fill in all fields.";
    return false;
  }

  if (supabaseClient) {
    const { error } = await supabaseClient
      .from("contact_messages")
      .insert({ name, email, message });
    if (error) {
      if (feedback) feedback.textContent = "Something went wrong. Please try again.";
      return false;
    }
  }

  if (feedback) {
    feedback.textContent = "Thank you! Your message has been sent.";
    event.target.reset();
  }
  return false;
}

/* ==========================================================================
   3. AUTH FLOW — OTP-based register / login via Express backend API
   ========================================================================== */

let authMode = "login";
let otpVerified = false;

/* ── Loading spinner helpers ──────────────────────────────── */
function setBtnLoading(btnId, loading) {
  const btn = document.getElementById(btnId);
  if (!btn) return;
  const text = btn.querySelector(".btn-text");
  const spinner = btn.querySelector(".btn-spinner");
  if (loading) {
    btn.disabled = true;
    if (text) text.style.opacity = "0.6";
    if (spinner) spinner.style.display = "inline-block";
  } else {
    btn.disabled = false;
    if (text) text.style.opacity = "1";
    if (spinner) spinner.style.display = "none";
  }
}

/* ── Show/Hide password toggle ────────────────────────────── */
function togglePasswordVisibility(inputId, btnId) {
  const input = document.getElementById(inputId);
  const btn = document.getElementById(btnId);
  if (!input || !btn) return;
  const isPassword = input.type === "password";
  input.type = isPassword ? "text" : "password";
  const eyeOpen = btn.querySelector(".eye-open");
  const eyeClosed = btn.querySelector(".eye-closed");
  if (eyeOpen) eyeOpen.style.display = isPassword ? "none" : "";
  if (eyeClosed) eyeClosed.style.display = isPassword ? "" : "none";
}

/* ── Live password validation ─────────────────────────────── */
function checkPasswordRules(password) {
  return {
    length:  password.length >= 8,
    upper:   /[A-Z]/.test(password),
    lower:   /[a-z]/.test(password),
    number:  /[0-9]/.test(password),
    special: /[!@#$%^&*()_+\-=[\]{};:'",<>./?\\|`~]/.test(password),
  };
}

function updatePwChecklist(password) {
  const checklist = document.getElementById("pwChecklist");
  if (!checklist) return;
  const rules = checkPasswordRules(password);
  checklist.querySelectorAll("li").forEach(li => {
    const rule = li.getAttribute("data-rule");
    li.classList.toggle("valid", !!rules[rule]);
  });
}

/* ── Switch between login and register modes ──────────────── */
function toggleAuthMode(mode) {
  authMode = mode;
  otpVerified = false;

  const title            = document.getElementById("modalTitle");
  const sub              = document.getElementById("modalSub");
  const nameField        = document.getElementById("nameField");
  const roleField        = document.getElementById("roleField");
  const submitBtn        = document.getElementById("authSubmitBtn");
  const submitBtnText    = submitBtn ? submitBtn.querySelector(".btn-text") : null;
  const toggleText       = document.getElementById("authToggleText");
  const otpField         = document.getElementById("otpField");
  const sendOtpBtn       = document.getElementById("sendOtpBtn");
  const confirmPasswordField = document.getElementById("confirmPasswordField");
  const pwChecklist      = document.getElementById("pwChecklist");
  const forgotLink       = document.getElementById("forgotLink");
  const feedback         = document.getElementById("authFeedback");

  if (feedback) { feedback.className = "form-feedback"; feedback.textContent = ""; }

  if (mode === "register") {
    if (title)       title.textContent       = "Create your account";
    if (sub)         sub.textContent         = "Register to access your SmartHire AI dashboard.";
    if (nameField)   nameField.style.display = "";
    if (roleField)   roleField.style.display = "";
    if (otpField)    otpField.style.display  = "";
    if (sendOtpBtn)  sendOtpBtn.style.display = "";
    if (confirmPasswordField) confirmPasswordField.style.display = "";
    if (pwChecklist) pwChecklist.style.display = "";
    if (forgotLink)  forgotLink.style.display = "none";
    if (submitBtnText) submitBtnText.textContent = "Register & Continue";
    if (toggleText)  toggleText.innerHTML = 'Already have an account? <a href="#" onclick="toggleAuthMode(\'login\'); return false;">Login</a>';
  } else {
    if (title)       title.textContent       = "Welcome to SmartHire AI";
    if (sub)         sub.textContent         = "Enter your details to access your dashboard.";
    if (nameField)   nameField.style.display = "none";
    if (roleField)   roleField.style.display = "none";
    if (otpField)    otpField.style.display  = "none";
    if (sendOtpBtn)  sendOtpBtn.style.display = "none";
    if (confirmPasswordField) confirmPasswordField.style.display = "none";
    if (pwChecklist) pwChecklist.style.display = "none";
    if (forgotLink)  forgotLink.style.display = "";
    if (submitBtnText) submitBtnText.textContent = "Login & Continue";
    if (toggleText)  toggleText.innerHTML = 'Don\'t have an account? <a href="#" onclick="toggleAuthMode(\'register\'); return false;">Register</a>';
  }
}

/* ── Maps role to dashboard filename ──────────────────────── */
function roleToDashboard(role) {
  const map = {
    CANDIDATE: "candidate.html",
    RECRUITER: "recruiter.html",
    ADMIN:     "admin.html",
    candidate: "candidate.html",
    recruiter: "recruiter.html",
    admin:     "admin.html"
  };
  return map[role] || "index.html";
}

/* ── Saves auth data to localStorage ──────────────────────── */
function saveAuthSession(user, token) {
  localStorage.setItem(STORAGE_KEYS.userId,   String(user.id));
  localStorage.setItem(STORAGE_KEYS.username, user.name);
  localStorage.setItem(STORAGE_KEYS.role,     user.role.toLowerCase());
  localStorage.setItem(STORAGE_KEYS.loggedIn, "true");
}

/* ── Send OTP for registration ────────────────────────────── */
async function handleSendOtp(event) {
  event.preventDefault();
  const identifier = document.getElementById("loginIdentifier").value.trim();
  const feedback   = document.getElementById("authFeedback");

  if (!identifier) {
    if (feedback) { feedback.className = "form-feedback error"; feedback.textContent = "Please enter your email or phone number."; }
    return;
  }

  setBtnLoading("sendOtpBtn", true);
  if (feedback) { feedback.className = "form-feedback"; feedback.textContent = ""; }

  try {
    const res = await fetch(API_BASE + "/auth/send-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ identifier, purpose: "REGISTER" }),
    });
    const data = await res.json();

    if (!res.ok || !data.success) {
      if (feedback) { feedback.className = "form-feedback error"; feedback.textContent = data.message || "Failed to send OTP."; }
      return;
    }

    const otpField = document.getElementById("otpField");
    if (otpField) otpField.style.display = "";
    otpVerified = false;
    if (feedback) { feedback.className = "form-feedback success"; feedback.textContent = "Verification code sent! Check your " + (data.channel || "email") + "."; }
    showToast("OTP sent successfully!");
  } catch (err) {
    if (feedback) { feedback.className = "form-feedback error"; feedback.textContent = "Network error. Is the backend running?"; }
  } finally {
    setBtnLoading("sendOtpBtn", false);
  }
}

/* ── Main handler for the login/register form ─────────────── */
async function handleAuth(event) {
  event.preventDefault();

  const identifier    = document.getElementById("loginIdentifier").value.trim();
  const otp           = document.getElementById("loginOtp") ? document.getElementById("loginOtp").value.trim() : "";
  const password      = document.getElementById("loginPassword").value;
  const confirmPassword = document.getElementById("loginConfirmPassword") ? document.getElementById("loginConfirmPassword").value : "";
  const name          = document.getElementById("loginName").value.trim();
  const role          = document.getElementById("loginRole").value || "CANDIDATE";
  const feedback      = document.getElementById("authFeedback");

  if (feedback) { feedback.className = "form-feedback"; feedback.textContent = ""; }

  if (!identifier) {
    if (feedback) { feedback.className = "form-feedback error"; feedback.textContent = "Please enter your email or phone number."; }
    return false;
  }

  if (authMode === "register") {
    // Validate name
    if (!name) {
      if (feedback) { feedback.className = "form-feedback error"; feedback.textContent = "Please enter your name."; }
      return false;
    }

    // Validate OTP
    if (!otp || otp.length !== 6) {
      if (feedback) { feedback.className = "form-feedback error"; feedback.textContent = "Please enter the 6-digit OTP sent to you."; }
      return false;
    }

    // Validate password rules
    const rules = checkPasswordRules(password);
    const failed = Object.entries(rules).filter(([_, ok]) => !ok).map(([k]) => k);
    if (failed.length > 0) {
      if (feedback) { feedback.className = "form-feedback error"; feedback.textContent = "Password does not meet all requirements."; }
      return false;
    }

    // Validate confirm password
    if (password !== confirmPassword) {
      if (feedback) { feedback.className = "form-feedback error"; feedback.textContent = "Passwords do not match."; }
      return false;
    }
  }

  setBtnLoading("authSubmitBtn", true);

  try {
    let res, data;

    if (authMode === "register") {
      // Step 1: verify OTP
      const verifyRes = await fetch(API_BASE + "/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ identifier, code: otp, purpose: "REGISTER" }),
      });
      const verifyData = await verifyRes.json();

      if (!verifyRes.ok || !verifyData.success) {
        if (feedback) { feedback.className = "form-feedback error"; feedback.textContent = verifyData.message || "OTP verification failed."; }
        return false;
      }

      // Step 2: register
      res = await fetch(API_BASE + "/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ name, identifier, password, confirmPassword, role }),
      });
    } else {
      // Login: email + password
      res = await fetch(API_BASE + "/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email: identifier, password }),
      });
    }

    data = await res.json();

    if (!res.ok || !data.success) {
      if (feedback) { feedback.className = "form-feedback error"; feedback.textContent = data.message || "Authentication failed."; }
      return false;
    }

    saveAuthSession(data.user, data.token);
    showToast("Welcome, " + data.user.name + "!");
    window.location.href = roleToDashboard(data.user.role);
  } catch (err) {
    if (feedback) { feedback.className = "form-feedback error"; feedback.textContent = "Network error. Is the backend running on port 3001?"; }
    return false;
  } finally {
    setBtnLoading("authSubmitBtn", false);
  }

  return false;
}

/* ==========================================================================
   3a. FORGOT PASSWORD FLOW
   ========================================================================== */

function openForgotPasswordModal() {
  closeLoginModal();
  const modal = document.getElementById("forgotPasswordModal");
  if (modal) modal.classList.add("active");

  // Reset to step 1
  const step1 = document.getElementById("forgotStep1");
  const step2 = document.getElementById("forgotStep2");
  if (step1) step1.style.display = "";
  if (step2) step2.style.display = "none";

  const feedback = document.getElementById("forgotFeedback");
  const feedback2 = document.getElementById("forgotFeedback2");
  if (feedback) { feedback.className = "form-feedback"; feedback.textContent = ""; }
  if (feedback2) { feedback2.className = "form-feedback"; feedback2.textContent = ""; }
}

function closeForgotPasswordModal() {
  const modal = document.getElementById("forgotPasswordModal");
  if (modal) modal.classList.remove("active");
}

/* Step 1: Send OTP for password reset */
async function handleForgotSendOtp(event) {
  event.preventDefault();
  const identifier = document.getElementById("forgotIdentifier").value.trim();
  const feedback   = document.getElementById("forgotFeedback");

  if (!identifier) {
    if (feedback) { feedback.className = "form-feedback error"; feedback.textContent = "Please enter your email or phone number."; }
    return false;
  }

  setBtnLoading("forgotSendOtpBtn", true);
  if (feedback) { feedback.className = "form-feedback"; feedback.textContent = ""; }

  try {
    const res = await fetch(API_BASE + "/auth/forgot-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ identifier }),
    });
    const data = await res.json();

    if (!res.ok || !data.success) {
      if (feedback) { feedback.className = "form-feedback error"; feedback.textContent = data.message || "Failed to send reset code."; }
      return false;
    }

    // Show step 2
    const step1 = document.getElementById("forgotStep1");
    const step2 = document.getElementById("forgotStep2");
    if (step1) step1.style.display = "none";
    if (step2) step2.style.display = "";
    if (feedback) { feedback.className = "form-feedback success"; feedback.textContent = "Reset code sent to your " + (data.channel || "email") + "."; }
    showToast("Reset code sent!");
  } catch (err) {
    if (feedback) { feedback.className = "form-feedback error"; feedback.textContent = "Network error. Is the backend running?"; }
  } finally {
    setBtnLoading("forgotSendOtpBtn", false);
  }

  return false;
}

/* Step 2: Verify OTP + set new password */
async function handleResetPassword(event) {
  event.preventDefault();
  const identifier        = document.getElementById("forgotIdentifier").value.trim();
  const otp               = document.getElementById("forgotOtp").value.trim();
  const newPassword       = document.getElementById("forgotNewPassword").value;
  const confirmPassword  = document.getElementById("forgotConfirmPassword").value;
  const feedback          = document.getElementById("forgotFeedback2");

  if (feedback) { feedback.className = "form-feedback"; feedback.textContent = ""; }

  if (!otp || otp.length !== 6) {
    if (feedback) { feedback.className = "form-feedback error"; feedback.textContent = "Please enter the 6-digit code."; }
    return false;
  }

  const rules = checkPasswordRules(newPassword);
  const failed = Object.entries(rules).filter(([_, ok]) => !ok).map(([k]) => k);
  if (failed.length > 0) {
    if (feedback) { feedback.className = "form-feedback error"; feedback.textContent = "Password must be at least 8 characters with uppercase, lowercase, number, and special character."; }
    return false;
  }

  if (newPassword !== confirmPassword) {
    if (feedback) { feedback.className = "form-feedback error"; feedback.textContent = "Passwords do not match."; }
    return false;
  }

  setBtnLoading("resetPasswordBtn", true);

  try {
    const res = await fetch(API_BASE + "/auth/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ identifier, code: otp, newPassword, confirmPassword }),
    });
    const data = await res.json();

    if (!res.ok || !data.success) {
      if (feedback) { feedback.className = "form-feedback error"; feedback.textContent = data.message || "Password reset failed."; }
      return false;
    }

    showToast("Password reset successfully! Please log in.");
    closeForgotPasswordModal();
    openLoginModal();
  } catch (err) {
    if (feedback) { feedback.className = "form-feedback error"; feedback.textContent = "Network error. Is the backend running?"; }
  } finally {
    setBtnLoading("resetPasswordBtn", false);
  }

  return false;
}

/* Handle Google OAuth callback — reads token + user info from URL params */
function handleGoogleCallback() {
  const params = new URLSearchParams(window.location.search);
  const token  = params.get("token");

  if (params.get("auth") === "error") {
    showToast("Google authentication failed. Please try again.");
    return;
  }

  if (!token) return;

  const userId = params.get("userId");
  const name   = params.get("name");
  const role   = params.get("role");

  if (userId && name && role) {
    const fakeUser = { id: parseInt(userId), name, role };
    saveAuthSession(fakeUser, token);
    // Clean the URL then redirect to the dashboard
    window.history.replaceState({}, document.title, "index.html");
    window.location.href = roleToDashboard(role);
  }
}

/* ==========================================================================
   4. LOGOUT — calls backend to clear cookie, then clears local storage
   ========================================================================== */
async function logoutUser() {
  try {
    await fetch(API_BASE + "/auth/logout", { method: "POST", credentials: "include" });
  } catch (_) { /* ignore network errors on logout */ }
  localStorage.clear();
  window.location.href = "index.html";
}

/* ==========================================================================
   5. AUTH GUARD — checks for JWT token in localStorage
   ========================================================================== */
function requireLogin() {
  const loggedIn = localStorage.getItem(STORAGE_KEYS.loggedIn);
  if (loggedIn !== "true") {
    window.location.href = "index.html";
    return false;
  }
  return true;
}

/* ==========================================================================
   6. DASHBOARD HELPERS
   ========================================================================== */
function toggleSidebar() {
  const sidebar = document.getElementById("sidebar");
  if (!sidebar) return;
  const isOpen = sidebar.classList.toggle("open");
  showBackdrop(isOpen);
}

function showBackdrop(show) {
  let backdrop = document.querySelector(".sidebar-backdrop");
  if (!backdrop) {
    backdrop = document.createElement("div");
    backdrop.className = "sidebar-backdrop";
    backdrop.onclick = () => toggleSidebar();
    document.body.appendChild(backdrop);
  }
  backdrop.classList.toggle("show", show);
}

function showSection(id, linkEl) {
  document.querySelectorAll(".section").forEach(s => s.classList.remove("active"));
  const target = document.getElementById(id);
  if (target) target.classList.add("active");

  document.querySelectorAll(".sidebar-nav a").forEach(a => a.classList.remove("active"));
  if (linkEl) linkEl.classList.add("active");

  if (id === "ai-analysis") animateAiBars();

  if (window.innerWidth <= 768) {
    const sidebar = document.getElementById("sidebar");
    if (sidebar) sidebar.classList.remove("open");
    showBackdrop(false);
  }

  window.scrollTo({ top: 0, behavior: "smooth" });
}

function loadUserData() {
  const name = localStorage.getItem(STORAGE_KEYS.username) || "Guest";
  const role = (localStorage.getItem(STORAGE_KEYS.role) || "").toLowerCase();

  const welcomeEl = document.getElementById("welcomeName");
  if (welcomeEl) welcomeEl.textContent = "Welcome, " + name + " 👋";

  const chip = document.getElementById("userChip");
  if (chip) {
    const roleLabel = role.charAt(0).toUpperCase() + role.slice(1);
    chip.textContent = "👤 " + name + " · " + roleLabel;
  }
}

/* ==========================================================================
   7. PROGRESS BARS
   ========================================================================== */
function renderProgressBars(containerId, items) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.innerHTML = "";

  items.forEach(item => {
    const row = document.createElement("div");
    row.className = "progress-item";
    row.innerHTML =
      '<div class="progress-head"><span>' + item.label + '</span><span>' + item.value + '%</span></div>' +
      '<div class="progress-track"><div class="progress-fill" data-width="' + item.value + '"></div></div>';
    container.appendChild(row);
  });

  requestAnimationFrame(() => {
    container.querySelectorAll(".progress-fill").forEach(bar => {
      bar.style.width = bar.getAttribute("data-width") + "%";
    });
  });
}

function animateAiBars() {
  const section = document.getElementById("ai-analysis");
  if (!section) return;
  const bars = section.querySelectorAll(".ai-progress-fill[data-value]");
  bars.forEach(bar => { bar.style.width = "0"; });
  requestAnimationFrame(() => {
    bars.forEach(bar => {
      bar.style.width = bar.getAttribute("data-value") + "%";
    });
  });
}

/* ==========================================================================
   8. CANDIDATE PAGE — data loaded from Supabase
   ========================================================================== */

/* Default fallback skills if the database has no interview data yet */
const defaultCandidateSkills = [
  { label: "Technical Skills", value: 82 },
  { label: "Communication",    value: 75 },
  { label: "Problem Solving",   value: 70 },
  { label: "Confidence",        value: 78 }
];

const defaultCandidateTrend = [
  { label: "Jul 15", value: 71 },
  { label: "Jul 19", value: 76 },
  { label: "Jul 22", value: 82 }
];

/* Convert an interview row into the 4-skill breakdown the donut + bars expect */
function interviewToSkills(iv) {
  return [
    { label: "Technical Skills", value: iv.technical },
    { label: "Communication",    value: iv.communication },
    { label: "Problem Solving",   value: iv.problem_solving },
    { label: "Confidence",        value: iv.confidence }
  ];
}

/* Load the logged-in candidate's interviews, newest first */
async function loadCandidateInterviews() {
  if (!supabaseClient) return [];
  const userId = localStorage.getItem(STORAGE_KEYS.userId);
  if (!userId) return [];

  const { data, error } = await supabaseClient
    .from("interviews")
    .select("title, interview_date, score, technical, communication, problem_solving, confidence, status")
    .eq("candidate_id", userId)
    .order("interview_date", { ascending: false });

  if (error) return [];
  return data || [];
}

/* ==========================================================================
   8a. DONUT CHART
   ========================================================================== */
function renderDonutChart(containerId, data) {
  const container = document.getElementById(containerId);
  if (!container) return;

  const size = 220;
  const stroke = 28;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  let circles = "";
  data.forEach((item, i) => {
    const dash = (item.value / 100) * circumference;
    const gap = circumference - dash;
    circles +=
      '<circle cx="' + (size / 2) + '" cy="' + (size / 2) + '" r="' + radius + '"' +
      ' fill="none" stroke="' + donutColors[i % donutColors.length] + '"' +
      ' stroke-width="' + stroke + '"' +
      ' stroke-dasharray="' + dash + ' ' + gap + '"' +
      ' stroke-dashoffset="' + (-offset) + '"' +
      ' transform="rotate(-90 ' + (size / 2) + ' ' + (size / 2) + ')"></circle>';
    offset += dash;
  });

  const avg = Math.round(data.reduce((s, x) => s + x.value, 0) / data.length);

  container.innerHTML =
    '<svg viewBox="0 0 ' + size + ' ' + size + '" class="donut-svg">' + circles +
    '<text x="50%" y="46%" text-anchor="middle" class="donut-center-value">' + avg + '%</text>' +
    '<text x="50%" y="60%" text-anchor="middle" class="donut-center-label">Average</text>' +
    '</svg>';

  const legend = document.getElementById("donutLegend");
  if (legend) {
    legend.innerHTML = data.map((item, i) =>
      '<div class="legend-item">' +
      '<span class="legend-dot" style="background:' + donutColors[i % donutColors.length] + '"></span>' +
      '<span class="legend-label">' + item.label + '</span>' +
      '<span class="legend-value">' + item.value + '%</span>' +
      '</div>'
    ).join("");
  }
}

/* ==========================================================================
   8b. LINE CHART
   ========================================================================== */
function renderLineChart(containerId, data) {
  const container = document.getElementById(containerId);
  if (!container) return;

  const width = 600, height = 280;
  const padding = { top: 30, right: 24, bottom: 44, left: 44 };
  const plotW = width - padding.left - padding.right;
  const plotH = height - padding.top - padding.bottom;

  const xStep = data.length > 1 ? plotW / (data.length - 1) : 0;
  const points = data.map((d, i) => ({
    x: padding.left + i * xStep,
    y: padding.top + plotH - (d.value / 100) * plotH,
    label: d.label,
    value: d.value
  }));

  let grid = "";
  for (let v = 0; v <= 100; v += 25) {
    const gy = padding.top + plotH - (v / 100) * plotH;
    grid += '<line x1="' + padding.left + '" y1="' + gy + '" x2="' + (width - padding.right) + '" y2="' + gy + '" class="chart-grid"/>';
    grid += '<text x="' + (padding.left - 10) + '" y="' + (gy + 4) + '" text-anchor="end" class="chart-axis-text">' + v + '</text>';
  }

  let xLabels = "";
  points.forEach(p => {
    xLabels += '<text x="' + p.x + '" y="' + (height - padding.bottom + 22) + '" text-anchor="middle" class="chart-axis-text">' + p.label + '</text>';
  });

  const linePath = points.map((p, i) => (i === 0 ? "M" : "L") + p.x + " " + p.y).join(" ");
  const areaPath = linePath +
    " L " + points[points.length - 1].x + " " + (padding.top + plotH) +
    " L " + points[0].x + " " + (padding.top + plotH) + " Z";

  let dots = "";
  points.forEach(p => {
    dots += '<circle cx="' + p.x + '" cy="' + p.y + '" r="5" class="chart-dot"/>';
    dots += '<text x="' + p.x + '" y="' + (p.y - 12) + '" text-anchor="middle" class="chart-point-label">' + p.value + '%</text>';
  });

  container.innerHTML =
    '<svg viewBox="0 0 ' + width + ' ' + height + '" class="line-svg">' +
    '<defs><linearGradient id="trendGradient" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0%" stop-color="#6366f1" stop-opacity="0.3"/>' +
    '<stop offset="100%" stop-color="#6366f1" stop-opacity="0"/>' +
    '</linearGradient></defs>' +
    grid + xLabels +
    '<path d="' + areaPath + '" fill="url(#trendGradient)"/>' +
    '<path d="' + linePath + '" fill="none" class="chart-line"/>' +
    dots +
    '</svg>';
}

/* Render the candidate interview table rows */
function renderCandidateInterviews(tableId, interviews) {
  const tbody = document.getElementById(tableId);
  if (!tbody) return;
  tbody.innerHTML = "";

  if (!interviews || interviews.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:#94a3b8;">No interviews yet. Start a mock interview to see your history here.</td></tr>';
    return;
  }

  interviews.forEach(i => {
    const tr = document.createElement("tr");
    const badgeClass = i.status === "Completed" ? "badge-success" :
                       i.status === "Shortlisted" ? "badge-success" :
                       i.status === "Rejected" ? "badge-error" : "badge-warning";
    tr.innerHTML =
      '<td>' + i.title + '</td>' +
      '<td>' + i.interview_date + '</td>' +
      '<td>' + i.score + '%</td>' +
      '<td><span class="badge ' + badgeClass + '">' + i.status + '</span></td>' +
      '<td><button class="btn btn-small" onclick="showToast(\'Opening report for ' + i.title + '\')">View Report</button></td>';
    tbody.appendChild(tr);
  });
}

/* Front-end only resume upload feedback */
function handleResumeUpload(event) {
  const file = event.target.files[0];
  const feedback = document.getElementById("resumeFeedback");
  if (!file || !feedback) return;
  feedback.className = "upload-feedback success";
  feedback.textContent = "✅ Resume uploaded successfully — " + file.name;
}

function startMockInterview(role) {
  const feedback = document.getElementById("mockFeedback");
  if (!feedback) return;
  feedback.className = "mock-feedback success";
  feedback.textContent = "🎬 Starting " + role + " mock interview... (demo only)";
}

/* ==========================================================================
   8c. PDF REPORT — generate a real downloadable PDF using jsPDF
   ========================================================================== */
function downloadReport() {
  if (typeof window.jspdf === "undefined" || !window.jspdf.jsPDF) {
    showToast("PDF library not loaded. Check your internet connection.");
    return;
  }

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  const name = localStorage.getItem(STORAGE_KEYS.username) || "Candidate";

  doc.setFillColor(99, 102, 241);
  doc.rect(0, 0, 210, 32, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(20);
  doc.setFont("helvetica", "bold");
  doc.text("SmartHire AI", 14, 16);
  doc.setFontSize(12);
  doc.setFont("helvetica", "normal");
  doc.text("Candidate Performance Report", 14, 25);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.setFont("helvetica", "bold");
  doc.text("Candidate: " + name, 14, 46);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text("Report generated: " + new Date().toLocaleDateString(), 14, 53);

  const skills = window._candidateSkills || defaultCandidateSkills;
  const interviews = window._candidateInterviews || [];

  const avg = Math.round(skills.reduce((s, x) => s + x.value, 0) / skills.length);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("Overall Score: " + avg + "%", 14, 65);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text("Skill Breakdown", 14, 78);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  let y = 86;
  skills.forEach(skill => {
    doc.text(skill.label + ": " + skill.value + "%", 18, y);
    doc.setDrawColor(226, 232, 240);
    doc.setFillColor(226, 232, 240);
    doc.roundedRect(120, y - 4, 60, 5, 2, 2, "F");
    doc.setFillColor(99, 102, 241);
    doc.roundedRect(120, y - 4, (skill.value / 100) * 60, 5, 2, 2, "F");
    y += 10;
  });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text("Recent Interview History", 14, y + 4);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  y += 12;

  doc.setFillColor(238, 242, 249);
  doc.rect(14, y - 5, 182, 9, "F");
  doc.setFont("helvetica", "bold");
  doc.text("Interview", 16, y + 1);
  doc.text("Date", 110, y + 1);
  doc.text("Score", 140, y + 1);
  doc.text("Status", 165, y + 1);
  doc.setFont("helvetica", "normal");
  y += 9;

  interviews.forEach(i => {
    doc.text(i.title, 16, y + 1);
    doc.text(String(i.interview_date), 110, y + 1);
    doc.text(i.score + "%", 140, y + 1);
    doc.text(i.status, 165, y + 1);
    doc.setDrawColor(226, 232, 240);
    doc.line(14, y + 5, 196, y + 5);
    y += 9;
  });

  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text("This is a system-generated report from SmartHire AI.", 14, 285);

  doc.save("SmartHire_Candidate_Report.pdf");
  showToast("PDF report downloaded successfully.");
}

/* ==========================================================================
   9. RECRUITER PAGE — data loaded from Supabase
   ========================================================================== */
const defaultRecruiterAnalytics = [
  { label: "Technical Skills",   value: 74 },
  { label: "Communication",      value: 68 },
  { label: "Problem Solving",    value: 71 },
  { label: "Behavioural Skills", value: 66 }
];

/* Load all interviews that have a recruiter_id set (the recruiter's pool) */
async function loadRecruiterCandidates() {
  if (!supabaseClient) return [];
  const { data, error } = await supabaseClient
    .from("interviews")
    .select(`
      title, score, status,
      candidate:candidate_id (name)
    `)
    .not("recruiter_id", "is", null)
    .order("score", { ascending: false });

  if (error) return [];
  return data || [];
}

function renderRecruiterCandidates(tableId, candidates) {
  const tbody = document.getElementById(tableId);
  if (!tbody) return;
  tbody.innerHTML = "";

  if (!candidates || candidates.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:#94a3b8;">No candidates in your pipeline yet.</td></tr>';
    return;
  }

  candidates.forEach(c => {
    const badgeClass =
      c.status === "Shortlisted" ? "badge-success" :
      c.status === "Rejected"    ? "badge-error"   : "badge-warning";
    const tr = document.createElement("tr");
    const name = c.candidate ? c.candidate.name : "Unknown";
    tr.innerHTML =
      '<td>' + name + '</td>' +
      '<td>' + c.title + '</td>' +
      '<td>' + c.score + '%</td>' +
      '<td>1</td>' +
      '<td><span class="badge ' + badgeClass + '">' + c.status + '</span></td>' +
      '<td><button class="btn btn-small" onclick="showToast(\'Viewing ' + name + '\')">View</button></td>';
    tbody.appendChild(tr);
  });
}

function renderRecruiterReports(tableId, candidates) {
  const tbody = document.getElementById(tableId);
  if (!tbody) return;
  tbody.innerHTML = "";

  if (!candidates || candidates.length === 0) {
    tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:#94a3b8;">No reports available.</td></tr>';
    return;
  }

  candidates.forEach(c => {
    const tr = document.createElement("tr");
    const name = c.candidate ? c.candidate.name : "Unknown";
    tr.innerHTML =
      '<td>' + name + '</td>' +
      '<td>' + c.title + '</td>' +
      '<td><span class="badge badge-success">Ready</span></td>' +
      '<td><button class="btn btn-small" onclick="downloadReport()">Download</button></td>';
    tbody.appendChild(tr);
  });
}

function renderCompareBars(containerId) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.innerHTML = "";

  const a = [
    { label: "Technical", value: 84 },
    { label: "Communication", value: 80 },
    { label: "Problem Solving", value: 78 },
    { label: "Behavioural", value: 75 }
  ];
  const b = [
    { label: "Technical", value: 76 },
    { label: "Communication", value: 70 },
    { label: "Problem Solving", value: 72 },
    { label: "Behavioural", value: 68 }
  ];

  const colA = document.createElement("div");
  colA.className = "compare-col";
  colA.innerHTML = "<h4>🟦 Ananya Sharma</h4>";
  const colB = document.createElement("div");
  colB.className = "compare-col";
  colB.innerHTML = "<h4>🟧 Rahul Kumar</h4>";

  a.forEach(item => {
    colA.insertAdjacentHTML("beforeend",
      '<div class="progress-item"><div class="progress-head"><span>' + item.label + '</span><span>' + item.value + '%</span></div>' +
      '<div class="progress-track"><div class="progress-fill" data-width="' + item.value + '"></div></div></div>');
  });
  b.forEach(item => {
    colB.insertAdjacentHTML("beforeend",
      '<div class="progress-item"><div class="progress-head"><span>' + item.label + '</span><span>' + item.value + '%</span></div>' +
      '<div class="progress-track"><div class="progress-fill" data-width="' + item.value + '"></div></div></div>');
  });

  container.appendChild(colA);
  container.appendChild(colB);

  requestAnimationFrame(() => {
    container.querySelectorAll(".progress-fill").forEach(bar => {
      bar.style.width = bar.getAttribute("data-width") + "%";
    });
  });
}

/* ==========================================================================
   10. ADMIN PAGE — data loaded from Supabase
   ========================================================================== */
const defaultPlatformAnalytics = [
  { label: "Candidates",   value: 78 },
  { label: "Recruiters",   value: 18 },
  { label: "Admins",       value: 4  },
  { label: "Active Today", value: 62 }
];

async function loadAllProfiles() {
  if (!supabaseClient) return [];
  const { data, error } = await supabaseClient
    .from("profiles")
    .select("name, email, role, status, company")
    .order("created_at", { ascending: false });
  if (error) return [];
  return data || [];
}

async function loadActivityLog() {
  if (!supabaseClient) return [];
  const { data, error } = await supabaseClient
    .from("activity_log")
    .select("icon, text, time_label")
    .order("created_at", { ascending: false })
    .limit(10);
  if (error) return [];
  return data || [];
}

function renderAdminTable(tableId, rows, columns) {
  const tbody = document.getElementById(tableId);
  if (!tbody) return;
  tbody.innerHTML = "";

  if (!rows || rows.length === 0) {
    tbody.innerHTML = '<tr><td colspan="' + (columns.length + 1) + '" style="text-align:center;color:#94a3b8;">No records found.</td></tr>';
    return;
  }

  rows.forEach(row => {
    const tr = document.createElement("tr");
    let cells = "";
    columns.forEach(col => {
      if (col === "status") {
        const badgeClass = row.status === "Active" ? "badge-success" : "badge-warning";
        cells += '<td><span class="badge ' + badgeClass + '">' + row.status + '</span></td>';
      } else {
        cells += '<td>' + (row[col] || "—") + '</td>';
      }
    });
    cells += '<td><button class="btn btn-small" onclick="showToast(\'Manage ' + row.name + '\')">Manage</button></td>';
    tr.innerHTML = cells;
    tbody.appendChild(tr);
  });
}

function renderActivityList(listId, activities) {
  const list = document.getElementById(listId);
  if (!list) return;
  list.innerHTML = "";

  if (!activities || activities.length === 0) {
    list.innerHTML = '<li style="color:#94a3b8;">No recent activity.</li>';
    return;
  }

  activities.forEach(a => {
    const li = document.createElement("li");
    li.innerHTML =
      '<span class="act-icon">' + a.icon + '</span>' +
      '<span class="act-text"><strong>' + a.text + '</strong><span>' + a.time_label + '</span></span>';
    list.appendChild(li);
  });
}

/* ==========================================================================
   11. TOAST
   ========================================================================== */
let toastTimer = null;
function showToast(message) {
  let toast = document.querySelector(".toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.className = "toast";
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  void toast.offsetWidth;
  toast.classList.add("show");

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
}

/* ==========================================================================
   12. AI CHATBOT ASSISTANT
   ========================================================================== */
const CHAT_GREETING = "Hi there! I'm the SmartHire AI Assistant. Ask me about the platform, mock interviews, or how to get started.";

const CHAT_REPLIES = [
  {
    keywords: ["how", "platform", "work", "work"],
    reply: "SmartHire AI is an interview preparation platform. Candidates practice with AI-driven mock interviews, get performance analytics, and download reports. Recruiters review and compare candidates, while admins manage the whole platform."
  },
  {
    keywords: ["feature", "features", "include", "included", "offer"],
    reply: "Key features include AI-powered mock interviews, an AI Interview Analysis dashboard (eye contact, communication, confidence scoring), performance analytics with charts, downloadable PDF reports, candidate comparison tools, and role-based dashboards for candidates, recruiters, and admins."
  },
  {
    keywords: ["start", "get started", "getting started", "begin", "sign up", "login", "sign in", "register"],
    reply: "Getting started is easy! Click 'Get Started' or 'Login' on the home page, choose your role (Candidate, Recruiter, or Admin), enter your name and email, and you'll be taken to your dashboard. Candidates can start a mock interview right away."
  },
  {
    keywords: ["mock", "interview", "practice", "practice"],
    reply: "Mock interviews simulate a real interview environment. Go to the Mock Interviews section in the candidate dashboard, pick a role, and click Start. Afterwards, check the AI Interview Analysis section for detailed feedback on your performance."
  },
  {
    keywords: ["ai", "analysis", "score", "feedback", "eye contact", "confidence", "communication"],
    reply: "The AI Interview Analysis section scores you on eye contact, communication, confidence, facial expressions, posture, and voice clarity. It also shows an overall score, AI suggestions, your strengths, and an emotion summary based on your latest mock interview."
  },
  {
    keywords: ["report", "reports", "pdf", "download", "export"],
    reply: "Yes! You can download a detailed PDF report from the Reports section of the candidate dashboard. It includes your overall score, skill breakdown, and recent interview history."
  },
  {
    keywords: ["recruiter", "candidate", "compare", "hire", "hiring"],
    reply: "Recruiters can view candidate lists, check analytics, download reports, and compare two candidates side by side using the Compare Candidates tool to see skill bars next to each other."
  },
  {
    keywords: ["admin", "manage", "users", "platform", "settings"],
    reply: "Admins manage users and recruiters, monitor system activity, configure AI settings, and view platform-wide analytics from the admin dashboard."
  },
  {
    keywords: ["dark", "theme", "light", "mode", "color"],
    reply: "You can toggle between light and dark mode using the theme button in the top bar. Your preference is saved automatically for next time."
  },
  {
    keywords: ["resume", "cv", "upload"],
    reply: "Candidates can upload their resume in the Upload Resume section. It accepts common file formats and shows a confirmation once uploaded."
  },
  {
    keywords: ["template", "templates"],
    reply: "Recruiters can create and manage interview templates from the Interview Templates section to standardize how they assess candidates."
  },
  {
    keywords: ["history", "past", "previous", "record"],
    reply: "Your past mock interviews are listed in the Interview History section, showing the interview name, date, score, and status for each session."
  },
  {
    keywords: ["analytics", "performance", "progress", "improvement", "chart"],
    reply: "The Performance Analytics section shows a donut chart of your skill breakdown, and the Improvement Progress section tracks your score trend over time with a line chart."
  },
  {
    keywords: ["hello", "hi", "hey", "greetings", "yo"],
    reply: "Hello! How can I help you today? You can ask about mock interviews, features, getting started, or anything else about SmartHire AI."
  },
  {
    keywords: ["thank", "thanks", "thx", "great", "awesome", "nice", "cool"],
    reply: "You're welcome! Feel free to ask if you have any more questions. Good luck with your interviews!"
  },
  {
    keywords: ["bye", "goodbye", "see you", "later"],
    reply: "Goodbye! Don't forget to practice your mock interviews. See you soon!"
  }
];

const CHAT_DEFAULT_REPLY = "That's a great question! I can help with topics like how the platform works, available features, mock interviews, AI analysis, reports, and getting started. Try one of the suggestion chips above, or ask me something specific about SmartHire AI.";

let chatGreeted = false;

function getChatReply(text) {
  const lower = text.toLowerCase();
  let bestMatch = null;
  let bestScore = 0;
  CHAT_REPLIES.forEach(entry => {
    let score = 0;
    entry.keywords.forEach(kw => {
      if (lower.includes(kw)) score += kw.split(" ").length;
    });
    if (score > bestScore) { bestScore = score; bestMatch = entry; }
  });
  return bestMatch ? bestMatch.reply : CHAT_DEFAULT_REPLY;
}

function escapeChatText(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

function appendChatMessage(text, sender) {
  const messages = document.getElementById("chatMessages");
  if (!messages) return;
  const row = document.createElement("div");
  row.className = "chat-msg " + sender;
  const avatar = sender === "bot" ? '<div class="chat-msg-avatar">🤖</div>' : "";
  row.innerHTML = avatar + '<div class="chat-bubble">' + escapeChatText(text) + "</div>";
  messages.appendChild(row);
  messages.scrollTop = messages.scrollHeight;
}

function showChatTyping() {
  const messages = document.getElementById("chatMessages");
  if (!messages) return null;
  const row = document.createElement("div");
  row.className = "chat-typing";
  row.id = "chatTypingIndicator";
  row.innerHTML =
    '<div class="chat-msg-avatar">🤖</div>' +
    '<div class="chat-typing-dots"><span></span><span></span><span></span></div>';
  messages.appendChild(row);
  messages.scrollTop = messages.scrollHeight;
  return row;
}

function sendChatMessage(text) {
  const trimmed = text.trim();
  if (!trimmed) return;
  const input = document.getElementById("chatInput");
  if (input) input.value = "";

  appendChatMessage(trimmed, "user");

  const typingEl = showChatTyping();
  const delay = 900 + Math.random() * 600;
  setTimeout(() => {
    if (typingEl) typingEl.remove();
    appendChatMessage(getChatReply(trimmed), "bot");
  }, delay);
}

function toggleChatWindow(forceOpen) {
  const win = document.getElementById("chatWindow");
  const launcher = document.getElementById("chatLauncher");
  if (!win || !launcher) return;
  const shouldOpen = forceOpen === true ? true : forceOpen === false ? false : !win.classList.contains("open");
  win.classList.toggle("open", shouldOpen);
  launcher.classList.toggle("open", shouldOpen);

  if (shouldOpen && !chatGreeted) {
    chatGreeted = true;
    setTimeout(() => appendChatMessage(CHAT_GREETING, "bot"), 350);
  }
  if (shouldOpen) {
    const input = document.getElementById("chatInput");
    if (input) setTimeout(() => input.focus(), 300);
  }
}

function initChatbot() {
  const launcher = document.getElementById("chatLauncher");
  const closeBtn = document.getElementById("chatCloseBtn");
  const sendBtn = document.getElementById("chatSendBtn");
  const input = document.getElementById("chatInput");
  const chips = document.getElementById("chatChips");
  const attachBtn = document.getElementById("chatAttachBtn");
  const badge = document.getElementById("chatBadge");

  if (launcher) launcher.addEventListener("click", () => toggleChatWindow());
  if (closeBtn) closeBtn.addEventListener("click", () => toggleChatWindow(false));

  if (sendBtn && input) {
    sendBtn.addEventListener("click", () => sendChatMessage(input.value));
    input.addEventListener("keydown", e => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendChatMessage(input.value);
      }
    });
  }

  if (chips) {
    chips.addEventListener("click", e => {
      const chip = e.target.closest(".chat-chip");
      if (!chip) return;
      sendChatMessage(chip.getAttribute("data-q"));
    });
  }

  if (attachBtn) {
    attachBtn.addEventListener("click", () => showToast("File attachment is a demo feature."));
  }

  if (badge && launcher) {
    setTimeout(() => badge.classList.add("show"), 2500);
    launcher.addEventListener("mouseenter", () => badge.classList.add("show"));
    launcher.addEventListener("mouseleave", () => {
      setTimeout(() => badge.classList.remove("show"), 400);
    });
  }
}

/* ==========================================================================
   13. PAGE INIT — runs on every page once the DOM is ready
   ========================================================================== */
document.addEventListener("DOMContentLoaded", async function () {
  initTheme();

  const themeBtn = document.getElementById("themeToggle");
  if (themeBtn) themeBtn.addEventListener("click", toggleTheme);

  initChatbot();

  // Handle Google OAuth redirect callback (token in URL params)
  handleGoogleCallback();

  const menuBtn = document.getElementById("menuToggle");
  if (menuBtn && document.getElementById("navLinks")) {
    menuBtn.addEventListener("click", toggleMobileNav);
  }
  const loginModal = document.getElementById("loginModal");
  if (loginModal) {
    loginModal.addEventListener("click", function (e) {
      if (e.target === loginModal) closeLoginModal();
    });
  }
  const forgotModal = document.getElementById("forgotPasswordModal");
  if (forgotModal) {
    forgotModal.addEventListener("click", function (e) {
      if (e.target === forgotModal) closeForgotPasswordModal();
    });
  }
  // Set default auth mode
  if (document.getElementById("loginModal")) toggleAuthMode("login");

  // Live password validation
  const pwInput = document.getElementById("loginPassword");
  if (pwInput) {
    pwInput.addEventListener("input", function () {
      updatePwChecklist(this.value);
    });
  }

  // Confirm password match indicator
  const confirmPwInput = document.getElementById("loginConfirmPassword");
  if (confirmPwInput) {
    confirmPwInput.addEventListener("input", function () {
      const pw = document.getElementById("loginPassword").value;
      const feedback = document.getElementById("authFeedback");
      if (this.value && pw && this.value !== pw) {
        if (feedback) { feedback.className = "form-feedback error"; feedback.textContent = "Passwords do not match."; }
      } else if (this.value && pw && this.value === pw) {
        if (feedback) { feedback.className = "form-feedback success"; feedback.textContent = "Passwords match!"; }
      } else {
        if (feedback) { feedback.className = "form-feedback"; feedback.textContent = ""; }
      }
    });
  }

  const isCandidate = document.body.contains(document.getElementById("resumeInput")) ||
                      window.location.pathname.endsWith("candidate.html");
  const isRecruiter = window.location.pathname.endsWith("recruiter.html");
  const isAdmin     = window.location.pathname.endsWith("admin.html");

  if (isCandidate || isRecruiter || isAdmin) {
    if (!requireLogin()) return;
    loadUserData();

    if (isCandidate) {
      const interviews = await loadCandidateInterviews();
      window._candidateInterviews = interviews;

      let skills, trend;
      if (interviews.length > 0) {
        /* Use the most recent interview's skill scores */
        skills = interviewToSkills(interviews[0]);
        /* Build the trend line from all interviews, oldest -> newest */
        trend = interviews.slice().reverse().map(iv => ({
          label: iv.interview_date,
          value: iv.score
        }));
      } else {
        skills = defaultCandidateSkills;
        trend = defaultCandidateTrend;
      }
      window._candidateSkills = skills;

      renderProgressBars("perfBars", skills);
      renderDonutChart("donutChart", skills);
      renderLineChart("lineChart", trend);
      renderCandidateInterviews("recentInterviews", interviews);
      renderCandidateInterviews("historyTable", interviews);
    }

    if (isRecruiter) {
      const candidates = await loadRecruiterCandidates();
      renderProgressBars("analyticsBars",  defaultRecruiterAnalytics);
      renderProgressBars("analyticsBars2", defaultRecruiterAnalytics);
      renderRecruiterCandidates("candidateTable", candidates);
      renderRecruiterCandidates("candidateTable2", candidates);
      renderRecruiterReports("reportTable", candidates);
      renderCompareBars("compareBars");
    }

    if (isAdmin) {
      const [profiles, activities] = await Promise.all([loadAllProfiles(), loadActivityLog()]);
      const users      = profiles.filter(p => p.role !== "recruiter");
      const recruiters = profiles.filter(p => p.role === "recruiter");

      renderAdminTable("userTable", users, ["name", "email", "role", "status"]);
      renderAdminTable("recruiterTable", recruiters, ["name", "email", "company", "status"]);
      renderActivityList("activityList", activities);
      renderActivityList("activityList2", activities);
      renderProgressBars("platformBars", defaultPlatformAnalytics);
    }
  }
});
