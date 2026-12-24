import { useCallback, useSyncExternalStore } from "react";
import * as THREE from "three";
import { CATALOG_BY_ID, DEFAULT_LOADOUT, type Loadout } from "../shared/catalog";
import { MODE } from "../shared/rules";
import { WEAPON_INDEX, WEAPONS } from "../shared/weapons";
import type { Engine } from "./engine";
import { weaponMaterial, weaponModel } from "./render/arsenal";
import { CharacterModel } from "./render/character";
import { createParachute } from "./render/props";

const SIZE = 256;
/** Fundo por raridade: papéis de capa de folheto. */
const PAPER = [0, 0xe7d9b8, 0x8fc0d6, 0xeca6bd, 0xf2c14a];

/** Fotografa os itens da loja com os modelos reais do jogo, um por quadro. */
export class ThumbStudio {
  private readonly done = new Map<string, string>();
  private readonly jobs: string[] = [];
  private readonly ears = new Map<string, Set<(s: string) => void>>();
  private readonly scene = new THREE.Scene();
  private readonly cam = new THREE.PerspectiveCamera(28, 1, 0.05, 60);
  private readonly bg = new THREE.Color();
  private readonly holder = new THREE.Group();
  private skip = 0;

  constructor(private readonly engine: Engine) {
    const k = new THREE.DirectionalLight(0xfff0d8, 3.4);
    k.position.set(-2, 3.4, 4);
    const r = new THREE.DirectionalLight(0xbfe0ff, 1.5);
    r.position.set(3, 2, -3);
    this.scene.add(k, r, new THREE.HemisphereLight(0xdfeaf2, 0xa58a62, 2.1), this.holder);
    engine.before = () => this.work();
  }

  get(id: string): string | undefined {
    return this.done.get(id);
  }
  want(id: string, fn: (s: string) => void): () => void {
    let set = this.ears.get(id);
    if (!set) this.ears.set(id, (set = new Set()));
    set.add(fn);
    if (!this.done.has(id) && !this.jobs.includes(id)) this.jobs.push(id);
    return () => set.delete(fn);
  }

  private work() {
    if (!this.jobs.length || this.skip-- > 0) return;
    this.skip = this.engine.fps < 30 ? 3 : 0;
    const id = this.jobs.shift()!;
    if (this.done.has(id)) return;
    const url = this.shoot(id);
    if (!url) {
      this.jobs.push(id);
      this.skip = 20;
      return;
    }
    this.done.set(id, url);
    for (const f of this.ears.get(id) ?? []) f(url);
  }

  private shoot(id: string): string | null {
    const r = this.engine.renderer;
    const el = r.domElement;
    if (el.width < SIZE || el.height < SIZE) return null;
    this.holder.clear();
    let model: CharacterModel | null = null;
    const frame = (y: number, d: number, tx = 0, h = 0) => {
      this.cam.position.set(tx, y + h, d);
      this.cam.lookAt(tx, y, 0);
    };
    const item = CATALOG_BY_ID[id];
    if (!item && id in WEAPON_INDEX) {
      const w = weaponModel(WEAPON_INDEX[id], "arm_padrao");
      this.gun(w, "arm_padrao");
      this.bg.setHex(0x1d1712);
    } else if (!item) return "data:,";
    else {
      this.bg.setHex(PAPER[item.rarity]);
      if (item.kind === "camuflagem") this.gun(weaponModel(WEAPON_INDEX.gaviao, id), id);
      else if (item.kind === "paraquedas") {
        const p = createParachute(id, false);
        p.position.y = -3.2;
        p.rotation.set(0.42, 0.35, 0);
        this.holder.add(p);
        frame(0.15, 11.5);
      } else {
        const lo: Loadout = { ...DEFAULT_LOADOUT, [item.kind]: id };
        if (item.kind === "costas") lo.personagem = "tiao";
        if (item.kind === "roupa") lo.personagem = id === "folia" || id === "maresia" ? "nina" : id === "brigada" ? "jandira" : id === "doca" ? "bento" : id === "lida" ? "lia" : "tiao";
        if (item.kind === "cabeca") lo.personagem = id === "cab_couro" || id === "cab_ave" ? "tiao" : "nina";
        model = new CharacterModel(lo, { levels: [this.engine.quality.level === "baixo" && item.kind !== "personagem" && item.kind !== "cabeca" ? 1 : 0], texture: 512, pbr: true, shadows: false });
        const yaw = item.kind === "costas" ? Math.PI - 0.5 : 0.32;
        for (let i = 0; i < 24; i++) model.update(0.05, { yaw, pitch: 0, vx: 0, vz: 0, mode: MODE.ground, crouch: false, aim: false, grounded: true, swim: false, heal: false });
        model.root.traverse((o) => {
          if (o.parent === model!.root && o instanceof THREE.Group) o.visible = false;
        });
        this.holder.add(model.root);
        if (item.kind === "personagem") frame(1.56, 1.36);
        else if (item.kind === "cabeca") frame(1.68, 1.05);
        else if (item.kind === "costas") frame(1.28, id === "cos_pipa" ? 3.5 : 2.3);
        else frame(1.0, 3.75);
      }
    }
    const ratio = r.getPixelRatio();
    const s = SIZE / ratio;
    r.setRenderTarget(null);
    r.setScissorTest(true);
    r.setViewport(0, 0, s, s);
    r.setScissor(0, 0, s, s);
    this.scene.background = this.bg;
    r.render(this.scene, this.cam);
    const c = document.createElement("canvas");
    c.width = c.height = SIZE;
    c.getContext("2d")!.drawImage(el, 0, el.height - SIZE, SIZE, SIZE, 0, 0, SIZE, SIZE);
    r.setScissorTest(false);
    r.setViewport(0, 0, el.width / ratio, el.height / ratio);
    model?.dispose();
    this.holder.clear();
    return c.toDataURL("image/webp", 0.86);
  }

  private gun(w: ReturnType<typeof weaponModel>, camo: string) {
    const g = new THREE.Group();
    const mat = weaponMaterial(camo, true);
    g.add(new THREE.Mesh(w.geometry, mat));
    if (w.mag) g.add(new THREE.Mesh(w.mag, mat));
    const box = new THREE.Box3().setFromObject(g);
    const c = box.getCenter(new THREE.Vector3());
    const len = box.max.z - box.min.z;
    const in1 = new THREE.Group();
    g.position.copy(c).negate();
    in1.add(g);
    in1.rotation.set(0.12, -Math.PI / 2 - 0.3, 0.16, "ZYX");
    this.holder.add(in1);
    this.cam.position.set(0, 0.02, Math.max(0.62, len * 2.05));
    this.cam.lookAt(0, 0, 0);
  }

  dispose() {
    this.engine.before = null;
  }
}

/** Miniatura de um item; indefinida até o estúdio fotografar. */
export function useThumb(studio: ThumbStudio | null, id: string | null): string | undefined {
  const subscribe = useCallback((fn: () => void) => (studio && id ? studio.want(id, fn) : () => {}), [studio, id]);
  return useSyncExternalStore(subscribe, () => (studio && id ? studio.get(id) : undefined), () => undefined);
}

export const isGun = (id: string) => WEAPONS.some((w) => w.id === id);
