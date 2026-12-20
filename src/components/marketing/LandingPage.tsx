import React, { useState } from "react";
import {
  ArrowUpRight,
  BrainCircuit,
  ChevronDown,
  Code2,
  Compass,
  Database,
  Globe,
  Layers,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
} from "lucide-react";
import type { Language, ThemeMode } from "../../types.ts";
import { PricingSection } from "./PricingSection.tsx";

interface LandingPageProps {
  language: Language;
  theme: ThemeMode;
  onToggleLanguage: () => void;
  onToggleTheme: () => void;
  onOpenAuth: (mode: "login" | "register") => void;
  onNotify: (title: string, detail: string, type?: "info" | "success" | "warning" | "error") => void;
}

const FAQS_FA = [
  {
    q: "آیا برای شروع نیاز به نوشتن کد پایتون دارم؟",
    a: "خیر. تمامی مراحل کاوش داده، پاک‌سازی، آموزش مدل، شبکه عصبی، RAG و یادگیری تقویتی از طریق رابط گرافیکی انجام می‌شوند و کد پایتون بازتولیدپذیر به‌صورت خودکار تولید می‌شود.",
  },
  {
    q: "تفاوت پلن‌های ماهانه، سه‌ماهه و سالانه چیست؟",
    a: "هر سه پلن پولی امکانات کاملاً یکسان نسخه پرو را فعال می‌کنند؛ تفاوت فقط در مدت اعتبار (۳۰، ۹۰ یا ۳۶۵ روز) و میزان صرفه‌جویی در هزینه است.",
  },
  {
    q: "پس از پایان اشتراک پرو چه اتفاقی برای داده‌ها و مدل‌های من می‌افتد؟",
    a: "تمامی پروژه‌ها، دیتاست‌ها و مدل‌های ذخیره‌شده شما کاملاً امن و قابل‌مشاهده باقی می‌مانند. تنها اجرای قابلیت‌های ویژه پرو تا زمان تمدید متوقف می‌شود.",
  },
  {
    q: "آیا الگوریتم‌های اختیاری مثل XGBoost و CatBoost واقعی اجرا می‌شوند؟",
    a: "بله. هر الگوریتم که با موتور بومی TypeScript پیاده‌سازی شده فوراً اجرا می‌شود و الگوریتم‌های نیازمند بسته‌های بومی پایتون فقط در صورت نصب واقعی در سرویس FastAPI فعال نمایش داده می‌شوند.",
  },
];

const FAQS_EN = [
  {
    q: "Do I need to write Python code to train models?",
    a: "No. Data exploration, cleaning, classical ML, neural networks, RL, and RAG workflows run visually while generating clean reproducible Python pipelines.",
  },
  {
    q: "Do monthly, quarterly, and yearly plans differ in features?",
    a: "No. All three paid plans unlock the exact same Pro capability set. You simply choose your billing duration (30, 90, or 365 days).",
  },
  {
    q: "What happens to my datasets and models if Pro expires?",
    a: "Your data, projects, and saved models remain completely intact and accessible. Only Pro-gated execution is paused until renewal.",
  },
  {
    q: "Are optional Python packages like XGBoost or UMAP ever faked?",
    a: "Never. Built-in algorithms execute natively immediately, while optional Python-backed algorithms honestly check server capability before marking themselves runnable.",
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  language,
  theme,
  onToggleLanguage,
  onToggleTheme,
  onOpenAuth,
  onNotify,
}) => {
  const isFa = language === "fa";
  const faqs = isFa ? FAQS_FA : FAQS_EN;
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const capabilities = isFa
    ? [
        { icon: Database, title: "یادگیری ماشین کلاسیک کامل", desc: "رگرسیون، طبقه‌بندی، خوشه‌بندی، کاهش ابعاد، قوانین انجمنی، تشخیص ناهنجاری، سری زمانی و پیشنهاددهنده." },
        { icon: BrainCircuit, title: "استودیو شبکه عصبی و یادگیری عمیق", desc: "طراحی بصری لایه‌ها، آموزش زنده، ارزیابی دقیق، ذخیره وزن‌ها و چت مستقیم با مدل." },
        { icon: Layers, title: "استودیو RAG سازمانی", desc: "مدیریت پایگاه دانش، برش هوشمند اسناد، بردارگذاری، جستجوی ترکیبی و ارزیابی کیفیت پاسخ." },
        { icon: Compass, title: "استودیو یادگیری تقویتی (RL)", desc: "آموزش و ارزیابی عامل‌های Q-Learning، SARSA، DQN، Actor-Critic و PPO روی محیط‌های تعاملی." },
        { icon: Code2, title: "تولید کد پایتون واقعی", desc: "تبدیل هر خط لوله و مدل به کد تمیز Scikit-Learn و PyTorch آماده استفاده در پروژه‌های شما." },
        { icon: ShieldCheck, title: "زیرساخت چندکاربره و ایزوله", desc: "احراز هویت امن، ایزوله‌سازی کامل داده‌های هر کاربر، مدیریت اشتراک و داشبورد ادمین." },
      ]
    : [
        { icon: Database, title: "Comprehensive Classical ML", desc: "Regression, classification, clustering, dim reduction, association rules, anomaly detection, time series, and recs." },
        { icon: BrainCircuit, title: "Neural Network Studio", desc: "Visual architecture editor, live training metrics, saved weights, and direct model chat." },
        { icon: Layers, title: "Enterprise RAG Studio", desc: "Knowledge bases, document chunking, multilingual embeddings, hybrid retrieval, and eval center." },
        { icon: Compass, title: "Reinforcement Learning Studio", desc: "Interactive environments for Q-Learning, SARSA, DQN, Actor-Critic, and PPO agents." },
        { icon: Code2, title: "Reproducible Python Export", desc: "Export clean Scikit-Learn pipelines and model artifacts directly into production." },
        { icon: ShieldCheck, title: "Multi-User Isolation", desc: "Secure scrypt authentication, strict per-user tenant isolation, subscriptions, and admin panel." },
      ];

  return (
    <div className="min-h-screen bg-[#ECEFF2] dark:bg-[#14171A] text-[#161C22] dark:text-[#EDF1F5]">
      {/* Strictly 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 border-b border-[#CBD3DC]/80 dark:border-[#2E3640]/80 bg-[#ECEFF2]/90 dark:bg-[#14171A]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-5 h-16 flex items-center justify-between gap-8">
          <div className="flex items-center gap-2.5 shrink-0 whitespace-nowrap">
            <div className="w-8 h-8 rounded-lg bg-[#0E5A72] flex items-center justify-center text-white font-semibold text-xs">
              ML
            </div>
            <span className="font-semibold tracking-tight text-sm whitespace-nowrap">ML Studio AI</span>
          </div>

          <nav className="hidden md:flex items-center gap-7 text-xs font-medium text-[#4F5D6B] dark:text-[#A4B2BF]">
            <a href="#capabilities" className="hover:text-[#161C22] dark:hover:text-[#EDF1F5] whitespace-nowrap">
              {isFa ? "قابلیت‌ها" : "Capabilities"}
            </a>
            <a href="#preview" className="hover:text-[#161C22] dark:hover:text-[#EDF1F5] whitespace-nowrap">
              {isFa ? "پیش‌نمایش" : "Preview"}
            </a>
            <a href="#pricing" className="hover:text-[#161C22] dark:hover:text-[#EDF1F5] whitespace-nowrap">
              {isFa ? "قیمت‌گذاری" : "Pricing"}
            </a>
            <a href="#faq" className="hover:text-[#161C22] dark:hover:text-[#EDF1F5] whitespace-nowrap">
              {isFa ? "سؤالات متداول" : "FAQ"}
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onToggleLanguage}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] text-[11px] font-medium hover:bg-white dark:hover:bg-[#222830] whitespace-nowrap"
              title="Toggle language"
            >
              <Globe className="w-3.5 h-3.5" />
              {isFa ? "EN" : "فا"}
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              className="p-1.5 rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] hover:bg-white dark:hover:bg-[#222830]"
              aria-label="Toggle theme"
            >
              {theme === "dark" ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth("login")}
              className="hidden sm:inline-flex px-3 py-1.5 text-xs font-medium text-[#313C47] dark:text-[#CBD5E1] hover:text-[#0B4D63] dark:hover:text-[#4BB2CC] whitespace-nowrap"
            >
              {isFa ? "ورود" : "Sign In"}
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth("register")}
              className="px-4 py-2 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-white text-xs font-medium transition-colors whitespace-nowrap"
            >
              {isFa ? "شروع رایگان" : "Get Started"}
            </button>
          </div>
        </div>
      </header>

      <main>
        {/* Hero Section */}
        <section className="max-w-7xl mx-auto px-5 pt-16 pb-14 lg:pt-24 lg:pb-20">
          <div className="max-w-4xl space-y-6">
            <div className="text-xs font-medium tracking-wider text-[#0B4D63] dark:text-[#4BB2CC]">
              {isFa ? "ML Studio AI · یادگیری ماشین · یادگیری عمیق · RL · RAG" : "ML Studio AI · Classical ML · Deep Learning · RL · RAG"}
            </div>
            <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight leading-[1.22] text-[#161C22] dark:text-[#EDF1F5]">
              {isFa
                ? "مدل‌های هوش مصنوعی خود را بسازید، آموزش دهید، ارزیابی کنید و توسعه دهید؛ همه در یک پلتفرم."
                : "Build, train, evaluate, and deploy AI models — all in one unified platform."}
            </h1>
            <p className="text-base sm:text-lg text-[#4F5D6B] dark:text-[#A4B2BF] max-w-2xl leading-relaxed">
              {isFa
                ? "یک محیط مهندسی یکپارچه برای تحلیل داده، بیش از ۹۰ الگوریتم یادگیری ماشین در ۱۰ دسته، استودیو شبکه عصبی، یادگیری تقویتی و سیستم‌های RAG — همراه با کد پایتون بازتولیدپذیر."
                : "A production-grade ML engineering workspace spanning 10 model categories, visual neural network building, interactive RL agents, grounded RAG pipelines, and automated Python code export."}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onOpenAuth("register")}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-white text-sm font-medium transition-colors"
              >
                <span>{isFa ? "ایجاد حساب رایگان" : "Start Building Free"}</span>
                <ArrowUpRight className="w-4 h-4" />
              </button>
              <a
                href="#pricing"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] bg-white/80 dark:bg-[#1B2026] text-sm font-medium hover:border-[#0E5A72]"
              >
                {isFa ? "مشاهده تعرفه‌ها" : "View Pricing"}
              </a>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 pt-8 border-t border-[#CBD3DC] dark:border-[#2E3640]">
              <div>
                <div className="text-2xl font-semibold tabular-nums text-[#161C22] dark:text-[#EDF1F5]">10</div>
                <div className="text-xs text-[#64748B] dark:text-[#98A4B0]">{isFa ? "دسته الگوریتم ML/AI" : "ML/AI Categories"}</div>
              </div>
              <div>
                <div className="text-2xl font-semibold tabular-nums text-[#161C22] dark:text-[#EDF1F5]">91</div>
                <div className="text-xs text-[#64748B] dark:text-[#98A4B0]">{isFa ? "مدل ثبت‌شده در کاتالوگ" : "Cataloged Algorithms"}</div>
              </div>
              <div>
                <div className="text-2xl font-semibold tabular-nums text-[#161C22] dark:text-[#EDF1F5]">12</div>
                <div className="text-xs text-[#64748B] dark:text-[#98A4B0]">{isFa ? "زیربخش کامل RAG" : "RAG Studio Modules"}</div>
              </div>
              <div>
                <div className="text-2xl font-semibold tabular-nums text-[#161C22] dark:text-[#EDF1F5]">
                  {isFa ? "۲۰۰ هزار" : "200K"}
                </div>
                <div className="text-xs text-[#64748B] dark:text-[#98A4B0]">{isFa ? "شروع اشتراک پرو (تومان)" : "Pro Monthly (Toman)"}</div>
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities */}
        <section id="capabilities" className="max-w-7xl mx-auto px-5 py-16 border-t border-[#CBD3DC] dark:border-[#2E3640]">
          <div className="space-y-2 mb-10 max-w-2xl">
            <div className="text-xs font-medium tracking-wider text-[#0B4D63] dark:text-[#4BB2CC]">
              {isFa ? "معماری ماژولار" : "MODULAR ARCHITECTURE"}
            </div>
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">
              {isFa ? "تمام ابزارهای مهندسی AI در یک محیط واحد" : "Everything an ML team needs in one workspace"}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {capabilities.map((cap, idx) => {
              const Icon = cap.icon;
              return (
                <div
                  key={idx}
                  className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-5 space-y-3"
                >
                  <div className="w-10 h-10 rounded-lg bg-[#0E5A72]/10 dark:bg-[#4BB2CC]/15 flex items-center justify-center text-[#0B4D63] dark:text-[#4BB2CC]">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-sm font-semibold text-[#161C22] dark:text-[#EDF1F5]">{cap.title}</h3>
                  <p className="text-xs text-[#4F5D6B] dark:text-[#98A4B0] leading-relaxed">{cap.desc}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Live Architecture Preview Strip */}
        <section id="preview" className="max-w-7xl mx-auto px-5 py-16 border-t border-[#CBD3DC] dark:border-[#2E3640]">
          <div className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-gradient-to-br from-[#F7F9FB] to-[#DFEAEE] dark:from-[#1B2026] dark:to-[#12303D] p-8 grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">
            <div className="space-y-4">
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0B4D63] dark:text-[#4BB2CC]">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isFa ? "تجربه واقعی بدون موکاپ" : "Real Execution, Zero Mockups"}</span>
              </div>
              <h2 className="text-2xl font-semibold tracking-tight">
                {isFa ? "از کاوش داده تا استقرار API، در کمتر از چند دقیقه" : "From raw CSV to live prediction API in minutes"}
              </h2>
              <p className="text-sm text-[#4F5D6B] dark:text-[#A4B2BF] leading-relaxed">
                {isFa
                  ? "هر مدل پس از آموزش با وزن‌های واقعی ذخیره می‌شود تا بتوانید از آن پیش‌بینی تکی یا دسته‌ای بگیرید، معادله ریاضی‌اش را ببینید و کد پایتون بازتولیدپذیر دریافت کنید."
                  : "Trained models persist real weights for single and batch inference, display explicit math formulations, and generate clean Scikit-Learn pipelines."}
              </p>
            </div>
            <div className="rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] bg-[#14171A] text-[#EDF1F5] p-4 font-mono text-xs space-y-2" dir="ltr">
              <div className="text-[#98A4B0]">POST /api/models/:id/predict</div>
              <pre className="text-[#8BD6E8] overflow-x-auto leading-relaxed">{`{
  "input": {
    "area_sqft": 2150,
    "bedrooms": 3,
    "neighborhood_tier": "prime"
  }
}`}</pre>
              <div className="border-t border-[#2E3640] pt-2 text-[#CBD5E1] flex items-center justify-between">
                <span>engine: ridge · leakage-safe</span>
                <span className="text-[#4BB2CC]">200 OK</span>
              </div>
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="max-w-7xl mx-auto px-5 py-16 border-t border-[#CBD3DC] dark:border-[#2E3640]">
          <PricingSection
            language={language}
            isAuthenticated={false}
            currentSubscription={null}
            onRequestAuth={() => onOpenAuth("register")}
            onSubscriptionUpdated={async () => {}}
            onNotify={onNotify}
            compact
          />
        </section>

        {/* FAQ */}
        <section id="faq" className="max-w-4xl mx-auto px-5 py-16 border-t border-[#CBD3DC] dark:border-[#2E3640] space-y-6">
          <h2 className="text-2xl font-semibold tracking-tight text-center">
            {isFa ? "سؤالات متداول" : "Frequently Asked Questions"}
          </h2>
          <div className="space-y-2.5">
            {faqs.map((item, i) => (
              <div
                key={i}
                className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setOpenFaq(openFaq === i ? null : i)}
                  className="w-full px-5 py-3.5 text-start flex items-center justify-between gap-4 text-sm font-medium"
                >
                  <span>{item.q}</span>
                  <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${openFaq === i ? "rotate-180" : ""}`} />
                </button>
                {openFaq === i && (
                  <div className="px-5 pb-4 text-xs text-[#4F5D6B] dark:text-[#A4B2BF] leading-relaxed">
                    {item.a}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-[#CBD3DC] dark:border-[#2E3640] py-8">
        <div className="max-w-7xl mx-auto px-5 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#64748B] dark:text-[#98A4B0]">
          <span>ML Studio AI — {isFa ? "پلتفرم تجاری یادگیری ماشین و هوش مصنوعی" : "Commercial ML & AI SaaS Platform"}</span>
          <span>{isFa ? "فارسی (پیش‌فرض) · English · Dual Theme" : "Persian (Default) · English · Dual Theme"}</span>
        </div>
      </footer>
    </div>
  );
};
