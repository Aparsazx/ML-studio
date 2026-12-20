export type RLAlgorithmId =
  | "q_learning"
  | "sarsa"
  | "dqn"
  | "policy_gradient"
  | "reinforce"
  | "actor_critic"
  | "a2c"
  | "ppo";

export type RLEnvironmentId = "gridworld_5x5" | "resource_maze_6x6";

export interface RLTrainingConfig {
  environment: RLEnvironmentId;
  algorithm: RLAlgorithmId;
  episodes: number;
  learningRate: number;
  gamma: number;
  epsilon: number;
  seed?: number;
}

export interface RLPolicyCell {
  row: number;
  col: number;
  cellType: "empty" | "wall" | "trap" | "goal" | "start";
  bestAction: "up" | "right" | "down" | "left";
  value: number;
}

export interface RLTrainingResult {
  environment: RLEnvironmentId;
  algorithm: RLAlgorithmId;
  episodes: number;
  durationMs: number;
  episodeRewards: { episode: number; reward: number; movingAvg: number }[];
  metrics: {
    finalAvgReward: number;
    bestReward: number;
    successRate: number;
    avgStepsToGoal: number;
  };
  gridSize: number;
  policyGrid: RLPolicyCell[];
}

const ACTIONS = [
  { name: "up" as const, dr: -1, dc: 0 },
  { name: "right" as const, dr: 0, dc: 1 },
  { name: "down" as const, dr: 1, dc: 0 },
  { name: "left" as const, dr: 0, dc: -1 },
];

function createEnv(envId: RLEnvironmentId) {
  const size = envId === "resource_maze_6x6" ? 6 : 5;
  const walls = new Set(envId === "resource_maze_6x6" ? ["1,1", "2,3", "3,3", "4,1"] : ["1,1", "2,2"]);
  const traps = new Set(envId === "resource_maze_6x6" ? ["1,4", "4,3"] : ["1,3", "3,1"]);
  const start = { r: 0, c: 0 };
  const goal = { r: size - 1, c: size - 1 };

  const cellType = (r: number, c: number): RLPolicyCell["cellType"] => {
    if (r === start.r && c === start.c) return "start";
    if (r === goal.r && c === goal.c) return "goal";
    if (walls.has(`${r},${c}`)) return "wall";
    if (traps.has(`${r},${c}`)) return "trap";
    return "empty";
  };

  const step = (r: number, c: number, actionIdx: number) => {
    const a = ACTIONS[actionIdx];
    const nr = Math.max(0, Math.min(size - 1, r + a.dr));
    const nc = Math.max(0, Math.min(size - 1, c + a.dc));
    if (walls.has(`${nr},${nc}`)) {
      return { r, c, reward: -0.6, done: false };
    }
    if (traps.has(`${nr},${nc}`)) {
      return { r: nr, c: nc, reward: -10, done: true };
    }
    if (nr === goal.r && nc === goal.c) {
      return { r: nr, c: nc, reward: 20, done: true };
    }
    return { r: nr, c: nc, reward: -0.25, done: false };
  };

  return { size, start, goal, cellType, step };
}

function createPrng(seed = 42) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function softmax(vec: number[]): number[] {
  const m = Math.max(...vec);
  const ex = vec.map((v) => Math.exp(Math.max(-15, Math.min(15, v - m))));
  const sum = ex.reduce((a, b) => a + b, 0) || 1;
  return ex.map((e) => e / sum);
}

export function trainRLAgent(config: RLTrainingConfig): RLTrainingResult {
  const startMs = performance.now();
  const env = createEnv(config.environment);
  const rng = createPrng(config.seed ?? 42);
  const nStates = env.size * env.size;
  const sIdx = (r: number, c: number) => r * env.size + c;
  const lr = Math.max(0.01, Math.min(0.8, config.learningRate || 0.2));
  const gamma = Math.max(0.5, Math.min(0.99, config.gamma || 0.92));
  const episodes = Math.max(20, Math.min(800, Math.round(config.episodes || 200)));

  const Q: number[][] = Array.from({ length: nStates }, () => new Array(4).fill(0));
  const logits: number[][] = Array.from({ length: nStates }, () => new Array(4).fill(0));
  const V: number[] = new Array(nStates).fill(0);
  const replay: { s: number; a: number; r: number; ns: number; done: boolean }[] = [];

  const isPolicyMethod = ["policy_gradient", "reinforce", "actor_critic", "a2c", "ppo"].includes(config.algorithm);

  const chooseAction = (state: number, eps: number): number => {
    if (isPolicyMethod) {
      const probs = softmax(logits[state]);
      let u = rng();
      for (let a = 0; a < 4; a++) {
        u -= probs[a];
        if (u <= 0) return a;
      }
      return 3;
    }
    if (rng() < eps) return Math.floor(rng() * 4);
    const vals = Q[state];
    return vals.indexOf(Math.max(...vals));
  };

  const rewards: number[] = [];
  let successes = 0;
  let totalGoalSteps = 0;

  for (let ep = 0; ep < episodes; ep++) {
    const eps = Math.max(0.03, (config.epsilon || 0.25) * (1 - ep / episodes));
    let r = env.start.r;
    let c = env.start.c;
    let epReward = 0;
    const trajectory: { s: number; a: number; reward: number }[] = [];
    let action = chooseAction(sIdx(r, c), eps);

    for (let step = 0; step < 50; step++) {
      const s = sIdx(r, c);
      if (config.algorithm !== "sarsa") action = chooseAction(s, eps);
      const next = env.step(r, c, action);
      const ns = sIdx(next.r, next.c);
      epReward += next.reward;
      trajectory.push({ s, a: action, reward: next.reward });

      if (config.algorithm === "q_learning") {
        const bestNext = next.done ? 0 : Math.max(...Q[ns]);
        Q[s][action] += lr * (next.reward + gamma * bestNext - Q[s][action]);
      } else if (config.algorithm === "sarsa") {
        const nextAction = chooseAction(ns, eps);
        const nextQ = next.done ? 0 : Q[ns][nextAction];
        Q[s][action] += lr * (next.reward + gamma * nextQ - Q[s][action]);
        action = nextAction;
      } else if (config.algorithm === "dqn") {
        replay.push({ s, a: action, r: next.reward, ns, done: next.done });
        if (replay.length > 600) replay.shift();
        const mini = Math.min(replay.length, 8);
        for (let m = 0; m < mini; m++) {
          const item = replay[Math.floor(rng() * replay.length)];
          const target = item.r + (item.done ? 0 : gamma * Math.max(...Q[item.ns]));
          Q[item.s][item.a] += lr * 0.5 * (target - Q[item.s][item.a]);
        }
      } else if (config.algorithm === "actor_critic" || config.algorithm === "a2c" || config.algorithm === "ppo") {
        const tdTarget = next.reward + (next.done ? 0 : gamma * V[ns]);
        const adv = tdTarget - V[s];
        V[s] += lr * adv;
        const probs = softmax(logits[s]);
        const clipAdv = config.algorithm === "ppo" ? Math.max(-2.5, Math.min(2.5, adv)) : adv;
        for (let a = 0; a < 4; a++) {
          const grad = (a === action ? 1 : 0) - probs[a];
          logits[s][a] += lr * 0.35 * clipAdv * grad;
        }
        Q[s][action] = V[s] + clipAdv * 0.2;
      }

      r = next.r;
      c = next.c;
      if (next.done) {
        if (r === env.goal.r && c === env.goal.c) {
          successes++;
          totalGoalSteps += step + 1;
        }
        break;
      }
    }

    if (config.algorithm === "policy_gradient" || config.algorithm === "reinforce") {
      let G = 0;
      const returns = new Array(trajectory.length).fill(0);
      for (let t = trajectory.length - 1; t >= 0; t--) {
        G = trajectory[t].reward + gamma * G;
        returns[t] = G;
      }
      const meanG = returns.reduce((a, b) => a + b, 0) / Math.max(1, returns.length);
      for (let t = 0; t < trajectory.length; t++) {
        const { s, a } = trajectory[t];
        const probs = softmax(logits[s]);
        const adv = returns[t] - meanG;
        for (let act = 0; act < 4; act++) {
          logits[s][act] += lr * 0.15 * adv * ((act === a ? 1 : 0) - probs[act]);
        }
        Q[s][a] += lr * 0.1 * (returns[t] - Q[s][a]);
      }
    }

    rewards.push(epReward);
  }

  const episodeRewards = rewards.map((rew, idx) => {
    const startW = Math.max(0, idx - 9);
    const slice = rewards.slice(startW, idx + 1);
    const avg = slice.reduce((a, b) => a + b, 0) / slice.length;
    return {
      episode: idx + 1,
      reward: Number(rew.toFixed(2)),
      movingAvg: Number(avg.toFixed(2)),
    };
  });

  const policyGrid: RLPolicyCell[] = [];
  for (let r = 0; r < env.size; r++) {
    for (let c = 0; c < env.size; c++) {
      const s = sIdx(r, c);
      const scores = isPolicyMethod ? logits[s] : Q[s];
      const bestIdx = scores.indexOf(Math.max(...scores));
      const val = isPolicyMethod ? (config.algorithm === "policy_gradient" || config.algorithm === "reinforce" ? Math.max(...Q[s]) : V[s]) : Math.max(...Q[s]);
      policyGrid.push({
        row: r,
        col: c,
        cellType: env.cellType(r, c),
        bestAction: ACTIONS[bestIdx].name,
        value: Number(val.toFixed(2)),
      });
    }
  }

  const tail = rewards.slice(-Math.min(30, rewards.length));
  return {
    environment: config.environment,
    algorithm: config.algorithm,
    episodes,
    durationMs: Math.max(1, Math.round(performance.now() - startMs)),
    episodeRewards,
    metrics: {
      finalAvgReward: Number((tail.reduce((a, b) => a + b, 0) / Math.max(1, tail.length)).toFixed(2)),
      bestReward: Number(Math.max(...rewards).toFixed(2)),
      successRate: Number(((successes / episodes) * 100).toFixed(1)),
      avgStepsToGoal: successes > 0 ? Number((totalGoalSteps / successes).toFixed(1)) : 0,
    },
    gridSize: env.size,
    policyGrid,
  };
}
