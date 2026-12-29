import { trpc } from "@/lib/trpc";
import { useLiveCrash } from "../games/useLiveCrash";

/** Lobby strip: the shared table and the real top balances. */
export function LivePanel({ onJoin }: { onJoin: () => void }) {
  const { state } = useLiveCrash();
  const leadersQ = trpc.live.leaderboard.useQuery(undefined, { refetchInterval: 15_000 });
  return (
    <div className="space-y-3">
      <button type="button" onClick={onJoin} className="flex w-full items-center justify-between rounded-3xl border border-emerald-300/30 bg-emerald-500/10 p-4 text-left hover:bg-emerald-500/15">
        <span>
          <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-300"><span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" /> LIVE TABLE</span>
          <span className="block text-lg font-black text-white">🚀 Crash with everyone</span>
          <span className="block text-xs text-slate-400">{state ? `${state.online} connected · ${state.playerCount} in this round` : "Connecting…"}</span>
        </span>
        <span className="rounded-full bg-amber-400 px-4 py-2 text-sm font-black text-slate-950">Join</span>
      </button>
      {!!leadersQ.data?.length && (
        <div className="rounded-3xl border border-white/10 bg-white/[0.035] p-4">
          <h2 className="mb-1 text-sm font-black text-white">🏆 Top players</h2>
          <ol className="divide-y divide-white/5">
            {leadersQ.data.slice(0, 5).map((p, i) => (
              <li key={i} className="flex justify-between py-1.5 text-sm">
                <span className="text-slate-200"><b className="mr-2 text-slate-500">{i + 1}</b>{p.name}</span>
                <b className="tabular-nums text-amber-300">{p.balance.toLocaleString()}</b>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
