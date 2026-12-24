"use client";

import { useEffect, useState } from "react";
import { BRAND } from "@/game/brand";
import type { ThumbStudio } from "@/game/client/thumbs";
import { cleanCode, ROOM_SIZES, type RoomBrief, type RoomConfig, type RoomPlayer, type RoomState, showCode } from "@/game/shared/net";
import { type Difficulty, DIFFICULTY } from "@/game/shared/rules";
import { errorText } from "@/lib/api";
import { copyText, shareLink } from "@/lib/share";
import { useCountdown } from "@/lib/useCountdown";
import { Face, Sheet } from "./Panels";
import { Btn, Icon, Segment, Spinner, Toggle } from "./ui";

type Bots = "sem" | Difficulty;
const BOTS: readonly (readonly [Bots, string])[] = [["sem", "Sem bots"], ["facil", "Bots fáceis"], ["normal", "Normais"], ["dificil", "Difíceis"]];

function Passenger({ p, you, lead, studio, onKick }: { p: RoomPlayer; you: boolean; lead: boolean; studio: ThumbStudio | null; onKick: () => void }) {
  const tag = !p.on ? "Reconectando" : p.playing ? "Na partida" : p.host ? "Lidera a sala" : p.ready ? "Pronto" : "Esperando";
  return (
    <li className={`cut flex h-12 items-center gap-2.5 ${you ? "bg-ink3" : "bg-ink2"} ${p.on ? "" : "opacity-60"}`}>
      <Face id={p.char} studio={studio} className="size-12" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] leading-tight font-semibold">{p.name}</span>
        <span className={`block truncate text-[13px] leading-tight ${p.on && (p.ready || p.host) ? "text-ipe" : "text-paper2"}`}>{tag}, nível {p.level}</span>
      </span>
      {lead && !you && (
        <button type="button" aria-label={`Remover ${p.name} da sala`} onClick={onKick} className="grid size-12 shrink-0 place-items-center text-paper2 hover:bg-urucum2 hover:text-paper">
          <Icon n="fechar" s={14} />
        </button>
      )}
    </li>
  );
}

/** Sala de amigos: convite, passageiros, regras da partida e largada. */
export function RoomPanel({ room, startsAt, studio, online, onReady, onConfig, onBegin, onHold, onKick, onLeave, onDress, onToast }: {
  room: RoomState;
  startsAt: number | null;
  studio: ThumbStudio | null;
  online: boolean;
  onReady: (on: boolean) => void;
  onConfig: (c: Partial<RoomConfig>) => void;
  onBegin: () => void;
  onHold: () => void;
  onKick: (pid: string) => void;
  onLeave: () => void;
  onDress: () => void;
  onToast: (t: string) => void;
}) {
  const left = useCountdown(startsAt);
  const me = room.players.find((p) => p.pid === room.you);
  const lead = me?.host ?? false;
  const guests = room.players.filter((p) => !p.host);
  const ready = guests.filter((p) => p.ready).length;
  const { config: c } = room;
  const counting = room.phase === "contagem";
  const alone = !c.bots && room.players.length < 2;

  const invite = async () => {
    const url = `${window.location.origin}/?sala=${room.code}`;
    const how = await shareLink(BRAND.name, `Entra na minha sala do ${BRAND.name}. Código: ${showCode(room.code)}`, url);
    if (how === "copiado") onToast("Convite copiado. Cole na conversa com os amigos");
  };
  const copy = async () => onToast((await copyText(room.code)) ? "Código copiado" : `Código da sala: ${showCode(room.code)}`);

  return (
    <>
      <div className="anim-rise cut-l grain absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-[max(1rem,env(safe-area-inset-left))] w-[min(35%,21rem)] bg-ink/92 p-3.5 lg:bottom-8 lg:left-8 lg:p-5">
        <p className="text-[13px] font-semibold text-paper2">Código da sala</p>
        <button type="button" onClick={() => void copy()} aria-label={`Copiar código ${showCode(room.code)}`} className="font-display text-[clamp(2.7rem,13vh,4.4rem)] leading-none font-black text-ipe tabular-nums">
          {showCode(room.code)}
        </button>
        <Btn kind="papel" className="mt-2.5 w-full" onClick={() => void invite()}>Convidar amigos</Btn>
        <Btn kind="tinta" className="mt-2 w-full bg-ink3" onClick={onDress}><Icon n="bau" s={18} /> Trocar visual</Btn>
        {lead && <div className="mt-1.5"><Toggle label="Aberta a todos" value={c.open} onChange={(open) => onConfig({ open })} /></div>}
      </div>

      <section aria-label="Sala de amigos" className="anim-slide cut-l grain absolute inset-y-3 right-[max(0.75rem,env(safe-area-inset-right))] flex w-[min(60%,54rem)] flex-col gap-2.5 bg-ink p-4 lg:inset-y-6 lg:gap-4 lg:p-6">
        <header className="flex items-center justify-between gap-3">
          <h2 className="font-display text-[clamp(1.7rem,7vh,3.2rem)] leading-none font-black">Sala de amigos</h2>
          <span className="flex items-center gap-3">
            <span className="font-display text-2xl leading-none tabular-nums">{room.players.length}/{c.max}</span>
            <Btn kind="tinta" size="s" className="bg-ink3" onClick={onLeave}><Icon n="sair" s={16} /> Sair</Btn>
          </span>
        </header>
        <ul className="scroll-ink grid min-h-0 flex-1 grid-cols-2 content-start gap-1.5 pr-1 lg:gap-2">
          {room.players.map((p) => <Passenger key={p.pid} p={p} you={p.pid === room.you} lead={lead && !counting} studio={studio} onKick={() => onKick(p.pid)} />)}
        </ul>
        {lead ? (
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,2.1fr)] gap-2">
            <Segment label="Lugares na partida" small value={c.max} onChange={(max) => onConfig({ max })} options={ROOM_SIZES.map((n) => [n, String(n)] as const)} />
            <Segment<Bots> label="Bots nos lugares vazios" small value={c.bots ? c.level : "sem"} onChange={(b) => onConfig(b === "sem" ? { bots: false } : { bots: true, level: b })} options={BOTS} />
          </div>
        ) : (
          <p className="text-[13px] text-paper2">{c.max} lugares. {c.bots ? `Bots completam a partida, dificuldade ${DIFFICULTY[c.level].label.toLowerCase()}.` : "Só jogadores, sem bots."}</p>
        )}
        <footer className="flex items-center gap-3">
          {room.phase === "partida" ? (
            <p className="cut flex h-14 flex-1 items-center justify-center bg-ink2 px-4 text-center text-[15px] font-semibold">Partida em andamento: {room.alive} vivos. A próxima sai com você.</p>
          ) : lead ? (
            <>
              <span className="min-w-24 text-[13px] leading-tight font-semibold text-paper2">{guests.length ? `${ready} de ${guests.length} ${guests.length === 1 ? "pronto" : "prontos"}` : "Chame alguém ou jogue com bots"}</span>
              {counting ? (
                <Btn kind="papel" size="g" className="flex-1" onClick={onHold}>Cancelar, sai em {left ?? 5}</Btn>
              ) : (
                <Btn kind="forte" size="g" className="flex-1" disabled={!online || alone} onClick={onBegin}>{alone ? "Faltam jogadores" : "Começar partida"}</Btn>
              )}
            </>
          ) : counting ? (
            <p className="cut flex h-14 flex-1 items-center justify-center bg-ipe font-display text-3xl leading-none text-ink">Avião sai em {left ?? 5}</p>
          ) : (
            <Btn kind={me?.ready ? "papel" : "forte"} size="g" className="flex-1" disabled={!online} onClick={() => onReady(!me?.ready)}>
              {me?.ready ? <><Icon n="certo" s={22} /> Pronto, esperando o líder</> : "Estou pronto"}
            </Btn>
          )}
        </footer>
      </section>
    </>
  );
}

const PAD = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "x"];

/** Entrar por código (teclado próprio, sem o do Android cobrir a tela) ou por uma sala aberta. */
export function JoinPanel({ onJoin, onList, onClose }: { onJoin: (code: string) => Promise<unknown>; onList: () => Promise<RoomBrief[]>; onClose: () => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rooms, setRooms] = useState<RoomBrief[] | null>(null);

  useEffect(() => {
    let live = true;
    const load = () => onList().then((r) => live && setRooms(r)).catch(() => live && setRooms((r) => r ?? []));
    void load();
    const t = setInterval(load, 4000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [onList]);

  const enter = async (c: string) => {
    setBusy(true);
    try {
      await onJoin(c);
    } catch (e) {
      setError(errorText(e));
      setCode("");
    }
    setBusy(false);
  };
  const type = (raw: string) => {
    if (busy) return;
    const c = cleanCode(raw);
    setCode(c);
    setError(null);
    if (c.length === 6) void enter(c);
  };

  return (
    <Sheet title="Entrar em uma sala" onClose={onClose}>
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-4 lg:gap-8">
        <div className="flex min-h-0 flex-col gap-2">
          <input aria-label="Código da sala" inputMode="none" autoFocus autoComplete="off" placeholder="000 000" value={code.length > 3 ? showCode(code) : code} onChange={(e) => type(e.target.value)} className="cut h-[clamp(2.8rem,13vh,4.5rem)] w-full shrink-0 bg-paper text-center font-display text-[clamp(2rem,10vh,3.4rem)] leading-none tracking-[0.06em] text-ink tabular-nums placeholder:text-ink/45" />
          <div className="grid min-h-0 flex-1 grid-cols-3 gap-1.5 lg:max-h-80">
            {PAD.map((k, i) => k === "" ? <span key={i} /> : (
              <button key={i} type="button" disabled={busy} aria-label={k === "x" ? "Apagar" : k} onClick={() => type(k === "x" ? code.slice(0, -1) : code + k)} className="cut grid min-h-9 place-items-center bg-ink3 font-display text-[1.7rem] leading-none hover:bg-paper hover:text-ink active:bg-paper2 active:text-ink">
                {k === "x" ? <Icon n="voltar" s={20} /> : k}
              </button>
            ))}
          </div>
          <p role="status" className="min-h-[2.4em] text-[13px] leading-tight font-medium">{busy ? <Spinner>Procurando a sala</Spinner> : error ?? "O líder vê o código na tela da sala."}</p>
        </div>
        <div className="flex min-h-0 flex-col gap-2">
          <h3 className="font-display text-2xl leading-none">Salas abertas</h3>
          <div className="scroll-ink min-h-0 flex-1 pr-1">
            {!rooms ? (
              <Spinner>Buscando salas</Spinner>
            ) : rooms.length === 0 ? (
              <p className="text-[15px] leading-snug text-paper2">Nenhuma sala aberta agora. Crie a sua e marque “Aberta a todos” para ela aparecer aqui.</p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {rooms.map((r) => (
                  <li key={r.code}>
                    <button type="button" disabled={busy} onClick={() => void enter(r.code)} className="cut flex h-14 w-full items-center gap-3 bg-ink2 px-3 text-left hover:bg-ink3">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] leading-tight font-semibold">{r.host}</span>
                        <span className="block text-[13px] leading-tight text-paper2">{r.playing ? "Em partida" : r.bots ? "Com bots" : "Só jogadores"}</span>
                      </span>
                      <span className="font-display text-2xl leading-none tabular-nums">{r.players}/{r.max}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </Sheet>
  );
}
