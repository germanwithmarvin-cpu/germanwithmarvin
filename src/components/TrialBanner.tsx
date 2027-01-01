"use client";

import { useEffect, useState } from "react";
import { getAccess, isCodeRedeemer } from "@/lib/access";
import { checkoutUrl, discountCheckoutUrl, priceLabel, discountPriceLabel, hasDiscountLink } from "@/lib/config";
import { createClient } from "@/lib/supabase/client";
import { useLang, tr } from "@/lib/i18n";

// Schmales, stehendes Countdown-Banner oben während eines laufenden Trials.
// Dringlichkeit eskaliert: ruhig (Gold) bei >=3 Tagen, Warnung bei 2 Tagen,
// dringend (rot, mit Reststunden) am letzten Tag. Führt zum Checkout.
// Preis: $29 (Self-Service-Trial) bzw. $19 nur für Code-Nutzer (Preply/Skool).
type State = { days: number; hours: number; href: string; price: string };

export default function TrialBanner() {
  const { lang } = useLang();
  const [s, setS] = useState<State | null>(null);

  useEffect(() => {
    (async () => {
      const a = await getAccess();
      if (a.tier !== "full" || !a.trialExpiresAt) return;
      const ms = new Date(a.trialExpiresAt).getTime() - Date.now();
      if (ms <= 0) return;
      const days = Math.ceil(ms / 86_400_000);
      const hours = Math.ceil(ms / 3_600_000);
      const { data: { user } } = await createClient().auth.getUser();
      const redeemer = hasDiscountLink() && (await isCodeRedeemer());
      const price = redeemer ? discountPriceLabel() : priceLabel();
      const href = redeemer ? discountCheckoutUrl(user?.email ?? undefined) : checkoutUrl(user?.email ?? undefined);
      setS({ days, hours, href, price });
    })();
  }, []);

  if (!s) return null;
  const { days, hours, href, price } = s;

  const tier: "calm" | "warn" | "urgent" = days >= 3 ? "calm" : days === 2 ? "warn" : "urgent";
  const accent = tier === "urgent" ? "var(--red-accent)" : "var(--gold)";
  const accentText = tier === "urgent" ? "var(--red-accent)" : "var(--gold-bright)";
  const fillPct = tier === "warn" ? 26 : tier === "urgent" ? 16 : 18;
  const borderPct = tier === "warn" ? 55 : tier === "urgent" ? 48 : 40;

  const main = () => {
    if (tier === "urgent") {
      const when = hours > 1
        ? tr(lang, `ends in ${hours}h`, `endet in ${hours} Std`)
        : tr(lang, "ends soon", "endet gleich");
      return (
        <>
          ⏳ <b style={{ color: accentText }}>{tr(lang, "Last day!", "Letzter Tag!")}</b>{" "}
          {tr(lang, `Your free trial ${when}.`, `Dein Gratis-Test ${when}.`)}
        </>
      );
    }
    if (tier === "warn") {
      return (
        <>
          ⏳ {tr(lang, "Only", "Nur noch")}{" "}
          <b style={{ color: accentText }}>{tr(lang, `${days} days`, `${days} Tage`)}</b>{" "}
          {tr(lang, "of free trial left.", "Gratis-Test übrig.")}
        </>
      );
    }
    return (
      <>
        🎁 {tr(lang, "Free trial", "Gratis-Test")} —{" "}
        <b style={{ color: accentText }}>{tr(lang, `${days} days left`, `noch ${days} Tage`)}</b>.
      </>
    );
  };

  const cta = tier === "urgent"
    ? tr(lang, `Secure it now for ${price}/mo`, `Jetzt sichern für ${price}/Mon`)
    : tr(lang, `Keep your access for ${price}/mo`, `Behalte deinen Zugang für ${price}/Mon`);

  return (
    <div className="w-full flex justify-center px-4 pt-3">
      <p
        className="text-sm text-center rounded-full px-5 py-1.5"
        style={{
          color: "var(--cream)",
          background: `color-mix(in srgb, ${accent} ${fillPct}%, transparent)`,
          border: `1px solid color-mix(in srgb, ${accent} ${borderPct}%, transparent)`,
        }}
      >
        {main()}{" "}
        <a href={href} className="underline underline-offset-2 hover:opacity-90 font-semibold" style={{ color: accentText }}>
          {cta} →
        </a>
      </p>
    </div>
  );
}
