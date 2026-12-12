import { describe, it, expect } from "vitest";
import { createSync, diffForCloud, huella, isEmptyDiff } from "../src/cloud/sync.js";
import { seed } from "../src/logic/sample.js";

const copia = x => JSON.parse(JSON.stringify(x));
function montar({ falla = () => false } = {}) {
  const subidas = [], estados = [], timers = [];
  let guardado = null;
  const sync = createSync({
    backend: { write: async (teamId, d) => { if (falla(subidas.length)) throw new Error("sin conexión"); subidas.push({ teamId, d: copia(d) }); } },
    store: { load: async () => guardado, save: async st => { guardado = copia(st); } },
    onStatus: s => estados.push(s.estado),
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearTimeout: () => {},
    now: () => 1000,
  });
  return { sync, subidas, estados, timers, guardado: () => guardado };
}

describe("qué hay que subir", () => {
  it("la primera vez, todo", () => {
    const S = seed(); const d = diffForCloud(S, null);
    expect(d.put).toHaveLength(S.games.length);
    expect(d.meta.players).toHaveLength(S.players.length);
    expect(d.meta.order).toEqual(S.games.map(g => g.id));
  });
  it("después, solo lo que cambia", () => {
    const S = seed(); const d1 = diffForCloud(S, null);
    expect(isEmptyDiff(diffForCloud(S, d1.next))).toBe(true);
    S.games[6].events.push({ id: "x", a: "2A", p: S.players[0].id, q: 3, t: 1 });
    const d2 = diffForCloud(S, d1.next);
    expect(d2.put.map(g => g.id)).toEqual([S.games[6].id]);
    expect(d2.meta).toBeNull();
    expect(d2.del).toEqual([]);
  });
  it("partidos borrados y cambios de plantilla", () => {
    const S = seed(); const d1 = diffForCloud(S, null);
    const borrado = S.games.splice(2, 1)[0];
    S.players[0].name = "Otro nombre";
    const d2 = diffForCloud(S, d1.next);
    expect(d2.del).toEqual([borrado.id]);
    expect(d2.meta.players[0].name).toBe("Otro nombre");
    expect(d2.put).toEqual([]);
  });
  it("la huella cambia si cambia el texto", () => {
    expect(huella("a")).not.toBe(huella("b"));
    expect(huella("abc")).toBe(huella("abc"));
  });
});

describe("motor de subida", () => {
  it("sin equipo conectado no sube nada", async () => {
    const { sync, subidas } = montar();
    await sync.init();
    await sync.push(seed());
    expect(subidas).toHaveLength(0);
    expect(sync.status.estado).toBe("off");
  });
  it("conectado: sube todo la primera vez y luego solo lo nuevo", async () => {
    const { sync, subidas, guardado } = montar();
    await sync.init(); await sync.connect("eq1");
    const S = seed();
    await sync.push(S);
    expect(subidas).toHaveLength(1);
    expect(subidas[0].teamId).toBe("eq1");
    expect(subidas[0].d.put).toHaveLength(S.games.length);
    expect(sync.status).toMatchObject({ estado: "ok", pendientes: 0, ultima: 1000 });
    await sync.push(S); // nada nuevo
    expect(subidas).toHaveLength(1);
    S.games[0].rival = "Cambiado";
    await sync.push(S);
    expect(subidas[1].d.put.map(g => g.rival)).toEqual(["Cambiado"]);
    expect(guardado().pushed.games[S.games[0].id]).toBeTruthy(); // se recuerda lo subido
  });
  it("si falla, queda pendiente, reintenta y no pierde nada", async () => {
    let caida = true;
    const { sync, subidas, timers } = montar({ falla: () => caida });
    await sync.init(); await sync.connect("eq1");
    const S = seed();
    await sync.push(S);
    expect(subidas).toHaveLength(0);
    expect(["pending", "error"]).toContain(sync.status.estado);
    expect(sync.status.pendientes).toBe(S.games.length + 1);
    expect(timers.at(-1).ms).toBe(5000);
    await sync.push(S); // sigue sin conexión: espera más
    expect(timers.at(-1).ms).toBe(10000);
    caida = false;
    await timers.at(-1).fn(); // reintento
    await sync.push();
    expect(subidas).toHaveLength(1);
    expect(subidas[0].d.put).toHaveLength(S.games.length);
    expect(sync.status.estado).toBe("ok");
  });
  it("tras cerrar y abrir la app, recuerda qué estaba subido", async () => {
    const a = montar(); await a.sync.init(); await a.sync.connect("eq1");
    const S = seed(); await a.sync.push(S);
    const guardado = a.guardado();
    const b = createSync({ backend: { write: async (t, d) => { b.subidas.push(d); } }, store: { load: async () => guardado, save: async () => {} } });
    b.subidas = [];
    await b.init();
    await b.push(S);
    expect(b.subidas).toHaveLength(0);
    expect(b.teamId).toBe("eq1");
  });
  it("si otro dispositivo pasa a ser el principal, este se para y no reintenta", async () => {
    let avisado = false;
    const timers = [];
    const sync = createSync({
      backend: { write: async () => { const e = new Error("Otro dispositivo es ahora el principal de este equipo."); e.code = "replaced"; throw e; } },
      store: { load: async () => null, save: async () => {} },
      setTimeout: fn => { timers.push(fn); }, clearTimeout: () => {},
      onReplaced: () => { avisado = true; },
    });
    await sync.init(); await sync.connect("eq1");
    await sync.push(seed());
    expect(sync.status.estado).toBe("replaced");
    expect(avisado).toBe(true);
    expect(timers).toHaveLength(0);
  });

  it("desconectar deja de subir", async () => {
    const { sync, subidas } = montar();
    await sync.init(); await sync.connect("eq1"); await sync.disconnect();
    await sync.push(seed());
    expect(subidas).toHaveLength(0);
    expect(sync.status.estado).toBe("off");
  });
});
