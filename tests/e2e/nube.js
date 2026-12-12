// "Firebase de mentira" para las pruebas en navegador: misma forma que src/cloud/firestore.js y
// las mismas reglas que firestore.rules (que se prueban de verdad con el simulador en tests/rules).
// Se comparte entre varias pestañas (tablet, móvil…) a través de page.exposeFunction.
export function crearNube() {
  const teams = {}, meta = {}, games = {};
  let n = 0;
  const nube = { caida: false, escrituras: 0 };
  const err = (code, message) => { const e = new Error(message || code); e.code = code; throw e; };
  const copia = x => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
  const puedeLeer = (t, u) => t && u && (t.ownerUid === u.uid || (u.emailVerified && t.members.includes(u.email)));
  const esDueno = (t, u) => t && u && t.ownerUid === u.uid;
  const red = () => { if (nube.caida) err("unavailable", "Sin conexión"); };

  const api = {
    createTeam(u, name) { red(); if (!u) err("permission-denied"); const id = "eq" + (++n); teams[id] = { name, ownerUid: u.uid, ownerEmail: u.email, members: [], createdAt: Date.now(), updatedAt: Date.now() }; games[id] = {}; return id; },
    claim(u, id, device) { red(); if (!esDueno(teams[id], u)) err("permission-denied"); meta[id] = Object.assign({}, meta[id], { device }); },
    write(u, id, d, device) {
      red(); const t = teams[id]; if (!esDueno(t, u)) err("permission-denied");
      if (device && meta[id] && meta[id].device && meta[id].device !== device) err("replaced", "Otro dispositivo es ahora el principal de este equipo.");
      if (d.meta) { meta[id] = Object.assign({}, d.meta, device ? { device } : {}); t.name = d.meta.team; }
      d.put.forEach(g => { games[id][g.id] = copia(g); });
      d.del.forEach(gid => { delete games[id][gid]; });
      t.updatedAt = Date.now() + (++nube.escrituras); nube.escrituras++;
    },
    setMembers(u, id, emails) { red(); if (!esDueno(teams[id], u)) err("permission-denied"); teams[id].members = emails.slice(); teams[id].updatedAt = Date.now() + (++nube.escrituras); },
    getTeam(u, id) { red(); const t = teams[id]; if (!puedeLeer(t, u)) err("permission-denied"); return Object.assign({ id }, copia(t)); },
    myTeams(u) {
      red(); if (!u) err("permission-denied");
      return Object.keys(teams).filter(id => teams[id].ownerUid === u.uid).map(id => Object.assign({ id, rol: "dueno" }, copia(teams[id])))
        .concat(Object.keys(teams).filter(id => u.emailVerified && teams[id].members.includes(u.email)).map(id => Object.assign({ id, rol: "ver" }, copia(teams[id]))));
    },
    readTeam(u, id) {
      red(); const t = teams[id]; if (!puedeLeer(t, u)) err("permission-denied"); const m = meta[id]; if (!m || !m.order) return null;
      const byId = copia(games[id]);
      const list = m.order.filter(g => byId[g]).map(g => { const x = byId[g]; delete byId[g]; return x; }).concat(Object.values(byId));
      return { v: m.v, team: m.team, liveId: m.liveId || null, sample: false, players: copia(m.players || []), games: list };
    },
  };
  nube.equipos = teams;
  nube.llamar = (metodo, argsJson) => {
    try { return JSON.stringify({ ok: api[metodo](...JSON.parse(argsJson)) ?? null }); }
    catch (e) { return JSON.stringify({ error: e.message, code: e.code || "" }); }
  };
  return nube;
}

/* Prepara una pestaña como un dispositivo con una cuenta de Google (email) */
export async function dispositivo(browser, nube, email) {
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await ctx.exposeFunction("__nube", (m, a) => nube.llamar(m, a));
  await ctx.addInitScript(email => {
    const clave = "__cuentaPrueba";
    let user = JSON.parse(localStorage.getItem(clave) || "null");
    const subs = [];
    const avisar = () => subs.forEach(f => f(user));
    const llamar = async (m, ...a) => {
      const r = JSON.parse(await window.__nube(m, JSON.stringify([user, ...a])));
      if (r.error !== undefined) { const e = new Error(r.error); e.code = r.code; throw e; }
      return r.ok;
    };
    window.__cbFakeCloud = {
      onAuth(cb) { subs.push(cb); setTimeout(() => cb(user), 0); },
      async signIn() { user = { uid: "u-" + email, email, emailVerified: true }; localStorage.setItem(clave, JSON.stringify(user)); avisar(); },
      async signOut() { user = null; localStorage.removeItem(clave); avisar(); },
      backend: {
        write: (t, d, dev) => llamar("write", t, d, dev), claim: (t, dev) => llamar("claim", t, dev),
        createTeam: (u, name) => llamar("createTeam", name), setMembers: (t, e) => llamar("setMembers", t, e),
        getTeam: t => llamar("getTeam", t), myTeams: () => llamar("myTeams"), readTeam: t => llamar("readTeam", t),
      },
    };
  }, email);
  const page = await ctx.newPage();
  await page.goto("/");
  await page.waitForSelector("#app main");
  return page;
}
