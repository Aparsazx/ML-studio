import React, { useEffect, useState } from "react";
import { ArrowUpRight, Check, CreditCard, ShieldCheck } from "lucide-react";
import type { Language, PricingPlan, SubscriptionSummary } from "../../types.ts";

interface PricingSectionProps {
  language: Language;
  isAuthenticated: boolean;
  currentSubscription: SubscriptionSummary | null;
  onRequestAuth: () => void;
  onSubscriptionUpdated: () => Promise<void>;
  onNotify: (title: string, detail: string, type?: "info" | "success" | "warning" | "error") => void;
  compact?: boolean;
}

const FALLBACK_PLANS: PricingPlan[] = [
  {
    id: "plan_pro_monthly",
    slug: "monthly",
    nameEn: "Pro Monthly",
    nameFa: "پرو ماهانه",
    descriptionEn: "Full access to all ML, DL, RL, RAG, and AI capabilities for 30 days.",
    descriptionFa: "دسترسی کامل به تمام الگوریتم‌ها، شبکه عصبی، یادگیری تقویتی و استودیو RAG به مدت ۳۰ روز.",
    priceToman: 200000,
    durationDays: 30,
    tier: "pro",
    badgeEn: "",
    badgeFa: "",
    entitlements: {
      all_ml_algorithms: true, advanced_ml_studios: true, nn_studio: true, nn_chat: true, rl_studio: true, rag_studio: true,
      ai_assistant: true, code_export: true, max_projects: 50, max_datasets: 200, max_trained_models_per_month: 500,
      max_nn_runs_per_month: 200, max_rag_documents: 500, max_ai_messages_per_month: 2000,
    },
  },
  {
    id: "plan_pro_quarterly",
    slug: "quarterly",
    nameEn: "Pro Quarterly",
    nameFa: "پرو سه‌ماهه",
    descriptionEn: "Identical full Pro capabilities for 90 days.",
    descriptionFa: "همان امکانات کامل پرو به مدت ۹۰ روز با ۸٪ صرفه‌جویی.",
    priceToman: 550000,
    durationDays: 90,
    tier: "pro",
    badgeEn: "Save 8%",
    badgeFa: "۸٪ صرفه‌جویی",
    entitlements: {
      all_ml_algorithms: true, advanced_ml_studios: true, nn_studio: true, nn_chat: true, rl_studio: true, rag_studio: true,
      ai_assistant: true, code_export: true, max_projects: 50, max_datasets: 200, max_trained_models_per_month: 500,
      max_nn_runs_per_month: 200, max_rag_documents: 500, max_ai_messages_per_month: 2000,
    },
  },
  {
    id: "plan_pro_yearly",
    slug: "yearly",
    nameEn: "Pro Yearly",
    nameFa: "پرو سالانه",
    descriptionEn: "Identical full Pro capabilities for 365 days — best value.",
    descriptionFa: "همان امکانات کامل پرو به مدت ۳۶۵ روز — به‌صرفه‌ترین انتخاب.",
    priceToman: 1500000,
    durationDays: 365,
    tier: "pro",
    badgeEn: "Best Value",
    badgeFa: "به‌صرفه‌ترین",
    entitlements: {
      all_ml_algorithms: true, advanced_ml_studios: true, nn_studio: true, nn_chat: true, rl_studio: true, rag_studio: true,
      ai_assistant: true, code_export: true, max_projects: 50, max_datasets: 200, max_trained_models_per_month: 500,
      max_nn_runs_per_month: 200, max_rag_documents: 500, max_ai_messages_per_month: 2000,
    },
  },
];

function formatToman(amount: number, isFa: boolean): string {
  return amount.toLocaleString(isFa ? "fa-IR" : "en-US");
}

export const PricingSection: React.FC<PricingSectionProps> = ({
  language,
  isAuthenticated,
  currentSubscription,
  onRequestAuth,
  onSubscriptionUpdated,
  onNotify,
  compact = false,
}) => {
  const isFa = language === "fa";
  const [plans, setPlans] = useState<PricingPlan[]>(FALLBACK_PLANS);
  const [gateway, setGateway] = useState<{ provider: string; sandboxMode: boolean }>({ provider: "sandbox", sandboxMode: true });
  const [pendingTx, setPendingTx] = useState<{
    transactionId: string;
    authority: string;
    planName: string;
    amountToman: number;
    sandbox: boolean;
    redirectUrl: string;
  } | null>(null);
  const [busySlug, setBusySlug] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  useEffect(() => {
    fetch("/api/billing/plans")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { plans?: PricingPlan[]; gateway?: { provider: string; sandboxMode: boolean } } | null) => {
        if (d?.plans && d.plans.length > 0) setPlans(d.plans);
        if (d?.gateway) setGateway(d.gateway);
      })
      .catch(() => {});
  }, []);

  const handleCheckout = async (plan: PricingPlan) => {
    if (!isAuthenticated) {
      onRequestAuth();
      return;
    }
    setBusySlug(plan.slug);
    try {
      const idempotencyKey = `chk_${plan.slug}_${Date.now()}`;
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Requested-With": "MLStudioAI" },
        body: JSON.stringify({ planSlug: plan.slug, idempotencyKey }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Checkout failed");
      if (data.sandbox) {
        setPendingTx({
          transactionId: data.transactionId,
          authority: data.authority,
          planName: isFa ? plan.nameFa : plan.nameEn,
          amountToman: data.amountToman,
          sandbox: true,
          redirectUrl: data.redirectUrl,
        });
      } else if (data.redirectUrl) {
        window.location.assign(data.redirectUrl);
      }
    } catch (err) {
      onNotify(
        isFa ? "خطا در شروع پرداخت" : "Checkout Error",
        err instanceof Error ? err.message : "Failed to initialize payment",
        "error"
      );
    } finally {
      setBusySlug(null);
    }
  };

  const handleVerifySandbox = async (outcome: "success" | "failed" | "canceled") => {
    if (!pendingTx) return;
    setVerifying(true);
    try {
      const res = await fetch("/api/billing/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Requested-With": "MLStudioAI" },
        body: JSON.stringify({
          transactionId: pendingTx.transactionId,
          authority: pendingTx.authority,
          sandboxResult: outcome,
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        onNotify(
          isFa ? "اشتراک پرو فعال شد" : "Pro Subscription Activated",
          isFa ? `کد پیگیری آزمایشی: ${data.refId}` : `Sandbox Ref ID: ${data.refId}`,
          "success"
        );
        setPendingTx(null);
        await onSubscriptionUpdated();
      } else {
        onNotify(
          isFa ? "پرداخت تأیید نشد" : "Payment Not Verified",
          data.error || `Status: ${data.status}`,
          outcome === "canceled" ? "warning" : "error"
        );
        setPendingTx(null);
      }
    } catch (err) {
      onNotify("Verification Error", err instanceof Error ? err.message : "Failed", "error");
    } finally {
      setVerifying(false);
    }
  };

  const proFeatures = isFa
    ? [
        "تمام الگوریتم‌های رگرسیون، طبقه‌بندی، خوشه‌بندی، کاهش ابعاد، انجمنی، ناهنجاری، سری زمانی و پیشنهاددهنده",
        "استودیو شبکه عصبی + چت تعاملی با مدل",
        "استودیو کامل RAG (پایگاه دانش، جستجوی ترکیبی و ارزیابی)",
        "استودیو یادگیری تقویتی (Q-Learning, SARSA, DQN, PPO, Actor-Critic)",
        "تا ۵۰ پروژه، ۲۰۰ دیتاست و ۵۰۰ آموزش ماهانه",
      ]
    : [
        "All ML categories: Regression, Classification, Clustering, Dim Reduction, Association, Anomaly, Time Series & Recs",
        "Full Neural Network Studio & AI Model Chat",
        "Complete RAG Studio (Knowledge Bases, Hybrid Search & Eval)",
        "Reinforcement Learning Studio (Q-Learning, SARSA, DQN, PPO, Actor-Critic)",
        "Up to 50 projects, 200 datasets, and 500 monthly runs",
      ];

  const freeFeatures = isFa
    ? [
        "ورود دیتاست، کاوش و پاک‌سازی داده",
        "رگرسیون خطی، لجستیک، درخت تصمیم، KNN، Naive Bayes و K-Means",
        "ارزیابی پایه، نمودارها و مرکز یادگیری",
        "۲ پروژه و ۵ دیتاست با ذخیره ابری امن",
      ]
    : [
        "Dataset import, exploration & cleaning studio",
        "Linear/Logistic Regression, Decision Trees, KNN, Naive Bayes & K-Means",
        "Core evaluation metrics, charts & Learning Center",
        "2 projects and 5 datasets with isolated persistence",
      ];

  return (
    <div className={compact ? "space-y-6" : "space-y-8 max-w-6xl mx-auto py-4"}>
      <div className="space-y-2 text-center max-w-2xl mx-auto">
        <div className="text-xs font-medium tracking-wider uppercase text-[#0B4D63] dark:text-[#4BB2CC]">
          {isFa ? "قیمت‌گذاری شفاف به تومان" : "Transparent Pricing in Toman"}
        </div>
        <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#161C22] dark:text-[#EDF1F5]">
          {isFa ? "یک سطح پرو کامل، سه دوره پرداخت منعطف" : "One full Pro capability set, three flexible cycles"}
        </h2>
        <p className="text-sm text-[#4F5D6B] dark:text-[#98A4B0]">
          {isFa
            ? "هر سه پلن پولی امکانات پرو کاملاً یکسان را فعال می‌کنند. داده‌های شما پس از انقضا هم محفوظ می‌ماند."
            : "All three paid plans unlock identical Pro capabilities. Your workspace data remains accessible even after expiration."}
        </p>
        {gateway.sandboxMode && (
          <div className="inline-flex items-center gap-1.5 text-xs text-[#0B4D63] dark:text-[#4BB2CC] pt-1">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>
              {isFa
                ? "درگاه پرداخت در حالت آزمایشی (Sandbox) فعال است — هیچ مبلغ واقعی کسر نمی‌شود."
                : "Payment gateway is running in Sandbox mode — no real charges are processed."}
            </span>
          </div>
        )}
      </div>

      {/* Pending Sandbox Checkout Modal */}
      {pendingTx && (
        <div className="rounded-xl border border-[#0E5A72] dark:border-[#4BB2CC]/60 bg-[#EFF6F9] dark:bg-[#13222A] p-5 max-w-xl mx-auto space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="text-xs font-semibold text-[#0B4D63] dark:text-[#4BB2CC] flex items-center gap-1.5">
                <CreditCard className="w-4 h-4" />
                {isFa ? "درگاه آزمایشی (Sandbox Checkout)" : "Sandbox Checkout Confirmation"}
              </div>
              <div className="text-sm font-medium text-[#161C22] dark:text-[#EDF1F5]">
                {pendingTx.planName} — <span className="tabular-nums">{formatToman(pendingTx.amountToman, isFa)} {isFa ? "تومان" : "Toman"}</span>
              </div>
              <div className="text-[11px] font-mono text-[#64748B] dark:text-[#98A4B0]" dir="ltr">
                Authority: {pendingTx.authority}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={verifying}
              onClick={() => handleVerifySandbox("success")}
              className="px-4 py-2 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-white text-xs font-medium disabled:opacity-60"
            >
              {isFa ? "تأیید پرداخت آزمایشی" : "Simulate Success"}
            </button>
            <button
              type="button"
              disabled={verifying}
              onClick={() => handleVerifySandbox("failed")}
              className="px-3 py-2 rounded-lg border border-red-500/40 text-red-700 dark:text-red-300 text-xs hover:bg-red-500/10"
            >
              {isFa ? "شبیه‌سازی خطا" : "Simulate Decline"}
            </button>
            <button
              type="button"
              disabled={verifying}
              onClick={() => handleVerifySandbox("canceled")}
              className="px-3 py-2 rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] text-[#4F5D6B] dark:text-[#98A4B0] text-xs"
            >
              {isFa ? "انصراف" : "Cancel"}
            </button>
          </div>
        </div>
      )}

      {/* Plans Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
        {/* Free Tier */}
        <div className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-5 flex flex-col">
          <div className="space-y-1">
            <div className="text-xs font-medium text-[#64748B] dark:text-[#98A4B0]">{isFa ? "شروع رایگان" : "Starter"}</div>
            <h3 className="text-lg font-semibold text-[#161C22] dark:text-[#EDF1F5]">{isFa ? "رایگان" : "Free"}</h3>
            <div className="pt-2 text-2xl font-semibold text-[#161C22] dark:text-[#EDF1F5] tabular-nums">
              {formatToman(0, isFa)} <span className="text-xs font-normal text-[#64748B] dark:text-[#98A4B0]">{isFa ? "تومان" : "Toman"}</span>
            </div>
          </div>
          <ul className="space-y-2 my-5 flex-1">
            {freeFeatures.map((f, i) => (
              <li key={i} className="flex items-start gap-2 text-xs text-[#4F5D6B] dark:text-[#A4B2BF]">
                <Check className="w-3.5 h-3.5 shrink-0 text-[#64748B] dark:text-[#98A4B0] mt-0.5" />
                <span>{f}</span>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => (!isAuthenticated ? onRequestAuth() : undefined)}
            className="w-full py-2 rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] text-xs font-medium text-[#161C22] dark:text-[#EDF1F5] hover:bg-[#ECEFF2] dark:hover:bg-[#222830]"
          >
            {currentSubscription?.tier === "free" && isAuthenticated
              ? isFa ? "پلن فعلی شما" : "Current Plan"
              : isFa ? "شروع رایگان" : "Start Free"}
          </button>
        </div>

        {/* 3 Paid Pro Plans */}
        {plans.map((plan) => {
          const isHighlight = plan.slug === "yearly";
          const isCurrent = currentSubscription?.tier === "pro" && currentSubscription.planSlug === plan.slug;
          const badge = isFa ? plan.badgeFa : plan.badgeEn;

          return (
            <div
              key={plan.id}
              className={`rounded-xl border p-5 flex flex-col ${
                isHighlight
                  ? "border-[#0E5A72] dark:border-[#4BB2CC]/70 bg-[#F4FAFC] dark:bg-[#16232B]"
                  : "border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026]"
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs min-h-[18px]">
                  <span className="font-medium text-[#0B4D63] dark:text-[#4BB2CC] tabular-nums">
                    {isFa ? `${plan.durationDays} روزه` : `${plan.durationDays} days`}
                  </span>
                  {badge && <span className="text-[11px] font-medium text-[#0B4D63] dark:text-[#8BD6E8]">{badge}</span>}
                </div>
                <h3 className="text-lg font-semibold text-[#161C22] dark:text-[#EDF1F5]">
                  {isFa ? plan.nameFa : plan.nameEn}
                </h3>
                <div className="pt-2 text-2xl font-semibold text-[#161C22] dark:text-[#EDF1F5] tabular-nums">
                  {formatToman(plan.priceToman, isFa)}{" "}
                  <span className="text-xs font-normal text-[#64748B] dark:text-[#98A4B0]">
                    {isFa ? "تومان" : "Toman"}
                  </span>
                </div>
                <p className="text-[11px] text-[#64748B] dark:text-[#98A4B0] tabular-nums">
                  {isFa
                    ? `معادل حدود ${formatToman(Math.round((plan.priceToman / plan.durationDays) * 30), true)} تومان در ماه`
                    : `~${formatToman(Math.round((plan.priceToman / plan.durationDays) * 30), false)} Toman / 30 days`}
                </p>
              </div>

              <ul className="space-y-2 my-5 flex-1">
                {proFeatures.map((f, i) => (
                  <li key={i} className="flex items-start gap-2 text-xs text-[#313C47] dark:text-[#CBD5E1]">
                    <Check className="w-3.5 h-3.5 shrink-0 text-[#0E5A72] dark:text-[#4BB2CC] mt-0.5" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>

              <button
                type="button"
                disabled={busySlug === plan.slug}
                onClick={() => handleCheckout(plan)}
                className={`w-full py-2.5 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 ${
                  isHighlight
                    ? "bg-[#0E5A72] hover:bg-[#14728F] text-white"
                    : "bg-[#222830] hover:bg-[#0E5A72] dark:bg-[#2A333E] dark:hover:bg-[#0E5A72] text-white"
                }`}
              >
                <span>
                  {busySlug === plan.slug
                    ? isFa ? "در حال اتصال..." : "Starting..."
                    : isCurrent
                    ? isFa ? "تمدید این پلن" : "Renew Plan"
                    : isFa ? "انتخاب و ارتقا" : "Choose & Upgrade"}
                </span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
