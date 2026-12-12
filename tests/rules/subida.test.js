// El motor de subida contra el simulador de Firebase, con las reglas de seguridad activas
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import * as fs from "firebase/firestore";
import { firestoreBackend } from "../../src/cloud/firestore.js";
import { createSync } from "../../src/cloud/sync.js";
import { seed } from "../../src/logic/sample.js";

let env;
const DUENO = { uid: "dueno", email: "Dueno@gmail.com" };
const backendDe = (uid, email) => firestoreBackend(fs, env.authenticatedContext(uid, { email, email_verified: true }).firestore());
const memoria = () => { let st = null; return { load: async () => st, save: async s => { st = JSON.parse(JSON.stringify(s)); } }; };
const copia = x => JSON.parse(JSON.stringify(x));

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: "demo-cb-miramar", firestore: { rules: readFileSync("firestore.rules", "utf8") } });
});
afterAll(async () => { await env.cleanup(); });
beforeEach(async () => { await env.clearFirestore(); });

describe("subir desde la tablet y ver desde otro dispositivo", () => {
  it("el dueño crea el equipo, sube todo y el segundo entrenador lo ve igual", async () => {
    const tablet = backendDe(DUENO.uid, DUENO.email);
    const teamId = await tablet.createTeam(DUENO, "CB Miramar");
    const sync = createSync({ backend: tablet, store: memoria() });
    await sync.init(); await sync.connect(teamId);
    const S = seed(); S.sample = false;
    await sync.push(S);
    expect(sync.status.estado).toBe("ok");

    // Sin permiso todavía: el segundo no puede leer
    const movil = backendDe("seg", "segundo@gmail.com");
    await expect(movil.readTeam(teamId)).rejects.toThrow();
    expect(await movil.myTeams({ uid: "seg", email: "segundo@gmail.com" })).toEqual([]);

    // El dueño le da permiso
    await tablet.setMembers(teamId, ["segundo@gmail.com"]);
    const equipos = await movil.myTeams({ uid: "seg", email: "segundo@gmail.com" });
    expect(equipos.map(e => [e.id, e.rol, e.name])).toEqual([[teamId, "ver", "CB Miramar"]]);
    const visto = await movil.readTeam(teamId);
    expect(visto.games.map(g => g.id)).toEqual(S.games.map(g => g.id));
    expect(visto.games).toEqual(copia(S.games));
    expect(visto.players).toEqual(copia(S.players));

    // Un cambio en la tablet llega al móvil al subir
    S.games[6].events.push({ id: "nuevo", a: "3A", p: S.players[0].id, q: 3, t: 5 });
    S.games.splice(1, 1);
    await sync.push(S);
    const visto2 = await movil.readTeam(teamId);
    expect(visto2.games.map(g => g.id)).toEqual(S.games.map(g => g.id));
    expect(visto2.games.find(g => g.id === S.games[5].id).events.at(-1).id).toBe("nuevo");

    // El segundo no puede subir nada aunque lo intente
    const intruso = createSync({ backend: movil, store: memoria() });
    await intruso.init(); await intruso.connect(teamId);
    await intruso.push(seed());
    expect(intruso.status.estado).not.toBe("ok");
    expect((await movil.readTeam(teamId)).games).toHaveLength(S.games.length);

    // Si le quita el permiso, deja de verlo
    await tablet.setMembers(teamId, []);
    await expect(movil.readTeam(teamId)).rejects.toThrow();
  });

  it("el dueño encuentra su equipo para recuperarlo en una tablet nueva", async () => {
    const tablet = backendDe(DUENO.uid, DUENO.email);
    const teamId = await tablet.createTeam(DUENO, "CB Miramar");
    const sync = createSync({ backend: tablet, store: memoria() });
    await sync.init(); await sync.connect(teamId);
    const S = seed(); await sync.push(S);
    const nueva = backendDe(DUENO.uid, DUENO.email);
    const mios = await nueva.myTeams(DUENO);
    expect(mios.map(e => [e.id, e.rol])).toEqual([[teamId, "dueno"]]);
    const recuperado = await nueva.readTeam(mios[0].id);
    expect(recuperado.games).toEqual(copia(S.games));
    expect(recuperado.team).toBe(S.team);
  });

  it("dos equipos de entrenadores distintos no se mezclan", async () => {
    const yo = backendDe(DUENO.uid, DUENO.email), companero = backendDe("otro", "otro@gmail.com");
    const mio = await yo.createTeam(DUENO, "CB Miramar");
    const suyo = await companero.createTeam({ uid: "otro", email: "otro@gmail.com" }, "Club del compañero");
    expect((await yo.myTeams(DUENO)).map(e => e.id)).toEqual([mio]);
    expect((await companero.myTeams({ uid: "otro", email: "otro@gmail.com" })).map(e => e.id)).toEqual([suyo]);
    await expect(companero.readTeam(mio)).rejects.toThrow();
  });

  it("un partido muy largo cabe (Firestore admite hasta 1 MB por partido)", async () => {
    const tablet = backendDe(DUENO.uid, DUENO.email);
    const teamId = await tablet.createTeam(DUENO, "CB Miramar");
    const S = seed();
    const g = S.games[0];
    for (let i = 0; i < 1500; i++) g.events.push({ id: "e" + i, a: "2F", p: S.players[i % 10].id, q: 1 + (i % 4), t: i });
    const sync = createSync({ backend: tablet, store: memoria() });
    await sync.init(); await sync.connect(teamId);
    await sync.push(S);
    expect(sync.status.estado).toBe("ok");
    expect(JSON.stringify(g).length).toBeLessThan(1000000);
  });
});
