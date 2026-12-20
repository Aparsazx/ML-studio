import React, { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import type { Language } from "../../types.ts";

interface AdminDashboardProps {
  language: Language;
  onNotify: (title: string, detail: string, type?: "info" | "success" | "warning" | "error") => void;
}

type AdminTab = "analytics" | "users" | "plans" | "payments" | "config";

interface AdminAnalytics {
  users: { total: number; active: number; verified: number; activeSubscribers: number; freeUsers: number };
  revenue: { liveRevenueToman: number; livePaymentsCount: number; sandboxRevenueToman: number; sandboxPaymentsCount: number };
  platformUsage: { totalDatasets: number; totalModels: number; totalRagDocs: number; totalRlRuns: number };
  gateway: { provider: string; sandboxMode: boolean; liveConfigured: boolean; requiresCredentials: boolean };
}

interface AdminUserRow {
  id: string;
  email: string;
  fullName: string;
  role: string;
  status: string;
  subscriptionTier: string;
  datasetCount: number;
  modelCount: number;
}

interface AdminPlanRow {
  id: string;
  slug: string;
  nameEn: string;
  nameFa: string;
  priceToman: number;
  durationDays: number;
  isActive: boolean;
}

interface AdminPaymentRow {
  id: string;
  userEmail: string;
  planSlug: string;
  amountToman: number;
  gateway: string;
  sandbox: boolean;
  status: string;
  refId: string;
  createdAt: string;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ language, onNotify }) => {
  const isFa = language === "fa";
  const [tab, setTab] = useState<AdminTab>("analytics");
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [plans, setPlans] = useState<AdminPlanRow[]>([]);
  const [payments, setPayments] = useState<AdminPaymentRow[]>([]);
  const [freeLimits, setFreeLimits] = useState<Record<string, number>>({});
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");

  const loadAll = async () => {
    setError("");
    try {
      const [aRes, uRes, pRes, payRes, cRes] = await Promise.all([
        fetch("/api/admin/analytics"),
        fetch(`/api/admin/users?q=${encodeURIComponent(search)}`),
        fetch("/api/admin/plans"),
        fetch("/api/admin/payments"),
        fetch("/api/admin/config"),
      ]);
      if (aRes.status === 403 || aRes.status === 401) {
        setError(isFa ? "دسترسی به پنل مدیریت فقط برای نقش ادمین مجاز است." : "Admin privileges required.");
        return;
      }
      if (aRes.ok) setAnalytics(await aRes.json());
      if (uRes.ok) setUsers(await uRes.json());
      if (pRes.ok) setPlans(await pRes.json());
      if (payRes.ok) setPayments(await payRes.json());
      if (cRes.ok) {
        const cfg = (await cRes.json()) as { freeLimits?: Record<string, number> };
        if (cfg.freeLimits) setFreeLimits(cfg.freeLimits);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load admin data");
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const toggleUserStatus = async (u: AdminUserRow) => {
    const next = u.status === "active" ? "suspended" : "active";
    const res = await fetch(`/api/admin/users/${u.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "X-Requested-With": "MLStudioAI" },
      body: JSON.stringify({ status: next }),
    });
    const d = await res.json();
    if (!res.ok) {
      onNotify("Error", d.error || "Update failed", "error");
      return;
    }
    await loadAll();
    onNotify(isFa ? "وضعیت کاربر به‌روزرسانی شد" : "User updated", `${u.email} → ${next}`, "success");
  };

  const savePlanPrice = async (plan: AdminPlanRow, priceToman: number, durationDays: number) => {
    const res = await fetch(`/api/admin/plans/${plan.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "X-Requested-With": "MLStudioAI" },
      body: JSON.stringify({ priceToman, durationDays }),
    });
    if (res.ok) {
      await loadAll();
      onNotify(isFa ? "پلن ذخیره شد" : "Plan saved", `${plan.slug}: ${priceToman}`, "success");
    }
  };

  const handleRefund = async (paymentId: string) => {
    const res = await fetch(`/api/admin/payments/${paymentId}/refund`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Requested-With": "MLStudioAI" },
      body: JSON.stringify({ reason: "Admin dashboard refund" }),
    });
    const d = await res.json();
    if (res.ok) {
      await loadAll();
      onNotify(isFa ? "بازپرداخت ثبت شد" : "Refund recorded", d.message || "", "success");
    } else {
      onNotify("Error", d.error || "Failed", "error");
    }
  };

  const saveFreeLimits = async () => {
    const res = await fetch("/api/admin/config", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "X-Requested-With": "MLStudioAI" },
      body: JSON.stringify({ freeLimits }),
    });
    if (res.ok) {
      onNotify(isFa ? "محدودیت‌های نسخه رایگان ذخیره شد" : "Free limits saved", "", "success");
    }
  };

  if (error) {
    return (
      <div className="max-w-lg mx-auto my-12 rounded-xl border border-red-500/30 bg-red-500/10 p-6 text-center text-xs text-red-700 dark:text-red-300">
        {error}
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0B4D63] dark:text-[#4BB2CC]">
            <ShieldCheck className="w-4 h-4" />
            <span>Admin RBAC</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">{isFa ? "پنل مدیریت پلتفرم" : "Platform Admin Dashboard"}</h1>
        </div>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(["analytics", "users", "plans", "payments", "config"] as AdminTab[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium capitalize whitespace-nowrap ${
              tab === t ? "bg-[#0E5A72] text-white" : "border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026]"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === "analytics" && analytics && (
        <div className="space-y-5 tabular-nums">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-4">
              <div className="text-[11px] text-[#64748B]">{isFa ? "کل کاربران" : "Total Users"}</div>
              <div className="text-2xl font-semibold mt-1">{analytics.users.total}</div>
            </div>
            <div className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-4">
              <div className="text-[11px] text-[#64748B]">{isFa ? "مشترکان فعال پرو" : "Active Subscribers"}</div>
              <div className="text-2xl font-semibold mt-1 text-[#0B4D63] dark:text-[#4BB2CC]">{analytics.users.activeSubscribers}</div>
            </div>
            <div className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-4">
              <div className="text-[11px] text-[#64748B]">{isFa ? "درآمد واقعی (تومان)" : "Live Revenue (Toman)"}</div>
              <div className="text-2xl font-semibold mt-1">{analytics.revenue.liveRevenueToman.toLocaleString(isFa ? "fa-IR" : "en-US")}</div>
            </div>
            <div className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-4">
              <div className="text-[11px] text-[#64748B]">{isFa ? "تراکنش‌های آزمایشی" : "Sandbox Volume"}</div>
              <div className="text-2xl font-semibold mt-1">{analytics.revenue.sandboxRevenueToman.toLocaleString(isFa ? "fa-IR" : "en-US")}</div>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-4">
              <div className="text-[11px] text-[#64748B]">Datasets</div>
              <div className="text-xl font-semibold mt-1">{analytics.platformUsage.totalDatasets}</div>
            </div>
            <div className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-4">
              <div className="text-[11px] text-[#64748B]">Saved Models</div>
              <div className="text-xl font-semibold mt-1">{analytics.platformUsage.totalModels}</div>
            </div>
            <div className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-4">
              <div className="text-[11px] text-[#64748B]">RAG Documents</div>
              <div className="text-xl font-semibold mt-1">{analytics.platformUsage.totalRagDocs}</div>
            </div>
            <div className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-4">
              <div className="text-[11px] text-[#64748B]">RL Training Runs</div>
              <div className="text-xl font-semibold mt-1">{analytics.platformUsage.totalRlRuns}</div>
            </div>
          </div>
        </div>
      )}

      {tab === "users" && (
        <div className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isFa ? "جستجو بر اساس ایمیل یا نام..." : "Search email or name..."}
              className="px-3 py-2 rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] bg-[#F7F9FB] dark:bg-[#14171A] text-xs w-64"
            />
            <button type="button" onClick={loadAll} className="px-3 py-2 rounded-lg bg-[#0E5A72] text-white text-xs">
              {isFa ? "جستجو" : "Filter"}
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse tabular-nums">
              <thead>
                <tr className="border-b border-[#E2E8F0] dark:border-[#2E3640] text-[#64748B]">
                  <th className="py-2 text-start">Email</th>
                  <th className="py-2 text-start">Role</th>
                  <th className="py-2 text-start">Plan</th>
                  <th className="py-2 text-start">Data / Models</th>
                  <th className="py-2 text-start">Status</th>
                  <th className="py-2 text-start">Action</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className="border-b border-[#E2E8F0]/60 dark:border-[#2E3640]/60 last:border-0">
                    <td className="py-2 font-mono">{u.email}</td>
                    <td className="py-2 uppercase">{u.role}</td>
                    <td className="py-2 uppercase">{u.subscriptionTier}</td>
                    <td className="py-2">{u.datasetCount} / {u.modelCount}</td>
                    <td className="py-2 capitalize">{u.status}</td>
                    <td className="py-2">
                      <button type="button" onClick={() => toggleUserStatus(u)} className="text-[#0B4D63] dark:text-[#4BB2CC] hover:underline">
                        {u.status === "active" ? (isFa ? "تعلیق" : "Suspend") : (isFa ? "فعال‌سازی" : "Reactivate")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "plans" && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {plans.map((p) => (
            <PlanEditorCard key={p.id} plan={p} isFa={isFa} onSave={savePlanPrice} />
          ))}
        </div>
      )}

      {tab === "payments" && (
        <div className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-5 overflow-x-auto">
          <table className="w-full text-xs border-collapse tabular-nums">
            <thead>
              <tr className="border-b border-[#E2E8F0] dark:border-[#2E3640] text-[#64748B]">
                <th className="py-2 text-start">User</th>
                <th className="py-2 text-start">Plan</th>
                <th className="py-2 text-start">Amount</th>
                <th className="py-2 text-start">Gateway</th>
                <th className="py-2 text-start">Status</th>
                <th className="py-2 text-start">Action</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id} className="border-b border-[#E2E8F0]/60 dark:border-[#2E3640]/60 last:border-0">
                  <td className="py-2 font-mono">{p.userEmail}</td>
                  <td className="py-2">{p.planSlug}</td>
                  <td className="py-2">{p.amountToman.toLocaleString()}</td>
                  <td className="py-2">{p.gateway}{p.sandbox ? " (sandbox)" : ""}</td>
                  <td className="py-2 capitalize">{p.status}</td>
                  <td className="py-2">
                    {p.status === "succeeded" ? (
                      <button type="button" onClick={() => handleRefund(p.id)} className="text-red-600 dark:text-red-400 hover:underline">
                        Refund
                      </button>
                    ) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "config" && (
        <div className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-5 space-y-4 max-w-xl">
          <div className="text-xs font-semibold">{isFa ? "محدودیت‌های نسخه رایگان" : "Free Plan Usage Limits"}</div>
          <div className="space-y-3">
            {Object.entries(freeLimits).map(([k, v]) => (
              <div key={k} className="flex items-center justify-between gap-3 text-xs">
                <label className="font-mono">{k}</label>
                <input
                  type="number"
                  min={0}
                  value={v}
                  onChange={(e) => setFreeLimits((prev) => ({ ...prev, [k]: Number(e.target.value) }))}
                  className="w-24 px-2.5 py-1.5 rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] bg-[#F7F9FB] dark:bg-[#14171A] tabular-nums"
                />
              </div>
            ))}
          </div>
          <button type="button" onClick={saveFreeLimits} className="px-4 py-2 rounded-lg bg-[#0E5A72] text-white text-xs font-medium">
            {isFa ? "ذخیره تنظیمات" : "Save Config"}
          </button>
        </div>
      )}
    </div>
  );
};

const PlanEditorCard: React.FC<{
  plan: AdminPlanRow;
  isFa: boolean;
  onSave: (plan: AdminPlanRow, price: number, days: number) => Promise<void>;
}> = ({ plan, isFa, onSave }) => {
  const [price, setPrice] = useState(plan.priceToman);
  const [days, setDays] = useState(plan.durationDays);
  return (
    <div className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-4 space-y-3 text-xs">
      <div className="font-semibold">{isFa ? plan.nameFa : plan.nameEn}</div>
      <div className="space-y-1">
        <label className="text-[#64748B]">{isFa ? "قیمت (تومان)" : "Price (Toman)"}</label>
        <input type="number" value={price} onChange={(e) => setPrice(Number(e.target.value))} className="w-full px-3 py-1.5 rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] bg-[#F7F9FB] dark:bg-[#14171A] tabular-nums" />
      </div>
      <div className="space-y-1">
        <label className="text-[#64748B]">{isFa ? "مدت اعتبار (روز)" : "Duration (days)"}</label>
        <input type="number" value={days} onChange={(e) => setDays(Number(e.target.value))} className="w-full px-3 py-1.5 rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] bg-[#F7F9FB] dark:bg-[#14171A] tabular-nums" />
      </div>
      <button type="button" onClick={() => onSave(plan, price, days)} className="w-full py-2 rounded-lg bg-[#0E5A72] text-white font-medium">
        {isFa ? "ذخیره پلن" : "Save Plan"}
      </button>
    </div>
  );
};
