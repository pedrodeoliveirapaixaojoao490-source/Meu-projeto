"use client";

import { type PointerEvent, useEffect, useRef, useState } from "react";
import { LobbyStage } from "@/game/client/lobby";
import type { Net, NetState } from "@/game/client/net";
import { EMOTES } from "@/game/client/render/character";
import type { Settings } from "@/game/client/settings";
import type { ThumbStudio } from "@/game/client/thumbs";
import { DAILY_COINS, type Me } from "@/game/shared/account";
import type { Difficulty } from "@/game/shared/rules";
import { api, errorText } from "@/lib/api";
import { lockLandscape, toggleFullscreen } from "@/lib/screen";
import { useCountdown } from "@/lib/useCountdown";
import { CatalogPanel, Coins, Face, ProfilePanel, RankingPanel, Sheet } from "./Panels";
import { JoinPanel, RoomPanel } from "./Room";
import { SettingsPanel } from "./SettingsPanel";
import { Bar, Btn, Icon, IconBtn, type IconName, Segment, Spinner } from "./ui";

type Panel = "loja" | "bau" | "personagens" | "perfil" | "ranking" | "config" | "entrar";
export type PlayMode = "online" | "offline";

const NAV: { id: Panel; label: string; icon: IconName; w: number; r: number }[] = [
  { id: "loja", label: "Loja", icon: "loja", w: 10.4, r: -0.7 },
  { id: "bau", label: "Baú", icon: "bau", w: 9.6, r: 0.5 },
  { id: "personagens", label: "Personagens", icon: "pessoa", w: 12.2, r: -0.4 },
  { id: "perfil", label: "Perfil", icon: "ficha", w: 9.9, r: 0.6 },
  { id: "ranking", label: "Ranking", icon: "trofeu", w: 11, r: -0.5 },
];

export function Lobby({ me, studio, stage, settings, touch, autoLevel, busy, net, online, onMe, onSettings, onPlay, onLogout, onToast }: {
  me: Me;
  studio: ThumbStudio | null;
  stage: LobbyStage;
  settings: Settings;
  touch: boolean;
  autoLevel: string;
  busy: boolean;
  net: Net;
  online: NetState;
  onMe: (m: Me) => void;
  onSettings: (s: Settings) => void;
  onPlay: (mode: PlayMode, d: Difficulty) => void;
  onLogout: () => void;
  onToast: (t: string) => void;
}) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const [mode, setMode] = useState<PlayMode>("online");
  const [level, setLevel] = useState<Difficulty>("normal");
  const drag = useRef<number | null>(null);
  const linked = online.link === "ok";
  const room = online.room;
  const inRoom = room !== null;

  // na sala, a câmera abre espaço para a lista de passageiros
  useEffect(() => stage.setView(inRoom ? "painel" : "inicio"), [stage, inRoom]);

  /** Pedidos ao servidor de partidas: tela cheia no celular e erro em aviso. */
  const ask = (what: () => Promise<unknown>) => {
    if (touch) void lockLandscape();
    what().catch((e) => onToast(errorText(e)));
  };

  const open = (p: Panel | null) => {
    setPanel(p);
    stage.setLoadout(me.loadout);
    stage.setView(p === null ? (inRoom ? "painel" : "inicio") : p === "perfil" ? "retrato" : p === "personagens" ? "retrato" : p === "loja" || p === "bau" || p === "entrar" ? "painel" : "longe");
  };
  const daily = async () => {
    try {
      onMe(await api<Me>("/daily", "POST", {}));
      onToast(`Presente do dia: ${DAILY_COINS} patacas`);
    } catch (e) {
      onToast(errorText(e));
    }
  };
  const move = (e: PointerEvent) => {
    stage.pointer((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
    if (drag.current !== null) {
      stage.rotate(e.clientX - drag.current);
      drag.current = e.clientX;
    }
  };

  return (
    <div className="absolute inset-0">
      <div
        className="absolute inset-0 cursor-grab touch-none active:cursor-grabbing"
        onPointerDown={(e) => {
          drag.current = e.clientX;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={move}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      />

      {panel === null && room && (
        <RoomPanel
          room={room} startsAt={online.startsAt} studio={studio} online={linked} onToast={onToast}
          onReady={(on) => { if (touch) void lockLandscape(); net.ready(on); }}
          onConfig={net.config} onHold={net.hold} onKick={net.kick}
          onBegin={() => ask(net.begin)} onLeave={() => ask(net.leave)} onDress={() => open("bau")}
        />
      )}
      {panel === "entrar" && !room && <JoinPanel onList={net.rooms} onClose={() => open(null)} onJoin={async (code) => { await net.join(code); setPanel(null); }} />}

      {panel === null && !room && (
        <>
          <button type="button" onClick={() => open("perfil")} className="anim-rise cut-l grain absolute top-[max(0.75rem,env(safe-area-inset-top))] left-[max(1rem,env(safe-area-inset-left))] flex items-center gap-3 bg-ink/88 pr-5 text-left hover:bg-ink3 lg:top-6 lg:left-8">
            <Face id={me.loadout.personagem} studio={studio} className="size-14 lg:size-16" />
            <span className="min-w-36">
              <span className="block max-w-52 truncate font-display text-[1.55rem] leading-none">{me.name}</span>
              <span className="mt-1.5 flex items-center gap-2 text-[13px] leading-none font-semibold">
                Nível {me.level}
                <Bar value={me.into} max={me.need} className="cut h-2 flex-1" />
              </span>
            </span>
          </button>

          <nav aria-label="Menu" className="absolute top-[54%] left-[max(1rem,env(safe-area-inset-left))] flex -translate-y-1/2 flex-col gap-1.5 lg:left-8 lg:gap-2.5">
            {NAV.map((n, i) => (
              <button key={n.id} type="button" onClick={() => open(n.id)} style={{ width: `${n.w}em`, rotate: `${n.r}deg`, animationDelay: `${0.05 + i * 0.04}s` }} className="anim-rise cut grain flex h-[clamp(2.6rem,10.5vh,3.4rem)] items-center gap-3 bg-ink/88 pl-3 font-display text-[clamp(1.25rem,4.6vh,1.7rem)] leading-none transition-[translate,background-color,color] hover:translate-x-2 hover:bg-paper hover:text-ink">
                <Icon n={n.icon} s={22} />
                {n.label}
              </button>
            ))}
          </nav>

          <div className="absolute top-[max(0.75rem,env(safe-area-inset-top))] right-[max(1rem,env(safe-area-inset-right))] flex items-center gap-2 lg:top-6 lg:right-8">
            {me.dailyReady && (
              <Btn kind="ipe" onClick={daily} className="h-11 px-3">
                <Icon n="presente" s={20} /> Presente do dia
              </Btn>
            )}
            <span className="cut grain flex h-11 items-center bg-ink/88 px-3"><Coins n={me.coins} /></span>
            <IconBtn n="tela" label="Tela cheia" onClick={() => void toggleFullscreen()} />
            <IconBtn n="engrenagem" label="Configurações" onClick={() => open("config")} />
          </div>

          <div className="absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-[max(1rem,env(safe-area-inset-left))] hidden gap-1.5 min-[900px]:flex lg:bottom-8 lg:left-8">
            {EMOTES.map((t, i) => (
              <Btn key={t} kind="tinta" size="s" onClick={() => stage.emote(i)}>{t}</Btn>
            ))}
          </div>

          <div className="absolute right-[max(1rem,env(safe-area-inset-right))] bottom-[max(0.75rem,env(safe-area-inset-bottom))] flex w-[min(21.5rem,42vw)] flex-col gap-2 lg:right-8 lg:bottom-8">
            {mode === "online" && (
              <p className="cut self-end bg-ink/78 px-2.5 py-1 text-[13px] leading-tight font-semibold" role="status">
                {linked ? `${online.online} ${online.online === 1 ? "jogador online" : "jogadores online"}` : online.link === "fora" ? (online.notice ?? "Fora do servidor de partidas") : "Conectando ao servidor de partidas"}
              </p>
            )}
            <Segment label="Modo de jogo" value={mode} onChange={setMode} options={[["online", "Online"], ["offline", "Contra bots"]]} />
            {mode === "offline" ? (
              <Segment label="Dificuldade dos bots" small value={level} onChange={setLevel} options={[["facil", "Fácil"], ["normal", "Normal"], ["dificil", "Difícil"]]} />
            ) : (
              online.link === "fora" ? (
                <Btn kind="papel" className="h-[38px]" onClick={() => net.start()}>Conectar de novo</Btn>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <Btn kind="papel" className="h-[38px] px-2 text-xl" disabled={!linked} onClick={() => ask(() => net.create({}))}>Criar sala</Btn>
                  <Btn kind="papel" className="h-[38px] px-2 text-xl" disabled={!linked} onClick={() => open("entrar")}>Tenho um código</Btn>
                </div>
              )
            )}
            <button type="button" disabled={busy || (mode === "online" && !linked)} onClick={() => onPlay(mode, level)} className="cut-l group relative h-[clamp(4rem,17vh,6rem)] bg-urucum font-display text-[clamp(2.7rem,12vh,4.4rem)] leading-none font-black text-paper transition-[background-color,translate] hover:bg-[#e84c25] active:translate-y-0.5 active:bg-urucum2 disabled:opacity-70">
              {busy ? <span className="text-3xl font-normal"><Spinner>Preparando</Spinner></span> : <span className="carved" style={{ ["--carve" as string]: "#ab2c0f" }}>Jogar</span>}
            </button>
          </div>
        </>
      )}

      {(panel === "loja" || panel === "bau" || panel === "personagens") && (
        <CatalogPanel
          key={panel}
          mode={panel}
          me={me}
          studio={studio}
          onMe={onMe}
          onToast={onToast}
          onClose={() => open(null)}
          onPreview={(lo, kind) => {
            stage.setLoadout(lo);
            stage.setView(LobbyStage.viewFor(kind));
          }}
        />
      )}
      {panel === "perfil" && <ProfilePanel me={me} onMe={onMe} onLogout={onLogout} onClose={() => open(null)} onToast={onToast} />}
      {panel === "ranking" && <RankingPanel studio={studio} onClose={() => open(null)} />}
      {panel === "config" && (
        <Sheet title="Configurações" onClose={() => open(null)}>
          <SettingsPanel value={settings} onChange={onSettings} touch={touch} autoLevel={autoLevel} />
        </Sheet>
      )}
    </div>
  );
}

/** Fila da partida rápida. */
export function WaitingRoom({ names, startsAt, max, note, onCancel }: { names: string[]; startsAt: number | null; max: number; note: string; onCancel: () => void }) {
  const startsIn = useCountdown(startsAt);
  return (
    <div className="absolute inset-0 grid place-items-center bg-ink/35">
      <section aria-label="Sala de espera" className="anim-rise cut-l grain flex w-[min(92vw,44rem)] gap-5 bg-ink p-5 lg:p-7">
        <div className="flex w-40 shrink-0 flex-col justify-between lg:w-48">
          <div>
            <p className="font-display text-2xl leading-none">{startsIn === null ? "Conectando" : "Avião sai em"}</p>
            <p className="font-display text-[clamp(4.5rem,24vh,8.5rem)] leading-[0.85] font-black text-ipe tabular-nums">{startsIn ?? "..."}</p>
          </div>
          <Btn kind="tinta" className="bg-ink3" onClick={onCancel}>Sair da fila</Btn>
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <p className="flex items-baseline justify-between border-b border-ink3 pb-2">
            <span className="font-display text-2xl leading-none">Passageiros</span>
            <span className="font-display text-2xl leading-none tabular-nums">{names.length}/{max}</span>
          </p>
          <ul className="scroll-ink mt-2 grid max-h-[36vh] min-h-28 grid-cols-2 content-start gap-x-4">
            {names.map((n, i) => <li key={`${n}${i}`} className="truncate py-1 text-[15px] font-medium">{n}</li>)}
          </ul>
          <p className="mt-auto pt-3 text-[13px] text-dim">{note}</p>
        </div>
      </section>
    </div>
  );
}
