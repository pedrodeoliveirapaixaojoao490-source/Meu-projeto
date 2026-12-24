import type { ClientMsg, GameEvent, MeState, Phase, ServerMsg, ZoneNet } from "./protocol";
import type { Difficulty } from "./rules";

/** Contrato do Socket.IO entre o jogo e o servidor de partidas. */
export const SOCKET_PATH = "/socket.io";
/** Sobe quando o formato muda, para o cliente antigo pedir atualização. */
export const NET_VERSION = 1;
/** Segundos que a vaga espera por quem perdeu a conexão. */
export const GRACE = { room: 30, match: 60 } as const;

export type RoomKind = "rapida" | "amigos";
export type RoomPhase = "espera" | "contagem" | "partida";

export interface RoomConfig {
  max: number;
  /** Bots ocupam os lugares vazios. */
  bots: boolean;
  level: Difficulty;
  /** Aparece na lista de salas abertas. */
  open: boolean;
}
export const ROOM_SIZES = [10, 25, 50] as const;
export const DEFAULT_ROOM: RoomConfig = { max: 50, bots: true, level: "normal", open: false };

export interface RoomPlayer {
  pid: string;
  name: string;
  level: number;
  char: string;
  host: boolean;
  ready: boolean;
  /** Conexão ativa agora. */
  on: boolean;
  /** Ainda de pé na partida em andamento. */
  playing: boolean;
}

export interface RoomState {
  code: string;
  kind: RoomKind;
  phase: RoomPhase;
  config: RoomConfig;
  players: RoomPlayer[];
  /** Seu identificador nesta sala. */
  you: string;
  /** Segundos até o avião sair, durante a contagem. */
  startsIn: number | null;
  alive: number;
}

export interface RoomBrief {
  code: string;
  host: string;
  players: number;
  max: number;
  bots: boolean;
  playing: boolean;
}

export interface Hello {
  online: number;
  room: RoomState | null;
  /** Há uma partida em andamento esperando por este jogador. */
  playing: boolean;
}

/** Mudanças que não podem se perder: fase, zona, estado próprio e eventos. */
export interface WorldPatch {
  t: number;
  ph?: Phase;
  z?: ZoneNet;
  me?: MeState;
  ev?: GameEvent[];
}

export type Bytes = ArrayBuffer | ArrayBufferView;
export type InitMsg = Extract<ServerMsg, { t: "init" }>;
export type SnapMsg = Extract<ServerMsg, { t: "snap" }>;
export type Reply<T extends object = object> = ({ ok: true } & T) | { ok: false; error: string };
type Ack<T extends object = object> = (r: Reply<T>) => void;

export interface ServerToClient {
  hello: (h: Hello) => void;
  online: (n: number) => void;
  room: (r: RoomState | null) => void;
  /** A partida da sala começou: abra a tela de jogo e peça `sync`. */
  go: () => void;
  init: (m: Omit<InitMsg, "loot">, loot: Bytes) => void;
  /** Posições em binário. Descartável: se a rede engasga, só o mais novo importa. */
  p: (frame: Bytes) => void;
  w: (patch: WorldPatch) => void;
  msg: (m: ServerMsg) => void;
  /** Sessão encerrada de propósito, com o motivo. */
  bye: (reason: string) => void;
}

export interface ClientToServer {
  quick: (cb: Ack) => void;
  create: (c: Partial<RoomConfig>, cb: Ack<{ code: string }>) => void;
  join: (code: string, cb: Ack<{ code: string }>) => void;
  leave: (cb: Ack) => void;
  list: (cb: Ack<{ rooms: RoomBrief[] }>) => void;
  ready: (on: boolean) => void;
  config: (c: Partial<RoomConfig>) => void;
  begin: (cb: Ack) => void;
  hold: () => void;
  kick: (pid: string) => void;
  /** Nome, nível ou visual mudou: o servidor relê o perfil. */
  renew: () => void;
  /** Recebe a partida inteira, no início e após cada reconexão. */
  sync: (cb: Ack) => void;
  /** Abandona a partida sem sair da sala. */
  quit: () => void;
  /** Movimento: x, y, z, vx, vz, yaw, pitch, flags, modo e correção, em inteiros. */
  s: (...n: number[]) => void;
  m: (m: ClientMsg) => void;
  rtt: (cb: () => void) => void;
}

/** Só os seis números do código, venha ele com espaço ou de um link. */
export function cleanCode(v: unknown): string {
  return typeof v === "string" ? v.replace(/\D/g, "").slice(0, 6) : "";
}
export const showCode = (c: string) => `${c.slice(0, 3)} ${c.slice(3)}`;
