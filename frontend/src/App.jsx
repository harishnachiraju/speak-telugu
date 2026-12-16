import React, { useState, useEffect, useRef, useCallback } from "react";
import { CATEGORIES, BADGES, STICKERS } from "./data/content.js";
import { api } from "./api.js";
import { watchUser, signInWithGoogle, signOutEverywhere, claims, setupFamily, friendlyAuthError } from "./firebase.js";

/* చిలుక Telugu — speak-first Telugu for kids.
   A parent signs in with Google (their first sign-in creates their own family) →
   picks a child profile → that profile's progress (in the DB) drives the learning app. */

const findCat = (id) => CATEGORIES.find((c) => c.id === id);
const levelFromXp = (xp) => Math.floor(xp / 100) + 1;
const xpInLevel = (xp) => xp % 100;
const shuffle = (arr) => [...arr].sort(() => Math.random() - 0.5);
const AVATAR_COLORS = ["#FF9F1C", "#118AB2", "#EF476F", "#06A77D", "#9B5DE5", "#F4A300"];

function speak(teText) {
  try {
    if (typeof window === "undefined" || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const voices = window.speechSynthesis.getVoices();
    const teVoice = voices.find((v) => /te[-_]/i.test(v.lang) || /telugu/i.test(v.name));
    const u = new SpeechSynthesisUtterance(teText);
    u.lang = "te-IN"; u.rate = 0.8;
    if (teVoice) u.voice = teVoice;
    window.speechSynthesis.speak(u);
  } catch (e) { /* TTS unavailable — the say-it guide covers it */ }
}

const STYLE = `
@import url('https://fonts.googleapis.com/css2?family=Baloo+Tammudu+2:wght@500;600;700;800&display=swap');
:root{ --cream:#FFF8EC; --ink:#3A2D1F; --mango:#FF9F1C; --peacock:#118AB2;
  --berry:#EF476F; --leaf:#06A77D; --grape:#9B5DE5; --paper:#FFFFFF; }
*{box-sizing:border-box} html,body,#root{height:100%;margin:0}
.tk-root{ font-family:'Baloo Tammudu 2','Noto Sans Telugu',system-ui,'Segoe UI Rounded','Comic Sans MS',sans-serif;
  color:var(--ink); background:var(--cream); min-height:100%; width:100%;
  background-image:radial-gradient(rgba(255,159,28,.12) 2px, transparent 2px);
  background-size:26px 26px; -webkit-tap-highlight-color:transparent; }
.tk-wrap{max-width:520px;margin:0 auto;padding:14px 14px 90px;}
.tk-card{background:var(--paper);border-radius:26px;padding:18px;
  box-shadow:0 8px 0 rgba(58,45,31,.07),0 14px 28px rgba(58,45,31,.10);}
.tk-btn{border:none;cursor:pointer;font-family:inherit;font-weight:800;border-radius:22px;
  padding:14px 18px;font-size:18px;color:#fff;box-shadow:0 5px 0 rgba(0,0,0,.18);transition:transform .08s, box-shadow .08s;}
.tk-btn:active{transform:translateY(4px);box-shadow:0 1px 0 rgba(0,0,0,.18);}
.tk-btn:focus-visible{outline:4px solid #3A2D1F33;outline-offset:2px;}
.tk-btn:disabled{opacity:.5;cursor:default;}
.tk-ghost{background:#fff;color:var(--ink);box-shadow:0 5px 0 rgba(58,45,31,.12);}
.tk-link{background:none;border:none;color:var(--peacock);font-family:inherit;font-weight:800;cursor:pointer;font-size:15px;padding:6px;}
.tk-err{color:var(--berry);font-weight:800;font-size:14px;margin-top:10px;}
.tk-input{font-family:inherit;font-weight:700;font-size:18px;border:3px solid #00000015;border-radius:18px;padding:12px 14px;width:100%;margin-top:10px;}
.tk-pill{display:inline-flex;align-items:center;gap:6px;background:#fff;border-radius:999px;
  padding:7px 12px;font-weight:800;font-size:15px;box-shadow:0 3px 0 rgba(58,45,31,.10);}
.tk-toggle{border:none;cursor:pointer;font-family:inherit;font-weight:800;font-size:14px;
  border-radius:999px;padding:7px 12px;box-shadow:0 3px 0 rgba(58,45,31,.10);}
.tk-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;}
.tk-avatar{width:64px;height:64px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:30px;font-weight:800;color:#fff;margin:0 auto 6px;}
.tk-world{border:none;cursor:pointer;font-family:inherit;text-align:left;border-radius:24px;
  padding:16px;color:#fff;font-weight:800;box-shadow:0 6px 0 rgba(0,0,0,.16);transition:transform .08s,box-shadow .08s;}
.tk-world:active{transform:translateY(4px);box-shadow:0 2px 0 rgba(0,0,0,.16);}
.tk-bar{height:14px;background:#00000014;border-radius:999px;overflow:hidden;}
.tk-bar > i{display:block;height:100%;border-radius:999px;transition:width .5s ease;}
.tk-opt{border:3px solid #00000010;background:#fff;cursor:pointer;font-family:inherit;border-radius:20px;
  padding:16px 10px;font-weight:800;font-size:17px;color:var(--ink);box-shadow:0 4px 0 rgba(58,45,31,.10);transition:transform .06s;}
.tk-opt:active{transform:translateY(3px);}
.tk-opt.right{border-color:var(--leaf);background:#E8FBF3;}
.tk-opt.wrong{border-color:var(--berry);background:#FDE7EE;}
.tk-say{font-size:28px;font-weight:800;letter-spacing:.5px;}
.tk-listen{font-size:30px;width:84px;height:84px;border-radius:50%;border:none;cursor:pointer;color:#fff;
  box-shadow:0 6px 0 rgba(0,0,0,.18);transition:transform .08s,box-shadow .08s;}
.tk-listen:active{transform:translateY(4px);box-shadow:0 2px 0 rgba(0,0,0,.18);}
.tk-script{font-size:22px;opacity:.5;font-weight:700;}
.tk-chip{border:3px solid #00000012;background:#fff;cursor:pointer;font-family:inherit;border-radius:16px;
  padding:10px 14px;font-weight:800;font-size:18px;color:var(--ink);box-shadow:0 3px 0 rgba(58,45,31,.10);transition:transform .06s;}
.tk-chip:active{transform:translateY(2px);}
.tk-chip small{display:block;font-size:12px;opacity:.6;font-weight:700;}
.tk-slot{min-height:58px;border:3px dashed #00000018;border-radius:16px;display:flex;flex-wrap:wrap;gap:8px;
  align-items:center;justify-content:center;padding:10px;}
.tk-parrot{font-size:46px;display:inline-block;}
@keyframes bob{0%,100%{transform:translateY(0) rotate(-2deg)}50%{transform:translateY(-8px) rotate(2deg)}}
.bob{animation:bob 2.4s ease-in-out infinite;}
@keyframes pop{0%{transform:scale(.6);opacity:0}60%{transform:scale(1.1)}100%{transform:scale(1);opacity:1}}
.pop{animation:pop .35s ease both;}
@keyframes ring{0%{transform:scale(1)}40%{transform:scale(1.18)}100%{transform:scale(1)}}
.ring{animation:ring .5s ease;}
@keyframes dotpulse{0%,100%{opacity:.3}50%{opacity:1}}
.recdot{display:inline-block;width:10px;height:10px;border-radius:50%;background:var(--berry);animation:dotpulse 1s infinite;}
@keyframes fall{to{transform:translateY(110vh) rotate(540deg);opacity:.9}}
.confetti{position:fixed;top:-20px;width:12px;height:16px;border-radius:3px;z-index:60;animation:fall linear forwards;}
.tk-nav{position:fixed;left:0;right:0;bottom:0;display:flex;justify-content:center;gap:8px;padding:10px;background:linear-gradient(#fff0,#FFF8EC 40%);}
.tk-navbtn{border:none;background:#fff;cursor:pointer;font-family:inherit;font-weight:800;border-radius:18px;
  padding:9px 14px;font-size:14px;color:var(--ink);box-shadow:0 4px 0 rgba(58,45,31,.10);}
.tk-navbtn.on{color:#fff;}
.lock{filter:grayscale(1);opacity:.45;}
@media (prefers-reduced-motion: reduce){ .bob,.pop,.ring,.confetti,.recdot{animation:none !important;} }
`;

/* ---------- atoms ---------- */
function Confetti({ show }) {
  if (!show) return null;
  const colors = ["#FF9F1C", "#118AB2", "#EF476F", "#06A77D", "#9B5DE5", "#F4A300"];
  return (<>{Array.from({ length: 60 }).map((_, i) => (
    <span key={i} className="confetti" style={{ left: `${Math.random() * 100}%`, background: colors[i % colors.length], animationDuration: `${1.6 + Math.random() * 1.4}s`, animationDelay: `${Math.random() * 0.4}s` }} />
  ))}</>);
}
function ProgressDots({ n, qi, color }) {
  return (<div style={{ display: "flex", gap: 5, justifyContent: "center", marginBottom: 14 }}>
    {Array.from({ length: n }).map((_, i) => (<span key={i} style={{ width: 26, height: 8, borderRadius: 99, background: i < qi ? color : i === qi ? "#00000033" : "#00000014" }} />))}
  </div>);
}
function BackBar({ go, title }) {
  return (<div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
    <button className="tk-btn tk-ghost" style={{ padding: "10px 14px" }} onClick={() => go({ name: "home" })}>←</button>
    <div style={{ fontWeight: 800, fontSize: 22 }}>{title}</div>
  </div>);
}
function Shell({ children }) {
  return (<div className="tk-root"><style>{STYLE}</style><div className="tk-wrap">{children}</div></div>);
}

/* ---------- sign-in screen (Google) ---------- */
function AuthScreen({ error, signedIn, busy, onSignIn, onSignOut, onRetry }) {
  return (
    <Shell>
      <div style={{ paddingTop: 40 }}>
        <div style={{ textAlign: "center", marginBottom: 16 }}>
          <div className="tk-parrot bob">🦜</div>
          <h1 style={{ fontSize: 28, margin: "6px 0 0" }}>చిలుక Telugu</h1>
          <p style={{ opacity: .7, fontWeight: 700, marginTop: 2 }}>Speak Telugu — for kids</p>
        </div>
        <div className="tk-card">
          <div style={{ fontWeight: 800, fontSize: 20, marginBottom: 4 }}>
            {signedIn ? "Almost there" : "Parents, sign in"}
          </div>
          <div style={{ fontSize: 13, opacity: .65, fontWeight: 700 }}>
            {signedIn ? "We couldn't finish setting up your account." : "Use your Google account. You'll set up your child's profile next."}
          </div>
          {error && <div className="tk-err">{error}</div>}
          {signedIn ? (
            <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <button className="tk-btn" style={{ flex: 1, background: "var(--mango)" }} onClick={onRetry}>Try again</button>
              <button className="tk-btn" style={{ flex: 1 }} onClick={onSignOut}>Use another account</button>
            </div>
          ) : (
            <button className="tk-btn" style={{ width: "100%", background: "var(--mango)", marginTop: 12 }} disabled={busy} onClick={onSignIn}>
              {busy ? "Please wait…" : "Sign in with Google →"}
            </button>
          )}
        </div>
      </div>
    </Shell>
  );
}

/* ---------- parent dashboard ---------- */
const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function ActivityBar({ day, maxVal, colors }) {
  const total = day.wordsLearned + day.quizAnswered + day.phrasesBuilt;
  const barMaxPx = 120;
  const barH = maxVal > 0 ? Math.round((total / maxVal) * barMaxPx) : 0;
  const wPct = (v) => total > 0 ? `${Math.round((v / total) * 100)}%` : "0%";
  const label = new Date(day.date + "T00:00:00");
  const dayName = DAY_LABELS[label.getDay()];
  const dateNum = label.getDate();

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", flex: 1, minWidth: 0 }}>
      {/* number above bar */}
      <div style={{ fontSize: 11, fontWeight: 800, opacity: total ? 1 : 0.25, marginBottom: 3, lineHeight: 1 }}>
        {total || "·"}
      </div>
      {/* bar */}
      <div style={{ width: "80%", height: barMaxPx, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
        {total > 0 ? (
          <div style={{ width: "100%", height: barH, borderRadius: 6, overflow: "hidden", display: "flex", flexDirection: "column" }}>
            <div style={{ height: wPct(day.phrasesBuilt), background: "var(--grape)", minHeight: day.phrasesBuilt ? 4 : 0 }} />
            <div style={{ height: wPct(day.quizAnswered), background: "var(--peacock)", minHeight: day.quizAnswered ? 4 : 0 }} />
            <div style={{ flex: 1, background: "var(--mango)", minHeight: day.wordsLearned ? 4 : 0 }} />
          </div>
        ) : (
          <div style={{ width: "100%", height: 4, borderRadius: 4, background: "#00000010" }} />
        )}
      </div>
      {/* date label */}
      <div style={{ marginTop: 4, textAlign: "center", lineHeight: 1.2 }}>
        <div style={{ fontSize: 10, fontWeight: 800, opacity: 0.5 }}>{dayName}</div>
        <div style={{ fontSize: 10, fontWeight: 700, opacity: 0.4 }}>{dateNum}</div>
      </div>
    </div>
  );
}

function ProfileDashCard({ profile, idx }) {
  const [data, setData] = useState(null);
  const [range, setRange] = useState(14);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setBusy(true);
    api.getDailyLog(profile.id, range)
      .then((r) => setData(r.days))
      .catch(() => setData([]))
      .finally(() => setBusy(false));
  }, [profile.id, range]);

  const color = AVATAR_COLORS[idx % AVATAR_COLORS.length];
  const days = data || [];
  const maxVal = Math.max(1, ...days.map((d) => d.wordsLearned + d.quizAnswered + d.phrasesBuilt));

  // weekly summary (last 7 days)
  const last7 = days.slice(-7);
  const totWords  = last7.reduce((s, d) => s + d.wordsLearned, 0);
  const totQuiz   = last7.reduce((s, d) => s + d.quizAnswered, 0);
  const totPhrases = last7.reduce((s, d) => s + d.phrasesBuilt, 0);
  const totXp     = last7.reduce((s, d) => s + d.xpEarned, 0);
  const activeDays = last7.filter((d) => d.wordsLearned + d.quizAnswered + d.phrasesBuilt > 0).length;

  return (
    <div className="tk-card" style={{ marginBottom: 16 }}>
      {/* profile header */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
        <div className="tk-avatar" style={{ background: color, width: 48, height: 48, fontSize: 22, margin: 0 }}>
          {(profile.name || "?").charAt(0).toUpperCase()}
        </div>
        <div>
          <div style={{ fontWeight: 800, fontSize: 18 }}>{profile.name}</div>
          <div style={{ fontSize: 12, opacity: 0.6, fontWeight: 700 }}>
            ⭐ Level {levelFromXp(profile.xp)} · 🔥 {profile.streak?.count || 0} day streak
          </div>
        </div>
        {/* range toggle */}
        <div style={{ marginLeft: "auto", display: "flex", gap: 4 }}>
          {[7, 14, 30].map((n) => (
            <button key={n} onClick={() => setRange(n)}
              style={{ border: "2px solid " + (range === n ? color : "#00000015"),
                background: range === n ? color : "#fff", color: range === n ? "#fff" : "var(--ink)",
                borderRadius: 10, padding: "4px 8px", fontFamily: "inherit", fontWeight: 800,
                fontSize: 12, cursor: "pointer" }}>
              {n}d
            </button>
          ))}
        </div>
      </div>

      {/* 7-day summary pills */}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }}>
        <span className="tk-pill" style={{ fontSize: 13 }}>📅 {activeDays}/7 active days</span>
        <span className="tk-pill" style={{ fontSize: 13 }}>📚 {totWords} words</span>
        <span className="tk-pill" style={{ fontSize: 13 }}>🎮 {totQuiz} quiz</span>
        <span className="tk-pill" style={{ fontSize: 13 }}>🧩 {totPhrases} phrases</span>
        <span className="tk-pill" style={{ fontSize: 13 }}>⭐ {totXp} XP</span>
      </div>

      {/* bar chart */}
      {busy ? (
        <div style={{ textAlign: "center", padding: 20, opacity: 0.5, fontWeight: 700 }}>Loading…</div>
      ) : (
        <>
          <div style={{ display: "flex", gap: 2, alignItems: "flex-end", padding: "0 2px" }}>
            {days.map((d) => <ActivityBar key={d.date} day={d} maxVal={maxVal} />)}
          </div>
          {/* legend */}
          <div style={{ display: "flex", gap: 12, marginTop: 10, justifyContent: "center" }}>
            {[["var(--mango)", "Words"], ["var(--peacock)", "Quiz"], ["var(--grape)", "Phrases"]].map(([c, l]) => (
              <div key={l} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 700, opacity: 0.7 }}>
                <span style={{ width: 10, height: 10, borderRadius: 3, background: c, display: "inline-block" }} />
                {l}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function ParentDashboard({ account, profiles, onBack, onLogout }) {
  return (
    <Shell>
      <div style={{ display: "flex", alignItems: "center", marginBottom: 16 }}>
        <button className="tk-btn tk-ghost" style={{ padding: "10px 14px", marginRight: 10 }} onClick={onBack}>←</button>
        <div>
          <div style={{ fontWeight: 800, fontSize: 22 }}>Parent Dashboard</div>
          <div style={{ fontSize: 12, opacity: 0.6, fontWeight: 700 }}>{account?.email}</div>
        </div>
        <button className="tk-link" style={{ marginLeft: "auto" }} onClick={onLogout}>Log out</button>
      </div>

      {profiles.length === 0 ? (
        <div className="tk-card" style={{ textAlign: "center", padding: 32, opacity: 0.6 }}>
          <div style={{ fontSize: 32 }}>👶</div>
          <div style={{ fontWeight: 800, marginTop: 8 }}>No child profiles yet</div>
        </div>
      ) : (
        profiles.map((pr, i) => <ProfileDashCard key={pr.id} profile={pr} idx={i} />)
      )}
    </Shell>
  );
}

/* ---------- profile picker ---------- */
// The children in the family; a parent adds them.
function ProfilePicker({ account, profiles, canAdd, onPick, onCreate, onLogout, onDashboard }) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  const create = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try { await onCreate(name.trim()); } finally { setBusy(false); }
  };

  return (
    <Shell>
      <div style={{ display: "flex", alignItems: "center", marginBottom: 14 }}>
        <div><div style={{ fontWeight: 800, fontSize: 22 }}>Who's learning?</div>
          <div style={{ fontSize: 12, opacity: .6, fontWeight: 700 }}>{account?.email}</div></div>
        <div style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
          <button className="tk-link" onClick={onDashboard}>📊 Dashboard</button>
          <button className="tk-link" onClick={onLogout}>Log out</button>
        </div>
      </div>

      <div className="tk-grid">
        {profiles.map((pr, i) => (
          <button key={pr.id} className="tk-card pop" style={{ textAlign: "center", border: "none", cursor: "pointer", fontFamily: "inherit" }} onClick={() => onPick(pr.id)}>
            <div className="tk-avatar" style={{ background: AVATAR_COLORS[i % AVATAR_COLORS.length] }}>{(pr.name || "?").charAt(0).toUpperCase()}</div>
            <div style={{ fontWeight: 800, fontSize: 18 }}>{pr.name}</div>
            <div style={{ fontSize: 12, opacity: .7, fontWeight: 700 }}>⭐ Level {levelFromXp(pr.xp)} · 🔥 {pr.streak?.count || 0}</div>
          </button>
        ))}

        {canAdd && !adding && (
          <button className="tk-card" style={{ textAlign: "center", border: "3px dashed #00000018", boxShadow: "none", cursor: "pointer", fontFamily: "inherit" }} onClick={() => setAdding(true)}>
            <div className="tk-avatar" style={{ background: "#00000010", color: "var(--ink)" }}>＋</div>
            <div style={{ fontWeight: 800, fontSize: 18 }}>Add child</div>
          </button>
        )}
      </div>

      {!profiles.length && !canAdd && (
        <div className="tk-card" style={{ textAlign: "center", fontWeight: 700 }}>No kids yet. Ask a parent to add one.</div>
      )}

      {adding && (
        <div className="tk-card" style={{ marginTop: 12 }}>
          <div style={{ fontWeight: 800, fontSize: 18 }}>Add a child</div>
          <input className="tk-input" placeholder="Child's name" value={name} maxLength={20}
            onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && create()} />
          <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
            <button className="tk-btn tk-ghost" style={{ flex: 1 }} onClick={() => { setAdding(false); setName(""); }}>Cancel</button>
            <button className="tk-btn" style={{ flex: 2, background: "var(--mango)" }} disabled={busy || !name.trim()} onClick={create}>{busy ? "Adding…" : "Start →"}</button>
          </div>
        </div>
      )}
    </Shell>
  );
}

/* ---------- learning screens ---------- */
function AccountBar({ name, onSwitchProfile, onLogout }) {
  return (<div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
    <span style={{ fontWeight: 800 }}>👤 {name}</span>
    <button className="tk-link" style={{ marginLeft: "auto" }} onClick={onSwitchProfile}>Switch</button>
    <button className="tk-link" onClick={onLogout}>Log out</button>
  </div>);
}
function TopBar({ p, onToggleScript }) {
  return (<div style={{ marginBottom: 12 }}>
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
      <span className="tk-pill"><b style={{ color: "var(--grape)" }}>⭐ Lvl {levelFromXp(p.xp)}</b></span>
      <span className="tk-pill">🔥 {p.streak.count}</span>
      <span className="tk-pill">🪙 {p.coins}</span>
      <button className="tk-toggle" onClick={onToggleScript} aria-pressed={p.showScript}
        style={{ marginLeft: "auto", background: p.showScript ? "var(--peacock)" : "#fff", color: p.showScript ? "#fff" : "var(--ink)" }}>
        అ Script {p.showScript ? "on" : "off"}
      </button>
    </div>
    <div className="tk-bar"><i style={{ width: `${xpInLevel(p.xp)}%`, background: "var(--mango)" }} /></div>
    <div style={{ fontSize: 12, opacity: .7, marginTop: 3, fontWeight: 700 }}>{xpInLevel(p.xp)}/100 XP to next level</div>
  </div>);
}
function Home({ p, go, onToggleScript, onSwitchProfile, onLogout }) {
  const greet = p.streak.count > 0 ? `Welcome back — day ${p.streak.count} 🔥` : "నమస్తే! Let's start speaking Telugu.";
  return (<div>
    <AccountBar name={p.name} onSwitchProfile={onSwitchProfile} onLogout={onLogout} />
    <TopBar p={p} onToggleScript={onToggleScript} />
    <div className="tk-card" style={{ display: "flex", gap: 14, alignItems: "center", marginBottom: 14, background: "linear-gradient(135deg,#FFF3D6,#FFE9C7)" }}>
      <span className="tk-parrot bob" aria-hidden>🦜</span>
      <div><div style={{ fontSize: 13, fontWeight: 700, opacity: .7 }}>Chilaka says</div>
        <div style={{ fontSize: 19, fontWeight: 800 }}>{greet}</div></div>
    </div>
    <div style={{ fontWeight: 800, fontSize: 18, margin: "4px 4px 4px" }}>Choose a topic</div>
    <div style={{ fontSize: 13, opacity: .65, fontWeight: 700, margin: "0 4px 10px" }}>Start with words, then build sentences in 💬 Phrases.</div>
    <div className="tk-grid">
      {CATEGORIES.map((c) => {
        const learned = (p.learned[c.id] || []).length;
        const pct = Math.round((learned / c.items.length) * 100);
        return (<button key={c.id} className="tk-world" style={{ background: c.color }} onClick={() => go({ name: "category", cat: c.id })}>
          <div style={{ fontSize: 34 }}>{c.emoji}</div>
          <div style={{ fontSize: 22, marginTop: 4 }}>{c.name}</div>
          {p.showScript && <div style={{ fontSize: 14, opacity: .9 }}>{c.te}</div>}
          <div className="tk-bar" style={{ marginTop: 10, background: "#ffffff44" }}><i style={{ width: `${pct}%`, background: "#fff" }} /></div>
          <div style={{ fontSize: 12, marginTop: 4, fontWeight: 700 }}>{learned}/{c.items.length} learned</div>
        </button>);
      })}
    </div>
  </div>);
}
function CategoryHub({ p, catId, go }) {
  const c = findCat(catId);
  const learned = (p.learned[catId] || []).length;
  const best = p.quizBest[catId] || 0;
  return (<div>
    <BackBar go={go} title={`${c.emoji} ${c.name}`} />
    <div className="tk-card" style={{ textAlign: "center", marginBottom: 14 }}>
      <div style={{ fontSize: 56 }}>{c.emoji}</div>
      <div style={{ fontSize: 26, fontWeight: 800 }}>{c.name}</div>
      {p.showScript && <div className="tk-script">{c.te}</div>}
      <div style={{ opacity: .7, fontWeight: 700 }}>{learned}/{c.items.length} learned · best game {best}%</div>
    </div>
    <button className="tk-btn" style={{ width: "100%", background: c.color, marginBottom: 12, fontSize: 20 }} onClick={() => go({ name: "learn", cat: catId, i: 0 })}>🔊 Listen &amp; say</button>
    {c.builder
      ? <button className="tk-btn" style={{ width: "100%", background: "var(--grape)", fontSize: 20 }} onClick={() => go({ name: "builder", cat: catId })}>🧩 Sentence builder</button>
      : <button className="tk-btn" style={{ width: "100%", background: "var(--peacock)", fontSize: 20 }} onClick={() => go({ name: "quiz", cat: catId })}>🎮 Match game</button>}
  </div>);
}
function Learn({ p, catId, idx, setIdx, onLearn, go }) {
  const c = findCat(catId);
  const item = c.items[idx];
  const isLearned = (p.learned[catId] || []).includes(item.id);
  const [ringing, setRinging] = useState(false);
  const micOk = typeof navigator !== "undefined" && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && typeof window !== "undefined" && window.MediaRecorder;
  const [recState, setRecState] = useState("idle");
  const [myUrl, setMyUrl] = useState(null);
  const mrRef = useRef(null); const chunksRef = useRef([]);

  const hear = useCallback(() => { speak(item.te); setRinging(true); setTimeout(() => setRinging(false), 500); }, [item]);
  useEffect(() => { hear(); }, [idx]); // eslint-disable-line
  useEffect(() => () => { if (myUrl) URL.revokeObjectURL(myUrl); }, [myUrl]);
  useEffect(() => { setRecState("idle"); setMyUrl(null); }, [idx]);

  const startRec = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream); chunksRef.current = [];
      mr.ondataavailable = (e) => { if (e.data && e.data.size) chunksRef.current.push(e.data); };
      mr.onstop = () => { const blob = new Blob(chunksRef.current, { type: "audio/webm" }); setMyUrl(URL.createObjectURL(blob)); setRecState("done"); stream.getTracks().forEach((t) => t.stop()); };
      mrRef.current = mr; mr.start(); setRecState("recording");
      setTimeout(() => { if (mrRef.current && mrRef.current.state === "recording") mrRef.current.stop(); }, 4000);
    } catch (e) { setRecState("idle"); }
  };
  const stopRec = () => { if (mrRef.current && mrRef.current.state === "recording") mrRef.current.stop(); };
  const playMine = () => { if (myUrl) { const a = new Audio(myUrl); a.play(); } };
  const next = () => idx < c.items.length - 1 ? setIdx(idx + 1) : go({ name: "category", cat: catId });

  return (<div>
    <BackBar go={() => go({ name: "category", cat: catId })} title={`${c.emoji} Listen & say`} />
    <div style={{ textAlign: "center", fontWeight: 700, opacity: .6, marginBottom: 8 }}>Word {idx + 1} of {c.items.length}</div>
    <div className="tk-card pop" key={item.te} style={{ textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
      <div style={{ fontSize: 64 }}>{item.emoji}</div>
      <button className={`tk-listen ${ringing ? "ring" : ""}`} style={{ background: c.color }} onClick={hear} aria-label="Hear it">🔊</button>
      <div style={{ fontSize: 13, fontWeight: 700, opacity: .55 }}>say it like this</div>
      <div className="tk-say" style={{ color: c.color }}>{item.say}</div>
      <div style={{ fontSize: 17, fontWeight: 700, opacity: .75 }}>= {item.en}</div>
      {item.words && (<div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "center" }}>
        {item.words.map((w, i) => (<span key={i} className="tk-chip" style={{ padding: "6px 10px", fontSize: 15 }}>{p.showScript ? w.te : w.say}<small>{w.en}</small></span>))}
      </div>)}
      {p.showScript && <div className="tk-script">{item.te}</div>}
      {micOk && (<div style={{ marginTop: 6, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", justifyContent: "center" }}>
        {recState !== "recording"
          ? <button className="tk-btn tk-ghost" style={{ padding: "10px 14px", fontSize: 15 }} onClick={startRec}>🎙️ {recState === "done" ? "Record again" : "Record me"}</button>
          : <button className="tk-btn" style={{ padding: "10px 14px", fontSize: 15, background: "var(--berry)" }} onClick={stopRec}><span className="recdot" /> Stop</button>}
        {recState === "done" && <button className="tk-btn tk-ghost" style={{ padding: "10px 14px", fontSize: 15 }} onClick={playMine}>▶️ Play mine</button>}
      </div>)}
    </div>
    <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
      <button className="tk-btn tk-ghost" style={{ flex: 1 }} onClick={next}>Skip →</button>
      <button className="tk-btn" style={{ flex: 2, background: isLearned ? "var(--leaf)" : "var(--mango)" }}
        onClick={() => { if (!isLearned) onLearn(item.id); next(); }}>{isLearned ? "✓ Got it" : "I can say this →"}</button>
    </div>
  </div>);
}
function Quiz({ p, catId, onAnswer, onFinish, go }) {
  const c = findCat(catId);
  const [questions] = useState(() => shuffle(c.items).slice(0, Math.min(5, c.items.length)));
  const [qi, setQi] = useState(0);
  const [picked, setPicked] = useState(null);
  const [correct, setCorrect] = useState(0);
  const q = questions[qi];
  const options = React.useMemo(() => shuffle([q, ...shuffle(c.items.filter((x) => x.id !== q.id)).slice(0, 3)]), [qi]); // eslint-disable-line
  useEffect(() => { speak(q.te); }, [qi]); // eslint-disable-line
  const choose = (it) => {
    if (picked) return;
    const ok = it.id === q.id; setPicked(it.id); onAnswer(q.id, it.id);
    if (ok) setCorrect((x) => x + 1);
    setTimeout(() => {
      if (qi < questions.length - 1) { setQi(qi + 1); setPicked(null); }
      else onFinish(catId, Math.round(((ok ? correct + 1 : correct) / questions.length) * 100));
    }, 850);
  };
  return (<div>
    <BackBar go={() => go({ name: "category", cat: catId })} title={`${c.emoji} Match game`} />
    <ProgressDots n={questions.length} qi={qi} color={c.color} />
    <div className="tk-card pop" key={qi} style={{ textAlign: "center", marginBottom: 14 }}>
      <div style={{ fontWeight: 700, opacity: .6, marginBottom: 8 }}>Listen — which one is it?</div>
      <button className="tk-listen" style={{ background: c.color }} onClick={() => speak(q.te)} aria-label="Hear again">🔊</button>
      <div className="tk-say" style={{ color: c.color, marginTop: 10 }}>{q.say}</div>
      {p.showScript && <div className="tk-script">{q.te}</div>}
    </div>
    <div className="tk-grid">
      {options.map((it) => {
        let cls = "tk-opt";
        if (picked) { if (it.id === q.id) cls += " right"; else if (it.id === picked) cls += " wrong"; }
        return (<button key={it.id} className={cls} onClick={() => choose(it)}>
          <div style={{ fontSize: 40 }}>{it.emoji}</div><div style={{ marginTop: 4 }}>{it.en}</div></button>);
      })}
    </div>
  </div>);
}
function Builder({ p, catId, onBuilt, onFinish, go }) {
  const c = findCat(catId);
  const [questions] = useState(() => shuffle(c.items).slice(0, Math.min(5, c.items.length)));
  const [qi, setQi] = useState(0);
  const [bank, setBank] = useState([]);
  const [placed, setPlaced] = useState([]);
  const [status, setStatus] = useState(null);
  const [correctCount, setCorrectCount] = useState(0);
  const q = questions[qi];

  const buildBank = useCallback(() => {
    const correctWords = q.words.map((w, i) => ({ ...w, id: `c${i}` }));
    const pool = [];
    c.items.forEach((it) => it.words && it.words.forEach((w) => { if (!q.words.some((qw) => qw.te === w.te)) pool.push(w); }));
    const distractors = shuffle(pool).filter((w, i, a) => a.findIndex((x) => x.te === w.te) === i).slice(0, 2).map((w, i) => ({ ...w, id: `d${i}` }));
    setBank(shuffle([...correctWords, ...distractors])); setPlaced([]); setStatus(null);
  }, [qi]); // eslint-disable-line
  useEffect(() => { buildBank(); speak(q.te); }, [qi]); // eslint-disable-line

  const place = (chip) => { if (status === "right") return; setBank((b) => b.filter((x) => x.id !== chip.id)); setPlaced((pl) => [...pl, chip]); };
  const unplace = (chip) => { if (status === "right") return; setPlaced((pl) => pl.filter((x) => x.id !== chip.id)); setBank((b) => [...b, chip]); };
  const check = () => {
    const got = placed.map((w) => w.te).join(" ");
    const want = q.words.map((w) => w.te).join(" ");
    if (got === want) {
      setStatus("right"); speak(q.te); onBuilt(q.id); setCorrectCount((x) => x + 1);
      setTimeout(() => { if (qi < questions.length - 1) setQi(qi + 1); else onFinish(catId, Math.round(((correctCount + 1) / questions.length) * 100)); }, 1300);
    } else { setStatus("wrong"); setTimeout(() => { setStatus(null); setBank((b) => [...b, ...placed]); setPlaced([]); }, 900); }
  };

  return (<div>
    <BackBar go={() => go({ name: "category", cat: catId })} title={`${c.emoji} Sentence builder`} />
    <ProgressDots n={questions.length} qi={qi} color={c.color} />
    <div className="tk-card pop" key={qi} style={{ marginBottom: 14 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <div><div style={{ fontSize: 13, fontWeight: 700, opacity: .6 }}>Build this sentence</div>
          <div style={{ fontSize: 20, fontWeight: 800 }}>{q.emoji} {q.en}</div></div>
        <button className="tk-listen" style={{ width: 56, height: 56, fontSize: 22, background: c.color }} onClick={() => speak(q.te)} aria-label="Hear sentence">🔊</button>
      </div>
      <div className="tk-slot" style={{ marginTop: 12, borderColor: status === "right" ? "var(--leaf)" : status === "wrong" ? "var(--berry)" : undefined, background: status === "right" ? "#E8FBF3" : status === "wrong" ? "#FDE7EE" : undefined }}>
        {placed.length === 0 && <span style={{ opacity: .45, fontWeight: 700 }}>Tap the words in order…</span>}
        {placed.map((w) => (<button key={w.id} className="tk-chip" onClick={() => unplace(w)}>{p.showScript ? w.te : w.say}<small>{w.en}</small></button>))}
      </div>
    </div>
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center", marginBottom: 14, minHeight: 50 }}>
      {bank.map((w) => (<button key={w.id} className="tk-chip" onClick={() => place(w)}>{p.showScript ? w.te : w.say}<small>{w.en}</small></button>))}
    </div>
    <button className="tk-btn" style={{ width: "100%", background: c.color, fontSize: 20 }} disabled={placed.length === 0 || status === "right"} onClick={check}>
      {status === "right" ? "Nailed it! 🎉" : "Check ✓"}
    </button>
  </div>);
}
function Trophies({ p, go, onBuy }) {
  return (<div>
    <BackBar go={() => go({ name: "home" })} title="🏆 Trophies" />
    <div className="tk-card" style={{ marginBottom: 14 }}>
      <div style={{ fontWeight: 800, fontSize: 18, marginBottom: 10 }}>Badges</div>
      <div className="tk-grid">
        {BADGES.map((b) => {
          const got = p.badges.includes(b.id);
          return (<div key={b.id} className={got ? "tk-card pop" : "tk-card lock"} style={{ textAlign: "center", padding: 12, boxShadow: "none", border: "2px solid #00000010" }}>
            <div style={{ fontSize: 38 }}>{b.emoji}</div><div style={{ fontWeight: 800 }}>{b.name}</div>
            <div style={{ fontSize: 12, opacity: .7, fontWeight: 700 }}>{got ? "Unlocked!" : b.desc}</div></div>);
        })}
      </div>
    </div>
    <div className="tk-card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
        <div style={{ fontWeight: 800, fontSize: 18 }}>Sticker Shop</div><span className="tk-pill">🪙 {p.coins}</span></div>
      <div className="tk-grid">
        {STICKERS.map((s) => {
          const owned = p.stickers.includes(s.id); const can = p.coins >= s.cost;
          return (<div key={s.id} className="tk-card" style={{ textAlign: "center", padding: 12, boxShadow: "none", border: "2px solid #00000010" }}>
            <div style={{ fontSize: 38 }} className={owned ? "pop" : "lock"}>{s.emoji}</div>
            <div style={{ fontWeight: 800, fontSize: 14 }}>{s.name}</div>
            {owned ? <div style={{ fontSize: 12, fontWeight: 800, color: "var(--leaf)" }}>Owned ✓</div>
              : <button className="tk-btn" disabled={!can} style={{ marginTop: 6, padding: "8px 12px", fontSize: 14, background: can ? "var(--mango)" : "#bbb", boxShadow: "0 4px 0 rgba(0,0,0,.15)" }} onClick={() => can && onBuy(s)}>🪙 {s.cost}</button>}
          </div>);
        })}
      </div>
    </div>
  </div>);
}
function ProgressView({ p, go }) {
  const acc = p.totalAnswered ? Math.round((p.totalCorrect / p.totalAnswered) * 100) : 0;
  const Stat = ({ label, value, sub, c }) => (
    <div className="tk-card" style={{ padding: 14 }}>
      <div style={{ fontSize: 13, fontWeight: 800, opacity: .65 }}>{label}</div>
      <div style={{ fontSize: 30, fontWeight: 800, color: c }}>{value}</div>
      <div style={{ fontSize: 12, fontWeight: 700, opacity: .6 }}>{sub}</div></div>);
  return (<div>
    <BackBar go={() => go({ name: "home" })} title="📊 Progress" />
    <div className="tk-grid" style={{ marginBottom: 14 }}>
      <Stat label="Level" value={levelFromXp(p.xp)} sub={`${p.xp} XP total`} c="var(--grape)" />
      <Stat label="Day streak" value={`${p.streak.count} 🔥`} sub="Come back daily!" c="var(--mango)" />
      <Stat label="Listening" value={`${acc}%`} sub={`${p.totalCorrect}/${p.totalAnswered} right`} c="var(--leaf)" />
      <Stat label="Badges" value={`${p.badges.length}/${BADGES.length}`} sub="Collect them all" c="var(--berry)" />
    </div>
    <div className="tk-card">
      <div style={{ fontWeight: 800, fontSize: 18, marginBottom: 12 }}>Words learned by topic</div>
      {CATEGORIES.map((c) => {
        const learned = (p.learned[c.id] || []).length; const pct = Math.round((learned / c.items.length) * 100);
        return (<div key={c.id} style={{ marginBottom: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, fontSize: 14, marginBottom: 4 }}><span>{c.emoji} {c.name}</span><span>{learned}/{c.items.length}</span></div>
          <div className="tk-bar"><i style={{ width: `${pct}%`, background: c.color }} /></div></div>);
      })}
    </div>
  </div>);
}

/* ---------- the learning app (one child profile) ---------- */
function LearnApp({ profileId, onSwitchProfile, onLogout }) {
  const [p, setP] = useState(null);
  const [screen, setScreen] = useState({ name: "home" });
  const [learnIdx, setLearnIdx] = useState(0);
  const [confetti, setConfetti] = useState(false);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.getVoices();
      window.speechSynthesis.onvoiceschanged = () => window.speechSynthesis.getVoices();
    }
  }, []);

  // run an API call; if the session expired (401), bounce to login
  const guard = useCallback(async (promise) => {
    try { return await promise; }
    catch (e) { if (e.status === 401) onLogout(); else console.error(e); return null; }
  }, [onLogout]);

  useEffect(() => {
    (async () => { const r = await guard(api.pingStreak(profileId)); if (r) setP(r.progress); })();
  }, [profileId, guard]);

  const celebrate = (emoji, title, sub) => {
    setToast({ emoji, title, sub }); setConfetti(true);
    setTimeout(() => setConfetti(false), 2200); setTimeout(() => setToast(null), 2400);
  };
  const apply = (result, fallback) => {
    if (!result) return;
    setP(result.progress);
    if (result.newBadges && result.newBadges.length) { const b = result.newBadges[0]; celebrate(b.emoji, b.name, "Badge unlocked! +10 🪙"); }
    else if (fallback) celebrate(fallback.emoji, fallback.title, fallback.sub);
  };

  if (!p) {
    return (<div className="tk-root"><style>{STYLE}</style>
      <div className="tk-wrap" style={{ textAlign: "center", paddingTop: 80 }}>
        <div className="tk-parrot bob">🦜</div><div style={{ fontWeight: 800, fontSize: 20, marginTop: 10 }}>Loading…</div></div></div>);
  }

  const onToggleScript = async () => { const r = await guard(api.setSettings(profileId, !p.showScript)); if (r) setP(r.progress); };
  const onLearn = async (itemId) => apply(await guard(api.learn(profileId, itemId)), { emoji: "⭐", title: "+5 XP", sub: "You can say it!" });
  const onAnswer = async (questionId, pickedId) => { const r = await guard(api.answer(profileId, questionId, pickedId)); if (r) setP(r.progress); };
  const onBuilt = async (phraseId) => apply(await guard(api.built(profileId, phraseId)), { emoji: "🧩", title: "+15 XP", sub: "Sentence built!" });
  const onFinish = async (catId, pct) => {
    apply(await guard(api.quizFinish(profileId, catId, pct)), { emoji: pct === 100 ? "🎯" : "🎉", title: `${pct}%`, sub: pct === 100 ? "Perfect! +5 🪙" : "Done! +5 🪙" });
    setScreen({ name: "category", cat: catId });
  };
  const onBuy = async (s) => apply(await guard(api.buy(profileId, s.id)), { emoji: s.emoji, title: s.name, sub: "New sticker!" });

  const go = (s) => { if (s.name === "learn") setLearnIdx(s.i || 0); setScreen(s); };

  let body;
  if (screen.name === "home") body = <Home p={p} go={go} onToggleScript={onToggleScript} onSwitchProfile={onSwitchProfile} onLogout={onLogout} />;
  else if (screen.name === "category") body = <CategoryHub p={p} catId={screen.cat} go={go} />;
  else if (screen.name === "learn") body = <Learn p={p} catId={screen.cat} idx={learnIdx} setIdx={setLearnIdx} onLearn={onLearn} go={go} />;
  else if (screen.name === "quiz") body = <Quiz p={p} catId={screen.cat} onAnswer={onAnswer} onFinish={onFinish} go={go} />;
  else if (screen.name === "builder") body = <Builder p={p} catId={screen.cat} onBuilt={onBuilt} onFinish={onFinish} go={go} />;
  else if (screen.name === "trophies") body = <Trophies p={p} go={go} onBuy={onBuy} />;
  else if (screen.name === "progress") body = <ProgressView p={p} go={go} />;

  const navItems = [
    { id: "home", label: "🏠 Home", color: "var(--mango)" },
    { id: "trophies", label: "🏆 Trophies", color: "var(--berry)" },
    { id: "progress", label: "📊 Progress", color: "var(--peacock)" },
  ];

  return (<div className="tk-root"><style>{STYLE}</style>
    <Confetti show={confetti} />
    {toast && (<div style={{ position: "fixed", top: 16, left: 0, right: 0, display: "flex", justifyContent: "center", zIndex: 65, pointerEvents: "none" }}>
      <div className="tk-card pop" style={{ display: "flex", gap: 10, alignItems: "center", padding: "12px 18px" }}>
        <span style={{ fontSize: 34 }}>{toast.emoji}</span>
        <div><div style={{ fontWeight: 800, fontSize: 18 }}>{toast.title}</div>
          <div style={{ fontSize: 13, fontWeight: 700, opacity: .7 }}>{toast.sub}</div></div></div></div>)}
    <div className="tk-wrap">{body}</div>
    <nav className="tk-nav">
      {navItems.map((n) => { const on = screen.name === n.id;
        return (<button key={n.id} className={`tk-navbtn${on ? " on" : ""}`} style={on ? { background: n.color } : {}} onClick={() => setScreen({ name: n.id })}>{n.label}</button>); })}
    </nav>
  </div>);
}

/* ---------- root: auth + profile gating ---------- */
export default function App() {
  const [phase, setPhase] = useState("loading"); // loading | auth | pick | play | dashboard
  const [account, setAccount] = useState(null);
  const [who, setWho] = useState(null); // { role: "parent", name, email }
  const [profiles, setProfiles] = useState([]);
  const [profileId, setProfileId] = useState(null);
  const [auth, setAuth] = useState({ error: null, signedIn: false, busy: false });

  const loadProfiles = useCallback(async () => {
    const { profiles } = await api.listProfiles();
    setProfiles(profiles);
    return profiles;
  }, []);

  const enter = useCallback(async () => {
    const { account, who } = await api.me();
    setAccount(account); setWho(who);
    const list = await loadProfiles();
    if (list.length === 1) { setProfileId(list[0].id); setPhase("play"); }
    else setPhase("pick");
  }, [loadProfiles]);

  // Follow the Firebase sign-in.
  useEffect(() => {
    let alive = true;
    let unsubscribe = () => {};
    watchUser(async (user) => {
      if (!alive) return;
      if (!user) {
        setAccount(null); setWho(null); setProfiles([]); setProfileId(null);
        setAuth((a) => ({ ...a, signedIn: false }));
        setPhase("auth");
        return;
      }
      setPhase("loading");
      try {
        const c = await claims();
        if (!c.familyId) await setupFamily(); // a parent's first sign-in creates their own family
        await enter();
        setAuth({ error: null, signedIn: true, busy: false });
      } catch (e) {
        setAuth({
          error: e.status ? e.message : friendlyAuthError(e),
          signedIn: true,
          busy: false,
        });
        setPhase("auth");
      }
    }).then((u) => { unsubscribe = u; })
      .catch((e) => { setAuth((a) => ({ ...a, error: friendlyAuthError(e) })); setPhase("auth"); });
    return () => { alive = false; unsubscribe(); };
  }, [enter]);

  const onSignIn = () => {
    setAuth((a) => ({ ...a, busy: true, error: null }));
    signInWithGoogle() // the sign-in watcher above takes it from here
      .catch((e) => setAuth((a) => ({ ...a, error: friendlyAuthError(e) })))
      .finally(() => setAuth((a) => ({ ...a, busy: false })));
  };

  const onCreateProfile = async (name) => {
    const { profile } = await api.createProfile(name);
    await loadProfiles();
    setProfileId(profile.id); setPhase("play"); // jump straight into the new profile
  };

  const onPickProfile = (id) => { setProfileId(id); setPhase("play"); };
  const onSwitchProfile = async () => { await loadProfiles(); setProfileId(null); setPhase("pick"); };
  const onLogout = async () => {
    if (!window.confirm("Sign out of Speak Telugu on this device?")) return;
    await signOutEverywhere(); // the sign-in watcher shows the sign-in screen
  };

  if (phase === "loading") {
    return (<div className="tk-root"><style>{STYLE}</style>
      <div className="tk-wrap" style={{ textAlign: "center", paddingTop: 90 }}>
        <div className="tk-parrot bob">🦜</div><div style={{ fontWeight: 800, fontSize: 20, marginTop: 10 }}>Loading…</div></div></div>);
  }
  if (phase === "auth") {
    return <AuthScreen {...auth} onSignIn={onSignIn} onSignOut={() => signOutEverywhere()} onRetry={() => location.reload()} />;
  }
  if (phase === "pick") return <ProfilePicker account={account} profiles={profiles} canAdd onPick={onPickProfile} onCreate={onCreateProfile} onLogout={onLogout} onDashboard={() => setPhase("dashboard")} />;
  if (phase === "dashboard") return <ParentDashboard account={account} profiles={profiles} onBack={() => setPhase("pick")} onLogout={onLogout} />;
  return <LearnApp profileId={profileId} onSwitchProfile={onSwitchProfile} onLogout={onLogout} />;
}
