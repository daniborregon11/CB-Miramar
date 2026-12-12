// Página de prueba de conexión (temporal): se abre desde Opciones y no rompe nada sin internet
import { test, expect } from "@playwright/test";

test("se abre desde Opciones y muestra los pasos; sin internet no da errores", async ({ page }) => {
  const errores = []; page.on("pageerror", e => errores.push(e.message));
  await page.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await page.goto("/"); await page.waitForSelector("#app main");
  await page.click('[data-do="opts"]');
  await page.click(".optprueba");
  await expect(page).toHaveURL(/prueba-conexion\.html$/);
  await expect(page.locator("h1")).toHaveText("Prueba de conexión");
  await expect(page.locator("#donde")).toContainText("navegador");
  await expect(page.locator("#sesion")).toContainText("Todavía no has iniciado sesión");
  await page.click("#b-bd");
  await expect(page.locator("#bd")).toContainText("Primero inicia sesión");
  await expect(page.locator("#b-popup")).toBeVisible();
  await expect(page.locator("#b-redirect")).toBeVisible();
  await page.click("text=← Volver a la app");
  await page.waitForSelector("#app main");
  expect(errores).toEqual([]);
});
