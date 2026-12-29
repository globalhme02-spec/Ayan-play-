import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { playLose, playWin, vibrate } from "@/lib/sound";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { StakeBar } from "./shared";
import { useLiveCrash } from "./useLiveCrash";

type Props = { balance: number; onBalance: (n: number) => void };

/** Same curve as the server's crashMultiplierAt. */
const multiplierAt = (ms: number) => Math.max(1, Math.floor(Math.pow(1.06, (Math.max(0, ms) / 1000) * 2.2) * 100) / 100);

export function LiveCrashGame({ balance, onBalance }: Props) {
  const [stake, setStake] = useState(50);
  const { state, offset } = useLiveCrash();
  const meQ = trpc.live.me.useQuery();
  const betMut = trpc.live.bet.useMutation();
  const cashMut = trpc.live.cashout.useMutation();
  const [, setFrame] = useState(0);
  const lastLost = useRef(0);

  useEffect(() => {
    let raf = 0;
    const loop = () => { setFrame((n) => n + 1); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const mine = state?.bets.find((b) => b.userId === meQ.data?.userId);
  // Outside the top 50 the list omits us, so remember the round we joined.
  const [joined, setJoined] = useState<{ round: number; stake: number; cashed: boolean } | null>(null);
  const inRound = !!state && (joined?.round === state.roundNo || !!mine);
  const cashed = !!mine?.cashedAt || (joined?.round === state?.roundNo && !!joined?.cashed);

  useEffect(() => {
    if (state?.phase === "crashed" && inRound && !cashed && lastLost.current !== state.roundNo) {
      lastLost.current = state.roundNo;
      playLose();
      vibrate(60);
    }
  }, [state?.phase, state?.roundNo, inRound, cashed]);

  if (!state) return <p className="py-12 text-center text-sm text-slate-400">Connecting to the live table…</p>;

  const now = Date.now() + offset;
  const mult = state.phase === "running" ? multiplierAt(now - state.startedAt) : state.crashPoint ?? 1;
  const countdown = Math.max(0, Math.ceil((state.phaseEndsAt - now) / 1000));

  const bet = async () => {
    try {
      const r = await betMut.mutateAsync({ stake });
      setJoined({ round: state.roundNo, stake, cashed: false });
      onBalance(r.balance);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not join"); }
  };
  const cashout = async () => {
    try {
      const r = await cashMut.mutateAsync();
      setJoined((j) => (j ? { ...j, cashed: true } : j));
      onBalance(r.balance);
      playWin();
      vibrate(120);
      toast.success(`Cashed out at ${r.multiplier.toFixed(2)}x: +${r.payout} points`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Cash out failed"); }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" /> Live · {state.online} connected</span>
        <span>Round #{state.roundNo}</span>
      </div>
      <div className="flex gap-1.5 overflow-x-auto" aria-label="Recent crash points">
        {state.recent.map((p, i) => (
          <span key={i} className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${p >= 2 ? "bg-emerald-400/15 text-emerald-300" : "bg-rose-400/15 text-rose-300"}`}>{p.toFixed(2)}x</span>
        ))}
      </div>
      <div className="flex h-44 flex-col items-center justify-center rounded-3xl border border-white/10 bg-gradient-to-b from-slate-800 to-slate-950">
        <div className={`text-5xl font-black tabular-nums ${state.phase === "crashed" ? "text-rose-400" : "text-amber-300"}`}>
          {state.phase === "betting" ? `${countdown}s` : `${mult.toFixed(2)}x`}
        </div>
        <p className="mt-1 text-sm text-slate-400">
          {state.phase === "betting" && "Next launch — join now"}
          {state.phase === "running" && "🚀 Flying"}
          {state.phase === "crashed" && "Crashed"}
        </p>
      </div>
      <StakeBar stake={stake} setStake={setStake} balance={balance} disabled={inRound && state.phase !== "crashed"} />
      {state.phase === "running" && inRound && !cashed ? (
        <Button onClick={cashout} disabled={cashMut.isPending} className="h-14 w-full rounded-2xl bg-emerald-500 text-lg font-black text-white hover:bg-emerald-400">Cash out {mult.toFixed(2)}x</Button>
      ) : (
        <Button onClick={bet} disabled={state.phase !== "betting" || inRound || betMut.isPending} className="h-14 w-full rounded-2xl bg-amber-400 text-lg font-black text-slate-950 hover:bg-amber-300">
          {inRound && state.phase === "betting" ? "You're in" : state.phase === "betting" ? "Join round" : "Wait for next round"}
        </Button>
      )}
      <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
        <h2 className="mb-1 text-sm font-black">Players this round ({state.playerCount})</h2>
        {!state.bets.length && <p className="py-2 text-xs text-slate-400">No one has joined yet.</p>}
        <ul className="divide-y divide-white/5">
          {state.bets.map((b) => (
            <li key={b.userId} className="flex justify-between py-2 text-sm">
              <span className={b.userId === meQ.data?.userId ? "font-black text-amber-300" : "text-slate-200"}>{b.name}</span>
              <span className="tabular-nums text-slate-400">
                {b.stake}
                {b.cashedAt ? <b className="ml-2 text-emerald-300">{b.cashedAt.toFixed(2)}x · +{b.payout}</b> : state.phase === "crashed" ? <b className="ml-2 text-rose-300">lost</b> : null}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
