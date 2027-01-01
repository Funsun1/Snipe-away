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
      shader.vertexShader = 'attribute vec4 nail;\nvarying vec4 vNail;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvNail = nail;');
      shader.fragmentShader = 'uniform vec3 gloveColor;\nuniform float gloveAmount;\nuniform float fingerless;\nvarying vec4 vNail;\n' +
        shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        float gloved = gloveAmount * (1.0 - fingerless * vNail.w);
        float nailAt = (1.0 - smoothstep(0.75, 1.05, dot(vNail.xy, vNail.xy))) * smoothstep(0.25, 0.5, vNail.z) * (1.0 - gloved);
        float shading = clamp(dot(sampledDiffuseColor.rgb, vec3(0.6, 0.9, 0.5)), 0.5, 1.2);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.06, 0.9, 0.93) + 0.05, nailAt * 0.75);
        diffuseColor.rgb = mix(diffuseColor.rgb, gloveColor * shading, gloved);`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.28, nailAt);
        roughnessFactor = mix(roughnessFactor, 0.9, gloved);`);
    };
    material.customProgramCacheKey = () => 'hand';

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
      }
    };
  }
};
