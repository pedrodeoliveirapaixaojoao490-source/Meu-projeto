"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { audio } from "@/game/client/audio";
import { type Connection, LocalConnection } from "@/game/client/connection";
import { Engine } from "@/game/client/engine";
import { GameClient, type Island, loadIsland } from "@/game/client/game";
import { HudStore } from "@/game/client/hud";
import { Input } from "@/game/client/input";
import { LobbyStage } from "@/game/client/lobby";
import { Net, useNet } from "@/game/client/net";
import { isTouchDevice, LEVEL_LABEL } from "@/game/client/render/quality";
import { cleanSettings, loadSettings, type Settings, storeSettings } from "@/game/client/settings";
import { ThumbStudio } from "@/game/client/thumbs";
import type { Me } from "@/game/shared/account";
import { cleanCode } from "@/game/shared/net";
import { type Difficulty, MAX_PLAYERS, type MatchResult } from "@/game/shared/rules";
import { api, ApiError, errorText } from "@/lib/api";
import { lockLandscape } from "@/lib/screen";
import { EntryScreen, LoadingScreen, OrientationGuard } from "./Entry";
import { Lobby, type PlayMode, WaitingRoom } from "./Lobby";
import { MatchHud } from "./match/MatchHud";

type Screen = "entrada" | "preparando" | "praca" | "partida";

interface Kernel {
  engine: Engine;
  studio: ThumbStudio;
  island: Island;
  lobby: LobbyStage;
}
interface Run {
  game: GameClient;
  conn: Connection;
  input: Input;
  store: HudStore;
  mode: PlayMode;
  level: Difficulty;
  /** Nível antes da partida, para anunciar a subida. */
  before: number;
}

/** Orquestra o jogo inteiro: conta, carregamento, praça, sala online e partida. */
export function GameApp({ initial }: { initial: Me | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const kernelRef = useRef<Kernel | null>(null);
  const [kernel, setKernel] = useState<Kernel | null>(null);
  const [me, setMe] = useState<Me | null>(initial);
  const meRef = useRef(me);
  const [settings, setSettings] = useState<Settings>(() => cleanSettings(null));
  const settingsRef = useRef(settings);
  const [screen, setScreen] = useState<Screen>(initial ? "preparando" : "entrada");
  const [progress, setProgress] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const runRef = useRef<Run | null>(null);
  const [net] = useState(() => new Net(async () => (await api<{ pass: string }>("/mp/ticket", "POST", {})).pass));
  const online = useNet(net);
  /** Sala do link de convite (`/?sala=123456`), até conseguir entrar. */
  const [invite, setInvite] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ key: number; text: string } | null>(null);
  const [touch, setTouch] = useState(false);
  const booted = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const say = useCallback((text: string) => setToast({ key: Date.now(), text }), []);
  const updateMe = useCallback((m: Me) => {
    const old = meRef.current;
    meRef.current = m;
    setMe(m);
    // os amigos na sala veem a troca na hora
    if (old && (old.name !== m.name || old.level !== m.level || JSON.stringify(old.loadout) !== JSON.stringify(m.loadout))) net.renew();
  }, [net]);

  /** Sobe o motor e a ilha; também refaz o cenário quando a qualidade muda. */
  const prepare = useCallback(async () => {
    setScreen("preparando");
    setFailure(null);
    setProgress(0);
    try {
      const old = kernelRef.current;
      const engine = old?.engine ?? new Engine(canvas.current!, settingsRef.current);
      engine.setStage(null);
      old?.lobby.dispose();
      const island = await loadIsland(engine, setProgress);
      const lobby = new LobbyStage(island, engine);
      lobby.setLoadout(meRef.current!.loadout);
      const k: Kernel = { engine, island, lobby, studio: old?.studio ?? new ThumbStudio(engine) };
      kernelRef.current = k;
      setKernel(k);
      engine.setStage(lobby);
      audio.startMusic();
      setScreen("praca");
      net.start();
    } catch (e) {
      console.error(e);
      setFailure("Não consegui abrir o 3D. Verifique se a aceleração gráfica (WebGL 2) está ligada e atualize o navegador.");
    }
  }, [net]);

  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    const s = loadSettings();
    const fromAccount = localStorage.getItem("carcara:config") === null && initial?.settings ? cleanSettings(initial.settings) : s;
    settingsRef.current = fromAccount;
    audio.configure(fromAccount);
    const code = cleanCode(new URLSearchParams(window.location.search).get("sala"));
    if (code) window.history.replaceState(null, "", window.location.pathname);
    // dados do aparelho só existem no navegador, depois da hidratação
    queueMicrotask(() => {
      if (code.length === 6) setInvite(code);
      setSettings(fromAccount);
      setTouch(isTouchDevice());
      if (initial) void prepare();
    });
  }, [initial, prepare]);

  // som só pode começar após um gesto; todo botão tem o clique da goiva
  useEffect(() => {
    const down = () => audio.unlock();
    const click = (e: MouseEvent) => {
      audio.unlock();
      if ((e.target as HTMLElement).closest?.("button:not(:disabled)")) audio.click();
    };
    window.addEventListener("pointerdown", down);
    window.addEventListener("keydown", down);
    window.addEventListener("click", click);
    return () => {
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("keydown", down);
      window.removeEventListener("click", click);
    };
  }, []);

  const applySettings = useCallback((s: Settings) => {
    settingsRef.current = s;
    setSettings(s);
    storeSettings(s);
    audio.configure(s);
    const r = runRef.current;
    r?.input.configure(s);
    r?.game.configure(s);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      if (meRef.current) void api("/me", "PATCH", { settings: s }).catch(() => {});
    }, 1200);
    const k = kernelRef.current;
    // em partida, a troca de qualidade espera a volta à praça
    if (k && !r && k.engine.configure(s)) void prepare();
  }, [prepare]);

  const leave = useCallback(() => {
    const r = runRef.current;
    runRef.current = null;
    setRun(null);
    if (r) {
      r.input.enabled = false;
      r.input.dispose();
      r.conn.close();
      r.game.dispose();
    }
    const k = kernelRef.current;
    if (!k) return;
    if (k.engine.configure(settingsRef.current)) {
      void prepare();
      return;
    }
    k.lobby.setActive(true);
    k.lobby.setLoadout(meRef.current!.loadout);
    k.lobby.setView("inicio");
    k.engine.setStage(k.lobby);
    audio.startMusic();
    setScreen("praca");
    void api<Me>("/me").then(updateMe).catch(() => {});
  }, [prepare, updateMe]);

  /** Abre a tela de jogo sobre uma conexão, seja a partida local ou do servidor. */
  const launch = useCallback((conn: Connection, mode: PlayMode, level: Difficulty, settle: (r: MatchResult) => Promise<Me>): Run => {
    const k = kernelRef.current!;
    const who = meRef.current!;
    const input = new Input(k.engine.canvas, settingsRef.current);
    input.touch = isTouchDevice();
    const store = new HudStore();
    const game = new GameClient(k.island, {
      engine: k.engine, settings: settingsRef.current, hud: store, input, conn, name: who.name, loadout: who.loadout,
      onResult: (r, win) => {
        audio.end(win);
        settle(r).then(updateMe).catch((e) => say(errorText(e)));
      },
      onStart: () => {
        audio.stopMusic();
        k.lobby.setActive(false);
        k.engine.setStage(game);
        input.enabled = true;
        setScreen("partida");
        // online a espera consome o gesto: o jogador clica para assumir o controle
        if (!input.touch && mode === "offline") input.lock();
      },
    });
    const r: Run = { game, conn, input, store, mode, level, before: who.level };
    runRef.current = r;
    setRun(r);
    return r;
  }, [say, updateMe]);

  const play = useCallback(async (mode: PlayMode, level: Difficulty) => {
    const k = kernelRef.current;
    const who = meRef.current;
    if (!k || !who) return;
    setBusy(true);
    if (isTouchDevice()) void lockLandscape();
    try {
      if (mode === "online") await net.quick();
      else {
        const ticket = await api<{ run: string }>("/match/start", "POST", {}).then((r) => r.run).catch(() => null);
        const conn = new LocalConnection(k.island.world, who.name, who.level, who.loadout, level, MAX_PLAYERS);
        launch(conn, mode, level, async (r) => {
          if (!ticket) throw new ApiError(0, "Sem servidor: esta partida não rendeu patacas.");
          return (await api<{ me: Me }>("/match/finish", "POST", { run: ticket, place: r.place, total: r.total, kills: r.kills, damage: r.damage, time: r.time })).me;
        });
        conn.begin();
      }
    } catch (e) {
      say(errorText(e));
      if (runRef.current) leave();
    }
    setBusy(false);
  }, [launch, leave, net, say]);

  // a partida da sala começou, ou a página recarregou no meio de uma: entra nela
  const called = online.playing && screen === "praca" && kernel !== null;
  useEffect(() => {
    if (!called) return;
    const t = setTimeout(() => {
      if (runRef.current) return;
      const conn = net.openMatch();
      const r = launch(conn, "online", "normal", () => api<Me>("/me"));
      conn.onClose = (reason) => {
        if (runRef.current !== r || r.store.state.result) return;
        say(reason);
        leave();
      };
      conn.begin();
    });
    return () => clearTimeout(t);
  }, [called, launch, leave, net, say]);

  const linked = online.link === "ok";
  useEffect(() => {
    net.hear(say);
    if (!invite || !linked || screen !== "praca") return;
    const t = setTimeout(() => {
      setInvite(null);
      if (!net.state.playing) net.join(invite).catch((e) => say(errorText(e)));
    });
    return () => clearTimeout(t);
  }, [invite, linked, net, say, screen]);

  // no celular a tela não apaga durante a partida, nem depois de trocar de aplicativo
  useEffect(() => {
    if (!run || !touch) return;
    let lock: WakeLockSentinel | null = null;
    const hold = () => {
      if (document.visibilityState === "visible") navigator.wakeLock?.request("screen").then((w) => (lock = w)).catch(() => {});
    };
    hold();
    document.addEventListener("visibilitychange", hold);
    return () => {
      document.removeEventListener("visibilitychange", hold);
      void lock?.release().catch(() => {});
    };
  }, [run, touch]);

  // gesto de voltar do Android: abre o menu da partida em vez de sair da página
  useEffect(() => {
    if (!run) return;
    window.history.pushState({ partida: true }, "");
    const back = () => {
      window.history.pushState({ partida: true }, "");
      run.input.onMenu();
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, [run]);

  const enter = useCallback((m: Me) => {
    updateMe(m);
    void prepare();
  }, [prepare, updateMe]);

  const logout = useCallback(async () => {
    await api("/auth/logout", "POST", {}).catch(() => {});
    window.location.reload();
  }, []);

  const pause = useCallback((p: boolean) => {
    const r = runRef.current;
    if (!r) return;
    r.conn.setPaused(p);
    r.input.enabled = !p;
    if (p) r.input.reset();
  }, []);

  const autoLevel = kernel ? LEVEL_LABEL[kernel.engine.levelFor({ ...settings, quality: "auto" })] : "";

  return (
    <div className="fixed inset-0 overflow-hidden bg-ink">
      <canvas ref={canvas} className={`absolute inset-0 block size-full ${screen === "entrada" || screen === "preparando" ? "invisible" : ""}`} />
      {screen === "entrada" && <EntryScreen onEnter={enter} invite={invite} />}
      {screen === "preparando" && <LoadingScreen progress={progress} error={failure} onRetry={() => void prepare()} />}
      {screen === "praca" && online.room?.kind === "rapida" && (
        <WaitingRoom names={online.room.players.map((p) => p.name)} startsAt={online.startsAt} max={online.room.config.max} note={linked ? "Assentos vazios viram bots quando o avião decola." : "Conexão instável: tentando voltar para a fila."} onCancel={() => void net.leave().catch((e) => say(errorText(e)))} />
      )}
      {screen === "praca" && kernel && me && online.room?.kind !== "rapida" && (
        <Lobby me={me} studio={kernel.studio} stage={kernel.lobby} settings={settings} touch={touch} autoLevel={autoLevel} busy={busy} net={net} online={online} onMe={updateMe} onSettings={applySettings} onPlay={(m, d) => void play(m, d)} onLogout={() => void logout()} onToast={say} />
      )}
      {screen === "partida" && run && kernel && me && (
        <MatchHud
          game={run.game} store={run.store} input={run.input} settings={settings} touch={touch} studio={kernel.studio} autoLevel={autoLevel} me={me} before={run.before}
          lost={run.mode === "online" && !linked} lostAt={run.mode === "online" ? online.lostAt : null} inRoom={run.mode === "online" && online.room?.kind === "amigos"}
          onSettings={applySettings} onPause={pause} onExit={leave}
          onAgain={() => {
            const { mode, level } = run;
            leave();
            void play(mode, level);
          }}
        />
      )}
      {toast && <p key={toast.key} role="status" className="anim-banner cut pointer-events-none absolute bottom-[max(1.25rem,env(safe-area-inset-bottom))] left-1/2 z-40 -translate-x-1/2 bg-paper px-5 py-2.5 text-[15px] font-semibold whitespace-nowrap text-ink">{toast.text}</p>}
      <OrientationGuard />
    </div>
  );
}
