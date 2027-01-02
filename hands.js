// Your hands: the uploaded human hand model, jointed (hands.bin holds the mesh, joints and skin textures).
// Until it has loaded, or if it is missing, the simple hands built in soldier.js are shown instead.

const HANDMESH = {
  promise: null,
  load: function () {
    if (!this.promise) this.promise = fetch('hands.bin?v=19').then(r => { if (!r.ok) throw new Error('hands.bin ' + r.status); return r.arrayBuffer(); }).then(b => this.parse(b));
    return this.promise;
  },

  parse: function (buffer) {
    const length = new DataView(buffer).getUint32(0, true);
    const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length)));
    let at = 4 + length;
    const take = (Type, count) => { const a = new Type(buffer.slice(at, at + count * Type.BYTES_PER_ELEMENT)); at += count * Type.BYTES_PER_ELEMENT; return a; };
    const n = head.nv;
    const data = { head: head, position: take(Float32Array, n * 3), normal: take(Float32Array, n * 3), uv: take(Float32Array, n * 2),
      skinIndex: take(Uint8Array, n * 4), skinWeight: take(Uint8Array, n * 4), nail: take(Float32Array, n * 4), index: take(Uint16Array, head.ni) };
    const texture = (size, srgb) => {
      const t = new THREE.Texture(), img = new Image();
      img.onload = () => { t.needsUpdate = true; URL.revokeObjectURL(img.src); };
      img.src = URL.createObjectURL(new Blob([take(Uint8Array, size)], { type: 'image/jpeg' }));
      t.image = img;
      t.flipY = false;
      t.anisotropy = 4;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    data.map = texture(head.color, true);
    data.bumps = texture(head.normal, false);
    return data;
  },

  // moulded parts sewn onto the glove: knuckle guard, finger pads, heel pad and the wrist strap
  armour: function (data, side, bones) {
    const h = data.head, p = data.position, n = p.length / 3, parts = [];
    const mat = (rough, metal) => new THREE.MeshStandardMaterial({ roughness: rough, metalness: metal || 0 });
    const hard = mat(0.38), soft = mat(0.62), strap = mat(0.9), thread = mat(0.8);
    // how far the surface reaches above (or below) a spot, measured on the model itself
    const surface = (x, z, up) => {
      let best = null;
      for (let i = 0; i < n; i++) {
        if (Math.abs(p[i * 3] - x) > 0.006 || Math.abs(p[i * 3 + 2] - z) > 0.006) continue;
        const y = p[i * 3 + 1];
        if (best === null || (up ? y > best : y < best)) best = y;
      }
      return best === null ? (up ? 0.015 : -0.018) : best;
    };
    // x, y, z are on the right hand at rest; the part rides the given bone
    const add = (bone, geo, m, x, y, z, rx, ry) => {
      const o = new THREE.Mesh(geo, m), j = h.joints[bone];
      o.position.set((x - j[0]) * side, y - j[1], z - j[2]);
      o.rotation.set(rx || 0, (ry || 0) * side, 0);
      bones[bone].add(o);
      parts.push(o);
      return o;
    };
    const pad = (w, t, l) => new THREE.SphereGeometry(1, 14, 8).scale(w / 2, t, l / 2);
    for (let i = 0; i < 4; i++) {
      const b = 1 + i * 3, a = h.joints[b], c = h.joints[b + 1];
      const small = i === 3 ? 0.82 : 1;
      add(0, pad(0.019 * small, 0.0062, 0.022), hard, a[0], surface(a[0], a[2], true) + 0.0012, a[2] + 0.002);      // knuckle dome
      add(0, pad(0.0085 * small, 0.0026, 0.012), soft, a[0], surface(a[0], a[2], true) + 0.0064, a[2] + 0.002);
      const x = (a[0] + c[0]) / 2, z = (a[2] + c[2]) / 2, slope = Math.atan2(c[1] - a[1], a[2] - c[2]);
      add(b, pad(0.0135 * small, 0.0036, 0.025), soft, x, surface(x, z, true) + 0.0008, z, slope);                  // finger pad
    }
    add(0, pad(0.03, 0.0045, 0.042), soft, 0.022, surface(0.022, 0.026, false) - 0.0004, 0.026);                  // heel of the palm
    add(0, pad(0.028, 0.004, 0.044), soft, -0.02, surface(-0.02, 0.02, false) - 0.0004, 0.02, 0, -0.35);
    add(0, new THREE.BoxGeometry(0.062, 0.0045, 0.012), hard, 0.002, surface(0, -0.02, true) + 0.0008, -0.024);     // bar behind the knuckles
    // the wrist strap, fitted round the wrist where it is narrowest, with its pull tab and stitching
    let x0 = 1, x1 = -1, y0 = 1, y1 = -1;
    for (let i = 0; i < n; i++) {
      if (Math.abs(p[i * 3 + 2] - 0.064) > 0.006) continue;
      x0 = Math.min(x0, p[i * 3]); x1 = Math.max(x1, p[i * 3]); y0 = Math.min(y0, p[i * 3 + 1]); y1 = Math.max(y1, p[i * 3 + 1]);
    }
    if (x1 > x0) {
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0) / 2 + 0.0026, ry = (y1 - y0) / 2 + 0.0026;
      const ring = (z, width, m, extra) => {
        const geo = new THREE.CylinderGeometry(1, 1, width, 28, 1, true).rotateX(Math.PI / 2).scale(rx + extra, ry + extra, 1);
        add(0, geo, m, cx, cy, z).material.side = THREE.DoubleSide;
      };
      ring(0.064, 0.017, strap, 0);
      ring(0.0565, 0.0012, thread, 0.0004);
      ring(0.0715, 0.0012, thread, 0.0004);
      add(0, new THREE.BoxGeometry(0.026, 0.003, 0.019), hard, cx + 0.008, cy + ry + 0.001, 0.064);
    }
    return {
      look: name => {
        parts.forEach(o => { o.visible = !!name; });
        if (!name) return;
        hard.color.set(name).multiplyScalar(0.55).addScalar(0.018);
        soft.color.set(name).multiplyScalar(0.7).addScalar(0.01);
        strap.color.set(name).multiplyScalar(0.45);
        thread.color.set(name).multiplyScalar(1.4).addScalar(0.05);
      }
    };
  },

  // side: 1 = right hand, -1 = left hand (the same model in a mirror)
  make: function (data, side) {
    const h = data.head, geo = new THREE.BufferGeometry();
    const mirrored = a => { const out = a.slice(); for (let i = 0; i < out.length; i += 3) out[i] *= side; return out; };
    const index = data.index.slice();
    if (side < 0) for (let i = 0; i < index.length; i += 3) { const t = index[i + 1]; index[i + 1] = index[i + 2]; index[i + 2] = t; }
    geo.setAttribute('position', new THREE.BufferAttribute(mirrored(data.position), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(mirrored(data.normal), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(data.uv, 2));
    geo.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(data.skinIndex, 4));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(data.skinWeight, 4, true));
    geo.setAttribute('nail', new THREE.BufferAttribute(data.nail, 4));
    geo.setIndex(new THREE.BufferAttribute(index, 1));

    const glove = { value: new THREE.Color() }, amount = { value: 0 }, fingerless = { value: 0 };
    const material = new THREE.MeshStandardMaterial({ map: data.map, normalMap: data.bumps, roughness: 0.62, metalness: 0 });
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, { gloveColor: glove, gloveAmount: amount, fingerless: fingerless });
      // the glove has thickness of its own, and its pattern is pinned to the resting hand so it moves with the fingers
      shader.vertexShader = 'attribute vec4 nail;\nvarying vec4 vNail;\nvarying vec3 vRest;\nvarying vec3 vRestN;\nuniform float gloveAmount;\nuniform float fingerless;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvNail = nail;\nvRest = position;\nvRestN = normal;\ntransformed += normal * 0.0013 * gloveAmount * (1.0 - fingerless * nail.w);');
      shader.fragmentShader = 'uniform vec3 gloveColor;\nuniform float gloveAmount;\nuniform float fingerless;\nvarying vec4 vNail;\nvarying vec3 vRest;\nvarying vec3 vRestN;\n' +
        shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        float gloved = gloveAmount * (1.0 - fingerless * vNail.w);
        float nailAt = (1.0 - smoothstep(0.75, 1.05, dot(vNail.xy, vNail.xy))) * smoothstep(0.25, 0.5, vNail.z) * (1.0 - gloved);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.06, 0.9, 0.93) + 0.05, nailAt * 0.75);
        // zones of the glove, by where each point sits on the resting hand
        vec3 q = vRest;
        float palm = smoothstep(0.1, 0.4, -vRestN.y);
        float cuff = smoothstep(0.044, 0.05, q.z);
        float tipAt = smoothstep(0.35, 0.65, vNail.w) * (1.0 - cuff);
        float seamLine = (1.0 - smoothstep(0.05, 0.11, abs(vRestN.y + 0.12))) * (1.0 - cuff);
        seamLine = max(seamLine, 1.0 - smoothstep(0.0008, 0.0016, abs(q.z - 0.045)));
        seamLine = max(seamLine, (1.0 - smoothstep(0.0007, 0.0014, abs(q.z - 0.02 - q.x * q.x * 6.0))) * (1.0 - palm));
        float stitch = seamLine * step(0.45, fract((q.z + q.x * 0.7) * 260.0));
        // woven back, dimpled rubber palm, grained fingertips, ribbed cuff
        vec2 cell = vec2(q.x, q.z + q.y * 0.5) * 300.0;
        float weave = sin(cell.x * 6.283) * sin(cell.y * 6.283);
        vec2 hexAt = vec2(q.x * 210.0, q.z * 210.0);
        hexAt.x += 0.5 * mod(floor(hexAt.y), 2.0);
        float dots = 1.0 - smoothstep(0.24, 0.38, length(fract(hexAt) - 0.5));
        float grain = fract(sin(dot(floor(q * 1400.0), vec3(12.99, 78.23, 37.72))) * 43758.5);
        float ribs = sin(q.z * 1900.0);
        float gloveH = weave * 0.00012 * (1.0 - palm) + dots * 0.00045 * palm * (1.0 - tipAt);
        gloveH = mix(gloveH, grain * 0.00012, tipAt);
        gloveH = mix(gloveH, ribs * 0.0003, cuff) - seamLine * 0.0005 + stitch * 0.00035;
        vec3 cloth = gloveColor * (0.94 + 0.1 * weave + 0.08 * grain);
        vec3 rubber = gloveColor * (0.5 + 0.28 * dots);
        vec3 woven = mix(cloth, rubber, palm);
        woven = mix(woven, gloveColor * (0.66 + 0.12 * grain), tipAt);
        woven = mix(woven, gloveColor * (0.6 + 0.16 * ribs), cuff);
        woven = mix(woven, gloveColor * 0.35, seamLine);
        woven = mix(woven, gloveColor * 1.5 + 0.04, stitch);
        float gloveRough = mix(mix(0.93, mix(0.72, 0.5, dots), palm), 0.62, tipAt);
        diffuseColor.rgb = mix(diffuseColor.rgb, woven, gloved);`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.28, nailAt);
        roughnessFactor = mix(roughnessFactor, gloveRough, gloved);`)
        // no skin creases through the glove: its own surface relief instead
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          normal = normalize(mix(normal, nonPerturbedNormal, gloved));
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
          vec2 slope = vec2(dFdx(gloveH), dFdy(gloveH)) * gloved;
          vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1);
          normal = normalize(abs(det) * normal - sign(det) * (slope.x * r1 + slope.y * r2));
        }`);
    };
    material.customProgramCacheKey = () => 'glove-hand';

    const mesh = new THREE.SkinnedMesh(geo, material);
    const bones = h.joints.map(() => new THREE.Bone());
    bones.forEach((b, i) => {
      const p = h.parent[i], j = h.joints[i], from = p < 0 ? [0, 0, 0] : h.joints[p];
      b.position.set((j[0] - from[0]) * side, j[1] - from[1], j[2] - from[2]);
      (p < 0 ? mesh : bones[p]).add(b);
    });
    mesh.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(bones));
    mesh.frustumCulled = false;
    const armour = this.armour(data, side, bones);

    const axes = h.axes.map(a => new THREE.Vector3(a[0], a[1] * side, a[2] * side).normalize());
    const bend = (bone, angle) => bones[bone].quaternion.setFromAxisAngle(axes[bone], angle);
    const yaw = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    let thumbBend = 0, thumbOut = 0.6;
    const thumb = () => {
      [0.25, 0.5, 0.6].forEach((share, k) => bend(13 + k, thumbBend * share));
      bones[13].quaternion.premultiply(yaw.setFromAxisAngle(up, side * (thumbOut - 0.25) * 0.6));
    };
    const skin = new THREE.Color().fromArray(h.skin);
    return {
      mesh: mesh,
      head: h,
      // each joint of one finger on its own, for wrapping round a real shape
      joints: (i, a) => a.forEach((angle, k) => bend(1 + i * 3 + k, angle - h.rest[1 + i * 3 + k])),
      // i: 0 = index finger. amount: how far the first joint bends, in radians; the other joints follow
      curl: (i, a) => [1, 1.1, 0.6].forEach((share, k) => { const b = 1 + i * 3 + k; bend(b, a * share - h.rest[b]); }),
      thumb: a => { thumbBend = a; thumb(); },
      lean: a => { thumbOut = a; thumb(); },
      look: (tone, gloveName, open) => {
        const want = new THREE.Color(tone);              // match the character's skin
        material.color.setRGB(want.r / skin.r, want.g / skin.g, want.b / skin.b);
        amount.value = gloveName ? 1 : 0;
        if (gloveName) glove.value.set(gloveName);
        fingerless.value = open ? 1 : 0;
        armour.look(gloveName);
      }
    };
  }
};
