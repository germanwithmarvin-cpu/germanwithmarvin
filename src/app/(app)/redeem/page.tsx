"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { redeemCode } from "@/lib/codes";
import { useLang, tr } from "@/lib/i18n";

export default function RedeemPage() {
  const router = useRouter();
  const { lang } = useLang();
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim()) return;
    setLoading(true);
    setError(null);
    setOk(null);
    const res = await redeemCode(code.trim());
    setLoading(false);
    if (!res.ok) {
      setError(res.error ?? tr(lang, "This code could not be redeemed.", "Dieser Code konnte nicht eingelöst werden."));
      return;
    }
    setOk(res.scope === "vocab"
      ? tr(lang, "Vocabulary trainer unlocked!", "Vokabeltrainer freigeschaltet!")
      : tr(lang, "Full access unlocked!", "Vollzugang freigeschaltet!"));
    setTimeout(() => {
      router.push("/dashboard");
      router.refresh();
    }, 1200);
  }

  return (
    <div className="max-w-md mx-auto mt-6">
      <h1 className="text-2xl font-bold">{tr(lang, "Redeem your access code", "Zugangscode einlösen")}</h1>
      <p className="text-cream-dim mt-2 text-sm">
        {tr(lang, "Have a code? Enter it here to unlock your access.", "Du hast einen Code? Gib ihn hier ein, um deinen Zugang freizuschalten.")}
      </p>

      <form onSubmit={submit} className="card p-6 mt-6 space-y-4">
        <div>
          <label className="block text-sm mb-1 text-cream-dim">{tr(lang, "Access code", "Zugangscode")}</label>
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="XXXX-XXXX"
            className="w-full rounded-lg bg-bordeaux-deep/60 border border-gold/25 px-3 py-2 outline-none focus:border-gold tracking-widest text-center text-lg"
            autoFocus
          />
        </div>

        {error && <p className="text-sm text-red-700 bg-red-accent/15 rounded-lg p-3">{error}</p>}
        {ok && <p className="text-sm text-cream bg-green-accent/20 rounded-lg p-3">✓ {ok} {tr(lang, "Redirecting…", "Weiterleitung…")}</p>}

        <button type="submit" disabled={loading || !!ok} className="btn-gold w-full py-2.5 disabled:opacity-50">
          {loading ? tr(lang, "Checking…", "Prüfe…") : tr(lang, "Redeem code", "Code einlösen")}
        </button>
      </form>
    </div>
  );
}
