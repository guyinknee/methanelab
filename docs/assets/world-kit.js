/* Northwind world kit • metres, Y up, east +X, north -Z */
window.NorthwindKit = (() => {
  const V = (...a) => new THREE.Vector3(...a),
    PI = Math.PI,
    steel = 0x495d68,
    black = 0x243743,
    rust = 0xcf5524,
    orange = 0xff7025,
    gold = 0xf6ac22,
    white = 0xeae7db,
    blue = 0x34768a,
    silver = 0x9daeb3,
    red = 0xc73720;
  const names = {
    wellpad: "Producing well pad",
    tankbattery: "Tank battery",
    compressor: "Compressor station",
    yard: "Training yard",
  };
  let decal = null,
    soil = null,
    paint = null,
    thermal = false,
    palette = 0,
    air = 8,
    solar = 9,
    skyTemp = -30,
    sky,
    materials = new Map(),
    geos = new Map(),
    objects = new Set(),
    plumes = [],
    rng = 1;
  // One weather input per site for every shader variant, including instanced steel.
  const solarUniform = { value: solar },
    airUniform = { value: air };
  function rand() {
    rng = (Math.imul(1664525, rng) + 1013904223) >>> 0;
    return rng / 4294967296;
  }
  function geom(k, create) {
    if (!geos.has(k)) geos.set(k, create());
    return geos.get(k);
  }
  function texture(w, h, draw) {
    let c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    draw(c.getContext("2d"), w, h);
    let t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }
  function mat(c, temp = 0, map = null) {
    const key = [c, temp, map?.uuid].join("/");
    if (materials.has(key)) return materials.get(key);
    let m = new THREE.MeshStandardMaterial({
      color: c,
      roughness: map ? 0.86 : 0.56,
      metalness: map ? 0 : 0.23,
      map,
    });
    const h = new THREE.MeshLambertMaterial({ color: 0xffffff });
    h.onBeforeCompile = (s) => {
      s.uniforms.offset = { value: temp };
      s.uniforms.sunHeat = solarUniform;
      s.uniforms.airTemp = airUniform;
      s.fragmentShader =
        "uniform float offset,sunHeat,airTemp;\n" +
        s.fragmentShader
          .replace(
            "#include <opaque_fragment>",
            `
 float d=clamp(reflectedLight.directDiffuse.r*1.35,0.,1.);
 float t=airTemp+offset+sunHeat*d;
 gl_FragColor=vec4(vec3(clamp((t+50.)/240.,0.,1.)),1.);
 `,
          )
          .replace("#include <tonemapping_fragment>", "")
          .replace("#include <colorspace_fragment>", "")
          .replace("#include <fog_fragment>", "");
    };
    m.userData.hot = h;
    materials.set(key, m);
    return m;
  }
  function setThermal(on, p = 0) {
    thermal = on;
    palette = p;
    objects.forEach((o) => {
      let m = o.userData.base;
      if (m) o.material = on ? m.userData.hot : m;
    });
    if (sky) sky.material.uniforms.thermal.value = on ? 1 : 0;
    if (decal) decal.visible = !on;
    plumes.forEach((q) => (q.mesh.visible = on || q.kind === "steam" || !!q.color));
  }
  function reset() {
    if (sky) {
      sky.material.dispose();
      sky.geometry.dispose();
    }
    if (decal) decal.dispose();
    decal = null;
    objects.forEach((o) => {
      if (o.isInstancedMesh) o.dispose();
      if (o.userData.disposable) o.geometry.dispose();
    });
    objects.clear();
    plumes.forEach((p) => {
      p.mesh.geometry.dispose();
      p.mesh.material.dispose();
    });
    plumes = [];
    sky = null;
    thermal = false;
  }
  function group(parent, x = 0, y = 0, z = 0) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent?.add(g);
    return g;
  }
  function obj(g, geo, m, x, y, z) {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    g.add(o);
    o.userData.base = m;
    objects.add(o);
    return o;
  }
  function box(g, x, y, z, w, h, d, c, t, map) {
    let o = obj(
      g,
      geom("b", () => new THREE.BoxGeometry()),
      mat(c, t, map),
      x,
      y,
      z,
    );
    o.scale.set(w, h, d);
    return o;
  }
  function cyl(g, x, y, z, r, h, c, axis = "y", t = 0, n = 16) {
    let o = obj(
      g,
      geom("c" + n, () => new THREE.CylinderGeometry(1, 1, 1, n)),
      mat(c, t),
      x,
      y,
      z,
    );
    o.scale.set(r, h, r);
    if (axis === "x") o.rotation.z = PI / 2;
    if (axis === "z") o.rotation.x = PI / 2;
    return o;
  }
  function ball(g, x, y, z, r, c, t = 0) {
    let o = obj(
      g,
      geom("s", () => new THREE.SphereGeometry(1, 16, 10)),
      mat(c, t),
      x,
      y,
      z,
    );
    o.scale.setScalar(r);
    return o;
  }
  function line(g, a, b, r, c, t = 0) {
    let v = V(...b).sub(V(...a)),
      o = cyl(
        g,
        ...V(...a)
          .addScaledVector(v, 0.5)
          .toArray(),
        r,
        v.length(),
        c,
        "y",
        t,
        8,
      );
    o.quaternion.setFromUnitVectors(V(0, 1, 0), v.normalize());
    return o;
  }
  function ring(g, x, y, z, r, c, axis = "y", tube = 0.018) {
    let o = obj(
      g,
      geom("r" + r + "/" + tube, () => new THREE.TorusGeometry(r, tube, 6, r > 3 ? 96 : 32)),
      mat(c),
      x,
      y,
      z,
    );
    if (axis === "y") o.rotation.x = PI / 2;
    if (axis === "x") o.rotation.y = PI / 2;
    return o;
  }
  const plates = new Map();
  function plate(g, x, y, z, w, h, txt, bg = "#193442", fg = "white") {
    let k = txt + bg + fg;
    if (!plates.has(k))
      plates.set(
        k,
        texture(512, 128, (ctx) => {
          ctx.fillStyle = bg;
          ctx.fillRect(0, 0, 512, 128);
          ctx.strokeStyle = fg;
          ctx.lineWidth = 4;
          ctx.strokeRect(8, 8, 496, 112);
          ctx.fillStyle = fg;
          ctx.font = "bold 76px Arial";
          ctx.textAlign = "center";
          ctx.fillText(txt, 256, 90, 465);
        }),
      );
    return box(g, x, y, z, w, h, 0.016, 0xffffff, 0, plates.get(k));
  }
  function batch(root) {
    root.updateWorldMatrix(true, true);
    const inv = root.matrixWorld.clone().invert(),
      b = new Map();
    function visit(o) {
      if (o.userData.dynamic || o.userData.component) return;
      if (o.isMesh && o.userData.base && !o.isInstancedMesh) {
        let k = o.material.uuid + o.geometry.uuid;
        if (!b.has(k)) b.set(k, []);
        b.get(k).push(o);
      }
      o.children.forEach(visit);
    }
    visit(root);
    for (let list of b.values()) {
      if (list.length < 2) continue;
      let m = new THREE.InstancedMesh(list[0].geometry, list[0].material, list.length);
      m.userData.base = list[0].material;
      m.castShadow = m.receiveShadow = true;
      list.forEach((o, i) => {
        m.setMatrixAt(i, o.matrixWorld.premultiply(inv));
        objects.delete(o);
        o.removeFromParent();
      });
      root.add(m);
      objects.add(m);
    }
  }
  function pump(g, x, z, animate, small = false) {
    let p = group(g, x, 0, z);
    box(p, 0, 0.18, 0, 8.2, 0.36, 2.7, steel);
    for (let s of [-1, 1]) {
      for (let k of [-1, 1]) line(p, [s * 1.55, 0.35, k * 1.05], [0, 5.4, k * 0.42], 0.16, black);
      for (let j = 1; j < 4; j++)
        line(
          p,
          [-1.55 + j * 0.3, j + 0.4, s * (1.05 - j * 0.12)],
          [1.55 - j * 0.3, j + 0.4, s * (1.05 - j * 0.12)],
          0.055,
          steel,
        );
    }
    box(p, -2.5, 1, 0, 2.1, 1.4, 1.32, blue);
    box(p, -3.3, 1.66, 0, 1, 0.3, 1.42, steel);
    let beam = group(p, 0, 5.45, 0);
    beam.userData.dynamic = true;
    box(beam, 0, 0, 0, 8, 0.5, 0.56, black);
    for (let s of [-1, 1]) box(beam, 0, s * 0.27, 0, 8.1, 0.095, 0.85, steel);
    const shape = new THREE.Shape();
    shape.moveTo(3.2, 1.08);
    shape.lineTo(4.14, 1.26);
    shape.quadraticCurveTo(4.76, -0.1, 4.08, -2.05);
    shape.lineTo(3.56, -1.75);
    shape.lineTo(3.2, 1.08);
    obj(
      beam,
      geom(
        "horse",
        () =>
          new THREE.ExtrudeGeometry(shape, {
            depth: 0.72,
            bevelThickness: 0.045,
            bevelSize: 0.04,
            bevelSegments: 2,
          }),
      ),
      mat(orange),
      0,
      0,
      -0.36,
    );
    cyl(beam, 0, 0, 0, 0.34, 1.36, silver, "z");
    cyl(beam, 0, 0, 0, 0.23, 1.41, orange, "z");
    let crank = group(p, -2.75, 1.74, 0);
    crank.userData.dynamic = true;
    let rods = [];
    for (let s of [-1, 1]) {
      box(crank, 0, 0, s * 0.87, 2.45, 0.31, 0.26, orange);
      cyl(crank, -0.88, 0, s * 0.87, 0.61, 0.38, orange, "z");
      cyl(crank, 0, 0, s * 0.88, 0.18, 0.5, black, "z");
      let rod = cyl(p, 0, 0, s * 0.91, 0.081, 1, silver);
      rod.userData.dynamic = true;
      rods.push(rod);
      line(p, [-3.9, 0.22, s * 1.32], [-3.9, 1.4, s * 1.32], 0.038, gold);
      line(p, [-1, 0.22, s * 1.32], [-1, 1.4, s * 1.32], 0.038, gold);
      for (let y of [0.85, 1.38]) line(p, [-3.9, y, s * 1.32], [-1, y, s * 1.32], 0.034, gold);
    }
    let polished = cyl(p, 4.38, 3, 0, 0.041, 3, silver);
    polished.userData.dynamic = true;
    function tick(t) {
      let a = t * 1.05,
        b = -0.245 * Math.sin(a);
      beam.rotation.z = b;
      crank.rotation.z = a;
      let end = 5.45 + 4.32 * Math.sin(b);
      polished.position.y = (end + 1.22) / 2;
      polished.scale.y = end - 1.22;
      for (let o of rods) {
        let x = -2.75 + Math.cos(a) * 0.92,
          y = 1.74 + Math.sin(a) * 0.92,
          dx = -2.94 * Math.cos(b) - x,
          dy = 5.45 - 2.94 * Math.sin(b) - y;
        o.position.x = x + dx / 2;
        o.position.y = y + dy / 2;
        o.scale.y = Math.hypot(dx, dy);
        o.rotation.z = -Math.atan2(dx, dy);
      }
    }
    tick(0.6);
    if (animate) animate(tick);
    else p.traverse((o) => (o.userData.dynamic = false));
    return p;
  }
  function token(type) {
    let g = group();
    cyl(g, 0, 0.02, 0, 1.02, 0.08, 0xe9d7b3, "y", 0, 8);
    if (type === "wellpad") {
      for (let i of [-1, 1]) line(g, [i * 0.48, 0, 0], [0, 0.87, 0], 0.09, black);
      box(g, 0, 0.93, 0, 1.63, 0.15, 0.22, steel).rotation.z = 0.15;
      box(g, 0.77, 0.97, 0, 0.29, 0.6, 0.34, orange);
    } else if (type === "tankbattery") {
      for (let x of [-0.45, 0.38]) {
        cyl(g, x, 0.54, 0, 0.4, 1, white);
        cyl(g, x, 1, 0, 0.41, 0.1, blue);
      }
    } else {
      box(g, 0, 0.49, 0, 1.5, 0.87, 1.1, blue);
      box(g, 0, 0.96, 0, 1.62, 0.14, 1.22, white);
      for (let x of [-0.52, 0.52]) cyl(g, x, 1.21, 0, 0.125, 0.75, rust);
    }
    return g;
  }
  function createSite(type, opt = {}) {
    rng = 739;
    const terminal = type === "tankbattery" && opt.terminal;
    const walk = (opt.detail || "walk") === "walk",
      g = opt.detail === "map" ? token(type) : group(),
      components = [],
      colliders = [],
      climbSpots = [],
      anchors = {},
      targets = [],
      updates = [];
    const site = {
      group: g,
      type,
      siteId: opt.siteId || type,
      components,
      colliders,
      climbSpots,
      roofs: [],
      bound: terminal ? 26.6 : type === "yard" ? 9.6 : 16.6,
      anchors,
      targets,
      update(t) {
        updates.forEach((f) => f(t));
      },
      get(id) {
        return components.find((c) => c.id === id);
      },
      setState(id, state) {
        let c = this.get(id);
        if (c) {
          c.state = state;
          c.apply?.(state);
        }
      },
    };
    if (opt.detail === "map") return site;
    function block(x, z, w, d, h = 10) {
      colliders.push({ x, z, w: w / 2, d: d / 2, h });
    }
    function comp(id, label, x, y, z, category = "leak-prone", temp = 0, state = "In service") {
      let group3 = group(g, x, y, z);
      group3.userData.component = id;
      let anchor = (anchors[id] = V(x, y, z)),
        c = { id, label, type: id.replace(/\d+/g, ""), category, anchor, thermal: temp, state, group: group3 };
      components.push(c);
      return group3;
    }
    function last() {
      return components[components.length - 1];
    }
    function skid(x, z, w, d) {
      block(x, z, w, d, d >= 2.8 ? 2.24 : 1.88);
      box(g, x, 0.1, z, w, 0.2, d, steel);
      box(g, x, 0.22, z, w - 0.12, 0.05, d - 0.12, black);
      for (let s of [-1, 1]) box(g, x, 0.26, z + s * (d / 2 - 0.065), w, 0.14, 0.09, gold);
    }
    function flange(p, x, y, z, a = "x", r = 0.21) {
      cyl(p, x, y, z, r, 0.13, silver, a);
      cyl(p, x, y, z, r * 1.01, 0.019, black, a);
      if (walk)
        for (let i = 0; i < 8; i++) {
          let dx = r * 0.77 * Math.sin((i * PI) / 4),
            dy = r * 0.77 * Math.cos((i * PI) / 4);
          cyl(
            p,
            x + (a === "x" ? 0 : dx),
            y + (a === "y" ? 0 : dy),
            z + (a === "x" ? dx : a === "y" ? dy : 0),
            0.021,
            0.18,
            steel,
            a,
            0,
            6,
          );
        }
    }
    function valve(id, label, x, y, z, c = red) {
      let p = comp(id, label, x, y, z);
      ball(p, 0, -0.18, 0, 0.187, blue);
      cyl(p, 0, 0.022, 0, 0.042, 0.33, silver);
      cyl(p, 0, -0.06, 0, 0.112, 0.07, steel);
      ring(p, 0, 0.205, 0, 0.19, c, "y", 0.026);
      for (let a of [0, PI / 3, (2 * PI) / 3]) box(p, 0, 0.205, 0, 0.37, 0.026, 0.026, c).rotation.y = a;
      for (let s of [-1, 1]) flange(p, s * 0.26, -0.18, 0, "x", 0.165);
      return p;
    }
    function gauge(x, y, z) {
      cyl(g, x, y - 0.17, z, 0.02, 0.27, silver);
      cyl(g, x, y, z, 0.137, 0.088, black, "z");
      cyl(g, x, y, z + 0.046, 0.115, 0.01, white, "z");
      box(g, x + 0.02, y + 0.02, z + 0.055, 0.013, 0.11, 0.01, red).rotation.z = -0.65;
    }
    function vessel(x, z, len, id, label, temp = 3) {
      skid(x, z, len + 0.9, 1.98);
      for (let s of [-1, 1]) {
        box(g, x + s * len * 0.31, 0.63, z, 0.26, 0.82, 1.04, steel);
        ball(g, x + (s * len) / 2, 1.32, z, 0.67, white, temp).scale.x = 0.39;
        ring(g, x + s * len * 0.48, 1.32, z, 0.67, silver, "x", 0.036);
      }
      cyl(g, x, 1.32, z, 0.67, len, white, "x", temp, 32);
      plate(g, x, 1.46, z + 0.68, 1.18, 0.29, label);
      gauge(x + 0.62, 2.26, z);
      cyl(g, x - 0.6, 2.04, z, 0.085, 0.5, steel);
      flange(g, x - 0.6, 2.17, z, "y", 0.14);
      cyl(g, x, 0.71, z + 1, 0.096, len + 0.7, blue, "x");
      valve(id, label + " · dump valve", x + 0.42, 0.89, z + 1);
      for (let s of [-1, 1]) line(g, [x + s * len * 0.5, 0.71, z + 1], [x + s * len * 0.5, 1.27, z], 0.096, blue);
    }
    function tank(x, z, r, h, i, large = false) {
      if (!paint)
        paint = texture(1024, 512, (ctx, w, h) => {
          ctx.fillStyle = "#fffdf8";
          ctx.fillRect(0, 0, w, h);
          let grad = ctx.createLinearGradient(0, 0, 0, h);
          grad.addColorStop(0, "#5c493438");
          grad.addColorStop(0.08, "#edd3a308");
          grad.addColorStop(0.78, "#bc9e7220");
          grad.addColorStop(1, "#69482e65");
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, w, h);
          for (let j = 0; j < 3600; j++) {
            ctx.fillStyle = j % 3 ? "#6757410b" : "#ffffff14";
            ctx.fillRect(rand() * w, 0, rand() * 4, h);
          }
          for (let i = 0; i < 33; i++) {
            let x = rand() * w,
              y = rand() > 0.5 ? 0 : (Math.floor(rand() * 4) * h) / 4;
            let a = ctx.createLinearGradient(0, y, 0, y + 123);
            a.addColorStop(0, "#a45b2454");
            a.addColorStop(1, "#7b422000");
            ctx.fillStyle = a;
            ctx.fillRect(x, y, rand() * 3 + 0.8, 125);
          }
          for (let x = 0; x < w; x += 128) {
            ctx.fillStyle = "#77756738";
            ctx.fillRect(x, 0, 1, h);
            ctx.fillStyle = "#ffffff77";
            ctx.fillRect(x + 1, 0, 2, h);
          }
        });
      // Fixed access ladder and hoops on the outside of the shell.
      if (!terminal && (i === 1 || i === 5)) {
        let a = i === 5 ? 1 : -1;
        for (let s of [-1, 1]) cyl(g, x + a * (r + 0.12), h * 0.54, z + s * 0.27, 0.033, h * 1.08, steel);
        for (let y = 0.28; y < h + 0.2; y += 0.31) cyl(g, x + a * (r + 0.12), y, z, 0.024, 0.55, silver, "z");
        for (let y = 2.3; y < h + 0.58; y += 0.78) ring(g, x + a * (r + 0.5), y, z, 0.45, gold, "y", 0.026);
        for (let s of [-1, 1]) cyl(g, x + a * (r + 0.83), (h + 2.86) / 2, z + s * 0.31, 0.023, h - 1.72, gold);
      }
      block(x, z, 2 * r, 2 * r, h);
      colliders.at(-1).radius = r;
      let shell = cyl(g, x, h / 2, z, r, h, white, "y", 0, terminal ? 96 : 48);
      shell.userData.base = shell.material = mat(white, large ? 4 : 2, paint);
      cyl(g, x, 0.22, z, r + 0.026, 0.45, blue, "y", 1, 48);
      for (let y = 0.12; y <= h + 0.01; y += 1.46) ring(g, x, y, z, r + 0.009, silver, "y", 0.021);
      cyl(g, x, h, z, r + 0.06, 0.13, silver, "y", 4, 64);
      if (terminal) {
        const sign = group(g, x, h * 0.64, z);
        sign.rotation.y = -0.38;
        plate(sign, 0, 0, r + 0.033, 2.85, 0.77, "TK – 0" + i);
      } else plate(g, x, h * 0.65, z + r + 0.015, r * 1.18, 0.48, "TK – 0" + i);
      for (let k of [-1, 1]) {
        let dx = r * 0.54 * k;
        cyl(g, x + dx, h * 0.51, z + r * 0.852, 0.052, h * 0.99, steel);
        for (let y = 0.65; y < h; y += 1.42) cyl(g, x + dx, y, z + r * 0.852, 0.079, 0.09, silver);
      }
      let p = comp(
        "tank" + i + "-hatch",
        "Tank " + i + " · thief hatch",
        x + (terminal ? 2.2 : 0),
        h + 0.3,
        z + (terminal ? -1.2 : large ? 0.82 : 0.45),
        "vents by design",
        0,
        "Closed",
      );
      cyl(p, 0, -0.11, 0, 0.28, 0.27, steel);
      let lid = cyl(p, 0, 0.062, 0, 0.32, 0.09, orange);
      box(p, 0, 0.14, 0, 0.2, 0.095, 0.04, black);
      last().apply = (v) => {
        lid.rotation.x = v === "Open" ? 1.25 : 0;
        lid.position.y = v === "Open" ? 0.33 : 0.062;
      };
      let v = comp(
        "tank" + i + "-vent",
        "Tank " + i + " · pressure vent",
        x + (terminal ? 0.2 : 0.55),
        h + (terminal ? 1.28 : 0.71),
        z - (terminal ? 3.7 : 0.59),
        "vents by design",
      );
      cyl(v, 0, terminal ? -0.6 : -0.31, 0, 0.098, terminal ? 1.22 : 0.71, steel);
      if (terminal) {
        flange(v, 0, -1.09, 0, "y");
        flange(p, 0, -0.18, 0, "y", 0.34);
      }
      cyl(v, 0, 0.03, 0, 0.2, 0.145, blue);
      if (large) {
        let a = comp(
          "tank" + i + "-sampleport",
          "Tank " + i + " · sample port",
          x - (terminal ? 2 : 0.92),
          h + (terminal ? 0.54 : 0.31),
          z + (terminal ? 1.6 : 0.27),
        );
        cyl(a, 0, terminal ? -0.18 : -0.07, 0, 0.135, terminal ? 0.69 : 0.47, steel);
        if (terminal) {
          flange(a, 0, -0.355, 0, "y", 0.245);
          box(a, 0, 0.26, 0, 0.26, 0.096, 0.046, black);
        }
        cyl(a, 0, 0.19, 0, 0.18, 0.07, red);
        const dx = terminal ? 1.58 : 0.78,
          fz = z + Math.sqrt(r * r - dx * dx) + 0.19;
        const f = comp("tank" + i + "-foamgen", "Tank " + i + " · foam chamber", x + dx, h - 0.72, fz);
        box(f, 0, 0, 0, 0.39, 0.63, 0.42, red, 2);
        cyl(f, 0, 0.34, 0, 0.24, 0.081, silver, "y", 2);
        cyl(g, x + dx, (h - 1.01) / 2, fz, 0.083, h - 1.01, red);
        for (let y = 0.6; y < h - 1.3; y += 1.7) cyl(g, x + dx, y, fz, 0.112, 0.09, silver);
        const bx = x + (terminal ? 2.15 : 0),
          bz = z + r + (terminal ? 0.91 : 0.65);
        let b = comp("pipe-elbow-" + i, "Header elbow " + i, bx, 0.74, bz);
        ball(b, 0, 0, 0, 0.178, blue, 2);
        flange(b, 0, 0, -0.23, "z");
        let len = bz - z - Math.sqrt(r * r - (bx - x) ** 2) + 0.1;
        cyl(g, bx, 0.74, bz - len / 2, 0.135, len, blue, "z");
        let d = comp("header-flange-" + i, "Header flange " + i, bx + 0.61, 0.74, bz);
        flange(d, 0, 0, 0);
        box(g, bx - 0.44, 0.34, bz, 0.29, 0.66, 0.32, steel);
      }
    }
    function panel(x, z, n = 4) {
      block(x, z, 3, 0.48);
      box(g, x, 1.37, z, 3, 1.57, 0.16, steel);
      let p = comp(
        "pneumatics",
        "Pneumatic controllers",
        x,
        1.49,
        z + 0.16,
        "vents by design",
        0,
        n + " controllers",
      );
      box(p, 0, 0, -0.05, 2.91, 1.23, 0.07, silver);
      for (let i = 0; i < n; i++) {
        let a = -1.08 + (i % 5) * 0.54,
          b = 0.37 - Math.floor(i / 5) * 0.39;
        box(p, a, b, 0, 0.32, 0.29, 0.17, blue);
        cyl(p, a, b, 0.102, 0.092, 0.061, white, "z");
        box(p, a, b + 0.02, 0.139, 0.022, 0.073, 0.01, black).rotation.z = -0.4;
      }
      for (let a of [-1, 1]) box(g, x + a, 0.43, z, 0.12, 0.86, 0.13, black);
      plate(g, x, 2.21, z, 1.46, 0.27, "PC – 100");
    }
    function engine(x, z, i) {
      skid(x, z, 6.65, 2.86);
      let id = i === 1 ? "engine" : "engine-2",
        p = comp(id, "Unit " + i + " · lean-burn engine", x - 1, 1.27, z, "combustion", 55, "Running");
      box(p, 0, 0, 0, 3, 1.68, 1.7, blue, 55);
      for (let k = 0; k < 6; k++) {
        box(p, k * 0.46 - 1.16, 0.69, 0.8, 0.34, 0.65, 0.48, steel, 36).rotation.x = 0.28;
        box(p, k * 0.46 - 1.16, 1.02, 0.87, 0.37, 0.16, 0.52, silver, 40);
      }
      plate(p, 0, 0.03, 0.88, 1.44, 0.31, "LB – 480");
      for (let k = 0; k < 11; k++) box(g, x - 3, 0.61 + k * 0.135, z, 0.22, 0.064, 2, black, 15);
      cyl(g, x - 1, 2.55, z, 0.12, 2.7, steel, "x", 105);
      let e = comp(
        i === 1 ? "engine-exhaust" : "exhaust-2",
        "Unit " + i + " · exhaust stack",
        x - 1.9,
        4.52,
        z,
        "combustion",
        152,
      );
      cyl(e, 0, -0.96, 0, 0.16, 2.06, steel, "y", 152);
      cyl(e, 0, -1.08, 0, 0.29, 1.22, silver, "y", 109);
      cyl(e, 0, 0.051, 0, 0.13, 0.025, black, "y", 160);
      let fan = group(g, x - 3.15, 1.31, z);
      fan.userData.dynamic = true;
      ring(g, x - 3.18, 1.31, z, 0.78, silver, "x", 0.06);
      for (let k = 0; k < 3; k++) box(fan, 0, 0, 0, 0.08, 1.45, 0.15, silver).rotation.x = (k * PI) / 3;
      const motor = components.find((c) => c.id === id);
      updates.push((t) => {
        if (motor.state === "Running") fan.rotation.x = t * 5;
      });
      cyl(g, x + 1.19, 1.15, z, 0.56, 2.44, steel, "x", 18);
      for (let s of [-1, 1]) {
        cyl(g, x + 1.45, 1.23, z + s * 0.78, 0.42, 1.42, blue, "z", 23);
        ring(g, x + 1.45, 1.23, z + s * 1.33, 0.43, silver, "z", 0.044);
      }
      let cap = comp("cap-" + i, "Unit " + i + " · cylinder valve cap", x + 1.45, 1.29, z + 1.53);
      cyl(cap, 0, 0, 0, 0.43, 0.14, silver, "z", 16);
      cyl(cap, 0, 0, 0.09, 0.25, 0.11, blue, "z", 16);
      valve("packing-" + i, "Unit " + i + " · rod packing vent", x + 2.52, 1.52, z + 0.52);
      gauge(x + 1.45, 1.96, z + 0.91);
    }

    if (type === "wellpad" || type === "yard") {
      block(-4, 0, 8.3, 2.76);
      pump(g, -4, 0, (fn) =>
        updates.push((t) => {
          if (site.get("stuffing-box").state === "Running") fn(t);
        }),
      );
      let p = comp("stuffing-box", "Wellhead · stuffing box", 0.38, 1.52, 0, "leak-prone", 2, "Running");
      cyl(p, 0, -0.53, 0, 0.14, 1.93, blue);
      for (let y of [-1.12, -0.54, -0.14, 0.11]) flange(p, 0, y, 0, "y");
      cyl(p, 0, 0.23, 0, 0.116, 0.26, orange);
      gauge(0.7, 1.39, 0.1);
      cyl(g, 3, 0.97, 0, 0.107, 5.26, blue, "x");
      block(3, 0, 5.5, 0.31);
      let f = comp("flowline-flange", "Flowline flange", 2, 0.97, 0);
      flange(f, 0, 0, 0);
      vessel(6, -4, 3.34, "heater-valve", "H – 07", 58);
      let vent = comp("heater-vent", "Line heater · steam vent", 5, 4.83, -4, "vents by design", 39, "Firing");
      cyl(vent, 0, -1.53, 0, 0.156, 3.16, steel, "y", 61);
      flange(vent, 0, -0.55, 0, "y", 0.246);
      if (type !== "yard") {
        tank(-10, -8, 1.48, 4, 1);
        tank(-6.35, -8, 1.48, 4, 2);
        vessel(0.25, -7, 4.1, "separator", "V – 120");
        engine(-9, 7, 1);
        panel(10, -8, opt.controllers || 4);
        for (let i = 0; i < 3; i++) {
          let z = 1.75 + i * 1.38;
          cyl(g, 6.4, 0.91, z, 0.108, 5.2, blue, "x");
          valve("manifold-valve-" + (i + 1), "Manifold · valve " + (i + 1), 5 + i * 0.89, 1.09, z);
          for (let x of [3.8, 9]) {
            ball(g, x, 0.91, z, 0.15, steel);
            box(g, x, 0.42, z, 0.21, 0.84, 0.23, steel);
          }
        }
        for (let x of [3.8, 9]) cyl(g, x, 0.91, 3.14, 0.138, 2.95, steel, "z");
        block(6.4, 3.13, 5.6, 3.15);
        cyl(g, 9, 0.72, 0, 0.14, 6.5, steel, "z");
        let o = comp("open-line", "Open-ended line", 9, 1.21, 5.4);
        cyl(o, 0, -0.28, 0, 0.116, 0.72, steel);
        flange(o, 0, 0.04, 0, "y");
        cyl(o, 0, 0.12, 0, 0.089, 0.02, black);
        block(-13, -3, 1, 1);
        let fl = comp("flare", "Flare tip", -13, 8.5, -3, "combustion", 170, "Lit");
        cyl(fl, 0, -4.25, 0, 0.17, 8.5, steel);
        cyl(fl, 0, -0.24, 0, 0.24, 0.46, black, "y", 162);
        let flame = ball(fl, 0, 0.5, 0, 0.24, 0xff9a16, 176);
        flame.material.emissive.setHex(0xff5000);
        let cone = obj(
          fl,
          geom("flarecone", () => new THREE.ConeGeometry(0.235, 0.89, 13)),
          mat(0xffb52c, 172),
          0.24,
          0.98,
          0,
        );
        cone.rotation.z = -0.44;
        cone.material.emissive.setHex(0xf3760a);
        last().apply = (s) => {
          cone.visible = flame.visible = s === "Lit";
        };
        updates.push((t) => {
          flame.scale.y = 0.47 + 0.14 * Math.sin(t * 17);
          cone.scale.y = 1 + 0.23 * Math.sin(t * 14);
          flame.rotation.z = -0.36 + 0.1 * Math.sin(t * 11);
        });
        for (let a of [-1, 1]) line(g, [-13 + a * 1.25, 0, -3], [-13, 4, -3], 0.055, steel);
      }
    }
    if (type === "tankbattery") {
      // OGI uses terminal-scale tanks. The other scenarios reference five smaller production tanks.
      const spacing = terminal ? 16 : 4.5,
        radius = terminal ? 7 : 1.86,
        height = terminal ? 10 : 6,
        count = terminal ? 3 : 5,
        z = terminal ? -9 : -4,
        edge = ((count - 1) * spacing) / 2;
      for (let i = 1; i <= count; i++) {
        const x = (i - 1) * spacing - edge;
        tank(x, z, radius, height, i, true);
        if (!terminal) continue;
        const deck = height + 0.065,
          front = z + radius;
        // One caged ladder per tank, fixed to the wall, extending above the entry in the rail.
        const base = V(x, 0, front + 0.92),
          top = V(x, deck, front - 1.13);
        climbSpots.push({ base, top, label: "TK–0" + i });
        const frame = group(g, x, 0, front);
        for (let side of [-1, 1]) {
          box(frame, side * 0.355, (deck + 1.15) / 2, 0.23, 0.062, deck + 1.15, 0.081, gold);
          for (let y = 0.38; y < deck; y += 1.55) box(frame, side * 0.355, y, 0.084, 0.062, 0.081, 0.32, steel);
          for (let h of [0.55, 1.1])
            line(frame, [side * 0.355, deck + h, 0.23], [side * 0.69, deck + h, -0.09], 0.033, gold);
        }
        for (let y = deck - 0.1; y > 0.16; y -= 0.304) cyl(frame, 0, y, 0.24, 0.026, 0.71, silver, "x");
        // Open-backed hoops leave the upper landing clear.
        for (let j = 0; j <= 10; j++) {
          const a = (Math.PI * j) / 10;
          const pt = (t, y) => [0.42 * Math.cos(t), y, 0.25 + 0.77 * Math.sin(t)];
          if (j % 2 === 0) line(frame, pt(a, 2.33), pt(a, deck + 1.08), 0.022, gold);
          if (j < 10)
            for (let k = 0; k <= 10; k++) {
              const y = 2.33 + ((deck - 1.25) * k) / 10;
              line(frame, pt(a, y), pt(a + Math.PI / 10, y), 0.026, gold);
            }
        }
        plate(frame, -1.35, 1.74, 0.03, 1.36, 0.36, "LADDER  0" + i, "#ffb727", "#172a38");
        box(frame, 0, 0.038, 0.94, 1.63, 0.076, 1.72, steel);
        for (let j = -6; j <= 6; j++) box(frame, j * 0.116, 0.081, 0.94, 0.026, 0.012, 1.66, silver);
        box(frame, 0, deck + 0.01, -0.76, 1.4, 0.022, 1.46, steel);
        for (let s of [-1, 1]) box(frame, s * 0.675, deck + 0.03, -0.76, 0.052, 0.016, 1.45, gold);
        // Walkable roof, continuous toe board, twin rails and openings to the connecting bridges.
        const roof = { x, z, r: radius, deck, ladder: climbSpots.at(-1) };
        site.roofs.push(roof);
        const pt = (j, h) => [
          x + (radius - 0.092) * Math.sin((j * Math.PI) / 32),
          deck + h,
          z + (radius - 0.092) * Math.cos((j * Math.PI) / 32),
        ];
        for (let j = 0; j < 64; j++) {
          if (j % 2 === 0 && j !== 0 && !(j === 16 && i < count) && !(j === 48 && i > 1))
            line(g, pt(j, 0.03), pt(j, 1.09), 0.034, gold);
          if (j === 63 || j === 0 || (i < count && (j === 15 || j === 16)) || (i > 1 && (j === 47 || j === 48)))
            continue;
          for (let h of [0.055, 0.56, 1.09])
            line(g, pt(j, h), pt(j + 1, h), h < 0.1 ? 0.055 : 0.031, h < 0.1 ? steel : gold);
        }
        for (let j of [1, 63, 15, 17, 47, 49]) line(g, pt(j, 0.05), pt(j, 1.09), 0.034, gold);
        for (let rr of [3.7, 6.25]) ring(g, x, deck + 0.002, z, rr, steel, "y", 0.009);
        for (let dx of [-4.5, -1.5, 1.5, 4.5]) {
          let len = Math.sqrt(radius * radius - dx * dx) * 1.91;
          box(g, x + dx, deck + 0.001, z, 0.019, 0.006, len, steel);
        }
        if (i < count) {
          const cx = x + spacing / 2;
          box(g, cx, deck - 0.064, z, 2.8, 0.144, 1.45, steel);
          for (let j = -11; j <= 11; j++) box(g, cx + j * 0.12, deck + 0.02, z, 0.038, 0.022, 1.34, silver);
          for (let sign of [-1, 1])
            for (let h of [0.065, 0.56, 1.09]) box(g, cx, deck + h, z + sign * 0.676, 2.29, 0.066, 0.062, gold);
        }
        // Short header branches turn down before the ladder, leaving a clear approach.
        const q = x + 2.15;
        cyl(g, q + 1.73, 0.74, front + 0.91, 0.122, 4.76, blue, "x");
        for (let xx of [q - 0.65, q + 4.11]) {
          ball(g, xx, 0.74, front + 0.91, 0.128, blue);
          cyl(g, xx, 0.37, front + 0.91, 0.122, 0.74, blue);
          flange(g, xx, 0.28, front + 0.91, "y", 0.175);
        }
        block(q + 1.73, front + 0.91, 4.84, 0.3, 0.9);
      }
      if (terminal) {
        for (let bz of [-17.9, 1.15]) {
          let start = -24.7;
          for (let end of bz > 0 ? [-17.1, -1.1, 14.9, 24.7] : [24.7]) {
            box(g, (end + start) / 2, 0.18, bz, end - start, 0.36, 0.19, steel);
            start = end + 2.2;
          }
        }
        for (let sx of [-24.7, 24.7]) box(g, sx, 0.18, -8.38, 0.19, 0.36, 19.22, steel);
      } else {
        for (let bz of [-7.5, -0.42]) box(g, 0, 0.22, bz, 24, 0.44, 0.18, steel);
        for (let x of [-12, 12]) box(g, x, 0.23, -4, 0.18, 0.46, 7, steel);
        cyl(g, 0.38, 0.74, -1.49, 0.122, 20, blue, "x");
        box(g, 0, 6.13, -4.19, 22.1, 0.14, 1.26, steel);
        for (let x = -10.8; x < 11; x += 1.2) box(g, x, 6.7, -4.83, 0.052, 1.1, 0.052, gold);
        for (let h of [6.71, 7.25]) box(g, 0, h, -4.83, 22, 0.046, 0.046, gold);
      }
      skid(4, 5, 4.4, 2.2);
      let pump1 = comp("transfer-pump", "Transfer pump seal", 4, 1.02, 5);
      cyl(pump1, 0, 0, 0, 0.63, 2.8, blue, "x", 22);
      for (let i = 0; i < 9; i++) ring(g, 3.1 + i * 0.19, 1.02, 5, 0.631, silver, "x");
      cyl(g, 0, 1.08, 4, 0.12, 12, steel, "x");
      block(0, 4, 12, 0.38);
      for (let i = 0; i < 2; i++) valve("lact-" + i, "LACT valve " + (i + 1), -1 + i * 2, 1.26, 4);
      valve("steam-line-valve", "Steam line valve", -4.86, 1.26, 4);
      let hot = comp("hot-pipe-section", "Heated pipe", -3, 1.16, 4, "combustion", 63);
      cyl(hot, 0, 0, 0, 0.19, 1.5, silver, "x", 63);
      panel(9, 4);
      vessel(-5, 8, 3.2, "vru", "VRU – 03", 24);
      site.get("vru").label = "Vapour recovery unit";
      site.get("vru").state = "Running";
    }
    if (type === "compressor") {
      engine(-5, -2, 1);
      engine(4, -2, 2);
      tank(-10, -9, 1.37, 3.6, 1);
      tank(-6.66, -9, 1.37, 3.6, 2);
      vessel(-7, 5, 4, "scrubber", "S – 210");
      panel(10, -7);
      skid(1, -8, 6.6, 2.9);
      let fan = comp("cooler", "Discharge cooler fans", 1, 2.76, -8, "combustion", 49);
      box(fan, 0, -0.51, 0, 6, 1, 2.7, steel, 43);
      for (let s of [-1, 1]) {
        let x = 1 + s * 1.49;
        box(g, x, 1, -8, 0.28, 2, 2, black);
        ring(g, x, 2.86, -8, 1.23, silver, "y", 0.08);
        let f = group(g, x, 2.87, -8);
        f.userData.dynamic = true;
        for (let i = 0; i < 4; i++) box(f, 0, 0, 0, 2.28, 0.054, 0.22, white).rotation.y = (i * PI) / 4;
        updates.push((t) => (f.rotation.y = t * 3));
      }
      for (let j = 0; j < 9; j++) box(g, 1, 1.8 + j * 0.11, -6.63, 5.88, 0.047, 0.09, silver);
      cyl(g, 5.9, 0.91, 4, 0.13, 6.1, blue, "x");
      block(5.9, 4, 6.2, 0.5);
      valve("fuel", "Fuel gas control", 4, 1.09, 4);
      valve("blowdown-valve", "Blowdown isolation valve", 7, 1.09, 4);
      let st = comp("blowdown", "Blowdown vent stack", 9, 7.6, 4, "vents by design");
      cyl(st, 0, -3.8, 0, 0.18, 7.6, steel);
      for (let i = -6; i < 0; i += 2) flange(st, 0, i, 0, "y", 0.25);
      let de = comp("dehydrator", "Glycol dehydrator · still vent", 0.15, 3.84, 6, "vents by design", 21);
      cyl(de, 0, -2.26, 0, 0.69, 3.14, blue);
      cyl(de, 0, -0.38, 0, 0.14, 0.79, silver);
      plate(g, 0.15, 1.83, 6.7, 1.02, 0.25, "TEG – 01");
      block(0.15, 6, 1.44, 1.44);
    }
    if (type !== "yard") {
      // Low process lines, pipe sleepers and hazard boards.
      function pipeRun(points, c, r = 0.082) {
        for (let j = 1; j < points.length; j++) {
          let a = points[j - 1],
            b = points[j];
          line(g, a, b, r, c);
          ball(g, ...b, r * 1.07, c);
          let n = Math.floor(Math.hypot(a[0] - b[0], a[2] - b[2]) / 2.2);
          for (let i = 1; i <= n; i++) {
            let k = i / (n + 1),
              x = a[0] + (b[0] - a[0]) * k,
              z = a[2] + (b[2] - a[2]) * k;
            box(g, x, a[1] * 0.42, z, 0.32, a[1] * 0.84, 0.34, steel);
            box(g, x, a[1] - 0.073, z, 0.42, 0.066, 0.43, silver);
          }
        }
      }
      if (type === "wellpad") {
        pipeRun(
          [
            [5.6, 0.97, 0],
            [5.6, 0.32, 0],
            [5.6, 0.32, 1.75],
          ],
          blue,
          0.105,
        );
        pipeRun(
          [
            [3.8, 0.91, 1.75],
            [3.8, 0.91, -2.7],
            [3.8, 0.39, -2.7],
            [3.8, 0.39, -6],
            [2.1, 0.39, -6],
            [2.1, 0.75, -6],
          ],
          steel,
        );
        pipeRun(
          [
            [-1.9, 0.73, -6],
            [-1.9, 0.42, -6],
            [-10, 0.42, -6],
            [-10, 0.42, -6.73],
          ],
          blue,
        );
        pipeRun(
          [
            [-6.35, 0.42, -6],
            [-6.35, 0.42, -6.77],
          ],
          blue,
        );
        pipeRun(
          [
            [9, 0.72, 3.2],
            [9, 0.72, 5.4],
          ],
          steel,
          0.125,
        );
      } else if (type === "tankbattery") {
        if (terminal)
          pipeRun(
            [
              [5.8, 0, 4],
              [5.8, 1.08, 4],
            ],
            blue,
            0.111,
          );
        else
          pipeRun(
            [
              [10.3, 0.74, -1.5],
              [10.3, 0.74, 0.2],
              [10.3, 0.29, 0.2],
              [5.8, 0.29, 0.2],
              [5.8, 0.29, 4],
              [5.8, 1.08, 4],
            ],
            blue,
            0.111,
          );
        pipeRun(
          [
            [-5, 1.06, 4],
            [-5, 0.27, 4],
            [-5, 0.27, 7.5],
          ],
          silver,
          0.13,
        );
      } else {
        for (let x of [-5, 4])
          pipeRun(
            [
              [x, 1, -2],
              [x, 0.42, -3.7],
              [x, 0.42, -5.5],
              [1, 0.42, -5.5],
              [1, 2.14, -7],
            ],
            blue,
            0.13,
          );
        pipeRun(
          [
            [-9, 0.75, 6],
            [-11.8, 0.75, 6],
            [-11.8, 0.36, 6],
            [-11.8, 0.36, -2],
            [-8, 0.36, -2],
          ],
          steel,
          0.15,
        );
      }
      for (let [x, z] of [
        [terminal ? -21 : -14, 8],
        [13, terminal ? 8 : -11],
      ]) {
        cyl(g, x, 0.97, z, 0.053, 1.94, steel);
        plate(g, x, 1.76, z + 0.075, 1.82, 0.44, "⚠  CAUTION", "#ffc033", "#242c2e");
        plate(g, x, 1.32, z + 0.075, 1.82, 0.4, "GAS AREA", "#f9f7ed", "#27292c");
      }
    }
    const R = terminal ? 27 : type === "yard" ? 10 : 17;
    for (let j = -R; j <= R; j += 2) {
      for (let s of [-R, R]) {
        cyl(g, s, 0.72, j, 0.055, 1.44, silver);
        if (s < 0 || Math.abs(j) > 3) cyl(g, j, 0.72, s, 0.055, 1.44, silver);
      }
    }
    for (let y of [0.41, 0.93, 1.39]) {
      for (let s of [-1, 1]) {
        box(g, s * R, y, 0, 0.067, 0.069, R * 2, silver);
        box(g, (s * (R + 3)) / 2, y, R, R - 3, 0.065, 0.065, silver);
      }
      box(g, 0, y, -R, 2 * R, 0.07, 0.07, silver);
    }
    for (let i = 0; i < 12; i++) box(g, 0, 0.036, R - 1.5 + i * 0.13, 6, 0.062, 0.068, black);
    for (let x of [-6.3, -3.7]) cyl(g, x, 1.22, R, 0.068, 2.44, steel);
    plate(g, -5, 2.08, R - 0.11, 3.8, 0.87, opt.label || "Methane Field Lab", "#1e1e1e");
    plate(g, -5, 1.39, R - 0.11, 3.27, 0.46, "AUTHORIZED ENTRY", "#ee6619");
    cyl(g, R - 2, 1.63, -0.5, 0.079, 3.26, steel);
    box(g, R - 2, 1.36, -0.5, 0.84, 1.15, 0.52, white);
    box(g, R - 2, 3.28, -0.5, 1.94, 0.09, 1.24, black).rotation.x = 0.44;
    for (let j = 0; j < 6; j++)
      box(g, R - 2.76 + j * 0.31, 3.35, -0.5, 0.278, 0.022, 1.13, blue).rotation.x = 0.44;
    components.forEach((c) => {
      c.group.traverse((o) => {
        if (o.isMesh) {
          o.userData.id = c.id;
          targets.push(o);
        }
      });
      if (!c.apply) {
        c.group.visible = false;
        for (let o of c.group.children) {
          let copy = new THREE.Mesh(o.geometry, o.material);
          copy.position.copy(o.position).add(c.group.position);
          copy.quaternion.copy(o.quaternion);
          copy.scale.copy(o.scale);
          copy.userData.base = o.material;
          copy.castShadow = copy.receiveShadow = true;
          objects.add(copy);
          g.add(copy);
        }
      }
    });

    if (opt.quality !== 0 && colliders.length) {
      const shadowMat = geom("ambient", () => {
        let tex = texture(128, 128, (c, w, h) => {
          let gr = c.createRadialGradient(64, 64, 2, 64, 64, 64);
          gr.addColorStop(0, "#16150fff");
          gr.addColorStop(0.5, "#25190dc0");
          gr.addColorStop(1, "#16150f00");
          c.fillStyle = gr;
          c.fillRect(0, 0, w, h);
        });
        return new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.61, depthWrite: false });
      });
      decal = new THREE.InstancedMesh(
        geom("shadowQuad", () => new THREE.PlaneGeometry()),
        shadowMat,
        colliders.length,
      );
      colliders.forEach((b, i) => {
        let tr = new THREE.Object3D();
        tr.rotation.x = -PI / 2;
        tr.position.set(b.x, 0.012, b.z);
        tr.scale.set(b.w * 3.25 + 0.74, b.d * 3.25 + 0.74, 1);
        tr.updateMatrix();
        decal.setMatrixAt(i, tr.matrix);
      });
      g.add(decal);
    }
    batch(g);
    g.updateMatrixWorld(true);
    return site;
  }
  function createEnvironment(opt = {}) {
    rng = 5678;
    air = opt.air ?? 8;
    let cloudy = opt.weather === "cloudy",
      hot = opt.timeOfDay === "noon";
    solar = cloudy ? 1.5 : hot ? 15 : 7;
    skyTemp = cloudy ? air - 1 : -30;
    solarUniform.value = solar;
    airUniform.value = air;
    let g = group(),
      sun = new THREE.DirectionalLight(cloudy ? 0xf9fbff : 0xffedd1, cloudy ? 1.05 : 2.72);
    sun.position.set(18, hot ? 42 : 19, 14);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(opt.shadow || 2048);
    const extent = opt.terminal ? 34 : 26;
    Object.assign(sun.shadow.camera, {
      left: -extent,
      right: extent,
      top: extent,
      bottom: -extent,
      near: 1,
      far: 100,
    });
    sun.shadow.normalBias = 0.024;
    sun.shadow.bias = -0.00022;
    sun.shadow.radius = 2;
    g.add(sun, new THREE.HemisphereLight(0xe1f3ff, 0xdac5ad, cloudy ? 2.12 : 1.58));
    sky = new THREE.Mesh(
      new THREE.SphereGeometry(440, 36, 22),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          thermal: { value: 0 },
          cold: { value: (skyTemp + 50) / 240 },
          overcast: { value: cloudy ? 1 : 0 },
        },
        vertexShader:
          "varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
        fragmentShader: `
 varying vec3 v;uniform float thermal,cold,overcast;
 float h(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
 float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
 void main(){vec3 d=normalize(v);vec2 p=d.xz*3./max(.1,d.y+.16);float m=n(p)*.55+n(2.2*p)*.26+n(p*5.)*.13+n(p*11.)*.06;
 vec3 col=mix(vec3(.87,.92,.94),vec3(.20,.57,.86),smoothstep(-.05,.62,d.y));col=mix(col,vec3(.98,.975,.96),smoothstep(.53,.7,m)*.93);col=mix(col,vec3(.69+m*.28),overcast);gl_FragColor=vec4(mix(col,vec3(cold),thermal),1.);}`,
      }),
    );
    g.add(sky);
    let gravel = (soil ??= texture(1024, 1024, (c, w) => {
      c.fillStyle = "#bfb5a3";
      c.fillRect(0, 0, w, w);
      for (let i = 0; i < 97000; i++) {
        let a = rand(),
          b = rand() * w,
          d = rand() * w;
        c.fillStyle = rand() > 0.52 ? "#615948" : "#fff7ea";
        c.globalAlpha = 0.15 + rand() * 0.3;
        c.fillRect(b, d, 1 + a * 5, 1 + a * 3);
      }
      for (let j = 0; j < 2; j++) {
        c.globalAlpha = 0.1;
        c.fillStyle = "#655642";
        c.fillRect(180 + j * 280, 0, 56, w);
        for (let i = 0; i < w; i += 11) c.fillRect(180 + j * 280, i, 55, 5);
      }
    }));
    gravel.wrapS = gravel.wrapT = THREE.RepeatWrapping;
    const pad = opt.terminal ? 58 : 38;
    gravel.repeat.setScalar(pad / 7.6);
    box(g, 0, -0.16, 0, 390, 0.24, 390, 0xbaab79, 4);
    box(g, 0, -0.07, 0, pad, 0.14, pad, white, 3, gravel);
    box(g, 0, -0.05, 73, 6, 0.084, 146 - pad, 0xc6b495, 3);
    for (let band = 0; band < 3; band++) {
      const hill = new THREE.PlaneGeometry(1, 1, 160, 8),
        p = hill.attributes.position;
      for (let i = 0; i < p.count; i++) {
        let a = (p.getX(i) + 0.5) * 2 * PI,
          u = p.getY(i) + 0.5;
        let h =
          (9 +
            band * 8 +
            Math.sin(a * 8 + band) * 3 +
            Math.sin(a * 19) * 2 +
            Math.cos(a * 49) * 0.8 +
            Math.sin(a * 4 + band) * 5) *
          u;
        let d = 69 + band * 40 + u * 28 + Math.sin(a * 11) * 3;
        p.setXYZ(i, d * Math.sin(a), h - 3, d * Math.cos(a));
      }
      hill.computeVertexNormals();
      let m = mat([0xb5a474, 0x838776, 0x566e80][band]);
      m.side = m.userData.hot.side = THREE.DoubleSide;
      let ridge = obj(g, hill, m, 0, 0, 0);
      ridge.castShadow = false;
      ridge.userData.disposable = true;
    }
    for (let i = 0; i < 640; i++) {
      let x = rand() * 150 - 75,
        z = rand() * 150 - 75;
      if (Math.max(Math.abs(x), Math.abs(z)) < pad / 2 || Math.abs(x) < 4) continue;
      let r = 0.12 + rand() * 0.57;
      let o = obj(
        g,
        geom("rock", () => new THREE.DodecahedronGeometry(1)),
        mat([0x888445, 0x989154, 0x847f54, 0xbc9e66][i % 4]),
        x,
        0.06,
        z,
      );
      o.scale.set(r * 1.3, r * 0.72, r);
    }
    for (let i = 0; i < 6; i++) pump(g, Math.sin(i * 2.4) * 65, Math.cos(i * 2.4) * 66);
    for (let i = 0; i < 320; i++) {
      let a = rand() * PI * 2,
        d = pad / 2 + rand() * 9,
        x = Math.sin(a) * d,
        z = Math.cos(a) * d;
      if (Math.max(Math.abs(x), Math.abs(z)) < pad / 2 - 0.6 || Math.abs(x) < 4) continue;
      let h = 0.22 + rand() * 0.53;
      for (let j = 0; j < 6; j++) {
        let b = j * 1.047;
        line(
          g,
          [x, 0, z],
          [x + 0.32 * Math.sin(b), h * (0.6 + 0.4 * rand()), z + 0.32 * Math.cos(b)],
          0.052,
          j % 2 ? 0x9a8b4c : 0xb6a365,
        );
      }
    }
    cyl(g, opt.terminal ? -23 : -14, 3.61, 10, 0.071, 7.22, silver);
    let sock = group(g, opt.terminal ? -23 : -14, 7.19, 10);
    sock.userData.dynamic = true;
    for (let i = 0; i < 6; i++)
      cyl(sock, 0.19 + i * 0.38, 0, 0, 0.39 - i * 0.041, 0.394, i % 2 ? white : orange, "x");
    batch(g);
    return {
      group: g,
      sun,
      fog: new THREE.FogExp2(cloudy ? 0xd8dce1 : 0xdde6e9, cloudy ? 0.013 : 0.0085),
      update(t, wind = opt.wind || { angle: 0, speed: 3 }) {
        sock.rotation.order = "YXZ";
        sock.rotation.y = -wind.angle;
        sock.rotation.z = -0.62 / (wind.speed || 2) + 0.056 * Math.sin(t * 6);
      },
    };
  }

  function createPlume(origin, kind = "methane", params = {}) {
    const count = params.count || 138,
      geo = new THREE.BufferGeometry(),
      attr = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    geo.setAttribute("position", attr);
    const values = new THREE.BufferAttribute(new Float32Array(count * 2), 2);
    geo.setAttribute("info", values);
    let uniforms = {
      surface: { value: null },
      resolution: { value: new THREE.Vector2() },
      hot: { value: 0 },
      gas: {
        value: (air + 50 + (kind === "steam" ? 56 : kind === "exhaust" ? 128 : kind === "shimmer" ? 45 : 0)) / 240,
      },
      strength: { value: 1 },
      scale: { value: 1 },
      tint: { value: new THREE.Color(params.color || 0xffffff) },
      force: { value: 0 },
    };
    let m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms,
      vertexShader: `
 attribute vec2 info;uniform float scale;varying float opacity;
 void main(){vec4 pos=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*pos;gl_PointSize=clamp(scale*info.x/max(.1,-pos.z),1.,420.);opacity=info.y;}`,
      fragmentShader: `uniform sampler2D surface;uniform vec2 resolution;uniform float hot,gas,strength,force;uniform vec3 tint;varying float opacity;
 void main(){
   float r=length(gl_PointCoord-.5)*2.;
   float a=opacity*strength*(1.-smoothstep(.06,1.,r));
   if(hot<.5){gl_FragColor=vec4(tint,a);return;}
   float bg=texture2D(surface,gl_FragCoord.xy/resolution).r;
   float delta=gas-bg;
   float contrast=min(1.,abs(delta)*48.);
   float value=force>.5?bg+(delta<0.?-.18:.18):gas;
   gl_FragColor=vec4(vec3(value),clamp(a*max(contrast,force),0.,1.));
 }`,
    });
    let mesh = new THREE.Points(geo, m);
    mesh.frustumCulled = false;
    mesh.position.copy(origin);
    mesh.visible = thermal || kind === "steam" || !!params.color;
    let q = {
      kind,
      mesh,
      origin,
      color: params.color,
      update(t, wind, camera, height, strength = 1, surface = null, force = false) {
        let a = wind.angle,
          sp = wind.speed,
          k = params.size || 1,
          jet = kind === "methane",
          sh = kind === "shimmer";
        uniforms.hot.value = surface ? 1 : 0;
        uniforms.surface.value = surface?.texture || null;
        if (surface) uniforms.resolution.value.set(surface.width, surface.height);
        uniforms.scale.value = height * camera.projectionMatrix.elements[5] * 0.5;
        uniforms.strength.value = strength;
        uniforms.force.value = +force;
        for (let i = 0; i < count; i++) {
          let u = (i / count + t * (sh ? 1.8 : jet ? 0.26 + sp * 0.035 : 0.56)) % 1,
            b = i * 57.89,
            phase = 12 * u - t * 3.3;
          let along = sh ? 0.22 * Math.cos(b) : u * (jet ? 3.45 * k + sp * 0.32 : 1.23),
            side =
              (0.45 * Math.sin(phase) + Math.sin(b) * 0.62 + Math.cos(phase * 2.7 + b) * 0.25) *
              (0.05 + u * 0.85) *
              k;
          let rise = jet
            ? 0.44 * (1 - Math.exp(-19 * u)) +
              u * (0.54 + 0.24 * Math.sin(phase) + 0.26 * Math.cos(b) + 0.135 * Math.sin(phase * 2.03 + b + t))
            : u * (sh ? 0.44 : 2.24);
          attr.setXYZ(
            i,
            along * Math.cos(a) - side * Math.sin(a),
            rise * k,
            along * Math.sin(a) + side * Math.cos(a),
          );
          values.setXY(
            i,
            (0.217 + u * (jet ? 1.07 : sh ? 0.63 : 1.05)) * k * (0.92 + 0.24 * Math.sin(b + t * 3)),
            ((Math.pow(1 - u, 1.53) *
              (0.27 + 0.11 * Math.cos(phase) + 0.064 * Math.sin(phase * 2.3 - t * 4)) *
              138) /
              count) *
              (jet ? 1.07 / Math.sqrt(k) : sh ? 0.095 : 0.21),
          );
        }
        attr.needsUpdate = values.needsUpdate = true;
      },
    };
    plumes.push(q);
    return q;
  }
  // Render raw radiometric values, composite gas with retained depth, then integrate camera history.
  function sensor(renderer) {
    // An 8-bit temperature buffer loses small differences at every alpha blend.
    const canFloat = renderer.extensions.has("EXT_color_buffer_float");
    let rt = (depthBuffer = false) =>
        new THREE.WebGLRenderTarget(1, 1, {
          depthBuffer,
          type: canFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
        }),
      sceneRT = rt(true),
      surface = rt(),
      prev = rt(),
      next = rt(),
      small = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
    small.setSize(12, 8);
    let screen = new THREE.Scene(),
      cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const u = {
      src: { value: null },
      history: { value: null },
      reference: { value: null },
      blend: { value: 1 },
      enhance: { value: 0 },
      pass: { value: 0 },
      time: { value: 0 },
      span: { value: 70 },
      level: { value: 10 },
      pal: { value: 0 },
      hs: { value: 0 },
      focus: { value: 1 },
      stepUV: { value: new THREE.Vector2() },
    };
    let quad = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        uniforms: u,
        vertexShader: "varying vec2 v;void main(){v=uv;gl_Position=vec4(position,1.);}",
        fragmentShader: `
 varying vec2 v;
 uniform sampler2D src,history,reference;
 uniform float time,span,level,focus,blend,enhance;
 uniform int pal,hs,pass; uniform vec2 stepUV;
 // Smooth shoulder preserves detail around ambient, even with sky or a hot stack in frame.
 float mapTemp(float t){float x=(t*240.-50.-level)/span;return .5+.51*x/(.32+abs(x));}
 void main(){
   float current=texture2D(src,v).r;
   if(pass==0){gl_FragColor=vec4(vec3(current),1.);return;}
   float base=texture2D(reference,v).r;
   // Store ONLY the residual against this frame's depth-tested background.
   // Geometry, shadows, palette and auto-ranging never enter the motion history.
   float residual=current-base;
   float prior=(texture2D(history,v).r-.5)*.5;
   if(pass==1){
     float mean=mix(prior,residual,blend);
     gl_FragColor=vec4(.5+2.*mean,0.,0.,1.);return;
   }
   vec2 b=stepUV*(1.-focus)*1.25;
   float sceneTone=mapTemp(base);
   if(focus<.98)sceneTone=mix(sceneTone,(mapTemp(texture2D(reference,v+b).r)+mapTemp(texture2D(reference,v-b).r))*.5,.34);
   float signal=residual*240.;
   // A soft response keeps internal density variations visible against the cold sky.
   if(abs(signal)>6.)signal=sign(signal)*(6.+sqrt(abs(signal)-6.));
   float gain=clamp(48./span,.55,2.8);
   float normal=sceneTone+sign(signal)*.39*(1.-exp(-abs(signal)*.169*gain));
   float motion=(residual-prior)*240.*smoothstep(0.,1.8,abs(signal));
   float strong=.50+(sceneTone-.50)*.68+sign(signal)*.38*(1.-exp(-abs(signal)*.31*gain))+
        .076*clamp(motion*gain,-1.,1.);
   float f=clamp(mix(normal,strong,enhance),.018,.982);
   vec3 col=vec3(pal==1?1.-f:f);
   if(pal==2){
     col=mix(vec3(.028,.018,.085),vec3(.25,.09,.43),smoothstep(.0,.31,f));
     col=mix(col,vec3(.75,.14,.26),smoothstep(.22,.58,f));
     col=mix(col,vec3(1.,.62,.08),smoothstep(.48,.8,f));
     col=mix(col,vec3(1.,.995,.87),smoothstep(.70,1.,f));
   }
   gl_FragColor=vec4(col*(1.-.10*dot(v-.5,v-.5)),1.);
 }`,
      }),
    );
    screen.add(quad);
    const lastPose = new THREE.Matrix4(),
      pose = new THREE.Matrix4();
    let lastTime = -10,
      lastPalette = -1,
      lastHS = false,
      lastSite = null;
    let frame = 0,
      level = air,
      span = 62,
      buf = new Uint8Array(384);
    function draw(target, pass) {
      u.pass.value = pass;
      renderer.setRenderTarget(target);
      renderer.render(screen, cam);
    }
    return {
      render(scene, camera, time, options = {}) {
        let w = renderer.domElement.width,
          h = renderer.domElement.height,
          k = Math.min(1, (options.width || 920) / w);
        w = Math.round(w * k);
        h = Math.round(h * k);
        pose.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        const dt = time - lastTime;
        const reset =
          lastSite !== sky ||
          dt > 0.3 ||
          dt < 0 ||
          w !== sceneRT.width ||
          h !== sceneRT.height ||
          !pose.equals(lastPose) ||
          palette !== lastPalette ||
          lastHS !== !!options.hs;
        if (lastSite !== sky || dt > 0.3 || dt < 0) frame = 0;
        lastTime = time;
        lastPose.copy(pose);
        lastSite = sky;
        lastPalette = palette;
        lastHS = !!options.hs;
        for (let r of [sceneRT, surface, prev, next]) r.setSize(w, h);
        let visible = plumes.map((p) => p.mesh.visible);
        plumes.forEach((p) => (p.mesh.visible = false));
        renderer.setRenderTarget(sceneRT);
        renderer.render(scene, camera);
        u.src.value = sceneRT.texture;
        u.reference.value = null;
        u.history.value = null;
        draw(surface, 0);
        if (frame++ % 7 === 0) {
          draw(small, 0);
          renderer.readRenderTargetPixels(small, 0, 0, 12, 8, buf);
          const temps = [];
          for (let i = 0; i < buf.length; i += 4) temps.push((buf[i] * 240) / 255 - 50);
          temps.sort((a, b) => a - b);
          // Trim isolated extreme pixels and keep the working range near the scene, not the sun or sky.
          const lo = Math.max(air - 11, Math.min(air, temps[6])),
            hi = Math.min(air + 23, Math.max(air + 3, temps[89]));
          const mix = frame === 1 ? 1 : 0.38;
          level += ((hi + lo) * 0.5 - level) * mix;
          span += (Math.max(18, hi - lo + 10) - span) * mix;
        }
        let bg = scene.background;
        scene.background = null;
        renderer.autoClear = false;
        renderer.setRenderTarget(sceneRT);
        let layer = camera.layers.mask;
        camera.layers.set(2);
        plumes.forEach((p, i) => {
          p.mesh.visible = visible[i];
          p.mesh.layers.set(2);
          p.update(
            time,
            options.wind || { angle: 0, speed: 3 },
            camera,
            h,
            options.strength?.(p) ?? 1,
            surface,
            options.force,
          );
        });
        renderer.render(scene, camera);
        camera.layers.mask = layer;
        plumes.forEach((p) => p.mesh.layers.set(0));
        scene.background = bg;
        renderer.autoClear = true;
        u.history.value = prev.texture;
        u.reference.value = surface.texture;
        u.blend.value = reset ? 1 : 1 - Math.exp(-Math.min(dt, 0.25) / 0.38);
        u.enhance.value = options.hs ? THREE.MathUtils.smoothstep(options.focus ?? 1, 0.48, 0.97) : 0;
        u.stepUV.value.set(1 / w, 1 / h);
        u.span.value = span * (options.span || 1);
        u.level.value = level;
        u.focus.value = options.focus ?? 1;
        u.hs.value = +!!options.hs;
        u.pal.value = palette;
        u.time.value = time;
        if (options.hs) {
          if (reset) {
            draw(next, 1);
            u.history.value = next.texture;
          } else draw(next, 1);
          [prev, next] = [next, prev];
        }
        draw(null, 2);
        return [Math.round(level - u.span.value / 2), Math.round(level + u.span.value / 2)];
      },
    };
  }
  return {
    version: "2.1.0",
    createSite,
    createEnvironment,
    createPlume,
    setThermal,
    sensor,
    reset,
    batch,
    names,
    group,
    box,
    cyl,
    line,
    V,
  };
})();
