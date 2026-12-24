import * as THREE from "three";
import type { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { detectLevel, type Level, type Quality, QUALITY } from "./render/quality";
import type { Settings } from "./settings";

export interface Stage {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  update(dt: number, time: number): void;
  dispose(): void;
}

/** Renderizador único da aplicação: troca de cenas, resolução dinâmica e pós. */
export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly gpu: string;
  quality: Quality;
  fps = 60;
  /** Executado antes de cada quadro (miniaturas da loja). */
  before: (() => void) | null = null;

  private stage: Stage | null = null;
  private composer: EffectComposer | null = null;
  private composerFor: Stage | null = null;
  private raf = 0;
  private last = 0;
  private time = 0;
  private scale = 1;
  private acc = 0;
  private frames = 0;
  private calm = 0;
  private w = 1;
  private h = 1;
  private readonly ro: ResizeObserver;

  constructor(readonly canvas: HTMLCanvasElement, private settings: Settings) {
    const probe = document.createElement("canvas").getContext("webgl2");
    const ext = probe?.getExtension("WEBGL_debug_renderer_info");
    this.gpu = probe && ext ? String(probe.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "";
    probe?.getExtension("WEBGL_lose_context")?.loseContext();
    const level = this.levelFor(settings);
    this.quality = QUALITY[level];
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: level !== "baixo", powerPreference: "high-performance", stencil: false });
    const r = this.renderer;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.02;
    r.info.autoReset = true;
    this.applyShadow();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas.parentElement ?? canvas);
    this.resize();
    this.raf = requestAnimationFrame(this.loop);
  }

  levelFor(s: Settings): Level {
    return s.quality === "auto" ? detectLevel(this.gpu) : s.quality;
  }

  /** Devolve true se o nível mudou (as cenas precisam ser refeitas). */
  configure(s: Settings): boolean {
    this.settings = s;
    if (!s.dynamicRes) this.scale = 1;
    const level = this.levelFor(s);
    const changed = level !== this.quality.level;
    this.quality = QUALITY[level];
    this.applyShadow();
    this.resize();
    return changed;
  }
  private applyShadow() {
    this.renderer.shadowMap.enabled = this.quality.shadow > 0;
    this.renderer.shadowMap.type = this.quality.level === "medio" ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  }

  setStage(s: Stage | null) {
    this.stage = s;
    if (s) {
      s.camera.aspect = this.w / this.h;
      s.camera.updateProjectionMatrix();
    }
  }

  resize() {
    const p = this.canvas.parentElement ?? this.canvas;
    this.w = Math.max(1, p.clientWidth);
    this.h = Math.max(1, p.clientHeight);
    const ratio = Math.min(window.devicePixelRatio || 1, this.quality.ratio) * this.scale;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(this.w, this.h, false);
    this.composer?.setPixelRatio(ratio);
    this.composer?.setSize(this.w, this.h);
    if (this.stage) {
      this.stage.camera.aspect = this.w / this.h;
      this.stage.camera.updateProjectionMatrix();
    }
  }

  private async makeComposer(stage: Stage) {
    this.composerFor = stage;
    const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }] = await Promise.all([
      import("three/examples/jsm/postprocessing/EffectComposer.js"),
      import("three/examples/jsm/postprocessing/RenderPass.js"),
      import("three/examples/jsm/postprocessing/UnrealBloomPass.js"),
      import("three/examples/jsm/postprocessing/OutputPass.js"),
    ]);
    if (this.stage !== stage) return;
    const size = new THREE.Vector2(this.w, this.h);
    const c = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(this.w, this.h, { type: THREE.HalfFloatType, samples: 4 }));
    c.addPass(new RenderPass(stage.scene, stage.camera));
    c.addPass(new UnrealBloomPass(size, 0.2, 0.55, 0.92));
    c.addPass(new OutputPass());
    this.composer?.dispose();
    this.composer = c;
    this.resize();
  }

  private readonly loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop);
    const cap = this.settings.fpsCap;
    const gap = now - this.last;
    if (cap && gap < 1000 / cap - 2) return;
    this.last = now;
    if (document.hidden) return;
    const raw = Math.min(0.25, gap / 1000);
    const dt = Math.min(0.1, raw);
    this.time += dt;
    this.measure(raw);
    const s = this.stage;
    if (!s) return;
    s.update(dt, this.time);
    this.before?.();
    if (this.quality.post) {
      if (this.composerFor !== s) void this.makeComposer(s);
      if (this.composer && this.composerFor === s) {
        this.composer.render(dt);
        return;
      }
    }
    this.renderer.render(s.scene, s.camera);
  };

  /** Ajusta a resolução interna para segurar a fluidez. */
  private measure(dt: number) {
    this.acc += dt;
    this.frames++;
    if (this.acc < 0.75) return;
    this.fps = this.frames / this.acc;
    this.acc = this.frames = 0;
    if (!this.settings.dynamicRes) return;
    const goal = this.settings.fpsCap === 30 ? 30 : 60;
    if (this.fps < goal * 0.72 && this.scale > 0.55) {
      this.scale = Math.max(0.55, this.scale - (this.fps < goal * 0.5 ? 0.15 : 0.08));
      this.calm = 0;
      this.resize();
    } else if (this.fps > goal * 0.95 && this.scale < 1 && ++this.calm > 5) {
      this.scale = Math.min(1, this.scale + 0.06);
      this.calm = 0;
      this.resize();
    }
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.stage?.dispose();
    this.stage = null;
    this.composer?.dispose();
    this.renderer.dispose();
  }
}
