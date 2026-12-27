import { useEffect, useRef } from "react";
import styles from "./SoldCelebration.module.css";

export function SaleFireworks() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const colors = ["#ffbb22","#fb457c","#14cba7","#458dff","#bc67ff","#ff7842"];
    const particles: {x:number; y:number; vx:number; vy:number; color:string; spark:boolean; life:number}[] = [];
    let width = 0, height = 0, frame = 0, last = 0, nextBurst = 0, nextPop = 0;
    const observer = new ResizeObserver(() => {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const scale = Math.min(devicePixelRatio, 2);
      canvas.width = width * scale;
      canvas.height = height * scale;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
    });
    observer.observe(canvas);
    function burst(x:number, y:number, direction:number) {
      const spark = direction === 0;
      const color = colors[Math.floor(Math.random()*colors.length)];
      for (let i=0; i<48; i++) {
        const angle = spark ? i*Math.PI/24 : Math.random()*.95+.2;
        const speed = spark ? 50+Math.random()*150 : 250+Math.random()*550;
        particles.push({x,y, spark, color:spark ? color : colors[i%colors.length],
          vx: Math.cos(angle)*speed*(direction || 1),
          vy: spark ? Math.sin(angle)*speed : -Math.sin(angle)*speed-height*.55,
          life: spark ? 1 : 2.6});
      }
    }
    const draw = (time:number) => {
      const dt = Math.min(.04,(time-last)/1000);
      last = time;
      if (width && time >= nextPop) {
        burst(20,height-24,1);
        burst(width-20,height-24,-1);
        nextPop = time+3050;
      }
      if (width && time >= nextBurst) {
        burst(width*(.08+Math.random()*.84),height*(.08+Math.random()*.28),0);
        nextBurst = time+650;
      }
      ctx.clearRect(0,0,width,height);
      for (let i=particles.length-1;i>=0;i--) {
        const p = particles[i];
        p.life -= dt;
        if (p.life<=0 || p.y>height+10) { particles.splice(i,1); continue; }
        p.x += p.vx*dt;
        p.y += p.vy*dt;
        p.vy += (p.spark ? 95 : 850)*dt;
        p.vx *= Math.exp(-dt*(p.spark ? .6 : 1.5));
        ctx.save();
        ctx.translate(p.x,p.y);
        ctx.globalAlpha = Math.min(.84,p.life);
        ctx.fillStyle = p.color;
        if (p.spark) {
          ctx.rotate(Math.atan2(p.vy,p.vx));
          ctx.fillRect(-10,0,12,2);
          ctx.fillStyle = "white";
          ctx.fillRect(1,0,3,2);
        } else {
          ctx.rotate(p.life*9+i);
          ctx.fillRect(-5,-2,10,5*Math.sin(p.life*12+i));
        }
        ctx.restore();
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, []);
  return <canvas ref={ref} className={styles.fireworks} aria-hidden="true"/>;
}
