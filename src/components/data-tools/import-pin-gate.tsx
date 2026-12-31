"use client";

import { Lock } from "lucide-react";
import { useState, type FormEvent } from "react";
import { lux } from "@/lib/luxury-styles";
import { cn } from "@/lib/utils";

const IMPORT_PIN = "1117";

type Props = {
  onUnlock: () => void;
};

export function ImportPinGate({ onUnlock }: Props) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState(false);
  const [shaking, setShaking] = useState(false);

  const handleSubmit = (event?: FormEvent) => {
    event?.preventDefault();
    if (pin === IMPORT_PIN) {
      setError(false);
      onUnlock();
      return;
    }
    setError(true);
    setShaking(true);
    window.setTimeout(() => setShaking(false), 500);
    setPin("");
  };

  return (
    <div className="flex flex-col items-center justify-center py-20">
      <form
        onSubmit={handleSubmit}
        className={cn(
          "flex w-full max-w-sm flex-col items-center gap-4 rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-8 shadow-lg",
          shaking && "animate-shake",
        )}
      >
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#C9A84C]/10">
          <Lock className="h-7 w-7 text-[#C9A84C]" aria-hidden />
        </div>
        <h3 className="text-lg font-semibold text-[var(--text-primary)]">Εισαγωγή επαφών</h3>
        <p className="text-sm text-[var(--text-secondary)]">Εισάγετε τον κωδικό πρόσβασης</p>
        <input
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          value={pin}
          autoFocus
          placeholder="····"
          onChange={(e) => {
            setPin(e.target.value.replace(/\D/g, "").slice(0, 4));
            setError(false);
          }}
          aria-label="Κωδικός πρόσβασης 4 ψηφίων"
          aria-invalid={error}
          className={cn(
            "w-32 rounded-xl border bg-[var(--input-bg)] px-3 py-3 text-center text-2xl tracking-[0.5em] text-[var(--text-input)] outline-none",
            error ? "border-red-500" : "border-[var(--border)] focus:border-[#C9A84C]",
          )}
        />
        {error ? <p className="text-sm text-red-500">Λάθος κωδικός</p> : null}
        <button type="submit" className={cn(lux.btnGold, "w-full")}>
          Είσοδος
        </button>
      </form>
    </div>
  );
}
