import { EmbeddedCheckoutProvider, EmbeddedCheckout } from "@stripe/react-stripe-js";
import { validatePaymentClientToken } from "@/lib/payment-env";
import { getStripe, getStripeEnvironment } from "@/lib/stripe";
import { createCheckoutSession } from "@/lib/payments.functions";

interface Props {
  orderId: string;
  returnUrl: string;
}

export function StripeEmbeddedCheckoutPanel({ orderId, returnUrl }: Props) {
  const tokenValidation = validatePaymentClientToken();

  if (!tokenValidation.valid) {
    return (
      <div className="rounded-md border border-destructive bg-destructive/10 p-4 text-sm text-destructive">
        <p className="font-semibold">Checkout is unavailable</p>
        <p className="mt-1">{tokenValidation.message}</p>
      </div>
    );
  }

  const fetchClientSecret = async (): Promise<string> => {
    const { client_secret } = await createCheckoutSession({
      data: {
        order_id: orderId,
        return_url: returnUrl,
        environment: getStripeEnvironment(),
      },
    });
    return client_secret;
  };

  return (
    <div id="checkout" className="rounded-xl overflow-hidden border border-border bg-card">
      <EmbeddedCheckoutProvider stripe={getStripe()} options={{ fetchClientSecret }}>
        <EmbeddedCheckout />
      </EmbeddedCheckoutProvider>
    </div>
  );
}
