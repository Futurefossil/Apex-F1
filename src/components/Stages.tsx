import { useEffect, useRef, useState } from 'react';

export type Stage = 'build' | 'tunnel' | 'lap';

// Illustrative game numbers, not real engineering data.
const PARTS = {
  Engine: [['Standard', 0, 0, 0], ['Qualifying', 25, 0, 0]],
  Floor: [['Standard', 0, 0, 0], ['Venturi+', 0, 0.35, 0.02]],
  Bodywork: [['Standard', 0, 0, 0], ['Slim', 0, -0.1, -0.06]],
} as const;

const TRACKS: Record<string, number[][]> = {
  Speedway: [[150, 100], [650, 100], [730, 250], [650, 400], [150, 400], [70, 250]],
  Technical: [[100, 80], [380, 80], [420, 220], [560, 220], [620, 80], [730, 130], [700, 420], [450, 340], [250, 430], [90, 350]],
  Hairpin: [[90, 90], [710, 90], [720, 190], [260, 210], [260, 290], [720, 310], [710, 420], [90, 420]],
};

function segDist(x: number, y: number, a: number[], b: number[]) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
}

interface Perf { top: number; grip: number; }

function Lap({ perf, onRev }: { perf: Perf; onRev: (r: number) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [track, setTrack] = useState('Speedway');
  useEffect(() => {
    const ctx = ref.current!.getContext('2d')!;
    const pts = TRACKS[track];
    const keys = new Set<string>();
    const key = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow')) e.preventDefault();
      keys[e.type === 'keydown' ? 'add' : 'delete'](e.key.toLowerCase());
    };
    window.addEventListener('keydown', key);
    window.addEventListener('keyup', key);
    let x = pts[0][0], y = pts[0][1], v = 0;
    let h = Math.atan2(pts[1][1] - y, pts[1][0] - x);
    let next = 1, start = 0, best = 0, last = performance.now(), id = 0;
    const max = perf.top * 0.8;
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const on = (a: string, b: string) => keys.has(a) || keys.has(b);
      if (on('arrowup', 'w')) { v += 140 * (1 - v / max) * dt; start ||= now; }
      if (on('arrowdown', 's')) v -= 260 * dt;
      const off = Math.min(...pts.map((p, i) => segDist(x, y, p, pts[(i + 1) % pts.length]))) > 35;
      v = Math.max(0, v - (off ? v * 2 : 15) * dt);
      const turn = Number(on('arrowright', 'd')) - Number(on('arrowleft', 'a'));
      h += turn * Math.min(v / 40, 1) * Math.min(3.2, (perf.grip * 190) / Math.max(v, 1)) * dt;
      x = Math.max(0, Math.min(800, x + Math.cos(h) * v * dt));
      y = Math.max(0, Math.min(500, y + Math.sin(h) * v * dt));
      if (Math.hypot(x - pts[next][0], y - pts[next][1]) < 55) {
        if (next === 0) {
          const t = (now - start) / 1000;
          best = best ? Math.min(best, t) : t;
          start = now;
        }
        next = (next + 1) % pts.length;
      }
      onRev(v / max);

      ctx.fillStyle = '#14321f';
      ctx.fillRect(0, 0, 800, 500);
      ctx.beginPath();
      pts.forEach(([px, py]) => ctx.lineTo(px, py));
      ctx.closePath();
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#3a404a';
      ctx.lineWidth = 70;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.fillRect(pts[0][0] - 2, pts[0][1] - 35, 4, 70);
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(pts[next][0], pts[next][1], 6, 0, 7);
      ctx.fill();
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(h);
      ctx.fillStyle = '#00d2be';
      ctx.fillRect(-11, -5, 22, 10);
      ctx.fillStyle = '#000';
      for (const wx of [-10, 5]) for (const wy of [-9, 5]) ctx.fillRect(wx, wy, 6, 4);
      ctx.restore();
      ctx.fillStyle = '#fff';
      ctx.font = '16px monospace';
      ctx.fillText(`${Math.round(v / 0.8)} km/h   lap ${start ? ((now - start) / 1000).toFixed(1) : '0.0'}s   best ${best ? best.toFixed(2) : '-'}`, 14, 24);
      id = requestAnimationFrame(frame);
    };
    id = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener('keydown', key);
      window.removeEventListener('keyup', key);
      onRev(0);
    };
  }, [track, perf.top, perf.grip]);
  return (
    <div className="fixed inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-[#0b0d11]">
      <div className="flex gap-2">
        {Object.keys(TRACKS).map((t) => (
          <button key={t} onClick={(e) => { setTrack(t); e.currentTarget.blur(); }}
            className={`rounded px-3 py-1 text-sm ${t === track ? 'bg-teal-400 text-black' : 'bg-white/10'}`}>{t}</button>
        ))}
      </div>
      <canvas ref={ref} width={800} height={500} className="w-[min(800px,96vw)] rounded-lg" />
      <p className="text-xs text-slate-400">Arrows or WASD to drive. Follow the yellow dot.</p>
    </div>
  );
}

export function Stages({ stage, onStage, wing, onWing, air, onAir, onRev }: {
  stage: Stage; onStage: (s: Stage) => void; wing: number; onWing: (n: number) => void; onRev: (r: number) => void;
  air: number; onAir: (n: number) => void;
}) {
  const [pick, setPick] = useState<Record<string, number>>({ Engine: 0, Floor: 0, Bodywork: 0 });

  let power = 750, cl = 3 + wing * 0.05, cd = 0.9 + wing * 0.018;
  Object.entries(PARTS).forEach(([name, options]) => {
    const [, p, l, d] = options[pick[name]];
    power += p; cl += l; cd += d;
  });
  const top = Math.cbrt((2 * power * 745.7 * 0.9) / (1.225 * cd * 1.5)) * 3.6;
  const q = 0.5 * 1.225 * (air / 3.6) ** 2 * 1.5;
  const perf = { top, grip: 0.7 + cl * 0.2 };

  return (
    <>
      <nav className="fixed top-24 left-6 z-40 flex gap-1 rounded-lg bg-[#0f131a] p-1">
        {(['build', 'tunnel', 'lap'] as const).map((s, i) => (
          <button key={s} onClick={() => onStage(s)}
            className={`rounded px-3 py-1 text-xs text-white ${s === stage ? '!bg-teal-400 !text-black' : ''}`}>
            {i + 1}. {['Build', 'Wind tunnel', 'Lap run'][i]}
          </button>
        ))}
      </nav>
      {stage === 'lap' ? <Lap perf={perf} onRev={onRev} /> : (
        <section className="fixed top-36 left-6 z-10 w-60 space-y-2 rounded-xl bg-[#0f131a]/95 p-3 text-xs text-white">
          {stage === 'build' && Object.entries(PARTS).map(([name, options]) => (
            <label key={name} className="flex justify-between">{name}
              <select value={pick[name]} onChange={(e) => setPick({ ...pick, [name]: +e.target.value })} className="bg-[#171c25]">
                {options.map((o, i) => <option key={o[0]} value={i}>{o[0]}</option>)}
              </select>
            </label>
          ))}
          <label className="block">Rear wing angle: {wing > 0 ? '+' : ''}{wing}°
            <input type="range" min={-8} max={12} value={wing} onChange={(e) => onWing(+e.target.value)} className="f1-slider w-full" />
          </label>
          {stage === 'tunnel' && (
            <>
              <label className="block">Air speed: {air} km/h
                <input type="range" min={50} max={350} value={air} onChange={(e) => onAir(+e.target.value)} className="f1-slider w-full" />
              </label>
              <p>Downforce: {Math.round(q * cl)} N</p>
              <p>Drag: {Math.round(q * cd)} N</p>
              <p>Car colour: <span className="text-red-400">high</span> / <span className="text-green-400">neutral</span> / <span className="text-blue-400">low</span> pressure</p>
            </>
          )}
          <p>Est. top speed: {Math.round(top)} km/h</p>
        </section>
      )}
    </>
  );
}
