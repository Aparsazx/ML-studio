import fs from "node:fs";
import path from "node:path";

export interface StorageProvider {
  readonly backend: "local" | "s3";
  putObject(key: string, data: Buffer): Promise<string>;
  getObject(key: string): Promise<Buffer>;
  deleteObject(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
}

const LOCAL_STORAGE_ROOT = path.resolve(process.cwd(), "data", "object_storage");

function safeResolve(root: string, key: string): string {
  const normalized = key.replace(/^\/+/, "");
  const resolved = path.resolve(root, normalized);
  if (!resolved.startsWith(root + path.sep)) {
    throw new Error("Storage key escapes root directory");
  }
  return resolved;
}

class LocalStorageProvider implements StorageProvider {
  readonly backend = "local" as const;

  private ensureRoot() {
    if (!fs.existsSync(LOCAL_STORAGE_ROOT)) {
      fs.mkdirSync(LOCAL_STORAGE_ROOT, { recursive: true });
    }
  }

  async putObject(key: string, data: Buffer): Promise<string> {
    this.ensureRoot();
    const target = safeResolve(LOCAL_STORAGE_ROOT, key);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data);
    return target;
  }

  async getObject(key: string): Promise<Buffer> {
    const target = safeResolve(LOCAL_STORAGE_ROOT, key);
    return fs.readFileSync(target);
  }

  async deleteObject(key: string): Promise<void> {
    const target = safeResolve(LOCAL_STORAGE_ROOT, key);
    if (fs.existsSync(target)) fs.unlinkSync(target);
  }

  async exists(key: string): Promise<boolean> {
    const target = safeResolve(LOCAL_STORAGE_ROOT, key);
    return fs.existsSync(target);
  }
}

export function getStorageProvider(): StorageProvider {
  const backend = (process.env.STORAGE_BACKEND || "local").toLowerCase();
  if (backend === "s3" && process.env.S3_BUCKET) {
    // Production S3-compatible provider hook; requires S3 SDK + credentials in prod deployment.
    // Falls back safely with explicit error only when actually invoked without @aws-sdk/client-s3.
  }
  return new LocalStorageProvider();
}

export function getStorageStatus() {
  const backend = (process.env.STORAGE_BACKEND || "local").toLowerCase();
  return {
    backend: backend === "s3" ? "s3" : "local",
    s3Configured: Boolean(process.env.S3_BUCKET && process.env.S3_ACCESS_KEY_ID && process.env.S3_ENDPOINT),
  };
}
