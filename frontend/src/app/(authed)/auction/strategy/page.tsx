"use client";

import Link from "next/link";
import { useEffect, useState, useRef, useMemo } from "react";
import { api, type PlayerDto, type AuctionStateDto } from "@/lib/api";
import { useChampionship } from "@/lib/championship";
import { useAuth } from "@/lib/auth";
import { createAuctionSocket } from "@/lib/ws";
import { defaults, analyze, type Input, type Settings, names } from "./engine";
import Dashboard from "./Dashboard";
import { Editor, Simulation } from "./Tools";

const tabs = ["Live advice", "Squad plans", "Targets", "Teams", "Preferences", "Simulation"];
type Result = ReturnType<typeof analyze>;

export default function Page() {
  const { active } = useChampionship();
  const { user } = useAuth();
  const access = user?.championships.find((c) => c.championshipId === active?.id);
  if (!active?.defaultAuctionId || active.roomCode !== "NPL3" || access?.role !== "TEAM_CAPTAIN")
    return <p>Choose NPL Season 3 with a captain login to open this room.</p>;
  return <Room key={active.id + user.id} cid={active.id} aid={active.defaultAuctionId} />;
}

function Room({ cid, aid }: { cid: string; aid: string }) {
  const path = "/championships/" + cid + "/strategy";
  const [account, setAccount] = useState<{ team: string; base: number }>();
  const [prefs, setPrefs] = useState<Settings>(defaults);
  const [saved, setSaved] = useState<Settings>(defaults);
  const revision = useRef(0);
  const [message, notify] = useState("");
  const [tab, select] = useState(0);
  const [mode, choose] = useState(3);
  const [snapshot, setSnapshot] = useState<{ state: AuctionStateDto; players: PlayerDto[] }>();
  const [now, tick] = useState(Date.now);
  const [synced, sync] = useState(0);
  const [pending, wait] = useState(false);
  const [projection, setProjection] = useState<{ data: Result; at: number; source: Input; mode: number }>();
  const [failed, fail] = useState(false);
  const [saving, busy] = useState(false);
  useEffect(() => {
    let alive = true;
    api
      .get(path)
      .then(({ data }) => {
        if (!alive) return;
        revision.current = data.revision;
        const initial = { ...defaults, ...data.preferences };
        setPrefs(initial);
        setSaved(initial);
        setAccount({ team: data.team, base: data.base });
      })
      .catch(() => {
        if (alive) notify("Unable to load private settings. Check captain access and reload.");
      });
    return () => {
      alive = false;
    };
  }, [path]);

  useEffect(() => {
    let alive = true,
      latest = -1,
      request = 0,
      previous = "",
      busy = false;
    const url = "/championships/" + cid;
    async function refresh(force = false) {
      if (!alive || (busy && !force)) return;
      busy = true;
      const seq = ++request;
      try {
        const [state, players] = await Promise.all([
          api.get<AuctionStateDto>(url + "/auctions/" + aid + "/state"),
          api.get<PlayerDto[]>(url + "/players"),
        ]);
        if (!alive || seq !== request || state.data.revision < latest) return;
        const s = state.data;
        const roster = players.data;
        if (
          s.teams.some(
            (t) => t.totalPlayers !== roster.filter((p) => p.teamId === t.id && (p.status === "SOLD" || p.status === "PREASSIGNED")).length,
          ) ||
          (s.currentPlayer?.id ?? null) !== (roster.find((p) => p.status === "ON_BLOCK")?.id ?? null)
        ) {
          wait(true);
          return;
        }
        latest = s.revision;
        const key = JSON.stringify([s, roster]);
        if (key !== previous) {
          setSnapshot({ state: s, players: roster });
          previous = key;
        }
        sync(Date.now());
        wait(false);
      } catch {
        if (alive && seq === request) wait(true);
      } finally {
        if (seq === request) busy = false;
      }
    }
    const socket = createAuctionSocket((evt) => {
      if (!alive) return;
      if (evt.type === "STATE" && evt.data.revision > latest) {
        latest = evt.data.revision;
        wait(true);
        refresh(true);
      }
    }, connected => { if (connected) refresh(true); else if (alive) wait(true); });
    refresh();
    const timer = setInterval(refresh, 2000);
    const clock = setInterval(() => tick(Date.now()), 500);
    return () => {
      alive = false;
      clearInterval(timer);
      clearInterval(clock);
      void socket.deactivate();
    };
  }, [cid, aid]);

  const input = useMemo(
    () => (account && snapshot ? { ...account, ...snapshot, prefs } : null),
    [account, snapshot, prefs],
  );
  useEffect(() => {
    if (!input) return;
    fail(false);
    const worker = new Worker(new URL("./strategy.worker.ts", import.meta.url));
    const timeout = setTimeout(() => {
      worker.terminate();
      fail(true);
    }, 3500);
    worker.onmessage = ({ data }) => {
      clearTimeout(timeout);
      if (!data) return fail(true);
      setProjection({ data, source: input, mode, at: Date.now() });
    };
    worker.onerror = () => fail(true);
    worker.postMessage({ input, mode });
    return () => {
      clearTimeout(timeout);
      worker.terminate();
    };
  }, [input, mode]);
  const expired = snapshot?.state.bidDeadline && now >= Date.parse(snapshot.state.bidDeadline);
  const stale =
    expired ||
    pending ||
    now - synced > 5500 ||
    projection?.source !== input ||
    projection?.mode !== mode ||
    failed;
  const last = useRef("");
  useEffect(() => {
    if (!projection || stale) return;
    const { s, action, cap, current, next } = projection.data;
    const payload = { action, cap, next, player: current?.id, mode, settings: revision.current };
    const key = JSON.stringify([s.revision, payload]);
    if (last.current === key) return;
    last.current = key;
    api
      .post(path + "/recommendations", { version: s.revision, payload })
      .catch(() => notify("Could not log this recommendation."));
  }, [projection, stale, path, mode, saved]);
  async function save() {
    busy(true);
    try {
      const result = await api.put(path, { version: revision.current, payload: prefs });
      revision.current = result.data;
      setSaved(prefs);
      notify("Private settings saved.");
    } catch (e: any) {
      notify(
        e.response?.status === 409
          ? "Settings changed elsewhere. Reload before saving."
          : "Save failed. Retry to keep your edits.",
      );
    } finally {
      busy(false);
    }
  }
  const result = projection?.data;
  return (
    <div className="space-y-5 pb-10">
      <header className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <div className="label-cap text-primary">NPL Season 3 · {result?.me.name}</div>
          <h1 className="h-heading text-3xl font-bold">Auction Strategy Room</h1>
        </div>
        <Link className="btn btn-ghost" href="/auction" target="_blank">
          Open auction ↗
        </Link>
      </header>
      <nav className="flex flex-wrap gap-2">
        {tabs.map((label, i) => (
          <button
            key={label}
            className={"btn " + (tab === i ? "btn-primary" : "btn-ghost")}
            onClick={() => select(i)}
          >
            {label}
          </button>
        ))}
      </nav>
      {message && <p role="status">{message}</p>}
      {prefs !== saved && (
        <div className="flex gap-3 items-center flex-wrap">
          Private edits pending
          <button className="btn btn-primary" disabled={saving} onClick={save}>
            Save changes
          </button>
          <button className="btn btn-ghost" disabled={saving} onClick={() => setPrefs(saved)}>
            Discard
          </button>
        </div>
      )}
      {stale && (
        <div role="alert" className="text-amber-400">
          {expired
            ? "Bid timer expired · checking result"
            : failed
              ? "Projection timed out or failed"
              : pending || now - synced > 5500
                ? "Data stale · reconnecting"
                : "Recalculating"}{" "}
          · Advice suspended
          {projection && " · Last projection " + new Date(projection.at).toLocaleTimeString()}
        </div>
      )}
      {result && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <select
            aria-label="Plan"
            className="input max-w-52"
            value={mode}
            onChange={(e) => choose(+e.target.value)}
          >
            {names.map((n, i) => (
              <option value={i} key={n}>
                {String.fromCharCode(65 + i)} · {n}
              </option>
            ))}
          </select>
          <span>
            {result.stage} stage · {result.s.status} · Revision {result.s.revision} ·{" "}
            {new Date(synced).toLocaleTimeString()}
          </span>
          {result.s.bidDeadline && (
            <b>{Math.max(0, Math.ceil((Date.parse(result.s.bidDeadline) - now) / 1000))}s</b>
          )}
        </div>
      )}
      {tab === 4 && input ? (
        <Editor
          input={input}
          change={(v) => {
            setPrefs(v);
            notify("");
          }}
        />
      ) : tab === 5 && input ? (
        <Simulation input={input} />
      ) : result ? (
        <Dashboard data={result} tab={tab} mode={mode} stale={stale} />
      ) : null}
    </div>
  );
}