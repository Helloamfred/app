// --- OTP & login/signup state ---
let signedUpPhone = null;      // OTP target after signup
let loginOtpDestination = null; // OTP target after login
let otpCountdown;
const resendBtn = document.getElementById("resendOtpBtn");

// --- Display query errors from OAuth ---
document.addEventListener("DOMContentLoaded", () => {
  const params = new URLSearchParams(window.location.search);
  const error = params.get("error");
  const errorMsgDiv = document.getElementById("error-msg");

  if (error === "email_exists") {
    errorMsgDiv.textContent = "Email already exists. Please login normally.";
  } else if (error === "no_email") {
    errorMsgDiv.textContent = "Facebook account has no email. Use another signup method.";
  }

  // Clean URL to prevent repeated messages
  window.history.replaceState({}, document.title, window.location.pathname);
});

// --- Show/hide tabs ---
function showTab(tabId, event) {
  const tabs = document.querySelectorAll(".tab-content");
  const buttons = document.querySelectorAll(".tab-buttons button");

  tabs.forEach(tab => tab.classList.remove("active"));
  buttons.forEach(btn => btn.classList.remove("active"));

  document.getElementById(tabId).classList.add("active");
  if (event?.target) event.target.classList.add("active");

  if (tabId === "otpVerification") startOtpTimer(); // start timer on OTP tab
}

// --- Inline message helper ---
function showMessage(msg, color = "red") {
  const div = document.getElementById("error-msg");
  div.style.color = color;
  div.textContent = msg;
}

function showOtpMessage(msg, color = "red") {
  const otpMsgDiv = document.getElementById("otp-message");
  otpMsgDiv.style.color = color;
  otpMsgDiv.textContent = msg;
}

// --- SIGNUP ---
async function signupUser() {
  const fullName = document.getElementById("signupName").value.trim();
  const email = document.getElementById("signupEmail").value.trim();
  const phone = document.getElementById("signupPhone").value.trim();
  const gender = document.getElementById("signupGender").value;
  const password = document.getElementById("signupPassword").value;
  const confirmPassword = document.getElementById("confirmPassword").value;

  if (!fullName || !email || !phone || !gender || !password || !confirmPassword)
    return showMessage("Please fill in all fields.");

  if (password !== confirmPassword) return showMessage("Passwords do not match");

  const strongPassword = /^(?=.*[A-Z])(?=.*[a-z])(?=.*\d).{8,}$/;
  if (!strongPassword.test(password)) return showMessage("Password must be 8+ chars, include uppercase, lowercase, and number.");

  try {
    const res = await fetch("http://localhost:5500/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fullName, email, phone, gender, password })
    });
    const data = await res.json();
    if (!res.ok) return showMessage(data.message || "Signup failed");

    // Signup success → OTP
    signedUpPhone = data.phone;
    showMessage(data.message, "green");
    showTab("otpVerification");
  } catch (err) {
    console.error(err);
    showMessage("Error connecting to server");
  }
}

// --- LOGIN ---
async function loginUser() {
  const email = document.getElementById("loginEmail").value.trim();
  const password = document.getElementById("loginPassword").value.trim();
  if (!email || !password) return showMessage("Enter both email and password.");

  try {
    const res = await fetch("http://localhost:5500/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password })
    });
    const data = await res.json();

    if (!data.success && res.status === 403) {

// OTP required
      loginOtpDestination = data.phone || data.email;
      showMessage(data.message || "OTP required. Check your phone.", "#333");
      showTab("otpVerification");
    } else if (data.success && !data.phone) {
      window.location.href = "/dashboard.html"; // normal login
    } else if (data.success && data.phone) {
      loginOtpDestination = data.phone || data.email;
      showMessage("OTP sent. Please verify to continue.", "#333");
      showTab("otpVerification");
    } else {
      showMessage(data.message || "Login failed");
    }
  } catch (err) {
    console.error(err);
    showMessage("Error connecting to server");
  }
}

// --- OTP Timer ---
function startOtpTimer(duration = 120) { // 2 minutes
  clearInterval(otpCountdown);
  let timeLeft = duration;
  const timerDiv = document.getElementById("otp-timer");

  resendBtn.disabled = true;
  resendBtn.style.opacity = 0.5;

  otpCountdown = setInterval(() => {
    const minutes = Math.floor(timeLeft / 60);
    const seconds = timeLeft % 60;
    timerDiv.textContent = `OTP expires in ${minutes}:${seconds < 10 ? "0" : ""}${seconds}`;
    timeLeft--;

    if (timeLeft < 0) {
      clearInterval(otpCountdown);
      timerDiv.textContent = "OTP expired. You can request a new one.";
      resendBtn.disabled = false;
      resendBtn.style.opacity = 1;
    }
  }, 1000);
}

// --- OTP Verification ---
async function verifyOtp() {
  const otp = document.getElementById("otpInput").value.trim();
  if (!otp) return showOtpMessage("Enter OTP");

  const destination = signedUpPhone || loginOtpDestination;
  if (!destination) return showOtpMessage("No OTP destination found.");

  try {
    const res = await fetch("http://localhost:5500/verify-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone: destination, otp })
    });
    const data = await res.json();

    if (data.success) {
      showOtpMessage(data.message, "green");
      clearInterval(otpCountdown);

      if (loginOtpDestination) window.location.href = "/dashboard.html";
      else showTab("login");

      signedUpPhone = null;
      loginOtpDestination = null;
    } else {
      showOtpMessage(data.message);
    }
  } catch (err) {
    console.error(err);
    showOtpMessage("Error verifying OTP");
  }
}

// --- RESEND OTP ---
resendBtn.addEventListener("click", async () => {
  const destination = signedUpPhone || loginOtpDestination;
  if (!destination) return showMessage("No OTP destination found.");

  try {
    const res = await fetch("http://localhost:5500/resend-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone: destination })
    });
    const data = await res.json();

    if (data.success) {
      showMessage("OTP resent successfully!", "green");
      startOtpTimer(); // restart countdown
    } else {
      showMessage(data.message || "Failed to resend OTP");
    }
  } catch (err) {
    console.error(err);
    showMessage("Error connecting to server");
  }
});

// --- PASSWORD STRENGTH & Toggle ---
document.addEventListener("DOMContentLoaded", () => {
  const passwordInput = document.getElementById("signupPassword");
  const strengthMsg = document.getElementById("passwordStrength");

  passwordInput.addEventListener("input", e => {
    const value = e.target.value;
    let strength = "", color = "";

    if (value.length < 6) { strength = "Weak"; color = "red"; }
    else if (/[A-Za-z]/.test(value) && /\d/.test(value) && value.length >= 8) { strength = "Strong"; color = "green"; }
    else { strength = "Medium"; color = "orange"; }

    strengthMsg.textContent = `Strength: ${strength}`;
    strengthMsg.style.color = color;
  });

  document.querySelectorAll(".toggle-password").forEach(btn => {
    btn.addEventListener("click", () => {
      const input = document.getElementById(btn.getAttribute("data-target"));
      input.type = input.type === "password" ? "text" : "password";
    });
  });

  // Event listeners
  document.getElementById("loginBtn").addEventListener("click", loginUser);
  document.getElementById("signupBtn").addEventListener("click", signupUser);
  document.getElementById("verifyOtpBtn").addEventListener("click", verifyOtp);
});
