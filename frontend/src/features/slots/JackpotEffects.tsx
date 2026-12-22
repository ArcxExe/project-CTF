import { useEffect, useRef } from "react";

// Coordinates are expressed in a fixed-width playfield so the arcs scale with the reels.
export function JackpotEffects({speed}:{speed:number}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!ctx || !canvas) return;
    let height = 0;
    function resize() {
      if (!ctx || !canvas || !canvas.clientWidth) return;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      const scale = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = w*scale; canvas.height = h*scale;
      height = h/w*800;
      ctx.setTransform(canvas.width/800,0,0,canvas.height/height,0,0);
    }
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    const rng = Math.random;
    const coins = Array.from({length:72},(_,i)=>{
      const side = i%2 ? 1 : -1;
      return {
        x:400+side*(130+rng()*100), vy:340+rng()*530, vx:(rng()*360-80)*side,
        start:rng()*1.65, size:7+rng()*14, speed:6+rng()*8, tilt:rng()*Math.PI,
      };
    }).sort((a,b)=>a.size-b.size);
    const bursts = [[145,.26,0],[670,.21,.17],[400,.14,.61],[90,.52,1.03],[725,.54,1.25],[315,.22,1.66],[530,.24,1.87]];
    const sparks = bursts.flatMap(([x,y,start],i)=>Array.from({length:54},(_,j)=>{
      const angle = Math.PI * 2 * j / 54;
      const v = 74 + rng()*184;
      return {x,y,start,vx:Math.cos(angle)*v,vy:Math.sin(angle)*v,color:["#fff2ad","#70faff","#ff79ac"][i%3]};
    }));
    const gold = ctx.createLinearGradient(0,-1,0,1);
    ["#fffde1","#ffcd3e","#ff9300","#ffc832","#fff7a1"].forEach((c,i)=>gold.addColorStop(i/4,c));
    const started = performance.now();
    let id = 0;
    function paint(now:number) {
      if (!ctx) return;
      const elapsed = (now-started)*speed/1000;
      ctx.clearRect(0,0,800,height);
      ctx.globalCompositeOperation = "lighter";
      ctx.lineCap = "round";
      for (const spark of sparks) {
        const t = elapsed-spark.start;
        if (t<0 || t>.82) continue;
        ctx.globalAlpha = 1-(t/.82)**2;
        ctx.strokeStyle = spark.color;
        ctx.lineWidth = 2.6-t*2;
        ctx.beginPath();
        for (const k of [Math.max(0,t-.13),Math.max(0,t-.06),t]) {
          const distance = k*(1.55-.72*k);
          ctx.lineTo(spark.x+spark.vx*distance,spark.y*height+spark.vy*distance+104*k*k);
        }
        ctx.stroke();
        ctx.fillStyle = "#fffad8";
        ctx.fillRect(spark.x+spark.vx*t*(1.55-.72*t)-1.5,spark.y*height+spark.vy*t*(1.55-.72*t)+104*t*t-1.5,3,3);
      }
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      for (const coin of coins) {
        const t = elapsed-coin.start;
        if (t<0) continue;
        const y = height*.8-coin.vy*t+500*t*t;
        if (y>height+30) continue;
        ctx.save();
        ctx.translate(coin.x+coin.vx*t,y);
        ctx.rotate(coin.tilt+t*3);
        const face = Math.abs(Math.cos(coin.speed*t));
        ctx.scale(coin.size,coin.size);
        ctx.fillStyle="#bb5900";
        ctx.beginPath(); ctx.ellipse(.06,.05,face+.08,1,0,0,Math.PI*2); ctx.fill();
        ctx.scale(Math.max(.07,face),1);
        ctx.fillStyle=gold;
        ctx.strokeStyle="#ffdf59"; ctx.lineWidth=.09;
        ctx.beginPath(); ctx.arc(0,0,1,0,Math.PI*2); ctx.fill(); ctx.stroke();
        ctx.strokeStyle="#bd6300";
        ctx.beginPath(); ctx.arc(0,0,.78,0,Math.PI*2); ctx.stroke();
        ctx.fillStyle="#a34e00"; ctx.font="bold 1.3px Arial"; ctx.textAlign="center";
        ctx.fillText("7",0,.45);
        if (face>.96) {
          ctx.strokeStyle="#fffce9";
          ctx.lineWidth=.1;
          ctx.beginPath(); ctx.arc(0,0,.96,3.55,4.95); ctx.stroke();
        }
        ctx.restore();
      }
      if (elapsed<3.3) id = requestAnimationFrame(paint);
    }
    id = requestAnimationFrame(paint);
    return () => { cancelAnimationFrame(id); observer.disconnect(); };
  },[speed]);
  return <canvas aria-hidden="true" ref={ref}/>;
}
