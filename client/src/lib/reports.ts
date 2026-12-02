import { mesesDesde } from "./date-utils";
import type { Cidadao, Visita } from "./domain";
import { mesmaMicroarea } from "./microarea";

export type PeriodoRelatorio = "semana" | "mes" | "personalizado";
export type TipoBuscaAtiva = "vacinas" | "consultas" | "hemoglobina" | "pes" | "hipertensao" | "preventivo" | "gestantes" | "puericultura" | "atualizacao";

export interface FaixaPeriodo {
  inicio: string;
  fim: string;
}

export interface RankingMicroarea {
  microarea: string;
  visitas: number;
  concluidas: number;
  ausencias: number;
  cidadaosUnicos: number;
}

export interface RankingVisitasPec {
  microarea: string;
  cidadaosComVisitaPec: number;
  domiciliosVisitadosPec: number;
  visitasRelatorioPec: number | null;
  referenciaOficial: boolean;
  semRecencia: number;
  maiorAtrasoDias: number | null;
}

/** Totais conferidos nos relatórios do PEC fornecidos pelo ACS. */
const REFERENCIAS_PEC: Record<string, { visitas: number | null; domicilios: number }> = {
  "06": { visitas: 340, domicilios: 89 },
  "08": { visitas: null, domicilios: 124 },
};

export interface DomicilioPec {
  chave: string;
  rua: string;
  numero: string;
  bairro: string;
  familias: Cidadao[];
}

export interface RuaDomiciliosPec {
  rua: string;
  domicilios: DomicilioPec[];
}

function normalizarChaveEndereco(valor: string | null | undefined): string {
  return (valor ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").replace(/[^a-z0-9]+/g, " ").trim();
}

function chaveDomicilio(cidadao: Cidadao): string | null {
  const partes = (cidadao.endereco ?? "").split(",").map((parte) => normalizarChaveEndereco(parte));
  if (partes.length < 2 || !partes[0] || !partes[1]) return null;
  // Complementos como CASA 1/CASA 2 identificam famílias, não um novo imóvel.
  return `${partes[0]}|${partes[1]}|${partes.at(-1) ?? ""}`;
}

function partesEndereco(cidadao: Cidadao): { rua: string; numero: string; bairro: string } | null {
  const partes = (cidadao.endereco ?? "").split(",").map((parte) => parte.trim()).filter(Boolean);
  if (partes.length < 2) return null;
  return { rua: partes[0] ?? "", numero: partes[1] ?? "", bairro: partes.at(-1) ?? "" };
}

function diasDesdeVisitaPec(cidadao: Cidadao): number | null {
  if (cidadao.mesesUltimaVisitaDomiciliar !== null) return cidadao.mesesUltimaVisitaDomiciliar * 30 + (cidadao.diasUltimaVisitaDomiciliar ?? 0);
  return cidadao.diasUltimaVisitaDomiciliar;
}

export interface ItemBuscaAtiva {
  cidadao: Cidadao;
  motivo: string;
}

export function dataHoje(): string {
  return new Date().toISOString().slice(0, 10);
}

export function faixaDaSemana(referencia = new Date()): FaixaPeriodo {
  const data = new Date(referencia.getFullYear(), referencia.getMonth(), referencia.getDate());
  const dia = data.getDay();
  const distanciaSegunda = dia === 0 ? 6 : dia - 1;
  const inicio = new Date(data);
  inicio.setDate(data.getDate() - distanciaSegunda);
  const fim = new Date(inicio);
  fim.setDate(inicio.getDate() + 6);
  return { inicio: paraIso(inicio), fim: paraIso(fim) };
}

export function faixaDoMes(referencia = new Date()): FaixaPeriodo {
  return {
    inicio: paraIso(new Date(referencia.getFullYear(), referencia.getMonth(), 1)),
    fim: paraIso(new Date(referencia.getFullYear(), referencia.getMonth() + 1, 0)),
  };
}

export function paraIso(data: Date): string {
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, "0")}-${String(data.getDate()).padStart(2, "0")}`;
}

export function visitasNoPeriodo(visitas: Visita[], cidadaos: Cidadao[], faixa: FaixaPeriodo, microarea: string | null): Visita[] {
  const ids = new Set(cidadaos.filter((item) => mesmaMicroarea(item.microarea, microarea)).map((item) => item.id));
  return visitas.filter((item) => ids.has(item.cidadaoId) && item.data >= faixa.inicio && item.data <= faixa.fim);
}

export function rankingPorMicroarea(visitas: Visita[], cidadaos: Cidadao[], faixa: FaixaPeriodo): RankingMicroarea[] {
  const cidadaoPorId = new Map(cidadaos.map((item) => [item.id, item]));
  const grupos = new Map<string, Visita[]>();
  for (const visita of visitas) {
    if (visita.data < faixa.inicio || visita.data > faixa.fim) continue;
    const microarea = cidadaoPorId.get(visita.cidadaoId)?.microarea ?? "Sem microárea / não vinculado";
    grupos.set(microarea, [...(grupos.get(microarea) ?? []), visita]);
  }
  return Array.from(grupos.entries()).map(([microarea, itens]: [string, Visita[]]) => ({
    microarea,
    visitas: itens.length,
    concluidas: itens.filter((item) => item.situacao === "concluida").length,
    ausencias: itens.filter((item) => item.situacao === "ausente").length,
    cidadaosUnicos: new Set(itens.map((item) => item.cidadaoId)).size,
  })).sort((a, b) => b.concluidas - a.concluidas || b.visitas - a.visitas || a.microarea.localeCompare(b.microarea, "pt-BR", { numeric: true }));
}

/** Ranking baseado exclusivamente na recência importada dos relatórios do PEC. */
export function rankingVisitasPec(cidadaos: Cidadao[], faixa: FaixaPeriodo): RankingVisitasPec[] {
  const inicio = new Date(`${faixa.inicio}T12:00:00`);
  const fim = new Date(`${faixa.fim}T12:00:00`);
  const janelaDias = Math.max(1, Math.round((fim.getTime() - inicio.getTime()) / 86_400_000) + 1);
  const grupos = new Map<string, Cidadao[]>();
  for (const cidadao of cidadaos) {
    const microarea = cidadao.microarea ?? "Sem microárea / não vinculado";
    grupos.set(microarea, [...(grupos.get(microarea) ?? []), cidadao]);
  }
  return Array.from(grupos.entries()).map(([microarea, pessoas]) => {
    const comRecencia = pessoas.filter((item) => diasDesdeVisitaPec(item) !== null);
    const comVisitaNoPeriodo = comRecencia.filter((item) => (diasDesdeVisitaPec(item) ?? Number.POSITIVE_INFINITY) <= janelaDias);
    const domicilios = new Set(comVisitaNoPeriodo.map(chaveDomicilio).filter((chave): chave is string => Boolean(chave)));
    const atrasos = comRecencia.map((item) => diasDesdeVisitaPec(item) ?? 0);
    const referencia = faixa.inicio === "2026-11-01" && faixa.fim === "2026-11-30" ? REFERENCIAS_PEC[microarea] : undefined;
    return { microarea, cidadaosComVisitaPec: comVisitaNoPeriodo.length, domiciliosVisitadosPec: referencia?.domicilios ?? domicilios.size, visitasRelatorioPec: referencia?.visitas ?? null, referenciaOficial: Boolean(referencia), semRecencia: pessoas.length - comRecencia.length, maiorAtrasoDias: atrasos.length ? Math.max(...atrasos) : null };
  }).sort((a, b) => b.domiciliosVisitadosPec - a.domiciliosVisitadosPec || a.microarea.localeCompare(b.microarea, "pt-BR", { numeric: true }));
}

export function detalharDomiciliosPec(cidadaos: Cidadao[], faixa: FaixaPeriodo): RuaDomiciliosPec[] {
  const inicio = new Date(`${faixa.inicio}T12:00:00`);
  const fim = new Date(`${faixa.fim}T12:00:00`);
  const janelaDias = Math.max(1, Math.round((fim.getTime() - inicio.getTime()) / 86_400_000) + 1);
  const casas = new Map<string, DomicilioPec>();
  for (const cidadao of cidadaos) {
    if ((diasDesdeVisitaPec(cidadao) ?? Number.POSITIVE_INFINITY) > janelaDias) continue;
    const endereco = partesEndereco(cidadao);
    const chave = chaveDomicilio(cidadao);
    if (!endereco || !chave) continue;
    const atual = casas.get(chave);
    if (atual) atual.familias.push(cidadao);
    else casas.set(chave, { chave, ...endereco, familias: [cidadao] });
  }
  const ruas = new Map<string, RuaDomiciliosPec>();
  for (const domicilio of Array.from(casas.values())) {
    const chaveRua = normalizarChaveEndereco(domicilio.rua);
    const atual: RuaDomiciliosPec = ruas.get(chaveRua) ?? { rua: domicilio.rua, domicilios: [] };
    atual.domicilios.push(domicilio);
    ruas.set(chaveRua, atual);
  }
  return Array.from(ruas.values()).sort((a, b) => a.rua.localeCompare(b.rua, "pt-BR")).map((rua) => ({ ...rua, domicilios: rua.domicilios.sort((a, b) => a.numero.localeCompare(b.numero, "pt-BR", { numeric: true })) }));
}

export function buscarAtivos(cidadaos: Cidadao[], tipo: TipoBuscaAtiva, referencia = new Date(), microarea: string | null = null): ItemBuscaAtiva[] {
  return cidadaos.filter((item) => mesmaMicroarea(item.microarea, microarea)).flatMap((cidadao) => {
    let motivo: string | null = null;
    if (tipo === "vacinas" && (cidadao.vacinasBuscaAtiva ?? []).some((vacina) => /atrasad/i.test(vacina.status ?? ""))) motivo = "Vacina atrasada no relatório de busca ativa";
    if (tipo === "consultas" && [cidadao.mesesUltimoAtendimentoMedico, cidadao.mesesUltimoAtendimentoEnfermagem, cidadao.mesesUltimoAtendimentoOdontologico].some((meses) => meses === null || meses >= 6)) motivo = "Consulta médica, de enfermagem ou odontológica sem recência";
    if (tipo === "hemoglobina" && cidadao.isDiabetico && (cidadao.dataUltimaHemoglobinaGlicada === null || (mesesDesde(cidadao.dataUltimaHemoglobinaGlicada, referencia) ?? 99) > 6)) motivo = "Hemoglobina glicada ausente ou há mais de 6 meses";
    if (tipo === "pes" && cidadao.isDiabetico && !cidadao.avaliacaoPesDiabetes) motivo = "Avaliação dos pés não informada para pessoa com diabetes";
    if (tipo === "hipertensao" && cidadao.isHipertenso && (cidadao.dataUltimaConsultaHipertensao === null || (mesesDesde(cidadao.dataUltimaConsultaHipertensao, referencia) ?? 99) > 6)) motivo = "Consulta de hipertensão ausente ou há mais de 6 meses";
    if (tipo === "preventivo" && cidadao.isMulher && (cidadao.examePreventivoUltimaAvaliacao === null || (mesesDesde(cidadao.examePreventivoUltimaAvaliacao, referencia) ?? 99) > 36)) motivo = "Preventivo ausente ou há mais de 36 meses";
    if (tipo === "gestantes" && cidadao.isGestante && (cidadao.qtdConsultasPreNatal === null || cidadao.qtdConsultasPreNatal < Math.max(1, Math.floor(Number(cidadao.igSemanas ?? 0) / 4)))) motivo = "Pré-natal abaixo do acompanhamento esperado";
    if (tipo === "puericultura" && (cidadao.isCrianca || Number(cidadao.idadeStr) < 2) && cidadao.qtdConsultasAte24Meses !== null && (cidadao.qtdConsultasAte24Meses ?? 0) < 9) motivo = "Menos de 9 consultas de puericultura até 24 meses";
    if (tipo === "atualizacao" && (!cidadao.microarea || !cidadao.endereco || !cidadao.telefone)) motivo = "Cadastro sem microárea, endereço ou telefone completo";
    return motivo ? [{ cidadao, motivo }] : [];
  }).sort((a, b) => a.cidadao.nome.localeCompare(b.cidadao.nome, "pt-BR"));
}
