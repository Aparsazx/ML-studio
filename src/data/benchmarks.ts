import { parseCsvOrTxt, type ParsedDatasetResult } from "../ml/importer.ts";

export interface BenchmarkDatasetInfo {
  id: string;
  title: string;
  task: "classification" | "regression" | "clustering";
  description: string;
  rows: number;
  cols: number;
  load: () => ParsedDatasetResult;
}

function buildIrisCsv(): string {
  const header = "sepal_length,sepal_width,petal_length,petal_width,species";
  const specs = [
    { name: "setosa", sl: 5.0, sw: 3.4, pl: 1.5, pw: 0.25 },
    { name: "versicolor", sl: 5.9, sw: 2.8, pl: 4.3, pw: 1.3 },
    { name: "virginica", sl: 6.6, sw: 3.0, pl: 5.5, pw: 2.0 },
  ];
  const lines = [header];
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296 - 0.5;
  };
  for (let i = 0; i < 150; i++) {
    const s = specs[i % 3];
    const sl = (s.sl + rand() * 0.7).toFixed(2);
    const sw = (s.sw + rand() * 0.5).toFixed(2);
    const pl = (s.pl + rand() * 0.7).toFixed(2);
    const pw = Math.max(0.1, s.pw + rand() * 0.35).toFixed(2);
    lines.push(`${sl},${sw},${pl},${pw},${s.name}`);
  }
  return lines.join("\n");
}

function buildHousingCsv(): string {
  const header = "area_sqft,bedrooms,bathrooms,age_years,distance_city_km,neighborhood_tier,price_usd";
  const tiers = ["standard", "suburban", "prime"];
  const lines = [header];
  let seed = 109;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (let i = 0; i < 180; i++) {
    const tierIdx = i % 3;
    const tier = tiers[tierIdx];
    const area = Math.round(900 + rand() * 2400);
    const beds = Math.max(1, Math.min(6, Math.round(area / 550 + (rand() - 0.5))));
    const baths = Math.max(1, Math.round(beds * 0.75));
    const age = Math.round(rand() * 45);
    const dist = Number((1.5 + rand() * 24).toFixed(1));
    const tierBonus = tierIdx * 65000;
    const noise = (rand() - 0.5) * 28000;
    const price = Math.round(75000 + area * 145 + beds * 14000 - age * 1100 - dist * 2900 + tierBonus + noise);
    // Include realistic occasional missing values for Data Cleaning demonstrations
    const ageCell = i % 29 === 0 ? "" : String(age);
    lines.push(`${area},${beds},${baths},${ageCell},${dist},${tier},${price}`);
  }
  return lines.join("\n");
}

function buildChurnCsv(): string {
  const header = "tenure_months,monthly_charge,support_tickets,contract_type,autopay,churned";
  const contracts = ["month_to_month", "one_year", "two_year"];
  const lines = [header];
  let seed = 777;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (let i = 0; i < 180; i++) {
    const contract = contracts[Math.floor(rand() * 3)];
    const tenure = Math.round(1 + rand() * 68);
    const charge = Number((28 + rand() * 88).toFixed(2));
    const tickets = Math.floor(rand() * 6);
    const autopay = rand() > 0.45 ? "yes" : "no";
    const riskScore =
      (contract === "month_to_month" ? 1.4 : contract === "one_year" ? 0.3 : -0.8) +
      (charge > 78 ? 0.8 : -0.2) +
      tickets * 0.42 -
      tenure * 0.032 +
      (autopay === "no" ? 0.45 : -0.3) +
      (rand() - 0.5) * 0.8;
    const churned = riskScore > 0.75 ? "Yes" : "No";
    lines.push(`${tenure},${charge},${tickets},${contract},${autopay},${churned}`);
  }
  return lines.join("\n");
}

function buildSegmentsCsv(): string {
  const header = "annual_income_k,spending_score,visits_per_month,avg_basket_usd";
  const centers = [
    { inc: 28, sp: 24, vis: 3, bask: 42 },
    { inc: 30, sp: 78, vis: 9, bask: 88 },
    { inc: 62, sp: 52, vis: 6, bask: 68 },
    { inc: 94, sp: 22, vis: 3, bask: 55 },
    { inc: 96, sp: 84, vis: 11, bask: 145 },
  ];
  const lines = [header];
  let seed = 313;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296 - 0.5;
  };
  for (let i = 0; i < 150; i++) {
    const c = centers[i % centers.length];
    const inc = Math.max(15, Math.round(c.inc + rand() * 14));
    const sp = Math.max(1, Math.min(99, Math.round(c.sp + rand() * 16)));
    const vis = Math.max(1, Math.round(c.vis + rand() * 3));
    const bask = Math.max(15, Math.round(c.bask + rand() * 24));
    lines.push(`${inc},${sp},${vis},${bask}`);
  }
  return lines.join("\n");
}

export const BENCHMARK_DATASETS: BenchmarkDatasetInfo[] = [
  {
    id: "iris_botanical",
    title: "Iris Botanical Measurements",
    task: "classification",
    description: "Classic 3-class floral classification dataset with sepal and petal measurements.",
    rows: 150,
    cols: 5,
    load: () => parseCsvOrTxt(buildIrisCsv(), "iris_botanical.csv"),
  },
  {
    id: "housing_valuation",
    title: "Residential Housing Valuation",
    task: "regression",
    description: "House prices with square footage, age (including missing values for cleaning practice), and neighborhood tier.",
    rows: 180,
    cols: 7,
    load: () => parseCsvOrTxt(buildHousingCsv(), "housing_valuation.csv"),
  },
  {
    id: "telecom_churn",
    title: "Telecom Customer Churn",
    task: "classification",
    description: "Binary customer retention dataset with tenure, monthly charges, support tickets, and contract type.",
    rows: 180,
    cols: 6,
    load: () => parseCsvOrTxt(buildChurnCsv(), "telecom_churn.csv"),
  },
  {
    id: "customer_segments",
    title: "Retail Customer Segments",
    task: "clustering",
    description: "Unlabeled behavioral purchasing dataset ideal for K-Means, DBSCAN, and Agglomerative clustering.",
    rows: 150,
    cols: 4,
    load: () => parseCsvOrTxt(buildSegmentsCsv(), "customer_segments.csv"),
  },
];
