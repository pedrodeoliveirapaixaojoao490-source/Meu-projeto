import type { ClientMsg, Vec3 } from "@/game/shared/protocol";

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const str = (v: unknown): v is string => typeof v === "string" && v.length < 32;
const vec = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every(num);

/**
 * Remonta uma mensagem vinda da internet só com campos conhecidos e números
 * válidos. Tudo que não couber no formato é descartado antes de tocar a partida.
 */
export function readMsg(raw: unknown): ClientMsg | null {
  if (!raw || typeof raw !== "object") return null;
  const m = raw as Record<string, unknown>;
  switch (m.t) {
    case "fire": {
      if (!vec(m.o) || !Array.isArray(m.e) || !Array.isArray(m.h)) return null;
      const e = m.e.slice(0, 15);
      return e.every(num) ? { t: "fire", o: m.o, e, h: m.h.slice(0, 12).filter(vec), rt: num(m.rt) ? m.rt : undefined } : null;
    }
    case "melee":
      return Array.isArray(m.h) ? { t: "melee", h: m.h.slice(0, 4).filter(num) } : null;
    case "throw":
      return str(m.i) && vec(m.o) && vec(m.v) ? { t: "throw", i: m.i, o: m.o, v: m.v } : null;
    case "use":
      return str(m.i) ? { t: "use", i: m.i } : null;
    case "slot":
      return num(m.s) ? { t: "slot", s: m.s } : null;
    case "drop":
      return num(m.s) ? { t: "drop", s: m.s } : null;
    case "pick":
      return num(m.id) ? { t: "pick", id: m.id } : null;
    case "view":
      return num(m.id) ? { t: "view", id: m.id } : null;
    case "fall":
      return num(m.v) ? { t: "fall", v: m.v } : null;
    case "emote":
      return num(m.n) ? { t: "emote", n: m.n & 3 } : null;
    case "reload":
    case "cancel":
    case "leap":
      return { t: m.t };
    default:
      return null;
  }
}
