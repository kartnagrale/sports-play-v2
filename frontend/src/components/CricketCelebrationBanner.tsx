import { useEffect, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import type { CricketDeliveryDto } from "@/lib/api";
import { updateCricketCelebration, type CricketCelebration } from "@/lib/cricket-celebration";

type PlayerName = (id?: string | null) => string;

const celebrationDuration = 3600;
const burstRays = Array.from({length: 20}, (_, index) => ({
  "--direction": `${index * 18}deg`,
  "--reach": `${64 + (index * 13) % 38}%`,
}) as CSSProperties);

function celebrationCopy(event: CricketCelebration, team: string, name: PlayerName) {
  if (event.hatTrickBowlerId) {
    return { tone: "hat-trick", badge: "Three in three", title: "Hat-trick!", subtitle: name(event.hatTrickBowlerId) };
  }
  const milestone = event.batterMilestone ?? event.teamMilestone;
  if (milestone) {
    const player = Boolean(event.batterMilestone);
    const achievement = milestone.mark === 50 ? "Fifty" : milestone.mark === 100 ? "Century" : `${milestone.mark} runs`;
    return {
      tone: "milestone", badge: `${milestone.mark} runs`, title: player ? `${achievement}!` : `Team ${achievement.toLowerCase()}!`,
      subtitle: `${player ? name(event.batterId) : team} · ${milestone.runs} runs`,
    };
  }
  if (event.wicket) {
    const dismissal = event.wicket.dismissal?.toLowerCase().replaceAll("_", " ");
    return { tone: "wicket", badge: dismissal || "Out", title: "Wicket!", subtitle: `${name(event.wicket.playerId)} · ${dismissal || "out"}` };
  }
  return event.boundary === "SIX"
    ? { tone: "six", badge: "Maximum", title: "Six!", subtitle: `${name(event.batterId)} goes all the way` }
    : { tone: "four", badge: "Boundary", title: "Four!", subtitle: `${name(event.batterId)} finds the boundary` };
}

export function CricketCelebrationBanner({ deliveries, team, name }: {
  deliveries: CricketDeliveryDto[];
  team: string;
  name: PlayerName;
}) {
  const [observed, setObserved] = useState<{ deliveries: CricketDeliveryDto[]; event: CricketCelebration | null }>({
    deliveries, event: null,
  });
  if (observed.deliveries !== deliveries) {
    setObserved({ deliveries, event: updateCricketCelebration(observed.deliveries, deliveries, observed.event) });
  }

  const event = observed.event;
  useEffect(() => {
    if (!event) return;
    const expiry = window.setTimeout(() => {
      setObserved(previous => previous.event === event ? { ...previous, event: null } : previous);
    }, celebrationDuration);
    return () => window.clearTimeout(expiry);
  }, [event]);

  const copy = event && celebrationCopy(event, team, name);
  const hasMilestone = Boolean(event?.batterMilestone || event?.teamMilestone);
  const notes = [
    hasMilestone && event?.boundary && (event.boundary === "FOUR" ? "Four" : "Six"),
    hasMilestone && event?.wicket && "Wicket",
    event?.batterMilestone && event.teamMilestone && `${team} · ${event.teamMilestone.runs} runs`,
  ].filter((note): note is string => typeof note === "string");
  return <>
    <div className="sr-only" role="status" aria-atomic="true">
      {copy && [copy.title, copy.subtitle, ...notes].join(" ")}
    </div>
    {event && copy && createPortal(
      <div className="cricket-celebration" data-tone={copy.tone} data-testid="cricket-celebration"
        aria-hidden="true" style={{ "--duration": `${celebrationDuration}ms` } as CSSProperties}>
        <div className="cricket-celebration-backdrop"/>
        <div className="cricket-celebration-flight"><span className="cricket-celebration-ball"/></div>
        <div className="cricket-celebration-sparks">
          {[0, 1, 2, 3, 4].map(burst => <div className="cricket-celebration-burst" key={burst}>
            {burstRays.map((ray, index) => <span key={index} style={ray}/>)}
          </div>)}
        </div>
        <div className="cricket-celebration-hero">
          <span className="cricket-celebration-badge">{copy.badge}</span>
          <p className="cricket-celebration-title">{copy.title}</p>
          <p className="cricket-celebration-subtitle">{copy.subtitle}</p>
          {notes.length > 0 && <ul className="cricket-celebration-notes">
            {notes.map(note => <li key={note}>{note}</li>)}
          </ul>}
        </div>
      </div>,
      document.body,
      event.id
    )}
  </>;
}
