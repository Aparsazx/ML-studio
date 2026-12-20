import React, { useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Play } from "lucide-react";
import type { Language, NavSection, SubscriptionSummary } from "../../types.ts";
import {
  trainRLAgent,
  type RLAlgorithmId,
  type RLEnvironmentId,
  type RLTrainingResult,
} from "../../ml/rlEngine.ts";
import { ProLockCard } from "../ProLockCard.tsx";

interface RLStudioProps {
  projectId: string;
  language: Language;
  subscription: SubscriptionSummary;
  onNavigate: (section: NavSection) => void;
  onNotify: (title: string, detail: string, type?: "info" | "success" | "warning" | "error") => void;
}

export const RLStudio: React.FC<RLStudioProps> = ({
  projectId,
  language,
  subscription,
  onNavigate,
  onNotify,
}) => {
  const isFa = language === "fa";
  const [environment, setEnvironment] = useState<RLEnvironmentId>("gridworld_5x5");
  const [algorithm, setAlgorithm] = useState<RLAlgorithmId>("q_learning");
  const [episodes, setEpisodes] = useState(220);
  const [learningRate, setLearningRate] = useState(0.25);
  const [gamma, setGamma] = useState(0.92);
  const [epsilon, setEpsilon] = useState(0.25);
  const [result, setResult] = useState<RLTrainingResult | null>(null);

  if (subscription.tier !== "pro") {
    return (
      <ProLockCard
        language={language}
        titleFa="استودیو یادگیری تقویتی (Reinforcement Learning Studio)"
        titleEn="Reinforcement Learning Studio"
        descriptionFa="عامل‌های هوشمند Q-Learning، SARSA، DQN، Policy Gradient، REINFORCE، Actor-Critic، A2C و PPO را روی محیط‌های تعاملی آموزش دهید و سیاست بهینه را مشاهده کنید."
        descriptionEn="Train and evaluate Q-Learning, SARSA, DQN, Policy Gradient, REINFORCE, Actor-Critic, A2C, and PPO agents in interactive environments."
        benefitsFa={[
          "محیط‌های GridWorld 5×5 و ResourceMaze 6×6",
          "منحنی پاداش اپیزودها و میانگین متحرک",
          "نمایش گرافیکی سیاست و ارزش هر خانه",
          "ذخیره تاریخچه آزمایش‌ها در فضای کار کاربر",
        ]}
        benefitsEn={[
          "Interactive GridWorld 5×5 and ResourceMaze 6×6 environments",
          "Live episode reward curve & moving average",
          "Learned policy arrow heatmap & state values",
          "Persistent RL experiment tracking per user",
        ]}
        onUpgrade={() => onNavigate("pricing")}
      />
    );
  }

  const handleTrain = () => {
    const res = trainRLAgent({
      environment,
      algorithm,
      episodes,
      learningRate,
      gamma,
      epsilon,
      seed: 42,
    });
    setResult(res);
    fetch("/api/ml/rl/runs", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Requested-With": "MLStudioAI" },
      body: JSON.stringify({
        projectId,
        environment,
        algorithm,
        episodes,
        config: { learningRate, gamma, epsilon },
        metrics: res.metrics,
        rewards: res.episodeRewards,
        policy: res.policyGrid,
        durationMs: res.durationMs,
      }),
    }).catch(() => {});
    onNotify(
      isFa ? "آموزش عامل RL کامل شد" : "RL training complete",
      `${algorithm.toUpperCase()} · Success ${res.metrics.successRate}%`,
      "success"
    );
  };

  const arrowIcon = (dir: string) => {
    if (dir === "up") return <ArrowUp className="w-4 h-4" />;
    if (dir === "right") return <ArrowRight className="w-4 h-4" />;
    if (dir === "down") return <ArrowDown className="w-4 h-4" />;
    return <ArrowLeft className="w-4 h-4" />;
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          {isFa ? "استودیو یادگیری تقویتی (RL Studio)" : "Reinforcement Learning Studio"}
        </h1>
        <p className="text-xs text-[#4F5D6B] dark:text-[#98A4B0]">
          {isFa
            ? "آموزش واقعی عامل‌های مبتنی بر ارزش و سیاست همراه با مصورسازی سیاست بهینه · A3C/DDPG/TD3/SAC نیازمند سرویس اختیاری PyTorch هستند."
            : "Train real tabular & policy-gradient agents interactively · A3C, DDPG, TD3, and SAC require optional PyTorch service."}
        </p>
      </div>

      {/* Config */}
      <div className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-4 items-end">
        <div className="space-y-1">
          <label className="text-xs font-medium">{isFa ? "محیط" : "Environment"}</label>
          <select value={environment} onChange={(e) => setEnvironment(e.target.value as RLEnvironmentId)} className="w-full px-3 py-2 rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] bg-[#F7F9FB] dark:bg-[#14171A] text-xs">
            <option value="gridworld_5x5">GridWorld 5×5</option>
            <option value="resource_maze_6x6">Resource Maze 6×6</option>
          </select>
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium">{isFa ? "الگوریتم" : "Algorithm"}</label>
          <select value={algorithm} onChange={(e) => setAlgorithm(e.target.value as RLAlgorithmId)} className="w-full px-3 py-2 rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] bg-[#F7F9FB] dark:bg-[#14171A] text-xs">
            <option value="q_learning">Q-Learning</option>
            <option value="sarsa">SARSA</option>
            <option value="dqn">DQN (Replay Buffer)</option>
            <option value="policy_gradient">Policy Gradient</option>
            <option value="reinforce">REINFORCE</option>
            <option value="actor_critic">Actor-Critic</option>
            <option value="a2c">A2C</option>
            <option value="ppo">PPO (Clipped)</option>
          </select>
        </div>
        <div className="space-y-1">
          <label className="text-xs tabular-nums">Episodes: {episodes}</label>
          <input type="range" min={40} max={500} step={20} value={episodes} onChange={(e) => setEpisodes(Number(e.target.value))} className="w-full" />
        </div>
        <div className="space-y-1">
          <label className="text-xs tabular-nums">LR (α): {learningRate.toFixed(2)}</label>
          <input type="range" min={0.05} max={0.6} step={0.05} value={learningRate} onChange={(e) => setLearningRate(Number(e.target.value))} className="w-full" />
        </div>
        <div className="space-y-1">
          <label className="text-xs tabular-nums">Discount (γ): {gamma.toFixed(2)}</label>
          <input type="range" min={0.7} max={0.99} step={0.01} value={gamma} onChange={(e) => setGamma(Number(e.target.value))} className="w-full" />
        </div>
        <button type="button" onClick={handleTrain} className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-white text-xs font-medium">
          <Play className="w-3.5 h-3.5" />
          {isFa ? "شروع آموزش" : "Train Agent"}
        </button>
      </div>

      {result && (
        <div className="space-y-5">
          {/* Metrics */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 tabular-nums">
            <div className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-4">
              <div className="text-[11px] text-[#64748B]">{isFa ? "میانگین پاداش نهایی" : "Final Avg Reward"}</div>
              <div className="text-xl font-semibold mt-1">{result.metrics.finalAvgReward}</div>
            </div>
            <div className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-4">
              <div className="text-[11px] text-[#64748B]">{isFa ? "بهترین پاداش" : "Best Reward"}</div>
              <div className="text-xl font-semibold mt-1">{result.metrics.bestReward}</div>
            </div>
            <div className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-4">
              <div className="text-[11px] text-[#64748B]">{isFa ? "نرخ موفقیت" : "Success Rate"}</div>
              <div className="text-xl font-semibold mt-1 text-[#0B4D63] dark:text-[#4BB2CC]">{result.metrics.successRate}%</div>
            </div>
            <div className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-4">
              <div className="text-[11px] text-[#64748B]">{isFa ? "میانگین گام تا هدف" : "Avg Steps to Goal"}</div>
              <div className="text-xl font-semibold mt-1">{result.metrics.avgStepsToGoal || "—"}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Reward Curve */}
            <div className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-5 space-y-3">
              <div className="text-xs font-semibold">{isFa ? "منحنی پاداش و میانگین متحرک" : "Episode Reward & Moving Average"}</div>
              {(() => {
                const vals = result.episodeRewards.flatMap((x) => [x.reward, x.movingAvg]);
                const minV = Math.min(...vals);
                const maxV = Math.max(...vals);
                const xOf = (i: number) => 28 + (i / Math.max(1, result.episodeRewards.length - 1)) * 490;
                const yOf = (v: number) => 205 - ((v - minV) / Math.max(1e-6, maxV - minV)) * 175;
                const rawP = result.episodeRewards.map((x, i) => `${i === 0 ? "M" : "L"} ${xOf(i)} ${yOf(x.reward)}`).join(" ");
                const avgP = result.episodeRewards.map((x, i) => `${i === 0 ? "M" : "L"} ${xOf(i)} ${yOf(x.movingAvg)}`).join(" ");
                return (
                  <svg viewBox="0 0 540 230" className="w-full h-56 rounded-lg border border-[#CBD3DC] dark:border-[#2E3640] bg-[#F7F9FB] dark:bg-[#14171A]">
                    <path d={rawP} fill="none" stroke="#98A4B0" strokeOpacity={0.35} strokeWidth={1.2} />
                    <path d={avgP} fill="none" stroke="#4BB2CC" strokeWidth={2.5} />
                  </svg>
                );
              })()}
            </div>

            {/* Policy Grid */}
            <div className="rounded-xl border border-[#CBD3DC] dark:border-[#2E3640] bg-white dark:bg-[#1B2026] p-5 space-y-3">
              <div className="text-xs font-semibold">{isFa ? "نقشه سیاست بهینه یادگرفته‌شده" : "Learned Policy Grid"}</div>
              <div
                className="grid gap-1.5"
                dir="ltr"
                style={{ gridTemplateColumns: `repeat(${result.gridSize}, minmax(0, 1fr))` }}
              >
                {result.policyGrid.map((cell) => {
                  const bg =
                    cell.cellType === "wall"
                      ? "bg-[#2E3640] text-[#64748B]"
                      : cell.cellType === "trap"
                      ? "bg-red-500/20 border-red-500/40 text-red-700 dark:text-red-300"
                      : cell.cellType === "goal"
                      ? "bg-emerald-500/20 border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
                      : cell.cellType === "start"
                      ? "bg-[#0E5A72]/20 border-[#0E5A72]/50 text-[#0B4D63] dark:text-[#4BB2CC]"
                      : "bg-[#F7F9FB] dark:bg-[#14171A] border-[#CBD3DC] dark:border-[#2E3640]";
                  return (
                    <div
                      key={`${cell.row}-${cell.col}`}
                      className={`h-14 rounded-lg border flex flex-col items-center justify-center text-[10px] font-mono tabular-nums ${bg}`}
                    >
                      {cell.cellType === "wall" ? (
                        <span>WALL</span>
                      ) : cell.cellType === "trap" ? (
                        <span>TRAP</span>
                      ) : cell.cellType === "goal" ? (
                        <span>GOAL</span>
                      ) : (
                        <>
                          {arrowIcon(cell.bestAction)}
                          <span className="mt-0.5">{cell.value}</span>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
