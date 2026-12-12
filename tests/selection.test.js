import { describe, it, expect } from "vitest";
import { selectGames, availableGames, startPick, selLabel, isFiltered, defaultSel } from "../src/logic/selection.js";

// 12 partidos por fecha; el 4.º y el 9.º son amistosos
const done = Array.from({ length: 12 }, (_, i) => ({ id: "g" + (i + 1), date: "2026-10-" + String(i + 1).padStart(2, "0"), friendly: i === 3 || i === 8 }));
const ids = gs => gs.map(g => g.id);

describe("qué partidos cuentan en Estadísticas", () => {
  it("por defecto, todos", () => {
    expect(ids(selectGames(done, defaultSel()))).toHaveLength(12);
    expect(isFiltered(defaultSel())).toBe(false);
  });
  it("últimos 3, 5 y 10 (los más recientes)", () => {
    expect(ids(selectGames(done, { mode: "last3" }))).toEqual(["g10", "g11", "g12"]);
    expect(selectGames(done, { mode: "last5" })).toHaveLength(5);
    expect(ids(selectGames(done, { mode: "last10" }))[0]).toBe("g3");
    expect(selectGames(done.slice(0, 2), { mode: "last5" })).toHaveLength(2); // si hay menos, todos
  });
  it("sin amistosos, también combinado con «últimos»", () => {
    expect(selectGames(done, { mode: "all", noFriendly: true })).toHaveLength(10);
    expect(ids(selectGames(done, { mode: "last5", noFriendly: true }))).toEqual(["g7", "g8", "g10", "g11", "g12"]);
    expect(availableGames(done, { noFriendly: true }).some(g => g.friendly)).toBe(false);
  });
  it("elegir a mano: solo los marcados, en orden de fecha", () => {
    expect(ids(selectGames(done, { mode: "pick", picked: ["g12", "g2", "g5"] }))).toEqual(["g2", "g5", "g12"]);
    expect(selectGames(done, { mode: "pick", picked: [] })).toHaveLength(0);
    // un amistoso elegido no cuenta si está marcado «sin amistosos»
    expect(ids(selectGames(done, { mode: "pick", picked: ["g4", "g5"], noFriendly: true }))).toEqual(["g5"]);
  });
  it("al pasar a «Elegir…» se parte de lo que se estaba viendo", () => {
    expect(startPick(done, { mode: "last3" })).toEqual({ mode: "pick", noFriendly: false, picked: ["g10", "g11", "g12"] });
  });
  it("texto de lo que se está viendo", () => {
    expect(selLabel(defaultSel())).toBe("Todos los partidos");
    expect(selLabel({ mode: "last5", noFriendly: true })).toBe("Últimos 5 partidos · sin amistosos");
    expect(selLabel({ mode: "pick" }, 4)).toBe("4 partidos elegidos");
    expect(selLabel({ mode: "pick" }, 1)).toBe("1 partido elegido");
  });
});
