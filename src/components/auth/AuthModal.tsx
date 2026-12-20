import React, { useEffect, useState } from "react";
import { ShieldCheck, X } from "lucide-react";
import type { Language, SaaSUser, SubscriptionSummary, UsageSnapshot } from "../../types.ts";

export type AuthMode = "login" | "register" | "forgot" | "reset" | "bootstrap_admin";

interface AuthModalProps {
  open: boolean;
  initialMode?: AuthMode;
  language: Language;
  onClose: () => void;
  onAuthenticated: (payload: {
    user: SaaSUser;
    subscription: SubscriptionSummary;
    usage: UsageSnapshot;
    devVerificationToken?: string;
  }) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  initialMode = "login",
  language,
  onClose,
  onAuthenticated,
}) => {
  const isFa = language === "fa";
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);

  useEffect(() => {
    setMode(initialMode);
    setError("");
    setNotice("");
  }, [initialMode, open]);

  useEffect(() => {
    if (!open) return;
    fetch("/api/auth/setup-status")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { needsAdminSetup?: boolean } | null) => {
        if (d) setNeedsAdminSetup(Boolean(d.needsAdminSetup));
      })
      .catch(() => {});
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setNotice("");
    setLoading(true);
    try {
      const headers = {
        "Content-Type": "application/json",
        "X-Requested-With": "MLStudioAI",
      };

      if (mode === "login") {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers,
          body: JSON.stringify({ email, password }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Login failed");
        onAuthenticated(data);
        onClose();
      } else if (mode === "register") {
        const res = await fetch("/api/auth/register", {
          method: "POST",
          headers,
          body: JSON.stringify({ email, password, fullName, preferredLanguage: language }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Registration failed");
        onAuthenticated(data);
        onClose();
      } else if (mode === "forgot") {
        const res = await fetch("/api/auth/forgot-password", {
          method: "POST",
          headers,
          body: JSON.stringify({ email }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Request failed");
        setNotice(
          data.devResetToken
            ? isFa
              ? `توکن بازیابی (محیط توسعه): ${data.devResetToken}`
              : `Dev reset token: ${data.devResetToken}`
            : data.message
        );
        if (data.devResetToken) setResetToken(data.devResetToken);
        setMode("reset");
      } else if (mode === "reset") {
        const res = await fetch("/api/auth/reset-password", {
          method: "POST",
          headers,
          body: JSON.stringify({ token: resetToken, newPassword: password }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Password reset failed");
        setNotice(isFa ? "رمز عبور با موفقیت تغییر کرد. اکنون وارد شوید." : "Password updated. You may now sign in.");
        setMode("login");
        setPassword("");
      } else if (mode === "bootstrap_admin") {
        const res = await fetch("/api/auth/bootstrap-admin", {
          method: "POST",
          headers,
          body: JSON.stringify({ email, password, fullName: fullName || "Platform Administrator" }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Admin bootstrap failed");
        const meRes = await fetch("/api/auth/me");
        const meData = await meRes.json();
        if (!meRes.ok) throw new Error(meData.error || "Failed to load admin session");
        onAuthenticated(meData);
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Operation failed");
    } finally {
      setLoading(false);
    }
  };

  const title =
    mode === "login"
      ? isFa ? "ورود به حساب کاربری" : "Sign in to ML Studio AI"
      : mode === "register"
      ? isFa ? "ایجاد حساب جدید" : "Create your account"
      : mode === "forgot"
      ? isFa ? "بازیابی رمز عبور" : "Reset your password"
      : mode === "reset"
      ? isFa ? "تنظیم رمز عبور جدید" : "Set a new password"
      : isFa ? "راه‌اندازی نخستین حساب مدیر" : "Initialize first Admin account";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-6 relative">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 end-4 p-1.5 rounded-lg text-[#64748B] hover:text-[#161C22] dark:hover:text-[#EDF1F5] hover:bg-[#ECEFF2] dark:hover:bg-[#222830]"
          aria-label="Close"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="space-y-1.5 mb-5">
          <div className="text-xs font-semibold tracking-wider text-[#0B4D63] dark:text-[#4BB2CC]">
            ML STUDIO AI
          </div>
          <h2 className="text-lg font-semibold text-[#161C22] dark:text-[#EDF1F5]">{title}</h2>
        </div>

        {(mode === "login" || mode === "register") && (
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#ECEFF2] dark:bg-[#14171A] mb-4">
            <button
              type="button"
              onClick={() => { setMode("login"); setError(""); }}
              className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                mode === "login" ? "bg-white dark:bg-[#222830] text-[#161C22] dark:text-[#EDF1F5] shadow-xs" : "text-[#64748B] dark:text-[#98A4B0]"
              }`}
            >
              {isFa ? "ورود" : "Sign In"}
            </button>
            <button
              type="button"
              onClick={() => { setMode("register"); setError(""); }}
              className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                mode === "register" ? "bg-white dark:bg-[#222830] text-[#161C22] dark:text-[#EDF1F5] shadow-xs" : "text-[#64748B] dark:text-[#98A4B0]"
              }`}
            >
              {isFa ? "ثبت‌نام رایگان" : "Create Account"}
            </button>
          </div>
        )}

        {error && (
          <div className="mb-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}
        {notice && (
          <div className="mb-3 rounded-lg border border-[#0E5A72]/30 bg-[#0E5A72]/10 px-3 py-2 text-xs text-[#0B4D63] dark:text-[#8BD6E8] break-all">
            {notice}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {(mode === "register" || mode === "bootstrap_admin") && (
            <div>
              <label className="block text-xs font-medium text-[#313C47] dark:text-[#CBD5E1] mb-1">
                {isFa ? "نام و نام خانوادگی" : "Full Name"}
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required={mode === "register"}
                className="w-full rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] bg-[#F7F9FB] dark:bg-[#14171A] px-3 py-2 text-xs text-[#161C22] dark:text-[#EDF1F5] focus:outline-none focus:border-[#0E5A72] dark:focus:border-[#4BB2CC]"
                placeholder={isFa ? "مثلاً: علی رضایی" : "Jane Doe"}
              />
            </div>
          )}

          {mode !== "reset" && (
            <div>
              <label className="block text-xs font-medium text-[#313C47] dark:text-[#CBD5E1] mb-1">
                {isFa ? "ایمیل" : "Email Address"}
              </label>
              <input
                type="email"
                required
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] bg-[#F7F9FB] dark:bg-[#14171A] px-3 py-2 text-xs text-[#161C22] dark:text-[#EDF1F5] focus:outline-none focus:border-[#0E5A72] dark:focus:border-[#4BB2CC]"
                placeholder="name@company.com"
              />
            </div>
          )}

          {mode === "reset" && (
            <div>
              <label className="block text-xs font-medium text-[#313C47] dark:text-[#CBD5E1] mb-1">
                {isFa ? "توکن بازیابی" : "Reset Token"}
              </label>
              <input
                type="text"
                required
                dir="ltr"
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
                className="w-full rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] bg-[#F7F9FB] dark:bg-[#14171A] px-3 py-2 text-xs font-mono text-[#161C22] dark:text-[#EDF1F5]"
              />
            </div>
          )}

          {mode !== "forgot" && (
            <div>
              <label className="block text-xs font-medium text-[#313C47] dark:text-[#CBD5E1] mb-1">
                {mode === "reset"
                  ? isFa ? "رمز عبور جدید (حداقل ۸ کاراکتر)" : "New Password (min 8 chars)"
                  : isFa ? "رمز عبور" : "Password"}
              </label>
              <input
                type="password"
                required
                dir="ltr"
                minLength={mode === "bootstrap_admin" ? 10 : mode === "register" || mode === "reset" ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] bg-[#F7F9FB] dark:bg-[#14171A] px-3 py-2 text-xs text-[#161C22] dark:text-[#EDF1F5] focus:outline-none focus:border-[#0E5A72] dark:focus:border-[#4BB2CC]"
                placeholder="••••••••"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] disabled:opacity-60 text-white text-xs font-medium transition-colors"
          >
            {loading
              ? isFa ? "در حال پردازش..." : "Processing..."
              : mode === "login"
              ? isFa ? "ورود" : "Sign In"
              : mode === "register"
              ? isFa ? "ایجاد حساب و شروع" : "Create Account"
              : mode === "forgot"
              ? isFa ? "ارسال لینک بازیابی" : "Issue Reset Token"
              : mode === "reset"
              ? isFa ? "ذخیره رمز جدید" : "Update Password"
              : isFa ? "ساخت حساب مدیر" : "Claim Admin Account"}
          </button>
        </form>

        <div className="mt-4 pt-3 border-t border-[#E2E8F0] dark:border-[#2E3640] flex items-center justify-between text-xs text-[#64748B] dark:text-[#98A4B0]">
          {mode === "login" ? (
            <button type="button" onClick={() => setMode("forgot")} className="hover:text-[#0B4D63] dark:hover:text-[#4BB2CC]">
              {isFa ? "رمز عبور را فراموش کرده‌اید؟" : "Forgot password?"}
            </button>
          ) : (
            <button type="button" onClick={() => setMode("login")} className="hover:text-[#0B4D63] dark:hover:text-[#4BB2CC]">
              {isFa ? "بازگشت به ورود" : "Back to Sign In"}
            </button>
          )}

          {needsAdminSetup && mode !== "bootstrap_admin" && (
            <button
              type="button"
              onClick={() => { setMode("bootstrap_admin"); setError(""); }}
              className="inline-flex items-center gap-1 text-[#0B4D63] dark:text-[#4BB2CC] hover:underline"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              {isFa ? "تنظیم مدیر اول" : "First-run Admin"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
