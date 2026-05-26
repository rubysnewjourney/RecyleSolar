import { loadStripe, type Stripe } from "@stripe/stripe-js";
import { validatePaymentClientToken } from "@/lib/payment-env";

type StripeEnv = "sandbox" | "live";

const clientTokenValidation = validatePaymentClientToken();
const environment: StripeEnv = clientTokenValidation.valid
  ? clientTokenValidation.environment
  : "sandbox";

let stripePromise: Promise<Stripe | null> | null = null;

export function getStripe(): Promise<Stripe | null> {
  if (!stripePromise) {
    if (!clientTokenValidation.valid) return Promise.resolve(null);
    stripePromise = loadStripe(clientTokenValidation.token);
  }
  return stripePromise;
}

export function getStripeEnvironment(): StripeEnv {
  return environment;
}
