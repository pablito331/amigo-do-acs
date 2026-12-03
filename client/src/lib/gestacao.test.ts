import { describe, expect, it } from "vitest";
import { avaliarGestacao } from "./gestacao";

describe("avaliação de gestação pela DUM", () => {
  it("calcula semanas e mantém gestação ativa antes de 42 semanas", () => {
    const estado = avaliarGestacao({ isGestante: true, dataDum: "01/10/2026", dataDesfechoGestacao: null }, new Date(2026, 10, 1));
    expect(estado.ativa).toBe(true);
    expect(estado.semanas).toBe(4);
  });

  it("encerra a flag antiga depois de 42 semanas sem desfecho", () => {
    const estado = avaliarGestacao({ isGestante: true, dataDum: "01/01/2026", dataDesfechoGestacao: null }, new Date(2026, 10, 1));
    expect(estado.ativa).toBe(false);
    expect(estado.encerradaPorDum).toBe(true);
  });

  it("encerra quando o desfecho do parto foi informado", () => {
    const estado = avaliarGestacao({ isGestante: true, dataDum: "01/10/2026", dataDesfechoGestacao: "20/10/2026" }, new Date(2026, 10, 1));
    expect(estado.ativa).toBe(false);
    expect(estado.motivo).toContain("Desfecho");
  });
});
