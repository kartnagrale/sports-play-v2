"use client";

import { useState } from "react";
import { Button, Card } from "@/components/ui";
import type { AuctionStateDto, PlayerDto } from "@/lib/api";

export default function StarPlayerControls({ state, available, disabled, saving, onSave }: {
  state: AuctionStateDto;
  available: PlayerDto[];
  disabled: boolean;
  saving: boolean;
  onSave: (playerIds: string[], revision: number) => Promise<void>;
}) {
  const saved = state.starPlayerIds ?? [];
  const [selected, setSelected] = useState(saved);
  const teamCount = state.teams.length;
  const valid = selected.length === 0 || (teamCount > 0 && selected.length % teamCount === 0);
  const changed = selected.length !== saved.length || selected.some(id => !saved.includes(id));

  if (!state.starPlayersEditable && saved.length === 0) return null;

  return <Card>
    <h2 className="section-title">Star players</h2>
    {state.starPlayersEditable ? <>
      <p className="mt-2 text-sm text-muted">
        {teamCount > 0
          ? `Select a multiple of the ${teamCount} teams, or leave the selection empty.`
          : "Add teams before selecting star players."}
      </p>
      {available.length > 0 ? <fieldset disabled={disabled} className="mt-4 max-h-64 space-y-2 overflow-y-auto">
        <legend className="sr-only">Players eligible for star selection</legend>
        {available.map(player => <label key={player.id} className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={selected.includes(player.id)} onChange={event => {
            setSelected(event.target.checked ? [...selected, player.id] : selected.filter(id => id !== player.id));
          }}/>
          {player.fullName}
        </label>)}
      </fieldset> : <p className="mt-4 text-sm text-muted">Add auction players to make a selection.</p>}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button disabled={disabled || !valid || !changed} loading={saving}
          onClick={() => void onSave(selected, state.revision)}>Save star players</Button>
        <span className="text-sm text-muted" aria-live="polite">
          {selected.length} selected
          {valid && selected.length > 0 ? ` · Up to ${selected.length / teamCount} per team` : ""}
        </span>
      </div>
    </> : <p className="mt-2 text-sm text-muted">
      {saved.length} designated · Up to {state.starPlayerLimit ?? "—"} per team
    </p>}
  </Card>;
}
