import type { Express, Response } from "express";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { users, wallets } from "../../drizzle/schema";
import { getDb } from "../db";
import { protectedProcedure, publicProcedure, router } from "../_core/trpc";
import { crashMultiplierAt, crashPoint } from "../games/engine";
import { creditPayout, debitStake, getBalance, recordRound } from "../games/service";
import { DEFAULT_ARCADE_SETTINGS, getArcadeSettings, scaleGrossPayout, type ArcadeSettings } from "../games/settings";

/**
 * One Crash round shared by every connected player.
 * State lives in this process, so the service must run as a single replica.
 */
const BETTING_MS = 7_000;
const CRASHED_MS = 4_000;
const TICK_MS = 100;
const BROADCAST_MS = 300;
const VISIBLE_BETS = 50;

type Bet = { userId: number; name: string; stake: number; cashedAt: number | null; payout: number };
type Phase = "betting" | "running" | "crashed";

let phase: Phase = "betting";
let roundNo = 1;
let phaseEndsAt = Date.now() + BETTING_MS;
let startedAt = 0;
let point = 1;
let settings: ArcadeSettings = DEFAULT_ARCADE_SETTINGS;
const bets = new Map<number, Bet>();
const pendingDebits = new Set<Promise<unknown>>();
let recent: number[] = [];

const clients = new Set<Response>();
let dirty = false;

function snapshot() {
  const all = Array.from(bets.values()).sort((a, b) => b.stake - a.stake);
  return {
    phase, roundNo, phaseEndsAt, startedAt, serverNow: Date.now(),
    // The crash point is secret until the round is over.
    crashPoint: phase === "crashed" ? point : null,
    recent,
    online: clients.size,
    playerCount: all.length,
    bets: all.slice(0, VISIBLE_BETS).map(({ userId, name, stake, cashedAt, payout }) => ({ userId, name, stake, cashedAt, payout })),
  };
}

function broadcast() {
  dirty = false;
  if (!clients.size) return;
  const frame = `data: ${JSON.stringify(snapshot())}\n\n`;
  clients.forEach((res) => res.write(frame));
}

async function tick() {
  const now = Date.now();
  if (phase === "betting" && now >= phaseEndsAt) {
    phase = "running";
    startedAt = now;
    point = crashPoint();
    broadcast();
  } else if (phase === "running" && crashMultiplierAt(now - startedAt) >= point) {
    phase = "crashed";
    phaseEndsAt = now + CRASHED_MS;
    recent = [point, ...recent].slice(0, 12);
    broadcast();
    const lost = Array.from(bets.values()).filter((b) => b.cashedAt === null);
    await Promise.allSettled(Array.from(pendingDebits));
    await Promise.allSettled(lost.filter((b) => bets.get(b.userId) === b).map((b) =>
      recordRound(b.userId, "crash", b.stake, 0, `Live round #${roundNo} crashed at ${point.toFixed(2)}x`)));
  } else if (phase === "crashed" && now >= phaseEndsAt) {
    settings = await getArcadeSettings().catch(() => settings);
    bets.clear();
    roundNo += 1;
    phase = "betting";
    phaseEndsAt = Date.now() + BETTING_MS;
    broadcast();
  }
}

async function placeBet(userId: number, name: string, stake: number) {
  if (phase !== "betting") throw new Error("Round already started — join the next one");
  if (bets.has(userId)) throw new Error("You already joined this round");
  // Reserve the seat before awaiting so a double click cannot debit twice.
  const bet: Bet = { userId, name, stake, cashedAt: null, payout: 0 };
  bets.set(userId, bet);
  const debit = debitStake(userId, stake, settings);
  pendingDebits.add(debit);
  try {
    const balance = await debit;
    dirty = true;
    return { balance };
  } catch (error) {
    bets.delete(userId);
    throw error;
  } finally {
    pendingDebits.delete(debit);
  }
}

async function cashOut(userId: number) {
  const bet = bets.get(userId);
  const at = crashMultiplierAt(Date.now() - startedAt);
  if (phase !== "running" || at >= point) throw new Error("Too late — the round has crashed");
  if (!bet || bet.cashedAt !== null) throw new Error("No open bet in this round");
  bet.cashedAt = at;
  bet.payout = scaleGrossPayout(bet.stake, Math.floor(bet.stake * at), settings.profitFactor);
  dirty = true;
  const { payout } = bet;
  const detail = `Live round #${roundNo} cashed out at ${at.toFixed(2)}x`;
  const balance = await creditPayout(userId, payout);
  await recordRound(userId, "crash", bet.stake, payout, detail);
  return { multiplier: at, payout, balance };
}

/** Return stakes that are still in play, e.g. when the server restarts for a deploy. */
export async function refundOpenBets() {
  if (phase === "crashed") return;
  phase = "crashed";
  await Promise.allSettled(Array.from(pendingDebits));
  await Promise.allSettled(Array.from(bets.values()).filter((b) => b.cashedAt === null).map((b) => creditPayout(b.userId, b.stake)));
}

export function startLiveCrash(app: Express) {
  app.get("/api/live/crash", (req, res) => {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" });
    clients.add(res);
    res.write(`data: ${JSON.stringify(snapshot())}\n\n`);
    dirty = true;
    req.on("close", () => { clients.delete(res); dirty = true; });
  });
  void getArcadeSettings().then((s) => { settings = s; }).catch(() => {});
  let busy = false;
  setInterval(() => {
    if (busy) return;
    busy = true;
    tick().catch((error) => console.error("[live crash]", error)).finally(() => { busy = false; });
  }, TICK_MS);
  setInterval(() => { if (dirty) broadcast(); }, BROADCAST_MS);
}

let leaders: { at: number; rows: { name: string | null; balance: number }[] } = { at: 0, rows: [] };

const fail = (error: unknown): never => {
  throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "Request failed" });
};

export const liveRouter = router({
  bet: protectedProcedure
    .input(z.object({ stake: z.number().int().min(1).max(10000) }))
    .mutation(({ ctx, input }) => placeBet(ctx.user.id, ctx.user.name || `player${ctx.user.id}`, input.stake).catch(fail)),
  cashout: protectedProcedure.mutation(({ ctx }) => cashOut(ctx.user.id).catch(fail)),
  me: protectedProcedure.query(async ({ ctx }) => ({ userId: ctx.user.id, balance: await getBalance(ctx.user.id) })),
  leaderboard: publicProcedure.query(async () => {
    if (Date.now() - leaders.at > 10_000) {
      const db = await getDb();
      if (!db) return [];
      const rows = await db.select({ name: users.name, balance: wallets.balance })
        .from(wallets).innerJoin(users, eq(users.id, wallets.userId))
        .orderBy(desc(wallets.balance)).limit(10);
      leaders = { at: Date.now(), rows };
    }
    return leaders.rows;
  }),
});
