import { validatePaymentClientToken } from "@/lib/payment-env";

export function PaymentEnvValidator() {
  const validation = validatePaymentClientToken();
  if (validation.valid) return null;

  return (
    <div className="w-full border-b border-destructive bg-destructive/10 px-4 py-3 text-center text-sm text-destructive">
      <p className="font-semibold">Payments are not configured</p>
      <p className="mt-1">{validation.message}</p>
      <p className="mt-1 text-xs opacity-90">
        Complete the live payments setup or keep the test publishable token available, then
        republish the project.
      </p>
    </div>
  );
}
