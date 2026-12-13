"use client";

import { useEffect, useState } from "react";
import { api, TeamDto, PlayerDto, AuctionStateDto } from "@/lib/api";
import { formatCr } from "@/lib/format";
import { toast } from "sonner";

interface Props {
  minNext: number;
  current: PlayerDto;
  team: TeamDto;
  maxBid: number;
  revision: number;
  onState: (state: AuctionStateDto) => void;
}

export default function BidPanel({ minNext, maxBid, current, team, revision, onState }: Props) {
  const [amount, setAmount] = useState(minNext);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setAmount(minNext);
  }, [minNext, current.id, team.id]);

  const submit = async (pass: boolean) => {
    setSubmitting(true);
    try {
      const result = await api.post<AuctionStateDto>(pass ? "/auction/pass" : "/auction/bid", {
        playerId: current.id, teamId: team.id, revision, ...(pass ? {} : { amount }),
      });
      onState(result.data);
    } catch (e: any) {
      toast.error(e?.response?.data?.message || (pass ? "Pass failed" : "Bid failed"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="card-elev rounded-2xl p-6" data-testid="bid-panel">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
        <div>
          <label className="label-cap block mb-2">Bidding team</label>
          <div className="input h-12 flex items-center" data-testid="bid-team-select">{team.name}</div>
        </div>
        <div>
          <div className="flex justify-between items-baseline mb-2">
            <label className="label-cap block">Bid amount (₹)</label>
            <div className="text-white/40 text-[10px] uppercase tracking-wider">{formatCr(minNext)} – {formatCr(maxBid)}</div>
          </div>
          <input
            type="number"
            className="input h-12"
            value={amount}
            min={minNext}
            max={maxBid}
            step="any"
            readOnly={minNext === maxBid}
            onChange={(e) => setAmount(Number(e.target.value))}
            data-testid="bid-amount"
          />
        </div>
        <div className="flex gap-2">
          <button className="btn btn-ghost flex-1 justify-center h-12"
            onClick={() => submit(true)} disabled={submitting} data-testid="pass-bid-btn">
            Pass
          </button>
          <button
            className="btn btn-primary flex-1 justify-center h-12"
            onClick={() => submit(false)}
            disabled={submitting || amount < minNext || amount > maxBid}
            data-testid="place-bid-btn"
          >
            {minNext === maxBid ? "Match Bid" : "Place Bid"}
          </button>
        </div>
      </div>
    </div>
  );
}
