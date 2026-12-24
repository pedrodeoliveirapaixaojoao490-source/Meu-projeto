import * as THREE from "three";
import { clamp, damp, lerp, smoothstep } from "../../../shared/math";
import { MODE } from "../../../shared/rules";
import type { WeaponModel } from "../arsenal";
import { type BoneName, LEN } from "./body";

export interface Motion {
  yaw: number;
  pitch: number;
  vx: number;
  vz: number;
  mode: number;
  crouch: boolean;
  aim: boolean;
  grounded: boolean;
  swim: boolean;
  heal: boolean;
}

export const EMOTES = ["Acenar", "Forró", "Comemorar", "Reverência"] as const;

const TAU = Math.PI * 2;
const v = () => new THREE.Vector3();
const q = () => new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const E = new THREE.Euler();
const euler = (o: THREE.Quaternion, x: number, y: number, z: number, order: THREE.EulerOrder = "YXZ") => o.setFromEuler(E.set(x, y, z, order));

/** Orientação de mão a partir da direção dos dedos (F) e da palma (P), no espaço da arma. */
function handBasis(left: boolean, F: THREE.Vector3, P: THREE.Vector3): THREE.Quaternion {
  const f = F.clone().normalize();
  const p = P.clone().addScaledVector(f, -P.dot(f)).normalize();
  const x = left ? p.clone().negate() : p.clone();
  const y = f.clone().negate();
  return q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, v().crossVectors(x, y)));
}
const H_RIGHT = handBasis(false, new THREE.Vector3(0.05, -0.42, 0.9), new THREE.Vector3(1, 0, 0));
const H_LEFT_UNDER = handBasis(true, new THREE.Vector3(-0.62, 0.3, 0.72), new THREE.Vector3(0.1, 1, 0));
const H_LEFT_VERT = handBasis(true, new THREE.Vector3(-0.1, -0.2, 0.97), new THREE.Vector3(-1, 0, 0));
const H_BLADE = handBasis(false, new THREE.Vector3(0.1, -0.95, 0.25), new THREE.Vector3(1, 0, 0.1));

type Bones = Record<BoneName, THREE.Bone>;

/**
 * Animação procedural: passadas com pés no chão por cinemática inversa, mãos
 * presas à arma, recarga, cura, paraquedas, nado, queda e gestos.
 * Todo o cálculo acontece no espaço do personagem (frente = +Z).
 */
export class Animator {
  private phase = Math.random() * TAU;
  private t = Math.random() * 20;
  private w = { move: 0, run: 0, crouch: 0, aim: 0, air: 0, fall: 0, chute: 0, swim: 0, heal: 0, dead: 0, gesture: 0 };
  private dx = 0;
  private dz = 1;
  private kick = 0;
  private hot = 0;
  private slash = 1;
  private reloadT = -1;
  private reloadDur = 2;
  private gesture = -1;
  private gestureT = 0;
  private fallSide = 1;
  dead = false;

  private readonly hipsQ = q();
  private readonly chestQ = q();
  private readonly chestP = v();
  private readonly gunP = v();
  private readonly gunQ = q();
  private readonly a = v();
  private readonly b = v();
  private readonly c = v();
  private readonly d = v();
  private readonly e = v();
  private readonly f = v();
  private readonly pole = v();
  private readonly tgt = v();
  private readonly q1 = q();
  private readonly q2 = q();
  private readonly q3 = q();
  private readonly qU = q();
  private readonly qL = q();
  private readonly m = new THREE.Matrix4();

  constructor(private readonly bones: Bones, private readonly gun: THREE.Object3D, private readonly magMesh: () => THREE.Object3D | null) {}

  fire() {
    this.kick = 1;
    this.hot = 0.7;
  }
  swing() {
    this.slash = 0;
  }
  reload(dur: number) {
    this.reloadT = 0;
    this.reloadDur = dur;
  }
  stopReload() {
    this.reloadT = -1;
  }
  emote(n: number) {
    this.gesture = n;
    this.gestureT = 0;
  }
  die() {
    this.dead = true;
    this.fallSide = Math.random() < 0.6 ? -1 : 1;
  }

  /** Dois ossos até o alvo. `sign` 1 dobra como joelho, -1 como cotovelo. */
  private limb(up: THREE.Bone, lo: THREE.Bone, parentQ: THREE.Quaternion, root: THREE.Vector3, target: THREE.Vector3, pole: THREE.Vector3, l1: number, l2: number, sign: 1 | -1, k: number) {
    const { a: d, b: perp, c: u, d: l, e: x, f: z, m } = this;
    d.subVectors(target, root);
    let len = d.length();
    d.divideScalar(len || 1);
    len = clamp(len, 0.1, (l1 + l2) * 0.998);
    const ca = clamp((l1 * l1 + len * len - l2 * l2) / (2 * l1 * len), -1, 1);
    const sa = Math.sqrt(1 - ca * ca);
    perp.copy(pole).addScaledVector(d, -pole.dot(d));
    if (perp.lengthSq() < 1e-6) perp.set(0, 0, 1);
    perp.normalize();
    u.copy(d).multiplyScalar(ca).addScaledVector(perp, sa);
    l.copy(d).multiplyScalar(len).addScaledVector(u, -l1).normalize();
    x.crossVectors(perp, d).multiplyScalar(sign).normalize();
    u.negate();
    z.crossVectors(x, u);
    this.qU.setFromRotationMatrix(m.makeBasis(x, u, z));
    l.negate();
    z.crossVectors(x, l);
    this.qL.setFromRotationMatrix(m.makeBasis(x, l, z));
    this.q1.copy(parentQ).invert().multiply(this.qU);
    up.quaternion.slerp(this.q1, k);
    this.q1.copy(this.qU).invert().multiply(this.qL);
    lo.quaternion.slerp(this.q1, k);
  }

  /** Mão com orientação no espaço do personagem; metade da torção vai ao antebraço. */
  private hand(lo: THREE.Bone, hand: THREE.Bone, world: THREE.Quaternion, k: number) {
    const rel = this.q1.copy(this.qL).invert().multiply(world);
    let tw = 2 * Math.atan2(rel.y, rel.w);
    if (tw > Math.PI) tw -= TAU;
    if (tw < -Math.PI) tw += TAU;
    this.q2.setFromAxisAngle(UP, tw * 0.5);
    this.q3.copy(this.qU).invert().multiply(this.qL).multiply(this.q2);
    lo.quaternion.slerp(this.q3, k);
    this.q3.copy(this.qL).multiply(this.q2).invert().multiply(world);
    hand.quaternion.slerp(this.q3, k);
  }

  private fkArm(s: "L" | "R", rx: number, rz: number, elbow: number, k: number, ry = 0) {
    const g = s === "L" ? 1 : -1;
    euler(this.q1, rx, ry * g, rz * g, "ZXY");
    this.bones[`arm${s}`].quaternion.slerp(this.q1, k);
    euler(this.q1, -elbow, 0, 0);
    this.bones[`fore${s}`].quaternion.slerp(this.q1, k);
    euler(this.q1, 0, 0, 0);
    this.bones[`hand${s}`].quaternion.slerp(this.q1, k);
  }
  private fkLeg(s: "L" | "R", rx: number, rz: number, knee: number, foot: number, k: number) {
    const g = s === "L" ? 1 : -1;
    euler(this.q1, rx, 0, rz * g, "ZXY");
    this.bones[`thigh${s}`].quaternion.slerp(this.q1, k);
    euler(this.q1, knee, 0, 0);
    this.bones[`shin${s}`].quaternion.slerp(this.q1, k);
    euler(this.q1, foot, 0, 0);
    this.bones[`foot${s}`].quaternion.slerp(this.q1, k);
  }

  update(dt: number, m: Motion, model: WeaponModel) {
    const { w, bones: B } = this;
    this.t += dt;
    const t = this.t;
    const speed = Math.sqrt(m.vx * m.vx + m.vz * m.vz);
    const sy = Math.sin(m.yaw);
    const cy = Math.cos(m.yaw);
    const lz = m.vx * sy + m.vz * cy;
    const lx = m.vx * cy - m.vz * sy;
    if (speed > 0.25) {
      this.dx = damp(this.dx, lx / speed, 12, dt);
      this.dz = damp(this.dz, lz / speed, 12, dt);
    }
    const ground = m.mode === MODE.ground || m.mode === MODE.dead;
    const on = (k: keyof typeof w, target: boolean | number, rate: number) => (w[k] = damp(w[k], Number(target), rate, dt));
    on("dead", this.dead, 7);
    on("move", ground && speed > 0.35 ? 1 : 0, 11);
    on("run", smoothstep(3.6, 6.2, speed), 8);
    on("crouch", m.crouch && ground, 11);
    on("fall", m.mode === MODE.fall, 6);
    on("chute", m.mode === MODE.chute, 6);
    on("swim", m.swim, 6);
    on("air", ground && !m.grounded && !m.swim, 12);
    on("heal", m.heal, 9);
    this.hot = Math.max(0, this.hot - dt);
    on("aim", m.aim || this.hot > 0 ? 1 : 0, 16);
    this.kick = damp(this.kick, 0, 13, dt);
    this.slash = Math.min(1, this.slash + dt / 0.42);
    if (this.gesture >= 0) {
      this.gestureT += dt;
      if (this.gestureT > 3.6 || speed > 0.5 || this.hot > 0 || m.mode !== MODE.ground) this.gesture = -1;
    }
    on("gesture", this.gesture >= 0, 9);
    if (this.reloadT >= 0) {
      this.reloadT += dt / this.reloadDur;
      if (this.reloadT >= 1) this.reloadT = -1;
    }

    const kFast = 1 - Math.exp(-26 * dt);
    const kArm = 1 - Math.exp(-24 * dt);
    const kSlow = 1 - Math.exp(-13 * dt);
    const airborne = w.fall > 0.5 || w.chute > 0.5;
    const two = model.hold !== "branca";
    const short = model.hold === "curta";

    // ---------------------------------------------------------------- passada
    const stride = lerp(1.2, 2.55, smoothstep(1.5, 6.6, speed)) * lerp(1, 0.75, w.crouch);
    this.phase = (this.phase + (speed * dt * TAU) / stride) % TAU;
    const ph = this.phase;
    const back = this.dz < -0.2 ? -1 : 1;
    const bob = w.move * lerp(0.012, 0.034, w.run) * Math.cos(ph * 2 + 0.6);
    const breathe = Math.sin(t * 1.7) * 0.0035 * (1 - w.move);

    // quadril e coluna
    const hips = B.hips;
    const drop = 0.018 + 0.05 * w.run * w.move + 0.37 * w.crouch;
    let hy = LEN.hipY - drop + bob + breathe;
    let hrx = 0.04 * w.move + 0.12 * w.run * this.dz + 0.1 * w.crouch;
    const turn = w.move * clamp(Math.atan2(this.dx * back, Math.abs(this.dz) + 0.15), -0.75, 0.75) * 0.6;
    const stance = two ? w.aim * (short ? 0.12 : 0.3) : 0;
    let hry = turn - stance * 0.5 + Math.sin(ph) * 0.09 * w.move * w.run;
    let hrz = -this.dx * 0.05 * w.run - Math.sin(ph) * 0.03 * w.move;
    let sway = Math.sin(t * 0.8) * 0.006 * (1 - w.move);
    const g = this.gesture;
    const gt = this.gestureT;
    if (w.gesture > 0.01 && g >= 0) {
      const on2 = w.gesture;
      if (g === 1) {
        // passo de forró: quadril no contratempo
        hy -= on2 * (0.045 + 0.03 * Math.abs(Math.sin(gt * 7)));
        sway += on2 * Math.sin(gt * 3.5) * 0.075;
        hry += on2 * Math.sin(gt * 3.5) * 0.42;
        hrz += on2 * Math.sin(gt * 7) * 0.09;
      } else if (g === 2) hy += on2 * Math.max(0, Math.sin(gt * 6.4)) * 0.2;
      else if (g === 3) hrx += on2 * smoothstep(0.1, 0.8, gt) * smoothstep(3.2, 2.4, gt) * 0.62;
    }
    if (w.swim > 0.01) {
      hrx = lerp(hrx, 0.95, w.swim);
      hy = lerp(hy, 0.98 + Math.sin(t * 2.4) * 0.03, w.swim);
    }
    hrx = lerp(hrx, 1.3 + Math.sin(t * 2.1) * 0.06, w.fall);
    hrz = lerp(hrz, Math.sin(t * 1.4) * 0.09 - this.dx * 0.3, w.fall);
    hry *= 1 - w.fall;
    hrx = lerp(hrx, 0.1 - this.dz * 0.12, w.chute);
    hrz = lerp(hrz, Math.sin(t * 1.3) * 0.06 - this.dx * 0.2, w.chute);
    if (w.dead > 0.001) {
      const k = w.dead * w.dead;
      hrx = lerp(hrx, this.fallSide * 1.5, k);
      hy = lerp(hy, 0.13, k);
      hrz = lerp(hrz, 0.12, k);
      hry = lerp(hry, 0.3, k);
    }
    hips.position.set(damp(hips.position.x, sway, 14, dt), damp(hips.position.y, hy, 20, dt), damp(hips.position.z, -0.03 * w.crouch - 0.02 * w.run, 14, dt));
    euler(this.q1, hrx, hry, hrz);
    hips.quaternion.slerp(this.q1, kSlow);

    const look = (airborne ? 0 : -m.pitch) * (1 - w.dead) * (1 - w.swim);
    const lean = (0.1 * w.run * Math.max(0, this.dz) + 0.26 * w.crouch) * (1 - w.dead);
    const twist = -hry * 0.55 - stance * 0.55 - Math.sin(ph) * 0.1 * w.run * w.move * (1 - w.aim);
    euler(this.q1, lean * 0.5 + look * 0.22 * w.aim - w.fall * 0.25 - w.swim * 0.25 + breathe * 2, twist * 0.5, -hrz * 0.5);
    B.spine.quaternion.slerp(this.q1, kSlow);
    euler(this.q1, lean * 0.5 + look * 0.3 * w.aim - w.fall * 0.3 - w.swim * 0.3, twist * 0.5, -hrz * 0.5);
    B.chest.quaternion.slerp(this.q1, kSlow);

    // cadeia do tronco no espaço do personagem
    this.hipsQ.copy(hips.quaternion);
    this.a.copy(B.spine.position).applyQuaternion(this.hipsQ).add(hips.position);
    this.q1.copy(this.hipsQ).multiply(B.spine.quaternion);
    this.chestP.copy(B.chest.position).applyQuaternion(this.q1).add(this.a);
    this.chestQ.copy(this.q1).multiply(B.chest.quaternion);

    // cabeça olha para a mira
    const idle = (1 - w.aim) * (1 - w.move) * (1 - w.dead);
    euler(this.q1, look * 0.85 + 0.03 - w.fall * 0.1, idle * Math.sin(t * 0.43) * 0.22 + (g === 0 ? 0.1 : 0), w.aim * (short || !two ? 0 : -0.1) + idle * Math.sin(t * 0.61) * 0.03);
    if (w.fall > 0.5 || w.swim > 0.5) euler(this.q1, 0.1, 0, 0);
    this.q2.copy(this.chestQ).invert().multiply(this.q1);
    if (this.dead) euler(this.q2, -0.2 * this.fallSide, 0.5, 0.1);
    this.q3.identity().slerp(this.q2, 0.45);
    B.neck.quaternion.slerp(this.q3, kSlow);
    this.q3.copy(B.neck.quaternion).invert().multiply(this.q2);
    B.head.quaternion.slerp(this.q3, kSlow);

    // ----------------------------------------------------------------- pernas
    if (this.dead) {
      this.fkLeg("L", -0.12, 0.16, 0.5, 0.3, kSlow);
      this.fkLeg("R", 0.06, 0.2, 0.18, 0.4, kSlow);
    } else if (w.fall > 0.5) {
      this.fkLeg("L", 0.2 + Math.sin(t * 3) * 0.05, 0.28, 0.75, 0.5, kSlow);
      this.fkLeg("R", 0.2 - Math.sin(t * 3) * 0.05, 0.28, 0.75, 0.5, kSlow);
    } else if (w.chute > 0.5) {
      const s = Math.sin(t * 1.6) * 0.09;
      this.fkLeg("L", -0.32 + s, 0.07, 0.42 - s, 0.35, kSlow);
      this.fkLeg("R", -0.12 - s, 0.07, 0.3 + s, 0.35, kSlow);
    } else if (w.swim > 0.5) {
      this.fkLeg("L", 0.05 + Math.sin(t * 6) * 0.32, 0.08, 0.32, 0.7, kSlow);
      this.fkLeg("R", 0.05 - Math.sin(t * 6) * 0.32, 0.08, 0.32, 0.7, kSlow);
    } else {
      const st = lerp(0.6, 0.42, w.run);
      const reach = Math.min(0.74, stride * st) * w.move;
      for (const [s, sg] of [["L", 1], ["R", -1]] as const) {
        const p = ((ph + (sg > 0 ? 0 : Math.PI)) % TAU) / TAU;
        let off: number;
        let lift = 0;
        let tilt: number;
        if (p < st) {
          const u = p / st;
          off = 0.5 - u;
          tilt = smoothstep(0.62, 1, u) * lerp(0.45, 0.85, w.run) - smoothstep(0.18, 0, u) * 0.22;
          lift = smoothstep(0.62, 1, u) * lerp(0.05, 0.1, w.run);
        } else {
          const u = (p - st) / (1 - st);
          off = -0.5 + u * u * (3 - 2 * u);
          lift = Math.pow(Math.sin(Math.PI * Math.pow(u, 0.82)), 0.9) * lerp(0.09, 0.34, w.run) + (1 - u) * lerp(0.05, 0.1, w.run);
          tilt = lerp(lerp(0.6, 1.25, w.run), -0.25, smoothstep(0, 0.85, u));
        }
        const cx = w.crouch * (1 - w.move * 0.6);
        let fx = sg * lerp(0.115, 0.092, w.move) + this.dx * off * reach;
        let fz = this.dz * off * reach + (1 - w.move) * (sg > 0 ? 0.055 + stance * 0.35 : -0.035 - stance * 0.3) + cx * (sg > 0 ? 0.2 : -0.19);
        let fy = LEN.ankle + lift * w.move + (sg < 0 ? cx * 0.05 : 0);
        let ft = tilt * w.move * (this.dz >= -0.2 ? 1 : 0.4) + (sg < 0 ? cx * 0.55 : 0);
        if (g === 1) {
          fx += Math.sin(gt * 3.5) * 0.05 * w.gesture;
          fy += Math.max(0, Math.sin(gt * 7 + (sg > 0 ? 0 : Math.PI))) * 0.07 * w.gesture;
        } else if (g === 2) fy += Math.max(0, Math.sin(gt * 6.4)) * 0.19 * w.gesture;
        fy = lerp(fy, hips.position.y - (sg > 0 ? 0.6 : 0.74), w.air);
        fz = lerp(fz, sg > 0 ? 0.22 : -0.16, w.air);
        ft = lerp(ft, 0.5, w.air);
        this.f.copy(B[`thigh${s}`].position).applyQuaternion(this.hipsQ).add(hips.position);
        const root = this.gunP.copy(this.f);
        this.pole.set(sg * (0.12 + 0.12 * w.crouch) + Math.sin(turn) * 0.6, 0.05, 1);
        this.limb(B[`thigh${s}`], B[`shin${s}`], this.hipsQ, root, this.tgt.set(fx, fy, fz), this.pole, LEN.thigh, LEN.shin, 1, kFast);
        // pé paralelo ao chão, com rolagem do calcanhar à ponta
        euler(this.q2, ft, turn * 0.7 + sg * 0.12 * (1 - w.move * 0.7), 0);
        this.q3.copy(this.qL).invert().multiply(this.q2);
        B[`foot${s}`].quaternion.slerp(this.q3, kFast);
      }
    }

    // ------------------------------------------------------------------- arma
    const P = this.c.copy(this.chestP);
    P.y += 0.155;
    P.lerp(this.d.set(0, hips.position.y + 0.46, 0.02), 0.5);
    const run = w.run * w.move * (1 - w.aim);
    const calm = (1 - w.aim) * (1 - run);
    const gp = this.gunP;
    const gq = this.gunQ;
    const bounce = Math.sin(ph * 2) * 0.012 * w.move;
    if (model.hold === "longa") {
      euler(gq, -m.pitch, 0, 0);
      gp.set(-0.088, 0.082, 0.27).applyQuaternion(gq);
      euler(this.q1, -m.pitch * 0.55 + 0.34, 0.42 + Math.sin(t * 1.1) * 0.012, 0.06);
      this.d.set(-0.135, -0.2 + breathe + bounce, 0.215);
      gq.slerp(this.q1, calm);
      gp.lerp(this.d, calm);
      euler(this.q1, -0.42, 0.98 + Math.sin(ph) * 0.08, 0.2);
      this.d.set(-0.13 + Math.sin(ph) * 0.02, -0.2 + bounce * 1.8, 0.2);
      gq.slerp(this.q1, run);
      gp.lerp(this.d, run);
    } else if (short) {
      euler(gq, -m.pitch, 0, 0);
      gp.set(-0.035, 0.085, 0.47).applyQuaternion(gq);
      euler(this.q1, 0.5 - m.pitch * 0.4, 0.22, 0);
      this.d.set(-0.075, -0.2 + breathe + bounce, 0.3);
      gq.slerp(this.q1, calm);
      gp.lerp(this.d, calm);
      euler(this.q1, -0.75, 0.3, 0);
      this.d.set(-0.16, -0.12 + bounce * 2, 0.24 + Math.sin(ph) * 0.05);
      gq.slerp(this.q1, run);
      gp.lerp(this.d, run);
    } else {
      // facão: guarda baixa e golpe em arco
      euler(gq, -0.55 + Math.sin(ph) * 0.2 * w.move, 0.12, 0);
      gp.set(-0.25, -0.33 + bounce, 0.2 - Math.sin(ph) * 0.12 * w.move);
      if (this.slash < 1) {
        const s = this.slash;
        const u = smoothstep(0, 0.28, s);
        const c2 = smoothstep(0.28, 0.62, s);
        const r = smoothstep(0.7, 1, s);
        euler(this.q1, lerp(-1.75, 0.45, c2), lerp(-0.75, 1.05, c2), lerp(-0.4, 0.5, c2));
        this.d.set(lerp(-0.34, 0.1, c2), lerp(0.24, -0.16, c2), lerp(0.1, 0.42, c2));
        gq.slerp(this.q1, u * (1 - r));
        gp.lerp(this.d, u * (1 - r));
      }
    }
    // recarga: arma inclina, mão esquerda troca o carregador
    const r = this.reloadT;
    const busy = r >= 0 ? smoothstep(0, 0.1, r) * smoothstep(1, 0.9, r) : 0;
    if (busy > 0) {
      euler(this.q1, -0.42, 0.3, short ? 0.35 : 0.55);
      this.d.set(-0.1, short ? -0.06 : -0.1, short ? 0.32 : 0.23);
      gq.slerp(this.q1, busy);
      gp.lerp(this.d, busy);
    }
    gp.add(P);
    gp.z -= this.kick * (short ? 0.02 : 0.045);
    if (this.kick > 0.01) gq.multiply(euler(this.q1, -this.kick * (short ? 0.16 : 0.055), 0, 0));
    const hidden = airborne || w.swim > 0.4 || w.heal > 0.5 || w.gesture > 0.35;
    this.gun.visible = !hidden && !(this.dead && w.dead > 0.6);
    this.gun.position.copy(gp);
    this.gun.quaternion.copy(gq);

    // ----------------------------------------------------------------- braços
    const shoulder = (s: "L" | "R") => this.pole.copy(B[`arm${s}`].position).applyQuaternion(this.chestQ).add(this.chestP);
    const reachTo = (s: "L" | "R", at: THREE.Vector3, hq: THREE.Quaternion, px: number, py: number, pz: number, k: number) => {
      // pulso recuado em relação ao centro da palma
      this.d.set(0, 0.078, 0).applyQuaternion(hq);
      this.tgt.copy(at).add(this.d);
      this.d.set(s === "L" ? 0.02 : -0.02, 0, 0).applyQuaternion(hq);
      this.tgt.add(this.d);
      const root = shoulder(s).clone();
      this.limb(B[`arm${s}`], B[`fore${s}`], this.chestQ, root, this.tgt, this.e.set(px, py, pz).clone(), LEN.upper, LEN.fore, -1, k);
      this.hand(B[`fore${s}`], B[`hand${s}`], hq, k);
    };
    const swingA = Math.sin(ph) * lerp(0.35, 0.95, w.run) * w.move * back;

    if (this.dead) {
      this.fkArm("L", 0.2, 1.05, 0.45, kSlow);
      this.fkArm("R", -0.2, 0.75, 0.7, kSlow);
    } else if (w.fall > 0.5) {
      const s = Math.sin(t * 2.6) * 0.06;
      this.fkArm("L", 0.35, 1.45 + s, 1.05, kSlow, 0.4);
      this.fkArm("R", 0.35, 1.45 - s, 1.05, kSlow, 0.4);
    } else if (w.chute > 0.5) {
      for (const s of ["L", "R"] as const) {
        const sg = s === "L" ? 1 : -1;
        const root = shoulder(s).clone();
        const pull = clamp(-this.dx * sg, 0, 1) * 0.16;
        this.limb(B[`arm${s}`], B[`fore${s}`], this.chestQ, root, this.tgt.set(sg * 0.25, hips.position.y + 0.9 - pull, 0.06), this.e.set(sg, -0.2, 0.25).clone(), LEN.upper, LEN.fore, -1, kSlow);
        euler(this.q1, 0, 0, 0);
        B[`hand${s}`].quaternion.slerp(this.q1, kSlow);
      }
    } else if (w.swim > 0.4) {
      const s = Math.sin(t * 2.4);
      this.fkArm("L", -2.1 + s * 0.6, 0.5 + s * 0.35, 0.6 - s * 0.4, kSlow);
      this.fkArm("R", -2.1 + s * 0.6, 0.5 + s * 0.35, 0.6 - s * 0.4, kSlow);
    } else if (w.gesture > 0.35) {
      if (g === 0) {
        this.fkArm("R", -0.25, 2.55 + Math.sin(gt * 9) * 0.12, 0.5 + Math.sin(gt * 9) * 0.35, kSlow, 0.6);
        this.fkArm("L", 0.06, 0.13, 0.25, kSlow);
      } else if (g === 1) {
        const s = Math.sin(gt * 3.5);
        this.fkArm("L", -0.95 + s * 0.28, 0.5, 1.45, kSlow);
        this.fkArm("R", -0.95 - s * 0.28, 0.5, 1.45, kSlow);
      } else if (g === 2) {
        const s = Math.sin(gt * 6.4) * 0.16;
        this.fkArm("L", -0.12, 2.6 + s, 0.35, kSlow);
        this.fkArm("R", -0.12, 2.6 + s, 0.35, kSlow);
      } else {
        this.fkArm("R", -0.75, 0.05, 1.75, kSlow, -0.7);
        this.fkArm("L", 0.5, 0.55, 0.3, kSlow);
      }
    } else if (w.heal > 0.45) {
      const s = Math.sin(t * 7);
      this.d.set(0.05, 0, 0);
      const at = this.f.set(0.02, hips.position.y + 0.26, 0.27).clone();
      this.q3.copy(H_LEFT_UNDER);
      reachTo("L", at, this.q3.clone(), 1, -0.5, -0.3, kSlow);
      at.set(-0.04 + s * 0.018, hips.position.y + 0.33 + s * 0.012, 0.27);
      reachTo("R", at, H_RIGHT.clone(), -1, -0.5, -0.3, kSlow);
    } else {
      const hq = this.q3.copy(gq).multiply(model.hold === "branca" ? H_BLADE : H_RIGHT).clone();
      const grip = this.f.set(0, model.hold === "branca" ? 0 : -0.042, -0.008).applyQuaternion(gq).add(gp).clone();
      reachTo("R", grip, hq, -0.85, -0.75, -0.15, kArm);
      if (two) {
        const lq = q();
        const at = v();
        if (short) {
          lq.copy(gq).multiply(H_LEFT_VERT);
          at.set(0.012, -0.05, 0.022).applyQuaternion(gq).add(gp);
        } else {
          lq.copy(gq).multiply(model.vertical ? H_LEFT_VERT : H_LEFT_UNDER);
          at.copy(model.fore);
          if (!model.vertical) at.y -= 0.018;
          at.applyQuaternion(gq).add(gp);
        }
        if (r >= 0) {
          // apoio → carregador → cinto → carregador → apoio
          const mag = this.f.copy(model.magAt).applyQuaternion(gq).add(gp).clone();
          const belt = this.d.set(0.17, hips.position.y + 0.02, 0.1).clone();
          const toMag = smoothstep(0.06, 0.18, r) * smoothstep(0.86, 0.74, r);
          const toBelt = smoothstep(0.22, 0.38, r) * smoothstep(0.62, 0.48, r);
          at.lerp(mag, toMag).lerp(belt, toBelt);
          lq.slerp(this.q2.copy(gq).multiply(H_LEFT_VERT), toMag);
        }
        reachTo("L", at, lq, 0.75, -0.95, -0.1, kArm);
      } else {
        this.fkArm("L", swingA * 0.9 - 0.12, 0.14, lerp(0.35, 1.35, w.run * w.move), kSlow);
      }
      const mesh = this.magMesh();
      if (mesh) {
        const out = r >= 0 ? smoothstep(0.2, 0.36, r) * smoothstep(0.64, 0.5, r) : 0;
        mesh.visible = out < 0.92;
        mesh.position.set(0.05 * out, -0.24 * out, -0.02 * out);
      }
    }
  }
}
