export interface PythonCapabilitiesResult {
  reachable: boolean;
  packages: Record<string, boolean>;
  device?: string;
  torchVersion?: string;
}

const DEFAULT_PACKAGES: Record<string, boolean> = {
  xgboost: false,
  lightgbm: false,
  catboost: false,
  hdbscan: false,
  umap: false,
  prophet: false,
  statsmodels: false,
  torch: false,
  sklearn: false,
};

export function getPythonServiceHeaders(): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const token = process.env.PYTHON_INTERNAL_TOKEN?.trim();
  if (token) {
    headers["X-Internal-Token"] = token;
  }
  return headers;
}

export async function runPythonOptionalCheck(): Promise<PythonCapabilitiesResult> {
  const baseUrl = (process.env.PYTHON_SERVICE_URL || "http://127.0.0.1:8090").replace(/\/$/, "");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1800);
  try {
    const r = await fetch(`${baseUrl}/capabilities`, {
      method: "GET",
      headers: getPythonServiceHeaders(),
      signal: controller.signal,
    });
    if (!r.ok) {
      return { reachable: false, packages: { ...DEFAULT_PACKAGES } };
    }
    const data = (await r.json()) as {
      packages?: Record<string, boolean>;
      device?: string;
      torchVersion?: string;
    };
    return {
      reachable: true,
      packages: { ...DEFAULT_PACKAGES, ...(data.packages ?? {}) },
      device: data.device,
      torchVersion: data.torchVersion,
    };
  } catch {
    return { reachable: false, packages: { ...DEFAULT_PACKAGES } };
  } finally {
    clearTimeout(timeout);
  }
}
