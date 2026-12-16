"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api, type TeamDto } from "@/lib/api";
import { useChampionship } from "@/lib/championship";
import { PlayerAvatar, type AvatarSize } from "./players/PlayerAvatar";

type Identity = { id?: string; name: string; logoUrl?: string | null };
const Directory = createContext<TeamDto[]>([]);

// Historic bids and squad confirmations only carry the team ID and name.
export function TeamDirectory({ children }: { children: ReactNode }) {
  const id = useChampionship(s => s.active?.id);
  const [directory, setDirectory] = useState<{id: string; teams: TeamDto[]}>();
  useEffect(() => {
    if (!id) return;
    let request: AbortController;
    function refresh() {
      if (!id) return;
      request?.abort();
      const controller = request = new AbortController();
      api.get<TeamDto[]>("/championships/" + id + "/teams", {signal: controller.signal})
        .then(({data}) => { if (!controller.signal.aborted) setDirectory({id, teams:data}); })
        .catch(() => { /* Team initials remain available offline. */ });
    }
    refresh();
    window.addEventListener("team-logo-changed", refresh);
    return () => { request.abort(); window.removeEventListener("team-logo-changed", refresh); };
  }, [id]);
  return <Directory.Provider value={directory && directory.id === id ? directory.teams : []}>{children}</Directory.Provider>;
}

export function TeamLogo({team, size="sm"}: {team: Identity; size?: AvatarSize}) {
  const teams = useContext(Directory);
  const url = team.logoUrl === undefined
    ? teams.find(t => team.id ? t.id === team.id : t.name === team.name)?.logoUrl
    : team.logoUrl;
  return <PlayerAvatar name={team.name} imageUrl={url} shape="square" size={size} alt="" />;
}

export function TeamName({team}: {team: Identity}) {
  return <span className="inline-flex min-w-0 items-center gap-2 align-middle">
    <TeamLogo team={team}/><span className="min-w-0 break-words">{team.name}</span>
  </span>;
}
