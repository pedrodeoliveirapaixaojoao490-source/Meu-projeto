import * as THREE from "three";
import { clamp, damp, lerp, wrapAngle } from "../shared/math";
import type { ActorMeta } from "../shared/protocol";
import { PL } from "../shared/protocol";
import { FLAG, MODE } from "../shared/rules";
import { CharacterModel, type Motion } from "./render/character";
import { createParachute } from "./render/props";
import type { Quality } from "./render/quality";

interface Sample {
  t: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
}

export interface ActorContext {
  eye: THREE.Vector3;
  forward: THREE.Vector3;
  quality: Quality;
  frame: number;
  /** Quantos modelos ainda podem ser criados neste quadro. */
  budget: number;
  onStep: (a: ActorView, dist: number) => void;
}

let blobTex: THREE.Texture | null = null;
function blobShadow(): THREE.Mesh {
  if (!blobTex) {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    const r = g.createRadialGradient(32, 32, 3, 32, 32, 31);
    r.addColorStop(0, "rgba(0,0,0,0.55)");
    r.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
    blobTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.position.y = 0.03;
  return m;
}

/** Outro jogador: interpola os retratos recebidos e controla seu modelo 3D. */
export class ActorView {
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  pitch = 0;
  vx = 0;
  vz = 0;
  flags = 0;
  mode: number = MODE.plane;
  weapon = 0;
  gear = 0;
  dead = false;
  deadFor = 0;
  seenAt = -1;
  model: CharacterModel | null = null;

  private readonly buf: Sample[] = [];
  private chute: THREE.Group | null = null;
  private sy = 0;
  private stepped = 0;
  private acc = 0;
  private wasReload = false;
  private readonly m: Motion = { yaw: 0, pitch: 0, vx: 0, vz: 0, mode: 0, crouch: false, aim: false, grounded: true, swim: false, heal: false };

  constructor(readonly meta: ActorMeta, private readonly scene: THREE.Scene) {}

  push(t: number, pl: number[], o: number) {
    if (this.dead) return;
    const s: Sample = { t, x: pl[o + PL.x], y: pl[o + PL.y], z: pl[o + PL.z], yaw: pl[o + PL.yaw], pitch: pl[o + PL.pitch] };
    const last = this.buf[this.buf.length - 1];
    if (last && (last.t >= t || t - last.t > 1.5 || Math.abs(last.x - s.x) + Math.abs(last.z - s.z) > 45)) this.buf.length = 0;
    this.buf.push(s);
    if (this.buf.length > 14) this.buf.shift();
    this.seenAt = t;
    this.flags = pl[o + PL.flags];
    this.mode = pl[o + PL.mode];
    this.weapon = pl[o + PL.weapon];
    this.gear = pl[o + PL.gear];
  }

  /** Posição visível neste instante, atrasada para interpolar entre retratos. */
  private sample(t: number): boolean {
    const b = this.buf;
    if (!b.length) return false;
    while (b.length > 2 && b[1].t <= t) b.shift();
    const a = b[0];
    const c = b[1];
    if (!c || t <= a.t) {
      const k = clamp(t - a.t, 0, 0.2);
      this.x = a.x + this.vx * k;
      this.z = a.z + this.vz * k;
      this.y = a.y;
      this.yaw = a.yaw;
      this.pitch = a.pitch;
      if (!c && t - a.t > 0.35) this.vx = this.vz = 0;
      return true;
    }
    const d = Math.max(0.001, c.t - a.t);
    const k = clamp((t - a.t) / d, 0, 1.25);
    this.x = lerp(a.x, c.x, k);
    this.y = lerp(a.y, c.y, k);
    this.z = lerp(a.z, c.z, k);
    this.yaw = a.yaw + wrapAngle(c.yaw - a.yaw) * k;
    this.pitch = lerp(a.pitch, c.pitch, k);
    this.vx = (c.x - a.x) / d;
    this.vz = (c.z - a.z) / d;
    return true;
  }

  die() {
    if (this.dead) return;
    this.dead = true;
    this.mode = MODE.dead;
    this.vx = this.vz = 0;
    this.model?.animator.die();
    this.dropChute();
  }
  /** Já estava eliminado quando a partida foi retomada. */
  vanish() {
    this.die();
    this.deadFor = 99;
  }
  private dropChute() {
    this.chute?.removeFromParent();
    this.chute = null;
  }
  private drop() {
    this.model?.dispose();
    this.model = null;
    this.dropChute();
  }

  update(t: number, dt: number, c: ActorContext) {
    if (this.dead) this.deadFor += dt;
    else if (!this.sample(t)) return;
    const q = c.quality;
    const dx = this.x - c.eye.x;
    const dy = this.y - c.eye.y;
    const dz = this.z - c.eye.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const range = q.level === "baixo" ? 170 : q.level === "medio" ? 230 : 330;
    if (dist > range + 25 || this.deadFor > 14 || (!this.dead && this.mode === MODE.plane)) {
      if (this.model) this.drop();
      return;
    }
    if (!this.model) {
      if (dist > range || this.dead || c.budget <= 0) return;
      c.budget--;
      const levels: (0 | 1 | 2)[] = q.level === "ultra" ? [0, 1, 2] : [1, 2];
      this.model = new CharacterModel(this.meta.lo, { levels, texture: q.level === "ultra" ? 1024 : q.level === "baixo" ? 256 : 512, pbr: q.pbr, shadows: q.shadow > 0 });
      if (!q.shadow) this.model.root.add(blobShadow());
      this.scene.add(this.model.root);
      this.sy = this.y;
    }
    const model = this.model;
    const speed = Math.sqrt(this.vx * this.vx + this.vz * this.vz);
    if (this.mode === MODE.ground && !this.dead) {
      this.sy = Math.abs(this.sy - this.y) > 1.6 ? this.y : damp(this.sy, this.y, 20, dt);
      if (speed > 2 && this.flags & FLAG.grounded) {
        this.stepped += speed * dt;
        if (this.stepped > (speed > 5.8 ? 2.35 : 1.8)) {
          this.stepped = 0;
          if (dist < 32 && !(this.flags & FLAG.crouch)) c.onStep(this, dist);
        }
      }
    } else if (!this.dead) this.sy = this.y;
    model.root.position.set(this.x, this.sy, this.z);

    // fora da tela ou longe: anima com menos frequência
    const ahead = dx * c.forward.x + dy * c.forward.y + dz * c.forward.z;
    const hidden = dist > 6 && ahead < -2;
    model.root.visible = !hidden || q.shadow > 0;
    this.acc += dt;
    const every = hidden ? 6 : dist < 38 ? 1 : dist < 90 ? 2 : 4;
    if ((c.frame + this.meta.id) % every) return;
    const near = q.level === "ultra" ? 26 : 0;
    const mid = q.level === "baixo" ? 16 : q.level === "medio" ? 30 : 52;
    model.setDetail(q.level === "ultra" ? (dist < near ? 0 : dist < mid ? 1 : 2) : dist < mid ? 0 : 1);
    const m = this.m;
    m.yaw = this.yaw;
    m.pitch = this.pitch;
    m.vx = this.vx;
    m.vz = this.vz;
    m.mode = this.mode;
    m.crouch = (this.flags & FLAG.crouch) !== 0;
    m.aim = (this.flags & FLAG.aim) !== 0;
    m.grounded = (this.flags & FLAG.grounded) !== 0 || this.dead;
    m.swim = (this.flags & FLAG.swim) !== 0;
    m.heal = (this.flags & FLAG.heal) !== 0;
    model.setWeapon(this.weapon);
    model.setGear(this.gear >> 2, this.gear & 3);
    const rl = (this.flags & FLAG.reload) !== 0;
    if (rl && !this.wasReload) model.reload();
    if (!rl && this.wasReload) model.animator.stopReload();
    this.wasReload = rl;
    model.update(Math.min(0.12, this.acc), m);
    this.acc = 0;
    if (this.mode === MODE.chute && !this.chute) {
      this.chute = createParachute(this.meta.lo.paraquedas, q.shadow > 0);
      model.root.add(this.chute);
    } else if (this.mode !== MODE.chute && this.chute) this.dropChute();
  }

  dispose() {
    this.drop();
  }
}
