const $ = (id) => document.getElementById(id),
  K = window.NorthwindKit,
  fmt = (n) => Number(n.toFixed(2)).toLocaleString("en-US"),
  esc = (s) => String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;"),
  svg = (d, n = 19) =>
    '<svg width="' +
    n +
    '" height="' +
    n +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    d +
    '"/></svg>',
  arrow = svg("M4 12h16m-7-7 7 7-7 7"),
  back = svg("M20 12H4m7-7-7 7 7 7"),
  closeIcon = svg("M6 6l12 12M6 18 18 6"),
  gear = svg(
    "M10 3h4l1 2 2 1 2-.2 2 3-1 2v2l1 2-2 3-2-.2-2 1-1 2h-4l-1-2-2-1-2 .2-2-3 1-2v-2L3 9l2-3 2 .2 2-1z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0",
  ),
  play = svg("M7 4l12 8-12 8z");
// Resolve from this script so the launcher and individual games work over file://.
const brandBase = new URL(".", document.currentScript.src);
function brand(link = "../index.html") {
  return `<a class="brand" href="${link}" aria-label="Highwood – Methane Field Lab home"><img src="${brandBase}Highwood_FullLogo_Dark.png" alt="Highwood Emissions Management"></a>`;
}
function header(title, controls = "") {
  return (
    '<header><div class="row">' +
    brand() +
    '<div class="sep"></div><b>' +
    title +
    '</b></div><div class="row">' +
    controls +
    "</div></header>"
  );
}
function btn(title, action, cls = "") {
  return '<button class="' + cls + '" onclick="' + action + '">' + title + "</button>";
}
function opts(a, v) {
  return a
    .map((x) => {
      let [id, name] = Array.isArray(x) ? x : [x, x];
      return '<option value="' + esc(id) + '" ' + (id == v ? "selected" : "") + ">" + esc(name) + "</option>";
    })
    .join("");
}
function modal(html, width = 510) {
  let d = $("modal");
  d.innerHTML = '<div class="stack">' + html + "</div>";
  d.style.width = "min(94vw," + width + "px)";
  if (!d.open) d.showModal();
}
function dismiss() {
  $("modal").close();
}
function toast(s) {
  document.querySelector(".toast")?.remove();
  let d = document.createElement("div");
  d.className = "toast";
  d.textContent = s;
  document.body.append(d);
  setTimeout(() => d.remove(), 2600);
}
function save(k, v) {
  try {
    localStorage.setItem("nw-" + k, JSON.stringify(v));
  } catch {}
}
function read(k, v) {
  try {
    return JSON.parse(localStorage.getItem("nw-" + k)) ?? v;
  } catch {
    return v;
  }
}
function csv(name, rows) {
  let a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(
      [
        "\ufeff" +
          rows.map((r) => r.map((x) => '"' + String(x ?? "").replaceAll('"', '""') + '"').join(",")).join("\r\n"),
      ],
      { type: "text/csv;charset=utf-8;" },
    ),
  );
  a.download = name + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
let audioCtx;
function tone(freq = 625, d = 0.09, v = 0.025) {
  if (!v) return;
  let ctx = (audioCtx ??= new AudioContext()),
    osc = ctx.createOscillator(),
    gain = ctx.createGain();
  osc.frequency.value = freq;
  osc.connect(gain).connect(ctx.destination);
  gain.gain.setValueAtTime(v, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + d);
  osc.start();
  osc.stop(ctx.currentTime + d);
}
function createStage() {
  if (K.version !== "2.1.0") throw Error("Kit version mismatch");
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" }),
    el = renderer.domElement,
    camera = new THREE.PerspectiveCamera(49, 1, 0.05, 600),
    scene = new THREE.Scene();
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  let sensor = K.sensor(renderer),
    ray = new THREE.Raycaster(),
    stage = {
      renderer,
      el,
      camera,
      scene,
      sensor,
      ray,
      ratio: 1,
      orbit: true,
      yaw: 0.46,
      pitch: 0.51,
      radius: 32,
      target: K.V(0, 1, 0),
      wind: { angle: 0.17, speed: 2.7 },
      mount() {
        if (!$("stage")) return;
        $("stage").append(el);
        this.resize();
      },
      resize() {
        if (!el.parentNode) return;
        let w = el.parentNode.clientWidth,
          h = el.parentNode.clientHeight;
        if (!w || !h) return;
        renderer.setPixelRatio(this.ratio);
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      },
      clear() {
        this.env?.sun.shadow.dispose();
        scene.clear();
        scene.fog = null;
        K.reset();
        this.site = null;
        this.env = null;
        this.effects = [];
      },
      load(type, opt = {}) {
        this.clear();
        this.env = K.createEnvironment(opt);
        scene.add(this.env.group);
        scene.fog = this.env.fog;
        this.site = K.createSite(type, { detail: "diorama", ...opt });
        scene.add(this.site.group);
        scene.updateMatrixWorld(true);
        this.mount();
        return this.site;
      },
      add(c, kind, options) {
        let p = K.createPlume(c.anchor || c, kind, options);
        this.effects.push(p);
        scene.add(p.mesh);
        return p;
      },
      look() {
        let d = this.radius * Math.cos(this.pitch);
        camera.position
          .set(Math.sin(this.yaw) * d, this.radius * Math.sin(this.pitch), Math.cos(this.yaw) * d)
          .add(this.target);
        camera.lookAt(this.target);
      },
      pick(x = 0, y = 0) {
        ray.setFromCamera({ x, y }, camera);
        let hit = ray.intersectObjects(this.site.targets, false)[0];
        return hit ? this.site.get(hit.object.userData.id) : null;
      },
      draw(t, opt = null) {
        if (this.orbit) this.look();
        this.env?.update(t, this.wind);
        this.site?.update(t);
        if (opt) return sensor.render(scene, camera, t, { wind: this.wind, ...opt });
        this.effects.forEach((q) => {
          if (q.mesh.visible) q.update(t, this.wind, camera, el.height);
        });
        renderer.render(scene, camera);
      },
    };
  new ResizeObserver(() => stage.resize()).observe(el);
  window.addEventListener("resize", () => stage.resize());
  let drag;
  el.onpointerdown = (e) => {
    if (!stage.orbit) return;
    el.setPointerCapture(e.pointerId);
    drag = [e.clientX, e.clientY, stage.yaw, stage.pitch];
  };
  function hit(e) {
    let r = el.getBoundingClientRect();
    return stage.pick((2 * (e.clientX - r.left)) / r.width - 1, 1 - (2 * (e.clientY - r.top)) / r.height);
  }
  el.onpointermove = (e) => {
    if (!stage.orbit) return;
    if (drag) {
      stage.yaw = drag[2] - (e.clientX - drag[0]) * 0.007;
      stage.pitch = Math.min(1.49, Math.max(0.025, drag[3] + (e.clientY - drag[1]) * 0.006));
    } else if (stage.hover && stage.site) stage.hover(hit(e), e);
  };
  el.onpointerup = (e) => {
    if (drag && Math.hypot(e.clientX - drag[0], e.clientY - drag[1]) < 5 && stage.click && stage.site)
      stage.click(hit(e));
    drag = null;
  };
  el.addEventListener(
    "wheel",
    (e) => {
      if (stage.orbit) {
        e.preventDefault();
        stage.radius = Math.max(3, Math.min(66, stage.radius * Math.exp(e.deltaY * 0.001)));
      }
    },
    { passive: false },
  );
  return stage;
}
