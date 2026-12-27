"use client";
import { useFormStatus } from "react-dom";

/** Эки жолу басылып, төлөм же заказ кайталанбасын: жөнөтүлүп жатканда өчүк турат. */
export default function SubmitButton({ children, plain }: { children: React.ReactNode; plain?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button disabled={pending}
      className={`min-h-11 rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50 ${plain ? "border bg-white hover:bg-slate-50" : "bg-emerald-700 text-white hover:bg-emerald-800"}`}>
      {children}
    </button>
  );
}
