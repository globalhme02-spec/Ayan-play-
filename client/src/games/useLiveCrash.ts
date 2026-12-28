import { useEffect, useState } from "react";

export type LiveCrashState = {
  phase: "betting" | "running" | "crashed";
  roundNo: number;
  phaseEndsAt: number;
  startedAt: number;
  serverNow: number;
  crashPoint: number | null;
  recent: number[];
  online: number;
  playerCount: number;
  bets: { userId: number; name: string; stake: number; cashedAt: number | null; payout: number }[];
};

/** Subscribes to the shared Crash table. EventSource reconnects on its own. */
export function useLiveCrash() {
  const [data, setData] = useState<{ state: LiveCrashState; offset: number } | null>(null);
  useEffect(() => {
    const source = new EventSource("/api/live/crash");
    source.onmessage = (event) => {
      const state = JSON.parse(event.data) as LiveCrashState;
      setData({ state, offset: state.serverNow - Date.now() });
    };
    return () => source.close();
  }, []);
  return { state: data?.state ?? null, offset: data?.offset ?? 0 };
}
