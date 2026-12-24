"use client";

import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import type { GameClient } from "@/game/client/game";
import { type HudSignal, type HudState, type HudStore, useHud } from "@/game/client/hud";
import type { Input } from "@/game/client/input";
import type { Settings } from "@/game/client/settings";
import { type ThumbStudio, useThumb } from "@/game/client/thumbs";
import type { Me } from "@/game/shared/account";
import { ITEM } from "@/game/shared/items";
import { GRACE } from "@/game/shared/net";
import { MODE } from "@/game/shared/rules";
import { WEAPON_INDEX, WEAPONS } from "@/game/shared/weapons";
import { useCountdown } from "@/lib/useCountdown";
import { keyName, SettingsPanel } from "../SettingsPanel";
import { Btn, clock, Icon, IconBtn, num, Pataca } from "../ui";
import { Compass, Crosshair, MapCanvas } from "./MapCanvas";
import { TouchControls } from "./TouchControls";

const TIER = ["", "bg-paper2", "bg-ceu", "bg-rosa", "bg-ipe"];
const SPREE = ["", "", "Dobradinha", "Trinca", "Quadra", "Enxurrada"];

interface Props {
  game: GameClient;
  store: HudStore;
  input: Input;
  settings: Settings;
  touch: boolean;
  studio: ThumbStudio | null;
  autoLevel: string;
  me: Me;
  before: number;
  /** Conexão com o servidor caiu; a partida espera a volta. */
  lost: boolean;
  lostAt: number | null;
  /** Partida de sala de amigos: ao sair, volta para a sala. */
  inRoom: boolean;
  onSettings: (s: Settings) => void;
  onPause: (p: boolean) => void;
  onExit: () => void;
  onAgain: () => void;
}

export function MatchHud(p: Props) {
  const { game, store, input, settings, touch } = p;
  const s = useHud(store);
  const [menu, setMenu] = useState<"pausa" | "config" | null>(null);
  const [map, setMap] = useState(false);
  const [locked, setLocked] = useState(false);
  const [hits, setHits] = useState<{ key: number; head: boolean }>({ key: 0, head: false });
  const [nums, setNums] = useState<{ key: number; dmg: number; head: boolean }[]>([]);
  const [hurts, setHurts] = useState<{ key: number; angle: number | null }[]>([]);
  const [kill, setKill] = useState<{ key: number; text: string; sub: string } | null>(null);
  const [zone, setZone] = useState<{ key: number; text: string; sub: string } | null>(null);
  const [toast, setToast] = useState<{ key: number; text: string } | null>(null);
  const seq = useRef(0);
  const [watching, setWatching] = useState(false);
  const [showResult, setShowResult] = useState(false);

  useEffect(() => {
    const later: ReturnType<typeof setTimeout>[] = [];
    const off = store.listen((e: HudSignal) => {
      const key = ++seq.current;
      if (e.k === "hit") {
        setHits({ key, head: e.head });
        setNums((n) => [...n.slice(-4), { key, dmg: Math.round(e.dmg), head: e.head }]);
        later.push(setTimeout(() => setNums((n) => n.filter((q) => q.key !== key)), 750));
      }
      else if (e.k === "hurt") {
        setHurts((h) => [...h.slice(-4), { key, angle: e.angle }]);
        later.push(setTimeout(() => setHurts((h) => h.filter((q) => q.key !== key)), 1100));
      } else if (e.k === "kill") setKill({ key, text: e.count > 1 ? SPREE[Math.min(5, e.count)] : e.head ? "Na testa" : "Abate", sub: `Você derrubou ${e.victim}` });
      else if (e.k === "zone") setZone({ key, text: e.text, sub: e.sub });
      else setToast({ key, text: e.text });
    });
    return () => {
      off();
      later.forEach(clearTimeout);
    };
  }, [store]);

  const openMenu = useCallback((m: "pausa" | "config" | null) => {
    setMenu(m);
    if (m) input.release();
  }, [input]);

  // com menu aberto ou sem conexão, o personagem não recebe comandos
  const { onPause, lost } = p;
  const hold = menu !== null || lost;
  const held = useRef(false);
  useEffect(() => {
    if (held.current === hold) return;
    held.current = hold;
    onPause(hold);
  }, [hold, onPause]);
  const backIn = useCountdown(p.lostAt === null ? null : p.lostAt + GRACE.match * 1000);

  useEffect(() => {
    const off = input.watch(() => !store.state.result && openMenu("pausa"), setLocked);
    const key = (e: KeyboardEvent) => {
      if (e.code === settings.keys.mapa && !e.repeat) setMap((v) => !v);
      if (e.code === "Escape") setMap(false);
    };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      off();
    };
  }, [input, settings.keys.mapa, openMenu, store]);

  const over = s.result !== null;
  useEffect(() => {
    if (!over) return;
    input.release();
    const t = setTimeout(() => setShowResult(true), 1900);
    return () => clearTimeout(t);
  }, [over, input]);

  const alive = s.mode !== MODE.dead;
  const air = s.mode === MODE.fall || s.mode === MODE.chute;
  const free = !touch && !locked && !menu && !over && !lost;
  const key = (a: keyof Settings["keys"]) => (touch ? null : <Key>{keyName(settings.keys[a])}</Key>);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {s.scope && <Scope />}
      {alive && s.mode === MODE.ground && !s.scope && <Crosshair game={game} />}
      {hits.key > 0 && (
        <div key={hits.key} className="absolute top-1/2 left-1/2 size-0" aria-hidden="true">
          <div className="anim-hit">
            {[45, 135, 225, 315].map((a) => <i key={a} className={`absolute h-[3px] w-3 origin-left ${hits.head ? "bg-ipe" : "bg-[#fffaf0]"}`} style={{ transform: `rotate(${a}deg) translateX(9px)`, boxShadow: "0 0 2px #000" }} />)}
          </div>
        </div>
      )}
      {nums.map((n, i) => (
        <span key={n.key} className={`anim-dmg lit absolute top-[calc(50%-1.9rem)] font-display leading-none tabular-nums ${n.head ? "text-3xl text-ipe" : "text-2xl text-[#fffaf0]"}`} style={{ left: `calc(50% + ${26 + (i % 3) * 20}px)` }}>{n.dmg}</span>
      ))}
      {hurts.map((h) => h.angle === null ? (
        <div key={h.key} className="anim-fade absolute inset-0 shadow-[inset_0_0_90px_rgba(217,61,26,0.55)]" />
      ) : (
        <div key={h.key} className="anim-fade absolute top-1/2 left-1/2 size-0" style={{ transform: `rotate(${h.angle}rad)` }}>
          <svg width="150" height="40" viewBox="0 0 150 40" className="absolute -top-[27vh] -left-[75px]" aria-hidden="true"><path d="M4 34Q75 -8 146 34Q75 14 4 34Z" fill="#d93d1a" stroke="#1c1511" strokeWidth="2" /></svg>
        </div>
      ))}
      {s.zone.outside && <div className="anim-edge absolute inset-0 shadow-[inset_0_0_130px_38px_rgba(196,84,24,0.72)]" />}
      {alive && s.hp < 30 && <div className="anim-edge absolute inset-0 shadow-[inset_0_0_110px_16px_rgba(171,28,15,0.6)]" />}

      {touch && !menu && !map && !showResult && !lost && <TouchControls input={input} game={game} s={s} settings={settings} />}

      {/* mapa, relógio do Oásis e lugar */}
      <div className="absolute top-[max(0.6rem,env(safe-area-inset-top))] left-[max(0.75rem,env(safe-area-inset-left))] flex origin-top-left flex-col items-start gap-1.5 lg:top-5 lg:left-5">
        <button type="button" aria-label="Abrir mapa" onClick={() => setMap(true)} className="cut-l pointer-events-auto bg-ink p-[3px]">
          <MapCanvas game={game} size={touch ? 112 : 176} className="cut-l" />
        </button>
        <ZoneClock s={s} small={touch} />
        {s.place && <p className="lit px-1 font-display text-[1.35rem] leading-none">{s.place}</p>}
      </div>

      <div className="absolute top-[max(0.5rem,env(safe-area-inset-top))] left-1/2 flex -translate-x-1/2 flex-col items-center lg:top-4">
        <Compass game={game} width={touch ? 230 : 380} />
      </div>

      {/* placar e abates */}
      <div className="absolute top-[max(0.6rem,env(safe-area-inset-top))] right-[max(0.75rem,env(safe-area-inset-right))] flex flex-col items-end gap-1.5 lg:top-5 lg:right-5">
        <div className="flex items-stretch gap-1.5">
          {settings.showFps && <span className="lit self-center text-xs font-semibold tabular-nums">{s.fps} FPS{s.online && ` · ${s.ping} ms`}</span>}
          <Tally v={s.alive} t="vivos" />
          <Tally v={s.kills} t={s.kills === 1 ? "abate" : "abates"} />
          <IconBtn n="pausa" label="Menu da partida" s={18} className="pointer-events-auto size-10" onClick={() => openMenu("pausa")} />
        </div>
        <ul className="flex flex-col items-end gap-1" aria-live="off">
          {s.feed.map((f) => (
            <li key={f.key} className={`cut flex items-center gap-2 px-2.5 py-1 text-[13px] leading-tight font-semibold ${f.mine ? "bg-paper text-ink" : "bg-ink/66 text-paper"}`}>
              {f.killer && <span className="max-w-32 truncate">{f.killer}</span>}
              <span className={`font-display text-base leading-none font-normal ${f.mine ? "text-urucum2" : "text-ipe"}`}>{f.cause}{f.head && " ⌖"}</span>
              <span className="max-w-32 truncate">{f.victim}</span>
            </li>
          ))}
        </ul>
      </div>

      {zone && !menu && (
        <div key={zone.key} className="anim-banner absolute top-[17%] left-1/2 -translate-x-1/2 text-center">
          <p className="lit font-display text-[clamp(1.9rem,7vh,3.2rem)] leading-none font-black whitespace-nowrap">{zone.text}</p>
          <p className="lit mt-1 text-[15px] font-semibold whitespace-nowrap">{zone.sub}</p>
        </div>
      )}
      {kill && (
        <div key={kill.key} className="anim-banner absolute top-[63%] left-1/2 -translate-x-1/2 text-center">
          <p className="lit font-display text-[clamp(1.7rem,6vh,2.7rem)] leading-none font-black whitespace-nowrap text-ipe">{kill.text}</p>
          <p className="lit mt-0.5 text-sm font-semibold whitespace-nowrap">{kill.sub}</p>
        </div>
      )}
      {toast && <p key={toast.key} role="status" className="anim-banner cut absolute top-[72%] left-1/2 -translate-x-1/2 bg-ink/85 px-4 py-2 text-sm font-semibold whitespace-nowrap">{toast.text}</p>}

      {alive && <Center s={s} touch={touch} hint={key} />}
      {air && <Altitude s={s} />}
      {alive && s.near.length > 0 && !menu && <Near s={s} game={game} touch={touch} hint={key("pegar")} />}
      {alive && s.mode === MODE.ground && (
        <div className="absolute bottom-[max(0.5rem,env(safe-area-inset-bottom))] left-1/2 flex -translate-x-1/2 flex-col items-center gap-1.5 lg:bottom-5">
          <div className="flex items-end gap-1.5">
            {[0, 1, 2, 3].map((i) => <Slot key={i} i={i} s={s} studio={p.studio} touch={touch} onPick={() => game.swap(i)} hint={touch ? null : String(i + 1)} />)}
          </div>
          <Vitals s={s} touch={touch} />
          {!touch && <Supplies s={s} settings={settings} game={game} />}
        </div>
      )}

      {!alive && !showResult && (
        <div className="absolute inset-x-0 bottom-[12%] text-center">
          <p className="lit font-display text-[clamp(2.4rem,10vh,4.6rem)] leading-none font-black">Você caiu</p>
          {s.killedBy && <p className="lit mt-1 text-base font-semibold">{s.killedBy}</p>}
        </div>
      )}
      {!alive && watching && (
        <div className="pointer-events-auto absolute inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] flex items-center justify-center gap-2">
          <span className="cut flex h-11 items-center gap-2 bg-ink/85 px-4 text-sm font-semibold"><Icon n="olho" s={18} /> {s.watching ?? "Ninguém à vista"}</span>
          <Btn kind="papel" onClick={() => game.spectate()}>Próximo</Btn>
          <Btn kind="tinta" onClick={p.onExit}>{p.inRoom ? "Voltar à sala" : "Voltar à praça"}</Btn>
        </div>
      )}

      {map && !menu && (
        <button type="button" aria-label="Fechar mapa" onClick={() => setMap(false)} className="pointer-events-auto absolute inset-0 grid place-items-center bg-ink/70">
          <span className="cut-l bg-paper p-2"><MapCanvas game={game} size={Math.min(760, Math.round(typeof window === "undefined" ? 600 : Math.min(window.innerHeight * 0.92, window.innerWidth * 0.7)))} full /></span>
        </button>
      )}

      {free && (
        <button type="button" onClick={() => input.lock(true)} className="pointer-events-auto absolute inset-0 grid cursor-pointer place-items-center pb-[24vh]">
          <span className="cut-l grain bg-ink/88 px-7 py-5 text-center">
            <span className="block font-display text-4xl leading-none font-black">Clique para assumir o controle</span>
            <span className="mt-2 block text-[15px]">
              {keyName(settings.keys.frente)} {keyName(settings.keys.esquerda)} {keyName(settings.keys.tras)} {keyName(settings.keys.direita)} anda, mouse mira e atira, Esc abre o menu
            </span>
          </span>
        </button>
      )}

      {menu && (
        <div className="pointer-events-auto absolute inset-0 grid place-items-center bg-ink/60 p-3">
          <section aria-label="Menu da partida" className="anim-rise cut-l grain flex max-h-[calc(100dvh-1.5rem)] w-[min(94vw,36rem)] flex-col gap-3 bg-ink p-5">
            <header className="flex items-center justify-between">
              <h2 className="font-display text-4xl leading-none font-black">{menu === "pausa" ? (s.online ? "Menu" : "Pausa") : "Configurações"}</h2>
              {menu === "config" && <IconBtn n="voltar" label="Voltar ao menu" className="bg-ink3" onClick={() => setMenu("pausa")} />}
            </header>
            {menu === "pausa" ? (
              <>
                {s.online && <p className="text-sm text-dim">A partida online continua enquanto este menu está aberto.</p>}
                <Btn kind="forte" size="g" onClick={() => { openMenu(null); input.lock(true); }}>Continuar</Btn>
                <Btn kind="papel" onClick={() => setMenu("config")}><Icon n="engrenagem" /> Configurações</Btn>
                <Btn kind="tinta" className="bg-ink3" onClick={p.onExit}><Icon n="sair" /> Abandonar partida</Btn>
              </>
            ) : (
              <SettingsPanel value={settings} onChange={p.onSettings} touch={touch} inMatch autoLevel={p.autoLevel} />
            )}
          </section>
        </div>
      )}

      {lost && !showResult && (
        <div className="pointer-events-auto absolute inset-0 grid place-items-center bg-ink/70 p-3">
          <section role="alert" aria-label="Reconectando" className="anim-rise cut-l grain flex w-[min(92vw,27rem)] flex-col items-center gap-3 bg-ink p-6 text-center">
            <Icon n="sol" s={42} className="animate-spin text-ipe [animation-duration:2.5s]" />
            <h2 className="font-display text-4xl leading-none font-black">Reconectando</h2>
            <p className="text-[15px] leading-snug text-paper2">{backIn === 0 ? "O prazo para voltar a esta partida acabou." : `Seu lugar fica guardado${backIn ? ` por mais ${backIn} s` : ""}. O personagem espera parado onde você caiu.`}</p>
            <Btn kind="tinta" className="bg-ink3" onClick={p.onExit}>Sair da partida</Btn>
          </section>
        </div>
      )}

      {showResult && s.result && !watching && (
        <Result {...p} res={s.result} canWatch={!s.result.win && s.alive > 1} onWatch={() => { setWatching(true); game.spectate(); }} />
      )}
    </div>
  );
}

function Key({ children }: { children: ReactNode }) {
  return <kbd className="inline-grid h-6 min-w-6 place-items-center bg-paper px-1.5 font-display text-[15px] leading-none text-ink">{children}</kbd>;
}

function Tally({ v, t }: { v: number; t: string }) {
  return (
    <span className="cut flex h-10 items-center gap-1.5 bg-ink/72 px-3">
      <span className="font-display text-[1.7rem] leading-none tabular-nums">{v}</span>
      <span className="text-[13px] font-medium text-paper2">{t}</span>
    </span>
  );
}

function ZoneClock({ s, small }: { s: HudState; small: boolean }) {
  const { zone: z } = s;
  if (s.phase === "espera" || z.index >= 6) return null;
  return (
    <div className={`cut px-2.5 py-1.5 text-[13px] leading-tight font-semibold ${z.outside ? "bg-urucum text-paper" : "bg-ink/72"} ${small ? "w-[118px] !px-2 !text-[11.5px]" : "w-[182px]"}`}>
      <div className="flex items-baseline justify-between">
        <span>{z.closing ? "Seca avança" : "Seca parada"}</span>
        <span className={`font-display leading-none tabular-nums ${small ? "text-lg" : "text-xl"}`}>{clock(z.left)}</span>
      </div>
      <div className={z.outside ? "text-paper" : "text-paper2"}>{z.away > 1 ? `Oásis a ${Math.round(z.away)} m` : "Dentro do Oásis"}</div>
    </div>
  );
}

function Center({ s, touch, hint }: { s: HudState; touch: boolean; hint: (a: "pegar" | "pular") => ReactNode }) {
  const job = s.using ? { t: ITEM[s.using.item].name, ...s.using } : s.reloading ? { t: "Recarregando", ...s.reloading } : null;
  const gun = s.guns[s.slot];
  const dry = gun && gun.id !== "facao" && gun.mag === 0 && !job;
  return (
    <div className="absolute top-[57%] left-1/2 flex -translate-x-1/2 flex-col items-center gap-2 text-center">
      {s.canLeap && <p className="lit flex items-center gap-2 font-display text-3xl leading-none">{hint("pular")} Saltar{touch && " quando quiser"}</p>}
      {s.canOpen && <p className="lit flex items-center gap-2 font-display text-2xl leading-none">{hint("pular")} Abrir paraquedas</p>}
      {job && (
        <div className="w-44">
          <p className="lit mb-1 text-sm font-semibold">{job.t} · {job.left.toFixed(1).replace(".", ",")} s</p>
          <div className="cut h-2.5 bg-ink/75"><div className="h-full bg-ipe" style={{ width: `${100 - (job.left / job.total) * 100}%` }} /></div>
        </div>
      )}
      {dry && <p className="lit font-display text-xl leading-none text-ipe">{gun.reserve > 0 ? "Recarregue" : "Sem munição"}</p>}
    </div>
  );
}

function Altitude({ s }: { s: HudState }) {
  return (
    <div className="absolute top-1/2 right-[24%] flex -translate-y-1/2 items-center gap-2">
      <div className="relative h-40 w-2 bg-ink/70"><div className="absolute bottom-0 w-full bg-paper" style={{ height: `${Math.min(100, (s.altitude / 245) * 100)}%` }} /><div className="absolute -left-1 h-0.5 w-4 bg-urucum" style={{ bottom: `${(58 / 245) * 100}%` }} /></div>
      <p className="lit font-display text-3xl leading-none tabular-nums">{s.altitude} m</p>
    </div>
  );
}

function Near({ s, game, touch, hint }: { s: HudState; game: GameClient; touch: boolean; hint: ReactNode }) {
  return (
    <ul className={`absolute flex flex-col gap-1 ${touch ? "top-[24%] right-[29%] w-40" : "top-[38%] right-[20%] w-52"}`}>
      {s.near.slice(0, touch ? 3 : 5).map((n, i) => (
        <li key={n.id}>
          <button type="button" onPointerDown={() => game.grab(n.id)} className="cut pointer-events-auto flex h-10 w-full items-center gap-2 bg-ink/80 pr-3 text-left hover:bg-ink3">
            <span className={`h-full w-2 ${TIER[ITEM[n.item].tier]}`} />
            <span className="flex-1 truncate font-display text-xl leading-none">{ITEM[n.item].name}</span>
            {n.n > 1 && <span className="text-sm font-semibold tabular-nums">{n.n}</span>}
            {i === 0 && hint}
          </button>
        </li>
      ))}
    </ul>
  );
}

function Slot({ i, s, studio, touch, hint, onPick }: { i: number; s: HudState; studio: ThumbStudio | null; touch: boolean; hint: string | null; onPick: () => void }) {
  const g = s.guns[i];
  const url = useThumb(studio, g?.id ?? null);
  const on = s.slot === i;
  if (!g && (touch || i === 2)) return i < 2 && touch ? <span className="cut h-11 w-20 bg-ink/40" /> : null;
  const w = g ? WEAPONS[WEAPON_INDEX[g.id]] : null;
  const small = i > 1;
  return (
    <button type="button" aria-label={w ? w.name : "Espaço vazio"} disabled={!g} onPointerDown={onPick} className={`cut pointer-events-auto relative flex items-end overflow-hidden text-left ${small ? (touch ? "w-14" : "w-20") : touch ? "w-24" : "w-36"} ${touch ? "h-12" : "h-16"} ${on ? "bg-paper text-ink" : "bg-ink/72 text-paper"}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- miniatura gerada no aparelho */}
      {url && url !== "data:," && <span className="absolute inset-[3px] overflow-hidden"><img src={url} alt="" draggable={false} className="absolute top-1/2 left-1/2 w-[104%] -translate-1/2" /></span>}
      {hint && <span className="absolute top-1 left-2 font-display text-sm leading-none text-paper/80">{hint}</span>}
      {w?.ammo && g && (
        <span className="lit relative ml-auto flex items-baseline gap-1 px-2 pb-1 text-paper">
          <b className={`font-display leading-none font-normal tabular-nums ${touch ? "text-xl" : "text-[1.7rem]"} ${g.mag === 0 ? "text-ipe" : ""}`}>{g.mag}</b>
          <span className="text-xs font-semibold tabular-nums">{g.reserve}</span>
        </span>
      )}
    </button>
  );
}

function Vitals({ s, touch }: { s: HudState; touch: boolean }) {
  const low = s.hp < 30;
  const gear = (lv: number, v: number, max: number, icon: "escudo" | "capacete") => (
    <span className={`relative grid size-6 place-items-center ${lv ? "text-paper" : "text-paper/30"}`} title={lv ? `${Math.round((v / max) * 100)}%` : undefined}>
      <Icon n={icon} s={20} />
      {lv > 0 && <span className="absolute inset-x-0 -bottom-0.5 h-[3px] bg-ink/70"><span className={`block h-full ${TIER[lv]}`} style={{ width: `${(v / max) * 100}%` }} /></span>}
    </span>
  );
  return (
    <div className={`flex items-center gap-2 ${touch ? "w-64" : "w-[27rem]"}`}>
      {gear(s.helmLv, s.helm, ITEM[`capacete${s.helmLv || 1}`].durability ?? 1, "capacete")}
      {gear(s.armorLv, s.armor, ITEM[`colete${s.armorLv || 1}`].durability ?? 1, "escudo")}
      <div role="meter" aria-label="Vida" aria-valuenow={Math.round(s.hp)} aria-valuemin={0} aria-valuemax={100} className={`cut relative flex-1 bg-ink/75 p-[3px] ${touch ? "h-5" : "h-6"}`}>
        <div className={`h-full transition-[width] duration-200 ${low ? "bg-urucum" : "bg-paper"}`} style={{ width: `${s.hp}%` }} />
        <span className={`absolute inset-0 grid place-items-center font-display text-base leading-none tabular-nums ${s.hp > 52 ? "text-ink" : "lit text-paper"}`}>{Math.ceil(s.hp)}</span>
      </div>
    </div>
  );
}

function Supplies({ s, settings, game }: { s: HudState; settings: Settings; game: GameClient }) {
  const item = (id: string) => s.items[id] ?? 0;
  const heals = (["kit", "coco", "rapadura"] as const).filter((h) => item(h) > 0);
  if (!heals.length && !item("granada") && !item("poeira")) return null;
  return (
    <div className="flex gap-3 text-[13px] font-semibold">
      {heals.length > 0 && <span className="cut flex h-8 items-center gap-2 bg-ink/72 px-2"><Key>{keyName(settings.keys.curar)}</Key>{heals.map((h) => <button type="button" key={h} className="pointer-events-auto" onClick={() => game.heal(h)}>{ITEM[h].name} {item(h)}</button>)}</span>}
      {(item("granada") > 0 || item("poeira") > 0) && <span className="cut flex h-8 items-center gap-2 bg-ink/72 px-2"><Key>{keyName(settings.keys.granada)}</Key>{ITEM[s.throwItem].name} {item(s.throwItem)}</span>}
    </div>
  );
}

function Scope() {
  return (
    <div className="absolute inset-0" style={{ background: "radial-gradient(circle at center, transparent 0 41vh, rgba(14,10,8,0.5) 42vh, #0e0a08 45vh)" }}>
      <div className="absolute top-1/2 left-1/2 h-px w-[82vh] -translate-1/2 bg-ink" />
      <div className="absolute top-1/2 left-1/2 h-[82vh] w-px -translate-1/2 bg-ink" />
      {[1, 2, 3].map((i) => <div key={i} className="absolute left-1/2 h-px -translate-x-1/2 bg-ink" style={{ top: `calc(50% + ${i * 6}vh)`, width: `${5 - i}vh` }} />)}
      <div className="absolute top-1/2 left-1/2 size-1.5 -translate-1/2 bg-urucum" />
    </div>
  );
}

function Result({ res, me, before, inRoom, canWatch, onWatch, onAgain, onExit }: Props & { res: NonNullable<HudState["result"]>; canWatch: boolean; onWatch: () => void }) {
  const { r, win } = res;
  return (
    <div className="pointer-events-auto absolute inset-0 grid items-end bg-linear-to-t from-ink via-ink/70 to-transparent">
      <section aria-label="Resultado da partida" className="px-[max(1.5rem,env(safe-area-inset-left))] pb-[max(1.2rem,env(safe-area-inset-bottom))] lg:px-14 lg:pb-12">
        <div className="anim-stamp origin-left">
          {win ? (
            <p className="print font-display text-[clamp(4rem,24vh,11rem)] leading-[0.8] font-black"><span className="carved block w-max pt-[0.1em] pr-[0.06em]" style={{ ["--face" as string]: "var(--color-ipe)" }}>A ilha é sua</span></p>
          ) : (
            <p className="flex items-end gap-4 font-display leading-[0.8] font-black">
              <span className="text-[clamp(4.5rem,27vh,12rem)]">{r.place}º</span>
              <span className="pb-[0.1em] text-[clamp(1.6rem,7vh,3.2rem)] font-normal">de {r.total}</span>
            </p>
          )}
        </div>
        <div className="mt-[3vh] flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
          <dl className="flex flex-wrap gap-x-8 gap-y-2">
            {[[num(r.kills), "abates"], [num(r.damage), "dano"], [clock(r.time), "em pé"], [`+${num(r.xp)}`, "XP"]].map(([v, t]) => (
              <div key={t}>
                <dd className="font-display text-[clamp(1.7rem,7.5vh,3rem)] leading-none tabular-nums">{v}</dd>
                <dt className="text-[13px] font-medium text-paper2">{t}</dt>
              </div>
            ))}
            <div>
              <dd className="flex items-center gap-1.5 font-display text-[clamp(1.7rem,7.5vh,3rem)] leading-none tabular-nums"><Pataca s={28} />+{num(r.coins)}</dd>
              <dt className="text-[13px] font-medium text-paper2">patacas</dt>
            </div>
            {me.level > before && <div className="cut self-center bg-ipe px-4 py-2 font-display text-2xl leading-none text-ink">Nível {me.level}</div>}
          </dl>
          <div className="flex gap-2">
            {canWatch && <Btn kind="tinta" size="g" onClick={onWatch}><Icon n="olho" /> Assistir</Btn>}
            {!inRoom && <Btn kind="papel" size="g" onClick={onExit}>Voltar à praça</Btn>}
            <Btn kind="forte" size="g" onClick={inRoom ? onExit : onAgain}>{inRoom ? "Voltar à sala" : "Jogar de novo"}</Btn>
          </div>
        </div>
      </section>
    </div>
  );
}
