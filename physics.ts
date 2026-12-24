import { clamp, damp, lerp } from "./math";
import { AIR, BODY, MODE, SPEED } from "./rules";
import type { World } from "./world/world";

export interface Mover {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  mode: number;
  grounded: boolean;
  crouch: boolean;
  aim: boolean;
  sprint: boolean;
  swim: boolean;
}

/** Altura em que o corpo flutua quando o fundo é mais baixo que isso. */
export const FLOAT_Y = -1.15;
const LIMIT = 592;

export function eyeHeight(m: { crouch: boolean }): number {
  return m.crouch ? BODY.eyeCrouch : BODY.eye;
}

export function groundSpeed(m: Mover, weight: number, perk: number, healing: boolean): number {
  if (m.swim) return SPEED.swim;
  let s: number = m.sprint && !m.aim && !m.crouch ? SPEED.sprint : SPEED.run;
  if (m.crouch) s = SPEED.crouch;
  else if (m.aim) s = SPEED.aim;
  if (healing) s = Math.min(s, SPEED.heal);
  if (m.y < -0.35) s *= 0.62;
  return s * weight * perk;
}

/**
 * Passo de caminhada com colisão, degraus, rampas e água. (wx, wz) é a direção
 * desejada no mundo, com módulo de 0 a 1. Devolve a velocidade de impacto ao
 * tocar o chão (0 se não houve queda).
 */
export function moveGround(
  w: World, b: Mover, wx: number, wz: number, speed: number, jump: boolean, dt: number,
): number {
  const accel = (b.grounded ? 48 : 10) * dt;
  const ex = wx * speed - b.vx;
  const ez = wz * speed - b.vz;
  const el = Math.sqrt(ex * ex + ez * ez);
  if (el > accel) {
    b.vx += (ex / el) * accel;
    b.vz += (ez / el) * accel;
  } else {
    b.vx += ex;
    b.vz += ez;
  }
  if (jump && b.grounded && !b.swim) {
    b.vy = BODY.jump;
    b.grounded = false;
  }
  const h = b.crouch ? BODY.hCrouch : BODY.h;
  const n = Math.max(1, Math.ceil((Math.sqrt(b.vx * b.vx + b.vz * b.vz) * dt) / 0.3));
  const sdt = dt / n;
  let impact = 0;
  for (let i = 0; i < n; i++) {
    const px = b.x;
    const pz = b.z;
    const step = b.grounded ? BODY.step : 0.34;
    b.x = clamp(b.x + b.vx * sdt, -LIMIT, LIMIT);
    b.z = clamp(b.z + b.vz * sdt, -LIMIT, LIMIT);
    w.resolve(b, BODY.r, h, step);
    let floor = w.supportAt(b.x, b.z, b.y, BODY.r * 0.6, step);
    // encosta íngreme demais: não sobe
    if (b.grounded && floor - b.y > 0.05) {
      const run = Math.sqrt((b.x - px) * (b.x - px) + (b.z - pz) * (b.z - pz));
      if (floor - w.heightAt(b.x, b.z) < 0.02 && floor - b.y > run * 1.45) {
        b.x = px;
        b.z = pz;
        floor = w.supportAt(b.x, b.z, b.y, BODY.r * 0.6, step);
      }
    }
    b.swim = floor < FLOAT_Y + 0.05 && b.y < FLOAT_Y + 0.4;
    floor = Math.max(floor, FLOAT_Y);
    b.vy = Math.max(-58, b.vy - BODY.gravity * sdt);
    let ny = b.y + b.vy * sdt;
    if (b.vy > 0) {
      const roof = w.ceilingAt(b.x, b.z, b.y + h * 0.6, BODY.r * 0.7);
      if (ny + h > roof) {
        ny = roof - h;
        b.vy = 0;
      }
    }
    if (ny <= floor || (b.grounded && b.vy <= 0 && ny - floor < 0.42)) {
      if (!b.grounded) impact = Math.max(impact, -b.vy);
      ny = floor;
      b.vy = 0;
      b.grounded = true;
    } else b.grounded = false;
    b.y = ny;
  }
  return impact;
}

/** Queda livre e paraquedas. Muda `mode` ao abrir e ao pousar. */
export function moveAir(w: World, b: Mover, wx: number, wz: number, open: boolean, dt: number) {
  const ground = Math.max(FLOAT_Y, w.supportAt(b.x, b.z, b.y, 0.3, 0.6));
  const dive = clamp(-b.pitch / 1.05, 0, 1);
  if (b.mode === MODE.fall) {
    b.vy = damp(b.vy, -lerp(AIR.fall, AIR.dive, dive), 1.2, dt);
    const hs = AIR.hFall * (1 - dive * 0.3);
    b.vx = damp(b.vx, wx * hs, 1.7, dt);
    b.vz = damp(b.vz, wz * hs, 1.7, dt);
    if (open || b.y - ground < AIR.autoOpen) b.mode = MODE.chute;
  } else {
    b.vy = damp(b.vy, -lerp(AIR.glide, AIR.glideFast, dive), 2.8, dt);
    b.vx = damp(b.vx, wx * AIR.hGlide, 1.6, dt);
    b.vz = damp(b.vz, wz * AIR.hGlide, 1.6, dt);
  }
  b.x = clamp(b.x + b.vx * dt, -LIMIT, LIMIT);
  b.z = clamp(b.z + b.vz * dt, -LIMIT, LIMIT);
  if (b.y - ground < 24) w.resolve(b, BODY.r, BODY.h, 0.6);
  b.y += b.vy * dt;
  const land = Math.max(FLOAT_Y, w.supportAt(b.x, b.z, b.y, 0.3, 1.2));
  if (b.y <= land + 0.05) {
    b.y = land;
    b.vy = 0;
    b.vx *= 0.3;
    b.vz *= 0.3;
    b.mode = MODE.ground;
    b.grounded = true;
  }
}

/** Partes do corpo: 0 tronco, 1 cabeça, 2 pernas. */
export const PART = { body: 0, head: 1, leg: 2 } as const;
export const PART_MUL = [1, 1, 0.8];

/** Interseção de um raio com o corpo de um jogador. */
export function rayBody(
  ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number,
  px: number, py: number, pz: number, crouch: boolean,
): { t: number; part: number } | null {
  const rx = ox - px;
  const rz = oz - pz;
  let best = max;
  let part = -1;
  // cabeça: esfera
  const hy = oy - (py + (crouch ? 1.1 : 1.62));
  const b = rx * dx + hy * dy + rz * dz;
  const c = rx * rx + hy * hy + rz * rz - 0.17 * 0.17;
  const disc = b * b - c;
  if (disc > 0) {
    const t = -b - Math.sqrt(disc);
    if (t > 0 && t < best) {
      best = t;
      part = PART.head;
    }
  }
  const tube = (r: number, y0: number, y1: number, id: number) => {
    const A = dx * dx + dz * dz;
    if (A < 1e-8) return;
    const B = rx * dx + rz * dz;
    const D = B * B - A * (rx * rx + rz * rz - r * r);
    if (D <= 0) return;
    const t = (-B - Math.sqrt(D)) / A;
    if (t <= 0 || t >= best) return;
    const y = oy + dy * t;
    if (y >= y0 && y <= y1) {
      best = t;
      part = id;
    }
  };
  const mid = py + (crouch ? 0.5 : 0.86);
  tube(0.31, mid, py + (crouch ? 0.98 : 1.48), PART.body);
  tube(0.26, py, mid, PART.leg);
  return part < 0 ? null : { t: best, part };
}
