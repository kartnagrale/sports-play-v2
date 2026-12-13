"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, AuctionStateDto, PlayerDto } from "@/lib/api";
import { createAuctionSocket } from "@/lib/ws";
import { useAuth } from "@/lib/auth";
import { useChampionship } from "@/lib/championship";
import { formatCr } from "@/lib/format";
import { toast } from "sonner";
import type { Client } from "@stomp/stompjs";
import {
  Play, Pause, Undo2, Hammer, XCircle, Shuffle, SkipForward, ListChecks, Timer, Pencil, RotateCcw
} from "lucide-react";
import BidPanel from "@/components/auction/BidPanel";
import CoinTossDialog from "@/components/auction/CoinTossDialog";
import BasePriceDialog from "@/components/auction/BasePriceDialog";
import AuctionUnavailable from "@/components/auction/AuctionUnavailable";
import ViewerAuctionBoard from "@/components/auction/ViewerAuctionBoard";
import SoldCelebration, { SoldResult } from "@/components/auction/SoldCelebration";

export default function AuctionArena({ broadcast = false }: { broadcast?: boolean }) {
  const { active } = useChampionship();
  return <AuctionDashboard broadcast={broadcast} key={`${active?.id ?? ""}:${active?.defaultAuctionId ?? ""}`} />;
}

function AuctionDashboard({ broadcast }: { broadcast: boolean }) {
  const { user } = useAuth();
  const { active, hydrated } = useChampionship();
  const [state, setState] = useState<AuctionStateDto | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [flash, setFlash] = useState(false);
  const [availablePlayers, setAvailablePlayers] = useState<PlayerDto[]>([]);
  const [coinTossOpen, setCoinTossOpen] = useState(false);
  const [editBasePriceFor, setEditBasePriceFor] = useState<PlayerDto | null>(null);
  const [soldCelebration, setSoldCelebration] = useState<SoldResult | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const clientRef = useRef<Client | null>(null);
  const seenSales = useRef(new Set<string>());
  const closeCelebration = useCallback(() => setSoldCelebration(null), []);
  const access = user?.championships?.find((c) => c.championshipId === active?.id);
  const isAdmin = !broadcast && (user?.role === "SUPER_ADMIN" || access?.role === "CHAMPIONSHIP_ADMIN");
  const isOwner = !broadcast && access?.role === "TEAM_CAPTAIN";

  // Countdown ticker
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const acceptState = useCallback((next: AuctionStateDto) => {
    setState((previous) => !previous || next.revision >= previous.revision ? next : previous);
  }, []);

  // Fetch state + available player list. Stable identity so effects can depend on it.
  const load = useCallback(async () => {
    if (!active?.defaultAuctionId) return;
    setLoadError(null);
    const [s, p] = await Promise.all([
      api.get<AuctionStateDto>("/auction/state"),
      api.get<PlayerDto[]>("/players"),
    ]);
    acceptState(s.data);
    setAvailablePlayers(p.data.filter((x) => x.status === "AVAILABLE" || x.status === "UNSOLD"));
  }, [active?.defaultAuctionId, acceptState]);

  const handleEvent = useCallback((evt: { type: string; data: any }) => {
    if (evt.type === "STATE") {
      acceptState(evt.data);
      api
        .get<PlayerDto[]>("/players")
        .then((r) =>
          setAvailablePlayers(r.data.filter((x) => x.status === "AVAILABLE" || x.status === "UNSOLD"))
        )
        .catch((err) => console.warn("failed to reload players", err));
    } else if (evt.type === "BID_PLACED") {
      setFlash(true);
      setTimeout(() => setFlash(false), 900);
      toast.success(`${evt.data.teamName} bid ${formatCr(evt.data.amount)}`);
    } else if (evt.type === "PLAYER_SOLD") {
      const saleKey = String(evt.data.saleId ?? `${evt.data.playerId}:${evt.data.revision}:${evt.data.amount}`);
      if (seenSales.current.has(saleKey)) return;
      seenSales.current.add(saleKey);
      toast.success(`${evt.data.player} → ${evt.data.teamName} @ ${formatCr(evt.data.amount)}`);
      setSoldCelebration({
        saleId: saleKey,
        playerName: evt.data.player,
        teamName: evt.data.teamName,
        price: evt.data.amount,
      });

    } else if (evt.type === "PLAYER_UNSOLD") {
      toast(`${evt.data.player} unsold`);
    } else if (evt.type === "BID_UNDONE") {
      toast(`Undone: ${evt.data.teamName} ${formatCr(evt.data.amount)}`);
    } else if (evt.type === "MAXIMUM_BID_DRAW") {
      const names = evt.data.teams.map((team: { name: string }) => team.name).join(", ");
      toast.success(`Maximum bid draw: ${evt.data.winnerTeamName} won among ${names}`, { duration: 8000 });
    } else if (evt.type === "COIN_TOSS") {
      toast.success(`Coin toss winner: ${evt.data.winnerTeamName}`, { duration: 5000 });
    }
  }, [acceptState]);

  useEffect(() => {
    if (!active?.defaultAuctionId) {
      setState(null);
      return;
    }
    load().catch((err) => {
      console.warn("initial auction load failed", err);
      setLoadError(err?.response?.data?.message || err?.message || "Unable to load the auction");
    });
    let client: Client | null = null;
    try {
      client = createAuctionSocket(handleEvent, () => {
        load().catch((err) => console.warn("auction resync failed", err));
      });
      clientRef.current = client;
    } catch (error: any) {
      console.warn("auction socket setup failed", error);
      setLoadError(error?.message || "Unable to connect to the live auction");
    }
    return () => {
      client?.deactivate();
      clientRef.current = null;
    };
  }, [active?.defaultAuctionId, load, handleEvent]);

  const doAdminAction = async (path: string, body?: any) => {
    try {
      const { data } = await api.post<AuctionStateDto>(`/admin/auction/${path}`, body);
      acceptState(data);
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.response?.data || "Action failed");
    }
  };

  const handleQuickBid = async (teamId: string) => {
    if (state?.status !== "RUNNING" || !state.currentPlayer) return;
    if (teamId !== state.turnTeamId || state.minimumBid == null) return;
    try {
      const { data } = await api.post<AuctionStateDto>("/auction/bid", {
        playerId: state.currentPlayer.id, teamId, amount: state.minimumBid, revision: state.revision,
      });
      acceptState(data);
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.response?.data || "Bid failed");
    }
  };

  const canQuickBid = (teamId: string) => {
    if (state?.status !== "RUNNING" || !state.currentPlayer || teamId !== state.turnTeamId) return false;
    if (isAdmin) return true;
    if (isOwner && access?.teamId === teamId) return true;
    return false;
  };

  if (hydrated && active && !active.defaultAuctionId) {
    return <AuctionUnavailable />;
  }

  if (loadError) {
    return (
      <div className="grid min-h-[75vh] place-items-center p-8 text-center">
        <div className="card-elev max-w-lg rounded-3xl p-9">
          <div className="label-cap text-danger">Auction unavailable</div>
          <h1 className="h-heading mt-2 text-3xl">Unable to load auction</h1>
          <p className="mt-3 text-sm text-white/50">{loadError}</p>
          <button className="btn btn-primary mt-6" onClick={() => load()}>Try again</button>
        </div>
      </div>
    );
  }

  if (!state) {
    return <div className="p-10 text-white/40 h-heading uppercase tracking-widest">Loading auction...</div>;
  }

  const current = state.currentPlayer;
  const highest = state.highestBid;
  const turnTeam = state.teams.find((team) => team.id === state.turnTeamId);
  const tiedTeams = state.teams.filter((team) => state.maximumBidTeamIds.includes(team.id));
  const tie = tiedTeams.length > 1;
  const maximumRoundOpen = state.atMaximumBid && (tie || !!turnTeam);
  const secondsLeft = state.bidDeadline
    ? Math.max(0, Math.floor((new Date(state.bidDeadline).getTime() - now) / 1000))
    : null;
  const timerLow = secondsLeft !== null && secondsLeft <= 10;

  if (broadcast || (!isAdmin && !isOwner)) {
    return <>
      <ViewerAuctionBoard state={state} secondsLeft={secondsLeft} flash={flash} />
      {soldCelebration && <SoldCelebration key={soldCelebration.saleId} sale={soldCelebration} onClose={closeCelebration} />}
    </>;
  }

  return (
    <div className="min-h-screen">
      <div className="p-10">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h1 className="h-heading text-xl">{broadcast ? "Live auction broadcast" : active?.name}</h1>
          {!broadcast && active?.roomCode && <Link className="btn btn-ghost" href={`/room/join?auction=${encodeURIComponent(active.roomCode)}`}>Spectator link · {active.roomCode}</Link>}
        </div>
        <AuctionHeader status={state.status} secondsLeft={secondsLeft} timerLow={timerLow} remaining={state.remainingPlayers} showTimer={!!current} />

        <div className="grid grid-cols-12 gap-6">
          <section className="col-span-12 lg:col-span-8 space-y-6">
            <LivePlayerCard
              status={state.status}
              current={current}
              highest={highest}
              secondsLeft={secondsLeft}
              timerLow={timerLow}
              flash={flash}
              isAdmin={isAdmin}
              onEditBasePrice={highest ? undefined : setEditBasePriceFor}
            />

            {current && (state.status === "RUNNING" || tie) && (
              <div className="card-elev rounded-2xl p-4" role="status">
                {tie && (
                  <p className="mb-2">Timer stopped. A random draw is required. Tied teams: {tiedTeams.map((team) => team.name).join(", ")}.</p>
                )}
                {turnTeam && state.status === "RUNNING" && (
                  <p>{turnTeam.name}&apos;s turn{state.atMaximumBid ? " to match the maximum bid or pass." : "."}</p>
                )}
                {tie && !turnTeam && isAdmin && (
                  <button className="btn btn-primary" onClick={() => doAdminAction("draw", { playerId: current.id })}>
                    <Shuffle size={16} /> Draw Winner and Sell
                  </button>
                )}
                {!tie && !turnTeam && <p>No eligible team can bid.</p>}
              </div>
            )}

            {current && turnTeam && canQuickBid(turnTeam.id)
              && state.minimumBid != null && state.turnMaximumBid != null && (
              <BidPanel
                minNext={state.minimumBid}
                maxBid={state.turnMaximumBid}
                current={current}
                team={turnTeam}
                revision={state.revision}
                onState={acceptState}
              />
            )}

            {isAdmin && (
              <AdminControlPanel
                status={state.status}
                maximumRoundOpen={maximumRoundOpen}
                availablePlayers={availablePlayers}
                onAction={doAdminAction}
                onOpenCoinToss={() => setCoinTossOpen(true)}
              />
            )}

            <BidHistoryList bids={state.bidHistory} />
          </section>

          <aside className="col-span-12 lg:col-span-4 space-y-4">
            <div>
              <div className="label-cap mb-2">Teams · Purse</div>
              <div className="space-y-3">
                {state.teams.map((t) => (
                  <TeamPurseCard
                    key={t.id}
                    team={t}
                    leadingTeamId={highest?.teamId}
                    onQuickBid={canQuickBid(t.id) ? handleQuickBid : undefined}
                    maxSquadSize={state.maxSquadSize}
                    minMale={state.minMale}
                    minFemale={state.minFemale}
                  />
                ))}
              </div>
            </div>
          </aside>
        </div>
      </div>

      {coinTossOpen && (
        <CoinTossDialog
          teams={state.teams}
          onClose={() => setCoinTossOpen(false)}
          onToss={async (ids) => {
            try {
              await api.post("/admin/auction/coin-toss", { teamIds: ids });
              setCoinTossOpen(false);
            } catch (e: any) {
              toast.error(e?.response?.data?.message || "Failed");
            }
          }}
        />
      )}

      {editBasePriceFor && (
        <BasePriceDialog
          player={editBasePriceFor}
          onClose={() => setEditBasePriceFor(null)}
          onSaved={() => setEditBasePriceFor(null)}
        />
      )}

      {soldCelebration && <SoldCelebration key={soldCelebration.saleId} sale={soldCelebration} onClose={closeCelebration} />}
    </div>
  );
}

/* ------------------------------ sub-components ------------------------------ */

function AuctionHeader({
  status, secondsLeft, timerLow, remaining, showTimer,
}: { status: string; secondsLeft: number | null; timerLow: boolean; remaining: number; showTimer: boolean }) {
  return (
    <div className="flex items-center justify-between mb-8">
      <div>
        <div className="label-cap">Live Broadcast</div>
        <h1 className="h-heading text-5xl font-bold mt-1" data-testid="auction-heading">Auction Arena</h1>
      </div>
      <div className="flex items-center gap-3">
        <StatusPill status={status} />
        {status === "RUNNING" && secondsLeft !== null && showTimer && (
          <span className={`chip ${timerLow ? "chip-live" : "chip-primary"}`} data-testid="auction-timer">
            <Timer size={12} /> {secondsLeft}s
          </span>
        )}
        <span className="chip">
          <ListChecks size={12} /> {remaining} players left
        </span>
      </div>
    </div>
  );
}

function StatusPill({ status }: { status: string }) {
  const cls =
    status === "RUNNING" ? "chip chip-live" :
      status === "PAUSED" ? "chip chip-primary" :
        status === "COMPLETED" ? "chip chip-primary" :
          "chip";
  return (
    <span className={cls} data-testid="auction-status">
      {status === "RUNNING" && <span className="w-1.5 h-1.5 rounded-full bg-danger animate-pulse" />}
      {status.replaceAll("_", " ")}
    </span>
  );
}

function LivePlayerCard({
  status, current, highest, secondsLeft, timerLow, flash, isAdmin, onEditBasePrice,
}: {
  status: string;
  current: PlayerDto | null | undefined;
  highest: any;
  secondsLeft: number | null;
  timerLow: boolean;
  flash: boolean;
  isAdmin: boolean;
  onEditBasePrice?: (p: PlayerDto) => void;
}) {
  return (
    <div
      className={`relative overflow-hidden rounded-3xl border ${status === "RUNNING" ? "border-primary/40 live-glow" : "border-white/10"} ${flash ? "flash" : ""} dark text-white`}
      data-testid="live-auction-card"
    >
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: "url(https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?crop=entropy&cs=srgb&fm=jpg&q=85&w=1600)",
          backgroundSize: "cover",
          backgroundPosition: "center",
          opacity: 0.28,
        }}
      />
      <div className="absolute inset-0" style={{ background: "linear-gradient(180deg, rgba(8,9,10,0.4) 0%, rgba(8,9,10,0.92) 80%)" }} />

      <div className="relative z-10 p-8 md:p-10 min-h-[420px] flex flex-col justify-end">
        {current ? (
          <>
            <div className="flex items-center gap-2 mb-4">
              <span className="chip chip-live">
                <span className="w-1.5 h-1.5 rounded-full bg-danger animate-pulse" />
                On the block
              </span>
              <span className="chip">{current.gender}</span>
              {current.skillLevel && <span className="chip">{current.skillLevel}</span>}
            </div>
            <h2 className="h-heading text-6xl md:text-7xl font-bold leading-none" data-testid="current-player-name">
              {current.fullName}
            </h2>
            <div className="mt-6 grid grid-cols-3 gap-6">
              <div>
                <div className="label-cap">Base Price</div>
                <div className="flex items-center gap-2 mt-1">
                  <div className="stat-num text-2xl">{formatCr(Number(current.basePrice))}</div>
                  {isAdmin && onEditBasePrice && (
                    <button
                      onClick={() => onEditBasePrice(current)}
                      className="text-white/40 hover:text-primary"
                      title="Edit base price"
                      data-testid="edit-base-price-btn"
                    >
                      <Pencil size={13} />
                    </button>
                  )}
                </div>
              </div>
              <div>
                <div className="label-cap">Current Bid</div>
                <div className="stat-num text-4xl mt-1 text-primary drop-shadow-glow" data-testid="current-bid-amount">
                  {highest ? formatCr(Number(highest.amount)) : "—"}
                </div>
              </div>
              <TimerOrLeader status={status} secondsLeft={secondsLeft} timerLow={timerLow} highest={highest} />
            </div>
          </>
        ) : (
          <EmptyPlayerState status={status} />
        )}
      </div>
    </div>
  );
}

function TimerOrLeader({ status, secondsLeft, timerLow, highest }: any) {
  if (status === "RUNNING" && secondsLeft !== null) {
    return (
      <div>
        <div className="label-cap">Time Left</div>
        <div className={`stat-num text-4xl mt-1 ${timerLow ? "text-danger animate-pulse" : "text-secondary"}`}>
          {String(Math.floor(secondsLeft / 60)).padStart(2, "0")}:{String(secondsLeft % 60).padStart(2, "0")}
        </div>
      </div>
    );
  }
  return (
    <div>
      <div className="label-cap">Leading</div>
      <div className="h-heading text-2xl mt-1" data-testid="leading-team">{highest ? highest.teamName : "—"}</div>
    </div>
  );
}

function EmptyPlayerState({ status }: { status: string }) {
  const msg = status === "COMPLETED" ? "Auction Complete" : "Ready to start next player";
  return (
    <div className="text-center py-16">
      <div className="label-cap">No player on block</div>
      <div className="h-heading text-3xl mt-2 text-white/60">{msg}</div>
    </div>
  );
}

function AdminControlPanel({
  status, maximumRoundOpen, availablePlayers, onAction, onOpenCoinToss,
}: {
  status: string;
  maximumRoundOpen: boolean;
  availablePlayers: PlayerDto[];
  onAction: (path: string, body?: any) => Promise<void>;
  onOpenCoinToss: () => void;
}) {
  return (
    <div className="card-elev rounded-2xl p-6" data-testid="admin-controls">
      <div className="flex items-center justify-between mb-4">
        <div>
          <div className="label-cap">Admin</div>
          <h3 className="h-heading text-xl mt-1">Auction Controls</h3>
        </div>
        <div className="flex items-center gap-2">
          <button
            className="chip cursor-pointer hover:border-danger hover:text-danger transition-colors"
            disabled={maximumRoundOpen}
            onClick={() => {
              if (window.confirm("Are you sure you want to force reset the auction to NOT_STARTED?")) {
                onAction("set-status", { status: "NOT_STARTED" });
              }
            }}
          >
            Force Reset
          </button>
          <button
            className="chip cursor-pointer hover:border-primary hover:text-primary transition-colors"
            disabled={maximumRoundOpen}
            onClick={() => {
              if (window.confirm("Are you sure you want to force complete the auction?")) {
                onAction("set-status", { status: "COMPLETED" });
              }
            }}
          >
            Force Complete
          </button>
        </div>
      </div>
      <div className="flex flex-wrap gap-3">
        {status !== "RUNNING" ? (
          <button className="btn btn-primary flex-1 min-w-[140px]" onClick={() => onAction("start")} data-testid="admin-start">
            <Play size={16} /> Start
          </button>
        ) : (
          <button className="btn btn-warn flex-1 min-w-[140px]" onClick={() => onAction("pause")} data-testid="admin-pause">
            <Pause size={16} /> Pause
          </button>
        )}
        {status === "PAUSED" && (
          <button className="btn btn-primary flex-1 min-w-[140px]" onClick={() => onAction("resume")} data-testid="admin-resume">
            <Play size={16} /> Resume
          </button>
        )}
        <button className="btn btn-ghost flex-1 min-w-[140px]" onClick={() => onAction("undo")} data-testid="admin-undo">
          <Undo2 size={16} /> Undo Bid
        </button>
        <button className="btn btn-primary flex-1 min-w-[140px]" onClick={() => onAction("sell")} disabled={maximumRoundOpen} data-testid="admin-sell">
          <Hammer size={16} /> Sell (Highest)
        </button>
        <button className="btn btn-danger flex-1 min-w-[140px]" onClick={() => onAction("unsold")} disabled={maximumRoundOpen} data-testid="admin-unsold">
          <XCircle size={16} /> Mark Unsold
        </button>
        <button className="btn btn-ghost flex-1 min-w-[140px]" onClick={() => {
          if (window.confirm("Are you sure you want to make all UNSOLD players AVAILABLE again?")) {
            onAction("reset-unsold");
          }
        }} data-testid="admin-reset-unsold">
          <RotateCcw size={16} /> Reset Unsold
        </button>
        <button className="btn btn-ghost flex-1 min-w-[140px]" onClick={() => onAction("next")} disabled={maximumRoundOpen} data-testid="admin-next">
          <SkipForward size={16} /> Next Player
        </button>
        <button className="btn btn-cyan flex-1 min-w-[140px]" disabled={maximumRoundOpen} onClick={onOpenCoinToss} data-testid="admin-coin-toss">
          <Shuffle size={16} /> Coin Toss
        </button>
      </div>

      <div className="mt-6">
        <div className="label-cap mb-2">Pick a specific player</div>
        <div className="flex flex-wrap gap-2 max-h-48 overflow-y-auto">
          {availablePlayers.slice(0, 40).map((p) => (
            <button
              key={p.id}
              className="chip hover:border-primary/60 hover:text-primary"
              onClick={() => onAction("set-current", { playerId: p.id })}
              disabled={maximumRoundOpen}
              data-testid={`pick-player-${p.id}`}
            >
              {p.fullName} · {p.gender[0]}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function BidHistoryList({ bids }: { bids: AuctionStateDto["bidHistory"] }) {
  return (
    <div className="card-elev rounded-2xl p-6">
      <div className="flex items-center justify-between mb-4">
        <div>
          <div className="label-cap">Live feed</div>
          <h3 className="h-heading text-xl mt-1">Bidding History</h3>
        </div>
        <span className="chip">{bids.length} total</span>
      </div>
      <div className="space-y-2 max-h-96 overflow-y-auto" data-testid="bid-history">
        {bids.length === 0 && <div className="text-white/40 text-sm">No bids yet.</div>}
        {bids.map((b) => (
          <div key={b.id} className={`flex items-center justify-between border-b border-white/5 py-2 ${!b.active ? "opacity-40 line-through" : ""}`}>
            <div>
              <div className="text-sm">
                <span className="text-white/60">{b.playerName}</span>
                <span className="text-white/40 mx-1">·</span>
                <span className="h-heading text-primary">{b.teamName}</span>
              </div>
              <div className="text-white/30 text-[10px]">{new Date(b.createdAt).toLocaleTimeString()}</div>
            </div>
            <div className="h-heading text-lg">{formatCr(Number(b.amount))}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function TeamPurseCard({ team, leadingTeamId, onQuickBid, maxSquadSize, minMale, minFemale }: { team: AuctionStateDto["teams"][number]; leadingTeamId?: string; onQuickBid?: (teamId: string) => void; maxSquadSize: number; minMale: number; minFemale: number }) {
  const spent = Number(team.purseTotal) - Number(team.purseRemaining);
  const pct = (spent / Number(team.purseTotal)) * 100;
  const isLeading = leadingTeamId === team.id;
  return (
    <div
      onClick={() => onQuickBid?.(team.id)}
      className={`rounded-2xl p-4 border transition-all ${isLeading ? "border-primary bg-primary/5" : "border-white/10 bg-bg-elev"} ${onQuickBid ? "cursor-pointer hover:border-primary/50 hover:bg-bg-surface hover:shadow-lg hover:-translate-y-0.5" : ""}`}
      data-testid={`purse-card-${team.shortCode}`}
    >
      <div className="flex items-center gap-3">
        <div
          className="w-10 h-10 rounded-lg flex items-center justify-center h-heading font-bold"
          style={{ background: team.primaryColor + "22", color: team.primaryColor, border: `1px solid ${team.primaryColor}55` }}
        >
          {team.shortCode}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium truncate">{team.name}</div>
          <div className="label-cap text-[10px]">Slots {team.totalPlayers}/{maxSquadSize}</div>
        </div>
        {isLeading && <span className="chip chip-primary">Leading</span>}
      </div>
      <div className="mt-3">
        <div className="flex items-baseline justify-between">
          <div className="stat-num text-xl text-primary">{formatCr(Number(team.purseRemaining))}</div>
          <div className="label-cap text-[10px]">left</div>
        </div>
        <div className="h-1.5 mt-2 bg-white/5 rounded-full overflow-hidden">
          <div className="h-full rounded-full" style={{ width: `${pct}%`, background: team.primaryColor }} />
        </div>
        <div className="grid grid-cols-2 gap-2 mt-3 text-[11px]">
          <div className="flex justify-between border border-white/10 rounded px-2 py-1">
            <span className="text-white/50">M</span>
            <span className="h-heading">{team.maleCount}/{minMale}</span>
          </div>
          <div className="flex justify-between border border-white/10 rounded px-2 py-1">
            <span className="text-white/50">F</span>
            <span className="h-heading">{team.femaleCount}/{minFemale}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
