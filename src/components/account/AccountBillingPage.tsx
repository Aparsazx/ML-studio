import React, { useEffect, useState } from "react";
import { CreditCard, LogOut, Shield, Trash2, User } from "lucide-react";
import type { Language, SaaSUser, SubscriptionSummary, UsageSnapshot } from "../../types.ts";
import { PricingSection } from "../marketing/PricingSection.tsx";

interface AccountBillingPageProps {
  user: SaaSUser;
  subscription: SubscriptionSummary;
  usage: UsageSnapshot;
  language: Language;
  onRefreshSession: () => Promise<void>;
  onLoggedOut: () => void;
  onNotify: (title: string, detail: string, type?: "info" | "success" | "warning" | "error") => void;
}

type AccountTab = "subscription" | "payments" | "profile" | "security";

interface PaymentItem {
  id: string;
  planNameFa: string;
  planNameEn: string;
  amountToman: number;
  gateway: string;
  sandbox: boolean;
  refId: string;
  status: string;
  createdAt: string;
}

interface SessionItem {
  id: string;
  ipAddress: string;
  userAgent: string;
  lastSeenAt: string;
  isCurrent: boolean;
}

export const AccountBillingPage: React.FC<AccountBillingPageProps> = ({
  user,
  subscription,
  usage,
  language,
  onRefreshSession,
  onLoggedOut,
  onNotify,
}) => {
  const isFa = language === "fa";
  const [tab, setTab] = useState<AccountTab>("subscription");
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [fullName, setFullName] = useState(user.fullName);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [deletePassword, setDeletePassword] = useState("");

  const loadBilling = async () => {
    const res = await fetch("/api/billing/me");
    if (res.ok) {
      const d = (await res.json()) as { payments?: PaymentItem[] };
      setPayments(d.payments ?? []);
    }
  };

  const loadSessions = async () => {
    const res = await fetch("/api/auth/sessions");
    if (res.ok) {
      setSessions((await res.json()) as SessionItem[]);
    }
  };

  useEffect(() => {
    loadBilling().catch(() => {});
    loadSessions().catch(() => {});
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/auth/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "X-Requested-With": "MLStudioAI" },
      body: JSON.stringify({ fullName }),
    });
    if (res.ok) {
      await onRefreshSession();
      onNotify(isFa ? "پروفایل ذخیره شد" : "Profile updated", "", "success");
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/auth/change-password", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Requested-With": "MLStudioAI" },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    const d = await res.json();
    if (!res.ok) {
      onNotify(isFa ? "خطا" : "Error", d.error || "Failed", "error");
      return;
    }
    setCurrentPassword("");
    setNewPassword("");
    await loadSessions();
    onNotify(isFa ? "رمز عبور تغییر کرد" : "Password changed", isFa ? "سایر نشست‌ها خارج شدند." : "Other sessions signed out.", "success");
  };

  const handleLogoutOthers = async () => {
    const res = await fetch("/api/auth/sessions/revoke-others", {
      method: "POST",
      headers: { "X-Requested-With": "MLStudioAI" },
    });
    if (res.ok) {
      await loadSessions();
      onNotify(isFa ? "سایر نشست‌ها بسته شدند" : "Other sessions revoked", "", "success");
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/auth/account", {
      method: "DELETE",
      headers: { "Content-Type": "application/json", "X-Requested-With": "MLStudioAI" },
      body: JSON.stringify({ password: deletePassword }),
    });
    const d = await res.json();
    if (!res.ok) {
      onNotify("Error", d.error || "Failed", "error");
      return;
    }
    onLoggedOut();
  };

  const usageRows = [
    { labelFa: "پروژه‌ها", labelEn: "Projects", used: usage.projects, limit: subscription.entitlements.max_projects },
    { labelFa: "دیتاست‌ها", labelEn: "Datasets", used: usage.datasets, limit: subscription.entitlements.max_datasets },
    { labelFa: "آموزش مدل در ماه", labelEn: "Model trainings / month", used: usage.trainedModelsThisMonth, limit: subscription.entitlements.max_trained_models_per_month },
    { labelFa: "اجرای شبکه عصبی / ماه", labelEn: "NN runs / month", used: usage.nnRunsThisMonth, limit: subscription.entitlements.max_nn_runs_per_month },
    { labelFa: "اسناد RAG", labelEn: "RAG documents", used: usage.ragDocuments, limit: subscription.entitlements.max_rag_documents },
    { labelFa: "پیام‌های هوش مصنوعی / ماه", labelEn: "AI messages / month", used: usage.aiMessagesThisMonth, limit: subscription.entitlements.max_ai_messages_per_month },
  ];

  const tabs: { id: AccountTab; icon: React.ElementType; labelFa: string; labelEn: string }[] = [
    { id: "subscription", icon: CreditCard, labelFa: "اشتراک و مصرف", labelEn: "Subscription & Usage" },
    { id: "payments", icon: CreditCard, labelFa: "تاریخچه پرداخت", labelEn: "Payment History" },
    { id: "profile", icon: User, labelFa: "پروفایل", labelEn: "Profile" },
    { id: "security", icon: Shield, labelFa: "امنیت و نشست‌ها", labelEn: "Security & Sessions" },
  ];

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          {isFa ? "حساب کاربری، اشتراک و صورتحساب" : "Account, Subscription & Billing"}
        </h1>
        <p className="text-xs text-[#64748B] dark:text-[#98A4B0]">
          {user.email} · {isFa ? subscription.planNameFa : subscription.planNameEn}
        </p>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap ${
                tab === t.id ? "bg-[#0E5A72] text-white" : "border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026]"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {isFa ? t.labelFa : t.labelEn}
            </button>
          );
        })}
      </div>

      {tab === "subscription" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-5 space-y-2">
              <div className="text-xs text-[#64748B]">{isFa ? "وضعیت اشتراک فعلی" : "Current Subscription"}</div>
              <div className="text-xl font-semibold text-[#0B4D63] dark:text-[#4BB2CC]">
                {isFa ? subscription.planNameFa : subscription.planNameEn}
              </div>
              <div className="text-xs text-[#4F5D6B] dark:text-[#A4B2BF] tabular-nums">
                {subscription.tier === "pro"
                  ? isFa
                    ? `${subscription.daysRemaining} روز باقی‌مانده`
                    : `${subscription.daysRemaining} days remaining`
                  : isFa
                  ? "نسخه رایگان — می‌توانید در هر لحظه به پرو ارتقا دهید."
                  : "Free plan — upgrade anytime to unlock all studios."}
              </div>
            </div>

            <div className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-5 space-y-3">
              <div className="text-xs font-semibold">{isFa ? "میزان مصرف ماه جاری" : "Monthly Usage vs Plan Limits"}</div>
              <div className="space-y-2.5 tabular-nums">
                {usageRows.map((row) => {
                  const pct = Math.min(100, Math.round((row.used / Math.max(1, row.limit)) * 100));
                  return (
                    <div key={row.labelEn} className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span>{isFa ? row.labelFa : row.labelEn}</span>
                        <span className="text-[#64748B]">{row.used} / {row.limit}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[#E2E8F0] dark:bg-[#2E3640] overflow-hidden">
                        <div className="h-full bg-[#0E5A72] dark:bg-[#4BB2CC]" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <PricingSection
            language={language}
            isAuthenticated
            currentSubscription={subscription}
            onRequestAuth={() => {}}
            onSubscriptionUpdated={async () => {
              await onRefreshSession();
              await loadBilling();
            }}
            onNotify={onNotify}
            compact
          />
        </div>
      )}

      {tab === "payments" && (
        <div className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-5 overflow-x-auto">
          {payments.length === 0 ? (
            <div className="text-xs text-[#64748B] py-8 text-center">
              {isFa ? "هنوز تراکنشی ثبت نشده است." : "No payment transactions recorded yet."}
            </div>
          ) : (
            <table className="w-full text-xs border-collapse tabular-nums">
              <thead>
                <tr className="border-b border-[#E2E8F0] dark:border-[#2E3640] text-[#64748B]">
                  <th className="py-2 text-start">{isFa ? "پلن" : "Plan"}</th>
                  <th className="py-2 text-start">{isFa ? "مبلغ (تومان)" : "Amount (Toman)"}</th>
                  <th className="py-2 text-start">{isFa ? "درگاه" : "Gateway"}</th>
                  <th className="py-2 text-start">{isFa ? "وضعیت" : "Status"}</th>
                  <th className="py-2 text-start">{isFa ? "کد پیگیری" : "Ref ID"}</th>
                  <th className="py-2 text-start">{isFa ? "تاریخ" : "Date"}</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id} className="border-b border-[#E2E8F0]/60 dark:border-[#2E3640]/60 last:border-0">
                    <td className="py-2 font-medium">{isFa ? p.planNameFa : p.planNameEn}</td>
                    <td className="py-2">{p.amountToman.toLocaleString(isFa ? "fa-IR" : "en-US")}</td>
                    <td className="py-2 font-mono">{p.gateway}{p.sandbox ? " (sandbox)" : ""}</td>
                    <td className="py-2 capitalize">{p.status}</td>
                    <td className="py-2 font-mono">{p.refId || "—"}</td>
                    <td className="py-2">{new Date(p.createdAt).toLocaleDateString(isFa ? "fa-IR" : "en-US")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === "profile" && (
        <form onSubmit={handleSaveProfile} className="max-w-lg rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-5 space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-medium">{isFa ? "نام و نام خانوادگی" : "Full Name"}</label>
            <input value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] bg-[#F7F9FB] dark:bg-[#14171A] text-xs" />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">{isFa ? "ایمیل" : "Email"}</label>
            <input disabled value={user.email} dir="ltr" className="w-full px-3 py-2 rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] bg-[#ECEFF2] dark:bg-[#14171A]/60 text-xs opacity-70" />
          </div>
          <button type="submit" className="px-4 py-2 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-white text-xs font-medium">
            {isFa ? "ذخیره تغییرات" : "Save Profile"}
          </button>
        </form>
      )}

      {tab === "security" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <form onSubmit={handleChangePassword} className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-5 space-y-3">
            <h3 className="text-sm font-semibold">{isFa ? "تغییر رمز عبور" : "Change Password"}</h3>
            <input type="password" required dir="ltr" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} placeholder={isFa ? "رمز عبور فعلی" : "Current password"} className="w-full px-3 py-2 rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] bg-[#F7F9FB] dark:bg-[#14171A] text-xs" />
            <input type="password" required minLength={8} dir="ltr" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder={isFa ? "رمز عبور جدید (حداقل ۸ کاراکتر)" : "New password (min 8 chars)"} className="w-full px-3 py-2 rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] bg-[#F7F9FB] dark:bg-[#14171A] text-xs" />
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#0E5A72] text-white text-xs font-medium">
              {isFa ? "به‌روزرسانی رمز عبور" : "Update Password"}
            </button>
          </form>

          <div className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">{isFa ? "نشست‌های فعال" : "Active Sessions"}</h3>
              <button type="button" onClick={handleLogoutOthers} className="inline-flex items-center gap-1 text-xs text-[#0B4D63] dark:text-[#4BB2CC] hover:underline">
                <LogOut className="w-3.5 h-3.5" />
                {isFa ? "خروج از سایر دستگاه‌ها" : "Sign out others"}
              </button>
            </div>
            <div className="space-y-2">
              {sessions.map((s) => (
                <div key={s.id} className="rounded-lg border border-[#E2E8F0] dark:border-[#2E3640] px-3 py-2 text-xs flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-[11px] truncate">{s.ipAddress} · {s.isCurrent ? (isFa ? "نشست فعلی" : "Current") : (isFa ? "فعال" : "Active")}</div>
                    <div className="text-[10px] text-[#64748B] truncate">{s.userAgent}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <form onSubmit={handleDeleteAccount} className="lg:col-span-2 rounded-xl border border-red-500/30 bg-red-500/5 p-5 space-y-3">
            <h3 className="text-sm font-semibold text-red-700 dark:text-red-300 flex items-center gap-1.5">
              <Trash2 className="w-4 h-4" />
              {isFa ? "حذف دائمی حساب کاربری" : "Delete Account"}
            </h3>
            <p className="text-xs text-[#4F5D6B] dark:text-[#A4B2BF]">
              {isFa ? "این عمل غیرقابل‌بازگشت است و تمام پروژه‌ها، دیتاست‌ها و مدل‌های شما را حذف می‌کند." : "This action is permanent and removes all your projects, datasets, and trained models."}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input type="password" required dir="ltr" value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} placeholder={isFa ? "رمز عبور برای تأیید" : "Confirm password"} className="px-3 py-2 rounded-lg border border-red-500/30 bg-white dark:bg-[#14171A] text-xs" />
              <button type="submit" className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-medium">
                {isFa ? "حذف حساب" : "Delete Account"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
