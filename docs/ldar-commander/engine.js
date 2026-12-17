/* South Field | scenario data and reproducible, DOM-free simulation */
function makeData(index = 1, settings = {}) {
  const scenarios = [
    ["Tutorial", 85000, "Schedule an OGI visit and an aircraft campaign, then follow the year."],
    ["Beat the Standard Rule", 330000, "Match the Standard Rule’s median methane for less money."],
    ["Old field", 330000, "Target ageing sites and match the Standard Rule. Review each quarter."],
    ["Tight budget", 198000, "Cut as much methane as possible on 60% of the usual budget. Review each quarter."],
    ["Free play", 1500000, "Experiment with leak rates, size, prices and staffing."],
  ];
  const types = ["wellpad", "tankbattery", "compressor", "pipeline"],
    counts = index === 0 ? [22, 6, 2, 6] : [150, 35, 15, 40],
    data = {
      index,
      scenarios,
      types,
      counts,
      budget: scenarios[index][1],
      crews: settings.crews ?? 2,
      price: settings.price ?? 1,
      leaks: {
        weekly: [0.008, 0.015, 0.06, 0.002],
        median: [0.3, 0.6, 1, 2],
        condition: [0.5, 1, 2.5],
        spread: settings.spread || 4,
        frequency: settings.frequency ?? 0.965,
        scale: index === 2 ? 1.56 : 1,
        intermittent: 0.25,
        active: 0.3,
        maintenance: 0.02,
        cap: 150,
        components: [
          ["stuffing-box", "separator", "tank1-hatch", "flowline-flange", "manifold-valve-2"],
          ["tank3-hatch", "tank1-hatch", "tank4-vent", "lact-1", "pipe-elbow-2"],
          ["packing-1", "packing-2", "cap-1", "fuel", "scrubber"],
          ["line"],
        ],
      },
      methods: {
        ogi: { cost: [500, 800, 2000], days: [0.25, 0.5, 1], limit: 0.05, p: 0.8, high: 0.95 },
        drone: { cost: 300, limit: 0.5, p: 0.9, capacity: 8 },
        aircraft: { cost: 100, line: 200, min: 15000, limit: 3, p: 0.9 },
        monitor: { cost: 12000, limit: 1, days: 3, capacity: 30 },
        satellite: { cost: 25000, limit: 100, clear: 0.6 },
      },
      repair: { first: 7, p: 0.9, final: 30, cost: 600 },
      field: { sites: [], pipelines: [] },
      standard: [1, 2, 4, 1],
    };
  let seed = 1093,
    rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296,
    sites = data.field.sites,
    lines = data.field.pipelines;
  const grid = index === 0 ? 6 : 15,
    cells = Array.from({ length: grid * grid }, (_, i) => i);
  counts.slice(0, 3).forEach((n, t) => {
    for (let j = 0; j < n; j++) {
      let cell = cells.splice(Math.floor(rand() * cells.length), 1)[0],
        old = rand() < (index === 2 ? 0.6 : 0.22),
        u = rand();
      sites.push({
        id: sites.length,
        t,
        kitType: types[t],
        x: (((cell % grid) + 0.18 + 0.64 * rand()) / grid - 0.5) * 40,
        y: ((Math.floor(cell / grid) + 0.18 + 0.64 * rand()) / grid - 0.5) * 34,
        built: old ? 1975 + Math.floor(25 * rand()) : 2000 + Math.floor(rand() * 26),
        condition: u < (old ? 0.5 : 0.117) ? 2 : u < 0.69 ? 1 : 0,
      });
    }
  });
  for (let j = 0; j < counts[3]; j++) {
    let a = sites[(j * 17) % sites.length],
      b = sites.reduce((v, s) =>
        Math.abs(Math.hypot(s.x - a.x, s.y - a.y) - 10) < Math.abs(Math.hypot(v.x - a.x, v.y - a.y) - 10) ? s : v,
      );
    lines.push({
      id: sites.length + j,
      t: 3,
      kitType: "pipeline",
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      condition: 1,
      fromSite: a.id,
      toSite: b.id,
      km: Math.hypot(b.x - a.x, b.y - a.y),
    });
  }
  return data;
}
function weeksFor(n, from = 0) {
  return Array.from({ length: n }, (_, j) => Math.min(51, from + Math.floor(((j + 0.5) * (52 - from)) / n)));
}
function standardRule(d) {
  return {
    groups: d.types.map((name, i) => ({
      name,
      siteIds: [...d.field.sites, ...d.field.pipelines].filter((s) => s.t === i).map((s) => s.id),
      methods: [{ method: i === 3 ? "aircraft" : "ogi", weeks: weeksFor(d.standard[i]) }],
    })),
  };
}
function planCost(d, program) {
  let assets = d.field.sites.concat(d.field.pipelines),
    m = d.methods,
    crew = 0,
    drone = 0,
    by = { ogi: 0, aircraft: 0, monitor: 0, satellite: 0, drone: 0, staff: Math.max(0, d.crews - 2) * 120000 },
    routes = new Map(),
    monitors = new Set(),
    sat = false;
  for (let g of program.groups)
    for (let rule of g.methods) {
      let k = rule.method;
      if (k === "satellite") {
        sat = true;
        continue;
      }
      for (let id of g.siteIds) {
        let t = assets[id].t;
        if (t === 3 && k !== "aircraft") continue;
        if (k === "monitor") {
          monitors.add(id);
          continue;
        }
        for (let w of rule.weeks) {
          let key = k + "-" + w;
          if (!routes.has(key)) routes.set(key, { method: k, week: w, ids: new Set() });
          routes.get(key).ids.add(id);
        }
      }
    }
  for (let { method: k, ids } of routes.values()) {
    let price = 0;
    for (let id of ids) {
      let t = assets[id].t;
      if (k === "ogi") {
        price += m.ogi.cost[t];
        crew += m.ogi.days[t];
      } else if (k === "drone") {
        price += m.drone.cost;
        drone++;
      } else price += t === 3 ? m.aircraft.line : m.aircraft.cost;
    }
    by[k] += k === "aircraft" ? Math.max(m.aircraft.min, price) : price;
  }
  by.monitor = monitors.size * m.monitor.cost;
  by.satellite = sat ? m.satellite.cost : 0;
  for (let k in by) by[k] *= d.price;
  let cost = Object.values(by).reduce((a, b) => a + b, 0),
    errors = [];
  if (cost > d.budget) errors.push("Planned cost exceeds budget");
  if (crew > d.crews * 220) errors.push("OGI crew-days exceeded");
  if (drone > m.drone.capacity * 220) errors.push("Drone team exceeds 220 days");
  if (monitors.size > m.monitor.capacity) errors.push("More than 30 monitors");
  // Four regular dispatch days a week, plus one extra day in each of 12 months.
  // Reserve visits in launch order. Later edits can never move earlier launches.
  let slots = Array.from({ length: 365 }, (_, day) => {
    let w = Math.floor(day / 7),
      dow = day % 7;
    let work = w < 52 && (dow < 4 || (dow === 4 && [0, 4, 8].includes(w % 13)));
    return { crew: Array(d.crews).fill(work ? 1 : 0), drone: work ? m.drone.capacity : 0 };
  });
  const visits = [],
    windows = [],
    sorted = [...routes.values()].sort((a, b) => a.week - b.week);
  const stripe = (a) => Math.floor((a.y + 17) / 4);
  for (const { method, week, ids } of sorted) {
    let order = [...ids].sort((i, j) => {
      const a = assets[i],
        b = assets[j];
      return stripe(a) - stripe(b) || (stripe(a) % 2 ? -1 : 1) * (a.x - b.x) || i - j;
    });
    const nextDay = new Map();
    let day = week * 7,
      end = day;
    for (let [j, id] of order.entries()) {
      let unit = 0,
        days = m.ogi.days[assets[id].t];
      if (method === "aircraft") day = week * 7 + Math.floor((j * 2) / order.length);
      else {
        if (method === "ogi") day = nextDay.get(days) ?? week * 7;
        while (day < 364) {
          if (method === "drone") {
            if (slots[day].drone > 0) {
              slots[day].drone--;
              break;
            }
          } else {
            unit = slots[day].crew.findIndex((left) => left >= days);
            if (unit >= 0) {
              slots[day].crew[unit] -= days;
              break;
            }
          }
          day++;
        }
      }
      if (day >= 364) {
        errors.push(
          (method === "ogi" ? "OGI" : "Drone") +
            " launch W" +
            (week + 1) +
            " cannot finish by year end. Move it earlier.",
        );
        break;
      }
      end = Math.max(end, day);
      if (method === "ogi") nextDay.set(days, day);
      visits.push({ day, id, method, unit });
    }
    windows.push({ method, week, end: Math.floor(end / 7) });
  }
  return {
    slots,
    visits,
    windows,
    cost,
    by,
    crew,
    errors,
    drone,
    monitors,
    sat,
    routes: [...routes.values()].map((r) => ({ ...r, ids: [...r.ids] })),
  };
}
function simulateYear(d, program, seed) {
  let cfg = d.leaks,
    m = d.methods,
    rep = d.repair,
    plan = planCost(d, program),
    assets = d.field.sites.concat(d.field.pipelines);
  // A random-access stream. The leak key is independent of the detection and repair schedules.
  function rand(a, b, k) {
    let x =
      Math.imul(seed + 913, 0x9e3779b1) ^
      Math.imul(a + 71, 0x85ebca6b) ^
      Math.imul(b + 183, 0xc2b2ae35) ^
      Math.imul(k + 415, 0x27d4eb2d);
    x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
    x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
    return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
  }
  let leaks = [],
    weekly = Array(52).fill(0),
    costs = { ...plan.by, repair: 0 },
    crew = plan.crew,
    open = assets.map(() => []),
    schedule = Array.from({ length: 365 }, () => []),
    pending = {},
    events = [],
    streak = assets.map(() => 0),
    unserved = 0;
  for (let a of assets)
    for (let w = 0; w < 52; w++) {
      let key = a.id * 64 + w,
        R = (k) => rand(key, 0, k);
      if (R(1) >= cfg.weekly[a.t] * cfg.frequency * cfg.condition[a.condition]) continue;
      let z = Math.sqrt(-2 * Math.log(1 - R(2))) * Math.cos(6.283185 * R(3)),
        list = cfg.components[a.t],
        start = w * 7 + Math.floor(R(4) * 7),
        end = 365;
      for (let j = w + 1; j < 52; j++)
        if (rand(key, j, 9) < cfg.maintenance) {
          end = j * 7;
          break;
        }
      let l = {
        key,
        site: a.id,
        component: list[Math.floor(R(5) * list.length)],
        start,
        week: w,
        rate: Math.min(cfg.cap, cfg.median[a.t] * cfg.scale * Math.exp(z * Math.log(cfg.spread))),
        intermittent: R(6) < cfg.intermittent,
        maintenance: end,
        foundBy: null,
        found: null,
        repaired: null,
        kg: 0,
        potential: 0,
      };
      leaks.push(l);
      open[a.id].push(l);
    }
  function active(l, t) {
    return (
      t >= l.start &&
      t < l.maintenance &&
      (!l.intermittent || rand(l.key, Math.floor((t + (l.key % 2)) / 2), 22) < cfg.active)
    );
  }
  if (plan.visits.length !== plan.routes.reduce((n, r) => n + r.ids.length, 0))
    throw Error("Unfinished survey calendar");
  for (const { id, method, day } of plan.visits) schedule[day].push([id, method]);
  function bill(day, id, kind, cost, method) {
    cost *= d.price;
    costs[method || "repair"] += cost;
    events.push({ day, id, kind, cost, method });
  }
  function tag(l, t, k) {
    if (l.found !== null) return;
    l.found = t;
    l.foundBy = k;
    l.foundWeek = Math.floor(t / 7);
    let attempt = t + 1 + Math.floor(rand(l.key, t, 62) * rep.first),
      fail = rand(l.key, t, 63) > rep.p;
    l.repaired = fail ? attempt + 1 + Math.floor(rand(l.key, t, 64) * (rep.final - (attempt - t))) : attempt;
    events.push({ day: t, id: l.site, kind: "found", rate: l.rate, method: k, component: l.component });
    if (fail && attempt < l.maintenance) bill(attempt, l.site, "retry", rep.cost);
    if (l.repaired < l.maintenance) {
      l.repairedWeek = Math.floor(l.repaired / 7);
      bill(l.repaired, l.site, "repair", rep.cost);
    } else {
      if (l.maintenance < 365) events.push({ day: l.maintenance, id: l.site, kind: "maintenance" });
      l.repaired = null;
    }
  }
  function visit(id, k, t) {
    let list = open[id].filter((l) => l.found === null && active(l, t)),
      a = assets[id],
      rate = list.reduce((n, l) => n + l.rate, 0);
    for (let l of open[id]) {
      if (l.found !== null || l.start > t || l.maintenance <= t) continue;
      if (!active(l, t)) {
        l.diagnosis ??= "Intermittent source was off during a visit.";
        continue;
      }
      const mode = k === "follow" ? "ogi" : k;
      const limit = m[mode].limit;
      const name = {
        aircraft: "Aircraft",
        ogi: "OGI",
        drone: "Drone",
        satellite: "Satellite",
        monitor: "Monitor",
      }[mode];
      const low = (mode === "satellite" || mode === "monitor" || mode === "aircraft" ? rate : l.rate) < limit;
      if (!l.checked || !low) {
        l.diagnosis =
          name +
          " · day " +
          (t + 1) +
          (low
            ? " below the " + limit + " kg/h threshold."
            : mode === "ogi"
              ? " missed an active source above threshold."
              : " screened the site without a confirmed tag.");
        if (!low) l.checked = true;
      }
    }
    if (k === "ogi" || k === "follow") {
      let by = k === "follow" ? pending[id].by : "ogi";
      if (k === "follow") {
        delete pending[id];
      }
      if (k === "follow")
        for (let l of open[id])
          if (!l.foundBy && l.start <= t && t < l.maintenance && !active(l, t))
            l.diagnosis = "Source inactive at OGI follow-up on day " + (t + 1) + ".";
      if (k === "ogi" && pending[id] && pending[id].day < t) {
        delete pending[id];
        events.push({ day: t, id, kind: "combined" });
      }
      for (let l of list)
        if (l.rate >= m.ogi.limit && rand(l.key, t, 50) < (l.rate >= 1 ? m.ogi.high : m.ogi.p)) tag(l, t, by);
      return;
    }
    if (!list.length || pending[id]) return;
    if (
      k === "satellite"
        ? rate < m.satellite.limit
        : k === "aircraft"
          ? rate < m.aircraft.limit || rand(id, t, 42) >= m.aircraft.p
          : k !== "monitor" && !list.some((l) => l.rate >= m[k].limit && rand(l.key, t, 43) < m[k].p)
    )
      return;
    if (a.t === 3) {
      list.forEach((l) => tag(l, t, k));
      return;
    }
    let factor = k === "drone" ? 0.5 : 1,
      delay = 1 + Math.floor(rand(id, t, 48) * 14);
    events.push({ day: t, id, kind: "alert", method: k });
    list.forEach((l) => (l.diagnosis = "Alert on day " + (t + 1) + ". No confirmation before year end."));
    pending[id] = { by: k, day: t, ready: t + delay, factor };
  }
  for (let t = 0; t < 365; t++) {
    for (let [id, k] of schedule[t]) visit(id, k, t);
    // Oldest alerts first. Use only today's free crew time so later quarters stay editable.
    for (const id of Object.keys(pending)
      .map(Number)
      .sort((a, b) => pending[a].day - pending[b].day)) {
      const p = pending[id],
        type = assets[id].t,
        days = m.ogi.days[type] * p.factor;
      const unit = plan.slots[t].crew.findIndex((left) => left >= days);
      if (t >= p.ready && unit >= 0) {
        plan.slots[t].crew[unit] -= days;
        crew += days;
        plan.visits.push({ day: t, id, method: "follow", unit, days });
        bill(t, id, "follow", m.ogi.cost[type] * p.factor, p.by);
        visit(id, "follow", t);
      } else if (t - p.day >= 30) {
        open[id]
          .filter((l) => l.found === null && l.start <= p.day && l.maintenance > p.day)
          .forEach((l) => (l.diagnosis = "No crew available within 30 days of the alert."));
        delete pending[id];
        unserved++;
        events.push({ day: t, id, kind: "expired", method: p.by });
      }
    }
    if (plan.sat && t % 7 === 3 && rand(0, t, 37) < m.satellite.clear)
      for (let a of assets) visit(a.id, "satellite", t);
    for (let id of plan.monitors) {
      let sum = 0;
      for (let l of open[id]) if (l.found === null && active(l, t)) sum += l.rate;
      streak[id] = sum >= m.monitor.limit ? streak[id] + 1 : 0;
      if (streak[id] >= m.monitor.days) {
        visit(id, "monitor", t);
        streak[id] = 0;
      }
    }
    for (let l of leaks)
      if (active(l, t)) {
        l.potential += l.rate * 24;
        if (l.repaired === null || t < l.repaired) {
          let kg = l.rate * 24;
          l.kg += kg;
          const spans = (l.activeSpans ??= []);
          const last = spans[spans.length - 1];
          if (last && last[1] === t) last[1]++;
          else spans.push([t, t + 1]);
          weekly[Math.min(51, Math.floor(t / 7))] += kg / 1000;
        }
      }
  }
  return {
    weekly,
    leaks,
    visits: plan.visits.sort((a, b) => a.day - b.day),
    outstanding: Object.keys(pending).length,
    events: events.sort((a, b) => a.day - b.day),
    costs,
    crew,
    unserved,
    cost: Object.values(costs).reduce((a, b) => a + b, 0),
    methane: weekly.reduce((a, b) => a + b, 0),
  };
}
function compareSeed(data, program, seed) {
  let one = (p, crews = data.crews) => {
    let r = simulateYear({ ...data, crews }, p, seed);
    return { t: r.methane, cost: r.cost, n: r.leaks.length, crew: r.crew };
  };
  return { seed, player: one(program), rule: one(standardRule(data), 2), none: one({ groups: [] }, 2) };
}
function median(a) {
  let b = [...a].sort((x, y) => x - y);
  return (b[Math.floor(b.length / 2)] + b[Math.ceil(b.length / 2) - 1]) / 2;
}
function verdict(rows) {
  let med = (k, v = "t") => median(rows.map((r) => r[k][v])),
    t = med("player"),
    base = med("rule"),
    none = med("none"),
    cost = med("player", "cost"),
    standard = med("rule", "cost"),
    share = rows.filter((r) => r.player.t <= r.rule.t).length / rows.length;
  let reduction = none ? 1 - t / none : 0,
    score = !cost
      ? 0
      : Math.round(Math.min(50, 62.5 * reduction) + Math.min(30, (22.5 * standard) / (cost || 1)) + 20 * share);
  return { t, base, none, cost, standard, share, reduction, score, equivalent: t <= base };
}
function compareYears(data, program, seed, done) {
  const work =
    [weeksFor, standardRule, planCost, simulateYear, compareSeed].map((f) => f.toString()).join("\n") +
    "\nonmessage=e=>{let [d,p,s]=e.data;postMessage(Array.from({length:30},(_,i)=>compareSeed(d,p,i+s)))}";
  let worker, url;
  function chunk() {
    let rows = [];
    function step() {
      rows.push(compareSeed(data, program, seed + rows.length));
      if (rows.length < 30) setTimeout(step, 0);
      else done(rows);
    }
    step();
  }
  try {
    url = URL.createObjectURL(new Blob([work], { type: "text/javascript" }));
    worker = new Worker(url);
    worker.onmessage = (e) => {
      worker.terminate();
      URL.revokeObjectURL(url);
      done(e.data);
    };
    worker.onerror = () => {
      worker.terminate();
      URL.revokeObjectURL(url);
      chunk();
    };
    worker.postMessage([data, program, seed]);
  } catch {
    chunk();
  }
}
if (typeof module !== "undefined")
  module.exports = { makeData, planCost, standardRule, simulateYear, compareSeed, verdict, weeksFor };
