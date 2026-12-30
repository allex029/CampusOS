/**
 * Sculpture Hero — liquid particle hero (converted to JSX for CampusOS)
 * Original by guglielmogiannattasio.it
 *
 * Rebuilds the sculpture from GPU-simulated particles sampled from its own pixels.
 * The cursor turns the material liquid; it settles back into the crisp image.
 * Without WebGL2 (or in headless/jsdom environments), the static image is shown.
 */

import * as React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Menu, Moon, Sun, X } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext.jsx';

export const SCULPTURE_ASSETS = {
  src: 'https://cdn.21st.dev/assets/mirror/ae/ae8c3de9003460e59182e950ccd345f68f27f9d0e4808b64c92c962a4eca7120.webp',
  darkSrc:
    'https://cdn.21st.dev/assets/mirror/a1/a1fa387b6e417b26a25f317559c87cce4d241c1052c52a2b3bc2966b2aaf9b65.webp',
  mobileSrc:
    'https://cdn.21st.dev/assets/mirror/b0/b0c8d8e5d64b8cec906a3b390e3dc7c9a5af08334bf0632873c601782cb4bc46.webp',
  mobileDarkSrc:
    'https://cdn.21st.dev/assets/mirror/9a/9a82cb59be1bfde59855b79d7a565e487155a89f4d52eac74dcc10e267b2b6d1.webp',
};

/** Matching background hex values for CampusOS Corbel palettes (Light & Dark). */
export const PALETTE_BACKGROUNDS = {
  ocean: { light: '#e4ebf0', dark: '#0a1118' },
  sage: { light: '#e9ebe4', dark: '#0c120f' },
  pastel: { light: '#e6ecef', dark: '#0c1216' },
  mono: { light: '#efefed', dark: '#0b0b0b' },
};

function clamp(v, a, b) {
  return Math.min(b, Math.max(a, v));
}

function hexToRgb(hex, fallback) {
  if (typeof hex !== 'string') return fallback;
  const s = hex.trim();
  let m = s.match(/^#?([0-9a-f]{3})$/i);
  if (m) {
    const [r, g, b] = m[1].split('').map((c) => parseInt(c + c, 16) / 255);
    return [r, g, b];
  }
  m = s.match(/^#?([0-9a-f]{6})([0-9a-f]{2})?$/i);
  if (m) {
    const n = parseInt(m[1], 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  m = s.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
  if (m) return [+m[1] / 255, +m[2] / 255, +m[3] / 255];
  return fallback;
}

const NOISE = `
float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); vec2 u=f*f*f*(f*(f*6.0-15.0)+10.0);
  return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),u.x), mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),u.x), u.y); }
vec2 ambientField(vec2 uv, float t){
  vec2 q = uv*vec2(3.2,1.7);
  vec2 a = vec2(vnoise(q+vec2(t*0.11,0.0))-0.5, vnoise(q+vec2(5.2,t*0.08)+3.1)-0.5);
  vec2 q2 = uv*vec2(7.5,4.0) + vec2(-t*0.19, t*0.13);
  vec2 b = vec2(vnoise(q2+1.7)-0.5, vnoise(q2+9.3)-0.5);
  return a + b*0.45;
}
`;

const ENERGY = `
float energyAt(vec2 rectPx, vec2 mouse, float radius, float presence, float wakeEnergy){
  vec2 d = rectPx - mouse;
  float f = exp(-dot(d,d)/(radius*radius))*presence;
  return smoothstep(0.06, 0.5, f*1.15 + wakeEnergy*1.7);
}
`;

const QUAD_VS = `#version 300 es
layout(location=0) in vec2 aPos;
out vec2 vUv;
void main(){ vUv = aPos*0.5+0.5; gl_Position = vec4(aPos,0.0,1.0); }
`;

const FLOW_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D uPrev;
uniform vec2 uTexel;
uniform vec2 uMouse;
uniform vec2 uVel;
uniform vec2 uSize;
uniform float uRadius;
uniform float uPresence;
uniform float uDecay;
vec2 decV(vec4 c){ return (c.rg*255.0-128.0)/127.0; }
void main(){
  vec2 v0 = decV(texture(uPrev, vUv));
  vec2 uv = vUv - v0*uTexel*2.5;
  vec4 c = texture(uPrev, uv)*0.52
    + 0.12*(texture(uPrev, uv+vec2(uTexel.x,0.0)) + texture(uPrev, uv-vec2(uTexel.x,0.0))
          + texture(uPrev, uv+vec2(0.0,uTexel.y)) + texture(uPrev, uv-vec2(0.0,uTexel.y)));
  vec2 v = decV(c);
  float p = c.b;
  vec2 d = (vUv-uMouse)*uSize;
  float f = exp(-dot(d,d)/(uRadius*uRadius))*uPresence;
  float sp = clamp(length(uVel)*2.5, 0.0, 1.0);
  v += uVel*f*0.22;
  p = max(p, f*sp);
  v *= uDecay;
  p *= uDecay;
  v = sign(v)*max(abs(v)-1.2/127.0, 0.0);
  p = max(p-1.2/255.0, 0.0);
  v = clamp(v, -1.0, 1.0);
  o = vec4((v*127.0+128.0)/255.0, p, 1.0);
}
`;

const SIM_FS = `#version 300 es
precision highp float;
out vec4 o;
uniform sampler2D uState;
uniform sampler2D uHome;
uniform sampler2D uFlow;
uniform vec2 uSize;
uniform vec2 uMouse;
uniform float uRadius;
uniform float uPresence;
uniform float uStrength;
uniform float uSpread;
uniform float uTurb;
uniform float uReturn;
uniform float uTime;
uniform float uDt;
uniform float uIntro;
${NOISE}
vec2 curl(vec2 p){
  const float e = 0.35;
  float a = vnoise(p+vec2(0.0,e)) - vnoise(p-vec2(0.0,e));
  float b = vnoise(p+vec2(e,0.0)) - vnoise(p-vec2(e,0.0));
  return vec2(a, -b)/(2.0*e);
}
void main(){
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec4 hm = texelFetch(uHome, ij, 0);
  if(hm.w <= 0.0){ o = vec4(0.0); return; }
  vec4 st = texelFetch(uState, ij, 0);
  vec2 off = st.xy;
  vec2 vel = st.zw;
  float sd = hm.z;
  float light = 0.45 + sd*1.1;

  vec2 p = hm.xy*uSize + off;
  vec4 fl = texture(uFlow, clamp(p/uSize, 0.0, 1.0));
  vec2 wake = (fl.rg*255.0-128.0)/127.0;
  float pr = fl.b;

  vec2 toM = p - uMouse;
  float r2 = dot(toM,toM);
  float f = exp(-r2/(uRadius*uRadius))*uPresence;
  vec2 n = toM*inversesqrt(r2+1.0);
  float e = clamp(pr*2.0 + f, 0.0, 1.0);

  vec2 acc = vec2(0.0);
  acc += n*f*1.25*uStrength*uSpread*light;
  acc += vec2(-n.y, n.x)*f*1.45*uStrength*uSpread*(0.4+sd);
  acc += (wake*42.0*uSpread*light - vel)*e*0.08;
  vec2 q = p*0.0095 + vec2(uTime*0.35, -uTime*0.2);
  vec2 c = curl(q) + 0.5*curl(q*2.3 + 7.1);
  acc += c*(e*1.2*uSpread + uIntro*1.5)*uTurb*light;
  float k = (0.006 + 0.02*uReturn)*(0.65+sd*0.7)*(1.0 - uIntro*0.75);
  acc -= off*k;

  vel += acc*uDt;
  vel *= pow(mix(0.93, 0.955, e), uDt);
  off += vel*uDt;
  if(dot(off,off) < 0.0004 && dot(vel,vel) < 0.0004){ off = vec2(0.0); vel = vec2(0.0); }
  o = vec4(off, vel);
}
`;

const PART_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aCorner;
uniform sampler2D uState;
uniform sampler2D uHome;
uniform sampler2D uCol;
uniform sampler2D uFlow;
uniform int uTexW;
uniform vec4 uRect;
uniform vec2 uRes;
uniform vec2 uMouse;
uniform float uRadius;
uniform float uPresence;
uniform float uDot;
uniform float uTime;
uniform float uAmbient;
uniform float uStreak;
uniform float uIntroVis;
uniform float uRest;
uniform vec3 uTint;
out vec2 vLocal;
out float vHalfLen;
out float vR;
out vec3 vCol;
out float vA;
${NOISE}
${ENERGY}
void main(){
  int id = gl_InstanceID;
  ivec2 ij = ivec2(id % uTexW, id / uTexW);
  vec4 hm = texelFetch(uHome, ij, 0);
  vec4 st = texelFetch(uState, ij, 0);
  vec4 cl = texelFetch(uCol, ij, 0);

  float wakeE = texture(uFlow, hm.xy).b;
  float E = energyAt(hm.xy*uRect.zw, uMouse, uRadius, uPresence, wakeE);
  float lift = smoothstep(0.35, 2.5, length(st.xy));
  float a = max(max(E, lift), max(uRest, 1.0-uIntroVis));
  if(a < 0.01 || hm.w <= 0.0){ gl_Position = vec4(2.0,2.0,2.0,1.0); return; }

  vec2 base = uRect.xy + hm.xy*uRect.zw + st.xy;
  base -= ambientField(hm.xy, uTime)*10.0*uAmbient;

  vec2 v = st.zw;
  float sp = length(v);
  vec2 dir = sp > 0.001 ? v/sp : vec2(1.0,0.0);
  float r = uDot*hm.w*0.5;
  float len = min(sp*1.25, 18.0)*uStreak;
  vec2 lc = aCorner*vec2(r + len*0.5 + 1.0, r + 1.0);
  vec2 center = base - dir*len*0.5;
  vec2 world = center + dir*lc.x + vec2(-dir.y, dir.x)*lc.y;

  vec2 clip = world/uRes*2.0-1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  vLocal = lc;
  vHalfLen = len*0.5;
  vR = r;
  vec3 col = cl.rgb*uTint;
  float glint = smoothstep(2.0, 16.0, sp);
  col = mix(col, min(col*1.18 + vec3(0.07,0.075,0.085), vec3(1.0)), glint*0.75);
  vCol = col;
  vA = a;
}
`;

const PART_FS = `#version 300 es
precision highp float;
in vec2 vLocal;
in float vHalfLen;
in float vR;
in vec3 vCol;
in float vA;
uniform float uDpr;
out vec4 o;
void main(){
  vec2 q = vec2(max(abs(vLocal.x)-vHalfLen, 0.0), vLocal.y);
  float d = length(q) - vR;
  float a = clamp(0.5 - d*uDpr, 0.0, 1.0);
  float tail = vHalfLen > 0.0 ? clamp(0.5 - vLocal.x/(2.0*(vHalfLen+vR)), 0.0, 1.0) : 0.0;
  a *= 1.0 - tail*0.55;
  a *= vA;
  if(a < 0.004) discard;
  o = vec4(vCol*a, a);
}
`;

const IMAGE_FS = `#version 300 es
precision highp float;
out vec4 o;
uniform sampler2D uImg;
uniform sampler2D uFlow;
uniform vec2 uRes;
uniform float uDpr;
uniform vec4 uRect;
uniform vec3 uBg;
uniform vec3 uImgBg;
uniform vec2 uMouse;
uniform float uPresence;
uniform float uRadius;
uniform float uStrength;
uniform float uTime;
uniform float uAmbient;
uniform float uIntroVis;
uniform float uRest;
uniform float uAlphaMode;
${NOISE}
${ENERGY}
void main(){
  vec2 px = vec2(gl_FragCoord.x, uRes.y*uDpr - gl_FragCoord.y)/uDpr;
  vec2 size = uRect.zw;
  vec2 uv = (px-uRect.xy)/size;
  if(uv.x < -0.05 || uv.x > 1.05 || uv.y < -0.12 || uv.y > 1.12){ o = vec4(0.0); return; }
  vec4 fl = texture(uFlow, clamp(uv,0.0,1.0));
  vec2 vel = (fl.rg*255.0-128.0)/127.0;
  vec2 rp = uv*size;
  vec2 toM = rp - uMouse;
  float fall = exp(-dot(toM,toM)/(uRadius*uRadius))*uPresence;
  vec2 disp = -toM*0.22*uStrength*fall - vel*10.0*uStrength;
  disp += ambientField(uv, uTime)*10.0*uAmbient;
  vec2 suv = uv + disp/size;
  vec4 tx = texture(uImg, suv);
  vec3 col = tx.rgb;
  vec2 e = smoothstep(vec2(0.0), vec2(0.004,0.01), suv) * smoothstep(vec2(1.0), vec2(0.996,0.99), suv);
  float key = uAlphaMode > 0.5 ? tx.a : smoothstep(0.012, 0.05, length(col-uImgBg));
  float k = key*e.x*e.y;
  float E = energyAt(rp, uMouse, uRadius, uPresence, fl.b);
  float show = (1.0 - max(E, uRest))*uIntroVis;
  vec3 mat = uAlphaMode > 0.5 ? col : col*(uBg/max(uImgBg, vec3(0.001)));
  float A = k*show;
  o = vec4(mat*A, A);
}
`;

function compile(gl, vs, fs) {
  const make = (type, src) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error(`Shader: ${log}`);
    }
    return sh;
  };
  const p = gl.createProgram();
  const v = make(gl.VERTEX_SHADER, vs);
  const f = make(gl.FRAGMENT_SHADER, fs);
  gl.attachShader(p, v);
  gl.attachShader(p, f);
  gl.bindAttribLocation(p, 0, 'aPos');
  gl.linkProgram(p);
  gl.deleteShader(v);
  gl.deleteShader(f);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error(`Link: ${gl.getProgramInfoLog(p)}`);
  }
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    if (info) u[info.name] = gl.getUniformLocation(p, info.name);
  }
  return { p, u };
}

const TEX_W = 1024;
const SETTLE_FRAMES = 270;

class LiquidEngine {
  constructor(canvas, opts, onFail) {
    this.canvas = canvas;
    this.opts = opts;
    this.onFail = onFail;
    this.lastImage = null;
    this.onFirstFrame = null;
    this.flowTex = [];
    this.flowFb = [];
    this.flowW = 256;
    this.flowH = 104;
    this.flowIdx = 0;
    this.flowDirty = false;
    this.imgTex = null;
    this.homeTex = null;
    this.colTex = null;
    this.stateTex = [];
    this.stateFb = [];
    this.stateIdx = 0;
    this.texH = 1;
    this.n = 0;
    this.gridW = 1;
    this.stateDirty = false;
    this.alphaMode = false;
    this.imgBg = [0.918, 0.914, 0.906];
    this.flowing = 0;
    this.aspect = 2.5;
    this.rect = { x: 0, y: 0, w: 1, h: 1 };
    this.cssW = 1;
    this.cssH = 1;
    this.target = { x: -9999, y: -9999 };
    this.mouse = { x: -9999, y: -9999 };
    this.prevMouse = { x: -9999, y: -9999 };
    this.mvel = { x: 0, y: 0 };
    this.presence = 0;
    this.presenceTarget = 0;
    this.burst = 0;
    this.lastInput = -1e9;
    this.settle = 1e9;
    this.touchRelease = 0;
    this.time = 0;
    this.introT = 1;
    this.raf = 0;
    this.running = false;
    this.last = 0;
    this.skip = 0;
    this.visible = true;
    this.ready = false;
    this.destroyed = false;
    this.lost = false;
    this.homeData = null;

    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL2 unavailable');
    this.gl = gl;
    const nav = navigator;
    this.lowPower =
      (nav.hardwareConcurrency || 8) <= 4 ||
      (nav.deviceMemory || 8) <= 4 ||
      window.matchMedia('(pointer: coarse)').matches;
    this.onLost = (e) => {
      e.preventDefault();
      this.lost = true;
      this.stop();
      this.onFail();
    };
    this.frame = this.frame.bind(this);
    this.initGL();
    canvas.addEventListener('webglcontextlost', this.onLost, false);
  }

  initGL() {
    const gl = this.gl;
    const full = gl.getExtension('EXT_color_buffer_float');
    const half = full ? null : gl.getExtension('EXT_color_buffer_half_float');
    if (!full && !half) throw new Error('No float render targets');
    this.stateFormat = { internal: gl.RGBA16F, type: gl.HALF_FLOAT };

    this.pFlow = compile(gl, QUAD_VS, FLOW_FS);
    this.pSim = compile(gl, QUAD_VS, SIM_FS);
    this.pPart = compile(gl, PART_VS, PART_FS);
    this.pImg = compile(gl, QUAD_VS, IMAGE_FS);

    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    for (let i = 0; i < 2; i++) {
      const t = this.makeTex(gl.RGBA8, this.flowW, this.flowH, gl.RGBA, gl.UNSIGNED_BYTE, null, gl.LINEAR);
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      this.flowTex.push(t);
      this.flowFb.push(fb);
    }
    this.clearFlow();
  }

  makeTex(internal, w, h, format, type, data, filter) {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  clearFlow() {
    const gl = this.gl;
    for (const fb of this.flowFb) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.viewport(0, 0, this.flowW, this.flowH);
      gl.clearColor(128 / 255, 128 / 255, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.flowDirty = false;
  }

  clearState() {
    const gl = this.gl;
    for (const fb of this.stateFb) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.viewport(0, 0, TEX_W, this.texH);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.stateDirty = false;
  }

  setImage(img) {
    if (this.destroyed || this.lost) return;
    const gl = this.gl;
    this.lastImage = img;
    this.aspect = img.naturalWidth / img.naturalHeight || 2.5;
    this.flowH = Math.max(32, Math.round(this.flowW / this.aspect));
    for (const t of this.flowTex) {
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, this.flowW, this.flowH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    this.clearFlow();
    if (this.imgTex) gl.deleteTexture(this.imgTex);
    this.imgTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.imgTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.buildParticles(img);
    this.ready = true;
    this.wake();
  }

  buildParticles(img) {
    const gl = this.gl;
    const baseGrid = this.lowPower ? 520 : 880;
    const gw = Math.round(baseGrid * Math.sqrt(clamp(this.opts.density, 0.15, 2)));
    const gh = Math.max(1, Math.round(gw / this.aspect));
    this.gridW = gw;
    let data;
    const c = document.createElement('canvas');
    c.width = gw;
    c.height = gh;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, gw, gh);
    data = ctx.getImageData(0, 0, gw, gh).data;

    let transparent = 0;
    for (let i = 3; i < data.length; i += 4 * 7) if (data[i] < 250) transparent++;
    this.alphaMode = transparent > data.length / (4 * 7) / 20;
    if (this.opts.imgBg) {
      this.imgBg = this.opts.imgBg;
    } else if (!this.alphaMode) {
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      const pw = Math.max(2, Math.round(gw * 0.012));
      for (const [cx, cy] of [
        [0, 0],
        [gw - pw, 0],
        [0, gh - pw],
        [gw - pw, gh - pw],
      ]) {
        for (let y = cy; y < cy + pw; y++) {
          for (let x = cx; x < cx + pw; x++) {
            const i = (y * gw + x) * 4;
            r += data[i];
            g += data[i + 1];
            b += data[i + 2];
            n++;
          }
        }
      }
      this.imgBg = [r / n / 255, g / n / 255, b / n / 255];
    }

    const home = [];
    const col = [];
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const i = (y * gw + x) * 4;
        const r = data[i] / 255;
        const g = data[i + 1] / 255;
        const b = data[i + 2] / 255;
        if (this.alphaMode) {
          const a = data[i + 3] / 255;
          if (a < 0.12) continue;
          if (a < 0.5 && Math.random() > a * 2) continue;
        } else {
          const dev = Math.hypot(r - this.imgBg[0], g - this.imgBg[1], b - this.imgBg[2]);
          if (dev < 0.03) continue;
          if (dev < 0.07 && Math.random() > (dev - 0.03) / 0.04) continue;
        }
        const jx = (Math.random() - 0.5) * 0.6;
        const jy = (Math.random() - 0.5) * 0.6;
        home.push((x + 0.5 + jx) / gw, (y + 0.5 + jy) / gh, Math.random(), 0.85 + Math.random() * 0.3);
        col.push(data[i], data[i + 1], data[i + 2], 255);
      }
    }
    const n = home.length / 4;
    this.n = n;
    this.texH = Math.max(1, Math.ceil(n / TEX_W));
    const total = TEX_W * this.texH;
    const homeArr = new Float32Array(total * 4);
    homeArr.set(home);
    const colArr = new Uint8Array(total * 4);
    colArr.set(col);

    for (const t of [this.homeTex, this.colTex, ...this.stateTex]) if (t) gl.deleteTexture(t);
    for (const f of this.stateFb) gl.deleteFramebuffer(f);
    this.stateTex = [];
    this.stateFb = [];
    this.homeTex = this.makeTex(gl.RGBA32F, TEX_W, this.texH, gl.RGBA, gl.FLOAT, homeArr, gl.NEAREST);
    this.colTex = this.makeTex(gl.RGBA8, TEX_W, this.texH, gl.RGBA, gl.UNSIGNED_BYTE, colArr, gl.NEAREST);
    for (let i = 0; i < 2; i++) {
      const t = this.makeTex(this.stateFormat.internal, TEX_W, this.texH, gl.RGBA, this.stateFormat.type, null, gl.NEAREST);
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        throw new Error('Float FBO incomplete');
      }
      this.stateTex.push(t);
      this.stateFb.push(fb);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.homeData = homeArr;
    this.clearState();
  }

  setOptions(o) {
    this.opts = { ...this.opts, ...o };
    this.wake();
  }

  resize(cssW, cssH, rect) {
    this.cssW = Math.max(1, cssW);
    this.cssH = Math.max(1, cssH);
    this.rect = rect;
    let dpr = Math.min(window.devicePixelRatio || 1, this.lowPower ? 1.5 : 2);
    const px = this.cssW * this.cssH * dpr * dpr;
    if (px > 4.5e6) dpr = Math.max(1, Math.sqrt(4.5e6 / (this.cssW * this.cssH)));
    const w = Math.round(this.cssW * dpr);
    const h = Math.round(this.cssH * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.draw();
  }

  setVisible(v) {
    this.visible = v;
    if (v) this.wake();
    else this.stop();
  }

  pointer(type, x, y, touch) {
    if (!this.opts.interactive || this.lost) return;
    const now = performance.now();
    if (type === 'leave' || type === 'up') {
      if (touch) this.touchRelease = now + 260;
      else this.presenceTarget = 0;
      this.wake();
      return;
    }
    if (this.mouse.x < -9000 || type === 'down') {
      this.mouse.x = x;
      this.prevMouse.x = x;
      this.mouse.y = y;
      this.prevMouse.y = y;
    }
    this.target.x = x;
    this.target.y = y;
    this.presenceTarget = 1;
    this.lastInput = now;
    this.settle = 0;
    if (type === 'down') {
      this.burst = 1;
      this.touchRelease = 0;
    }
    this.wake();
  }

  wake() {
    if (!this.ready || this.running || !this.visible || this.destroyed || this.lost) {
      if (this.ready && !this.running) this.draw();
      return;
    }
    this.running = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  radiusPx() {
    return this.opts.radius * clamp(this.rect.w / 1400, 0.6, 1.25);
  }

  strength() {
    return this.opts.strength * (this.opts.reducedMotion ? 0.5 : 1);
  }

  frame(now) {
    if (!this.running) return;
    const rawMs = now - this.last;
    const dt = clamp(rawMs / 16.6667, 0.25, 3);
    this.last = now;
    const o = this.opts;
    const ambientOn = o.ambient && !o.reducedMotion;

    if (this.touchRelease && now > this.touchRelease) {
      this.presenceTarget = 0;
      this.touchRelease = 0;
    }
    const ease = 1 - Math.pow(1 - 0.22, dt);
    this.mouse.x += (this.target.x - this.mouse.x) * ease;
    this.mouse.y += (this.target.y - this.mouse.y) * ease;
    const vx = (this.mouse.x - this.prevMouse.x) / dt;
    const vy = (this.mouse.y - this.prevMouse.y) / dt;
    this.prevMouse.x = this.mouse.x;
    this.prevMouse.y = this.mouse.y;
    this.mvel.x += (clamp(vx, -60, 60) - this.mvel.x) * 0.5;
    this.mvel.y += (clamp(vy, -60, 60) - this.mvel.y) * 0.5;
    const pk = this.presenceTarget > this.presence ? 0.1 : 0.035;
    this.presence += (this.presenceTarget - this.presence) * (1 - Math.pow(1 - pk, dt));
    if (this.presence < 0.001 && this.presenceTarget === 0) this.presence = 0;
    const fk = this.presenceTarget > this.flowing ? 0.05 : 0.018;
    this.flowing += (this.presenceTarget - this.flowing) * (1 - Math.pow(1 - fk, dt));
    if (this.flowing < 0.002 && this.presenceTarget === 0) this.flowing = 0;

    const interacting = this.presence > 0.001 || this.burst > 0;
    this.settle = interacting ? 0 : this.settle + dt;
    const active = interacting || this.settle < SETTLE_FRAMES;

    if (!active) {
      if (this.flowDirty) this.clearFlow();
      if (this.stateDirty) this.clearState();
      if (!ambientOn) {
        this.draw();
        this.firstFrame();
        this.stop();
        return;
      }
      this.raf = requestAnimationFrame(this.frame);
      if (this.skip++ % 2) return;
      this.time += (dt * 2 * o.speed) / 60;
      this.draw();
      this.firstFrame();
      return;
    }
    this.raf = requestAnimationFrame(this.frame);
    this.time += (dt * o.speed * (1 + this.flowing * 1.6)) / 60;
    this.stepFlow(dt);
    this.stepSim(dt);
    this.burst = Math.max(0, this.burst - 0.1 * dt);
    this.draw();
    this.firstFrame();
  }

  firstFrame() {
    if (this.onFirstFrame) {
      const cb = this.onFirstFrame;
      this.onFirstFrame = null;
      requestAnimationFrame(() => cb());
    }
  }

  stepFlow(dt) {
    const gl = this.gl;
    const P = this.pFlow;
    const dst = 1 - this.flowIdx;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.flowFb[dst]);
    gl.viewport(0, 0, this.flowW, this.flowH);
    gl.disable(gl.BLEND);
    gl.useProgram(P.p);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.flowTex[this.flowIdx]);
    gl.uniform1i(P.u.uPrev, 0);
    gl.uniform2f(P.u.uTexel, 1 / this.flowW, 1 / this.flowH);
    const r = this.rect;
    gl.uniform2f(P.u.uMouse, (this.mouse.x - r.x) / r.w, (this.mouse.y - r.y) / r.h);
    gl.uniform2f(P.u.uVel, clamp(this.mvel.x / 40, -1, 1), clamp(this.mvel.y / 40, -1, 1));
    gl.uniform2f(P.u.uSize, r.w, r.h);
    gl.uniform1f(P.u.uRadius, this.radiusPx());
    gl.uniform1f(P.u.uPresence, Math.max(this.presence, this.burst));
    gl.uniform1f(P.u.uDecay, Math.pow(0.968, dt));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.flowIdx = dst;
    this.flowDirty = true;
  }

  stepSim(dt) {
    if (!this.n) return;
    const gl = this.gl;
    const P = this.pSim;
    const o = this.opts;
    const r = this.rect;
    const dst = 1 - this.stateIdx;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.stateFb[dst]);
    gl.viewport(0, 0, TEX_W, this.texH);
    gl.disable(gl.BLEND);
    gl.useProgram(P.p);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.stateTex[this.stateIdx]);
    gl.uniform1i(P.u.uState, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.homeTex);
    gl.uniform1i(P.u.uHome, 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.flowTex[this.flowIdx]);
    gl.uniform1i(P.u.uFlow, 2);
    gl.uniform2f(P.u.uSize, r.w, r.h);
    gl.uniform2f(P.u.uMouse, this.mouse.x - r.x, this.mouse.y - r.y);
    gl.uniform1f(P.u.uRadius, this.radiusPx());
    gl.uniform1f(P.u.uPresence, Math.max(this.presence, this.burst));
    gl.uniform1f(P.u.uStrength, this.strength() * (1 + this.burst * 1.5));
    gl.uniform1f(P.u.uSpread, clamp(o.spread, 0, 2));
    gl.uniform1f(P.u.uTurb, clamp(o.turbulence, 0, 2) * (o.reducedMotion ? 0.3 : 1));
    gl.uniform1f(P.u.uReturn, clamp(o.returnSpeed, 0, 2));
    gl.uniform1f(P.u.uTime, this.time);
    gl.uniform1f(P.u.uDt, dt);
    gl.uniform1f(P.u.uIntro, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.stateIdx = dst;
    this.stateDirty = true;
  }

  draw() {
    if (!this.ready || this.lost || this.destroyed) return;
    const gl = this.gl;
    const o = this.opts;
    const r = this.rect;
    const rm = o.reducedMotion;
    const base = o.ambient && !rm ? clamp(o.ambientIntensity, 0, 2) : 0;
    const amb = base + this.flowing * 0.85 * clamp(o.liquid, 0, 2) * (rm ? 0.3 : 1);
    const rest = o.restStyle === 'particles' ? 1 : 0;
    const [br, bg, bb] = o.bg;
    const [ir, ig, ib] = this.imgBg;
    const dpr = this.canvas.width / this.cssW;
    const pres = Math.max(this.presence, this.burst);
    const mx = this.mouse.x - r.x;
    const my = this.mouse.y - r.y;

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.bindVertexArray(this.vao);
    gl.disable(gl.BLEND);

    const I = this.pImg;
    gl.useProgram(I.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.imgTex);
    gl.uniform1i(I.u.uImg, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.flowTex[this.flowIdx]);
    gl.uniform1i(I.u.uFlow, 1);
    gl.uniform2f(I.u.uRes, this.cssW, this.cssH);
    gl.uniform1f(I.u.uDpr, dpr);
    gl.uniform4f(I.u.uRect, r.x, r.y, r.w, r.h);
    gl.uniform3f(I.u.uBg, br, bg, bb);
    gl.uniform3f(I.u.uImgBg, ir, ig, ib);
    gl.uniform2f(I.u.uMouse, mx, my);
    gl.uniform1f(I.u.uPresence, pres);
    gl.uniform1f(I.u.uRadius, this.radiusPx());
    gl.uniform1f(I.u.uStrength, this.strength());
    gl.uniform1f(I.u.uTime, this.time);
    gl.uniform1f(I.u.uAmbient, amb);
    gl.uniform1f(I.u.uIntroVis, 1);
    gl.uniform1f(I.u.uRest, rest);
    gl.uniform1f(I.u.uAlphaMode, this.alphaMode ? 1 : 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    if (!this.n || (!this.stateDirty && rest === 0)) return;

    const P = this.pPart;
    gl.useProgram(P.p);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.stateTex[this.stateIdx]);
    gl.uniform1i(P.u.uState, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.homeTex);
    gl.uniform1i(P.u.uHome, 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.colTex);
    gl.uniform1i(P.u.uCol, 2);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.flowTex[this.flowIdx]);
    gl.uniform1i(P.u.uFlow, 3);
    gl.uniform1i(P.u.uTexW, TEX_W);
    gl.uniform4f(P.u.uRect, r.x, r.y, r.w, r.h);
    gl.uniform2f(P.u.uRes, this.cssW, this.cssH);
    gl.uniform2f(P.u.uMouse, mx, my);
    gl.uniform1f(P.u.uRadius, this.radiusPx());
    gl.uniform1f(P.u.uPresence, pres);
    const spacing = r.w / this.gridW;
    gl.uniform1f(P.u.uDot, spacing * 1.45 * clamp(o.dotSize, 0.2, 3));
    gl.uniform1f(P.u.uTime, this.time);
    gl.uniform1f(P.u.uAmbient, amb);
    gl.uniform1f(P.u.uStreak, o.streaks ? 1 : 0);
    gl.uniform1f(P.u.uIntroVis, 1);
    gl.uniform1f(P.u.uRest, rest);
    gl.uniform1f(P.u.uDpr, dpr);
    if (this.alphaMode) gl.uniform3f(P.u.uTint, 1, 1, 1);
    else {
      gl.uniform3f(
        P.u.uTint,
        br / Math.max(ir, 0.001),
        bg / Math.max(ig, 0.001),
        bb / Math.max(ib, 0.001),
      );
    }
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.n);
    gl.disable(gl.BLEND);
  }

  destroy() {
    this.destroyed = true;
    this.stop();
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    const gl = this.gl;
    if (!this.lost) {
      gl.deleteBuffer(this.quad);
      gl.deleteVertexArray(this.vao);
      for (const t of [...this.flowTex, ...this.stateTex, this.imgTex, this.homeTex, this.colTex]) {
        if (t) gl.deleteTexture(t);
      }
      for (const f of [...this.flowFb, ...this.stateFb]) gl.deleteFramebuffer(f);
      for (const p of [this.pFlow, this.pSim, this.pPart, this.pImg]) {
        if (p) gl.deleteProgram(p.p);
      }
    }
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

/**
 * Reusable interactive WebGL2 liquid sculpture backdrop synced to CampusOS ThemeContext.
 * Listens for pointer events on its parent container (or window) so interactive liquid
 * physics work smoothly behind foreground text, buttons, and forms.
 */
export function LiquidSculptureBackdrop({
  className = '',
  opacity = 0.62,
  backdropText = '',
  interactive = true,
}) {
  const { theme, palette } = useTheme();
  const wrapRef = React.useRef(null);
  const stageRef = React.useRef(null);
  const imgRef = React.useRef(null);
  const engineRef = React.useRef(null);
  const aspectRef = React.useRef(1983 / 793);
  const [glOn, setGlOn] = React.useState(false);

  const palBg = PALETTE_BACKGROUNDS[palette] || PALETTE_BACKGROUNDS.ocean;
  const background = theme === 'dark' ? palBg.dark : palBg.light;
  const bgRgb = React.useMemo(() => hexToRgb(background, [0.04, 0.07, 0.09]), [background]);
  const activeSrc = theme === 'dark' ? SCULPTURE_ASSETS.darkSrc : SCULPTURE_ASSETS.src;

  const relayout = React.useCallback(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const w = Math.max(1, wrap.clientWidth);
    const h = Math.max(1, wrap.clientHeight);
    const rw = w < 640 ? w * 1.7 : w * 1.08;
    const rh = rw / aspectRef.current;
    const rect = {
      x: (w - rw) / 2,
      y: (h - rh) / 2,
      w: rw,
      h: rh,
    };
    const img = imgRef.current;
    if (img) {
      img.style.left = `${rect.x}px`;
      img.style.top = `${rect.y}px`;
      img.style.width = `${rect.w}px`;
      img.style.height = `${rect.h}px`;
    }
    engineRef.current?.resize(w, h, rect);
  }, []);

  React.useEffect(() => {
    const wrap = wrapRef.current;
    const stage = stageRef.current;
    if (!wrap || !stage) return undefined;

    const canvas = document.createElement('canvas');
    canvas.className = 'absolute inset-0 block h-full w-full transition-opacity duration-500';
    canvas.style.opacity = '0';
    stage.appendChild(canvas);

    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    let engine = null;
    const onFail = () => {
      setGlOn(false);
    };

    try {
      engine = new LiquidEngine(
        canvas,
        {
          interactive,
          strength: 1.0,
          radius: 230,
          density: 0.9,
          dotSize: 1.0,
          spread: 1.0,
          turbulence: 1.0,
          liquid: 1.0,
          streaks: true,
          restStyle: 'image',
          returnSpeed: 1.0,
          ambient: true,
          ambientIntensity: 0.35,
          speed: 0.9,
          intro: false,
          reducedMotion: Boolean(mq?.matches),
          bg: bgRgb,
          imgBg: null,
        },
        onFail,
      );
      engineRef.current = engine;
    } catch {
      onFail();
    }

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(relayout) : null;
    ro?.observe(wrap);

    const onMove = (e) => {
      if (!engineRef.current) return;
      const b = wrap.getBoundingClientRect();
      const x = e.clientX - b.left;
      const y = e.clientY - b.top;
      if (x < 0 || y < 0 || x > b.width || y > b.height) {
        engineRef.current.pointer('leave', x, y, e.pointerType === 'touch');
        return;
      }
      engineRef.current.pointer('move', x, y, e.pointerType === 'touch');
    };
    const onDown = (e) => {
      if (!engineRef.current) return;
      const b = wrap.getBoundingClientRect();
      engineRef.current.pointer('down', e.clientX - b.left, e.clientY - b.top, e.pointerType === 'touch');
    };
    const onLeave = () => {
      engineRef.current?.pointer('leave', -9999, -9999, false);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
    window.addEventListener('pointerleave', onLeave, { passive: true });

    return () => {
      ro?.disconnect();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerleave', onLeave);
      engine?.destroy();
      engineRef.current = null;
      canvas.remove();
    };
    // Intentionally initialize WebGL2 engine once
  }, [relayout]);

  React.useEffect(() => {
    const engine = engineRef.current;
    const canvas = stageRef.current?.querySelector('canvas');
    let cancelled = false;
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.decoding = 'async';
    image.onload = () => {
      if (cancelled) return;
      aspectRef.current = image.naturalWidth / image.naturalHeight || aspectRef.current;
      relayout();
      if (engine) {
        try {
          engine.onFirstFrame = () => {
            if (cancelled) return;
            setGlOn(true);
            if (canvas) canvas.style.opacity = '1';
          };
          engine.setImage(image);
          relayout();
        } catch {
          setGlOn(false);
        }
      }
    };
    image.src = activeSrc;
    return () => {
      cancelled = true;
      image.onload = null;
    };
  }, [activeSrc, relayout]);

  React.useEffect(() => {
    engineRef.current?.setOptions({ bg: bgRgb, interactive });
  }, [bgRgb, interactive]);

  return (
    <div
      ref={wrapRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-hidden select-none ${className}`}
      style={{ opacity }}
    >
      {backdropText ? (
        <div
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap font-semibold tracking-[-0.06em]"
          style={{
            fontSize: 'clamp(72px, 16vw, 240px)',
            lineHeight: 0.85,
            color: 'color-mix(in srgb, var(--cb-text) 6%, transparent)',
          }}
        >
          {backdropText}
        </div>
      ) : null}
      <div ref={stageRef} className="absolute inset-0">
        <img
          ref={imgRef}
          src={activeSrc}
          alt=""
          crossOrigin="anonymous"
          draggable={false}
          className="absolute max-w-none transition-opacity duration-500"
          style={{
            opacity: glOn ? 0 : 1,
            filter: theme === 'dark' ? 'contrast(1.08) brightness(0.9)' : 'contrast(1.02)',
          }}
        />
      </div>
    </div>
  );
}

/**
 * Compact palette-synced ThemeToggle button for Landing & Login pages.
 */
export function ThemeToggleButton({ className = '' }) {
  const { theme, toggleTheme } = useTheme();
  return (
    <button
      type="button"
      onClick={(e) => toggleTheme(e.currentTarget)}
      aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
      title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
      className={`inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[var(--cb-line-2)] bg-[var(--cb-glass-2)] text-[var(--cb-text)] backdrop-blur-md transition-colors hover:bg-[var(--cb-glass-3)] ${className}`}
    >
      {theme === 'dark' ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
    </button>
  );
}

const HERO_CSS = `
.sh-root{position:relative;width:100%;height:var(--sh-h);overflow:hidden;isolation:isolate;container-type:size;transition:background-color .6s ease,color .6s ease;
  background:var(--sh-bg);color:var(--sh-fg);font-family:var(--sh-body);-webkit-font-smoothing:antialiased;
  touch-action:pan-y;display:flex;flex-direction:column;box-sizing:border-box}
.sh-root *,.sh-root *::before,.sh-root *::after{box-sizing:border-box}
.sh-stage{position:absolute;inset:0;z-index:0;pointer-events:none}
.sh-canvas{position:absolute;inset:0;width:100%;height:100%;display:block;opacity:0;transition:opacity .5s ease}
.sh-fallback{position:absolute;display:block;max-width:none;user-select:none;-webkit-user-drag:none;transition:opacity .5s ease}
.sh-root[data-gl="on"] .sh-canvas{opacity:1}
.sh-root[data-gl="on"] .sh-fallback{opacity:0}
.sh-root[data-swap="1"] .sh-canvas{opacity:0;transition-duration:.25s}
.sh-root[data-swap="1"] .sh-fallback{opacity:0;transition-duration:.25s}
.sh-backdrop{position:absolute;left:50%;z-index:0;transform:translate(-50%,-50%);white-space:nowrap;pointer-events:none;user-select:none;
  font-family:var(--sh-head);font-weight:600;letter-spacing:-.06em;line-height:.8;color:color-mix(in srgb,var(--sh-fg) 5%,transparent)}
.sh-nav{position:relative;z-index:2;display:flex;align-items:center;justify-content:space-between;gap:24px;
  padding:26px clamp(20px,3.2cqw,48px) 0}
.sh-brand{font-family:var(--sh-head);font-weight:600;font-size:17px;letter-spacing:-.02em;color:inherit;text-decoration:none}
.sh-links{display:flex;align-items:center;gap:clamp(18px,2.4cqw,36px);list-style:none;margin:0;padding:0}
.sh-link{color:inherit;text-decoration:none;font-size:13.5px;letter-spacing:-.005em;opacity:.72;transition:opacity .2s}
.sh-link:hover{opacity:1}
.sh-theme{display:inline-grid;place-items:center;width:34px;height:34px;padding:0;border-radius:50%;cursor:pointer;color:inherit;background:transparent;
  border:1px solid color-mix(in srgb,var(--sh-fg) 22%,transparent);transition:background .25s,color .25s}
.sh-theme:hover{background:var(--sh-fg);color:var(--sh-bg)}
.sh-theme:focus-visible{outline:2px solid var(--sh-fg);outline-offset:4px}
.sh-navcta{color:inherit;text-decoration:none;font-size:13.5px;padding:8px 14px;border:1px solid color-mix(in srgb,var(--sh-fg) 22%,transparent);
  border-radius:999px;transition:background .25s,color .25s;white-space:nowrap}
.sh-navcta:hover{background:var(--sh-fg);color:var(--sh-bg)}
.sh-hint{position:absolute;z-index:1;transform:translate(-50%,0);display:flex;align-items:center;gap:10px;white-space:nowrap;
  font-size:11px;letter-spacing:.14em;text-transform:uppercase;opacity:.5;pointer-events:none;transition:opacity .8s ease}
.sh-hint::before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor;animation:sh-pulse 2.4s ease-in-out infinite}
.sh-root[data-touched="1"] .sh-hint{opacity:0}
@keyframes sh-pulse{0%,100%{transform:scale(.6);opacity:.45}50%{transform:scale(1);opacity:1}}
.sh-spacer{flex:1 1 auto;min-height:0}
.sh-content{position:relative;z-index:2;display:grid;grid-template-columns:minmax(0,1.7fr) minmax(0,1fr);align-items:end;
  gap:clamp(24px,4cqw,72px);padding:0 clamp(20px,3.2cqw,48px) clamp(28px,3.4cqw,52px)}
.sh-eyebrow{font-size:12px;letter-spacing:.12em;text-transform:uppercase;opacity:.62;margin:0 0 clamp(14px,1.6cqw,22px);
  display:flex;align-items:center;gap:12px}
.sh-eyebrow::before{content:"";width:28px;height:1px;background:currentColor;opacity:.7}
.sh-h1{font-family:var(--sh-head);font-weight:500;font-size:clamp(40px,min(6.2cqw,11cqh),116px);line-height:.94;letter-spacing:-.045em;margin:0;
  text-wrap:balance}
.sh-h1 .sh-line{display:block}
.sh-accent{font-family:var(--sh-accent);font-style:italic;font-weight:400;letter-spacing:-.02em;color:var(--sh-acc)}
.sh-aside{max-width:410px;justify-self:end;padding-bottom:.5em}
.sh-body{font-size:clamp(15px,1.1cqw,17px);line-height:1.5;letter-spacing:-.01em;margin:0 0 26px;opacity:.78;text-wrap:pretty}
.sh-ctas{display:flex;flex-wrap:wrap;align-items:center;gap:22px}
.sh-btn{display:inline-flex;align-items:center;gap:10px;height:46px;padding:0 22px;border-radius:999px;background:var(--sh-fg);
  color:var(--sh-bg);text-decoration:none;font-size:14.5px;font-weight:500;letter-spacing:-.01em;transition:transform .3s cubic-bezier(.2,.7,.2,1),opacity .2s;white-space:nowrap}
.sh-btn:hover{transform:translateY(-1px)}
.sh-btn svg,.sh-txt svg{transition:transform .3s cubic-bezier(.2,.7,.2,1)}
.sh-btn:hover svg,.sh-txt:hover svg{transform:translateX(3px)}
.sh-txt{display:inline-flex;align-items:center;gap:8px;color:inherit;text-decoration:none;font-size:14.5px;font-weight:500;
  letter-spacing:-.01em;padding:4px 0;border-bottom:1px solid color-mix(in srgb,var(--sh-fg) 30%,transparent);white-space:nowrap}
.sh-root a:focus-visible{outline:2px solid var(--sh-fg);outline-offset:4px}
@container (max-width:1023px){
  .sh-content{grid-template-columns:1fr;gap:28px}
  .sh-aside{justify-self:start;max-width:520px;padding-bottom:0}
  .sh-h1{font-size:clamp(38px,min(9cqw,8.6cqh),90px)}
}
.sh-menu-btn{place-items:center;width:34px;height:34px;padding:0;border-radius:50%;cursor:pointer;color:inherit;background:transparent;
  border:1px solid color-mix(in srgb,var(--sh-fg) 22%,transparent);transition:background .25s,color .25s}
.sh-menu-btn:hover{background:var(--sh-fg);color:var(--sh-bg)}
.sh-mobile-drawer{position:relative;z-index:3;margin:10px clamp(20px,3.2cqw,48px) 0;border-radius:20px;padding:12px;
  background:color-mix(in srgb,var(--sh-bg) 92%,transparent);backdrop-filter:blur(18px);border:1px solid color-mix(in srgb,var(--sh-fg) 16%,transparent);
  display:flex;flex-direction:column;gap:4px}
.sh-mobile-drawer a{color:inherit;text-decoration:none;font-size:14px;font-weight:500;padding:10px 12px;border-radius:12px}
.sh-mobile-drawer a:hover{background:color-mix(in srgb,var(--sh-fg) 8%,transparent)}
@container (max-width:767px){
  .sh-links li:not(.sh-keep){display:none}
}
@container (max-width:639px){
  .sh-nav{padding-top:20px}
  .sh-h1{font-size:clamp(34px,min(11.5cqw,7cqh),56px);line-height:.95}
  .sh-body{font-size:15px;margin-bottom:20px}
  .sh-eyebrow{font-size:11px}
  .sh-ctas{gap:18px}
  .sh-btn{height:48px}
  .sh-content{padding-bottom:36px}
}
@media (prefers-reduced-motion:reduce){
  .sh-hint::before{animation:none}
  .sh-canvas,.sh-fallback,.sh-btn,.sh-btn svg,.sh-txt svg{transition:none}
}
`;

let heroFontsInjected = false;
function injectHeroFonts() {
  if (heroFontsInjected || typeof document === 'undefined') return;
  heroFontsInjected = true;
  const id = 'sh-fonts';
  if (document.getElementById(id)) return;
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href =
    'https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Instrument+Serif:ital@0;1&display=swap';
  document.head.appendChild(link);
}

function computeHeroRect(w, h, aspect, band, p) {
  const bandH = Math.max(80, band.bottom - band.top);
  let rw;
  let maxH;
  if (w >= 1024) {
    rw = w * 1.02 * p.scale;
    maxH = bandH * 1.1 * p.scale;
  } else if (w >= 640) {
    rw = w * 1.3 * p.scale;
    maxH = bandH * 1.15 * p.scale;
  } else if (aspect < 1.3) {
    rw = w * 1.0 * p.mobileScale;
    maxH = bandH * 1.0 * p.mobileScale;
  } else {
    rw = w * 1.9 * p.mobileScale;
    maxH = bandH * 1.2 * p.mobileScale;
  }
  if (rw / aspect > maxH) rw = maxH * aspect;
  const rh = rw / aspect;
  const cx = w * (0.5 + p.x / 100);
  const cy = (band.top + band.bottom) / 2 + h * (p.y / 100);
  return { x: cx - rw / 2, y: cy - rh / 2, w: rw, h: rh };
}

function renderHeroHeadline(text, accent) {
  const lines = String(text || '').split('\n');
  return lines.map((line, li) => {
    let content = line;
    const a = accent && accent.trim();
    if (a) {
      const idx = line.indexOf(a);
      if (idx >= 0) {
        content = (
          <>
            {line.slice(0, idx)}
            <span className="sh-accent">{a}</span>
            {line.slice(idx + a.length)}
          </>
        );
      }
    }
    return (
      <span className="sh-line" key={li}>
        {content}
      </span>
    );
  });
}

function SmartLink({ href, className, children, onClick }) {
  if (typeof href === 'string' && href.startsWith('/')) {
    return (
      <Link to={href} className={className} onClick={onClick}>
        {children}
      </Link>
    );
  }
  return (
    <a href={href} className={className} onClick={onClick}>
      {children}
    </a>
  );
}

/**
 * Full-screen Liquid Sculpture Hero matching the original 21st.dev layout exactly,
 * synced with CampusOS ThemeContext palettes (Ocean, Sage, Pastel, Mono + Light/Dark).
 */
export function SculptureHero({
  brand = 'CampusOS®',
  navLinks = [
    { label: 'Features', href: '#features' },
    { label: 'How it works', href: '#how-it-works' },
    { label: 'Privacy', href: '#privacy' },
    { label: 'FAQ', href: '#faq' },
  ],
  navCta = { label: 'Log in', href: '/login' },
  eyebrow = 'AI Student Productivity Platform',
  headline = 'One intelligent platform\nfor your student life',
  headlineAccent = 'student life',
  body = 'Manage assignments, exams, attendance thresholds, and daily study sessions — then turn your own PDF lecture notes into cited AI answers, quizzes, summaries, and flashcards.',
  primaryCta = { label: 'Get started', href: '/signup' },
  secondaryCta = { label: 'Log in', href: '/login' },
  hint = 'Move across the form',
  hintTouch = 'Touch the form',
  backdropText = 'CampusOS',
  height = '100svh',
  sculptureScale = 1,
  mobileSculptureScale = 1,
  sculptureX = 0,
  sculptureY = 0,
  interactive = true,
  className = '',
  style,
}) {
  const { theme, palette, toggleTheme } = useTheme();
  const rootRef = React.useRef(null);
  const stageRef = React.useRef(null);
  const imgRef = React.useRef(null);
  const hintRef = React.useRef(null);
  const navRef = React.useRef(null);
  const contentRef = React.useRef(null);
  const backdropRef = React.useRef(null);
  const engineRef = React.useRef(null);
  const aspectRef = React.useRef(1983 / 793);
  const [isTouch, setIsTouch] = React.useState(false);
  const [isMobile, setIsMobile] = React.useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const mobileRef = React.useRef(false);

  React.useEffect(() => {
    if (!mobileMenuOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const layoutRef = React.useRef({
    scale: sculptureScale,
    mobileScale: mobileSculptureScale,
    x: sculptureX,
    y: sculptureY,
  });
  layoutRef.current = {
    scale: clamp(sculptureScale, 0.3, 3),
    mobileScale: clamp(mobileSculptureScale, 0.3, 3),
    x: sculptureX,
    y: sculptureY,
  };

  const palBg = PALETTE_BACKGROUNDS[palette] || PALETTE_BACKGROUNDS.ocean;
  const background = theme === 'dark' ? palBg.dark : palBg.light;
  const bgRgb = React.useMemo(() => hexToRgb(background, [0.04, 0.07, 0.09]), [background]);
  const fg = theme === 'dark' ? '#F1EFEA' : '#14202a';
  const activeSrc =
    (isMobile && theme === 'dark' && SCULPTURE_ASSETS.mobileDarkSrc) ||
    (isMobile && theme === 'light' && SCULPTURE_ASSETS.mobileSrc) ||
    (theme === 'dark' && SCULPTURE_ASSETS.darkSrc) ||
    SCULPTURE_ASSETS.src;

  React.useEffect(() => {
    injectHeroFonts();
  }, []);

  const relayout = React.useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    const w = root.clientWidth;
    const h = root.clientHeight;
    const mob = w < 640;
    if (mob !== mobileRef.current) {
      mobileRef.current = mob;
      setIsMobile(mob);
    }
    const nav = navRef.current;
    const content = contentRef.current;
    const band = {
      top: nav ? nav.offsetTop + nav.offsetHeight + 8 : 16,
      bottom: content ? content.offsetTop - 8 : h,
    };
    if (mob && aspectRef.current < 1.3 && content) band.bottom += content.offsetHeight * 0.3;
    const rect = computeHeroRect(w, h, aspectRef.current, band, layoutRef.current);
    const bd = backdropRef.current;
    if (bd) {
      const chars = Math.max(1, (bd.textContent || '').length);
      bd.style.fontSize = `${Math.min((band.bottom - band.top) * 0.95, (w * 0.92) / (chars * 0.56))}px`;
      bd.style.top = `${(band.top + band.bottom) / 2}px`;
    }
    const img = imgRef.current;
    if (img) {
      img.style.left = `${rect.x}px`;
      img.style.top = `${rect.y}px`;
      img.style.width = `${rect.w}px`;
      img.style.height = `${rect.h}px`;
    }
    const hintEl = hintRef.current;
    if (hintEl) {
      hintEl.style.display = mob && aspectRef.current < 1.3 ? 'none' : '';
      hintEl.style.left = `${clamp(rect.x + rect.w / 2, 80, Math.max(80, w - 80))}px`;
      hintEl.style.top = `${Math.min(rect.y + rect.h * 0.95, band.bottom - 20)}px`;
    }
    engineRef.current?.resize(w, h, rect);
  }, []);

  React.useEffect(() => {
    const root = rootRef.current;
    const stage = stageRef.current;
    if (!root || !stage) return undefined;

    const canvas = document.createElement('canvas');
    canvas.className = 'sh-canvas';
    stage.appendChild(canvas);

    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const coarse = window.matchMedia?.('(hover: none), (pointer: coarse)');
    setIsTouch(Boolean(coarse?.matches));

    let engine = null;
    const fail = () => {
      root.dataset.gl = 'off';
    };

    try {
      engine = new LiquidEngine(
        canvas,
        {
          interactive,
          strength: 1,
          radius: 220,
          density: 1,
          dotSize: 1,
          spread: 1,
          turbulence: 1,
          liquid: 1,
          streaks: true,
          restStyle: 'image',
          returnSpeed: 1,
          ambient: false,
          ambientIntensity: 1,
          speed: 1,
          intro: false,
          reducedMotion: Boolean(mq?.matches),
          bg: bgRgb,
          imgBg: null,
        },
        fail,
      );
      engineRef.current = engine;
    } catch {
      fail();
    }

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => relayout()) : null;
    ro?.observe(root);
    if (navRef.current) ro?.observe(navRef.current);
    if (contentRef.current) ro?.observe(contentRef.current);

    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver((entries) => {
            for (const entry of entries) {
              engine?.setVisible(entry.isIntersecting && !document.hidden);
            }
          })
        : null;
    io?.observe(root);

    const onVis = () => engine?.setVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVis);

    const pos = (e) => {
      const b = root.getBoundingClientRect();
      return [e.clientX - b.left, e.clientY - b.top];
    };
    let touched = false;
    const markTouched = () => {
      if (!touched) {
        touched = true;
        root.dataset.touched = '1';
      }
    };
    const onMove = (e) => {
      const [x, y] = pos(e);
      const touch = e.pointerType === 'touch';
      if (touch && e.buttons === 0 && e.pressure === 0) return;
      engine?.pointer('move', x, y, touch);
      markTouched();
    };
    const onDown = (e) => {
      const [x, y] = pos(e);
      engine?.pointer('down', x, y, e.pointerType === 'touch');
      markTouched();
    };
    const onUp = (e) => {
      const [x, y] = pos(e);
      engine?.pointer('up', x, y, e.pointerType === 'touch');
    };
    const onLeave = (e) => {
      const [x, y] = pos(e);
      engine?.pointer('leave', x, y, e.pointerType === 'touch');
    };

    root.addEventListener('pointermove', onMove, { passive: true });
    root.addEventListener('pointerdown', onDown, { passive: true });
    root.addEventListener('pointerup', onUp, { passive: true });
    root.addEventListener('pointercancel', onUp, { passive: true });
    root.addEventListener('pointerleave', onLeave, { passive: true });

    return () => {
      ro?.disconnect();
      io?.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      root.removeEventListener('pointermove', onMove);
      root.removeEventListener('pointerdown', onDown);
      root.removeEventListener('pointerup', onUp);
      root.removeEventListener('pointercancel', onUp);
      root.removeEventListener('pointerleave', onLeave);
      engine?.destroy();
      engineRef.current = null;
      canvas.remove();
      delete root.dataset.gl;
    };
  }, [relayout]);

  React.useEffect(() => {
    const root = rootRef.current;
    const engine = engineRef.current;
    if (!root) return undefined;
    let cancelled = false;
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.decoding = 'async';
    const swapping = root.dataset.gl === 'on';
    if (swapping) root.dataset.swap = '1';
    image.onload = () => {
      if (cancelled) return;
      aspectRef.current = image.naturalWidth / image.naturalHeight || aspectRef.current;
      relayout();
      if (engine && root.dataset.gl !== 'off') {
        try {
          engine.onFirstFrame = () => {
            if (cancelled) return;
            root.dataset.gl = 'on';
            delete root.dataset.swap;
          };
          engine.setImage(image);
          relayout();
        } catch {
          root.dataset.gl = 'off';
        }
      } else {
        delete root.dataset.swap;
      }
    };
    image.onerror = () => {
      delete root.dataset.swap;
    };
    const t = window.setTimeout(() => {
      image.src = activeSrc;
    }, swapping ? 260 : 0);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
      image.onload = null;
      image.onerror = null;
    };
  }, [activeSrc, relayout]);

  React.useEffect(() => {
    engineRef.current?.setOptions({ bg: bgRgb, interactive });
  }, [bgRgb, interactive]);

  const vars = {
    '--sh-bg': background,
    '--sh-fg': fg,
    '--sh-acc': fg,
    '--sh-head': "'Geist', 'Urbanist', 'Helvetica Neue', Arial, sans-serif",
    '--sh-accent': "'Instrument Serif', 'Times New Roman', serif",
    '--sh-body': "'Geist', 'Urbanist', 'Helvetica Neue', Arial, sans-serif",
    '--sh-h': height,
  };

  const hintText = isTouch ? hintTouch : hint;

  return (
    <section ref={rootRef} className={`sh-root ${className}`} style={{ ...vars, ...style }}>
      <style>{HERO_CSS}</style>
      {backdropText ? (
        <div ref={backdropRef} className="sh-backdrop" aria-hidden="true">
          {backdropText}
        </div>
      ) : null}
      <div ref={stageRef} className="sh-stage" aria-hidden="true">
        <img
          ref={imgRef}
          className="sh-fallback"
          src={activeSrc}
          alt=""
          crossOrigin="anonymous"
          draggable={false}
        />
      </div>

      <header role="banner" ref={navRef} className="sh-nav">
        <SmartLink className="sh-brand" href="/">
          {brand}
        </SmartLink>
        <nav aria-label="Primary navigation">
          <ul className="sh-links">
            {navLinks.map((l) => (
              <li key={l.label}>
                <SmartLink className="sh-link" href={l.href}>
                  {l.label}
                </SmartLink>
              </li>
            ))}
            <li className="sh-keep">
              <button
                type="button"
                className="sh-theme"
                aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                onClick={(e) => toggleTheme(e.currentTarget)}
              >
                {theme === 'dark' ? (
                  <Sun size={15} aria-hidden="true" />
                ) : (
                  <Moon size={15} aria-hidden="true" />
                )}
              </button>
            </li>
            {navCta && navCta.label ? (
              <li className="sh-keep">
                <SmartLink className="sh-navcta" href={navCta.href}>
                  {navCta.label}
                </SmartLink>
              </li>
            ) : null}
            <li className="sh-keep md:hidden">
              <button
                type="button"
                className="sh-menu-btn inline-grid md:hidden"
                aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                aria-expanded={mobileMenuOpen}
                aria-controls="sh-mobile-nav-menu"
                onClick={() => setMobileMenuOpen((open) => !open)}
              >
                {mobileMenuOpen ? (
                  <X size={15} aria-hidden="true" />
                ) : (
                  <Menu size={15} aria-hidden="true" />
                )}
              </button>
            </li>
          </ul>
        </nav>
      </header>

      {mobileMenuOpen ? (
        <nav id="sh-mobile-nav-menu" aria-label="Mobile navigation" className="sh-mobile-drawer">
          {navLinks.map((l) => (
            <SmartLink key={l.label} href={l.href} onClick={() => setMobileMenuOpen(false)}>
              {l.label}
            </SmartLink>
          ))}
          {primaryCta && primaryCta.label ? (
            <SmartLink href={primaryCta.href} onClick={() => setMobileMenuOpen(false)}>
              {primaryCta.label}
            </SmartLink>
          ) : null}
          {navCta && navCta.label ? (
            <SmartLink href={navCta.href} onClick={() => setMobileMenuOpen(false)}>
              {navCta.label}
            </SmartLink>
          ) : null}
        </nav>
      ) : null}

      {interactive && hintText ? (
        <div ref={hintRef} className="sh-hint" aria-hidden="true">
          {hintText}
        </div>
      ) : null}

      <div className="sh-spacer" />

      <div ref={contentRef} className="sh-content">
        <div>
          {eyebrow ? <p className="sh-eyebrow">{eyebrow}</p> : null}
          <h1 className="sh-h1">{renderHeroHeadline(headline, headlineAccent)}</h1>
        </div>
        <div className="sh-aside">
          {body ? <p className="sh-body">{body}</p> : null}
          <div className="sh-ctas">
            {primaryCta && primaryCta.label ? (
              <SmartLink className="sh-btn" href={primaryCta.href}>
                {primaryCta.label}
                <ArrowRight size={15} aria-hidden="true" />
              </SmartLink>
            ) : null}
            {secondaryCta && secondaryCta.label ? (
              <SmartLink className="sh-txt" href={secondaryCta.href}>
                {secondaryCta.label}
                <ArrowRight size={15} aria-hidden="true" />
              </SmartLink>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}

export default LiquidSculptureBackdrop;
