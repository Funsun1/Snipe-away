// Thermal sight. The scene is drawn a second time from the scope with every object painted by how warm it is
// (not by its colour), and the eyepiece turns that heat picture into one of four palettes.

const THERMAL = {
  MODES: ['Red', 'Orange', 'White-hot', 'Black-hot'],
  ZOOM: { thermal: 3, thermal2: 1 },        // the box thermal shows things life size
  // how warm things are, 0 to 1. Any object can set its own with object.userData.heat
  HEAT: { person: 0.9, body: 0.72, target: 0.55, grenade: 0.42, other: 0.26, tree: 0.12, sky: 0.02 },

  HEAT_VERTEX: `
    #include <common>
    #include <color_pars_vertex>
    #include <skinning_pars_vertex>
    uniform vec3 sun;
    varying float vSun, vFace;
    varying vec3 vAt;
    void main() {
      #include <color_vertex>
      #include <beginnormal_vertex>
      #include <skinbase_vertex>
      #include <skinnormal_vertex>
      #include <defaultnormal_vertex>
      #include <begin_vertex>
      #include <skinning_vertex>
      #include <project_vertex>
      vec3 n = transformedNormal / max(length(transformedNormal), 0.0001);
      vSun = max(dot(n, normalize((viewMatrix * vec4(sun, 0.0)).xyz)), 0.0);
      vFace = abs(dot(n, normalize(mvPosition.xyz)));
      vAt = position;
    }`,

  HEAT_FRAGMENT: `
    #include <common>
    #include <color_pars_fragment>
    uniform float heat;
    varying float vSun, vFace;
    varying vec3 vAt;
    void main() {
      float t = heat + vSun * 0.07;
      #if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
        t += (dot(vColor.rgb, vec3(0.3, 0.6, 0.1)) - 0.25) * 0.14;      // snow, timber and skin read differently
      #endif
      t *= mix(0.8, 1.0, vFace);                                          // edges look cooler
      t += (fract(sin(dot(floor(vAt * 23.0), vec3(12.9, 78.2, 37.7))) * 43758.5) - 0.5) * 0.035;
      gl_FragColor = vec4(vec3(clamp(t, 0.0, 1.0)), 1.0);
    }`,

  SCREEN: `
    varying vec3 vWorld, vFwd, vRight, vUp, vCentre;
    varying vec2 vLocal;
    uniform sampler2D map;
    uniform float field, lit, square;
    uniform int mode;
    vec3 ramp(float t, vec3 a, vec3 b, vec3 c, vec3 d) {
      return t < 0.34 ? mix(a, b, t / 0.34) : t < 0.67 ? mix(b, c, (t - 0.34) / 0.33) : mix(c, d, (t - 0.67) / 0.33);
    }
    void main() {
      vec3 d = normalize(vWorld - cameraPosition);
      float z = dot(d, vFwd);
      vec2 a = vec2(dot(d, vRight), dot(d, vUp)) / max(z, 0.2);
      float t = z > 0.2 ? texture2D(map, clamp(0.5 + 0.5 * a / field, 0.0, 1.0)).r : 0.0;
      t = smoothstep(0.02, 0.92, t);
      vec3 col;
      if (mode == 0) col = ramp(t, vec3(0.04, 0.0, 0.02), vec3(0.34, 0.02, 0.03), vec3(0.92, 0.18, 0.02), vec3(1.0, 0.9, 0.25));
      else if (mode == 1) col = ramp(t, vec3(0.12, 0.05, 0.0), vec3(0.52, 0.23, 0.0), vec3(0.98, 0.55, 0.04), vec3(1.0, 0.95, 0.55));
      else if (mode == 2) col = vec3(t);
      else col = vec3(1.0 - t);
      col *= 0.96 + 0.04 * sin(gl_FragCoord.y * 2.4);                    // faint screen lines
      col *= 1.0 - smoothstep(0.9, 1.0, length(a) / field);
      col = mix(vec3(0.015, 0.025, 0.03), col, lit);
      // reticle: four ticks and a dot, set on the bore
      vec2 p = a * 1000.0, q = abs(p);
      float s = min(max(q.y - 0.9, abs(q.x - 22.0) - 14.0), max(q.x - 0.9, abs(q.y - 22.0) - 14.0));
      s = min(s, length(p) - 1.6);
      float soft = max(fwidth(p.x), fwidth(p.y));
      vec3 mark = mode == 2 || mode == 3 ? vec3(1.0, 0.15, 0.05) : vec3(0.6, 1.0, 0.85);
      col = mix(col, mark, (1.0 - smoothstep(-soft * 0.5, soft * 0.8, s)) * lit);
      float rim = square > 0.5 ? max(abs(vLocal.x), abs(vLocal.y)) : length(vLocal);
      col *= 1.0 - smoothstep(0.9, 1.0, rim);                            // edge of the eyepiece or screen
      gl_FragColor = vec4(col, 1.0);
    }`,

  setup: function () {
    if (this.target) return;
    this.target = new THREE.WebGLRenderTarget(384, 384);
    this.paint = new THREE.ShaderMaterial({
      uniforms: { heat: { value: 0.26 }, sun: { value: new THREE.Vector3(0.4, 0.8, 0.3) } },
      vertexShader: this.HEAT_VERTEX, fragmentShader: this.HEAT_FRAGMENT, vertexColors: true, side: THREE.DoubleSide
    });
    this.paint.onBeforeRender = (renderer, scene, camera, geometry, object) => {
      this.paint.uniforms.heat.value = this.heatOf(object);
      this.paint.uniformsNeedUpdate = true;
    };
    this.screen = new THREE.ShaderMaterial({
      uniforms: { map: { value: this.target.texture }, field: { value: OPTICS.FIELD }, lit: { value: 0 }, mode: { value: 0 }, radius: { value: OPTICS.WINDOWS.thermal.w }, square: { value: 0 } },
      vertexShader: OPTICS.VERTEX, fragmentShader: this.SCREEN
    });
    // the second sight shows the same picture on a square screen
    const u = this.screen.uniforms;
    this.flat = new THREE.ShaderMaterial({
      uniforms: { map: u.map, field: u.field, lit: u.lit, mode: u.mode, radius: { value: OPTICS.WINDOWS.thermal2.w }, square: { value: 1 } },
      vertexShader: OPTICS.VERTEX, fragmentShader: this.SCREEN
    });
  },

  // the lit display deep in the eyepiece
  display: function (id) {
    this.setup();
    const win = OPTICS.WINDOWS[id];
    const mesh = id === 'thermal2'
      ? new THREE.Mesh(new THREE.PlaneGeometry(win.w * 2, win.h * 2), this.flat)
      : new THREE.Mesh(new THREE.CircleGeometry(win.w, 32), this.screen);
    mesh.position.set(0, win.y, win.z);
    mesh.name = 'reticle';
    return mesh;
  },

  heatOf: function (object) {
    if (object.userData.heat !== undefined) return object.userData.heat;
    if (object.isInstancedMesh) return this.HEAT.tree;
    const size = object.geometry.parameters && object.geometry.parameters.radius;
    return size > 100 ? this.HEAT.sky : this.HEAT.other;
  },

  cycle: function (game) {
    game.save.thermal = (game.save.thermal + 1) % this.MODES.length;
    game.store();
    SFX.click(game, 900, 0.4);
    game.pulse('main', 0.4, 30);
    game.pulse('off', 0.3, 20);
  },

  fitted: game => !!(game.optic && (game.optic.id === 'thermal' || game.optic.id === 'thermal2')),

  // is your free hand on the sight's housing?
  touched: function (game) {
    if (!this.fitted(game) || !game.gunOut) return false;
    const at = ATTACH.mount(game.save.rifle, 'optic');
    return game.handPos().distanceTo(game.gun.object3D.localToWorld(new THREE.Vector3(at[0], at[1] + 0.045, at[2]))) < 0.1;
  },

  // called by OPTICS.tick. `near` is how far your eye is from the sight; `hidden` is your own gun, arms and effects
  tick: function (game, near, facing, sight, hidden) {
    const lit = !game.menuOpen && game.hasGun() && facing > 0.4 ? THREE.MathUtils.clamp((0.5 - near) / 0.14, 0, 1) : 0;
    this.screen.uniforms.lit.value = lit;
    this.screen.uniforms.mode.value = game.save.thermal;
    this.odd = !this.odd;
    if (!lit || this.odd) return;               // every other frame is plenty, and costs half as much

    const cam = game.scopeCam, fov = cam.fov;
    cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(OPTICS.FIELD / this.ZOOM[game.optic.id]));
    cam.updateProjectionMatrix();
    sight.getWorldPosition(cam.position);
    sight.getWorldQuaternion(cam.quaternion);
    cam.updateMatrixWorld();

    (game.bots || []).forEach(b => {
      const heat = b.alive ? this.HEAT.person : this.HEAT.body;
      b.el.object3D.traverse(o => { o.userData.heat = heat; });
    });
    (game.targets || []).forEach(t => (t.object3D || t.el && t.el.object3D || t).traverse?.(o => { o.userData.heat = this.HEAT.target; }));

    const scene = game.el.object3D, off = hidden.filter(o => o.visible);
    scene.traverseVisible(o => {                // glows, glass, flashes and lettering carry no heat picture
      if (o.isSprite || o.isPoints || o.isLine || (o.isMesh && [].concat(o.material).some(m => m.transparent || m.visible === false))) off.push(o);
    });
    off.forEach(o => { o.visible = false; });
    FPBODY.show(game, false);

    const renderer = game.el.renderer, xr = renderer.xr.enabled, previous = renderer.getRenderTarget();
    const background = scene.background, colour = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
    scene.background = null;
    scene.overrideMaterial = this.paint;
    renderer.xr.enabled = false;
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x050505, 1);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.setRenderTarget(previous);
    renderer.setClearColor(colour, alpha);
    renderer.xr.enabled = xr;
    scene.overrideMaterial = null;
    scene.background = background;
    cam.fov = fov;
    cam.updateProjectionMatrix();

    off.forEach(o => { o.visible = true; });
    FPBODY.show(game, !game.menuOpen);
  }
};
