"use client";

import { useState } from "react";
import { TASTE, type TasteLevel } from "@/lib/tasteExercises";

// Playable "first mini-lesson" on the public /level-test page: a couple of
// level-appropriate gap-fill exercises with instant feedback + an explanation,
// shown BEFORE the sign-up wall so the visitor feels real value first.
// Matches the landing palette (light cream), not the dark app tokens.

// Renders *italic* segments within a non-bold chunk.
function Italics({ text }: { text: string }) {
  return (
    <>
      {text.split("*").map((seg, i) => (i % 2 === 1 ? <i key={i}>{seg}</i> : <span key={i}>{seg}</span>))}
    </>
  );
}

// Renders **bold** and *italic* markup from the explanation string.
function Explain({ text }: { text: string }) {
  const parts = text.split("**");
  return (
    <>
      {parts.map((p, i) => (i % 2 === 1 ? <b key={i} className="text-[#8A3030]">{p}</b> : <Italics key={i} text={p} />))}
    </>
  );
}

export default function LevelTaste({ level, onComplete }: { level: TasteLevel; onComplete?: () => void }) {
  const items = TASTE[level] ?? TASTE.A1;
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [finished, setFinished] = useState(false);

  const item = items[idx];
  const answered = picked !== null;
  const isLast = idx === items.length - 1;

  function pick(i: number) {
    if (answered) return;
    setPicked(i);
    if (i === item.correct) setCorrectCount((c) => c + 1);
  }
  function next() {
    if (isLast) { setFinished(true); onComplete?.(); return; }
    setIdx(idx + 1);
    setPicked(null);
  }

  if (finished) {
    return (
      <div className="rounded-2xl bg-white border border-[#2e7d4f]/40 shadow-sm p-6 text-center">
        <div className="text-3xl">🎉</div>
        <div className="font-bold text-lg mt-1">Your first mini-lesson — done!</div>
        <p className="text-sm text-[#3B2922]/70 mt-1">
          {correctCount === items.length
            ? "Perfect — both right."
            : `${correctCount} of ${items.length} right — and now you know why.`}{" "}
          That instant “here’s why” is exactly how every exercise on the platform works.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-white border border-[#e3a12f]/40 shadow-sm p-5 sm:p-6">
      <div className="flex items-center justify-between text-xs font-semibold text-[#3B2922]/55 mb-3">
        <span className="uppercase tracking-wide text-[#C77D14]">🎓 Your first mini-lesson · {level}</span>
        <span>{idx + 1} / {items.length}</span>
      </div>

      <div className="text-xs uppercase tracking-wide text-[#3B2922]/45">Fill the gap</div>
      <div className="text-2xl font-extrabold mt-1 leading-snug">{item.prompt}</div>
      <div className="text-sm text-[#3B2922]/55 italic mt-1">{item.translation}</div>

      <div className="grid gap-2 mt-4">
        {item.options.map((opt, i) => {
          const isCorrect = i === item.correct;
          const isPicked = picked === i;
          let cls = "bg-[#fff8ea] border-[#e3a12f]/30 hover:border-[#8A3030]/50";
          if (answered && isCorrect) cls = "bg-[#2e7d4f]/12 border-[#2e7d4f] text-[#2e7d4f]";
          else if (answered && isPicked && !isCorrect) cls = "bg-[#8A3030]/10 border-[#8A3030]/60 text-[#8A3030]";
          else if (answered) cls = "bg-[#fff8ea] border-[#e3a12f]/20 opacity-70";
          return (
            <button key={i} onClick={() => pick(i)} disabled={answered}
              className={`text-left rounded-xl px-4 py-2.5 font-medium border-2 transition ${cls} ${answered ? "cursor-default" : ""}`}>
              <span className="inline-grid place-items-center w-6 h-6 rounded-md text-xs font-bold mr-2" style={{ background: "rgba(227,161,47,.18)" }}>{String.fromCharCode(97 + i)}</span>
              {opt}
              {answered && isCorrect && <span className="ml-2">✓</span>}
              {answered && isPicked && !isCorrect && <span className="ml-2">✗</span>}
            </button>
          );
        })}
      </div>

      {answered && (
        <div className="mt-4 rounded-xl bg-[#fff8ea] border border-[#e3a12f]/40 p-4">
          <div className="text-sm font-bold">
            {picked === item.correct ? "Richtig! ✓" : "Not quite —"}
          </div>
          <p className="text-sm text-[#3B2922]/80 mt-1 leading-relaxed"><Explain text={item.explain} /></p>
          <button onClick={next} className="w-full mt-4 rounded-xl bg-[#8A3030] text-white font-bold py-3 hover:brightness-110 transition">
            {isLast ? "Finish →" : "Next →"}
          </button>
        </div>
      )}
    </div>
  );
}
