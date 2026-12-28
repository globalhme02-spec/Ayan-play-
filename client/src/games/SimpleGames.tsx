import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ResultBanner, StakeBar } from "./shared";
import { playClick, playLose, playWin, vibrate } from "@/lib/sound";
import { motionDuration, usePublicGameSettings } from "./settings";

type Props = { balance: number; onBalance: (n: number) => void };

// ---------------- Slots ----------------
const SLOT_FACE = ["🍒", "🍋", "🔔", "⭐", "💎", "7️⃣"];
export function SlotsGame({ balance, onBalance }: Props) {
  const [stake, setStake] = useState(50);
  const [reels, setReels] = useState<string[]>(["7️⃣", "💎", "⭐"]);
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<{ label: string; payout: number; mult: number } | null>(null);
  const mut = trpc.games.slots.useMutation();
  const { animationSpeed } = usePublicGameSettings();

  const spin = async () => {
    setSpinning(true);
    setResult(null);
    const iv = setInterval(() => setReels([0, 1, 2].map(() => SLOT_FACE[Math.floor(Math.random() * SLOT_FACE.length)])), 90);
    try {
      const r = await mut.mutateAsync({ stake });
      await new Promise((res) => setTimeout(res, motionDuration(700, animationSpeed)));
      clearInterval(iv);
      for (let i = 0; i < r.reels.length; i++) {
        setReels((current) => current.map((value, index) => index === i ? r.reels[i] : value));
        if (i < r.reels.length - 1) await new Promise((res) => setTimeout(res, motionDuration(220, animationSpeed)));
      }
      setResult({ label: r.label, payout: r.payout, mult: r.multiplier });
      onBalance(r.balance);
      if (r.payout > stake) { playWin(); vibrate(150); } else if (r.payout > 0) { playClick(); } else playLose();
    } catch (e) {
      clearInterval(iv);
      toast.error(e instanceof Error ? e.message : "Spin failed");
    } finally { setSpinning(false); }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-center gap-3 rounded-3xl border border-white/10 bg-gradient-to-b from-indigo-900 to-slate-950 py-8">
        {reels.map((s, i) => (
          <div key={i} className={`flex h-24 w-20 items-center justify-center rounded-2xl border-2 bg-white text-5xl shadow-lg ${spinning ? "animate-bounce border-amber-300" : "border-white/30"}`}>{s}</div>
        ))}
      </div>
      <p className="text-center text-xs text-slate-400">Three matching symbols win big · any pair pays 1.5x · 💎💎💎 = 75x · 7️⃣7️⃣7️⃣ = 200x</p>
      {result && <ResultBanner win={result.payout > stake}>{result.payout > stake ? `🎉 ${result.label} — +${result.payout} points!` : result.payout > 0 ? `${result.label} — +${result.payout} points` : "😢 No win — spin again"}</ResultBanner>}
      <StakeBar stake={stake} setStake={setStake} balance={balance} disabled={spinning} />
      <Button onClick={spin} disabled={spinning} className="h-14 w-full rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 text-lg font-black text-slate-950 hover:brightness-110">🎰 Spin</Button>
    </div>
  );
}

// ---------------- Spin Wheel ----------------
const WHEEL = [
  { label: "0.5x", color: "#64748b" }, { label: "2x", color: "#0ea5e9" }, { label: "0x", color: "#334155" },
  { label: "5x", color: "#a855f7" }, { label: "1.5x", color: "#22c55e" }, { label: "0x", color: "#334155" },
  { label: "3x", color: "#f97316" }, { label: "10x", color: "#eab308" }, { label: "0.5x", color: "#64748b" },
  { label: "0x", color: "#334155" }, { label: "2x", color: "#0ea5e9" }, { label: "25x", color: "#ec4899" },
];
export function WheelGame({ balance, onBalance }: Props) {
  const [stake, setStake] = useState(50);
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<{ label: string; payout: number } | null>(null);
  const mut = trpc.games.wheel.useMutation();
  const { animationSpeed } = usePublicGameSettings();

  const spin = async () => {
    setSpinning(true);
    setResult(null);
    try {
      const r = await mut.mutateAsync({ stake });
      const segAngle = 360 / WHEEL.length;
      const target = 360 * 6 + (360 - (r.index * segAngle + segAngle / 2));
      setRotation((prev) => Math.ceil(prev / 360) * 360 + target);
      await new Promise((res) => setTimeout(res, motionDuration(3200, animationSpeed)));
      setResult({ label: r.label, payout: r.payout });
      onBalance(r.balance);
      if (r.payout > stake) { playWin(); vibrate(150); } else if (r.payout > 0) playClick(); else playLose();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Spin failed"); }
    finally { setSpinning(false); }
  };

  return (
    <div className="space-y-3">
      <div className="relative mx-auto h-64 w-64">
        <div className="absolute left-1/2 top-0 z-10 -translate-x-1/2 text-2xl">▼</div>
        <div className="h-full w-full rounded-full border-8 border-amber-400/70 shadow-2xl transition-transform ease-out"
          style={{
            transitionDuration: `${motionDuration(3000, animationSpeed)}ms`,
            transform: `rotate(${rotation}deg)`,
            background: `conic-gradient(${WHEEL.map((w, i) => `${w.color} ${i * 30}deg ${(i + 1) * 30}deg`).join(",")})`,
          }}>
          {WHEEL.map((w, i) => (
            <div key={i} className="absolute left-1/2 top-1/2 text-xs font-black text-white" style={{ transform: `rotate(${i * 30 + 15}deg) translateY(-104px) rotate(${-i * 30 - 15}deg) translate(-50%,-50%)` }}>{w.label}</div>
          ))}
        </div>
        <div className="absolute left-1/2 top-1/2 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-4 border-amber-300 bg-slate-900 text-xl font-black text-amber-300">AP</div>
      </div>
      {result && <ResultBanner win={result.payout > stake}>{result.payout > stake ? `🎡 ${result.label} — +${result.payout} points!` : result.payout > 0 ? `${result.label} — +${result.payout} points returned` : "😢 0x — spin again"}</ResultBanner>}
      <StakeBar stake={stake} setStake={setStake} balance={balance} disabled={spinning} />
      <Button onClick={spin} disabled={spinning} className="h-14 w-full rounded-2xl bg-gradient-to-r from-pink-500 to-amber-400 text-lg font-black text-white hover:brightness-110">🎡 Spin the wheel</Button>
    </div>
  );
}

// ---------------- Reaction Arcade ----------------
type RPhase = "idle" | "waiting" | "ready" | "done" | "early";
export function ReactionGame({ balance, onBalance }: Props) {
  const [stake, setStake] = useState(50);
  const [phase, setPhase] = useState<RPhase>("idle");
  const [result, setResult] = useState<{ ms: number; payout: number; mult: number } | null>(null);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startMut = trpc.games.reactionStart.useMutation();
  const tapMut = trpc.games.reactionTap.useMutation();
  const { animationSpeed } = usePublicGameSettings();

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const begin = async () => {
    setPhase("waiting");
    setChallengeId(null);
    setResult(null);
    const sentAt = performance.now();
    try {
      const challenge = await startMut.mutateAsync({ stake });
      setChallengeId(challenge.challengeId);
      const roundTripMs = performance.now() - sentAt;
      const remainingWait = Math.max(0, challenge.waitMs - roundTripMs / 2);
      timer.current = setTimeout(() => setPhase((current) => current === "waiting" ? "ready" : current), remainingWait);
    } catch (e) {
      setPhase("idle");
      toast.error(e instanceof Error ? e.message : "Could not start challenge");
    }
  };

  const tap = async () => {
    if ((phase !== "waiting" && phase !== "ready") || !challengeId) return;
    const wasEarly = phase === "waiting";
    if (timer.current) clearTimeout(timer.current);
    setPhase(wasEarly ? "early" : "done");
    try {
      const r = await tapMut.mutateAsync({ challengeId });
      setChallengeId(null);
      if (r.early) { setPhase("early"); return; }
      setResult({ ms: r.ms, payout: r.payout, mult: r.multiplier });
      onBalance(r.balance);
      if (r.payout > stake) { playWin(); vibrate(120); } else playClick();
    } catch (e) { setChallengeId(null); toast.error(e instanceof Error ? e.message : "Action failed"); }
  };

  const bg = phase === "waiting" ? "bg-rose-600" : phase === "ready" ? "bg-emerald-500" : "bg-slate-800";
  const label = phase === "idle" ? "⚡ Start\nTap as soon as it turns green!" : phase === "waiting" ? "🔴 Wait...\nDon’t tap too early!" : phase === "ready" ? "🟢 TAP NOW!" : phase === "early" ? "😬 Too early!\nTry again" : "⚡ Play again";

  return (
    <div className="space-y-3">
      <button type="button" onClick={() => (phase === "ready" || phase === "waiting" ? tap() : begin())}
        disabled={startMut.isPending || tapMut.isPending}
        style={{ transitionDuration: `${motionDuration(180, animationSpeed)}ms` }}
        className={`flex h-52 w-full flex-col items-center justify-center whitespace-pre-line rounded-3xl border border-white/10 text-center text-2xl font-black text-white transition-colors disabled:opacity-80 ${bg}`}>
        {label}
        {phase === "done" && result && <span className="mt-2 text-lg font-bold">{result.ms}ms — {result.mult}x</span>}
      </button>
      {result && <ResultBanner win={result.payout > stake}>⚡ Reaction time: {result.ms}ms — {result.payout > stake ? `won ${result.payout} points!` : `${result.payout} points returned`}</ResultBanner>}
      <p className="text-center text-xs text-slate-400" aria-live="polite">{phase === "early" ? "False start — wait for green, then try again." : phase === "ready" ? "Go! Tap the panel now." : "≤180ms = 5x · ≤250ms = 3x · ≤350ms = 2x · ≤500ms = 1.5x"}</p>
      <StakeBar stake={stake} setStake={setStake} balance={balance} disabled={phase === "waiting" || phase === "ready"} />
    </div>
  );
}
