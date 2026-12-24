"use client";

import { useEffect, useRef } from "react";
import type { GameClient } from "@/game/client/game";
import { HALF, POIS } from "@/game/shared/world/terrain";

const SIZE = HALF * 2;

function draw(g: CanvasRenderingContext2D, game: GameClient, W: number, H: number, cx: number, cz: number, span: number, full: boolean, now: number) {
  const m = game.map;
  const chart = game.chart;
  const k = chart.width / SIZE;
  const s = W / span;
  const X = (x: number) => (x - cx) * s + W / 2;
  const Y = (z: number) => (z - cz) * s + H / 2;
  g.fillStyle = "#205474";
  g.fillRect(0, 0, W, H);
  // só o trecho visível da carta, recortado à borda da ilha
  const x0 = Math.max(-HALF, cx - span / 2);
  const x1 = Math.min(HALF, cx + span / 2);
  const z0 = Math.max(-HALF, cz - (span * H) / W / 2);
  const z1 = Math.min(HALF, cz + (span * H) / W / 2);
  if (x1 > x0 && z1 > z0) g.drawImage(chart, (x0 + HALF) * k, (z0 + HALF) * k, (x1 - x0) * k, (z1 - z0) * k, X(x0), Y(z0), (x1 - x0) * s, (z1 - z0) * s);

  const z = m.zone;
  g.fillStyle = "rgba(196,84,24,0.42)";
  g.beginPath();
  g.rect(0, 0, W, H);
  g.moveTo(X(z.cx) + Math.max(0, z.r * s), Y(z.cz));
  g.arc(X(z.cx), Y(z.cz), Math.max(0, z.r * s), 0, Math.PI * 2, true);
  g.fill("evenodd");
  g.lineWidth = full ? 3 : 2.4;
  g.strokeStyle = "#f3b526";
  g.beginPath();
  g.arc(X(z.cx), Y(z.cz), Math.max(0, z.r * s), 0, 7);
  g.stroke();
  if (z.i < 6) {
    g.strokeStyle = "#fffaf0";
    g.lineWidth = full ? 3 : 2;
    g.beginPath();
    g.arc(X(z.nx), Y(z.nz), Math.max(1, z.nr * s), 0, 7);
    g.stroke();
    const d = Math.hypot(m.x - z.nx, m.z - z.nz);
    if (d > z.nr) {
      g.setLineDash([6, 5]);
      g.beginPath();
      g.moveTo(X(m.x), Y(m.z));
      g.lineTo(X(z.nx + ((m.x - z.nx) / d) * z.nr), Y(z.nz + ((m.z - z.nz) / d) * z.nr));
      g.stroke();
      g.setLineDash([]);
    }
  }
  for (const c of m.crates) {
    g.save();
    g.translate(X(c.x), Y(c.z));
    g.rotate(Math.PI / 4);
    g.fillStyle = "#1c1511";
    g.fillRect(-7, -7, 14, 14);
    g.fillStyle = "#d93d1a";
    g.fillRect(-4.5, -4.5, 9, 9);
    g.restore();
  }
  for (const q of m.shots) {
    const age = now - q.t;
    if (age > 2.4 || age < 0) continue;
    g.fillStyle = `rgba(217,61,26,${1 - age / 2.4})`;
    g.beginPath();
    g.arc(X(q.x), Y(q.z), 4 + age * 2, 0, 7);
    g.fill();
  }
  if (m.plane) {
    g.strokeStyle = "#fffaf0";
    g.lineWidth = 2;
    g.setLineDash([3, 6]);
    g.beginPath();
    g.moveTo(X(m.plane.x), Y(m.plane.z));
    g.lineTo(X(m.plane.x + m.plane.dx * 1500), Y(m.plane.z + m.plane.dz * 1500));
    g.stroke();
    g.setLineDash([]);
  }
  if (full) {
    g.font = `400 ${Math.round(W / 34)}px ${getComputedStyle(document.body).getPropertyValue("--font-londrina")}, sans-serif`;
    g.textAlign = "center";
    g.lineJoin = "round";
    for (const p of POIS) {
      g.strokeStyle = "#f2e5c6";
      g.lineWidth = 5;
      g.strokeText(p.name, X(p.x), Y(p.z) - 8);
      g.fillStyle = "#1c1511";
      g.fillText(p.name, X(p.x), Y(p.z) - 8);
    }
  }
  g.save();
  g.translate(X(m.x), Y(m.z));
  g.rotate(Math.PI - m.yaw);
  const a = full ? 12 : 9;
  g.fillStyle = "rgba(255,250,240,0.2)";
  g.beginPath();
  g.moveTo(0, 0);
  g.arc(0, 0, a * 4.6, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55);
  g.fill();
  g.beginPath();
  g.moveTo(0, -a * 1.2);
  g.lineTo(a * 0.82, a * 0.9);
  g.lineTo(0, a * 0.45);
  g.lineTo(-a * 0.82, a * 0.9);
  g.closePath();
  g.fillStyle = "#fffaf0";
  g.strokeStyle = "#1c1511";
  g.lineWidth = 3;
  g.stroke();
  g.fill();
  g.restore();
}

/** Minimapa e mapa completo, redesenhados fora do React. */
export function MapCanvas({ game, size, full, className = "" }: { game: GameClient; size: number; full?: boolean; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const g = c?.getContext("2d");
    if (!c || !g) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = c.height = Math.round(size * dpr);
    let raf = 0;
    let last = 0;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (t - last < (full ? 60 : 80)) return;
      last = t;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const high = game.map.plane && !full;
      if (full) draw(g, game, size, size, 0, 0, SIZE * 0.96, true, game.elapsed);
      else draw(g, game, size, size, game.map.x, game.map.z, high ? 760 : 300, false, game.elapsed);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [game, size, full]);
  return <canvas ref={ref} style={{ width: size, height: size }} className={`block ${className}`} />;
}

const MARKS: [number, string][] = [[0, "N"], [45, "NE"], [90, "L"], [135, "SE"], [180, "S"], [225, "SO"], [270, "O"], [315, "NO"]];

/** Fita de bússola no topo da tela. */
export function Compass({ game, width }: { game: GameClient; width: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const g = c?.getContext("2d");
    if (!c || !g) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const H = 30;
    c.width = width * dpr;
    c.height = H * dpr;
    const font = getComputedStyle(document.body).getPropertyValue("--font-londrina");
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, width, H);
      const deg = (((180 - (game.map.yaw * 180) / Math.PI) % 360) + 360) % 360;
      const ppd = width / 130;
      g.textAlign = "center";
      g.shadowColor = "rgba(0,0,0,0.9)";
      g.shadowBlur = 3;
      const put = (d: number) => {
        let o = d - deg;
        if (o > 180) o -= 360;
        if (o < -180) o += 360;
        return width / 2 + o * ppd;
      };
      g.fillStyle = "#f2e5c6";
      for (let d = 0; d < 360; d += 15) {
        const x = put(d);
        if (x < 4 || x > width - 4) continue;
        g.globalAlpha = 1 - Math.abs(x - width / 2) / (width / 1.7);
        g.fillRect(x - 0.75, 0, 1.5, d % 45 ? 5 : 8);
      }
      for (const [d, t] of MARKS) {
        const x = put(d);
        if (x < 8 || x > width - 8) continue;
        g.globalAlpha = Math.max(0.25, 1 - Math.abs(x - width / 2) / (width / 1.7));
        g.font = `${t.length === 1 ? "900 21px" : "400 16px"} ${font}, sans-serif`;
        g.fillText(t, x, 27);
      }
      g.globalAlpha = 1;
      g.fillStyle = "#d93d1a";
      g.beginPath();
      g.moveTo(width / 2 - 5, 0);
      g.lineTo(width / 2 + 5, 0);
      g.lineTo(width / 2, 7);
      g.fill();
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [game, width]);
  return <canvas ref={ref} style={{ width, height: 30 }} aria-hidden="true" />;
}

/** Mira que abre com a dispersão real da arma. */
export function Crosshair({ game }: { game: GameClient }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    let shown = 12;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const el = ref.current;
      if (!el) return;
      const px = (game.spread / ((game.camera.fov * Math.PI) / 180)) * window.innerHeight;
      shown += (Math.min(90, Math.max(4, px)) - shown) * 0.35;
      el.style.setProperty("--mira", game.onTarget ? "#ff4a26" : "#fffaf0");
      const [u, d, l, r] = el.children as unknown as HTMLElement[];
      u.style.transform = `translate(-50%, ${-shown - 9}px)`;
      d.style.transform = `translate(-50%, ${shown}px)`;
      l.style.transform = `translate(${-shown - 9}px, -50%)`;
      r.style.transform = `translate(${shown}px, -50%)`;
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [game]);
  const b = "absolute bg-(--mira) shadow-[0_0_2px_#000,0_0_1px_#000]";
  return (
    <div ref={ref} className="absolute top-1/2 left-1/2 size-0" aria-hidden="true">
      <i className={`${b} h-[9px] w-[2px]`} />
      <i className={`${b} h-[9px] w-[2px]`} />
      <i className={`${b} h-[2px] w-[9px]`} />
      <i className={`${b} h-[2px] w-[9px]`} />
      <i className="absolute size-[3px] -translate-1/2 bg-(--mira) shadow-[0_0_2px_#000]" />
    </div>
  );
}
