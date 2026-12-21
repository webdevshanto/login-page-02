"use client";

import { AnimatePresence, motion } from "motion/react";
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from "firebase/auth";
import { gsap } from "gsap";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { auth } from "@/lib/firebase";

type Mode = "login" | "signup" | "reset";
type Status = { text: string; bad?: boolean };

const siteName = process.env.NEXT_PUBLIC_SITE_NAME || "My Website";
const afterLoginUrl = process.env.NEXT_PUBLIC_AFTER_LOGIN_URL;

const authErrors: Record<string, string> = {
  "auth/invalid-credential": "Wrong email or password.",
  "auth/email-already-in-use": "That email already has an account. Try logging in.",
  "auth/weak-password": "Choose a longer password.",
  "auth/invalid-email": "Check the email address.",
  "auth/too-many-requests": "Too many tries. Wait a few minutes, then try again.",
  "auth/network-request-failed": "No connection. Check your internet and try again.",
  "auth/operation-not-allowed": "Turn on Email/Password in your Firebase settings.",
  "auth/popup-closed-by-user": "Google sign-in was cancelled.",
  "auth/popup-blocked": "Allow popups to sign in with Google.",
  "auth/unauthorized-domain": "Add this domain to the authorized domains in Firebase settings.",
};

const views: Record<Mode, { title: string; subtitle: string; action: string; prompt: string; swap: string }> = {
  login: {
    title: "Welcome back",
    subtitle: `Log in to ${siteName}`,
    action: "Log in",
    prompt: "New here?",
    swap: "Create account",
  },
  signup: {
    title: "Create account",
    subtitle: `Join ${siteName}`,
    action: "Create account",
    prompt: "Have an account?",
    swap: "Log in",
  },
  reset: {
    title: "Reset password",
    subtitle: "We’ll email you a reset link",
    action: "Send reset link",
    prompt: "Remembered it?",
    swap: "Log in",
  },
};

function errorMessage(error: unknown) {
  const code = typeof error === "object" && error !== null && "code" in error
    ? String(error.code)
    : "";
  return authErrors[code] || "Something went wrong. Please try again.";
}

export default function Home() {
  const [mode, setMode] = useState<Mode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>({ text: "" });
  const [user, setUser] = useState<User | null>(null);
  const [isVerified, setIsVerified] = useState(false);
  const busyRef = useRef(false);
  const cardRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const context = gsap.context(() => {
      gsap.fromTo(cardRef.current, { autoAlpha: 0, y: 22, scale: 0.98 }, {
        autoAlpha: 1,
        y: 0,
        scale: 1,
        duration: 0.75,
        ease: "power3.out",
      });
    });

    if (!auth) return () => context.revert();
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      if (nextUser && !busyRef.current) showUser(nextUser);
      if (!nextUser) {
        setUser(null);
        setIsVerified(false);
      }
    });

    return () => {
      unsubscribe();
      context.revert();
    };
  }, []);

  function showUser(nextUser: User) {
    setUser(nextUser);
    setIsVerified(nextUser.emailVerified);
    setStatus({ text: "" });
    if (nextUser.emailVerified && afterLoginUrl) {
      window.location.assign(afterLoginUrl);
    }
  }

  function changeMode(nextMode: Mode) {
    setMode(nextMode);
    setStatus({ text: "" });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!auth) {
      setStatus({ text: "Setup needed: add your Firebase keys to .env.local.", bad: true });
      return;
    }

    busyRef.current = true;
    setBusy(true);
    setStatus({ text: "Please wait…" });
    try {
      const cleanEmail = email.trim();
      if (mode === "reset") {
        await sendPasswordResetEmail(auth, cleanEmail);
        setStatus({ text: "If that email has an account, a reset link is on its way. Check spam too." });
        return;
      }

      await setPersistence(auth, browserLocalPersistence);
      if (mode === "signup") {
        const { user: createdUser } = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        await updateProfile(createdUser, { displayName: name.trim() });
        let sendFailed = false;
        await sendEmailVerification(createdUser).catch(() => {
          sendFailed = true;
        });
        showUser(auth.currentUser || createdUser);
        if (sendFailed) setStatus({ text: "The email didn’t send. Tap “Send the email again”.", bad: true });
      } else {
        const { user: signedInUser } = await signInWithEmailAndPassword(auth, cleanEmail, password);
        showUser(signedInUser);
      }
    } catch (error) {
      setStatus({ text: errorMessage(error), bad: true });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function handleGoogleSignIn() {
    if (!auth) {
      setStatus({ text: "Setup needed: add your Firebase keys to .env.local.", bad: true });
      return;
    }

    busyRef.current = true;
    setBusy(true);
    setStatus({ text: "Connecting to Google…" });
    try {
      await setPersistence(auth, browserLocalPersistence);
      const { user: signedInUser } = await signInWithPopup(auth, new GoogleAuthProvider());
      showUser(signedInUser);
    } catch (error) {
      setStatus({ text: errorMessage(error), bad: true });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function checkVerification() {
    if (!auth?.currentUser) return;
    try {
      await reload(auth.currentUser);
      if (auth.currentUser.emailVerified) {
        showUser(auth.currentUser);
      } else {
        setStatus({ text: "Not verified yet. Open the link in your email first.", bad: true });
      }
    } catch {
      setStatus({ text: "Couldn’t check. Please try again.", bad: true });
    }
  }

  async function resendVerification() {
    if (!auth?.currentUser) return;
    try {
      await sendEmailVerification(auth.currentUser);
      setStatus({ text: "Email sent. Check spam too." });
    } catch (error) {
      setStatus({ text: errorMessage(error), bad: true });
    }
  }

  async function handleSignOut() {
    if (!auth) return;
    await signOut(auth);
    setMode("login");
    setPassword("");
    setStatus({ text: "" });
  }

  const view = views[mode];
  const signedIn = user !== null;

  return (
    <main className="auth-page">
      <header className="auth-brand">
        <h1>Question what’s next</h1>
        <p>Your thinking partner for big ambitions</p>
      </header>
      <section
        ref={cardRef}
        className="auth-card"
        aria-labelledby="page-title"
      >
        <div className="px-[18px] pt-[22px]">
          <AnimatePresence mode="wait">
            <motion.div
              key={signedIn ? (isVerified ? "verified" : "check-email") : mode}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
            >
              <h1 id="page-title" className="text-center text-[2rem] font-bold leading-[1.15]">
                {signedIn ? (isVerified ? "You’re in" : "Check your email") : view.title}
              </h1>
              <p className="mb-5 mt-1 min-h-6 break-words text-center text-[var(--muted)]">
                {signedIn
                  ? isVerified
                    ? `Signed in as ${user.displayName || user.email}`
                    : `Open the verification link sent to ${user.email}`
                  : view.subtitle}
              </p>
            </motion.div>
          </AnimatePresence>

          {!signedIn && (
            <form className="grid gap-[14px]" onSubmit={handleSubmit}>
              {mode === "signup" && (
                <label className="grid gap-[5px] text-[0.92rem] font-semibold">
                  Your name
                  <input
                    className="auth-input"
                    autoComplete="name"
                    required
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                </label>
              )}

              <label className="grid gap-[5px] text-[0.92rem] font-semibold">
                Email
                <input
                  className="auth-input"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>

              {mode !== "reset" && (
                <label className="grid gap-[5px] text-[0.92rem] font-semibold">
                  Password
                  <span className="relative block">
                    <input
                      className="auth-input pr-[72px]"
                      type={showPassword ? "text" : "password"}
                      autoComplete={mode === "signup" ? "new-password" : "current-password"}
                      minLength={mode === "signup" ? 8 : undefined}
                      required
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                    />
                    <button
                      type="button"
                      className="text-action absolute right-2 top-1/2 inline-flex size-9 -translate-y-1/2 items-center justify-center text-[var(--muted)] hover:text-[var(--ink)]"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      aria-pressed={showPassword}
                      title={showPassword ? "Hide password" : "Show password"}
                      onClick={() => setShowPassword((shown) => !shown)}
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="size-5"
                      >
                        <path d="M2.06 12C3.45 8.29 7.27 5 12 5s8.55 3.29 9.94 7C20.55 15.71 16.73 19 12 19s-8.55-3.29-9.94-7Z" />
                        <circle cx="12" cy="12" r="3" />
                        {!showPassword && <path d="m3 3 18 18" />}
                      </svg>
                    </button>
                  </span>
                </label>
              )}

              {mode === "login" && (
                <div className="flex flex-wrap items-center justify-end gap-2 text-sm">
                  <button type="button" className="text-action text-sm" onClick={() => changeMode("reset")}>
                    Forgot password?
                  </button>
                </div>
              )}

              <motion.button
                className="primary-action"
                type="submit"
                disabled={busy}
                whileTap={{ scale: 0.985 }}
              >
                {busy ? "Please wait…" : view.action}
              </motion.button>

              {mode !== "reset" && (
                <>
                  <div className="my-1 flex items-center gap-3 text-xs text-[var(--muted)]" aria-hidden="true">
                    <span className="h-px flex-1 bg-[var(--line)]" />
                    <span>OR</span>
                    <span className="h-px flex-1 bg-[var(--line)]" />
                  </div>
                  <motion.button
                    className="google-action"
                    type="button"
                    disabled={busy}
                    onClick={handleGoogleSignIn}
                    whileTap={{ scale: 0.985 }}
                  >
                    <svg aria-hidden="true" viewBox="0 0 48 48" className="size-5">
                      <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.6C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9Z" />
                      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.6C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7Z" />
                      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.1 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44Z" />
                      <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C41 35.2 44 30 44 24c0-1.3-.1-2.6-.4-3.9Z" />
                    </svg>
                    Continue with Google
                  </motion.button>
                </>
              )}
            </form>
          )}

          {signedIn && !isVerified && (
            <div className="grid gap-3">
              <motion.button className="primary-action" type="button" onClick={checkVerification} whileTap={{ scale: 0.985 }}>
                I’ve verified my email
              </motion.button>
              <button type="button" className="text-action mx-auto text-sm" onClick={resendVerification}>
                Send the email again
              </button>
            </div>
          )}

          {signedIn && (
            <button type="button" className="text-action mx-auto mt-3 block text-sm" onClick={handleSignOut}>
              Log out
            </button>
          )}

          {status.text && (
            <AnimatePresence mode="wait">
              <motion.p
                key={status.text}
                role="status"
                aria-live="polite"
                className={`my-3 min-h-6 text-center text-sm ${status.bad ? "text-[var(--bad)]" : "text-[var(--good)]"}`}
                initial={{ opacity: 0, y: 3 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
              >
                {status.text}
              </motion.p>
            </AnimatePresence>
          )}

          {!signedIn && (
            <p className="text-center text-sm text-[var(--muted)]">
              {view.prompt}{" "}
              <button
                type="button"
                className="text-action text-sm"
                onClick={() => changeMode(mode === "login" ? "signup" : "login")}
              >
                {view.swap}
              </button>
            </p>
          )}

          {!signedIn && (
            <p className="mt-4 text-center text-xs leading-snug text-[#b5b5b5]">
              By continuing, you acknowledge Anthropic’s{" "}
              <a
                className="text-[#78a7ff] underline underline-offset-2"
                href="https://www.anthropic.com/legal/privacy"
                target="_blank"
                rel="noreferrer"
              >
                Privacy Policy.
              </a>
            </p>
          )}
        </div>
      </section>
    </main>
  );
}