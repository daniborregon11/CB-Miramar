// Pruebas de las reglas de seguridad con el simulador oficial de Firebase (npm run test:rules)
import { describe, it, beforeAll, afterAll, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, query, where, getDocs } from "firebase/firestore";

let env;
const EQUIPO = "eq1";
const equipo = (o = {}) => ({ name: "CB Miramar", ownerUid: "dueno", ownerEmail: "dueno@gmail.com", members: ["segundo@gmail.com"], createdAt: 1, updatedAt: 1, ...o });

// Usuarios de prueba
const dueno = () => env.authenticatedContext("dueno", { email: "dueno@gmail.com", email_verified: true }).firestore();
const segundo = () => env.authenticatedContext("seg", { email: "Segundo@Gmail.com", email_verified: true }).firestore(); // mayúsculas a propósito
const sinVerificar = () => env.authenticatedContext("nover", { email: "segundo@gmail.com", email_verified: false }).firestore();
const extrano = () => env.authenticatedContext("otro", { email: "otro@gmail.com", email_verified: true }).firestore();
const anonimo = () => env.unauthenticatedContext().firestore();
const otroEquipoDueno = () => env.authenticatedContext("dueno2", { email: "dueno2@gmail.com", email_verified: true }).firestore();

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: "demo-cb-miramar", firestore: { rules: readFileSync("firestore.rules", "utf8") } });
});
afterAll(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, "teams", EQUIPO), equipo());
    await setDoc(doc(db, "teams", EQUIPO, "data", "meta"), { team: "CB Miramar", players: [] });
    await setDoc(doc(db, "teams", EQUIPO, "games", "g1"), { id: "g1", rival: "Rival", events: [] });
    await setDoc(doc(db, "teams", "eq2"), equipo({ name: "Otro club", ownerUid: "dueno2", ownerEmail: "dueno2@gmail.com", members: [] }));
  });
});

describe("el dueño del equipo (la tablet principal)", () => {
  it("lee y escribe todo su equipo", async () => {
    const db = dueno();
    await assertSucceeds(getDoc(doc(db, "teams", EQUIPO)));
    await assertSucceeds(setDoc(doc(db, "teams", EQUIPO, "games", "g2"), { id: "g2", events: [] }));
    await assertSucceeds(setDoc(doc(db, "teams", EQUIPO, "data", "meta"), { team: "CB Miramar", players: [{ id: "a" }] }));
    await assertSucceeds(deleteDoc(doc(db, "teams", EQUIPO, "games", "g1")));
  });
  it("da y quita permiso a otras personas", async () => {
    await assertSucceeds(updateDoc(doc(dueno(), "teams", EQUIPO), { members: ["segundo@gmail.com", "movil@gmail.com"] }));
    await assertSucceeds(updateDoc(doc(dueno(), "teams", EQUIPO), { members: [] }));
  });
  it("no puede pasar el equipo a otra cuenta ni añadir campos raros", async () => {
    await assertFails(updateDoc(doc(dueno(), "teams", EQUIPO), { ownerUid: "otro" }));
    await assertFails(updateDoc(doc(dueno(), "teams", EQUIPO), { admin: true }));
  });
  it("encuentra sus equipos", async () => {
    await assertSucceeds(getDocs(query(collection(dueno(), "teams"), where("ownerUid", "==", "dueno"))));
  });
});

describe("crear equipos", () => {
  it("cualquiera con cuenta puede crear su propio equipo", async () => {
    await assertSucceeds(setDoc(doc(extrano(), "teams", "nuevo"), equipo({ ownerUid: "otro", ownerEmail: "otro@gmail.com", members: [] })));
  });
  it("nadie puede crear un equipo a nombre de otro", async () => {
    await assertFails(setDoc(doc(extrano(), "teams", "nuevo"), equipo({ ownerUid: "dueno" })));
    await assertFails(setDoc(doc(anonimo(), "teams", "nuevo"), equipo({ ownerUid: "dueno" })));
  });
  it("no se puede sobrescribir el equipo de otro", async () => {
    await assertFails(setDoc(doc(extrano(), "teams", EQUIPO), equipo({ ownerUid: "otro" })));
  });
});

describe("una persona con permiso (el segundo entrenador)", () => {
  it("ve el equipo, sus datos y sus partidos (aunque escriba su correo con mayúsculas)", async () => {
    const db = segundo();
    await assertSucceeds(getDoc(doc(db, "teams", EQUIPO)));
    await assertSucceeds(getDoc(doc(db, "teams", EQUIPO, "data", "meta")));
    await assertSucceeds(getDocs(collection(db, "teams", EQUIPO, "games")));
  });
  it("encuentra los equipos a los que le han dado permiso", async () => {
    await assertSucceeds(getDocs(query(collection(segundo(), "teams"), where("members", "array-contains", "segundo@gmail.com"))));
  });
  it("no puede cambiar nada", async () => {
    const db = segundo();
    await assertFails(setDoc(doc(db, "teams", EQUIPO, "games", "g1"), { id: "g1", events: [{ a: "3A" }] }));
    await assertFails(setDoc(doc(db, "teams", EQUIPO, "data", "meta"), { team: "Hackeado" }));
    await assertFails(deleteDoc(doc(db, "teams", EQUIPO, "games", "g1")));
    await assertFails(updateDoc(doc(db, "teams", EQUIPO), { members: ["segundo@gmail.com", "amigo@gmail.com"] }));
    await assertFails(deleteDoc(doc(db, "teams", EQUIPO)));
  });
  it("si le quitan el permiso, deja de ver los datos", async () => {
    await updateDoc(doc(dueno(), "teams", EQUIPO), { members: [] });
    await assertFails(getDoc(doc(segundo(), "teams", EQUIPO)));
    await assertFails(getDocs(collection(segundo(), "teams", EQUIPO, "games")));
  });
  it("con el correo sin verificar por Google, no entra", async () => {
    await assertFails(getDoc(doc(sinVerificar(), "teams", EQUIPO)));
  });
});

describe("cualquier otra persona", () => {
  it("con cuenta pero sin permiso: no ve nada", async () => {
    const db = extrano();
    await assertFails(getDoc(doc(db, "teams", EQUIPO)));
    await assertFails(getDoc(doc(db, "teams", EQUIPO, "data", "meta")));
    await assertFails(getDocs(collection(db, "teams", EQUIPO, "games")));
    await assertFails(getDocs(collection(db, "teams")));
  });
  it("sin iniciar sesión: no ve nada", async () => {
    await assertFails(getDoc(doc(anonimo(), "teams", EQUIPO)));
    await assertFails(getDocs(collection(anonimo(), "teams", EQUIPO, "games")));
  });
  it("el dueño de otro equipo no ve el mío, ni yo el suyo", async () => {
    await assertFails(getDoc(doc(otroEquipoDueno(), "teams", EQUIPO)));
    await assertFails(getDocs(collection(otroEquipoDueno(), "teams", EQUIPO, "games")));
    await assertFails(getDoc(doc(dueno(), "teams", "eq2")));
  });
  it("no puede escribir en colecciones que no existen en la app", async () => {
    await assertFails(setDoc(doc(dueno(), "teams", EQUIPO, "secretos", "x"), { a: 1 }));
  });
});
