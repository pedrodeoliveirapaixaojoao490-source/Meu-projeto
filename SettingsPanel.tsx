"use client";

import { useEffect, useState } from "react";
import { LEVEL_LABEL, LEVELS } from "@/game/client/render/quality";
import { type Action, ACTION_LABEL, DEFAULT_KEYS, DEFAULT_SETTINGS, type Settings } from "@/game/client/settings";
import { Btn, Segment, Slider, Toggle } from "./ui";

type Tab = "graficos" | "audio" | "controles" | "teclas";
const pct = (v: number) => `${Math.round(v * 100)}%`;

const KEY_NAME: Record<string, string> = { Space: "Espaço", ShiftLeft: "Shift", ShiftRight: "Shift dir.", ControlLeft: "Ctrl", AltLeft: "Alt", Tab: "Tab", Enter: "Enter", Backquote: "'" };
export const keyName = (c: string) => KEY_NAME[c] ?? c.replace(/^Key|^Digit|^Numpad/, "").replace("Arrow", "Seta ");

export function SettingsPanel({ value, onChange, touch, inMatch, autoLevel }: { value: Settings; onChange: (s: Settings) => void; touch: boolean; inMatch?: boolean; autoLevel: string }) {
  const [tab, setTab] = useState<Tab>("graficos");
  const [grab, setGrab] = useState<Action | null>(null);
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => onChange({ ...value, [k]: v });

  useEffect(() => {
    if (!grab) return;
    const on = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code !== "Escape") {
        const keys = { ...value.keys };
        // tecla repetida troca de lugar com a ação antiga
        for (const a of Object.keys(keys) as Action[]) if (keys[a] === e.code) keys[a] = keys[grab];
        keys[grab] = e.code;
        onChange({ ...value, keys });
      }
      setGrab(null);
    };
    window.addEventListener("keydown", on, true);
    return () => window.removeEventListener("keydown", on, true);
  }, [grab, value, onChange]);

  const tabs: [Tab, string][] = [["graficos", "Gráficos"], ["audio", "Áudio"], ["controles", "Controles"]];
  if (!touch) tabs.push(["teclas", "Teclas"]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <Segment label="Seção" value={tab} onChange={setTab} options={tabs} small />
      <div className="scroll-ink min-h-0 flex-1 divide-y divide-ink3/60 pr-2">
        {tab === "graficos" && (
          <>
            <div className="space-y-2 pb-3">
              <p className="text-sm font-medium">Qualidade</p>
              <Segment label="Qualidade" small value={value.quality} onChange={(v) => set("quality", v)} options={[["auto", "Auto"], ...LEVELS.map((l) => [l, LEVEL_LABEL[l]] as const)]} />
              <p className="text-xs text-dim">
                {value.quality === "auto" ? `Seu aparelho está usando ${autoLevel}.` : "Ultra liga brilho e sombras longas. Baixo é para celulares simples."}
                {inMatch && " A troca de qualidade vale a partir da próxima partida."}
              </p>
            </div>
            <Toggle label="Resolução dinâmica" hint="Reduz a nitidez por instantes para manter a fluidez." value={value.dynamicRes} onChange={(v) => set("dynamicRes", v)} />
            <div className="space-y-2 py-3">
              <p className="text-sm font-medium">Limite de quadros</p>
              <Segment label="Limite de quadros" small value={value.fpsCap} onChange={(v) => set("fpsCap", v)} options={[[30, "30"], [60, "60"], [0, "Livre"]]} />
            </div>
            <Toggle label="Mostrar FPS e ping" value={value.showFps} onChange={(v) => set("showFps", v)} />
          </>
        )}
        {tab === "audio" && (
          <>
            <Slider label="Volume geral" min={0} max={1} value={value.master} format={pct} onChange={(v) => set("master", v)} />
            <Slider label="Efeitos" min={0} max={1} value={value.sfx} format={pct} onChange={(v) => set("sfx", v)} />
            <Slider label="Música do lobby" min={0} max={1} value={value.music} format={pct} onChange={(v) => set("music", v)} />
            {touch && <Toggle label="Vibração" value={value.vibrate} onChange={(v) => set("vibrate", v)} />}
          </>
        )}
        {tab === "controles" && (
          <>
            <Slider label="Sensibilidade da câmera" min={0.2} max={3} value={value.sens} onChange={(v) => set("sens", v)} />
            <Slider label="Sensibilidade mirando" min={0.1} max={3} value={value.sensAim} onChange={(v) => set("sensAim", v)} />
            <Slider label="Sensibilidade na luneta" min={0.1} max={3} value={value.sensScope} onChange={(v) => set("sensScope", v)} />
            <Toggle label="Inverter eixo vertical" value={value.invertY} onChange={(v) => set("invertY", v)} />
            <Toggle label="Coleta automática" hint="Pega munição, curas e proteção melhores ao passar por cima." value={value.autoPickup} onChange={(v) => set("autoPickup", v)} />
            {touch ? (
              <>
                <Toggle label="Auxílio de mira" hint="Desacelera a câmera sobre o alvo." value={value.aimAssist} onChange={(v) => set("aimAssist", v)} />
                <Toggle label="Alavanca flutuante" hint="Nasce onde o polegar encosta." value={value.floatingStick} onChange={(v) => set("floatingStick", v)} />
                <Toggle label="Botão de tiro à esquerda" value={value.leftFire} onChange={(v) => set("leftFire", v)} />
                <Slider label="Tamanho dos botões" min={0.75} max={1.35} value={value.hudScale} format={pct} onChange={(v) => set("hudScale", v)} />
                <Slider label="Opacidade dos botões" min={0.3} max={1} value={value.hudOpacity} format={pct} onChange={(v) => set("hudOpacity", v)} />
              </>
            ) : (
              <Toggle label="Alternar mira" hint="Um clique abre a mira, outro fecha." value={value.toggleAim} onChange={(v) => set("toggleAim", v)} />
            )}
          </>
        )}
        {tab === "teclas" &&
          (Object.keys(ACTION_LABEL) as Action[]).map((a) => (
            <div key={a} className="flex min-h-11 items-center justify-between gap-4">
              <span className="text-sm font-medium">{ACTION_LABEL[a]}</span>
              <button type="button" onClick={() => setGrab(a)} className={`cut h-9 min-w-28 px-3 font-display text-lg leading-none ${grab === a ? "bg-ipe text-ink" : "bg-ink3 text-paper hover:bg-paper hover:text-ink"}`}>
                {grab === a ? "Aperte a tecla" : keyName(value.keys[a])}
              </button>
            </div>
          ))}
      </div>
      <div className="flex justify-end">
        <Btn kind="tinta" size="s" className="bg-ink3" onClick={() => onChange(tab === "teclas" ? { ...value, keys: { ...DEFAULT_KEYS } } : { ...DEFAULT_SETTINGS, keys: value.keys })}>
          {tab === "teclas" ? "Restaurar teclas" : "Restaurar padrão"}
        </Btn>
      </div>
    </div>
  );
}
