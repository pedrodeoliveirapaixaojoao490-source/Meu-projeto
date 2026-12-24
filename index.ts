import * as THREE from "three";
import { BACKS, characterOf, HEADS, type Loadout, outfitOf, styleOf } from "../../../shared/catalog";
import { WEAPONS } from "../../../shared/weapons";
import { weaponMaterial, weaponModel, type WeaponModel } from "../arsenal";
import { Animator, type Motion } from "./animator";
import { type BoneName, buildOf, createSkeleton, gearGeometry, sculpt } from "./body";
import { outfitTexture } from "./paint";

export { EMOTES, type Motion } from "./animator";

export interface CharacterOptions {
  /** Níveis de malha a construir, do mais detalhado ao mais simples. */
  levels: (0 | 1 | 2)[];
  texture: number;
  pbr: boolean;
  shadows: boolean;
  /** Carregador como peça separada (visível na recarga). */
  splitMag?: boolean;
}

const geometries = new Map<string, THREE.BufferGeometry>();
const materials = new Map<string, THREE.Material>();

function bodyMaterial(outfit: string, size: number, pbr: boolean): THREE.Material {
  const key = `${outfit}:${size}:${pbr}`;
  let m = materials.get(key);
  if (m) return m;
  const map = outfitTexture(outfitOf(outfit), size);
  const mat = pbr ? new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.8, envMapIntensity: 0.6 }) : new THREE.MeshLambertMaterial({ map, vertexColors: true });
  // luz de recorte: destaca a silhueta contra o cenário
  mat.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      "#include <opaque_fragment>",
      "float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);\noutgoingLight += rim * (0.1 + diffuseColor.rgb * 0.55) * vec3(1.0, 0.93, 0.8);\n#include <opaque_fragment>",
    );
  };
  m = mat;
  materials.set(key, m);
  return m;
}

/** Personagem completo: malha com níveis de detalhe, arma, proteções e animação. */
export class CharacterModel {
  readonly root = new THREE.Group();
  readonly bones: Record<BoneName, THREE.Bone>;
  readonly animator: Animator;
  weapon: WeaponModel;
  private readonly bodies: THREE.SkinnedMesh[];
  private readonly gun = new THREE.Group();
  private readonly gunMesh: THREE.Mesh;
  private readonly magMesh: THREE.Mesh;
  private readonly skeleton: THREE.Skeleton;
  private vest: THREE.SkinnedMesh | null = null;
  private helmet: THREE.SkinnedMesh | null = null;
  private vestLv = 0;
  private helmLv = 0;
  private index = -1;
  private readonly baseHead: string;

  constructor(readonly lo: Loadout, private readonly opt: CharacterOptions) {
    const c = characterOf(lo.personagem);
    const build = buildOf(c.look);
    const { bones, skeleton } = createSkeleton(build);
    this.bones = bones;
    this.skeleton = skeleton;
    this.baseHead = styleOf(HEADS, lo.cabeca).style;
    const mat = bodyMaterial(lo.roupa, opt.texture, opt.pbr);
    this.bodies = opt.levels.map((lv, i) => {
      const key = [lo.personagem, lo.roupa, lo.cabeca, lo.costas, lv].join("|");
      let g = geometries.get(key);
      if (!g) {
        g = sculpt(c.look, outfitOf(lo.roupa), styleOf(HEADS, lo.cabeca), styleOf(BACKS, lo.costas), lv);
        geometries.set(key, g);
      }
      const m = this.skinned(g, mat);
      m.visible = i === 0;
      return m;
    });
    this.root.add(bones.hips);
    bones.head.scale.setScalar(1.07);
    this.root.scale.setScalar(c.look.height);
    this.weapon = weaponModel(0, lo.camuflagem);
    const gm = weaponMaterial(lo.camuflagem, opt.pbr);
    this.gunMesh = new THREE.Mesh(this.weapon.geometry, gm);
    this.magMesh = new THREE.Mesh(this.weapon.geometry, gm);
    this.gunMesh.castShadow = this.magMesh.castShadow = opt.shadows;
    this.gun.add(this.gunMesh, this.magMesh);
    this.root.add(this.gun);
    this.animator = new Animator(bones, this.gun, () => (this.weapon.mag ? this.magMesh : null));
    this.setWeapon(0);
  }

  private skinned(g: THREE.BufferGeometry, mat: THREE.Material): THREE.SkinnedMesh {
    const m = new THREE.SkinnedMesh(g, mat);
    m.bind(this.skeleton, new THREE.Matrix4());
    m.castShadow = m.receiveShadow = this.opt.shadows;
    m.frustumCulled = false;
    this.root.add(m);
    return m;
  }

  setWeapon(index: number) {
    if (index === this.index) return;
    this.index = index;
    this.weapon = weaponModel(index, this.lo.camuflagem);
    this.gunMesh.geometry = this.weapon.geometry;
    this.magMesh.visible = !!this.weapon.mag;
    if (this.weapon.mag) this.magMesh.geometry = this.weapon.mag;
    this.animator.stopReload();
  }

  setGear(vest: number, helm: number) {
    if (vest !== this.vestLv) {
      this.vestLv = vest;
      this.vest?.removeFromParent();
      this.vest = vest ? this.skinned(gearGeometry("colete", vest, characterOf(this.lo.personagem).look), this.bodies[0].material as THREE.Material) : null;
    }
    if (helm !== this.helmLv) {
      this.helmLv = helm;
      this.helmet?.removeFromParent();
      const look = characterOf(this.lo.personagem).look;
      this.helmet = helm && this.baseHead !== "ave" ? this.skinned(gearGeometry("capacete", helm, look), this.bodies[0].material as THREE.Material) : null;
    }
  }

  /** Escolhe o nível de malha pela distância. */
  setDetail(level: number) {
    const n = Math.min(level, this.bodies.length - 1);
    this.bodies.forEach((b, i) => (b.visible = i === n));
  }

  update(dt: number, m: Motion) {
    this.root.rotation.y = m.yaw;
    this.animator.update(dt, m, this.weapon);
  }

  reload() {
    this.animator.reload(WEAPONS[this.index].reload);
  }

  muzzle(out: THREE.Vector3): THREE.Vector3 {
    this.gun.updateWorldMatrix(true, false);
    return out.copy(this.weapon.muzzle).applyMatrix4(this.gun.matrixWorld);
  }

  dispose() {
    this.root.removeFromParent();
    this.skeleton.dispose();
  }
}

/** Libera malhas de corpo em cache (troca de cena). */
export function trimCharacterCache(keep = 24) {
  if (geometries.size <= keep) return;
  for (const [k, g] of geometries) {
    if (geometries.size <= keep) break;
    g.dispose();
    geometries.delete(k);
  }
}
