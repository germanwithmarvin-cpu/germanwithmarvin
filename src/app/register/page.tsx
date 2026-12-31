"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Logo from "@/components/Logo";
import GoogleSignInButton from "@/components/GoogleSignInButton";
import { createClient } from "@/lib/supabase/client";
import { getAttribution } from "@/lib/attribution";
import { trackSignupConversion } from "@/lib/track";
import { PENDING_LEVEL_KEY, CEFR_ORDER } from "@/lib/level";

export default function RegisterPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [marketing, setMarketing] = useState(false);
  // ?intent=lesson: eigener Funnel für Privatunterricht (statt Kurs-Trial).
  const [isLesson, setIsLesson] = useState(false);
  // ?t=2: Lehrer, der nach der Registrierung auf /booking vorgewählt wird (z. B. von /ha).
  const [teacherParam, setTeacherParam] = useState("");
  // Im öffentlichen /level-test ermitteltes CEFR-Level (via localStorage).
  const [pendingLevel, setPendingLevel] = useState("");

  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search);
      setIsLesson(q.get("intent") === "lesson");
      const t = q.get("t") ?? "";
      if (/^\d+$/.test(t)) setTeacherParam(t);
      const lvl = window.localStorage.getItem(PENDING_LEVEL_KEY) ?? "";
      if ((CEFR_ORDER as string[]).includes(lvl)) setPendingLevel(lvl);
    } catch { /* egal */ }
  }, []);

  const nextPath = isLesson ? (teacherParam ? `/booking?teacher=${teacherParam}` : "/booking") : "/dashboard";

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    const supabase = createClient();
    const src = getAttribution();
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        // Ziel des Bestätigungslinks in der E-Mail (verifiziert die Adresse).
        emailRedirectTo: `${window.location.origin}/auth/confirm?next=${encodeURIComponent(nextPath)}`,
        data: {
          full_name: fullName,
          marketing_consent: marketing,
          // Herkunft für die spätere Auswertung (siehe handle_new_user()).
          utm_source: src.utm_source,
          utm_medium: src.utm_medium,
          utm_campaign: src.utm_campaign,
          gclid: src.gclid,
          referrer: src.referrer,
          ref: src.ref,
          // Level aus dem Einstufungstest vor dem Signup -> kanonische Quelle
          // für den Heute-Plan (user_metadata.cefr_level). Leer = nicht gesetzt.
          ...(pendingLevel ? { cefr_level: pendingLevel } : {}),
        },
      },
    });
    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }
    // Supabase-Anti-Enumeration: existiert die E-Mail schon, kommt KEIN Fehler,
    // aber data.user.identities ist leer und es wird KEINE Bestaetigungsmail
    // verschickt. Sonst zeigt die Seite faelschlich "confirmation sent".
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      setError("This email is already registered. Try signing in, or reset your password.");
      setLoading(false);
      return;
    }
    // Registrierung erfolgreich = Google-Ads-Conversion (respektiert Consent Mode).
    trackSignupConversion(email);
    // Pending-Level ist jetzt im Konto (user_metadata) – lokale Kopie aufräumen.
    try { window.localStorage.removeItem(PENDING_LEVEL_KEY); } catch { /* egal */ }
    // Zugang wird über die bezahlte E-Mail bzw. einen Code abgeleitet (my_access()).
    if (data.session) {
      router.push(nextPath);
      router.refresh();
      return;
    }
    setInfo(isLesson
      ? `We sent a confirmation link to ${email}. Click it to activate your account, then book your lesson.`
      : `We sent a confirmation link to ${email}. Click it to activate your account and start your free trial.`);
    setLoading(false);
  }

  return (
    <div className="flex-1 flex flex-col">
      <header className="px-6 py-4 max-w-6xl mx-auto w-full">
        <Logo />
      </header>
      <main className="flex-1 grid place-items-center px-6 py-10">
        <div className="card p-8 w-full max-w-sm">
          <h1 className="text-2xl font-bold text-center">
            {isLesson ? "Create your free account & book your lesson" : "Start your 5-day free trial"}
          </h1>

          {/* Highlight — je nach Absicht */}
          {isLesson ? (
            <div className="mt-4 rounded-xl border-2 border-gold/50 bg-gold/10 p-4 text-center">
              <div className="text-2xl">🗓️</div>
              <p className="text-sm text-cream mt-1">
                <span className="text-gold-bright font-bold">Create a free account — no subscription required.</span>
              </p>
              <p className="text-xs text-cream-dim mt-1">Then pick your teacher and a time, and book your 1-on-1 lesson.</p>
            </div>
          ) : (
            <div className="mt-4 rounded-xl border-2 border-gold/50 bg-gold/10 p-4 text-center">
              <div className="text-2xl">🎁</div>
              <p className="text-sm text-cream mt-1">
                <span className="text-gold-bright font-bold">Full access, free for 5 days.</span> No credit card needed.
              </p>
              <p className="text-xs text-cream-dim mt-1">Videos, flashcard trainer, the vocab game & stories — everything.</p>
            </div>
          )}

          <div className="mt-5">
            <GoogleSignInButton nextPath={nextPath} />
          </div>

          <form className="space-y-4" onSubmit={handleRegister}>
            <div>
              <label className="block text-sm mb-1 text-cream-dim">Name</label>
              <input value={fullName} onChange={(e) => setFullName(e.target.value)} type="text" required placeholder="Your name" className="w-full rounded-lg bg-bordeaux-deep/60 border border-gold/25 px-3 py-2 outline-none focus:border-gold" />
            </div>
            <div>
              <label className="block text-sm mb-1 text-cream-dim">Email</label>
              <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required placeholder="you@example.com" className="w-full rounded-lg bg-bordeaux-deep/60 border border-gold/25 px-3 py-2 outline-none focus:border-gold" />
            </div>
            <div>
              <label className="block text-sm mb-1 text-cream-dim">Password</label>
              <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" required minLength={6} placeholder="At least 6 characters" className="w-full rounded-lg bg-bordeaux-deep/60 border border-gold/25 px-3 py-2 outline-none focus:border-gold" />
            </div>

            <label className="flex items-start gap-2 text-xs text-cream-dim cursor-pointer">
              <input type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} className="mt-0.5 accent-[color:var(--gold)]" />
              <span>Yes — send me a free A1 story 📖, my 5-day learning plan &amp; German tips. Unsubscribe anytime.</span>
            </label>

            {error && <p className="text-sm text-red-700 bg-red-accent/15 rounded-lg p-3">{error}</p>}
            {info && <p className="text-sm text-cream bg-green-accent/20 rounded-lg p-3">{info}</p>}

            <button type="submit" disabled={loading} className="btn-gold w-full py-2.5 disabled:opacity-50">
              {loading ? "Creating…" : isLesson ? "Create my free account" : "Start my free trial"}
            </button>
          </form>

          <p className="text-sm text-cream-dim text-center mt-5">
            Already have an account?{" "}
            <Link href="/login" className="text-gold-bright underline underline-offset-4">Sign in</Link>
          </p>
          <p className="text-xs text-cream-dim text-center mt-4">
            By creating an account you agree to our{" "}
            <Link href="/agb" className="underline underline-offset-4">terms</Link> and{" "}
            <Link href="/datenschutz" className="underline underline-offset-4">privacy policy</Link>.
          </p>
        </div>
      </main>
    </div>
  );
}
