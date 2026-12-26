// Shared by Next.js and the bundled Capacitor setup screen.
(() => {
  'use strict';
  if (customElements.get('kalya-hearts')) return;
  // Cubic centerlines in the 852 x 736 design space. Opposite inclinations
  // keep the two crossings separated by more than the combined tube radii.
  const ruby = [
    [274, 207],
    [235, 129],
    [85, 152],
    [85, 234],
    [85, 332],
    [304, 329],
    [348, 408],
    [356, 423],
    [367, 423],
    [372, 403],
    [389, 346],
    [490, 286],
    [473, 196],
    [456, 106],
    [309, 102],
    [286, 206],
    [284, 215],
    [278, 215],
    [274, 207],
  ];
  const pearl = [
    [556, 300],
    [558, 190],
    [418, 154],
    [362, 260],
    [320, 374],
    [491, 430],
    [502, 571],
    [504, 590],
    [521, 596],
    [528, 578],
    [574, 484],
    [759, 455],
    [747, 335],
    [736, 230],
    [612, 194],
    [570, 302],
    [566, 313],
    [556, 312],
    [556, 300],
  ];
  function centerline(points, slope, pivot) {
    const path = [];
    for (let i = 0; i < points.length - 1; i += 3) {
      const [a, b, c, d] = points.slice(i, i + 4);
      const steps = Math.max(12, Math.ceil(Math.hypot(d[0] - a[0], d[1] - a[1]) / 4));
      for (let j = 0; j < steps; j++) {
        const t = j / steps,
          u = 1 - t;
        const [x, y] = a.map(
          (v, k) => u * u * u * v + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k],
        );
        path.push([x - 426, 368 - y, (y - pivot) * slope]);
      }
    }
    return path;
  }
  const tau = 2 * Math.PI;
  const normalize = (v) => {
    const n = Math.hypot(...v);
    return v.map((x) => x / n);
  };
  const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a];
  // A ring of vertices perpendicular to the tangent at each sample.
  // Use the plane normal as a stable binormal so there is no twist at the seam.
  function tube(path, radius, binormal, sides = 36) {
    const vertices = [],
      indices = [];
    const n = path.length;
    path.forEach((p, i) => {
      const tangent = path[(i + 1) % n].map((v, k) => v - path[(i + n - 1) % n][k]);
      const radial = normalize(cross(tangent, binormal));
      for (let j = 0; j < sides; j++) {
        const a = (tau * j) / sides;
        const normal = radial.map((v, k) => v * Math.cos(a) + binormal[k] * Math.sin(a));
        vertices.push(...p.map((v, k) => v + radius * normal[k]), ...normal);
        const a0 = i * sides,
          a1 = ((i + 1) % n) * sides,
          next = (j + 1) % sides;
        indices.push(a0 + j, a1 + j, a0 + next, a0 + next, a1 + j, a1 + next);
      }
    });
    return { vertices, indices };
  }

  function sphere() {
    const vertices = [],
      indices = [];
    for (let i = 0; i <= 16; i++) {
      const lat = (Math.PI * i) / 16;
      for (let j = 0; j < 24; j++) {
        const a = (tau * j) / 24;
        const v = [Math.cos(a) * Math.sin(lat), Math.cos(lat), Math.sin(a) * Math.sin(lat)];
        vertices.push(...v, ...v);
        const k = i * 24 + j,
          l = i * 24 + ((j + 1) % 24);
        if (i < 16) indices.push(k, l, k + 24, l, l + 24, k + 24);
      }
    }
    return { vertices, indices };
  }

  const vertex = `
 attribute vec3 position, normal;
 uniform vec3 angles;
 uniform vec4 placement;
 uniform float mirror, ground;
 varying vec3 N, P;
 void main(){
  vec3 c=cos(angles),s=sin(angles);
  mat3 yaw=mat3(c.y,0.,-s.y, 0.,1.,0., s.y,0.,c.y);
  mat3 pitch=mat3(1.,0.,0., 0.,c.x,s.x, 0.,-s.x,c.x);
  mat3 roll=mat3(c.z,s.z,0., -s.z,c.z,0., 0.,0.,1.);
  mat3 rotation=roll*pitch*yaw;
  P=rotation*position*placement.w+placement.xyz;
  N=rotation*normal;
  vec3 v=P;
  if(mirror>0.){
   v.y=ground-(P.y-ground)*.33;
   v.x+=sin(v.y*.8)*1.7;
  }
  gl_Position=vec4(v.x/426.,v.y/368.,-v.z/650.,1.);
 }
`;

  const fragment = `
 precision highp float;
 varying vec3 N,P;
 uniform float clock,material,mirror;
 float line(float d,float w){
   return 1.-smoothstep(0.,w,abs(d));
 }
 // Softboxes, a warm floor and narrow strips reflected in the curved surface.
 vec3 studio(vec3 r){
   float h=r.y+.16*r.x+.05*sin(clock*.6);
   float window=line(h-.55,.19)+.95*line(h-.29,.08);
   float strip=line(r.x+.23*r.z+.74,.08)*smoothstep(-.6,.8,r.y);
   float edge=line(r.x-.5*r.y-.67,.065);
   float floorLight=line(h+.58,.17)+.72*line(h+.83,.055);
   return vec3(1.,.95,.93)*(window+strip+edge)+vec3(1.,.83,.76)*floorLight;
 }
 void main(){
   if(material==3.){gl_FragColor=vec4(.8,.79,.75,.8);return;}
   vec3 n=normalize(N);
   vec3 eye=normalize(vec3(-P.xy,2500.-P.z));
   float facing=clamp(dot(n,eye),0.,1.);
   vec3 r=reflect(-eye,n);
   vec3 inside=refract(-eye,n,1./1.49);
   vec3 exitNormal=normalize(n+2.*inside*abs(dot(inside,n)));
   vec3 transmitted=refract(inside,-exitNormal,1.49);
   float rim=pow(1.-facing,2.);
   float caustic=line(facing-.47,.105);
   float glow=.5+.5*sin(4.4*transmitted.y+transmitted.x+.004*P.x+clock*.45);
   vec3 base;
   if(material==0.){
    base=mix(vec3(.57,.009,.081),vec3(1.,.20,.33),glow);
    base+=vec3(.21,.15,.14)*caustic;
   }else{
    base=mix(vec3(.69,.44,.36),vec3(.99,.854,.77),glow);
    base+=vec3(.097,.09,.09)*caustic;
   }
   vec3 light=studio(r)*(.58+.4*rim)+studio(transmitted)*.26;
   float gloss=material==0.?1.:.73;
   vec3 color=mix(base,vec3(1.,.985,.965),clamp(light*gloss+rim*.74,0.,1.));
   color+=vec3(.09,.065,.06)*line(r.y-.53,.08);
   color+=vec3(.054,.043,.037)*line(facing-.77,.085);
   color=mix(color,vec3(1.,.985,.97),line(facing-.19,.14)*.92);
   float alpha=.94+.06*rim;
   if(material==2.){
    color=vec3(.89,.68,.59)+light;
    alpha=.18+rim+.66*length(light);
   }
   if(mirror>0.)alpha*=.46*(1.-smoothstep(-240.,60.,P.y));
   alpha=clamp(alpha,0.,1.);
   gl_FragColor=vec4(clamp(color,0.,1.)*alpha,alpha);
 }
`;

  function renderer(gl) {
    const program = gl.createProgram();
    const buffers = [];
    function shader(type, source) {
      const part = gl.createShader(type);
      gl.shaderSource(part, source);
      gl.compileShader(part);
      if (!gl.getShaderParameter(part, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(part));
      gl.attachShader(program, part);
      gl.deleteShader(part);
    }
    shader(gl.VERTEX_SHADER, vertex);
    shader(gl.FRAGMENT_SHADER, fragment);
    gl.bindAttribLocation(program, 0, 'position');
    gl.bindAttribLocation(program, 1, 'normal');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.enable(gl.DEPTH_TEST);
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(1);
    const [angles, placement, material, clock, mirror, ground] = [
      'angles',
      'placement',
      'material',
      'clock',
      'mirror',
      'ground',
    ].map((k) => gl.getUniformLocation(program, k));
    function buffer(target, data) {
      const b = gl.createBuffer();
      buffers.push(b);
      gl.bindBuffer(target, b);
      gl.bufferData(target, data, gl.STATIC_DRAW);
      return b;
    }
    function mesh({ vertices, indices }, kind) {
      const points = buffer(gl.ARRAY_BUFFER, new Float32Array(vertices));
      const faces = buffer(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices));
      return (x, y, z, size) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, points);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
        gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, faces);
        gl.uniform4f(placement, x, y, z, size);
        gl.uniform1f(material, kind);
        gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
      };
    }
    const red = mesh(tube(centerline(ruby, 0.78, 260), 39, normalize([0, 0.78, 1])), 0);
    const lower = centerline(pearl, -0.78, 290);
    const ivory = mesh(tube(lower, 40, normalize([0, -0.78, 1])), 1);
    const gem = mesh(sphere(), 2);
    const orbitPath = Array.from({ length: 256 }, (_, i) => {
      const a = (tau * i) / 256;
      return [385 * Math.cos(a), 45 + 137 * Math.cos(a) + 78 * Math.sin(a), 340 * Math.sin(a)];
    });
    const orbit = mesh(tube(orbitPath, 1.05, normalize([-137 / 385, 1, -78 / 340]), 6), 3);
    const beads = [
      [292, 266, 50, 17],
      [-303, -82, 62, 20],
      [-151, -169, 132, 24],
      [325, -176, -40, 9],
    ];
    return {
      draw(t, x, y) {
        gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.uniform1f(clock, t);
        const scale = 0.995 + 0.007 * Math.sin(t);
        const lift = 8 * Math.sin(t * 1.02);
        const pitch = 0.12 * Math.sin(0.51 * t + 0.4) + y;
        const yaw = 0.245 * Math.sin(0.51 * t) + x;
        const roll = 0.036 * Math.sin(0.83 * t);
        gl.uniform3f(angles, pitch, yaw, roll);
        // Second row of the same rotation used by the vertex shader.
        const a = Math.sin(roll) * Math.cos(yaw) + Math.cos(roll) * Math.sin(pitch) * Math.sin(yaw);
        const b = Math.cos(roll) * Math.cos(pitch);
        const c = Math.sin(roll) * Math.sin(yaw) - Math.cos(roll) * Math.sin(pitch) * Math.cos(yaw);
        let bottom = 0;
        for (const p of lower) bottom = Math.min(bottom, a * p[0] + b * p[1] + c * p[2]);
        gl.uniform1f(ground, (bottom - 41) * scale + lift);
        gl.uniform1f(mirror, 1);
        red(0, lift, 0, scale);
        ivory(0, lift, 0, scale);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.uniform1f(mirror, 0);
        red(0, lift, 0, scale);
        ivory(0, lift, 0, scale);
        gl.uniform3f(angles, 0.055 * Math.sin(t * 0.6), 0.06 * Math.sin(t * 0.54), 0.02 * Math.cos(t * 0.7));
        orbit(0, 0, 0, 1);
        beads.forEach(([bx, by, bz, radius], i) => {
          gem(bx + 12 * Math.sin(t * 0.7 + i), by + 10 * Math.cos(t + i), bz, radius);
        });
      },
      dispose() {
        buffers.forEach((b) => gl.deleteBuffer(b));
        gl.deleteProgram(program);
      },
    };
  }

  class KalyaHearts extends HTMLElement {
    connectedCallback() {
      const canvas = document.createElement('canvas');
      canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:pan-y';
      this.replaceChildren(canvas);
      const gl = canvas.getContext('webgl', {
        alpha: true,
        antialias: true,
        premultipliedAlpha: true,
        powerPreference: 'low-power',
      });
      if (!gl) return;
      const motion = matchMedia('(prefers-reduced-motion: reduce)');
      let scene,
        frame = 0,
        visible = false,
        last = 0,
        elapsed = 0;
      let x = 0,
        y = 0,
        tx = 0,
        ty = 0,
        drag = null;
      const render = (now) => {
        frame = 0;
        if (!scene || !visible || document.hidden) {
          last = 0;
          return;
        }
        const dt = last ? Math.min(0.06, (now - last) / 1000) : 0;
        last = now;
        if (!motion.matches) elapsed += dt;
        const ease = motion.matches ? 1 : 1 - Math.exp(-dt * (drag ? 16 : 6));
        x += (tx - x) * ease;
        y += (ty - y) * ease;
        scene.draw(elapsed, x, y);
        if (!this.hasAttribute('ready')) this.setAttribute('ready', '');
        this.style.setProperty('--sway', Math.sin(elapsed * 1.02) * 6 + 'px');
        if (!motion.matches) frame = requestAnimationFrame(render);
      };
      const sync = () => {
        cancelAnimationFrame(frame);
        last = 0;
        if (motion.matches) {
          elapsed = 0;
          x = y = tx = ty = 0;
        }
        frame = requestAnimationFrame(render);
      };
      const resize = new ResizeObserver(() => {
        const dpr = Math.min(Math.max(1.4, devicePixelRatio), 2, 1280 / Math.max(this.clientWidth, 1));
        canvas.width = Math.max(1, Math.round(this.clientWidth * dpr));
        canvas.height = Math.max(1, Math.round(this.clientHeight * dpr));
        sync();
      });
      const observer = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        sync();
      });
      const restore = () => {
        try {
          scene = renderer(gl);
          sync();
        } catch (e) {
          console.warn('Heart renderer unavailable', e);
        }
      };
      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this.removeAttribute('ready');
        scene = null;
        sync();
      });
      canvas.addEventListener('webglcontextrestored', restore);
      canvas.onpointerdown = (e) => {
        if (motion.matches || !e.isPrimary || e.button !== 0) return;
        drag = { id: e.pointerId, start: e.clientX, angle: x };
        canvas.setPointerCapture(e.pointerId);
      };
      canvas.onpointermove = (e) => {
        if (motion.matches || !e.isPrimary) return;
        const box = canvas.getBoundingClientRect();
        tx = drag
          ? drag.angle + ((e.clientX - drag.start) * tau) / box.width
          : ((e.clientX - box.left) / box.width - 0.5) * 0.36;
        ty = ((e.clientY - box.top) / box.height - 0.5) * 0.22;
        ty = Math.max(-0.18, Math.min(0.18, ty));
      };
      function reset() {
        drag = null;
        tx = Math.round(x / tau) * tau;
        ty = 0;
      }
      canvas.onlostpointercapture = reset;
      canvas.onpointerleave = () => {
        if (!drag) reset();
      };
      document.addEventListener('visibilitychange', sync);
      motion.addEventListener('change', sync);
      resize.observe(this);
      observer.observe(this);
      restore();
      this.cleanup = () => {
        observer.disconnect();
        resize.disconnect();
        document.removeEventListener('visibilitychange', sync);
        motion.removeEventListener('change', sync);
        cancelAnimationFrame(frame);
        scene?.dispose();
        this.removeAttribute('ready');
        canvas.remove();
      };
    }
    disconnectedCallback() {
      this.cleanup?.();
    }
  }
  customElements.define('kalya-hearts', KalyaHearts);
})();
