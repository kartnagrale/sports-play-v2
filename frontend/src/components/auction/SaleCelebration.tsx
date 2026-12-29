"use client";
import type { ReactNode } from "react";
import { ResultStamp } from "./ResultStamp";
import { TeamLogo } from "@/components/TeamLogo";
import { useEffect, useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { Button } from "@/components/ui";
import { PlayerAvatar } from "@/components/players/PlayerAvatar";
import { ConfirmedSale } from "@/lib/auction-live";
import { formatCr } from "@/lib/format";
export function SaleCelebration({ sale,unsold,onDismiss,controls }: ({sale: ConfirmedSale; unsold?:never} | {sale?:never; unsold:string}) & {controls?: ReactNode; onDismiss: () => void}) {
  const [leaving,setLeaving] = useState(false);
  useEffect(() => { if (controls) return; const timer = window.setTimeout(() => setLeaving(true),sale ? 4200 : 2800); return () => window.clearTimeout(timer); },[sale,controls]);
  useEffect(() => { if (!leaving) return; const timer = window.setTimeout(onDismiss,220); return () => window.clearTimeout(timer); },[leaving,onDismiss]);
  if (!sale) return <Dialog title={unsold} description="No purchase was made" requireButton={!!controls} hideClose={!!controls} onClose={onDismiss} className="sold-dialog">
    <div className="sold-graphic" data-testid="unsold-result">
      <ResultStamp sold={false}/>
      <h3 className="sold-player my-5">{unsold}</h3>
      {controls ?? <Button onClick={onDismiss}>Continue to auction</Button>}
    </div>
  </Dialog>;
  return <Dialog title={`SOLD · ${sale.player}`} description="Confirmed auction purchase" requireButton={!!controls} hideClose={!!controls} onClose={() => setLeaving(true)} className={`sold-dialog ${leaving ? "is-leaving" : ""}`}>
    <div className="sold-graphic" data-testid="sold-celebration"><div className="sale-particles" aria-hidden="true">{Array.from({length:16},(_,i) => <i key={i} style={{ "--x":`${Math.round(Math.cos(i*Math.PI/8)*(110+i%3*25))}px`, "--y":`${Math.round(Math.sin(i*Math.PI/8)*(110+i%3*25))}px`, "--turn":`${i*45}deg`, animationDelay:`${i%4*40}ms` } as React.CSSProperties} />)}</div><ResultStamp sold/><div className="relative z-10 my-5 inline-flex"><PlayerAvatar name={sale.player} imageUrl={sale.photoUrl} size="xl" /></div><h3 className="sold-player">{sale.player}</h3><p className="mt-2 text-sm text-muted">A new chapter with</p><div className="sold-team"><TeamLogo team={{name:sale.teamName}}/><span>{sale.teamName}</span></div><p className="label-cap mt-6">Final selling price</p><p className="sold-price" data-testid="sold-price">{formatCr(Number(sale.amount))}</p>{controls ?? <Button onClick={() => setLeaving(true)} className="mt-7 w-full">Continue to auction</Button>}<p className="mt-3 text-xs text-muted">Purchase confirmed · Squad and purse updated</p></div>
  </Dialog>;
}
