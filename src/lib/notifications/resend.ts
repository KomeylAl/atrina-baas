/**
 * Resend transactional email adapter.
 *
 * Uses the Resend HTTP API directly so no extra dependency is required.
 * Configuration:
 *   RESEND_API_KEY      — Resend API key (required for real delivery)
 *   RESEND_FROM_EMAIL   — verified sender address (default: baas-password@atrinadev.com)
 */

const RESEND_API_URL = "https://api.resend.com/emails";

export const DEFAULT_RESEND_FROM = "baas-password@atrinadev.com";

export type SendEmailInput = {
  to: string;
  subject: string;
  text: string;
  html?: string;
};

export type SendEmailResult = {
  ok: boolean;
  providerMessageId?: string;
  errorMessage?: string;
};

export function isResendConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

export function resendFromAddress(): string {
  return process.env.RESEND_FROM_EMAIL?.trim() || DEFAULT_RESEND_FROM;
}

export async function sendEmailViaResend(input: SendEmailInput): Promise<SendEmailResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return { ok: false, errorMessage: "RESEND_API_KEY is not configured" };
  }

  try {
    const response = await fetch(RESEND_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: resendFromAddress(),
        to: [input.to],
        subject: input.subject,
        text: input.text,
        ...(input.html ? { html: input.html } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });

    let body: Record<string, unknown> = {};
    try {
      const parsed = (await response.json()) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        body = parsed as Record<string, unknown>;
      }
    } catch {
      // keep empty body
    }

    if (!response.ok) {
      const message =
        typeof body.message === "string"
          ? body.message
          : typeof body.error === "string"
            ? body.error
            : `Resend HTTP ${response.status}`;
      return { ok: false, errorMessage: message };
    }

    return {
      ok: true,
      providerMessageId: typeof body.id === "string" ? body.id : undefined,
    };
  } catch (error) {
    return {
      ok: false,
      errorMessage:
        error instanceof Error && error.name === "TimeoutError"
          ? "Resend request timed out"
          : error instanceof Error
            ? error.message
            : "Resend request failed",
    };
  }
}
