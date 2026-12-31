"use client";

import { Lock } from "lucide-react";
import { useState, type FormEvent } from "react";
import { lux } from "@/lib/luxury-styles";
import { cn } from "@/lib/utils";

const PIN = "1117";

type Props = {
  onUnlock: () => void;
};

export function ImportPinGate({ onUnlock }: Props) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState(false);
  const [shaking, setShaking] = useState(false);

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (pin === PIN) {
      setError(false);
      onUnlock();
      return;
    }
    setError(true);
    setShaking(true);
    setPin("");
  };

  return (
    <div className="flex justify-center py-6">
      <form
        onSubmit={submit}
        onAnimationEnd={() => setShaking(false)}
        className={cn(
          "w-full max-w-sm rounded-2xl border bg-[var(--bg-card)] p-8 text-center shadow-[0_12px_40px_rgba(0,0,0,0.28)]",
          error ? "border-red-500/70" : "border-[var(--border)]",
          shaking && "hq-shake-error",
        )}
      >
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#C9A84C]/15">
          <Lock className="h-8 w-8 text-[#C9A84C]" aria-hidden />
        </div>
        <h3 className="mt-5 text-xl font-bold text-[var(--text-primary)]">Εισαγωγή επαφών</h3>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">Εισάγετε τον κωδικό πρόσβασης</p>
        <input
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          value={pin}
          onChange={(e) => {
            setPin(e.target.value.replace(/\D/g, "").slice(0, 4));
            setError(false);
          }}
          aria-label="Κωδικός πρόσβασης 4 ψηφίων"
          aria-invalid={error}
          className={cn(
            "mt-6 w-full rounded-xl border bg-[var(--input-bg)] px-4 py-3 text-center font-mono text-3xl tracking-[0.4em] text-[var(--text-input)] outline-none transition-[border-color,box-shadow] focus:border-[#C9A84C] focus:shadow-[0_0_0_2px_rgba(201,168,76,0.35)]",
            error ? "border-red-500" : "border-[var(--border)]",
          )}
        />
        {error ? <p className="mt-2 text-sm font-medium text-red-400">Λάθος κωδικός</p> : null}
        <button type="submit" className={cn(lux.btnPrimary, "mt-5 w-full")} disabled={pin.length !== 4}>
          Είσοδος
        </button>
      </form>
    </div>
  );
}
