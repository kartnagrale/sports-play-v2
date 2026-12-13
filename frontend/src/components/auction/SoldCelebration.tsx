"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { auctionMoney } from "./ViewerAuctionBoard";
import styles from "./SoldCelebration.module.css";

export interface SoldResult { playerName: string; teamName: string; price: number }

export default function SoldCelebration({ sale, videoSrc, onClose }: { sale: SoldResult; videoSrc: string; onClose: () => void }) {
  const card = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const usesSeparateSong = videoSrc.endsWith("/score_01.mp4");
  const [songPlaying, setSongPlaying] = useState(false);
  const [clipMuted, setClipMuted] = useState(true);
  const [mediaError, setMediaError] = useState("");
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const soundPlaying = usesSeparateSong ? songPlaying : videoPlaying && !clipMuted;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(preference.matches);
    sync(); preference.addEventListener("change", sync);
    closeButton.current?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "Tab") {
        const buttons = card.current?.querySelectorAll<HTMLButtonElement>("button");
        if (!buttons?.length) return;
        const first = buttons[0], last = buttons[buttons.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", keydown);
    // Browser autoplay policy may block sound. Keep the explicit play control.
    const music = audio.current;
    const clip = video.current;
    if (!preference.matches) void clip?.play().catch(() => {});
    void music?.play().catch(() => {});
    const timeout = window.setTimeout(onClose, 22000);
    return () => {
      clearTimeout(timeout); music?.pause(); clip?.pause();
      document.removeEventListener("keydown", keydown);
      preference.removeEventListener("change", sync);
      if (previous?.isConnected) previous.focus();
    };
  }, [onClose]);

  useEffect(() => {
    const surface = canvas.current, element = card.current;
    const ctx = surface?.getContext("2d");
    if (!surface || !element || !ctx || reducedMotion) return;
    let width=0, height=0, frame=0, last=0, burstAt=0;
    const particles: { x:number; y:number; vx:number; vy:number; life:number; color:string }[] = [];
    const colors=["#ffd36a", "#fff3c4", "#ff9f43", "#ff7043"];
    const resize=()=>{ const box=element.getBoundingClientRect(); width=box.width; height=box.height; const dpr=Math.min(devicePixelRatio||1,2); surface.width=width*dpr; surface.height=height*dpr; ctx.setTransform(dpr,0,0,dpr,0,0); };
    const observer=new ResizeObserver(resize); observer.observe(element); resize();
    const draw=(now:number)=>{
      const delta=Math.min((now-last)/16.67||1,3); last=now;
      if(now>=burstAt){
        burstAt=now+650; const x=width*(.15+Math.random()*.7),y=height*(.2+Math.random()*.55),color=colors[Math.floor(Math.random()*colors.length)];
        for(let i=0;i<64;i++){const angle=i/64*Math.PI*2,speed=1.5+Math.random()*4;particles.push({x,y,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,life:65+Math.random()*30,color});}
      }
      ctx.clearRect(0,0,width,height);
      for(let i=particles.length-1;i>=0;i--){const p=particles[i];p.life-=delta;if(p.life<=0){particles.splice(i,1);continue;}ctx.globalAlpha=Math.min(1,p.life/35);ctx.strokeStyle=p.color;ctx.lineWidth=1.3;ctx.beginPath();ctx.moveTo(p.x,p.y);p.x+=p.vx*delta;p.y+=p.vy*delta;p.vy+=.035*delta;ctx.lineTo(p.x,p.y);ctx.stroke();}
      ctx.globalAlpha=1; frame=requestAnimationFrame(draw);
    };
    frame=requestAnimationFrame(draw);
    return ()=>{cancelAnimationFrame(frame);observer.disconnect();ctx.clearRect(0,0,width,height);};
  }, [reducedMotion]);

  return createPortal(<div className={styles.overlay} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className={styles.card} ref={card} data-celebration="cat-dance" role="dialog" aria-modal="true" aria-labelledby="sale-player-name" aria-describedby="sale-result" data-testid="sold-celebration">
      <button className={styles.closeButton} ref={closeButton} onClick={onClose} aria-label="Close sold card">×</button>
      <button className={styles.audioToggle} type="button" onClick={() => {
        const clip = video.current;
        if (!clip) return;
        const song = audio.current;
        if (soundPlaying) {
          if (song) song.pause();
          else clip.muted = true;
          return;
        }
        setMediaError("");
        // Unmute and play in the click so browser autoplay restrictions still allow sound.
        clip.muted = usesSeparateSong;
        void clip.play().catch(() => {
          clip.muted = true;
          setMediaError("Video could not play. Tap to retry.");
        });
        void song?.play().catch(() => setMediaError("Sound could not play. Tap to retry."));
      }}>{soundPlaying ? "Mute sound" : videoPlaying ? "Play sound" : "Play video & sound"}</button>
      {usesSeparateSong && <audio ref={audio} src="/media/auction/sold-celebration.mp3" preload="auto"
        onPlaying={() => setSongPlaying(true)} onPause={() => setSongPlaying(false)}
        onEnded={() => setSongPlaying(false)} onError={() => setMediaError("Sound could not load. Tap to retry.")} />}
      <canvas ref={canvas} className={styles.celebrationLayer} aria-hidden="true" />
      <div className={styles.videoWrap} aria-hidden="true">
        <video ref={video} className={styles.saleVideo} src={videoSrc} muted loop playsInline preload="auto"
          onPlaying={() => setVideoPlaying(true)} onPause={() => setVideoPlaying(false)}
          onVolumeChange={event => setClipMuted(event.currentTarget.muted)}
          onError={() => setMediaError("Video could not load. Tap to retry.")} />
        <div className={styles.videoFade} />
      </div>
      {mediaError && <div className={styles.mediaError} role="status">{mediaError}</div>}
      <div className={styles.congrats}>CONGRATULATIONS</div>
      <h2 id="sale-player-name" className={styles.playerName}>{sale.playerName}</h2>
      <h1 className={styles.sold}>SOLD</h1>
      <p className={styles.team}>{sale.teamName}</p>
      <div id="sale-result" className={styles.price} data-testid="sold-price">{auctionMoney(sale.price)}</div>
    </div>
  </div>, document.body);
}
