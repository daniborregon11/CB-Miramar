// Conexión a internet: tablet principal que sube, móvil que solo ve, desconocido que no ve nada,
// y tablet nueva que recupera el equipo. (Firebase de mentira con las mismas reglas: nube.js)
import { test, expect } from "@playwright/test";
import { crearNube, dispositivo } from "./nube.js";
import { score } from "../../src/logic/stats.js";

const opciones = async page => { if (!(await page.locator(".optmenu").count())) await page.click('[data-do="opts"]'); };
const cerrarOpciones = async page => { if (await page.locator(".optmenu").count()) await page.click('[data-do="opts"]'); };
const iniciarSesion = async page => { await opciones(page); await page.click('[data-do="cloud:signin"]'); await expect(page.locator(".cloudsec")).toContainText("Sesión:"); };
const estado = page => page.locator(".cloudst");
const DUENO = { uid: "u-dueno@gmail.com", email: "dueno@gmail.com", emailVerified: true };
// Puntos de mi equipo en el partido contra CB Rival, según lo que hay en internet
function puntosEnInternet(nube) {
  const eq = Object.keys(nube.equipos)[0]; if (!eq) return null;
  const r = JSON.parse(nube.llamar("readTeam", JSON.stringify([DUENO, eq]))).ok;
  const g = r && r.games.find(x => x.rival === "CB Rival");
  return g ? score(g).us : null;
}

// Tablet con datos propios (sin ejemplo) y un partido jugado
async function tabletConEquipo(page) {
  await page.click('[data-do="clear-sample"]'); await page.click('[data-do="modal-ok"]');
  for (const [num, nombre] of [[4, "Ana López"], [7, "Bea Gil"], [9, "Carla Ruiz"], [11, "Dora Sanz"], [13, "Eva Mora"]]) {
    await page.fill("#p-num", String(num)); await page.fill("#p-name", nombre); await page.click('#f-player button[type="submit"]');
  }
  await page.click('.tabbar [data-do="tab:partido"]');
  await page.fill("#g-rival", "CB Rival"); await page.click('#f-game button[type="submit"]');
  for (let i = 0; i < 5; i++) await page.locator(".bbtn").first().click();
  await page.locator(".tok:not(.empty)").first().click(); await page.click('[data-do="act:3A"]'); await page.click('.ask [data-do="ask-none"]');
}

test("la tablet sube el equipo, da acceso al segundo y este lo ve (solo ver); un desconocido no ve nada", async ({ browser }) => {
  test.setTimeout(90000);
  const nube = crearNube();
  const tablet = await dispositivo(browser, nube, "dueno@gmail.com");

  // Sin usar la conexión no hay indicador ni se sube nada
  await expect(estado(tablet)).toHaveCount(0);

  // Con datos de ejemplo no deja subir
  await iniciarSesion(tablet);
  await tablet.click('[data-do="cloud:upload"]');
  await expect(tablet.locator(".cloudsec")).toContainText("Primero borra los datos de ejemplo");
  await cerrarOpciones(tablet);

  await tabletConEquipo(tablet);
  await opciones(tablet);
  await tablet.click('[data-do="cloud:upload"]');
  await expect(tablet.locator(".cloudsec")).toContainText("Esta tablet es la principal");
  await expect(estado(tablet)).toContainText("Al día");
  expect(Object.values(nube.equipos).map(t => t.name)).toEqual(["CB Miramar"]);

  // Dar acceso al segundo entrenador (con validación del correo)
  await tablet.fill("#cloud-email", "no-es-un-correo");
  await tablet.click('[data-do="cloud:addmember"]');
  await expect(tablet.locator(".cloudsec")).toContainText("Escribe un correo válido");
  await tablet.fill("#cloud-email", "Segundo@Gmail.com");
  await tablet.click('[data-do="cloud:addmember"]');
  await expect(tablet.locator(".cloudmem")).toContainText("segundo@gmail.com");

  // Un cambio en la tablet se sube solo
  await cerrarOpciones(tablet);
  await tablet.locator(".tok:not(.empty)").first().click(); await tablet.click('[data-do="act:2A"]'); await tablet.click('.ask [data-do="ask-none"]');
  // (la subida automática espera 3 s tras el último cambio)
  await expect.poll(() => puntosEnInternet(nube), { timeout: 15000 }).toBe(5);
  await expect(estado(tablet)).toContainText("Al día");

  // Móvil del segundo: ve el equipo en modo «solo ver»
  const movil = await dispositivo(browser, nube, "segundo@gmail.com");
  await iniciarSesion(movil);
  await expect(movil.locator(".cloudsec")).toContainText("Equipos que han compartido contigo");
  await movil.click('.cloudsec [data-do^="cloud:view:"]');
  await expect(movil.locator(".banner", { hasText: "Solo ver" })).toBeVisible();
  await expect(movil.locator(".tabbar nav button")).toHaveCount(2); // solo Historial y Estadísticas
  await expect(movil.locator(".glist")).toContainText("CB Rival");
  await expect(movil.locator(".grow").first()).toContainText("5–0");
  await movil.locator(".grow").first().click();
  await expect(movil.locator('[data-do^="edit-game:"]')).toHaveCount(0);
  await expect(movil.locator('[data-do^="delg:"]')).toHaveCount(0);
  await expect(movil.locator('[data-do^="pdf:"]')).toHaveCount(1); // exportar sí
  await expect(estado(movil)).toContainText("Solo ver");

  // Al cerrar y abrir, sigue en «solo ver» con la última copia
  await movil.reload(); await movil.waitForSelector("#app main");
  await expect(movil.locator(".glist")).toContainText("CB Rival");

  // La tablet anota más; el móvil lo ve al actualizar
  await tablet.locator(".tok:not(.empty)").first().click(); await tablet.click('[data-do="act:3A"]'); await tablet.click('.ask [data-do="ask-none"]');
  await opciones(tablet); await tablet.click('[data-do="cloud:push"]'); await cerrarOpciones(tablet);
  await expect(estado(tablet)).toContainText("Al día");
  await movil.click('.banner [data-do="cloud:refresh"]');
  await expect(movil.locator(".grow").first()).toContainText("8–0");

  // Un desconocido con cuenta no ve el equipo
  const otro = await dispositivo(browser, nube, "otro@gmail.com");
  await iniciarSesion(otro);
  await expect(otro.locator(".cloudsec")).toContainText("Sube el equipo de esta tablet");
  await expect(otro.locator('[data-do^="cloud:view:"]')).toHaveCount(0);

  // La tablet le quita el acceso al segundo: deja de ver
  await opciones(tablet);
  await tablet.click('[data-do="cloud:rmmember:segundo@gmail.com"]');
  await expect(tablet.locator(".cloudsec")).toContainText("Nadie más todavía");
  await movil.click('.banner [data-do="cloud:refresh"]');
  await expect(movil.locator(".banner", { hasText: "Solo ver" })).toContainText("te han quitado el permiso");

  // Dejar de ver: vuelve a sus propios datos (los de ejemplo de ese móvil siguen ahí)
  await opciones(movil);
  await movil.click('[data-do="cloud:stopview"]');
  await expect(movil.locator(".tabbar nav button")).toHaveCount(4);
  await expect(movil.locator("main")).toContainText("Estás viendo datos de ejemplo");
});

test("sin conexión queda pendiente y se sube al volver; una tablet nueva recupera el equipo y la vieja deja de subir", async ({ browser }) => {
  test.setTimeout(90000);
  const nube = crearNube();
  const vieja = await dispositivo(browser, nube, "dueno@gmail.com");
  await tabletConEquipo(vieja);
  await iniciarSesion(vieja);
  await vieja.click('[data-do="cloud:upload"]');
  await expect(estado(vieja)).toContainText("Al día");
  await cerrarOpciones(vieja);

  // Se cae internet: lo anotado queda pendiente
  nube.caida = true;
  await vieja.locator(".tok:not(.empty)").first().click(); await vieja.click('[data-do="act:2A"]'); await vieja.click('.ask [data-do="ask-none"]');
  await opciones(vieja); await vieja.click('[data-do="cloud:push"]');
  await expect(estado(vieja)).toContainText(/Error al subir|Pendiente|Sin conexión/);
  // Vuelve internet
  nube.caida = false;
  await vieja.click('[data-do="cloud:push"]');
  await expect(estado(vieja)).toContainText("Al día");
  await cerrarOpciones(vieja);

  // Tablet nueva: recupera el equipo (sustituye sus datos de ejemplo)
  const nueva = await dispositivo(browser, nube, "dueno@gmail.com");
  await iniciarSesion(nueva);
  await nueva.click('[data-do^="cloud:restore:"]');
  await expect(nueva.locator(".modal")).toContainText("Se sustituirán todos los datos de esta tablet");
  await nueva.click('[data-do="modal-ok"]');
  await expect(nueva.locator(".team .pts").first()).toHaveText("5");
  await expect(estado(nueva)).toContainText("Al día");
  await expect(nueva.locator("main")).not.toContainText("datos de ejemplo");

  // La vieja intenta subir otro cambio: se para y avisa, sin pisar a la nueva
  await vieja.locator(".tok:not(.empty)").first().click(); await vieja.click('[data-do="act:3A"]'); await vieja.click('.ask [data-do="ask-none"]');
  await opciones(vieja); await vieja.click('[data-do="cloud:push"]');
  await expect(vieja.locator(".cloudsec")).toContainText("Otro dispositivo es ahora el principal");
  await expect(estado(vieja)).toHaveCount(0);
  expect(puntosEnInternet(nube)).toBe(5); // el cambio de la vieja (+3) no llegó
});
