import { validatePaymentClientToken } from "@/lib/payment-env";

export function PaymentTestModeBanner() {
  const validation = validatePaymentClientToken();
  if (!validation.valid || validation.environment !== "sandbox") return null;

  return (
    <div className="w-full bg-orange-100 border-b border-orange-300 px-4 py-2 text-center text-xs text-orange-800">
      All payments in the preview are in test mode. Use card{" "}
      <code className="font-mono">4242 4242 4242 4242</code>, any future expiry, any CVC.
    </div>
  );
}
