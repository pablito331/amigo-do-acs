import { describe, expect, it } from "vitest";
import { buscarAtivos, rankingPorMicroarea, rankingVisitasPec, visitasNoPeriodo } from "./reports";
import type { Cidadao, Visita } from "./domain";

const cidadao = (id: string, microarea: string | null, extras: Partial<Cidadao> = {}) => ({
  id, chave: id, nome: id, dataNascimento: null, idadeStr: null, sexo: null, cpf: null, cns: null, microarea, telefone: "11999999999", endereco: "Rua A", mesesUltimaVisitaDomiciliar: null, diasUltimaVisitaDomiciliar: null, pesoKg: null, alturaCm: null, dataUltimaMedicaoPesoAltura: null, beneficiarioBolsaFamilia: null, vigenciaBolsaFamilia: null, registrosPesoAltura12Meses: null, ultimaMedicaoPressao: null, dataUltimaMedicaoPressao: null, isMulher: false, examePreventivoUltimaAvaliacao: null, isGestante: false, igSemanas: null, qtdConsultasPreNatal: null, isHipertenso: false, isDiabetico: false, dataUltimaHemoglobinaGlicada: null, dataUltimaConsultaHipertensao: null, dataUltimaConsultaDiabetes: null, isIdoso: false, isCrianca: false, qtdConsultasAte24Meses: null, dataPrimeiraConsultaInfantil: null, qtdMedicoesPesoAlturaAte24Meses: null, isSaudeBucal: false, fontes: ["Geral"], atualizadoEm: 0, ...extras,
} as Cidadao);

const visita = (id: string, cidadaoId: string, data: string, situacao: Visita["situacao"] = "concluida"): Visita => ({ id, cidadaoId, data, tipo: "Domiciliar", situacao, observacoes: null, criadaEm: 0 });

describe("relatórios locais", () => {
  it("filtra visitas pela faixa e pela microárea mestre", () => {
    const pessoas = [cidadao("a", "06"), cidadao("b", "07")];
    const visitas = [visita("1", "a", "2026-11-03"), visita("2", "b", "2026-11-04"), visita("3", "a", "2026-12-01")];
    expect(visitasNoPeriodo(visitas, pessoas, { inicio: "2026-11-01", fim: "2026-11-30" }, "06")).toHaveLength(1);
  });

  it("gera ranking com cidadãos únicos e separa ausências", () => {
    const pessoas = [cidadao("a", "06"), cidadao("b", "06")];
    const ranking = rankingPorMicroarea([visita("1", "a", "2026-11-03"), visita("2", "a", "2026-11-03", "ausente"), visita("3", "b", "2026-11-04")], pessoas, { inicio: "2026-11-01", fim: "2026-11-30" });
    expect(ranking[0]).toMatchObject({ microarea: "06", visitas: 3, concluidas: 2, ausencias: 1, cidadaosUnicos: 2 });
  });

  it("gera ranking PEC pela recência e não pelas visitas manuais", () => {
    const pessoas = [
      cidadao("a", "06", { diasUltimaVisitaDomiciliar: 3 }),
      cidadao("b", "06", { diasUltimaVisitaDomiciliar: 20 }),
      cidadao("c", "07", { diasUltimaVisitaDomiciliar: null, mesesUltimaVisitaDomiciliar: null }),
    ];
    const ranking = rankingVisitasPec(pessoas, { inicio: "2026-12-01", fim: "2026-12-07" });
    expect(ranking).toEqual([
      expect.objectContaining({ microarea: "06", cidadaosComVisitaPec: 1, semRecencia: 0 }),
      expect.objectContaining({ microarea: "07", cidadaosComVisitaPec: 0, semRecencia: 1 }),
    ]);
  });

  it("interpreta a recência PEC como meses e dias combinados", () => {
    const ranking = rankingVisitasPec([
      cidadao("a", "06", { mesesUltimaVisitaDomiciliar: 0, diasUltimaVisitaDomiciliar: 7, endereco: "Rua A, 1, Centro" }),
      cidadao("b", "06", { mesesUltimaVisitaDomiciliar: 1, diasUltimaVisitaDomiciliar: 2, endereco: "Rua B, 2, Centro" }),
    ], { inicio: "2026-12-01", fim: "2026-12-07" });
    expect(ranking[0]).toMatchObject({ domiciliosVisitadosPec: 1, cidadaosComVisitaPec: 1 });
  });

  it("usa os totais oficiais informados para novembro sem inventar visitas ausentes", () => {
    const ranking = rankingVisitasPec([cidadao("a", "06", { endereco: "Rua A, 1, Centro" }), cidadao("b", "08", { endereco: "Rua B, 2, Centro" })], { inicio: "2026-11-01", fim: "2026-11-30" });
    expect(ranking.find((item) => item.microarea === "06")).toMatchObject({ visitasRelatorioPec: 340, domiciliosVisitadosPec: 89, referenciaOficial: true });
    expect(ranking.find((item) => item.microarea === "08")).toMatchObject({ visitasRelatorioPec: null, domiciliosVisitadosPec: 124, referenciaOficial: true });
  });

  it("gera flag nominal para vacina atrasada", () => {
    const pessoa = cidadao("a", "06", { vacinasBuscaAtiva: [{ grupoAlvo: "Infantil", faixaEtaria: "0 a 9", status: "Atrasada", imunobiologico: "BCG", dose: "1" }] });
    expect(buscarAtivos([pessoa], "vacinas", new Date(), "06")).toHaveLength(1);
    expect(buscarAtivos([pessoa], "vacinas", new Date(), "07")).toHaveLength(0);
  });
});
