"use client";

import { type CSSProperties, type PointerEvent, type ReactNode, useRef } from "react";
import type { GameClient } from "@/game/client/game";
import type { HudState } from "@/game/client/hud";
import type { Input } from "@/game/client/input";
import type { Action, Settings } from "@/game/client/settings";
import { MODE } from "@/game/shared/rules";
import { Icon, type IconName } from "../ui";

const LOOK = 0.0056;

/** Posição e tamanho em unidades relativas à altura da tela. */
function spot(size: number, k: number, pos: { right?: number; left?: number; bottom: number }): CSSProperties {
  const u = (n: number) => `calc(min(1vh, 0.47vw) * ${n * k})`;
  return {
    width: u(size),
    height: u(size),
    bottom: `calc(${u(pos.bottom)} + env(safe-area-inset-bottom))`,
    ...(pos.right !== undefined ? { right: `calc(${u(pos.right)} + env(safe-area-inset-right))` } : { left: `calc(${u(pos.left ?? 0)} + env(safe-area-inset-left))` }),
  };
}

function Pad({ style, label, icon, tone = "bg-ink/62", big, badge, active, onDown, onUp, onDrag, children }: {
  style: CSSProperties;
  label: string;
  icon: IconName;
  tone?: string;
  big?: boolean;
  badge?: ReactNode;
  active?: boolean;
  onDown: () => void;
  onUp?: () => void;
  onDrag?: (dx: number, dy: number) => void;
  children?: ReactNode;
}) {
  const last = useRef<{ id: number; x: number; y: number } | null>(null);
  const end = (e: PointerEvent) => {
    if (last.current?.id !== e.pointerId) return;
    last.current = null;
    onUp?.();
  };
  return (
    <button
      type="button"
      aria-label={label}
      style={style}
      className={`pointer-events-auto absolute grid touch-none place-items-center rounded-full border-2 text-paper active:scale-95 ${active ? "border-ipe bg-ipe/85 text-ink" : `border-paper/70 ${tone}`}`}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        last.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        onDown();
      }}
      onPointerMove={(e) => {
        const l = last.current;
        if (!l || l.id !== e.pointerId || !onDrag) return;
        onDrag(e.clientX - l.x, e.clientY - l.y);
        l.x = e.clientX;
        l.y = e.clientY;
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onContextMenu={(e) => e.preventDefault()}
    >
      <Icon n={icon} s={24} className={big ? "size-[52%]" : "size-[50%]"} />
      {badge !== undefined && <span className="absolute -right-0.5 -bottom-1 min-w-5 rounded-full bg-paper px-1 text-center text-xs leading-5 font-bold text-ink tabular-nums">{badge}</span>}
      {children}
    </button>
  );
}

/** Alavanca virtual, área de câmera e botões de ação para celular. */
export function TouchControls({ input, game, s, settings }: { input: Input; game: GameClient; s: HudState; settings: Settings }) {
  const base = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const stick = useRef<{ id: number; x: number; y: number; r: number } | null>(null);
  const looks = useRef(new Map<number, { x: number; y: number }>());
  const k = settings.hudScale;
  const press = (a: Action) => () => input.press(a);
  const look = (dx: number, dy: number) => input.addLook(dx * LOOK, dy * LOOK);

  const stickDown = (e: PointerEvent<HTMLDivElement>) => {
    if (stick.current || !base.current) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const b = base.current;
    const zone = e.currentTarget.getBoundingClientRect();
    const r = b.offsetWidth / 2;
    let x = b.offsetLeft + r;
    let y = b.offsetTop + r;
    if (settings.floatingStick) {
      x = Math.max(r, e.clientX - zone.left);
      y = Math.min(zone.height - r, e.clientY - zone.top);
      b.style.translate = `${x - b.offsetLeft - r}px ${y - b.offsetTop - r}px`;
    }
    b.style.opacity = "1";
    stick.current = { id: e.pointerId, x: x + zone.left, y: y + zone.top, r };
    stickMove(e);
  };
  const stickMove = (e: PointerEvent<HTMLDivElement>) => {
    const q = stick.current;
    if (!q || q.id !== e.pointerId || !knob.current) return;
    const dx = e.clientX - q.x;
    const dy = e.clientY - q.y;
    const l = Math.hypot(dx, dy);
    const m = Math.min(1, l / q.r);
    const nx = l ? dx / l : 0;
    const ny = l ? dy / l : 0;
    const dead = m < 0.14;
    // empurrar além do aro, para frente, dispara a corrida
    const run = l > q.r * 1.12 && ny < -0.45;
    input.setStick(dead ? 0 : nx * m, dead ? 0 : -ny * m, run);
    knob.current.style.translate = `${nx * m * q.r}px ${ny * m * q.r}px`;
    base.current!.dataset.run = String(run);
  };
  const stickUp = (e: PointerEvent<HTMLDivElement>) => {
    if (stick.current?.id !== e.pointerId) return;
    stick.current = null;
    input.setStick(0, 0, false);
    if (knob.current) knob.current.style.translate = "0 0";
    if (base.current) {
      base.current.style.translate = "0 0";
      base.current.style.opacity = "";
      base.current.dataset.run = "false";
    }
  };

  const ground = s.mode === MODE.ground;
  const heals = (s.items.kit ?? 0) + (s.items.coco ?? 0) + (s.items.rapadura ?? 0);
  const nades = s.items[s.throwItem] ?? 0;
  const gun = s.guns[s.slot];
  const fireDown = () => input.setFire(true);
  const fireUp = () => input.setFire(false);

  return (
    <div className="absolute inset-0" style={{ opacity: settings.hudOpacity }}>
      <div
        className="pointer-events-auto absolute inset-y-0 right-0 left-[42%] touch-none"
        onPointerDown={(e) => {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          looks.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        }}
        onPointerMove={(e) => {
          const l = looks.current.get(e.pointerId);
          if (!l) return;
          look(e.clientX - l.x, e.clientY - l.y);
          l.x = e.clientX;
          l.y = e.clientY;
        }}
        onPointerUp={(e) => looks.current.delete(e.pointerId)}
        onPointerCancel={(e) => looks.current.delete(e.pointerId)}
      />
      <div className="pointer-events-auto absolute top-[34%] bottom-0 left-0 w-[42%] touch-none" onPointerDown={stickDown} onPointerMove={stickMove} onPointerUp={stickUp} onPointerCancel={stickUp}>
        <div ref={base} data-run="false" style={spot(33, k, { left: 9, bottom: 9 })} className="group absolute grid place-items-center rounded-full border-2 border-paper/60 bg-ink/35 opacity-75 data-[run=true]:border-ipe">
          <Icon n="pular" s={18} className="absolute -top-6 text-ipe opacity-0 group-data-[run=true]:opacity-100" />
          <div ref={knob} className="size-[44%] rounded-full border-2 border-ink/50 bg-paper/90 group-data-[run=true]:bg-ipe" />
        </div>
      </div>

      {ground && (
        <>
          <Pad style={spot(24, k, { right: 7, bottom: 15 })} label="Atirar" icon="tiro" tone="bg-urucum/85" big onDown={fireDown} onUp={fireUp} onDrag={look} />
          {settings.leftFire && <Pad style={spot(16, k, { left: 36, bottom: 50 })} label="Atirar com a mão esquerda" icon="tiro" tone="bg-urucum/75" onDown={fireDown} onUp={fireUp} onDrag={look} />}
          <Pad style={spot(15, k, { right: 34, bottom: 9 })} label="Mirar" icon="mira" active={s.aiming} onDown={() => input.toggleAim()} onDrag={look} />
          <Pad style={spot(15, k, { right: 4, bottom: 43 })} label="Pular" icon="pular" onDown={press("pular")} />
          <Pad style={spot(14, k, { right: 22, bottom: 43 })} label="Agachar" icon="agachar" active={s.crouch} onDown={press("agachar")} />
          {gun && gun.id !== "facao" && <Pad style={spot(13, k, { right: 37, bottom: 28 })} label="Recarregar" icon="recarregar" onDown={press("recarregar")} />}
          {nades > 0 && <Pad style={spot(13, k, { right: 5, bottom: 62 })} label="Arremessar" icon={s.throwItem === "granada" ? "granada" : "poeira"} badge={nades} onDown={press("granada")} onUp={() => input.endThrow()} onDrag={look} />}
          {heals > 0 && <Pad style={spot(13, k, { right: 22, bottom: 61 })} label="Curar" icon="cura" tone="bg-folha/80" badge={heals} active={!!s.using} onDown={() => game.heal()} />}
        </>
      )}
      {(s.canLeap || s.canOpen) && (
        <Pad style={spot(27, k, { right: 9, bottom: 16 })} label={s.canLeap ? "Saltar do avião" : "Abrir paraquedas"} icon="saltar" tone="bg-urucum/90" big onDown={press("pular")} />
      )}
    </div>
  );
}
