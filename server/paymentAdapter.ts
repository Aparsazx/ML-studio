import crypto from "node:crypto";

export interface PaymentCreateInput {
  transactionId: string;
  amountToman: number; // Always integer Toman inside the app
  description: string;
  callbackUrl: string;
  userEmail: string;
}

export interface PaymentCreateResult {
  gateway: string;
  sandbox: boolean;
  authority: string;
  redirectUrl: string;
}

export interface PaymentVerifyInput {
  authority: string;
  amountToman: number;
  sandboxResult?: "success" | "failed" | "canceled";
}

export interface PaymentVerifyResult {
  verified: boolean;
  refId: string;
  status: "succeeded" | "failed" | "canceled";
  failureReason?: string;
}

export interface PaymentRefundResult {
  refunded: boolean;
  refundRef?: string;
  message: string;
}

export interface PaymentGatewayAdapter {
  readonly name: string;
  readonly isSandbox: boolean;
  createPayment(input: PaymentCreateInput): Promise<PaymentCreateResult>;
  verifyPayment(input: PaymentVerifyInput): Promise<PaymentVerifyResult>;
  refundPayment(authority: string, amountToman: number): Promise<PaymentRefundResult>;
}

/**
 * Built-in Sandbox adapter for local development & automated tests.
 * Never claims to process real bank funds.
 */
class SandboxPaymentAdapter implements PaymentGatewayAdapter {
  readonly name = "sandbox";
  readonly isSandbox = true;

  async createPayment(input: PaymentCreateInput): Promise<PaymentCreateResult> {
    const authority = `SBX_${crypto.randomBytes(8).toString("hex").toUpperCase()}`;
    const sep = input.callbackUrl.includes("?") ? "&" : "?";
    const redirectUrl = `${input.callbackUrl}${sep}sandbox=1&authority=${encodeURIComponent(authority)}&tx=${encodeURIComponent(input.transactionId)}`;
    return {
      gateway: this.name,
      sandbox: true,
      authority,
      redirectUrl,
    };
  }

  async verifyPayment(input: PaymentVerifyInput): Promise<PaymentVerifyResult> {
    if (!input.authority.startsWith("SBX_")) {
      return {
        verified: false,
        refId: "",
        status: "failed",
        failureReason: "Invalid sandbox authority token.",
      };
    }
    if (input.sandboxResult === "canceled") {
      return { verified: false, refId: "", status: "canceled", failureReason: "Payment canceled by user in sandbox." };
    }
    if (input.sandboxResult === "failed") {
      return { verified: false, refId: "", status: "failed", failureReason: "Simulated bank decline in sandbox." };
    }
    const refId = `SBXREF-${crypto.createHash("sha256").update(input.authority).digest("hex").slice(0, 10).toUpperCase()}`;
    return { verified: true, refId, status: "succeeded" };
  }

  async refundPayment(authority: string, _amountToman: number): Promise<PaymentRefundResult> {
    return {
      refunded: true,
      refundRef: `SBXRFD-${authority.slice(-6)}`,
      message: "Sandbox refund recorded successfully.",
    };
  }
}

/**
 * Zarinpal Payment Gateway Adapter (v4 REST API).
 * Converts Toman -> Rial (* 10) STRICTLY ONCE inside this adapter.
 */
class ZarinpalPaymentAdapter implements PaymentGatewayAdapter {
  readonly name = "zarinpal";
  readonly isSandbox: boolean;
  private readonly merchantId: string;
  private readonly baseUrl: string;
  private readonly startPayUrl: string;

  constructor(merchantId: string, sandbox: boolean) {
    this.merchantId = merchantId;
    this.isSandbox = sandbox;
    this.baseUrl = sandbox ? "https://sandbox.zarinpal.com/pg/v4/payment" : "https://api.zarinpal.com/pg/v4/payment";
    this.startPayUrl = sandbox ? "https://sandbox.zarinpal.com/pg/StartPay" : "https://www.zarinpal.com/pg/StartPay";
  }

  async createPayment(input: PaymentCreateInput): Promise<PaymentCreateResult> {
    const amountRial = Math.round(input.amountToman) * 10; // Single authoritative Toman -> Rial conversion
    const response = await fetch(`${this.baseUrl}/request.json`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        merchant_id: this.merchantId,
        amount: amountRial,
        currency: "IRR",
        description: input.description,
        callback_url: input.callbackUrl,
        metadata: { email: input.userEmail, order_id: input.transactionId },
      }),
    });
    const data = (await response.json()) as { data?: { code?: number; authority?: string }; errors?: { message?: string } };
    const code = data.data?.code;
    const authority = data.data?.authority;
    if (!response.ok || (code !== 100 && code !== 101) || !authority) {
      throw new Error(data.errors?.message || `Zarinpal request failed (code ${String(code ?? response.status)})`);
    }
    return {
      gateway: this.name,
      sandbox: this.isSandbox,
      authority,
      redirectUrl: `${this.startPayUrl}/${authority}`,
    };
  }

  async verifyPayment(input: PaymentVerifyInput): Promise<PaymentVerifyResult> {
    const amountRial = Math.round(input.amountToman) * 10;
    const response = await fetch(`${this.baseUrl}/verify.json`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        merchant_id: this.merchantId,
        amount: amountRial,
        authority: input.authority,
      }),
    });
    const data = (await response.json()) as { data?: { code?: number; ref_id?: number | string }; errors?: { message?: string } };
    const code = data.data?.code;
    if (response.ok && (code === 100 || code === 101)) {
      return {
        verified: true,
        refId: String(data.data?.ref_id ?? ""),
        status: "succeeded",
      };
    }
    return {
      verified: false,
      refId: "",
      status: "failed",
      failureReason: data.errors?.message || `Verification declined (code ${String(code ?? response.status)})`,
    };
  }

  async refundPayment(_authority: string, _amountToman: number): Promise<PaymentRefundResult> {
    return {
      refunded: false,
      message: "Manual settlement required via Zarinpal merchant dashboard for live transactions.",
    };
  }
}

export function getPaymentGatewayAdapter(): PaymentGatewayAdapter {
  const provider = (process.env.PAYMENT_PROVIDER || "sandbox").toLowerCase().trim();
  const sandboxEnv = (process.env.PAYMENT_SANDBOX || "true").toLowerCase().trim();
  const isSandbox = sandboxEnv !== "false" && sandboxEnv !== "0";
  const merchantId = process.env.ZARINPAL_MERCHANT_ID?.trim() || "";

  if (provider === "zarinpal") {
    if (!merchantId) {
      // Never fake a live gateway when credentials are missing
      throw new Error("PAYMENT_PROVIDER=zarinpal requires ZARINPAL_MERCHANT_ID in server environment.");
    }
    return new ZarinpalPaymentAdapter(merchantId, isSandbox);
  }

  return new SandboxPaymentAdapter();
}

export function getPaymentGatewayStatus() {
  const provider = (process.env.PAYMENT_PROVIDER || "sandbox").toLowerCase().trim();
  const sandboxEnv = (process.env.PAYMENT_SANDBOX || "true").toLowerCase().trim();
  const isSandbox = sandboxEnv !== "false" && sandboxEnv !== "0";
  const hasZarinpalKey = Boolean(process.env.ZARINPAL_MERCHANT_ID?.trim());

  return {
    provider,
    sandboxMode: provider === "sandbox" ? true : isSandbox,
    liveConfigured: provider === "zarinpal" && hasZarinpalKey && !isSandbox,
    requiresCredentials: provider === "zarinpal" && !hasZarinpalKey,
  };
}
