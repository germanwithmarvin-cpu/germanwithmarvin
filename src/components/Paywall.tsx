"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { checkoutUrl, discountCheckoutUrl, priceLabel, discountPriceLabel, hasDiscountLink, TAX_NOTE, SITE } from "@/lib/config";
import { createClient } from "@/lib/supabase/client";
import { getAccess, isCodeRedeemer } from "@/lib/access";
import { appendRef } from "@/lib/referral";
import { useLang, tr } from "@/lib/i18n";

// Wird angezeigt, wenn ein Inhalt ohne Vollzugang geöffnet wird.
// Zugang: entweder Abo (Stripe) oder Freischaltcode (Preply / Skool).
export default function Paywall({ title }: { title?: string }) {
  const { lang } = useLang();
  const [email, setEmail] = useState<string | undefined>();
  const [trialEnded, setTrialEnded] = useState(false);
  const [redeemer, setRedeemer] = useState(false);

  useEffect(() => {
    createClient().auth.getUser().then(({ data: { user } }) => {
      setEmail(user?.email ?? undefined);
    });
    getAccess().then((a) => setTrialEnded(Boolean(a.trialExpiresAt) && new Date(a.trialExpiresAt!).getTime() < Date.now()));
    isCodeRedeemer().then(setRedeemer);
  }, []);

  // Nur Code-Nutzer (Preply/Skool) bekommen den $19-Rabatt; Self-Service-Trial-
  // Nutzer sehen den vollen Preis. (Rabatt nur, wenn der Link hinterlegt ist.)
  const useDiscount = trialEnded && hasDiscountLink() && redeemer;
  const payHref = appendRef(useDiscount ? discountCheckoutUrl(email) : checkoutUrl(email));
  const payLabel = useDiscount ? discountPriceLabel() : priceLabel();

  return (
    <div className="card p-8 max-w-lg mx-auto text-center mt-10">
      <div className="text-5xl">{trialEnded ? "⏳" : "🔓"}</div>
      <h2 className="text-2xl font-bold mt-3">{trialEnded ? tr(lang, "Your free trial has ended", "Dein Gratis-Test ist abgelaufen") : (title ?? tr(lang, "Unlock full access", "Vollen Zugang freischalten"))}</h2>
      <p className="text-cream-dim mt-2">
        {trialEnded
          ? (useDiscount
              ? <>{tr(lang, "Keep everything going at your reduced ", "Behalte alles — zu deinem reduzierten ")}<span className="text-cream">{tr(lang, "member price", "Mitgliederpreis")}</span>.</>
              : <>{tr(lang, "Keep everything going with ", "Mach weiter mit ")}<span className="text-cream">All-Access</span>{tr(lang, ". Have a discount code? Enter it at checkout for your reduced price.", ". Du hast einen Rabattcode? Gib ihn an der Kasse ein für deinen reduzierten Preis.")}</>)
          : <>{tr(lang, "Get ", "Hol dir ")}<span className="text-cream">German Simplified — All-Access</span>{tr(lang, ": every video lesson, interactive exercise, the full flashcard trainer and reading stories.", ": jede Videolektion, interaktive Übung, den vollen Karten-Trainer und Lesegeschichten.")}</>}
      </p>
      <ul className="text-sm text-cream-dim space-y-1.5 mt-5 text-left max-w-xs mx-auto">
        <li>✓ {tr(lang, "All levels A1–B2 (videos + flashcards)", "Alle Level A1–B2 (Videos + Karten)")}</li>
        <li>✓ {tr(lang, "Interactive exercises after every lesson", "Interaktive Übungen nach jeder Lektion")}</li>
        <li>✓ {tr(lang, "Reading stories, statistics & progress", "Lesegeschichten, Statistiken & Fortschritt")}</li>
      </ul>

      <a href={payHref} className="btn-gold px-6 py-3 mt-6 inline-block">
        {tr(lang, "Get full access", "Vollen Zugang holen")} — {payLabel}/{tr(lang, "month", "Monat")}
      </a>
      <p className="text-xs text-cream-dim mt-2">
        {TAX_NOTE} · {tr(lang, "cancel anytime", "jederzeit kündbar")}{useDiscount ? "" : tr(lang, " · got a discount code? Enter it at checkout", " · Rabattcode? Gib ihn an der Kasse ein")}.
      </p>

      <div className="mt-5 pt-4 border-t border-gold/15">
        <p className="text-sm text-cream-dim">{tr(lang, "Have a code?", "Du hast einen Code?")}</p>
        <Link href="/redeem" className="btn-outline px-4 py-2 text-sm mt-2 inline-block">{tr(lang, "I have a code", "Ich habe einen Code")}</Link>
      </div>

      <p className="text-xs text-cream-dim mt-5">
        {tr(lang, "Already paid but still locked out? Make sure you signed up with the email you paid with, or email ", "Schon bezahlt, aber kein Zugang? Stell sicher, dass du dich mit der E-Mail registriert hast, mit der du bezahlt hast, oder schreib an ")}
        <a href={`mailto:${SITE.contactEmail}`} className="text-gold-bright underline underline-offset-4">{SITE.contactEmail}</a>.
      </p>
    </div>
  );
}
