// A transparent Three.js layer. Only decoration is rendered here, never a reading or a control.
import {
  WebGLRenderer,
  PerspectiveCamera,
  Scene,
  Points,
  BufferGeometry,
  Float32BufferAttribute,
  ShaderMaterial,
  AdditiveBlending,
  Color,
} from "three";

export function startSky(canvas) {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    antialias: false,
    powerPreference: "low-power",
  });
  if (!gl) throw new Error("No WebGL2");
  const renderer = new WebGLRenderer({ canvas, context: gl, alpha: true });
  const camera = new PerspectiveCamera(46, 1, 0.1, 100);
  camera.position.z = 10;
  const scene = new Scene(),
    geometry = new BufferGeometry();
  const positions = [],
    hues = [],
    phases = [];
  const palette = ["#fff2aa", "#ffb75d", "#98ffeb", "#ff7f61", "#b8c8ff"].map(
    (c) => new Color(c)
  );
  // An inclined belt of brass dust in front of a much deeper star field.
  for (let i = 0; i < 1180; i++) {
    const a = Math.random() * 6.283,
      r = 4 + Math.random() * 1.5;
    if (i < 410)
      positions.push(
        Math.cos(a) * r * 1.6,
        Math.sin(a) * r * 0.46 + Math.cos(a) * 1.7 + Math.random() * 0.26,
        Math.sin(a) * r * 0.68
      );
    else
      positions.push(
        (Math.random() - 0.5) * 37,
        (Math.random() - 0.5) * 15,
        -Math.random() * 11
      );
    const c = palette[i % 5];
    hues.push(c.r, c.g, c.b);
    phases.push(Math.random() * 6.28);
  }
  for (const [name, values, width] of [
    ["position", positions, 3],
    ["pigment", hues, 3],
    ["phase", phases, 1],
  ])
    geometry.setAttribute(name, new Float32BufferAttribute(values, width));
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { clock: { value: 0 }, pixel: { value: 1 } },
    vertexShader: `attribute vec3 pigment;attribute float phase;uniform float clock;uniform float pixel;varying vec4 ink;
      void main(){vec3 p=position;p.y+=sin(clock*.25+phase)*.15;p.x+=cos(clock*.22+phase)*.24;
        vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
        float a=.52+.43*sin(phase*5.+clock*(.62+phase*.12));
        gl_PointSize=clamp((1.4+phase*.88)*pixel*10./(-mv.z),1.,16.);ink=vec4(pigment,a);}`,
    fragmentShader: `varying vec4 ink;void main(){vec2 q=gl_PointCoord-.5;float glow=exp(-dot(q,q)*18.);gl_FragColor=vec4(ink.rgb,ink.a*glow);}`,
  });
  const dust = new Points(geometry, material);
  scene.add(dust);
  let frame = 0,
    last = 0,
    t = 0,
    targetX = 0,
    targetY = 0;
  const container = canvas.parentElement;
  const measure = () => {
    const w = container.clientWidth,
      h = container.clientHeight;
    if (!w || !h) return;
    const scale = Math.min(1.5, devicePixelRatio || 1);
    renderer.setSize(w * scale, h * scale, false);
    material.uniforms.pixel.value = scale;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    dust.position.x = w > 740 ? camera.aspect * 1.85 : 0;
  };
  new ResizeObserver(measure).observe(container);
  container.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    const r = container.getBoundingClientRect();
    targetX = ((e.clientX - r.left) / r.width - 0.5) * 0.58;
    targetY = ((e.clientY - r.top) / r.height - 0.5) * 0.41;
  });
  container.addEventListener("pointerleave", () => {
    targetX = targetY = 0;
  });
  function tick(now) {
    frame = requestAnimationFrame(tick);
    if (now - last < 1000 / 30) return;
    t += Math.min((now - last) / 1000, 0.07);
    last = now;
    material.uniforms.clock.value = t;
    dust.rotation.z = Math.sin(t * 0.13) * 0.07;
    dust.rotation.y = Math.sin(t * 0.09) * 0.1;
    camera.position.x += (targetX - camera.position.x) * 0.07;
    camera.position.y += (targetY - camera.position.y) * 0.07;
    renderer.render(scene, camera);
  }
  function pause() {
    cancelAnimationFrame(frame);
    frame = 0;
  }
  function play() {
    if (!frame && !gl.isContextLost()) {
      measure();
      frame = requestAnimationFrame(tick);
    }
  }
  canvas.addEventListener("webglcontextlost", pause);
  canvas.addEventListener("webglcontextrestored", () => {
    if (!canvas.hidden) play();
  });
  return { play, pause };
}
