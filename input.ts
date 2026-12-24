import type { Action, Settings } from "./settings";

/**
 * Entrada unificada. Teclado e mouse (com pointer lock) são lidos aqui; os
 * controles de toque escrevem no mesmo estado pelos métodos públicos.
 */
export class Input {
  /** Alavanca: x para a direita, y para a frente, módulo de 0 a 1. */
  stickX = 0;
  stickY = 0;
  fire = false;
  aim = false;
  sprint = false;
  /** Travado em corrida pelo gesto de empurrar a alavanca até o fim. */
  stickSprint = false;
  throwing = false;
  enabled = false;
  locked = false;
  touch = false;
  /** Sem trava de ponteiro (quadro restrito): a câmera segue o mouse solto. */
  loose = false;
  private everLocked = false;
  private edgeX = 0;
  private edgeY = 0;

  private lookX = 0;
  private lookY = 0;
  private readonly down = new Set<string>();
  private readonly queue: Action[] = [];
  private readonly off: (() => void)[] = [];
  private rawFire = false;
  private rawAim = false;
  onMenu: () => void = () => {};
  onLock: (locked: boolean) => void = () => {};

  constructor(private readonly canvas: HTMLCanvasElement, private settings: Settings) {
    const on = <K extends keyof WindowEventMap>(t: EventTarget, k: K | string, fn: (e: never) => void, o?: AddEventListenerOptions) => {
      t.addEventListener(k, fn as EventListener, o);
      this.off.push(() => t.removeEventListener(k, fn as EventListener, o));
    };
    on(window, "keydown", (e: KeyboardEvent) => {
      if (!this.enabled || e.target instanceof HTMLInputElement) return;
      if (e.code === "Tab" || e.code === "Space" || e.code.startsWith("Arrow") || e.code === "AltLeft") e.preventDefault();
      if (e.code === "Escape" || e.code === "KeyP") {
        // soltar a trava já abre o menu, pelo evento de pointer lock
        if (this.locked) this.release();
        else this.onMenu();
        return;
      }
      if (this.down.has(e.code)) return;
      this.down.add(e.code);
      for (const [a, k] of Object.entries(this.settings.keys)) if (k === e.code) this.press(a as Action);
    });
    on(window, "keyup", (e: KeyboardEvent) => {
      this.down.delete(e.code);
      if (e.code === this.settings.keys.granada) this.throwing = false;
    });
    on(window, "blur", () => {
      this.down.clear();
      this.rawFire = this.rawAim = this.throwing = false;
    });
    on(document, "pointerlockchange", () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === this.canvas;
      if (this.locked) {
        this.everLocked = true;
        this.loose = false;
      }
      if (!this.locked) this.rawFire = this.rawAim = false;
      this.onLock(this.locked);
      if (was && !this.locked && this.enabled) this.onMenu();
    });
    on(document, "mousemove", (e: MouseEvent) => {
      if (!this.enabled || !(this.locked || this.loose)) return;
      if (this.loose) {
        this.edgeX = (e.clientX / window.innerWidth) * 2 - 1;
        this.edgeY = (e.clientY / window.innerHeight) * 2 - 1;
      }
      // alguns navegadores emitem saltos espúrios ao travar o ponteiro
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      this.lookX += e.movementX * 0.0021;
      this.lookY += e.movementY * 0.0021;
    });
    on(canvas, "mousedown", (e: MouseEvent) => {
      if (!this.enabled || this.touch) return;
      if (!this.locked) {
        this.lock(true);
        if (!this.loose) return;
      }
      if (e.button === 0) this.rawFire = true;
      if (e.button === 2) {
        if (this.settings.toggleAim) this.rawAim = !this.rawAim;
        else this.rawAim = true;
      }
    });
    on(window, "mouseup", (e: MouseEvent) => {
      if (e.button === 0) this.rawFire = false;
      if (e.button === 2 && !this.settings.toggleAim) this.rawAim = false;
    });
    on(canvas, "contextmenu", (e: Event) => e.preventDefault());
    on(canvas, "wheel", (e: WheelEvent) => {
      if (this.enabled && (this.locked || this.loose)) this.queue.push(e.deltaY > 0 ? "arma2" : "arma1");
    }, { passive: true });
  }

  configure(s: Settings) {
    this.settings = s;
  }
  /** `gesture`: o pedido partiu de um clique; se falhar assim, a trava é proibida aqui. */
  lock(gesture = false) {
    if (this.touch || this.locked) return;
    const p = this.canvas.requestPointerLock?.() as unknown;
    if (p instanceof Promise) p.catch(() => {});
    // recusado desde a primeira vez: joga com o mouse solto
    if (gesture && !this.everLocked && !this.loose) setTimeout(() => {
      if (this.locked || this.everLocked || !this.enabled) return;
      this.loose = true;
      this.onLock(true);
    }, 900);
  }
  release() {
    if (this.locked) document.exitPointerLock();
  }

  /** Ação pontual (tecla ou botão de toque). */
  press(a: Action) {
    if (a === "granada") this.throwing = true;
    if (this.queue.length < 12) this.queue.push(a);
  }
  // comandos do toque
  setStick(x: number, y: number, run: boolean) {
    this.stickX = x;
    this.stickY = y;
    this.stickSprint = run;
  }
  setFire(on: boolean) {
    this.fire = on;
  }
  toggleAim() {
    this.aim = !this.aim;
  }
  endThrow() {
    this.throwing = false;
  }
  /** Registra quem responde ao menu e à trava do mouse; devolve a limpeza. */
  watch(menu: () => void, lock: (locked: boolean) => void): () => void {
    this.onMenu = menu;
    this.onLock = lock;
    return () => {
      this.onMenu = () => {};
      this.onLock = () => {};
    };
  }
  addLook(dx: number, dy: number) {
    this.lookX += dx;
    this.lookY += dy;
  }

  /** Consolida o estado contínuo do quadro. */
  poll() {
    if (this.touch) {
      this.sprint = this.stickSprint;
      return;
    }
    const k = this.settings.keys;
    const h = (a: Action) => (this.down.has(k[a]) ? 1 : 0);
    let x = h("direita") - h("esquerda");
    let y = h("frente") - h("tras");
    if (this.down.has("ArrowRight")) x = 1;
    if (this.down.has("ArrowLeft")) x = -1;
    if (this.down.has("ArrowUp")) y = 1;
    if (this.down.has("ArrowDown")) y = -1;
    const l = Math.hypot(x, y) || 1;
    this.stickX = x / l;
    this.stickY = y / l;
    this.sprint = h("correr") > 0;
    this.fire = this.rawFire;
    this.aim = this.rawAim;
    // com o mouse solto, encostar na borda continua girando
    if (this.loose) {
      if (Math.abs(this.edgeX) > 0.82) this.lookX += Math.sign(this.edgeX) * (Math.abs(this.edgeX) - 0.82) * 0.16;
      if (Math.abs(this.edgeY) > 0.86) this.lookY += Math.sign(this.edgeY) * (Math.abs(this.edgeY) - 0.86) * 0.08;
    }
  }
  takeLook(): [number, number] {
    const r: [number, number] = [this.lookX, this.lookY];
    this.lookX = this.lookY = 0;
    return r;
  }
  takeActions(): Action[] {
    return this.queue.splice(0);
  }
  reset() {
    this.down.clear();
    this.queue.length = 0;
    this.fire = this.aim = this.rawAim = this.rawFire = this.throwing = this.stickSprint = false;
    this.stickX = this.stickY = this.lookX = this.lookY = 0;
  }
  dispose() {
    this.release();
    for (const f of this.off) f();
  }
}
