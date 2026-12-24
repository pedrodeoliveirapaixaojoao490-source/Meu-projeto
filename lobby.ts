import * as THREE from "three";
import type { Kind, Loadout } from "../shared/catalog";
import { damp, dampAngle } from "../shared/math";
import { MODE } from "../shared/rules";
import { WEAPON_INDEX } from "../shared/weapons";
import { POI } from "../shared/world/terrain";
import type { Engine, Stage } from "./engine";
import type { Island } from "./game";
import { CharacterModel } from "./render/character";
import { Effects } from "./render/effects";
import { createParachute } from "./render/props";

export type LobbyView = "inicio" | "painel" | "retrato" | "costas" | "arma" | "paraquedas" | "longe";

/** Enquadramentos relativos ao personagem: posição e alvo da câmera. */
const SHOTS: Record<LobbyView, { p: [number, number, number]; t: [number, number, number]; turn: number; fov: number }> = {
  inicio: { p: [0.05, 1.28, 3.75], t: [0.05, 1.06, 0], turn: 0, fov: 36 },
  painel: { p: [1.02, 1.3, 4.3], t: [1.02, 1.0, 0], turn: 0.22, fov: 36 },
  retrato: { p: [0.5, 1.6, 2.05], t: [0.46, 1.5, 0], turn: 0.18, fov: 33 },
  costas: { p: [0.98, 1.5, 3.6], t: [0.98, 1.12, 0], turn: Math.PI + 0.45, fov: 36 },
  arma: { p: [0.58, 1.4, 2.3], t: [0.55, 1.24, 0], turn: 0.75, fov: 32 },
  paraquedas: { p: [3.1, 2.3, 10], t: [3.1, 3.05, 0], turn: 0.3, fov: 40 },
  longe: { p: [2.9, 2.5, 7.4], t: [1.7, 1.35, 0], turn: 0.1, fov: 38 },
};

/** Lobby vivo: o personagem espera na praça da Vila Anil, na própria ilha. */
export class LobbyStage implements Stage {
  readonly scene: THREE.Scene;
  readonly camera = new THREE.PerspectiveCamera(36, 1, 0.1, 2000);
  private readonly own = new THREE.Group();
  private readonly at: THREE.Vector3;
  private readonly fx: Effects;
  private readonly birds: { g: THREE.Group; r: number; h: number; s: number; p: number }[] = [];
  private model: CharacterModel | null = null;
  private chute: THREE.Group | null = null;
  private key = "";
  private view: LobbyView = "inicio";
  private readonly p = new THREE.Vector3(...SHOTS.inicio.p);
  private readonly t = new THREE.Vector3(...SHOTS.inicio.t);
  private spin = 0;
  private spinV = 0;
  private yaw = 0;
  private pop = 1;
  private lift = 0;
  private mx = 0;
  private my = 0;
  private px = 0;
  private py = 0;
  private idle = 6;

  constructor(private readonly isl: Island, private readonly engine: Engine) {
    this.scene = isl.scene;
    this.camera.far = engine.quality.far * 1.25;
    const v = POI.vila;
    const x = v.x + 0.6;
    const z = v.z + 14;
    this.at = new THREE.Vector3(x, isl.world.supportAt(x, z, isl.world.heightAt(x, z) + 0.5, 0.3, 0.5), z);
    this.fx = new Effects(isl.env.tex.noise, 160);
    this.own.add(this.fx.group);
    // carcarás planando ao longe
    const wing = new THREE.BufferGeometry();
    wing.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0.35, 0, 0, -0.4, 1.35, 0.12, -0.1, 1.35, 0.12, -0.1, 1.45, 0.12, 0.3, 0, 0, 0.35], 3));
    wing.computeVertexNormals();
    const dark = new THREE.MeshBasicMaterial({ color: 0x2a211b, side: THREE.DoubleSide });
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      const l = new THREE.Mesh(wing, dark);
      const r = new THREE.Mesh(wing, dark);
      r.scale.x = -1;
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.7, 6).rotateX(Math.PI / 2), dark);
      g.add(l, r, body);
      this.own.add(g);
      this.birds.push({ g, r: 26 + i * 11, h: 24 + i * 6, s: 0.16 + i * 0.025, p: i * 1.9 });
    }
    this.scene.add(this.own);
  }

  setLoadout(lo: Loadout) {
    const key = JSON.stringify(lo);
    if (key === this.key) return;
    const first = !this.key;
    this.key = key;
    const q = this.engine.quality;
    this.model?.dispose();
    const m = new CharacterModel(lo, { levels: [0], texture: q.level === "baixo" ? 512 : 1024, pbr: q.pbr, shadows: q.shadow > 0 });
    m.setWeapon(WEAPON_INDEX.jararaca);
    this.model = m;
    this.chute = null;
    this.own.add(m.root);
    if (!first) {
      this.pop = 0;
      this.fx.scraps({ x: this.at.x, y: this.at.y, z: this.at.z });
    }
  }
  setView(v: LobbyView) {
    if (v !== this.view) this.spin = this.spinV = 0;
    this.view = v;
    this.idle = 7;
  }
  static viewFor(kind: Kind): LobbyView {
    return kind === "personagem" || kind === "cabeca" ? "retrato" : kind === "costas" ? "costas" : kind === "camuflagem" ? "arma" : kind === "paraquedas" ? "paraquedas" : "painel";
  }
  /** Some da praça enquanto a partida usa o mesmo cenário. */
  setActive(on: boolean) {
    this.own.visible = on;
  }
  /** Arrasto horizontal gira o personagem. */
  rotate(dx: number) {
    this.spin += dx * 0.009;
    this.spinV = dx * 0.35;
  }
  pointer(x: number, y: number) {
    this.mx = x;
    this.my = y;
  }
  emote(n: number) {
    this.model?.animator.emote(n);
    this.idle = 9;
  }

  update(dt: number, time: number) {
    const s = SHOTS[this.view];
    const a = this.camera.aspect;
    // telas estreitas: afasta e centraliza menos
    const wide = Math.min(1, a / 1.75);
    const back = 1 + (1 - wide) * 0.5;
    this.p.set(damp(this.p.x, s.p[0] * wide, 3.6, dt), damp(this.p.y, s.p[1], 3.6, dt), damp(this.p.z, s.p[2] * back, 3.6, dt));
    this.t.set(damp(this.t.x, s.t[0] * wide, 3.6, dt), damp(this.t.y, s.t[1], 3.6, dt), damp(this.t.z, s.t[2], 3.6, dt));
    this.px = damp(this.px, this.mx, 2.4, dt);
    this.py = damp(this.py, this.my, 2.4, dt);
    const swing = Math.sin(time * 0.23) * 0.16 + this.px * 0.24;
    this.camera.position.set(this.at.x + this.p.x + swing, this.at.y + this.p.y + Math.sin(time * 0.31) * 0.03 - this.py * 0.1, this.at.z + this.p.z);
    this.camera.lookAt(this.at.x + this.t.x + swing * 0.25, this.at.y + this.t.y, this.at.z + this.t.z);
    if (Math.abs(this.camera.fov - s.fov) > 0.02) {
      this.camera.fov = damp(this.camera.fov, s.fov, 4, dt);
      this.camera.updateProjectionMatrix();
    }

    const m = this.model;
    if (m) {
      this.spinV = damp(this.spinV, 0, 4, dt);
      this.spin += this.spinV * dt;
      this.yaw = dampAngle(this.yaw, s.turn + this.spin, 9, dt);
      const fly = this.view === "paraquedas";
      this.lift = damp(this.lift, fly ? 1 : 0, 4, dt);
      this.pop = Math.min(1, this.pop + dt * 2.6);
      const hop = Math.sin(Math.PI * this.pop) * 0.16;
      m.root.position.set(this.at.x, this.at.y + hop + this.lift * (0.75 + Math.sin(time * 1.2) * 0.06), this.at.z);
      if (fly && !this.chute) {
        this.chute = createParachute(m.lo.paraquedas, this.engine.quality.shadow > 0);
        m.root.add(this.chute);
      } else if (!fly && this.chute && this.lift < 0.4) {
        this.chute.removeFromParent();
        this.chute = null;
      }
      this.idle -= dt;
      if (this.idle <= 0 && this.view === "inicio") {
        this.idle = 13 + Math.random() * 9;
        m.animator.emote(Math.floor(Math.random() * 4));
      }
      m.update(dt, { yaw: this.yaw, pitch: 0, vx: 0, vz: 0, mode: this.lift > 0.5 ? MODE.chute : MODE.ground, crouch: false, aim: this.view === "arma" && false, grounded: true, swim: false, heal: false });
    }
    for (const b of this.birds) {
      const t = time * b.s + b.p;
      b.g.position.set(this.at.x + Math.cos(t) * b.r, this.at.y + b.h + Math.sin(time * 0.6 + b.p) * 1.6, this.at.z - 46 + Math.sin(t) * b.r * 0.6);
      b.g.rotation.set(0, -t, -0.22);
      const f = Math.sin(time * 5 + b.p) * Math.max(0, Math.sin(time * 0.5 + b.p)) * 0.5;
      b.g.children[0].rotation.z = f;
      b.g.children[1].rotation.z = -f;
    }
    this.fx.update(dt);
    this.isl.env.update(time, dt, this.camera.position, this.at, 0);
  }

  dispose() {
    this.model?.dispose();
    this.own.removeFromParent();
  }
}
