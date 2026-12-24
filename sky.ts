import * as THREE from "three";
import { HALF } from "../../shared/world/terrain";

export const SUN = new THREE.Vector3(-0.52, 0.62, 0.58).normalize();
export const FOG_COLOR = new THREE.Color(0xc4dbe2);
export const DROUGHT_COLOR = new THREE.Color(0xd79a5a);

const SKY_GLSL = /* glsl */ `
uniform vec3 uSun;
uniform vec3 uFog;
uniform float uDry;
vec3 skyBase(vec3 d) {
  float h = clamp(d.y, 0.0, 1.0);
  vec3 zen = mix(vec3(0.055, 0.2, 0.5), vec3(0.36, 0.2, 0.09), uDry * 0.75);
  vec3 mid = mix(vec3(0.2, 0.46, 0.76), vec3(0.62, 0.36, 0.15), uDry * 0.75);
  vec3 c = mix(mid, zen, smoothstep(0.12, 0.75, h));
  c = mix(uFog, c, smoothstep(0.0, 0.26, h));
  float s = max(dot(d, uSun), 0.0);
  c += vec3(1.0, 0.72, 0.42) * (pow(s, 7.0) * 0.16 + pow(s, 90.0) * 0.3);
  return c;
}`;

/** Cúpula com gradiente, disco solar e nuvens iluminadas pelo sol. */
export function createSky(noise: THREE.Texture, cloudQuality: boolean): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    defines: cloudQuality ? { FANCY: 1 } : {},
    uniforms: { uSun: { value: SUN }, uFog: { value: FOG_COLOR.clone() }, uDry: { value: 0 }, uTime: { value: 0 }, uNoise: { value: noise } },
    vertexShader: /* glsl */ `
varying vec3 vD;
void main() {
  vD = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`,
    fragmentShader: /* glsl */ `
varying vec3 vD;
uniform float uTime;
uniform sampler2D uNoise;
${SKY_GLSL}
float cloud(vec2 p) {
  float a = texture2D(uNoise, p * 0.11 + uTime * 0.0011).r;
  float b = texture2D(uNoise, p * 0.31 - uTime * 0.0016).g;
  return a * 0.72 + b * 0.34;
}
void main() {
  vec3 d = normalize(vD);
  vec3 c = skyBase(d);
  float s = max(dot(d, uSun), 0.0);
  c += vec3(1.0, 0.9, 0.72) * smoothstep(0.9992, 0.9997, s) * 9.0;
  if (d.y > 0.015) {
    vec2 p = d.xz / (d.y + 0.16) * 1.6;
    float n = cloud(p);
    float k = smoothstep(0.56, 0.74, n);
#ifdef FANCY
    float lit = clamp((n - cloud(p + uSun.xz * 0.16)) * 5.0 + 0.62, 0.0, 1.0);
#else
    float lit = 0.75;
#endif
    vec3 cc = mix(vec3(0.55, 0.62, 0.72), vec3(1.12, 1.06, 0.97), lit);
    cc = mix(cc, vec3(0.95, 0.66, 0.38), uDry * 0.6);
    c = mix(c, cc, k * 0.88 * smoothstep(0.015, 0.2, d.y));
  }
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return mesh;
}

/** Mar com cor por profundidade, espuma na praia, reflexo do céu e brilho do sol. */
export function createWater(noise: THREE.Texture, heights: THREE.Texture, fancy: boolean): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    defines: fancy ? { FANCY: 1 } : {},
    uniforms: {
      uSun: { value: SUN }, uFog: { value: FOG_COLOR.clone() }, uDry: { value: 0 }, uTime: { value: 0 },
      uNoise: { value: noise }, uHeights: { value: heights }, uFar: { value: 1000 },
    },
    vertexShader: /* glsl */ `
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    fragmentShader: /* glsl */ `
varying vec3 vW;
uniform float uTime, uFar;
uniform sampler2D uNoise, uHeights;
${SKY_GLSL}
float wave(vec2 p) {
  return texture2D(uNoise, p * 0.021 + vec2(uTime * 0.006, uTime * 0.003)).g + texture2D(uNoise, p * 0.057 - vec2(uTime * 0.009, -uTime * 0.007)).b * 0.6;
}
void main() {
  vec2 p = vW.xz;
  vec2 q = p / ${(HALF * 2).toFixed(1)} + 0.5;
  float inside = step(0.0, min(min(q.x, q.y), min(1.0 - q.x, 1.0 - q.y)));
  float depth = mix(11.0, -texture2D(uHeights, clamp(q, 0.001, 0.999)).r, inside);
  if (depth < -0.35) discard;
  vec3 v = cameraPosition - vW;
  float dist = length(v);
  v /= dist;
  float e = 0.55;
  float h = wave(p);
  float amp = 0.5 / (1.0 + dist * 0.012);
  vec3 n = normalize(vec3((h - wave(p + vec2(e, 0.0))) * amp / e * 3.0, 1.0, (h - wave(p + vec2(0.0, e))) * amp / e * 3.0));
  float f = 0.02 + 0.98 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
  vec3 r = reflect(-v, n);
  r.y = abs(r.y);
  vec3 shallow = vec3(0.09, 0.52, 0.47), deep = vec3(0.006, 0.105, 0.2);
  vec3 body = mix(shallow, deep, smoothstep(0.2, 6.5, depth));
  body *= 0.75 + h * 0.35;
  vec3 c = mix(body, skyBase(r), clamp(f, 0.0, 0.85));
#ifdef FANCY
  float g = max(dot(r, uSun), 0.0);
  c += vec3(1.0, 0.86, 0.62) * (pow(g, 420.0) * 5.0 + pow(g, 40.0) * 0.12);
#endif
  float shore = sin(depth * 5.2 + uTime * 1.1 + h * 3.0) * 0.5 + 0.5;
  float foam = smoothstep(0.9, 0.0, depth) * smoothstep(0.35, 0.9, shore + h * 0.35 - 0.2) + smoothstep(0.22, 0.0, depth) * 0.8;
  c = mix(c, vec3(0.93, 0.97, 0.96), clamp(foam, 0.0, 0.9));
  float alpha = smoothstep(-0.3, 1.5, depth) * 0.42 + smoothstep(0.6, 4.0, depth) * 0.56 + foam * 0.4 + f * 0.3;
  float fog = 1.0 - exp(-pow(dist / uFar * 1.55, 2.0));
  c = mix(c, uFog, fog);
  gl_FragColor = vec4(c, clamp(max(alpha, fog), 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
  const g = new THREE.PlaneGeometry(9000, 9000);
  g.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  return mesh;
}
