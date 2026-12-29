"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ResultStamp } from "./ResultStamp";
import { SaleFireworks } from "./SaleFireworks";
import { TeamName } from "@/components/TeamLogo";
import { PlayerAvatar } from "@/components/players/PlayerAvatar";
import { auctionMoney } from "@/lib/format";
import type { ViewerTheme } from "./ViewerTools";
import styles from "./SoldCelebration.module.css";

interface SoldResult {
  playerName: string;
  teamName: string;
  price: number;
  photoUrl?: string | null;
}

export default function SoldCelebration({ sale, videoSrc, theme, onClose, controls }: {
  sale: SoldResult;
  videoSrc: string;
  theme: ViewerTheme;
  onClose: () => void;
  controls?: React.ReactNode;
}) {
  const card = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const separateMusic = videoSrc.endsWith("/score_01.mp4");
  const [sound, setSound] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [mediaError, setMediaError] = useState("");

  useEffect(() => {
    if (controls) return;
    // The server resumes the auction after 23 seconds even if playback stalls.
    const timeout = window.setTimeout(onClose, 23000);
    return () => window.clearTimeout(timeout);
  }, [onClose, controls]);

  useEffect(() => {
    const clip = video.current;
    const music = audio.current;
    if (!clip) return;
    const previous = document.activeElement as HTMLElement | null;
    closeButton.current?.focus();
    let mounted = true;
    clip.muted = separateMusic;
    void clip.play().catch(() => {
      if (!mounted) return;
      clip.muted = true;
      return clip.play().catch(() => {
        if (mounted) setMediaError("Tap Play video and sound to start playback.");
      });
    });
    void music?.play().catch(() => {
      // A click on the audio button can enable sound when autoplay is restricted.
    });
    return () => {
      mounted = false;
      clip.pause();
      music?.pause();
      if (previous?.isConnected) previous.focus();
    };
  }, [separateMusic]);

  function toggleSound() {
    const clip = video.current;
    const music = audio.current;
    if (!clip) return;
    if (sound) {
      if (music) music.pause();
      else clip.muted = true;
      return;
    }
    setMediaError("");
    clip.muted = separateMusic;
    void clip.play().catch(() => setMediaError("Video could not play. Tap to retry."));
    void music?.play().catch(() => setMediaError("Sound could not play. Tap to retry."));
  }

  return createPortal(<div className={styles.overlay}>
    <div className={styles.card} data-theme={theme} ref={card} data-celebration="cat-dance" role="dialog"
      aria-modal="true" aria-labelledby="sale-player-name" aria-describedby="sale-result" data-testid="sold-celebration"
      onKeyDown={event => {
        if (event.key === "Escape") {
          event.stopPropagation();
          if (!controls) onClose();
        }
        if (event.key !== "Tab") return;
        const buttons = card.current?.querySelectorAll("button");
        if (!buttons?.length) return;
        const first = buttons[0], last = buttons[buttons.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }}>
      <SaleFireworks/>
      <span className={styles.popper} aria-hidden="true">🎉</span>
      <span className={styles.popper} aria-hidden="true">🎉</span>
      {!controls && <button className={styles.close} ref={closeButton} onClick={onClose} aria-label="Close sold card">×</button>}
      <div className={styles.details}>
        <PlayerAvatar name={sale.playerName} imageUrl={sale.photoUrl} size="xl" shape="square"/>
        <ResultStamp sold/>
        <h2 id="sale-player-name">{sale.playerName}</h2>
        <div className={styles.winner}><small>Winning team</small><TeamName team={{name:sale.teamName}}/></div>
        <p id="sale-result" className={styles.price} data-testid="sold-price">{auctionMoney(sale.price)}</p>
        {controls}
      </div>
      <div className={styles.media}>
        <video ref={video} className={styles.video} src={videoSrc} playsInline preload="auto"
          onPlaying={() => {
            setPlaying(true);
            if (!separateMusic) setSound(!video.current?.muted);
          }}
          onVolumeChange={() => { if (!separateMusic) setSound(!video.current?.muted); }}
          onEnded={controls ? () => { setPlaying(false); audio.current?.pause(); } : onClose} onError={() => setMediaError("Video could not load.")}/>
        {separateMusic && <audio ref={audio} src="/media/auction/sold-celebration.mp3" preload="auto"
          onPlaying={() => setSound(true)} onPause={() => setSound(false)} onEnded={() => setSound(false)}/>}
        <button className={styles.audio} type="button" onClick={toggleSound}>
          {sound ? "Mute sound" : playing ? "Play sound" : "Play video and sound"}
        </button>
        {mediaError && <div className={styles.error} role="status">{mediaError}</div>}
      </div>
    </div>
  </div>, document.body);
}
