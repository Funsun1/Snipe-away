// Sights. The red-dot reticles and the scope picture are worked out separately for each eye,
// so they are right in a headset: the mark sits out on the target, not painted on the glass,
// and it is there for whichever eye is looking through the window.

const OPTICS = {
  FIELD: 0.27,          // tangent of half the angle a magnified scope's picture covers (about 15 degrees)
  IPD: 0.032,           // half the distance between your eyes

  // the window of each optic, measured on its mesh in attach.js: height and depth above the mount, half sizes
  WINDOWS: {
    holo:   { y: 0.034, z: -0.0294, w: 0.0168, h: 0.0138, round: false, kind: 0, color: '#ff2a1c' },
    kobra:  { y: 0.038, z: -0.0414, w: 0.016,  h: 0.016,  round: true,  kind: 1, color: '#ff3a20' },
    okp:    { y: 0.042, z: -0.0274, w: 0.015,  h: 0.015,  round: true,  kind: 2, color: '#ff3a20' },
    dot:    { y: 0.030, z: -0.0354, w: 0.0176, h: 0.0176, round: true,  kind: 3, color: '#ff2418' },
    reflex: { y: 0.021, z: -0.0144, w: 0.011,  h: 0.0095, round: false, kind: 4, color: '#ff2418' },
    thermal: { y: 0.045, z: 0.086, w: 0.019, h: 0.019, round: true, eye: 0.09 },
    thermal2: { y: 0.059, z: 0.0455, w: 0.0175, h: 0.0175, round: false, eye: 0.06 }
  },

  // shared by both shaders: where this pixel is, and which way the sight points right now
  VERTEX: `
    varying vec3 vWorld, vFwd, vRight, vUp, vCentre;
    varying vec2 vLocal;
    uniform float radius;
    void main() {
      vec4 w = modelMatrix * vec4(position, 1.0);
      vWorld = w.xyz;
      vCentre = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
      vFwd = normalize((modelMatrix * vec4(0.0, 0.0, -1.0, 0.0)).xyz);
      vRight = normalize((modelMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
      vUp = normalize((modelMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
      vLocal = position.xy / radius;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,

  // red dot and holographic reticles, drawn only where the window is; sizes are in milliradians
  RETICLE: `
    varying vec3 vWorld, vFwd, vRight, vUp;
    uniform vec3 color;
    uniform int kind;
    float seg(vec2 p, vec2 a, vec2 b) {
      vec2 pa = p - a, ba = b - a;
      return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
    }
    void main() {
      vec3 d = normalize(vWorld - cameraPosition);
      float z = dot(d, vFwd);
      if (z < 0.5) discard;
      vec2 p = vec2(dot(d, vRight), dot(d, vUp)) / z * 1000.0;     // angle off the bore
      float s;
      if (kind == 0) {                                            // holographic ring, ticks and centre dot
        s = min(abs(length(p) - 10.0) - 0.7, length(p) - 1.5);
        vec2 q = abs(p);
        s = min(s, seg(q, vec2(0.0, 10.0), vec2(0.0, 13.5)) - 0.7);
        s = min(s, seg(q, vec2(10.0, 0.0), vec2(13.5, 0.0)) - 0.7);
      } else if (kind == 1) {                                     // Kobra: dot, side bars, stem
        s = length(p) - 1.8;
        s = min(s, seg(vec2(abs(p.x), p.y), vec2(7.0, 0.0), vec2(17.0, 0.0)) - 0.7);
        s = min(s, seg(p, vec2(0.0, -6.0), vec2(0.0, -16.0)) - 0.7);
      } else if (kind == 2) {                                     // OKP chevron, the tip is your aim
        vec2 q = vec2(abs(p.x), p.y);
        s = seg(q, vec2(0.0, -0.4), vec2(5.5, -7.5)) - 0.9;
        s = min(s, seg(p, vec2(0.0, -9.0), vec2(0.0, -16.0)) - 0.6);
      } else {
        s = length(p) - (kind == 3 ? 2.0 : 2.6);                  // tube dot, mini reflex
      }
      float soft = max(fwidth(p.x), fwidth(p.y));
      float core = 1.0 - smoothstep(-soft * 0.5, soft * 0.8, s);
      float a = clamp(core + exp(-max(s, 0.0) * 1.1) * 0.22, 0.0, 1.0);
      if (a < 0.02) discard;
      gl_FragColor = vec4(color * (1.0 + core * 0.5), a);
      #include <colorspace_fragment>
    }`,

  // the magnified picture as seen down the tube, with scope shadow and an etched mil-dot cross
  LENS: `
    varying vec3 vWorld, vFwd, vRight, vUp, vCentre;
    varying vec2 vLocal;
    uniform sampler2D map;
    uniform float field, dots, lit;
    uniform int pso;
    float seg(vec2 p, vec2 a, vec2 b) {
      vec2 pa = p - a, ba = b - a;
      return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
    }
    void main() {
      vec3 d = normalize(vWorld - cameraPosition);
      float z = dot(d, vFwd);
      vec2 t = vec2(dot(d, vRight), dot(d, vUp)) / max(z, 0.2);   // angle off the tube's axis
      vec3 col = z > 0.2 ? texture2D(map, clamp(0.5 + 0.5 * t / field, 0.0, 1.0)).rgb * lit : vec3(0.0);
      col *= 1.0 - smoothstep(0.93, 1.0, length(t) / field);      // edge of the field
      // scope shadow: the further your eye is off the axis, the further the black creeps in
      vec3 e = cameraPosition - vCentre;
      vec2 off = vec2(dot(e, vRight), dot(e, vUp));
      float slip = max(0.0, length(off) - 0.009) * 34.0;
      vec2 shade = vLocal + off / max(length(off), 0.0001) * slip;
      col *= 1.0 - smoothstep(0.86, 1.04, length(shade));
      vec2 p = t * 1000.0, q = abs(p);
      float s;
      if (pso == 1) {                                             // PSO-1: chevrons, side scale, range curve
        vec2 c = vec2(q.x, p.y);
        s = seg(c, vec2(0.0, -0.3), vec2(6.5, -8.0)) - 0.75;
        for (int k = 1; k < 4; k++) s = min(s, seg(c, vec2(0.0, -6.0 - float(k) * 11.0), vec2(3.2, -10.0 - float(k) * 11.0)) - 0.6);
        float n = clamp(floor(q.x / 4.0 + 0.5), 3.0, 12.0);
        s = min(s, seg(c, vec2(n * 4.0, 0.0), vec2(n * 4.0, mod(n, 5.0) < 0.5 ? -6.0 : -3.0)) - 0.45);
        if (p.x > -128.0 && p.x < -44.0) {
          s = min(s, abs(p.y + 74.0) - 0.5);
          s = min(s, (abs(p.y + 74.0 - 900.0 / (p.x + 142.0)) - 0.7) * (p.x < -110.0 ? 0.45 : 1.0));
        }
      } else {                                                    // duplex cross with mil dots
        s = min(seg(q, vec2(0.0, 0.0), vec2(0.0, 70.0)), seg(q, vec2(0.0, 0.0), vec2(70.0, 0.0))) - 0.75;
        s = min(s, min(seg(q, vec2(0.0, 70.0), vec2(0.0, 600.0)), seg(q, vec2(70.0, 0.0), vec2(600.0, 0.0))) - 3.2);
        float gap = dots;
        float mil = min(length(vec2(q.x - clamp(floor(q.x / gap + 0.5), 1.0, 5.0) * gap, q.y)),
                        length(vec2(q.x, q.y - clamp(floor(q.y / gap + 0.5), 1.0, 5.0) * gap)));
        s = min(s, mil - 1.9);
      }
      float soft = max(fwidth(p.x), fwidth(p.y));
      col *= smoothstep(-soft * 0.5, soft * 0.8, s);
      float red = 1.0 - smoothstep(-soft * 0.5, soft * 0.8, length(p) - 1.4);   // lit centre dot
      col = mix(col, vec3(1.0, 0.05, 0.02), red * lit);
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,

  shaders: {},
  // the see-through mark for one kind of optic; attach.js puts it in the optic's window
  reticle: function (id) {
    if (id === 'thermal' || id === 'thermal2') return THERMAL.display(id);
    const win = OPTICS.WINDOWS[id];
    const material = OPTICS.shaders[id] || (OPTICS.shaders[id] = new THREE.ShaderMaterial({
      uniforms: { color: { value: new THREE.Color(win.color) }, kind: { value: win.kind }, radius: { value: win.w } },
      vertexShader: OPTICS.VERTEX, fragmentShader: OPTICS.RETICLE,
      transparent: true, depthWrite: false
    }));
    const mesh = new THREE.Mesh(win.round ? new THREE.CircleGeometry(win.w, 28) : new THREE.PlaneGeometry(win.w * 2, win.h * 2), material);
    mesh.position.set(0, win.y, win.z);
    mesh.renderOrder = 12;                 // after the tinted glass
    mesh.name = 'reticle';
    return mesh;
  },

  setup: function (game) {
    game.target.samples = 4;
    game.lens.material = new THREE.ShaderMaterial({
      uniforms: { map: { value: game.target.texture }, field: { value: OPTICS.FIELD }, dots: { value: 8 }, pso: { value: 0 }, lit: { value: 0 }, radius: { value: 0.021 } },
      vertexShader: OPTICS.VERTEX, fragmentShader: OPTICS.LENS
    });
    game.aiming = false;
  },

  // the scope camera sees exactly 1/zoom of the angle the picture is spread over
  equip: function (game, r) {
    game.scopeCam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(OPTICS.FIELD / r.zoom));
    game.scopeCam.updateProjectionMatrix();
    game.lens.material.uniforms.pso.value = r.sight || 0;              // the Dragunov has its own reticle
    game.lens.material.uniforms.dots.value = (r.zoom >= 8 ? 1 : 2) * r.zoom;   // apparent mrad between dots
  },

  eyes: function (game) {
    const camera = game.el.camera;
    camera.updateWorldMatrix(true, false);
    const head = camera.getWorldPosition(new THREE.Vector3());
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).normalize().multiplyScalar(OPTICS.IPD);
    return [head.clone().sub(right), head.add(right)];
  },

  tick: function (game) {
    const r = RIFLES[game.save.rifle];
    const sight = document.getElementById('scope').object3D;
    sight.updateWorldMatrix(true, false);
    const point = sight.getWorldPosition(new THREE.Vector3());
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(sight.getWorldQuaternion(new THREE.Quaternion()));
    const look = game.el.camera.getWorldDirection(new THREE.Vector3());

    // are you looking down the sights?
    let line = Infinity, near = Infinity;
    OPTICS.eyes(game).forEach(eye => {
      const back = point.clone().sub(eye);
      near = Math.min(near, back.length());
      const along = back.dot(fwd);
      if (along > -0.02 && along < 0.75) line = Math.min(line, back.addScaledVector(fwd, -along).length());
    });
    game.aiming = !game.menuOpen && game.hasGun() && line < (game.aiming ? 0.06 : 0.04) && look.dot(fwd) > 0.86;

    const magnified = !r.pistol && !r.irons && !game.optic;
    const lit = magnified && !game.menuOpen && game.hasGun() && look.dot(fwd) > 0.4
      ? THREE.MathUtils.clamp((0.56 - near) / 0.14, 0, 1) : 0;     // the picture fades in as you raise the rifle
    game.lens.material.uniforms.lit.value = lit;
    const heat = THERMAL.fitted(game);
    if (!lit && !heat) return;
    // nothing of yours belongs in the picture: gun, arms, body, messages or muzzle smoke
    const mine = [game.gun.object3D, game.leftEl.object3D, game.rightEl.object3D, game.fx.flash]
      .concat(game.arms.reduce((all, a) => all.concat(a.upper, a.fore), []), game.fx.smoke.map(p => p.sprite), VEIL.parts(game), game.whiteout || []);
    if (heat) { THERMAL.tick(game, near, look.dot(fwd), sight, mine); return; }

    sight.getWorldPosition(game.scopeCam.position);
    sight.getWorldQuaternion(game.scopeCam.quaternion);
    game.scopeCam.updateMatrixWorld();

    const hide = mine.filter(o => o.visible);
    hide.forEach(o => { o.visible = false; });
    FPBODY.show(game, false);

    const renderer = game.el.renderer, xr = renderer.xr.enabled, previous = renderer.getRenderTarget();
    renderer.xr.enabled = false;
    renderer.setRenderTarget(game.target);
    renderer.render(game.el.object3D, game.scopeCam);
    renderer.setRenderTarget(previous);
    renderer.xr.enabled = xr;

    hide.forEach(o => { o.visible = true; });
    FPBODY.show(game, !game.menuOpen);
  }
};
