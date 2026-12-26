/**
 * The trail view (BW-2, BW-3): dark relief with the route in warm light, in plain WebGL 2 (no
 * three.js). Loaded by mount.ts only when a trail scrolls into view; this file's name is its chunk's,
 * which `npm run size` holds to its own budget. It draws a frame only while something changes.
 */
import { buildModel, cameraMatrix, drawing, REACH, type Trail } from './model';
import { decodeRelief } from './terrain';

export interface TrailView {
  /** Turns the relief by an angle in radians: at once (a drag), or gliding there (a button). */
  turn(angle: number, glide: boolean): void;
  dispose(): void;
}

export interface Options {
  name: string;
  stretch: number;
  /** Reduced motion: the finished trail, with no drawing and no glides. */
  still: boolean;
  onFirstFrame(): void;
  /** The route has finished drawing. */
  onDone(): void;
  /** The graphics context was lost: the still takes over. */
  onLost(): void;
}

const GROUND_VERTEX = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec2 near;
uniform mat4 camera;
out vec3 n;
out vec2 close;
out float height;
void main() {
  n = normal;
  close = near;
  height = position.y;
  gl_Position = camera * vec4(position, 1.0);
}`;

const GROUND_FRAGMENT = `#version 300 es
precision highp float;
in vec3 n;
in vec2 close;
in float height;
uniform float head;
uniform float rest;
uniform vec2 heights;
out vec4 colour;
const vec3 NIGHT = vec3(0.020, 0.027, 0.059);
void main() {
  float shown = 1.0 - smoothstep(${(REACH / 2).toFixed(1)}, ${(REACH * 0.97).toFixed(1)}, close.x);
  if (shown <= 0.0) discard;
  vec3 m = normalize(n);
  float moon = max(dot(m, normalize(vec3(-0.75, 0.55, -0.35))), 0.0);
  float sky = 0.5 + 0.5 * m.y;
  float high = clamp((height - heights.x) / (heights.y - heights.x), 0.0, 1.0);
  vec3 c = vec3(0.052, 0.072, 0.130) * sky + mix(vec3(0.14, 0.19, 0.30), vec3(0.34, 0.40, 0.52), high) * moon;
  float lit = close.y <= head ? 1.0 : mix(0.12, 1.0, rest);
  c += vec3(0.42, 0.22, 0.07) * exp(-close.x / 90.0) * lit * (0.35 + 0.65 * sky);
  colour = vec4(mix(NIGHT, c, shown), 1.0);
}`;

// Each piece of route is a rectangle round it on the screen, wide enough for the glow.
const ROUTE_VERTEX = `#version 300 es
layout(location=0) in vec4 a;
layout(location=1) in vec4 b;
uniform mat4 camera;
uniform vec2 size;
uniform float radius;
out vec2 at;
flat out float span;
out float along;
void main() {
  vec4 p = camera * vec4(a.xyz, 1.0);
  vec4 q = camera * vec4(b.xyz, 1.0);
  vec2 d = (q.xy / q.w - p.xy / p.w) * size * 0.5;
  span = length(d);
  vec2 dir = span > 1e-4 ? d / span : vec2(1.0, 0.0);
  float end = float(gl_VertexID & 1);
  float side = float(gl_VertexID >> 1) * 2.0 - 1.0;
  float out_ = end * 2.0 - 1.0;
  at = vec2(end * span + out_ * radius, side * radius);
  along = mix(a.w, b.w, end);
  vec4 o = end > 0.5 ? q : p;
  vec2 shift = (dir * out_ + vec2(-dir.y, dir.x) * side) * radius;
  o.xy += shift / (size * 0.5) * o.w;
  o.z -= 0.0015 * o.w;
  gl_Position = o;
}`;

const ROUTE_FRAGMENT = `#version 300 es
precision highp float;
in vec2 at;
flat in float span;
in float along;
uniform float radius;
uniform float head;
uniform float rest;
uniform float strength;
uniform float total;
uniform float drawing;
out vec4 colour;
void main() {
  float d = length(vec2(at.x - clamp(at.x, 0.0, span), at.y)) / radius;
  if (d >= 1.0) discard;
  float core = 1.0 - smoothstep(0.13, 0.27, d);
  float glow = pow(1.0 - d, 3.0) * 0.5;
  float lit = along <= head ? 1.0 : mix(0.22, 1.0, rest);
  float tip = drawing * exp(-max(head - along, 0.0) / (total * 0.012)) * step(along, head);
  vec3 c = vec3(1.0, 0.74, 0.38) * core + vec3(0.95, 0.50, 0.16) * glow * (1.0 - core);
  c = mix(c, vec3(1.0, 0.96, 0.86) * (core + glow * 1.4), tip * 0.8);
  colour = vec4(c * lit * strength, 1.0);
}`;

function program(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
  const p = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const s = gl.createShader(type);
    if (!s) throw new Error('No shader');
    gl.shaderSource(s, source);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const logs = (gl.getAttachedShaders(p) ?? []).map((s) => gl.getShaderInfoLog(s)).join(' ');
    throw new Error(`Trail shader: ${gl.getProgramInfoLog(p) ?? ''} ${logs}`);
  }
  return { p, at: (name: string) => gl.getUniformLocation(p, name) };
}

async function fetchOk(url: string): Promise<Response> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r;
}

/** Fetches the trail and starts drawing it. Rejects without WebGL 2 or its data. */
export async function createTrailView(canvas: HTMLCanvasElement, o: Options): Promise<TrailView> {
  const context = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'low-power' });
  if (!context) throw new Error('No WebGL 2');
  const gl = context;
  const [relief, trail] = await Promise.all([
    fetchOk(`/trails/${o.name}.bin`).then((r) => r.arrayBuffer()).then(decodeRelief),
    fetchOk(`/trails/${o.name}.json`).then((r) => r.json() as Promise<Trail>),
  ]);
  const model = buildModel(relief, trail, o.stretch);

  const ground = program(gl, GROUND_VERTEX, GROUND_FRAGMENT);
  const line = program(gl, ROUTE_VERTEX, ROUTE_FRAGMENT);
  const buffer = (data: Float32Array | Uint32Array, target: number = gl.ARRAY_BUFFER) => {
    gl.bindBuffer(target, gl.createBuffer());
    gl.bufferData(target, data, gl.STATIC_DRAW);
  };
  const groundShape = gl.createVertexArray();
  gl.bindVertexArray(groundShape);
  for (const [i, data, size] of [[0, model.positions, 3], [1, model.normals, 3], [2, model.near, 2]] as const) {
    buffer(data);
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, size, gl.FLOAT, false, 0, 0);
  }
  buffer(model.indices, gl.ELEMENT_ARRAY_BUFFER);
  const routeShape = gl.createVertexArray();
  gl.bindVertexArray(routeShape);
  buffer(model.route);
  for (const i of [0, 1]) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16);
    gl.vertexAttribDivisor(i, 1);
  }
  const pieces = model.route.length / 8;
  let [low, high] = [Infinity, -Infinity];
  for (let k = 1; k < model.route.length; k += 4) {
    low = Math.min(low, model.route[k] ?? 0);
    high = Math.max(high, model.route[k] ?? 0);
  }
  gl.clearColor(0.02, 0.027, 0.059, 1);

  let heading = model.heading;
  let goal = heading;
  /** Seconds into the drawing. */
  let t = o.still ? Infinity : 0;
  let finished = false;
  let frame = 0;
  let last = 0;
  let frames = 0;

  const render = (now: number) => {
    frame = 0;
    // Capped only so a tab left mid-drawing doesn't jump: a slow device must still draw in real time.
    const dt = Math.min(1, (now - last) / 1000);
    last = now;
    if (frames > 0) t += dt;
    heading = o.still || Math.abs(goal - heading) < 0.002 ? goal : heading + (goal - heading) * (1 - Math.exp(-dt * 9));
    const { head, rest, done } = drawing(t);

    const ratio = Math.min(2, window.devicePixelRatio);
    const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    const camera = cameraMatrix(model.route, heading, width / height);

    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(ground.p);
    gl.uniformMatrix4fv(ground.at('camera'), false, camera);
    gl.uniform1f(ground.at('head'), head * model.length);
    gl.uniform1f(ground.at('rest'), rest);
    gl.uniform2f(ground.at('heights'), low, Math.max(high, low + 1));
    gl.bindVertexArray(groundShape);
    gl.drawElements(gl.TRIANGLES, model.indices.length, gl.UNSIGNED_INT, 0);

    // The brighter of the two wins, so pieces that overlap at a bend don't add up to a bead.
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MAX);
    gl.depthMask(false);
    gl.useProgram(line.p);
    gl.uniformMatrix4fv(line.at('camera'), false, camera);
    gl.uniform2f(line.at('size'), width, height);
    gl.uniform1f(line.at('radius'), Math.max(5, width * 0.0115));
    gl.uniform1f(line.at('head'), head * model.length);
    gl.uniform1f(line.at('rest'), rest);
    gl.uniform1f(line.at('total'), model.length);
    gl.uniform1f(line.at('drawing'), done ? 0 : 1);
    gl.bindVertexArray(routeShape);
    // Behind a hill the route still shows, dimly; in front of it, in full.
    gl.disable(gl.DEPTH_TEST);
    gl.uniform1f(line.at('strength'), 0.3);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, pieces);
    gl.enable(gl.DEPTH_TEST);
    gl.uniform1f(line.at('strength'), 1);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, pieces);

    canvas.dataset.frames = String(++frames);
    if (frames === 1) o.onFirstFrame();
    if (done && !finished) {
      finished = true;
      o.onDone();
    }
    if (!done || heading !== goal) request();
  };
  /** Asks for one more frame; the clock starts afresh after a rest. */
  function request() {
    if (frame) return;
    frame = requestAnimationFrame(render);
  }
  const wake = () => {
    if (!frame) last = performance.now();
    request();
  };

  const resized = new ResizeObserver(wake);
  resized.observe(canvas);
  canvas.addEventListener('webglcontextlost', () => {
    cancelAnimationFrame(frame);
    o.onLost();
  }, { once: true });
  wake();

  return {
    turn(angle, glide) {
      goal += angle;
      if (!glide) heading += angle;
      wake();
    },
    dispose() {
      cancelAnimationFrame(frame);
      frame = -1;
      resized.disconnect();
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
