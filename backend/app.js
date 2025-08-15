require("dotenv").config();
const express = require("express");
const bcrypt = require("bcrypt");
const cors = require("cors");
const session = require("express-session");
const passport = require("passport");
const GoogleStrategy = require("passport-google-oauth20").Strategy;
const FacebookStrategy = require("passport-facebook").Strategy;
const db = require("./db"); // adjust your db path

const app = express();
const PORT = process.env.PORT || 5500;

// --- Middleware ---
app.use(cors({ origin: ["http://127.0.0.1:5500", "http://localhost:5500"], credentials: true }));
app.use(express.json());
app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false
}));
app.use(passport.initialize());
app.use(passport.session());

// --- In-memory OTP store ---
const otps = {};
function sendOTP(destination, otp) { console.log(`Send OTP ${otp} to ${destination}`); }

// --- Passport session ---
passport.serializeUser((user, done) => done(null, user.id));
passport.deserializeUser(async (id, done) => {
  try {
    const [user] = await db.query("SELECT * FROM users WHERE id = ?", [id]);
    done(null, user[0]);
  } catch (err) { done(err, null); }
});


// --- Google OAuth --- 
passport.use(new GoogleStrategy({
  clientID: process.env.GOOGLE_CLIENT_ID,
  clientSecret: process.env.GOOGLE_CLIENT_SECRET,
  callbackURL: "/auth/google/callback"
}, async (accessToken, refreshToken, profile, done) => {
  try {
    const [existing] = await db.query("SELECT * FROM users WHERE email = ?", [profile.emails[0].value]);

    if (existing.length) {
      // user already exists → signal failure
      return done(null, false, { message: "email_exists" });
    }

    // new user → create account
    const [result] = await db.query(
      "INSERT INTO users (fullName, email, isVerified) VALUES (?, ?, 1)",
      [profile.displayName, profile.emails[0].value]
    );
    const [newUser] = await db.query("SELECT * FROM users WHERE id = ?", [result.insertId]);
    done(null, newUser[0]);
  } catch (err) {
    done(err, null);
  }
}));

// --- Google routes ---
app.get("/auth/google", passport.authenticate("google", { scope: ["profile", "email"] }));

app.get("/auth/google/callback", (req, res, next) => {
  passport.authenticate("google", (err, user, info) => {
    if (err) return next(err);

    if (!user) {
      // redirect to login page with error query
      return res.redirect("/login.html?error=email_exists");
    }

    req.logIn(user, (err) => {
      if (err) return next(err);
      return res.redirect("/dashboard.html");
    });
  })(req, res, next);
});




// --- Facebook OAuth ---

// const FacebookStrategy = require("passport-facebook").Strategy;

// passport.use(new FacebookStrategy({
//   clientID: process.env.FB_APP_ID,
//   clientSecret: process.env.FB_APP_SECRET,
//   callbackURL: "/auth/facebook/callback",
//   profileFields: ["id", "displayName", "emails"]
// }, async (accessToken, refreshToken, profile, done) => {
//   try {
//     const email = profile.emails?.[0].value;
//     if (!email) return done(null, false, { message: "no_email" });

//     const [existing] = await db.query("SELECT * FROM users WHERE email = ?", [email]);
//     if (existing.length) return done(null, false, { message: "email_exists" });

//     // new user → create account
//     const [result] = await db.query(
//       "INSERT INTO users (fullName, email, isVerified) VALUES (?, ?, 1)",
//       [profile.displayName, email]
//     );
//     const [newUser] = await db.query("SELECT * FROM users WHERE id = ?", [result.insertId]);
//     done(null, newUser[0]);
//   } catch (err) {
//     done(err, null);
//   }
// }));

// --- Facebook routes ---
// app.get("/auth/facebook", passport.authenticate("facebook", { scope: ["email"] }));

// app.get("/auth/facebook/callback", (req, res, next) => {
//   passport.authenticate("facebook", (err, user, info) => {
//     if (err) return next(err);

//     if (!user) {
//       if (info?.message === "email_exists") {
//         return res.redirect("/login.html?error=email_exists");
//       }
//       if (info?.message === "no_email") {
//         return res.redirect("/login.html?error=no_email");
//       }
//       return res.redirect("/login.html");
//     }

//     req.logIn(user, (err) => {
//       if (err) return next(err);
//       return res.redirect("/dashboard.html");
//     });
//   })(req, res, next);
// });


// --- Signup ---
app.post("/signup", async (req, res) => {
  try {
    const { fullName, email, phone, gender, password } = req.body;
    if (!fullName || !email || !phone || !gender || !password)
      return res.status(400).json({ success: false, message: "All fields required" });

    const [existing] = await db.query("SELECT id FROM users WHERE email = ?", [email]);
    if (existing.length > 0) return res.status(409).json({ success: false, message: "Email exists" });

    const hashed = await bcrypt.hash(password, 10);
    await db.query(
      "INSERT INTO users (fullName, email, phone, gender, password, isVerified) VALUES (?, ?, ?, ?, ?, 0)",
      [fullName, email, phone, gender, hashed]
    );

    const otp = Math.floor(100000 + Math.random() * 900000);
    otps[phone] = otp;
    sendOTP(phone, otp);

    res.status(201).json({ success: true, message: "User registered. Enter OTP to verify.", phone });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

// --- Login ---
app.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ success: false, message: "Email and password required" });

    const [user] = await db.query("SELECT * FROM users WHERE email = ?", [email]);
    if (!user.length) return res.status(401).json({ success: false, message: "User not found" });

    const match = await bcrypt.compare(password, user[0].password);
    if (!match) return res.status(401).json({ success: false, message: "Incorrect password" });

    if (!user[0].isVerified) {
      const otp = Math.floor(100000 + Math.random() * 900000);
      otps[user[0].phone] = otp;
      sendOTP(user[0].phone, otp);
      return res.status(403).json({ success: false, message: "OTP required", phone: user[0].phone });
    }

    res.json({ success: true, message: "Login successful", phone: user[0].phone });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

// --- Verify OTP ---
app.post("/verify-otp", async (req, res) => {
  const { phone, otp } = req.body;
  if (!phone || !otp) return res.status(400).json({ success: false, message: "Phone and OTP required" });

  if (otps[phone] && otps[phone].toString() === otp.toString()) {
    delete otps[phone];
    await db.query("UPDATE users SET isVerified = 1 WHERE phone = ?", [phone]);
    return res.json({ success: true, message: "OTP verified. You can login now." });
  }

  return res.status(400).json({ success: false, message: "Invalid OTP" });
});

// --- BACKEND: Resend OTP ---
app.post("/resend-otp", async (req, res) => {
  try {
    const { phone } = req.body;
    if (!phone) return res.status(400).json({ success: false, message: "Phone required" });

    const otp = Math.floor(100000 + Math.random() * 900000);
    otps[phone] = otp;
    sendOTP(phone, otp);

    res.json({ success: true, message: "OTP sent" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});


// --- Start server ---
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
