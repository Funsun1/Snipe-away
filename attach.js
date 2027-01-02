// Weapon attachments and the workbench: optics, muzzle devices, lasers, lights, grips, wraps,
// hand tools, screws, and what each part does to the gun.
// Parts are built pointing down -z, the same way as your rifle.

const PARTS = [
  { id: 'holo', slot: 'optic', name: 'Holo sight' },
  { id: 'kobra', slot: 'optic', name: 'Kobra sight' },
  { id: 'okp', slot: 'optic', name: 'OKP sight' },
  { id: 'dot', slot: 'optic', name: 'Tube red dot' },
  { id: 'reflex', slot: 'optic', name: 'Mini reflex' },
  { id: 'suppressor', slot: 'muzzle', name: 'Suppressor', quiet: true, kick: 0.8, flash: 0.18 },
  { id: 'brake', slot: 'muzzle', name: 'Muzzle brake', kick: 0.5, flash: 1.25 },
  { id: 'comp', slot: 'muzzle', name: 'Heavy brake', kick: 0.3, flash: 1.6 },
  { id: 'laser', slot: 'side', name: 'Red laser', laser: '#ff2a20' },
  { id: 'glaser', slot: 'side', name: 'Green laser', laser: '#3dff5a' },
  { id: 'light', slot: 'side', name: 'Flashlight', light: true },
  { id: 'foregrip', slot: 'grip', name: 'Foregrip', kick: 0.85 },
  { id: 'bipod', slot: 'grip', name: 'Bipod', only: 1 },       // the SVD has none of its own
  { id: 'wrap', slot: 'stock', name: 'Cheek wrap' },
  { id: 'mag40', slot: 'mag', name: '40 round mag', rounds: 40, stretch: 1.28, only: 7 },
  { id: 'mag20', slot: 'mag', name: '20 round mag', rounds: 20, stretch: 0.72, only: 7 },
  { id: 'stockp', slot: 'buttstock', name: 'Marksman stock', kick: 0.85, only: 7 },
  { id: 'stockw', slot: 'buttstock', name: 'Wire stock', kick: 1.12, only: 7 },
  { id: 'thermal', slot: 'optic', name: 'Thermal sight' },
  { id: 'thermal2', slot: 'optic', name: 'Box thermal' }
];
const partOf = id => PARTS.find(p => p.id === id);

// measured on each model so parts sit flush, same order as RIFLES (the pistols take less, see PISTOL_OPTIC)
const RIFLE_MOUNTS = [
  { grip: [0, -0.0232, -0.37], side: [0.036, 0.012, -0.41], stock: [0, 0.0655, 0.185], optic: [0, 0.0593, -0.07] },
  { grip: [0, -0.0125, -0.37], side: [0.034, 0.008, -0.4], stock: [0, 0.054, 0.155], optic: [0, 0.058, -0.045] },
  { grip: [0, -0.0336, -0.38], side: [0.043, 0.006, -0.43], stock: [0, 0.063, 0.177], optic: [0, 0.0623, -0.07] },
  { grip: [0, -0.0115, -0.32], side: [0.0335, 0.012, -0.34], stock: [0, 0.0585, 0.165], optic: [0, 0.0588, -0.07] },
  null, null, null,
  { grip: [0, 0.0084, -0.34], side: [0.037, 0.036, -0.4], stock: [0, 0.0565, 0.2], optic: [0, 0.0653, -0.05],
    mag: [0, -0.09, -0.125], buttstock: [0, 0.035, 0.185] }
];
const SNAPS = ['muzzle', 'mag', 'buttstock'];      // these go on without screws
const PISTOL_OPTIC = [[0, 0.0545, 0.012], [0, 0.0512, -0.036], [0, 0.0525, -0.105]];   // Glock slide, Luger receiver, Eagle's barrel rail

const ATTACH = {
  mats: null,
  build: function (id) {
    const g = new THREE.Group();
    if (!ATTACH.mats) {
      const m = (name, color, rough) => { const x = new THREE.MeshStandardMaterial({ color: color, roughness: rough }); x.name = name; DECOR.shine(x); return x; };
      ATTACH.mats = {
        black: m('Metal', '#25262a', 0.55), dark: m('Metal', '#3a3d41', 0.5), steel: m('Brushed', '#8a8f94', 0.35), tan: m('Polymer', '#8a7552', 0.8),
        glass: new THREE.MeshStandardMaterial({ color: '#6fa8c8', roughness: 0.05, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }),
        amber: new THREE.MeshStandardMaterial({ color: '#d99a30', roughness: 0.05, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
        white: new THREE.MeshBasicMaterial({ color: '#dfe2e4' }),
        sand: m('Polymer', '#b59d78', 0.75), coat: m('Brushed', '#4fa9d0', 0.12)
      };
      ATTACH.mats.thick = ATTACH.mats.black.clone();       // thin tubes you can look through
      ATTACH.mats.thick.side = THREE.DoubleSide;
    }
    const M = ATTACH.mats, black = M.black, dark = M.dark, steel = M.steel;
    const add = (geo, m, x, y, z, rx, ry, rz) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z);
      mesh.rotation.set(rx || 0, ry || 0, rz || 0);
      g.add(mesh);
      return mesh;
    };
    const tube = (r, len, m, x, y, z, seg, open) => add(new THREE.CylinderGeometry(r, r, len, seg || 18, 1, !!open), m, x, y, z, Math.PI / 2);
    // bevelled like machined parts; slivers stay simple
    const box = (w, h, d, m, x, y, z, rx, ry, rz) => add(Math.min(w, h, d) < 0.004 ? new THREE.BoxGeometry(w, h, d) : LOOK.chamfer(w, h, d, 0.0022), m, x, y, z, rx, ry, rz);
    const knob = (x, y, z, side) => {            // adjustment dial with a coin slot
      add(new THREE.CylinderGeometry(0.0075, 0.0075, 0.005, 14), black, x, y, z, 0, 0, side ? Math.PI / 2 : 0);
      box(side ? 0.001 : 0.011, side ? 0.002 : 0.001, side ? 0.011 : 0.002, steel, x + (side ? side * 0.0028 : 0), y + (side ? 0 : 0.0028), z);
    };
    const clamp = (len, w) => {                  // what grips the rail
      box(w || 0.032, 0.008, len, dark, 0, 0.004, 0);
      [-1, 1].forEach(k => [-len * 0.3, len * 0.3].forEach(z => tube(0.0032, 0.004, steel, k * ((w || 0.032) / 2 + 0.001), 0.003, z, 8).rotation.set(0, 0, Math.PI / 2)));
    };

    if (id === 'thermal') {                       // tan thermal weapon sight: guarded lens, battery box, rubber eyecup
      const sand = M.sand, y = 0.045;
      const ring = (r, t, m, z) => add(new THREE.TorusGeometry(r, t, 10, 32), m, 0, y, z);
      clamp(0.1, 0.036);
      box(0.026, 0.014, 0.085, sand, 0, 0.014, 0);                               // foot
      box(0.06, 0.056, 0.105, sand, 0, y, 0.002);                                // body
      box(0.044, 0.01, 0.07, sand, 0, y + 0.032, 0.008);                         // top pad and its buttons
      [-0.015, 0.005, 0.025].forEach(z => tube(0.006, 0.004, dark, 0, y + 0.038, z, 10).rotation.set(0, 0, 0));
      [-1, 1].forEach(k => box(0.003, 0.02, 0.03, dark, k * 0.031, y + 0.006, 0.012));
      // objective: a thick ribbed bezel round a coated lens
      tube(0.034, 0.03, sand, 0, y, -0.062, 28, true);
      tube(0.04, 0.026, sand, 0, y, -0.088, 32, true);
      for (let i = 0; i < 30; i++) { const a = i / 30 * 6.283; box(0.0045, 0.0045, 0.022, sand, Math.cos(a) * 0.041, y + Math.sin(a) * 0.041, -0.088, 0, 0, a); }
      ring(0.037, 0.004, sand, -0.101);
      ring(0.03, 0.005, black, -0.098);
      add(new THREE.CircleGeometry(0.028, 32), M.coat, 0, y, -0.094, 0, Math.PI);
      for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (i * i + j * j < 7)
        add(new THREE.CircleGeometry(0.0022, 8), M.white, i * 0.0085, y + j * 0.0085, -0.0945, 0, Math.PI);
      // guard: a flat bar across the top of the lens on two bent rods
      box(0.112, 0.007, 0.018, sand, 0, y + 0.052, -0.084);
      tube(0.006, 0.014, sand, -0.012, y + 0.061, -0.084, 12).rotation.set(0, 0, 0);
      [-1, 1].forEach(k => {
        tube(0.0025, 0.07, steel, k * 0.05, y + 0.019, -0.08, 8).rotation.set(0.12, 0, 0);
        tube(0.0025, 0.03, steel, k * 0.043, y - 0.014, -0.074, 8).rotation.set(0, 0, k * 0.9);
      });
      // battery box with its toothed cap and brass latch
      box(0.018, 0.05, 0.055, sand, -0.04, y - 0.008, -0.012);
      tube(0.017, 0.007, sand, -0.052, y - 0.01, -0.006, 20).rotation.set(0, 0, Math.PI / 2);
      for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; box(0.007, 0.006, 0.006, sand, -0.052, y - 0.01 + Math.sin(a) * 0.019, -0.006 + Math.cos(a) * 0.019, -a); }
      tube(0.005, 0.009, dark, -0.053, y - 0.01, -0.006, 10).rotation.set(0, 0, Math.PI / 2);
      box(0.006, 0.03, 0.009, M.amber, -0.052, y - 0.018, -0.032);
      // eyepiece: open at the back, the display sits inside
      tube(0.026, 0.03, sand, 0, y, 0.065, 28, true);
      tube(0.0235, 0.036, M.thick, 0, y, 0.09, 28, true);
      ring(0.026, 0.0045, black, 0.106);
    } else if (id === 'thermal2') {               // compact black box thermal: hooded square screen, two keys, side vents
      // quick-release rail mount and its push lever
      clamp(0.07, 0.04);
      box(0.05, 0.012, 0.086, dark, 0, 0.012, 0.004);
      box(0.008, 0.012, 0.03, black, -0.029, 0.008, 0.028);
      tube(0.004, 0.006, steel, -0.034, 0.008, 0.034, 10).rotation.set(0, 0, Math.PI / 2);
      // lower body: vent slots down both sides, the key panel at the back
      box(0.052, 0.022, 0.092, black, 0, 0.029, 0);
      [-1, 1].forEach(k => { for (let i = 0; i < 8; i++) box(0.0012, 0.017, 0.0036, dark, k * 0.0264, 0.029, -0.03 + i * 0.0082, 0.55, 0, 0); });
      [[-0.01, 0.0058], [0.012, 0.0052]].forEach(([x, r], n) => {
        tube(r, 0.006, dark, x, 0.029, 0.048, 16);
        if (n) { add(new THREE.TorusGeometry(0.0022, 0.00045, 6, 14, 5.2), M.white, x, 0.029, 0.0513, 0, 0, 2.1); box(0.0008, 0.0028, 0.0004, M.white, x, 0.0308, 0.0514); }
        else add(new THREE.TorusGeometry(0.0019, 0.00045, 6, 12), M.white, x - 0.0018, 0.029, 0.0513);
      });
      // screen housing and the hood that shades the screen
      box(0.054, 0.046, 0.07, black, 0, 0.062, -0.012);
      box(0.046, 0.043, 0.022, black, 0, 0.061, 0.033);
      box(0.056, 0.0045, 0.028, black, 0, 0.084, 0.041);
      [-1, 1].forEach(k => box(0.0045, 0.046, 0.026, black, k * 0.0255, 0.06, 0.04));
      box(0.046, 0.003, 0.004, dark, 0, 0.0397, 0.0452);
      box(0.0012, 0.03, 0.012, dark, -0.0277, 0.062, 0.012);                     // USB flap
      // the round objective housing bulging out at the front, with its lens
      tube(0.023, 0.04, black, 0.004, 0.05, -0.05, 28);
      tube(0.019, 0.014, dark, 0.004, 0.05, -0.074, 28, true);
      add(new THREE.TorusGeometry(0.0185, 0.0028, 10, 28), black, 0.004, 0.05, -0.081);
      add(new THREE.CircleGeometry(0.0165, 28), M.coat, 0.004, 0.05, -0.0745, 0, Math.PI);
    } else if (id === 'holo') {                          // boxy holographic sight with a square window
      clamp(0.085);
      box(0.044, 0.016, 0.095, black, 0, 0.012, 0.002);
      box(0.04, 0.008, 0.04, dark, 0, 0.022, 0.03);
      [-1, 1].forEach(k => {
        box(0.005, 0.03, 0.044, black, k * 0.0195, 0.033, -0.018);
        box(0.005, 0.008, 0.03, black, k * 0.018, 0.0485, -0.022, 0, 0, k * 0.6);
        knob(k * 0.0235, 0.012, 0.018, k);
        knob(k * 0.0235, 0.012, -0.004, k);
      });
      box(0.039, 0.005, 0.048, black, 0, 0.0505, -0.02);
      add(new THREE.PlaneGeometry(0.034, 0.028), M.glass, 0, 0.034, -0.03);
      tube(0.01, 0.046, dark, 0, 0.012, 0.049).rotation.set(0, 0, Math.PI / 2);    // battery cap
    } else if (id === 'kobra') {                  // long body, round window at the front
      clamp(0.11);
      box(0.026, 0.012, 0.11, black, 0, 0.014, 0.005);
      box(0.03, 0.008, 0.03, black, 0, 0.017, -0.036);
      add(new THREE.TorusGeometry(0.0185, 0.0045, 10, 24), black, 0, 0.038, -0.04);
      tube(0.0215, 0.022, M.thick, 0, 0.038, -0.04, 28, true);
      add(new THREE.CircleGeometry(0.016, 24), M.amber, 0, 0.038, -0.042);
      box(0.003, 0.006, 0.02, steel, 0.0145, 0.019, 0.01);
      knob(0.015, 0.014, 0.045, 1);
      knob(0, 0.021, 0.04, 0);
      [-0.02, 0.02].forEach(z => tube(0.0022, 0.002, steel, 0.0138, 0.022, z, 8).rotation.set(0, 0, Math.PI / 2));
    } else if (id === 'okp') {                    // open hooded lens on a tall bridge
      clamp(0.07);
      [-0.025, 0.022].forEach(z => box(0.01, 0.022, 0.009, black, 0, 0.018, z));
      box(0.02, 0.008, 0.075, black, 0, 0.029, 0.002);
      box(0.022, 0.006, 0.04, black, 0, 0.0255, 0.024);
      tube(0.019, 0.018, M.thick, 0, 0.042, -0.022, 28, true);                     // hood, seen from inside too
      add(new THREE.TorusGeometry(0.0175, 0.0022, 8, 28), black, 0, 0.042, -0.013);
      add(new THREE.CircleGeometry(0.015, 24), M.glass, 0, 0.042, -0.028);
      knob(0.012, 0.024, 0.03, 1);
    } else if (id === 'dot') {                    // closed tube
      clamp(0.055, 0.028);
      box(0.018, 0.012, 0.04, black, 0, 0.012, 0);
      tube(0.019, 0.085, M.thick, 0, 0.03, 0, 28, true);
      [-0.041, 0.041].forEach(z => add(new THREE.TorusGeometry(0.019, 0.0028, 8, 28), dark, 0, 0.03, z));
      add(new THREE.CircleGeometry(0.018, 24), M.glass, 0, 0.03, -0.036);
      knob(0.022, 0.03, 0, 1);
      knob(0, 0.052, 0, 0);
    } else if (id === 'reflex') {                 // tiny open window
      clamp(0.036, 0.026);
      box(0.028, 0.006, 0.038, black, 0, 0.009, 0);
      [-1, 1].forEach(k => box(0.003, 0.022, 0.006, black, k * 0.0125, 0.021, -0.015));
      box(0.028, 0.003, 0.006, black, 0, 0.032, -0.015);
      add(new THREE.PlaneGeometry(0.022, 0.019), M.glass, 0, 0.021, -0.015);
      knob(0.0145, 0.009, 0.006, 1);
    } else if (id === 'suppressor') {
      tube(0.021, 0.17, black, 0, 0, -0.085);
      [-0.012, -0.03, -0.14, -0.16].forEach(z => tube(0.0225, 0.007, steel, 0, 0, z));
      for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; box(0.003, 0.003, 0.09, dark, Math.cos(a) * 0.021, Math.sin(a) * 0.021, -0.085); }
      tube(0.007, 0.002, M.steel, 0, 0, -0.171);
    } else if (id === 'brake') {
      tube(0.017, 0.07, steel, 0, 0, -0.035);
      [-0.02, -0.038, -0.056].forEach(z => box(0.036, 0.012, 0.009, black, 0, 0, z));
    } else if (id === 'comp') {
      tube(0.013, 0.02, steel, 0, 0, -0.01);
      box(0.06, 0.028, 0.06, dark, 0, 0, -0.048);
      [-0.033, -0.055, -0.072].forEach(z => [-1, 1].forEach(k => box(0.004, 0.018, 0.011, black, k * 0.03, 0, z)));
      [-0.04, -0.06].forEach(z => box(0.012, 0.003, 0.01, black, 0, 0.015, z));
    } else if (id === 'laser' || id === 'glaser') {
      box(0.026, 0.026, 0.07, id === 'laser' ? black : M.tan, 0, 0, 0);
      box(0.012, 0.012, 0.045, dark, 0, 0.018, 0.004);
      tube(0.0055, 0.004, steel, 0, 0.004, -0.036);
      add(new THREE.CircleGeometry(0.0035, 12), new THREE.MeshBasicMaterial({ color: partOf(id).laser }), 0, 0.004, -0.0385, Math.PI);
      knob(0.0145, 0, 0.018, 1);
      [-0.02, 0.02].forEach(z => tube(0.002, 0.002, steel, 0.0135, -0.007, z, 8).rotation.set(0, 0, Math.PI / 2));
    } else if (id === 'light') {
      tube(0.0135, 0.07, black, 0, 0, 0.005);
      tube(0.018, 0.026, black, 0, 0, -0.04);
      [-0.005, 0.005, 0.015, 0.025].forEach(z => tube(0.0145, 0.004, dark, 0, 0, z));
      const lamp = new THREE.MeshBasicMaterial({ color: '#fff6d8' });
      lamp.userData.lamp = true;
      add(new THREE.CircleGeometry(0.0145, 20), lamp, 0, 0, -0.0535, Math.PI);
      tube(0.008, 0.008, steel, 0, 0, 0.044);
      box(0.012, 0.012, 0.03, dark, -0.012, 0, 0.005);
    } else if (id === 'bipod') {                  // as it looks on the bench, legs folded
      box(0.038, 0.017, 0.044, black, 0, -0.005, 0);
      [-1, 1].forEach(k => { tube(0.0064, 0.22, black, k * 0.022, -0.012, -0.11, 12); tube(0.009, 0.022, dark, k * 0.022, -0.012, -0.222, 12); });
    } else if (id === 'foregrip') {
      box(0.028, 0.012, 0.05, steel, 0, -0.006, 0);
      add(new THREE.CylinderGeometry(0.015, 0.013, 0.078, 12), black, 0, -0.05, 0);
      [-0.03, -0.045, -0.06, -0.075].forEach(y => add(new THREE.CylinderGeometry(0.016, 0.016, 0.004, 12), steel, 0, y, 0));
    } else if (id === 'mag40' || id === 'mag20') {
      const len = id === 'mag40' ? 0.13 : 0.07;
      box(0.022, len, 0.058, black, 0, 0, 0, -0.16);
      box(0.028, 0.012, 0.066, dark, 0, -len / 2 - 0.004, len * 0.08, -0.16);
      [-1, 1].forEach(k => box(0.002, len * 0.8, 0.01, dark, k * 0.012, 0, 0, -0.16));
    } else if (id === 'stockp') {                 // solid, with an adjustable cheek riser
      box(0.034, 0.05, 0.13, black, 0, -0.005, 0.005);
      box(0.03, 0.018, 0.08, dark, 0, 0.029, -0.005);
      box(0.026, 0.055, 0.05, black, 0, -0.05, 0.045);
      box(0.044, 0.125, 0.016, dark, 0, -0.02, 0.077);
      knob(0.019, 0.012, -0.02, 1);
    } else if (id === 'stockw') {                 // two rods and a butt plate
      [0.012, -0.03].forEach(y => tube(0.005, 0.13, dark, 0, y, 0.01));
      box(0.028, 0.06, 0.012, black, 0, -0.01, -0.05);
      box(0.03, 0.11, 0.014, black, 0, -0.025, 0.08);
    } else {
      box(0.046, 0.012, 0.1, M.tan, 0, 0, 0);
      [-0.04, -0.013, 0.013, 0.04].forEach(z => box(0.048, 0.014, 0.004, black, 0, 0, z));
    }
    g.userData.id = id;
    return NADE.merge(g);
  },

  // where a slot sits on a gun, or null if that gun can't take it
  mount: function (i, slot) {
    const r = RIFLES[i];
    if (slot === 'muzzle') return [0, r.muzzle[1], r.muzzle[2] + (r.device || 0)];      // takes the place of the factory device
    if (!r.pistol) return RIFLE_MOUNTS[i][slot] || null;
    if (slot === 'optic') return PISTOL_OPTIC[i - 4];
    return slot === 'side' && r.rail ? r.rail : null;
  },

  allowed: function (i, part) {
    if (!ATTACH.mount(i, part.slot) || (part.only !== undefined && part.only !== i)) return false;
    return !(RIFLES[i].pistol && part.slot === 'optic' && part.id !== 'reflex');   // pistols take the mini reflex
  },

  on: function (game, slot) {
    const chosen = game.save.mods[game.save.rifle];
    return chosen && chosen[slot] ? partOf(chosen[slot]) : null;
  },

  // ---------- put the saved parts on the gun and update what they do ----------
  fit: function (game) {
    if (!game.mods) return;
    const i = game.save.rifle, r = RIFLES[i], chosen = game.save.mods[i] || {};
    while (game.mods.children.length) game.mods.remove(game.mods.children[0]);
    Object.keys(chosen).forEach(slot => {
      const part = partOf(chosen[slot]);
      if (!part || !ATTACH.allowed(i, part) || slot === 'mag') return;     // a magazine is the gun's own, reshaped
      const mesh = part.id === 'bipod' ? new THREE.Group() : ATTACH.build(part.id);     // BIPOD.fit draws the working one
      mesh.userData.id = part.id;
      mesh.position.fromArray(ATTACH.mount(i, slot));
      if (slot === 'optic') mesh.add(OPTICS.reticle(part.id));
      if (r.pistol) mesh.scale.setScalar(slot === 'side' ? 0.6 : slot === 'optic' ? 0.85 : 0.65);
      mesh.userData.slot = slot;
      ATTACH.screws(mesh, part, 1);
      game.mods.add(mesh);
    });
    // an optic replaces the magnifying scope
    const sight = ATTACH.on(game, 'optic');
    const optic = sight && ATTACH.allowed(i, sight) ? sight : null;
    game.optic = optic;
    const model = game.models[i] && game.models[i].getObject3D('mesh');
    if (model) {
      // on the M4 the 'scope' part is the fold-down iron sights
      const scope = model.getObjectByName('scope'), stock = model.getObjectByName('stock'), mag = model.getObjectByName('magazine');
      const butt = ATTACH.on(game, 'buttstock'), ext = ATTACH.on(game, 'mag');
      if (scope) scope.visible = !optic;
      const device = model.getObjectByName('device');
      if (device) device.visible = !ATTACH.on(game, 'muzzle');
      if (stock) stock.visible = !(butt && ATTACH.allowed(i, butt));
      if (mag) mag.scale.y = ext && ATTACH.allowed(i, ext) ? ext.stretch : 1;
    }
    const eye = document.getElementById('scope').object3D;
    eye.visible = !r.pistol && !r.irons && !optic;
    if (optic) {
      const at = ATTACH.mount(i, 'optic'), k = r.pistol ? 0.85 : 1;
      eye.position.set(0, at[1] + OPTICS.WINDOWS[optic.id].y * k, at[2] + (OPTICS.WINDOWS[optic.id].eye || 0));
    } else eye.position.fromArray(r.eye);
    const muzzle = ATTACH.on(game, 'muzzle');
    const tip = muzzle ? ATTACH.mount(i, 'muzzle') : r.muzzle.slice();
    if (muzzle) tip[2] -= (muzzle.id === 'suppressor' ? 0.17 : 0.075) * (r.pistol ? 0.65 : 1);
    game.fx.muzzle.fromArray(tip);
    game.fx.flash.position.fromArray(tip);
    BIPOD.fit(game, i);
  },

  screws: function (mesh, part, depth) {
    let heads = mesh.userData.screws;
    const at = { optic: [[0.019, 0.005, -0.015], [0.019, 0.005, 0.02]], side: [[-0.015, 0.005, -0.02], [-0.015, 0.005, 0.02]],
      grip: [[0.016, -0.006, -0.015], [0.016, -0.006, 0.015]], stock: [[0.025, 0, -0.03], [0.025, 0, 0.03]] }[part.slot];
    if (!at) return;
    if (!heads) {
      heads = mesh.userData.screws = at.map(p => {
        const head = new THREE.Group();
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0038, 0.004, 10).rotateZ(Math.PI / 2), ATTACH.mats.steel);
        const slot = new THREE.Mesh(new THREE.BoxGeometry(0.001, 0.0012, 0.0062), ATTACH.mats.black);
        slot.position.x = (p[0] < 0 ? -1 : 1) * 0.0021;
        head.add(cap, slot);
        head.userData.home = p;
        head.position.set(p[0], p[1], p[2]);
        mesh.add(head);
        return head;
      });
    }
    heads.forEach(h => {
      const p = h.userData.home, side = p[0] < 0 ? -1 : 1;
      h.position.x = p[0] + side * (1 - depth) * 0.02;
      h.rotation.x = depth * 25;
    });
  },

  // ---------- the workbench ----------
  bench: function (game, wing, sign) {
    const Y = LOBBY.y;
    game.bench = PARTS.map((part, k) => {
      const mesh = ATTACH.build(part.id);
      const z = 7.02 + k * 0.232;
      mesh.position.set(-11.15, Y + (part.id === 'foregrip' ? 1.075 : part.slot === 'optic' ? 0.978 : 1.0), z);
      if (part.slot === 'muzzle') { mesh.rotation.y = Math.PI / 2; mesh.position.x -= 0.07; }
      mesh.scale.setScalar(1.5);        // shown a bit large so they are easy to pick out
      wing.add(mesh);
      sign(-10.955, k % 2 ? 0.72 : 0.83, z, Math.PI / 2, 0.31, 0.1, part.name);
      return { part: part, mesh: mesh };
    });
    // a drill and a screwdriver lying on the bench
    game.tools = [['drill', 11.5], ['driver', 11.75]].map(([kind, z], k) => {
      const mesh = ATTACH.tool(kind);
      const home = new THREE.Vector3(-11.25, Y + (kind === 'drill' ? 1.085 : 0.995), 6.75 - k * 0.22);
      mesh.position.copy(home);
      wing.add(mesh);
      return { kind: kind, mesh: mesh, home: home };
    });
    // drawers, a task lamp and parts bins
    const s = new Sculpt();
    const box = (x, y, z, w, h, d, c) => s.box(x, Y + y, z, w, h, d, c);
    [7.65, 9.1, 10.55].forEach(z => {
      box(-11.5, 0.62, z, 0.55, 0.5, 1.25, '#5d6a55');
      [0.78, 0.62, 0.46].forEach(y => { box(-11.215, y, z, 0.02, 0.13, 1.18, '#6d7b63'); box(-11.19, y + 0.02, z, 0.025, 0.02, 0.3, '#c3c7ca'); });
    });
    for (let i = 0; i < 9; i++) {
      box(-11.72, 1.05, 7.3 + i * 0.46, 0.18, 0.13, 0.36, i % 3 === 0 ? '#8a3b32' : i % 3 === 1 ? '#33566f' : '#8a7a3a');
      box(-11.625, 1.07, 7.3 + i * 0.46, 0.012, 0.035, 0.16, '#e4e0d2');
    }
    box(-11.75, 2.62, 9.1, 0.2, 0.07, 2.6, '#2b2e31');
    box(-11.7, 2.575, 9.1, 0.1, 0.02, 2.5, '#fff4d0');
    const mesh = s.mesh();
    mesh.material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: '#1c1a17' });
    wing.add(mesh, DECOR.pools([[-11.25, Y + 0.982, 9.1, 1.2, 3.8, '#5a4a2a', -Math.PI / 2], [-11.86, Y + 1.9, 9.1, 3.4, 1.6, '#4a3c20', 0, Math.PI / 2]], 0.5));
  },

  tool: function (kind) {
    const s = new Sculpt();
    if (kind === 'drill') {
      s.box(0, 0, 0.01, 0.05, 0.055, 0.11, '#d0a020');
      s.limb([0, 0, -0.045], [0, 0, -0.075], 0.017, 0.012, '#2a2c2f', 12);
      s.limb([0, -0.02, 0.03], [0, -0.09, 0.055], 0.018, 0.017, '#222', 10);
      s.box(0, -0.1, 0.06, 0.05, 0.03, 0.065, '#d0a020');
      s.box(0, -0.04, 0.0, 0.012, 0.025, 0.012, '#b23a30');
    } else {
      s.limb([0, 0, 0.02], [0, 0, 0.11], 0.015, 0.017, '#b23a30', 10);
      s.limb([0, 0, 0.11], [0, 0, 0.125], 0.017, 0.012, '#222', 10);
    }
    const group = new THREE.Group();
    const mesh = s.mesh();
    group.add(mesh);
    const bit = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.07, 8).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#c9ccd0', metalness: 0.6, roughness: 0.3 }));
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.0015, 0.012), shaft.material);
    tip.position.z = -0.038;
    bit.add(shaft, tip);
    bit.position.z = kind === 'drill' ? -0.11 : -0.015;
    group.add(bit);
    group.userData.bit = bit;
    return group;
  },

  setup: function (game) {
    const viz = document.getElementById('viz').object3D;
    game.mods = new THREE.Group();
    viz.add(game.mods);
    // laser beam and dot, flashlight spot: all cheap additive shapes, no real lights
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.0016, 0.0016, 1, 6, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -0.5),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    const dot = new THREE.Sprite(new THREE.SpriteMaterial({ map: DECOR.gradient('soft'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    const spot = new THREE.Mesh(new THREE.CircleGeometry(0.5, 28), new THREE.MeshBasicMaterial({ map: DECOR.gradient('soft'), color: '#fff0c8', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.2, 1.2, 14, 1, true).rotateX(Math.PI / 2).translate(0, 0, -0.6),
      new THREE.MeshBasicMaterial({ map: DECOR.gradient('beam'), color: '#fff0c8', transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    [beam, dot, spot, cone].forEach(o => { o.visible = false; game.el.object3D.add(o); });
    game.beamFx = { beam: beam, dot: dot, spot: spot, cone: cone };
    game.devicesOn = true;
    game.tool = null;
    game.pending = null;
    ATTACH.fit(game);
  },

  toggle: function (game) {
    const side = ATTACH.on(game, 'side');
    if (!side || !game.gunOut) return;
    NADE.buzz(game, 'off', 0.4, 30);
    game.devicesOn = !game.devicesOn;
    SFX.click(game, 700);
  },

  // ---------- picking things up with your free hand ----------
  grab: function (game) {
    if (!game.inLobby) return false;
    const hand = game.handPos(), me = game.rig.object3D.position;
    const near = (o, d) => hand.distanceTo(o.getWorldPosition(new THREE.Vector3())) < d;
    const tool = game.tools.find(t => near(t.mesh, 0.16));
    if (tool) {
      game.tool = tool;
      game.leftEl.object3D.add(tool.mesh);
      tool.mesh.position.set(0, tool.kind === 'drill' ? 0.05 : 0, tool.kind === 'drill' ? -0.02 : -0.05);
      tool.mesh.rotation.set(0, 0, 0);
      SFX.click(game, 600);
      return true;
    }
    const found = game.bench.find(b => near(b.mesh, 0.14));
    let id = found && found.part.id;
    if (!id && me.x < -8.5 && game.gunOut) {                // at the bench you can also take parts off your gun
      if (game.pending && near(game.pending.mesh, 0.1)) { id = game.pending.part.id; ATTACH.drop(game); }
      const on = !id && game.mods.children.find(m => m.userData.slot && near(m, 0.09));
      if (on) {
        id = on.userData.id;
        delete game.save.mods[game.save.rifle][on.userData.slot];
        game.store();
        ATTACH.fit(game);
        if (partOf(id).slot === 'mag') game.remag();
        SFX.ratchet(game);
      }
    }
    if (!id) return false;
    game.carried = { id: id, mesh: ATTACH.build(id) };
    game.leftEl.object3D.add(game.carried.mesh);
    SFX.click(game, 800);
    return true;
  },

  drop: function (game) {
    if (!game.pending) return;
    game.pending.mesh.parent.remove(game.pending.mesh);
    game.pending = null;
  },

  release: function (game) {
    if (game.tool) {
      const t = game.tool;
      game.tool = null;
      game.toolRack.add(t.mesh);
      t.mesh.position.copy(t.home);
      t.mesh.rotation.set(0, 0, 0);
    }
    const carried = game.carried;
    if (!carried) return;
    game.carried = null;
    game.leftEl.object3D.remove(carried.mesh);
    const part = partOf(carried.id), i = game.save.rifle;
    const at = ATTACH.mount(i, part.slot);
    if (!at || !game.gunOut) return;
    const spot = game.gun.object3D.localToWorld(new THREE.Vector3().fromArray(at));
    if (game.handPos().distanceTo(spot) > 0.22) return;
    if (!ATTACH.allowed(i, part)) { game.deny('off'); return; }
    ATTACH.drop(game);
    const mesh = ATTACH.build(part.id);
    mesh.position.fromArray(at);
    if (RIFLES[i].pistol) mesh.scale.setScalar(part.slot === 'side' ? 0.6 : part.slot === 'optic' ? 0.85 : 0.65);
    document.getElementById('viz').object3D.add(mesh);
    SFX.click(game, 500);
    // muzzle devices twist on by themselves; everything else needs its screws tightened
    if (SNAPS.includes(part.slot)) {
      game.pending = { part: part, mesh: mesh, gun: i, progress: 0, turning: true };
      SFX.ratchet(game);
    } else {
      ATTACH.screws(mesh, part, 0);
      game.pending = { part: part, mesh: mesh, gun: i, progress: 0, turning: false };
    }
  },

  // trigger on the tool hand
  trigger: function (game) {
    const tool = game.tool;
    if (!tool) return false;
    tool.spin = 0.9;
    const pending = game.pending;
    if (tool.kind === 'drill') SFX.drill(game); else SFX.ratchet(game);
    if (pending && !pending.turning && game.handPos().distanceTo(pending.mesh.getWorldPosition(new THREE.Vector3())) < 0.24) pending.turning = true;
    return true;
  },

  tick: function (game, time, delta) {
    if (!game.mods) return;
    const dt = Math.min(delta, 50) / 1000;
    const tool = game.tool;
    if (tool && tool.spin > 0) {
      tool.spin -= dt;
      tool.mesh.userData.bit.rotation.z += dt * (tool.kind === 'drill' ? 38 : 9);
    }
    const p = game.pending;
    if (p) {
      if (p.gun !== game.save.rifle || !game.gunOut) ATTACH.drop(game);
      else if (p.turning) {
        p.progress = Math.min(1, p.progress + dt / 0.8);
        if (p.part.slot === 'muzzle') { p.mesh.rotation.z = p.progress * 18; p.mesh.position.z = ATTACH.mount(p.gun, 'muzzle')[2] - (1 - p.progress) * 0.04; }
        else ATTACH.screws(p.mesh, p.part, p.progress);
        if (p.progress >= 1) {
          (game.save.mods[p.gun] = game.save.mods[p.gun] || {})[p.part.slot] = p.part.id;
          game.store();
          ATTACH.drop(game);
          ATTACH.fit(game);
          if (p.part.slot === 'mag') game.remag();
          SFX.click(game, 900, 0.8);
          NADE.buzz(game, 'main', 0.7, 120);
        }
      }
    }
    ATTACH.devices(game, time);
  },

  devices: function (game, time) {
    const fx = game.beamFx, side = ATTACH.on(game, 'side');
    const live = side && game.devicesOn && game.hasGun() && !game.menuOpen && ATTACH.allowed(game.save.rifle, side);
    fx.beam.visible = fx.dot.visible = !!(live && side.laser);
    fx.spot.visible = fx.cone.visible = !!(live && side.light);
    LOOK.flash.flOn.value = live && side.light ? 1 : 0;
    // the lamp face itself shows whether it is switched on
    game.mods.children.forEach(m => m.traverse(c => { if (c.material && c.material.userData.lamp) c.material.color.set(live ? '#fffbe8' : '#35342f'); }));
    if (!live) return;
    const viz = document.getElementById('viz').object3D;
    viz.updateWorldMatrix(true, false);
    const mount = ATTACH.mount(game.save.rifle, 'side');
    const from = viz.localToWorld(new THREE.Vector3(mount[0], mount[1] + 0.004, mount[2] - 0.04));
    const q = viz.getWorldQuaternion(new THREE.Quaternion());
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    if (side.light) { LOOK.flash.flPos.value.copy(from); LOOK.flash.flDir.value.copy(dir); }
    // find what it lands on; every other frame is plenty
    game.beamTurn = !game.beamTurn;
    if (game.beamTurn || !game.beamHit) {
      const things = game.walls.map(w => w.object3D);
      if (game.inLobby) game.targets.forEach(t => things.push(t));
      else game.bots.forEach(b => { if (b.alive) things.push(b.el.object3D); });
      game.ray.set(from, dir);
      game.ray.far = 60;
      const hit = game.ray.intersectObjects(things, true)[0];
      game.ray.far = Infinity;
      let length = hit ? hit.distance : 60;
      if (game.woods) length = Math.min(length, WOODS.ray(from, dir, 60));
      let normal = hit && hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : null;
      // floor, and the bunker's walls and ceiling
      if (from.y < -100) {
        for (let d = 0.2; d < length; d += 0.2) {
          const x = from.x + dir.x * d, y = from.y + dir.y * d - LOBBY.y, z = from.z + dir.z * d;
          if (y < 0 || y > 4 || !NADE.open(game, x, z)) { length = d - 0.2; normal = y < 0 ? new THREE.Vector3(0, 1, 0) : dir.clone().negate(); break; }
        }
      } else if (dir.y < 0 && -from.y / dir.y < length) { length = -from.y / dir.y; normal = new THREE.Vector3(0, 1, 0); }
      game.beamHit = { length: length, normal: normal };
    }
    const len = game.beamHit.length, end = from.clone().addScaledVector(dir, len);
    if (side.laser) {
      fx.beam.position.copy(from);
      fx.beam.quaternion.copy(q);
      fx.beam.scale.z = len;
      fx.beam.material.color.set(side.laser);
      fx.dot.material.color.set(side.laser);
      fx.dot.position.copy(end).addScaledVector(dir, -0.02);
      fx.dot.scale.setScalar(0.035 + len * 0.004);
    } else {
      fx.cone.position.copy(from);
      fx.cone.quaternion.copy(q);
      const normal = game.beamHit.normal || dir.clone().negate();
      fx.spot.position.copy(end).addScaledVector(normal, 0.015);
      fx.spot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
      fx.spot.scale.setScalar(0.3 + len * 0.32);
      fx.spot.material.opacity = 0.12;        // just the hot centre; the walls light themselves
      fx.spot.visible = len < 40;
    }
  }
};
