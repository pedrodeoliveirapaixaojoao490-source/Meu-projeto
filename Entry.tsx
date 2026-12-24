"use client";

import Image from "next/image";
import { type FormEvent, useEffect, useState } from "react";
import type { Me } from "@/game/shared/account";
import { showCode } from "@/game/shared/net";
import { api, errorText } from "@/lib/api";
import { lockLandscape } from "@/lib/screen";
import { Btn, Field, Icon, IconBtn, Logo, Segment, Spinner } from "./ui";

function Cover() {
  return <Image src="/images/capa.jpg" alt="" fill priority sizes="100vw" className="object-cover object-[58%_38%]" />;
}

/** Porta de entrada: jogar na hora como convidado, entrar ou criar conta. */
export function EntryScreen({ onEnter, invite }: { onEnter: (me: Me) => void; invite: string | null }) {
  const [form, setForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const guest = async () => {
    setBusy(true);
    setError(null);
    try {
      onEnter(await api<Me>("/auth/guest", "POST", {}));
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  return (
    <main className="absolute inset-0 overflow-hidden">
      <Cover />
      <div className="absolute inset-y-0 left-0 w-[70%] bg-linear-to-r from-[#d89a3c]/80 to-transparent" />
      <div className="scroll-ink absolute inset-y-0 left-0 flex w-full max-w-[33rem] flex-col py-4 pr-6 pl-[max(1.50rem,env(safe-area-inset-left))] sm:pl-[max(3rem,env(safe-area-inset-left))]">
        <div className="my-auto flex flex-col gap-[3vh]">
        <Logo className={`anim-rise ${form ? "text-[clamp(3rem,min(9vw,16vh),6.5rem)] [@media(max-height:520px)]:hidden" : "text-[clamp(3.9rem,min(13vw,24vh),8.8rem)]"}`} />
        {form ? (
          <AccountForm onEnter={onEnter} onBack={() => setForm(false)} />
        ) : (
          <div className="anim-rise flex max-w-[23rem] flex-col gap-3" style={{ animationDelay: "0.08s" }}>
            <p className="font-display text-[clamp(1.30rem,4.500vh,1.90rem)] leading-[1.05] text-ink">
              {invite ? "Chamaram você para a sala" : "Cinquenta saltam do céu."}
              <br />
              {invite ? <span className="font-black">{showCode(invite)}</span> : "Só um sai da ilha."}
            </p>
            <Btn kind="forte" size="g" disabled={busy} onClick={guest} className="mt-1">
              {busy ? <Spinner>Entrando</Spinner> : "Jogar agora"}
            </Btn>
            <Btn kind="tinta" onClick={() => setForm(true)}>Entrar ou criar conta</Btn>
            {error && <p role="alert" className="cut bg-ink px-3 py-2 text-sm font-medium text-paper">{error}</p>}
          </div>
        )}
        </div>
      </div>
    </main>
  );
}

export function AccountForm({ onEnter, onBack, upgrade }: { onEnter: (me: Me) => void; onBack?: () => void; upgrade?: boolean }) {
  const [tab, setTab] = useState<"entrar" | "criar">(upgrade ? "criar" : "entrar");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const me =
        tab === "criar"
          ? await api<Me>("/auth/register", "POST", { name: f.get("name"), email: f.get("email"), password: f.get("password") })
          : await api<Me>("/auth/login", "POST", { login: f.get("login"), password: f.get("password") });
      onEnter(me);
    } catch (x) {
      setError(errorText(x));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="anim-rise cut-l grain flex w-full max-w-[25rem] flex-col gap-3 bg-ink p-4">
      <div className="flex items-center gap-2">
        {onBack && <IconBtn n="voltar" label="Voltar" onClick={onBack} className="-ml-1" />}
        <div className="flex-1">
          <Segment label="Tipo de acesso" value={tab} onChange={setTab} options={[["entrar", "Entrar"], ["criar", "Criar conta"]]} />
        </div>
      </div>
      {tab === "criar" ? (
        <>
          <Field key="n" name="name" label="Nome de jogador" autoComplete="nickname" minLength={3} maxLength={16} required placeholder="Ex.: Mandacaru_7" />
          <Field key="e" name="email" type="email" label="E-mail" autoComplete="email" required placeholder="voce@exemplo.com" />
          <Field key="p" name="password" type="password" label="Senha" autoComplete="new-password" minLength={8} required hint="Mínimo de 8 caracteres." />
        </>
      ) : (
        <>
          <Field key="l" name="login" label="Nome ou e-mail" autoComplete="username" required />
          <Field key="s" name="password" type="password" label="Senha" autoComplete="current-password" required />
        </>
      )}
      {error && <p role="alert" className="cut bg-urucum2 px-3 py-2 text-sm font-medium">{error}</p>}
      <Btn kind="forte" type="submit" disabled={busy}>{busy ? <Spinner>Conferindo</Spinner> : tab === "criar" ? "Criar conta" : "Entrar"}</Btn>
    </form>
  );
}

const TIPS = [
  "Fora do Oásis, a Seca fere mais a cada fase. Olhe o relógio sob o mapa.",
  "Agachado você treme menos a mira e faz menos barulho.",
  "Água de coco cura aos poucos: tome antes da briga, não depois.",
  "O facho vermelho no horizonte marca suprimentos. E emboscadas.",
  "Mergulhe olhando para baixo na queda livre para chegar antes.",
  "Escopeta manda dentro de casa. No campo aberto, ela só espanta passarinho.",
  "A bomba de poeira também cega os bots. Use para atravessar a praça.",
  "Capacete reduz dano na cabeça até quebrar. Troque quando achar um melhor.",
];

export function LoadingScreen({ progress, error, onRetry }: { progress: number; error: string | null; onRetry: () => void }) {
  const [tip, setTip] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTip((v) => (v + 1) % TIPS.length), 4200);
    return () => clearInterval(t);
  }, []);
  return (
    <main className="absolute inset-0 overflow-hidden bg-ink">
      <Cover />
      <div className="absolute inset-x-0 bottom-0">
        <div className="teeth rotate-180" style={{ ["--teeth" as string]: "var(--color-ink)" }} />
        <div className="grain bg-ink px-[max(1.50rem,env(safe-area-inset-left))] pt-3 pb-[max(1.20rem,env(safe-area-inset-bottom))]">
          {error ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p role="alert" className="max-w-[60ch] text-[15px]">{error}</p>
              <Btn kind="forte" onClick={onRetry}>Tentar de novo</Btn>
            </div>
          ) : (
            <>
              <div className="flex items-baseline justify-between gap-6">
                <p className="text-[15px] leading-snug text-paper">{TIPS[tip]}</p>
                <span className="font-display text-4xl leading-none tabular-nums">{Math.round(progress * 100)}%</span>
              </div>
              <div className="cut mt-2 h-3 bg-ink3">
                <div className="h-full bg-urucum transition-[width] duration-300" style={{ width: `${Math.max(4, progress * 100)}%` }} />
              </div>
            </>
          )}
        </div>
      </div>
    </main>
  );
}

/** Em pé, o celular só mostra este aviso. */
export function OrientationGuard() {
  return (
    <div className="guard fixed inset-0 z-50 place-items-center bg-ipe p-8 text-center text-ink">
      <div className="flex max-w-xs flex-col items-center gap-5">
        <div className="cut-l grid h-32 w-[4.50rem] place-items-center bg-ink text-paper" style={{ animation: "tilt 3s ease-in-out infinite" }}>
          <Icon n="saltar" s={34} />
        </div>
        <p className="font-display text-5xl leading-[0.95] font-black">Vire o celular</p>
        <p className="text-base font-medium">A ilha só cabe na tela deitada. Se a rotação estiver travada, use a tela cheia.</p>
        <Btn kind="tinta" size="g" onClick={() => void lockLandscape()}>
          <Icon n="tela" /> Tela cheia
        </Btn>
      </div>
    </div>
  );
}
