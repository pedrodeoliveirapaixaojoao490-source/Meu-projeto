import { clamp, wrapAngle } from "./math";
import type { Bytes } from "./net";
import { type LootNet, PL } from "./protocol";

/**
 * Formato binário do que mais trafega: posições (20 vezes por segundo) e itens
 * do mapa. Ocupa uma fração do JSON equivalente, o que faz diferença no 4G.
 */
const HEAD = 12;
const ROW = 13;
const LOOT = 11;
/** Resolução: 2 cm para posições, 5 cm para a zona. */
const POS = 50;
const ZONE = 20;

export interface Frame {
  time: number;
  alive: number;
  cx: number;
  cz: number;
  r: number;
  /** Mesmo vetor plano de `PL` usado nos retratos. */
  pl: number[];
}

const i16 = (v: number) => clamp(Math.round(v), -32768, 32767);
const view = (b: Bytes) => (b instanceof ArrayBuffer ? new DataView(b) : new DataView(b.buffer, b.byteOffset, b.byteLength));

export function packFrame(time: number, alive: number, zone: { cx: number; cz: number; r: number }, pl: number[]): Uint8Array {
  const n = Math.min(255, pl.length / PL.size);
  const out = new Uint8Array(HEAD + n * ROW);
  const v = view(out);
  v.setUint32(0, Math.max(0, Math.round(time * 1000)));
  v.setUint8(4, alive);
  v.setUint8(5, n);
  v.setInt16(6, i16(zone.cx * ZONE));
  v.setInt16(8, i16(zone.cz * ZONE));
  v.setUint16(10, clamp(Math.round(zone.r * ZONE), 0, 65535));
  for (let i = 0; i < n; i++) {
    const o = i * PL.size;
    const p = HEAD + i * ROW;
    const gear = pl[o + PL.gear];
    v.setUint8(p, pl[o + PL.id]);
    v.setInt16(p + 1, i16(pl[o + PL.x] * POS));
    v.setInt16(p + 3, i16(pl[o + PL.y] * POS));
    v.setInt16(p + 5, i16(pl[o + PL.z] * POS));
    v.setInt16(p + 7, i16(wrapAngle(pl[o + PL.yaw]) * 10000));
    v.setInt8(p + 9, clamp(Math.round(pl[o + PL.pitch] * 80), -127, 127));
    v.setUint8(p + 10, pl[o + PL.flags]);
    v.setUint8(p + 11, pl[o + PL.mode] | ((gear >> 2) << 3) | ((gear & 3) << 5));
    v.setUint8(p + 12, pl[o + PL.weapon]);
  }
  return out;
}

export function readFrame(b: Bytes): Frame {
  const v = view(b);
  const n = v.getUint8(5);
  const pl: number[] = [];
  for (let i = 0; i < n; i++) {
    const p = HEAD + i * ROW;
    const k = v.getUint8(p + 11);
    pl.push(
      v.getUint8(p), v.getInt16(p + 1) / POS, v.getInt16(p + 3) / POS, v.getInt16(p + 5) / POS,
      v.getInt16(p + 7) / 10000, v.getInt8(p + 9) / 80, v.getUint8(p + 10),
      k & 7, v.getUint8(p + 12), ((k >> 3) & 3) * 4 + ((k >> 5) & 3),
    );
  }
  return { time: v.getUint32(0) / 1000, alive: v.getUint8(4), cx: v.getInt16(6) / ZONE, cz: v.getInt16(8) / ZONE, r: v.getUint16(10) / ZONE, pl };
}

export function packLoot(list: LootNet[]): Uint8Array {
  const out = new Uint8Array(list.length * LOOT);
  const v = view(out);
  list.forEach((l, i) => {
    const p = i * LOOT;
    v.setUint16(p, l.id);
    v.setUint8(p + 2, l.i);
    v.setUint16(p + 3, l.n);
    v.setInt16(p + 5, i16(l.x * POS));
    v.setInt16(p + 7, i16(l.y * POS));
    v.setInt16(p + 9, i16(l.z * POS));
  });
  return out;
}

export function readLoot(b: Bytes): LootNet[] {
  const v = view(b);
  const out: LootNet[] = [];
  for (let p = 0; p + LOOT <= v.byteLength; p += LOOT) {
    out.push({ id: v.getUint16(p), i: v.getUint8(p + 2), n: v.getUint16(p + 3), x: v.getInt16(p + 5) / POS, y: v.getInt16(p + 7) / POS, z: v.getInt16(p + 9) / POS });
  }
  return out;
}
