"use client";

import { type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, useId } from "react";
import { BRAND } from "@/game/brand";

// ------------------------------------------------------------------ ícones

const gear = (() => {
  const p: string[] = [];
  for (let i = 0; i < 8; i++) {
    for (const [o, r] of [[-0.2, 7.6], [-0.13, 10.6], [0.13, 10.6], [0.2, 7.6]]) {
      const a = (i / 8) * Math.PI * 2 + o;
      p.push(`${p.length ? "L" : "M"}${(12 + Math.cos(a) * r).toFixed(1)} ${(12 + Math.sin(a) * r).toFixed(1)}`);
    }
  }
  return `${p.join("")}ZM12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8Z`;
})();

const ICONS = {
  loja: "M3 9l2-6h14l2 6v1.6a3 3 0 0 1-1.6 2.7V21H4.6v-7.7A3 3 0 0 1 3 10.600zM7 15v3.500h10V15z",
  bau: "M4 10.500C4 7 6 5 8.500 5h7C18 5 20 7 20 10.500v.7h-5.500V9h-5v2.200H4zM4 13h5.500v2.300h5V13H20v7H4z",
  pessoa: "M12 2.500a4.500 4.500 0 1 1 0 9 4.500 4.500 0 0 1 0-9ZM3.500 21.500c0-5 3.700-8 8.500-8s8.500 3 8.500 8z",
  ficha: "M3 4.500h18v15H3zM6 8v8h5V8zM13.500 9v2H19V9zm0 4v2h4v-2z",
  trofeu: "M6 2.500h12v2.300h3.200V8a4.200 4.200 0 0 1-4 4.200A5.600 5.600 0 0 1 13.400 15v3h3.800v3.500H6.800V18h3.800v-3a5.600 5.600 0 0 1-3.800-2.800A4.200 4.200 0 0 1 2.800 8V4.800H6zM5 7v1c0 .9.500 1.600 1.300 2L6 7zm14 0h-1l-.3 3C18.500 9.600 19 8.900 19 8z",
  engrenagem: gear,
  presente: "M3 8.200h4.700A3 3 0 0 1 12 4.400a3 3 0 0 1 4.300 3.800H21v3.900h-7.700V8.500h-2.600v3.600H3zM4 14h6.700v7.500H4zm9.300 0H20v7.500h-6.700z",
  tela: "M3 3h7v3H6v4H3zm11 0h7v7h-3V6h-4zM3 14h3v4h4v3H3zm15 0h3v7h-7v-3h4z",
  voltar: "M14.500 3.500 6 12l8.500 8.500 2.700-2.700L11.400 12l5.800-5.800z",
  fechar: "M5.300 3 12 9.700 18.700 3 21 5.300 14.300 12l6.700 6.700-2.300 2.300L12 14.300 5.300 21 3 18.700 9.700 12 3 5.300z",
  tiro: "M12 1.500c3 2.800 4.200 6 4.200 9.300v5H7.800v-5c0-3.300 1.200-6.500 4.200-9.300ZM7.800 18h8.400v4.500H7.800z",
  mira: "M10.800 1.500h2.400V7h-2.400zm0 15.500h2.400v5.500h-2.400zM1.500 10.800H7v2.400H1.500zm15.500 0h5.500v2.400H17zM12 9.200a2.800 2.800 0 1 1 0 5.600 2.800 2.800 0 0 1 0-5.600Z",
  pular: "M12 2.500 19.500 11H15v6H9v-6H4.500zM4.500 19h15v2.500h-15z",
  agachar: "M12 17 4.500 8.500H9v-6h6v6h4.500zM4.500 19h15v2.500h-15z",
  recarregar: "M12 4.300a7.800 7.800 0 1 0 7.600 9.600h-3.300A4.700 4.700 0 1 1 12 7.500v3L18.500 6 12 1.500z",
  cura: "M9 3h6v6h6v6h-6v6H9v-6H3V9h6z",
  granada: "M9.500 2.500H15v2.700l3 1.300v2.300l-3-.8v.7a7 7 0 1 1-5.500 0z",
  poeira: "M7 19.500a5 5 0 1 1 .8-9.900A6 6 0 0 1 19 11.400a4.100 4.100 0 0 1-.8 8.100z",
  mapa: "M2.500 5 9 2.500l6 2.300L21.500 2.500V19L15 21.500l-6-2.300L2.500 21.500zM9 6v10.500l6 2.300V8.300z",
  correr: "M4 4l8 8-8 8zM12.500 4l8 8-8 8z",
  pausa: "M5.500 3.500h4.700v17H5.500zM13.800 3.500h4.700v17h-4.700z",
  gesto: "M7 11V5.300a1.500 1.500 0 0 1 3 0V10V3.800a1.500 1.500 0 0 1 3 0V10V4.800a1.500 1.500 0 0 1 3 0v6.500V7.500a1.500 1.500 0 0 1 3 0V14c0 4.500-2.600 7.700-6.700 7.700-3.200 0-5-1.600-6.500-4.600L3.300 13c-.8-1.700 1.200-3 2.400-1.600z",
  saltar: "M12 2c5 0 9 3.600 9.300 8.200L14.500 11 12 21.500 9.500 11l-6.800-.8C3 5.600 7 2 12 2Z",
  abate: "M4.500 2.500 12 10l7.500-7.500 2 2L14 12l7.500 7.500-2 2L12 14l-7.500 7.500-2-2L10 12 2.500 4.500z",
  cadeado: "M7 10V7.500a5 5 0 0 1 10 0V10h2v11.500H5V10zm3 0h4V7.500a2 2 0 0 0-4 0z",
  certo: "M9.200 21 2 13.700l2.900-2.900 4.300 4.300L19.300 4.600 22 7.600z",
  olho: "M12 5c5 0 8.600 3.900 10 7-1.400 3.100-5 7-10 7S3.400 15.100 2 12c1.400-3.100 5-7 10-7Zm0 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z",
  sair: "M3 3h10v4h-3V6H6v12h4v-1h3v4H3zM14.500 7l6 5-6 5v-3.300H9v-3.400h5.500z",
  sol: "M12 7.200a4.800 4.800 0 1 1 0 9.600 4.800 4.800 0 0 1 0-9.600ZM11 1h2l.6 4h-3.200zm0 22h2l.6-4h-3.200zM1 11v2l4 .6v-3.200zm22 0v2l-4 .6v-3.200zM3.500 4.900l1.400-1.400 3.200 2.400-2.200 2.200zm17 14.200-1.400 1.400-3.200-2.400 2.200-2.200zM3.500 19.100l1.400 1.400 3.200-2.400-2.200-2.200zm17-14.200-1.400-1.400-3.200 2.400 2.200 2.200z",
  escudo: "M12 2l8.500 3v6c0 5.500-3.600 9.200-8.500 11-4.900-1.800-8.500-5.500-8.500-11V5z",
  capacete: "M12 4c5.500 0 9 3.800 9 9.500V16h-6.500l-1.200 3H4.500L3 13.500C3 7.800 6.500 4 12 4Z",
} as const;
export type IconName = keyof typeof ICONS;

export function Icon({ n, s = 22, className = "" }: { n: IconName; s?: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={s} height={s} className={`shrink-0 ${className}`} aria-hidden="true">
      <path d={ICONS[n]} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}

/** Moeda da ilha, com o sol entalhado. */
export function Pataca({ s = 20 }: { s?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={s} height={s} className="shrink-0" aria-hidden="true">
      <path d="M12 1l4 1.200 3.500 2.600L22 8.500l.8 4L21.500 17l-3 3.500L14.500 22.700 10 22.800 6 21 3 17.500 1.400 13 2 8.500 4.500 4.500 8 1.900z" fill="#f3b526" />
      <path d="M12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10Z" fill="#1c1511" />
      <path d="M12 9.200a2.800 2.800 0 1 1 0 5.600 2.800 2.800 0 0 1 0-5.600ZM11.300 3h1.400l.3 2.600h-2zm0 18h1.400l.3-2.600h-2zM3 11.300v1.400l2.600.3v-2zm18 0v1.400l-2.600.3v-2z" fill="#f3b526" />
    </svg>
  );
}

const WING = "M50 45Q63 31 82 31L92 25L89 34L95 37L88 42L91 48L82 48L81 55Q64 51 53 62Z";
/** Carcará de asas abertas, a marca do jogo. */
export function Bird({ className = "", ink = "currentColor", cut = "transparent", beak = "#d93d1a" }: { className?: string; ink?: string; cut?: string; beak?: string }) {
  return (
    <svg viewBox="4 21 92 68" className={className} aria-hidden="true">
      <g fill={ink}>
        <path d={WING} />
        <path d={WING} transform="matrix(-1 0 0 1 100 0)" />
        <ellipse cx="50" cy="56" rx="6.600" ry="17" />
        <path d="M46 69L40 87L50 83L60 87L54 69Z" />
        <circle cx="50" cy="37" r="6.600" />
      </g>
      <path d="M46.400 34.500Q50 22.500 53.600 34.500L50 39Z" fill={beak} />
      <g stroke={cut} strokeWidth="1.400" fill="none">
        <path d="M61 41L64 51M67 38L70 50M73 36L76 49M79 35L81 47M39 41L36 51M33 38L30 50M27 36L24 49M21 35L19 47" />
      </g>
    </svg>
  );
}

export function Logo({ className = "" }: { className?: string }) {
  return (
    <h1 className={`relative font-display leading-[0.78] font-black ${className}`}>
      <span className="print -mt-[0.2em] block w-max">
        {/* folga para o acento e a última letra caberem na área entalhada */}
        <span className="carved block w-max pt-[0.24em] pr-[0.06em] pb-[0.04em] tracking-[-0.01em]">{BRAND.name}</span>
      </span>
      <span className="mt-[0.5em] block text-[0.235em] leading-none font-normal text-ink">{BRAND.tagline}</span>
    </h1>
  );
}

// ---------------------------------------------------------------- controles

const KIND = {
  forte: "bg-urucum text-paper hover:bg-[#e84c25] active:bg-urucum2",
  papel: "bg-paper text-ink hover:bg-[#fff6de] active:bg-paper2",
  tinta: "bg-ink/88 text-paper hover:bg-ink3 active:bg-ink",
  ipe: "bg-ipe text-ink hover:bg-[#ffc944] active:bg-[#d99c12]",
} as const;
const SIZE = { s: "h-9 px-3 text-lg", m: "h-11 px-5 text-[1.35rem]", g: "h-14 px-7 text-3xl" } as const;

export function Btn({ kind = "papel", size = "m", className = "", ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: keyof typeof KIND; size?: keyof typeof SIZE }) {
  return <button type="button" {...p} className={`cut inline-flex items-center justify-center gap-2 font-display leading-none whitespace-nowrap transition-colors disabled:opacity-45 ${KIND[kind]} ${SIZE[size]} ${className}`} />;
}

export function IconBtn({ n, label, className = "", kind = "tinta", s = 20, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { n: IconName; label: string; kind?: keyof typeof KIND; s?: number }) {
  return (
    <button type="button" {...p} aria-label={label} title={label} className={`cut grid size-11 shrink-0 place-items-center transition-colors disabled:opacity-45 ${KIND[kind]} ${className}`}>
      <Icon n={n} s={s} />
    </button>
  );
}

export function Field({ label, hint, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-[13px] font-semibold text-paper">{label}</label>
      <input id={id} {...p} className="cut h-11 w-full bg-paper px-3 text-base font-medium text-ink placeholder:text-ink/55" />
      {hint && <p className="mt-1 text-xs text-dim">{hint}</p>}
    </div>
  );
}

/** Seletor de opções exclusivas. */
export function Segment<T extends string | number>({ value, options, onChange, label, small }: { value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; label: string; small?: boolean }) {
  return (
    <div role="radiogroup" aria-label={label} className="cut flex gap-[3px] bg-ink/88 p-[3px]">
      {options.map(([v, t]) => (
        <button key={v} type="button" role="radio" aria-checked={v === value} onClick={() => onChange(v)} className={`cut flex-1 px-2 font-display leading-none whitespace-nowrap transition-colors ${small ? "h-8 text-[1.05rem]" : "h-10 text-xl"} ${v === value ? "bg-paper text-ink" : "text-paper hover:bg-ink3"}`}>
          {t}
        </button>
      ))}
    </div>
  );
}

export function Slider({ label, value, min, max, step = 0.05, format, onChange }: { label: string; value: number; min: number; max: number; step?: number; format?: (v: number) => string; onChange: (v: number) => void }) {
  const id = useId();
  return (
    <div className="grid min-h-11 grid-cols-[minmax(0,1fr)_minmax(110px,38%)_3.20rem] items-center gap-3">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="h-8 w-full accent-urucum" />
      <output className="text-right font-display text-xl leading-none tabular-nums">{format ? format(value) : value.toFixed(2)}</output>
    </div>
  );
}

export function Toggle({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={value} onClick={() => onChange(!value)} className="flex min-h-11 w-full items-center justify-between gap-4 text-left">
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {hint && <span className="block text-xs text-dim">{hint}</span>}
      </span>
      <span className={`cut relative h-7 w-14 shrink-0 transition-colors ${value ? "bg-folha" : "bg-ink3"}`}>
        <span className={`cut absolute top-1 h-5 w-6 bg-paper transition-[left] ${value ? "left-7" : "left-1"}`} />
      </span>
    </button>
  );
}

export function Bar({ value, max, className = "", fill = "bg-ipe" }: { value: number; max: number; className?: string; fill?: string }) {
  return (
    <span className={`block overflow-hidden bg-ink3 ${className}`}>
      <span className={`block h-full transition-[width] duration-200 ${fill}`} style={{ width: `${Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100))}%` }} />
    </span>
  );
}

export function Spinner({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      <Icon n="sol" s={18} className="animate-spin [animation-duration:2.5s]" />
      {children}
    </span>
  );
}

export const clock = (s: number) => {
  const t = Math.max(0, Math.ceil(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};
export const num = (n: number) => n.toLocaleString("pt-BR");
