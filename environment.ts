import * as THREE from "three";
import { POI } from "../../shared/world/terrain";
import type { World } from "../../shared/world/world";
import { Flora } from "./flora";
import { Ground, type GroundMaps, paintGround } from "./ground";
import type { Quality } from "./quality";
import { createSky, createWater, DROUGHT_COLOR, FOG_COLOR, SUN } from "./sky";
import { buildStructures, structureMaterial } from "./structures";
import { loadTextures, type TextureSet } from "./textures";

/** Sol, céu ambiente e sombra que acompanha o foco sem tremular. */
export class Lighting {
  readonly sun = new THREE.DirectionalLight(0xffe7c4, 3.15);
  readonly hemi = new THREE.HemisphereLight(0xc8ddf0, 0xc9a878, 2.05);
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly p = new THREE.Vector3();

  constructor(scene: THREE.Scene, private readonly q: Pick<Quality, "shadow" | "shadowRange">) {
    const s = this.sun;
    s.position.copy(SUN).multiplyScalar(120);
    if (q.shadow > 0) {
      s.castShadow = true;
      s.shadow.mapSize.set(q.shadow, q.shadow);
      const c = s.shadow.camera;
      c.left = c.bottom = -q.shadowRange;
      c.right = c.top = q.shadowRange;
      c.near = 10;
      c.far = 290;
      s.shadow.bias = -0.0005;
      s.shadow.normalBias = 0.045;
    }
    scene.add(s, s.target, this.hemi);
    this.right.crossVectors(new THREE.Vector3(0, 1, 0), SUN).normalize();
    this.up.crossVectors(SUN, this.right).normalize();
  }

  /** Reposiciona a sombra em passos de um texel. */
  follow(focus: THREE.Vector3) {
    if (this.q.shadow <= 0) return;
    const texel = (this.q.shadowRange * 2) / this.q.shadow;
    const a = Math.round(focus.dot(this.right) / texel) * texel;
    const b = Math.round(focus.dot(this.up) / texel) * texel;
    const c = focus.dot(SUN);
    this.p.copy(this.right).multiplyScalar(a).addScaledVector(this.up, b).addScaledVector(SUN, c);
    this.sun.target.position.copy(this.p);
    this.sun.position.copy(this.p).addScaledVector(SUN, 130);
    this.sun.target.updateMatrixWorld();
  }
}

/** Mapa de ambiente simples, gerado do próprio céu, para reflexos dos materiais. */
export function skyEnvironment(renderer: THREE.WebGLRenderer, noise: THREE.Texture): THREE.Texture {
  const s = new THREE.Scene();
  const sky = createSky(noise, false);
  sky.scale.setScalar(5);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x8a7350 }));
  floor.position.y = -3;
  s.add(sky, floor);
  const p = new THREE.PMREMGenerator(renderer);
  const t = p.fromScene(s, 0.02, 0.1, 100).texture;
  p.dispose();
  return t;
}

/** O cenário completo da ilha. */
export class Environment {
  readonly light: Lighting;
  readonly maps: GroundMaps;
  private readonly ground: Ground;
  private readonly flora: Flora;
  private readonly sky: ReturnType<typeof createSky>;
  private readonly water: ReturnType<typeof createWater>;
  private readonly rotors: THREE.Object3D[] = [];
  private readonly beam: THREE.Object3D;
  private readonly fog: THREE.FogExp2;
  private readonly wires: THREE.Object3D | undefined;
  private dry = 0;

  private constructor(readonly scene: THREE.Scene, world: World, readonly tex: TextureSet, readonly q: Quality) {
    this.fog = new THREE.FogExp2(FOG_COLOR.getHex(), 1.55 / q.far);
    scene.fog = this.fog;
    this.light = new Lighting(scene, q);
    this.maps = paintGround(world, q.level === "baixo" ? 768 : 1024);
    this.ground = new Ground(world, this.maps, tex.layers, q);
    const mat = structureMaterial(tex.layers, q);
    this.flora = new Flora(world, this.maps, mat, q);
    this.sky = createSky(tex.noise, q.level !== "baixo");
    this.water = createWater(tex.noise, this.maps.heights, q.level !== "baixo");
    this.water.material.uniforms.uFar.value = q.far;
    const city = buildStructures(world, mat, q.shadow > 0);
    this.wires = city.getObjectByName("fios");
    scene.add(this.ground.group, city, this.flora.group, this.sky, this.water);

    // hélices dos aerogeradores
    const blade = new THREE.BoxGeometry(0.5, 13, 0.14).translate(0, 7, 0);
    const white = new THREE.MeshLambertMaterial({ color: 0xf2f0ea });
    for (const t of world.layout.turbines) {
      const g = new THREE.Group();
      const hub = new THREE.Group();
      for (let i = 0; i < 3; i++) {
        const b = new THREE.Mesh(blade, white);
        b.rotation.z = (i * Math.PI * 2) / 3;
        hub.add(b);
      }
      hub.position.z = 1.9;
      const nac = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 3.6), white);
      g.add(nac, hub);
      g.position.set(t.x, t.y, t.z);
      g.rotation.y = t.yaw;
      scene.add(g);
      this.rotors.push(hub);
    }
    const lh = world.layout.lighthouse;
    const cone = new THREE.ConeGeometry(3.4, 60, 14, 1, true).translate(0, -30, 0).rotateX(-Math.PI / 2);
    const bm = new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0.07, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    this.beam = new THREE.Group();
    const b2 = new THREE.Mesh(cone, bm);
    b2.rotation.y = Math.PI;
    this.beam.add(new THREE.Mesh(cone, bm), b2);
    this.beam.position.set(lh.x, lh.y, lh.z);
    scene.add(this.beam);
    this.bunting(world);
  }

  /** Bandeirinhas de papel esticadas sobre a praça da Vila Anil. */
  private bunting(world: World) {
    const v = POI.vila;
    const y = world.heightAt(v.x, v.z);
    const flag = new THREE.Shape([[-0.13, 0], [0.13, 0], [0.13, -0.36], [0, -0.25], [-0.13, -0.36]].map(([a, b]) => new THREE.Vector2(a, b)));
    const cols = [0xe0431f, 0xf4c021, 0x2e5fa3, 0xf0dfb8, 0x3f8f5a, 0xd45f9a].map((c) => new THREE.Color(c));
    const mats: THREE.Matrix4[] = [];
    const line: number[] = [];
    const e = new THREE.Euler();
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    const poles: [number, number, number][] = [];
    const run = (ax: number, az: number, bx: number, bz: number, h: number) => {
      const len = Math.hypot(bx - ax, bz - az);
      const n = Math.round(len / 0.44);
      let prev: THREE.Vector3 | null = null;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const p = new THREE.Vector3(v.x + ax + (bx - ax) * t, y + h - Math.sin(Math.PI * t) * len * 0.075, v.z + az + (bz - az) * t);
        if (prev) line.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
        prev = p;
        if (i > 0 && i < n) mats.push(new THREE.Matrix4().compose(p, q.setFromEuler(e.set(Math.sin(i * 2.1) * 0.22, -Math.atan2(bz - az, bx - ax), 0)), one));
      }
    };
    for (const [x, z] of [[-17, 17], [17, 17], [-17, -17], [17, -17], [0, 24]]) poles.push([x, z, 5.6]);
    run(-17, 17, 17, -17, 5.5);
    run(17, 17, -17, -17, 5.5);
    run(-17, 17, 0, 24, 5.5);
    run(17, 17, 0, 24, 5.5);
    run(-17, -17, 17, -17, 5.5);
    run(-17, 17, -17, -17, 5.5);
    run(17, 17, 17, -17, 5.5);
    const im = new THREE.InstancedMesh(new THREE.ShapeGeometry(flag), new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), mats.length);
    mats.forEach((m, i) => {
      im.setMatrixAt(i, m);
      im.setColorAt(i, cols[(i * 7) % cols.length]);
    });
    im.castShadow = this.q.shadow > 0;
    im.computeBoundingSphere();
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(line, 3));
    const post = new THREE.CylinderGeometry(0.07, 0.09, 5.8, 7).translate(0, 2.8, 0);
    const wood = new THREE.MeshLambertMaterial({ color: 0x7a5a38 });
    for (const [x, z] of poles) {
      const m = new THREE.Mesh(post, wood);
      m.position.set(v.x + x, y, v.z + z);
      m.castShadow = this.q.shadow > 0;
      this.scene.add(m);
    }
    this.scene.add(im, new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x4a3a2a })));
  }

  static async create(scene: THREE.Scene, world: World, q: Quality, progress: (t: number) => void): Promise<Environment> {
    const tex = await loadTextures(q.tex, q.aniso);
    progress(0.5);
    await new Promise((r) => setTimeout(r));
    const env = new Environment(scene, world, tex, q);
    progress(1);
    return env;
  }

  dispose() {
    this.tex.layers.dispose();
    this.tex.noise.dispose();
    for (const t of [this.maps.splat, this.maps.macro, this.maps.heights]) t.dispose();
    this.flora.atlas.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      for (const q of Array.isArray(mat) ? mat : mat ? [mat] : []) q.dispose();
    });
  }

  /** `dry` de 0 a 1: quanto o jogador está dentro da Seca. */
  update(time: number, dt: number, eye: THREE.Vector3, focus: THREE.Vector3, dry: number) {
    this.dry += (dry - this.dry) * Math.min(1, dt * 1.6);
    this.fog.color.copy(FOG_COLOR).lerp(DROUGHT_COLOR, this.dry * 0.85);
    const high = THREE.MathUtils.clamp((eye.y - 60) / 180, 0, 1);
    this.fog.density = (1.55 / this.q.far) * (1 + this.dry * 1.5) * (1 - high * 0.42);
    for (const m of [this.sky.material, this.water.material]) {
      m.uniforms.uTime.value = time;
      m.uniforms.uDry.value = this.dry;
      (m.uniforms.uFog.value as THREE.Color).copy(this.fog.color);
    }
    if (this.wires) this.wires.visible = eye.y - focus.y < 45;
    this.sky.position.copy(eye);
    this.water.position.set(Math.round(eye.x / 100) * 100, 0, Math.round(eye.z / 100) * 100);
    this.ground.update(eye);
    this.flora.update(time, eye, focus);
    this.light.follow(focus);
    for (const r of this.rotors) r.rotation.z = time * 0.9 + r.id;
    this.beam.rotation.y = time * 0.55;
  }
}
