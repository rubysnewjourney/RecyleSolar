const rawClientToken = import.meta.env.VITE_PAYMENTS_CLIENT_TOKEN as string | undefined;

type PaymentClientTokenValidation =
  | { valid: true; token: string; environment: "sandbox" | "live" }
  | { valid: false; message: string };

export function validatePaymentClientToken(): PaymentClientTokenValidation {
  const token = rawClientToken?.trim();

  if (!token) {
    return {
      valid: false,
      message:
        "VITE_PAYMENTS_CLIENT_TOKEN is missing. Checkout cannot load until payments are configured and the site is republished.",
    };
  }

  if (!token.startsWith("pk_test_") && !token.startsWith("pk_live_")) {
    return {
      valid: false,
      message:
        "VITE_PAYMENTS_CLIENT_TOKEN has an invalid format. It must start with pk_test_ or pk_live_.",
    };
  }

  if (token.length < 20) {
    return {
      valid: false,
      message:
        "VITE_PAYMENTS_CLIENT_TOKEN looks incomplete. Add the full publishable payment token and republish.",
    };
  }

  return {
    valid: true,
    token,
    environment: token.startsWith("pk_test_") ? "sandbox" : "live",
  };
}
