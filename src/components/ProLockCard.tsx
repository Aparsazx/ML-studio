import React from "react";
import { ArrowUpRight, Check, Lock } from "lucide-react";
import type { Language } from "../types.ts";

interface ProLockCardProps {
  titleFa: string;
  titleEn: string;
  descriptionFa: string;
  descriptionEn: string;
  benefitsFa: string[];
  benefitsEn: string[];
  language: Language;
  onUpgrade: () => void;
}

export const ProLockCard: React.FC<ProLockCardProps> = ({
  titleFa,
  titleEn,
  descriptionFa,
  descriptionEn,
  benefitsFa,
  benefitsEn,
  language,
  onUpgrade,
}) => {
  const isFa = language === "fa";
  const benefits = isFa ? benefitsFa : benefitsEn;

  return (
    <div className="max-w-3xl mx-auto my-8 rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-8">
      <div className="flex flex-col sm:flex-row sm:items-start gap-5">
        <div className="w-12 h-12 shrink-0 rounded-lg bg-[#0E5A72]/12 dark:bg-[#4BB2CC]/15 border border-[#0E5A72]/25 dark:border-[#4BB2CC]/30 flex items-center justify-center text-[#0B4D63] dark:text-[#4BB2CC]">
          <Lock className="w-5 h-5" />
        </div>
        <div className="space-y-4 flex-1">
          <div className="space-y-1.5">
            <div className="text-xs font-medium tracking-wider uppercase text-[#0B4D63] dark:text-[#4BB2CC]">
              {isFa ? "ویژگی نسخه پرو · Pro Plan" : "Pro Plan Feature"}
            </div>
            <h2 className="text-xl font-semibold text-[#161C22] dark:text-[#EDF1F5]">
              {isFa ? titleFa : titleEn}
            </h2>
            <p className="text-sm text-[#4F5D6B] dark:text-[#A4B2BF] leading-relaxed">
              {isFa ? descriptionFa : descriptionEn}
            </p>
          </div>

          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            {benefits.map((b, i) => (
              <li key={i} className="flex items-start gap-2 text-xs text-[#313C47] dark:text-[#CBD5E1]">
                <Check className="w-4 h-4 shrink-0 text-[#0E5A72] dark:text-[#4BB2CC] mt-0.5" />
                <span>{b}</span>
              </li>
            ))}
          </ul>

          <div className="pt-3 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onUpgrade}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-white text-xs font-medium transition-colors"
            >
              <span>{isFa ? "مشاهده پلن‌ها و ارتقا به پرو" : "View Plans & Upgrade to Pro"}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
            <span className="text-xs text-[#64748B] dark:text-[#98A4B0] tabular-nums">
              {isFa ? "شروع از ۲۰۰,۰۰۰ تومان / ماه" : "Starting at 200,000 Toman / month"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
