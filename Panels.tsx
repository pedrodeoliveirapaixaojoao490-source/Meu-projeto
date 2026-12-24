"use client";

import { type FormEvent, type ReactNode, useEffect, useMemo, useState } from "react";
import { type ThumbStudio, useThumb } from "@/game/client/thumbs";
import type { HistoryRow, Me, RankBy, RankRow } from "@/game/shared/account";
import { CATALOG, CATALOG_BY_ID, type CatalogItem, type CharacterDef, FREE_ITEMS, type Kind, KIND_LABEL, KINDS, type Loadout, RARITY_LABEL } from "@/game/shared/catalog";
import { api, errorText } from "@/lib/api";
import { AccountForm } from "./Entry";
import { Bar, Btn, clock, Field, Icon, IconBtn, num, Pataca, Segment, Spinner } from "./ui";

export const RARITY_BG = ["", "bg-paper2", "bg-ceu", "bg-rosa", "bg-ipe"];

export function Sheet({ title, onClose, children, side }: { title: string; onClose: () => void; children: ReactNode; side?: ReactNode }) {
  return (
    <section aria-label={title} className="anim-slide cut-l grain absolute inset-y-3 right-[max(0.75rem,env(safe-area-inset-right))] flex w-[min(58%,54rem)] flex-col gap-3 bg-ink p-4 lg:inset-y-6 lg:p-6">
      <header className="flex items-center justify-between gap-3">
        <h2 className="font-display text-[clamp(1.90rem,7vh,3.20rem)] leading-none font-black">{title}</h2>
        <div className="flex items-center gap-2">
          {side}
          <IconBtn n="fechar" label={`Fechar ${title}`} onClick={onClose} className="bg-ink3" />
        </div>
      </header>
      {children}
    </section>
  );
}

export function Coins({ n }: { n: number }) {
  return (
    <span className="flex items-center gap-1.5 font-display text-[1.60rem] leading-none tabular-nums">
      <Pataca s={22} />
      {num(n)}
    </span>
  );
}

function Card({ item, studio, owned, equipped, picked, showPrice, onClick }: { item: CatalogItem; studio: ThumbStudio | null; owned: boolean; equipped: boolean; picked: boolean; showPrice: boolean; onClick: () => void }) {
  const url = useThumb(studio, item.id);
  return (
    <button type="button" onClick={onClick} aria-pressed={picked} className={`cut group flex flex-col text-left ${picked ? "bg-paper text-ink" : "bg-ink2 text-paper hover:bg-ink3"}`}>
      <span className={`relative block aspect-square w-full overflow-hidden ${RARITY_BG[item.rarity]}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- miniatura gerada no aparelho */}
        {url && url !== "data:," && <img src={url} alt="" className="size-full object-cover" draggable={false} />}
        {equipped && <span className="absolute top-0 right-0 bg-folha px-1.5 py-0.5 text-paper"><Icon n="certo" s={14} /></span>}
      </span>
      <span className="flex flex-1 flex-col justify-between gap-1 px-2 pt-1.5 pb-2">
        <span className="font-display text-[1.05rem] leading-[1.02]">{item.name}</span>
        {showPrice && <span className="flex items-center gap-1 text-[13px] font-semibold tabular-nums">{owned ? "No baú" : <><Pataca s={14} />{num(item.price)}</>}</span>}
      </span>
    </button>
  );
}

/** Loja, baú e personagens usam a mesma vitrine com filtros diferentes. */
export function CatalogPanel({ mode, me, studio, onMe, onPreview, onClose, onToast }: {
  mode: "loja" | "bau" | "personagens";
  me: Me;
  studio: ThumbStudio | null;
  onMe: (m: Me) => void;
  onPreview: (lo: Loadout, kind: Kind) => void;
  onClose: () => void;
  onToast: (t: string) => void;
}) {
  const kinds = mode === "personagens" ? (["personagem"] as Kind[]) : KINDS.filter((k) => k !== "personagem");
  const [kind, setKind] = useState<Kind>(kinds[0]);
  const [pick, setPick] = useState<string>(me.loadout[kinds[0]]);
  const [busy, setBusy] = useState(false);
  const owned = useMemo(() => new Set([...FREE_ITEMS, ...me.owned]), [me.owned]);
  const list = CATALOG.filter((i) => i.kind === kind && (mode !== "bau" || owned.has(i.id)) && (mode !== "loja" || i.price > 0));
  const item = CATALOG_BY_ID[pick] ?? CATALOG_BY_ID[me.loadout[kind]];
  const has = owned.has(item.id);
  const on = me.loadout[item.kind] === item.id;
  const perk = item.kind === "personagem" ? (item as CharacterDef).perk : null;

  const choose = (id: string, k: Kind) => {
    setPick(id);
    onPreview({ ...me.loadout, [k]: id }, k);
  };
  const tab = (k: Kind) => {
    setKind(k);
    choose(me.loadout[k], k);
  };
  const act = async () => {
    setBusy(true);
    try {
      if (!has) onMe(await api<Me>("/shop", "POST", { item: item.id }));
      const lo = { ...me.loadout, [item.kind]: item.id };
      onMe(await api<Me>("/me", "PATCH", { loadout: lo }));
      onPreview(lo, item.kind);
      onToast(has ? `${item.name} equipado` : `${item.name} agora é seu`);
    } catch (e) {
      onToast(errorText(e));
    }
    setBusy(false);
  };

  return (
    <>
      <div key={item.id} className="anim-rise absolute bottom-[max(0.90rem,env(safe-area-inset-bottom))] left-[max(1rem,env(safe-area-inset-left))] w-[min(36%,21rem)] lg:bottom-8 lg:left-8">
        <div className="cut-l grain bg-ink/92 p-4">
          <p className="flex items-center gap-2 text-[13px] font-semibold text-dim">
            <span className={`inline-block size-3 ${RARITY_BG[item.rarity]}`} />
            {RARITY_LABEL[item.rarity]}
            {item.kind === "personagem" && ` · ${(item as CharacterDef).role}`}
          </p>
          <h3 className="mt-1 font-display text-[clamp(1.70rem,6.500vh,2.70rem)] leading-[0.95] font-black">{item.name}</h3>
          <p className="mt-2 line-clamp-3 text-sm leading-snug text-paper2">{item.desc}</p>
          {perk && (
            <p className="mt-2 border-l-4 border-urucum pl-2 text-sm leading-snug">
              <b className="font-semibold">{perk.name}.</b> {perk.text}.
            </p>
          )}
          <Btn kind={has ? "papel" : "forte"} className="mt-3 w-full" disabled={busy || on || (!has && me.coins < item.price)} onClick={act}>
            {busy ? <Spinner>Um instante</Spinner> : on ? "Em uso" : has ? "Usar" : me.coins < item.price ? `Faltam ${num(item.price - me.coins)}` : <>Comprar <Pataca s={20} /> {num(item.price)}</>}
          </Btn>
        </div>
      </div>
      <Sheet title={mode === "loja" ? "Loja" : mode === "bau" ? "Baú" : "Personagens"} onClose={onClose} side={<Coins n={me.coins} />}>
        {kinds.length > 1 && <Segment label="Categoria" small value={kind} onChange={tab} options={kinds.map((k) => [k, KIND_LABEL[k]] as const)} />}
        <div className="scroll-ink min-h-0 flex-1 pr-1">
          <div className={`grid gap-2 ${mode === "personagens" ? "grid-cols-3" : "grid-cols-[repeat(auto-fill,minmax(clamp(5.80rem,11vw,8.60rem),1fr))]"}`}>
            {list.map((i) => (
              <Card key={i.id} item={i} studio={studio} owned={owned.has(i.id)} equipped={me.loadout[i.kind] === i.id} picked={i.id === item.id} showPrice={mode !== "bau"} onClick={() => choose(i.id, i.kind)} />
            ))}
          </div>
          {mode === "bau" && list.length <= 1 && <p className="mt-4 text-sm text-dim">Só o básico por aqui. Ganhe patacas nas partidas e visite a loja.</p>}
        </div>
      </Sheet>
    </>
  );
}

function Stat({ v, t }: { v: string; t: string }) {
  return (
    <div>
      <div className="font-display text-[clamp(1.70rem,6vh,2.60rem)] leading-none tabular-nums">{v}</div>
      <div className="mt-0.5 text-[13px] text-dim">{t}</div>
    </div>
  );
}

export function ProfilePanel({ me, onMe, onLogout, onClose, onToast }: { me: Me; onMe: (m: Me) => void; onLogout: () => void; onClose: () => void; onToast: (t: string) => void }) {
  const [tab, setTab] = useState<"numeros" | "partidas" | "conta">("numeros");
  const [rows, setRows] = useState<HistoryRow[] | null>(null);
  const [fail, setFail] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    api<HistoryRow[]>("/history").then((r) => live && setRows(r)).catch((e) => live && setFail(errorText(e)));
    return () => {
      live = false;
    };
  }, []);
  const s = me.stats;
  const rename = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    try {
      onMe(await api<Me>("/me", "PATCH", { name: new FormData(e.currentTarget).get("name") }));
      onToast("Nome atualizado");
    } catch (x) {
      onToast(errorText(x));
    }
  };
  return (
    <Sheet title={me.name} onClose={onClose}>
      <div className="flex items-center gap-3 text-sm font-semibold">
        <span className="font-display text-2xl leading-none">Nível {me.level}</span>
        <Bar value={me.into} max={me.need} className="cut h-3 flex-1" />
        <span className="tabular-nums">{num(me.into)} / {num(me.need)} XP</span>
      </div>
      <Segment label="Seção do perfil" small value={tab} onChange={setTab} options={[["numeros", "Números"], ["partidas", "Partidas"], ["conta", "Conta"]]} />
      <div className="scroll-ink min-h-0 flex-1 pr-1">
        {tab === "numeros" && (
          <div className="grid grid-cols-3 gap-x-4 gap-y-[3.500vh]">
            <Stat v={num(s.matches)} t="partidas" />
            <Stat v={num(s.wins)} t="vitórias" />
            <Stat v={s.matches ? `${Math.round((s.wins / s.matches) * 100)}%` : "0%"} t="de vitórias" />
            <Stat v={num(s.kills)} t="abates" />
            <Stat v={s.matches ? (s.kills / Math.max(1, s.matches - s.wins)).toFixed(2).replace(".", ",") : "0"} t="abates por queda" />
            <Stat v={num(s.bestKills)} t="recorde em uma partida" />
            <Stat v={num(s.top10)} t="vezes entre os 10" />
            <Stat v={num(s.damage)} t="de dano causado" />
            <Stat v={`${Math.floor(s.playSeconds / 3600)}h${String(Math.floor((s.playSeconds % 3600) / 60)).padStart(2, "0")}`} t="em jogo" />
          </div>
        )}
        {tab === "partidas" &&
          (fail ? (
            <p className="text-sm">{fail}</p>
          ) : !rows ? (
            <Spinner>Buscando partidas</Spinner>
          ) : rows.length === 0 ? (
            <p className="max-w-[44ch] text-[15px] text-paper2">Nenhuma partida ainda. Feche esta tela e aperte Jogar: o avião sai em segundos.</p>
          ) : (
            <table className="w-full text-sm tabular-nums">
              <thead className="text-left text-[13px] text-dim">
                <tr><th className="pb-2 font-medium">Lugar</th><th className="font-medium">Modo</th><th className="text-right font-medium">Abates</th><th className="text-right font-medium">Dano</th><th className="text-right font-medium">Tempo</th><th className="text-right font-medium">Patacas</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t border-ink3/60">
                    <td className={`py-1.5 font-display text-2xl leading-none ${r.place === 1 ? "text-ipe" : ""}`}>{r.place}º</td>
                    <td>{r.mode === "online" ? "Online" : r.mode === "sala" ? "Sala" : "Bots"}</td>
                    <td className="text-right">{r.kills}</td>
                    <td className="text-right">{num(r.damage)}</td>
                    <td className="text-right">{clock(r.seconds)}</td>
                    <td className="text-right">+{r.coins}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        {tab === "conta" && (
          <div className="flex flex-col gap-4">
            {me.guest ? (
              <div>
                <p className="mb-3 max-w-[48ch] text-[15px] leading-snug">Você joga como convidado. Crie uma conta para levar nível, patacas e baú para qualquer aparelho.</p>
                <AccountForm upgrade onEnter={(m) => { onMe(m); onToast("Conta criada, progresso salvo"); }} />
              </div>
            ) : (
              <>
                <p className="text-sm text-dim">{me.email}</p>
                <form onSubmit={rename} className="flex max-w-md items-end gap-2">
                  <div className="flex-1"><Field name="name" label="Nome de jogador" defaultValue={me.name} minLength={3} maxLength={16} required /></div>
                  <Btn type="submit">Salvar</Btn>
                </form>
                <div><Btn kind="tinta" className="bg-ink3" onClick={onLogout}><Icon n="sair" /> Sair da conta</Btn></div>
              </>
            )}
          </div>
        )}
      </div>
    </Sheet>
  );
}

export function RankingPanel({ studio, onClose }: { studio: ThumbStudio | null; onClose: () => void }) {
  const [by, setBy] = useState<RankBy>("vitorias");
  const [data, setData] = useState<{ by: RankBy; rows: RankRow[] } | null>(null);
  const [fail, setFail] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    api<RankRow[]>(`/ranking?por=${by}`).then((rows) => live && setData({ by, rows })).catch((e) => live && setFail(errorText(e)));
    return () => {
      live = false;
    };
  }, [by]);
  const rows = data?.by === by ? data.rows : null;
  return (
    <Sheet title="Ranking" onClose={onClose}>
      <Segment label="Ordenar por" small value={by} onChange={setBy} options={[["vitorias", "Vitórias"], ["abates", "Abates"], ["nivel", "Experiência"]]} />
      <div className="scroll-ink min-h-0 flex-1 pr-1">
        {fail ? (
          <p className="text-sm">{fail}</p>
        ) : !rows ? (
          <Spinner>Somando os pontos</Spinner>
        ) : rows.length === 0 ? (
          <p className="max-w-[44ch] text-[15px] text-paper2">O quadro está em branco. Termine uma partida e seja o primeiro nome da lista.</p>
        ) : (
          <ol>
            {rows.map((r) => (
              <li key={r.pos} className={`flex h-12 items-center gap-3 border-t border-ink3/60 px-2 ${r.me ? "bg-paper text-ink" : ""}`}>
                <span className="w-9 font-display text-[1.70rem] leading-none tabular-nums">{r.pos}</span>
                <Face id={r.char} studio={studio} />
                <span className="flex-1 truncate font-semibold">{r.name}</span>
                <span className={`text-[13px] ${r.me ? "text-ink/70" : "text-dim"}`}>nível {r.level}</span>
                <span className="w-24 text-right font-display text-2xl leading-none tabular-nums">{num(r.value)}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </Sheet>
  );
}

export function Face({ id, studio, className = "size-9" }: { id: string; studio: ThumbStudio | null; className?: string }) {
  const url = useThumb(studio, id);
  return (
    <span className={`cut block shrink-0 overflow-hidden bg-paper2 ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- miniatura gerada no aparelho */}
      {url && url !== "data:," && <img src={url} alt="" className="size-full object-cover" draggable={false} />}
    </span>
  );
}
