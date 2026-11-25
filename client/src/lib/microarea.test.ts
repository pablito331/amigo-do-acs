import { describe, expect, it } from "vitest";
import { FILTRO_SEM_MICROAREA, mesmaMicroarea, normalizarMicroarea } from "./microarea";

describe("microárea ativa", () => {
  it("normaliza microáreas numéricas com ou sem zero à esquerda", () => {
    expect(normalizarMicroarea("04")).toBe("4");
    expect(normalizarMicroarea("4")).toBe("4");
    expect(mesmaMicroarea("04", "4")).toBe(true);
  });

  it("mantém a base visível quando nenhuma microárea está selecionada", () => {
    expect(mesmaMicroarea("06", null)).toBe(true);
    expect(mesmaMicroarea(null, null)).toBe(true);
    expect(mesmaMicroarea("06", "07")).toBe(false);
  });

  it("separa cidadãos sem microárea no filtro especial", () => {
    expect(mesmaMicroarea(null, FILTRO_SEM_MICROAREA)).toBe(true);
    expect(mesmaMicroarea("", FILTRO_SEM_MICROAREA)).toBe(true);
    expect(mesmaMicroarea("06", FILTRO_SEM_MICROAREA)).toBe(false);
    expect(mesmaMicroarea(null, "06")).toBe(false);
  });

  it("remove aspas que podem vir nos campos exportados pelo PEC", () => {
    expect(mesmaMicroarea('"06"', "6")).toBe(true);
  });
});
