import { db, registrarVisita } from "./acs-db";
import { gerarPrioridades } from "./priority";
import type { Cidadao, ItemRotinaVisita, RegrasPrioridade, RotinaVisitas } from "./domain";
import { mesmaMicroarea } from "./microarea";

function hojeLocal() {
  const data = new Date();
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, "0");
  const dia = String(data.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

function diasDesdeVisita(cidadao: Cidadao) {
  if (cidadao.diasUltimaVisitaDomiciliar !== null) return cidadao.diasUltimaVisitaDomiciliar;
  if (cidadao.mesesUltimaVisitaDomiciliar !== null) return cidadao.mesesUltimaVisitaDomiciliar * 30;
  return Number.POSITIVE_INFINITY;
}

export function ruaParaRota(endereco: string | null) {
  const rua = (endereco ?? "").split(",")[0]?.trim() ?? "";
  return rua.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR") || "endereco não informado";
}

function ordenarPorRota<T extends { cidadao: Cidadao }>(itens: T[]) {
  return [...itens].sort((a, b) => ruaParaRota(a.cidadao.endereco).localeCompare(ruaParaRota(b.cidadao.endereco), "pt-BR") || a.cidadao.nome.localeCompare(b.cidadao.nome, "pt-BR"));
}

export function candidatosParaAgenda(cidadaos: Cidadao[], regras: RegrasPrioridade, microarea: string | null, usados = new Set<string>(), meta = 10) {
  const filtrados = cidadaos.filter((item) => mesmaMicroarea(item.microarea, microarea) && !usados.has(item.id));
  const prioridades = gerarPrioridades(filtrados, regras);
  const porId = new Map(filtrados.map((item) => [item.id, item]));
  const priorizadosPorCidadao = new Map<string, { cidadao: Cidadao; motivos: string[]; peso: number; indicador: boolean }>();
  const pesos = { alta: 0, media: 1, atencao: 2 };
  prioridades.forEach((prioridade) => {
    const cidadao = porId.get(prioridade.cidadaoId);
    if (!cidadao) return;
    const existente = priorizadosPorCidadao.get(cidadao.id);
    if (existente) {
      if (!existente.motivos.includes(prioridade.categoria)) existente.motivos.push(prioridade.categoria);
      existente.peso = Math.min(existente.peso, pesos[prioridade.nivel]);
      existente.indicador ||= prioridade.categoria !== "Visita domiciliar";
      return;
    }
    priorizadosPorCidadao.set(cidadao.id, { cidadao, motivos: [prioridade.categoria], peso: pesos[prioridade.nivel], indicador: prioridade.categoria !== "Visita domiciliar" });
  });
  const priorizados = Array.from(priorizadosPorCidadao.values());
  const atrasados = [...filtrados].sort((a, b) => diasDesdeVisita(b) - diasDesdeVisita(a) || a.nome.localeCompare(b.nome, "pt-BR"));
  const primeiraParte = Math.min(5, meta);
  const selecionados = atrasados.slice(0, primeiraParte).map((cidadao) => {
    const motivos = priorizados.find((item) => item.cidadao.id === cidadao.id)?.motivos.filter((motivo) => motivo !== "Visita domiciliar") ?? [];
    return { cidadao, motivo: ["Visita domiciliar · mais atrasada", ...motivos].join(" · ") };
  });
  const idsSelecionados = new Set(selecionados.map((item) => item.cidadao.id));
  const vagasAcompanhamento = Math.max(0, meta - selecionados.length);
  const candidatosIndicador = priorizados.filter((item) => item.indicador && !idsSelecionados.has(item.cidadao.id)).sort((a, b) => a.peso - b.peso || a.cidadao.nome.localeCompare(b.cidadao.nome, "pt-BR"));
  const quantidadeIndicadores = Math.min(2, vagasAcompanhamento);
  const acompanhamento = [...candidatosIndicador.slice(0, quantidadeIndicadores), ...priorizados.filter((item) => !idsSelecionados.has(item.cidadao.id) && !candidatosIndicador.slice(0, quantidadeIndicadores).some((selecionado) => selecionado.cidadao.id === item.cidadao.id)).sort((a, b) => a.peso - b.peso || diasDesdeVisita(b.cidadao) - diasDesdeVisita(a.cidadao) || a.cidadao.nome.localeCompare(b.cidadao.nome, "pt-BR"))].slice(0, vagasAcompanhamento).map((item) => ({ cidadao: item.cidadao, motivo: `Acompanhamento: ${item.motivos.join(" · ")}` }));
  const selecionadosComPrioridade = ordenarPorRota([...selecionados, ...acompanhamento]);
  const idsPriorizados = new Set(selecionadosComPrioridade.map((item) => item.cidadao.id));
  const complementares = filtrados.filter((item) => !idsPriorizados.has(item.id)).sort((a, b) => ruaParaRota(a.endereco).localeCompare(ruaParaRota(b.endereco), "pt-BR") || a.nome.localeCompare(b.nome, "pt-BR")).map((cidadao) => ({ cidadao, motivo: "Acompanhamento programado" }));
  return [...selecionadosComPrioridade, ...complementares];
}

export async function criarRotina(meta: number, cidadaos: Cidadao[], regras: RegrasPrioridade, microarea: string | null, data = hojeLocal(), cidadaosSelecionados: string[] | null = null) {
  const existente = (await db.rotinas.where("data").equals(data).toArray()).find((item) => mesmaMicroarea(item.microarea, microarea));
  if (existente) return existente;
  const rotina: RotinaVisitas = { id: crypto.randomUUID(), data, microarea, meta, criadaEm: Date.now() };
  const candidatos = candidatosParaAgenda(cidadaos, regras, microarea, new Set(), meta);
  const selecionados = cidadaosSelecionados === null ? candidatos.slice(0, meta) : candidatos.filter((item) => cidadaosSelecionados.includes(item.cidadao.id)).slice(0, meta);
  const itens: ItemRotinaVisita[] = selecionados.map((item, indice) => ({ id: crypto.randomUUID(), rotinaId: rotina.id, cidadaoId: item.cidadao.id, ordem: indice + 1, status: "pendente", motivo: item.motivo, visitaId: null, substituiItemId: null, anotacoes: null, iniciadoEm: null, atualizadoEm: Date.now() }));
  await db.transaction("rw", db.rotinas, db.itensRotina, async () => { await db.rotinas.add(rotina); await db.itensRotina.bulkAdd(itens); });
  return rotina;
}

export async function adicionarCidadaoNaAgenda(cidadaoId: string, meta: number, cidadaos: Cidadao[], regras: RegrasPrioridade, microarea: string | null, data = hojeLocal()) {
  let rotina = (await db.rotinas.where("data").equals(data).toArray()).find((item) => mesmaMicroarea(item.microarea, microarea));
  if (!rotina) {
    rotina = { id: crypto.randomUUID(), data, microarea, meta, criadaEm: Date.now() };
    await db.rotinas.add(rotina);
  }
  const itens = await db.itensRotina.where("rotinaId").equals(rotina.id).toArray();
  if (itens.some((item) => item.cidadaoId === cidadaoId)) return { rotina, adicionada: false };
  const candidato = candidatosParaAgenda(cidadaos, regras, microarea).find((item) => item.cidadao.id === cidadaoId);
  await db.itensRotina.add({ id: crypto.randomUUID(), rotinaId: rotina.id, cidadaoId, ordem: Math.max(...itens.map((item) => item.ordem), 0) + 1, status: "pendente", motivo: candidato?.motivo ?? "Adicionado manualmente pelo ACS", visitaId: null, substituiItemId: null, anotacoes: null, iniciadoEm: null, atualizadoEm: Date.now() });
  return { rotina, adicionada: true };
}

export async function criarRotinasDaSemana(meta: number, cidadaos: Cidadao[], regras: RegrasPrioridade, microarea: string | null, referencia = new Date()) {
  const inicio = new Date(referencia);
  inicio.setHours(12, 0, 0, 0);
  inicio.setDate(inicio.getDate() - ((inicio.getDay() + 6) % 7));
  const rotinas: RotinaVisitas[] = [];
  for (let deslocamento = 0; deslocamento < 7; deslocamento += 1) {
    const data = new Date(inicio);
    data.setDate(inicio.getDate() + deslocamento);
    const texto = `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, "0")}-${String(data.getDate()).padStart(2, "0")}`;
    rotinas.push(await criarRotina(meta, cidadaos, regras, microarea, texto));
  }
  return rotinas;
}

export async function iniciarAtendimento(item: ItemRotinaVisita) {
  await db.itensRotina.update(item.id, { status: "em_atendimento", iniciadoEm: item.iniciadoEm ?? Date.now(), atualizadoEm: Date.now() });
}

export async function salvarAnotacoesAtendimento(item: ItemRotinaVisita, anotacoes: string) {
  await db.itensRotina.update(item.id, { anotacoes: anotacoes.trim() || null, atualizadoEm: Date.now() });
}

export async function concluirItemRotina(item: ItemRotinaVisita, dataVisita = hojeLocal(), observacoes: string | null = null) {
  const texto = observacoes?.trim() || item.anotacoes?.trim() || "Visita concluída na agenda.";
  const visitaId = await registrarVisita({ cidadaoId: item.cidadaoId, data: dataVisita, tipo: "Domiciliar", situacao: "concluida", observacoes: texto });
  await db.itensRotina.update(item.id, { status: "concluida", visitaId, atualizadoEm: Date.now() });
}

export async function registrarAusenciaERepor(item: ItemRotinaVisita, rotina: RotinaVisitas, cidadaos: Cidadao[], regras: RegrasPrioridade, observacoes: string | null = null) {
  const visitaId = await registrarVisita({ cidadaoId: item.cidadaoId, data: rotina.data, tipo: "Busca ativa", situacao: "ausente", observacoes: observacoes ?? item.anotacoes ?? "Cidadão ausente na agenda." });
  await db.itensRotina.update(item.id, { status: "ausente", visitaId, atualizadoEm: Date.now() });

  const itens = await db.itensRotina.where("rotinaId").equals(rotina.id).toArray();
  const usados = new Set(itens.map((registro) => registro.cidadaoId));
  const proximo = candidatosParaAgenda(cidadaos, regras, rotina.microarea, usados)[0];
  if (!proximo) return false;
  await db.itensRotina.add({ id: crypto.randomUUID(), rotinaId: rotina.id, cidadaoId: proximo.cidadao.id, ordem: Math.max(...itens.map((registro) => registro.ordem), 0) + 1, status: "pendente", motivo: proximo.motivo, visitaId: null, substituiItemId: item.id, anotacoes: null, iniciadoEm: null, atualizadoEm: Date.now() });
  return true;
}

export async function apagarRotinaDoDia(rotinaId: string) {
  await db.transaction("rw", db.rotinas, db.itensRotina, async () => { await db.itensRotina.where("rotinaId").equals(rotinaId).delete(); await db.rotinas.delete(rotinaId); });
}

export async function adicionarLembrete(data: string, microarea: string | null, texto: string) {
  const valor = texto.trim();
  if (!valor) return null;
  const lembrete = { id: crypto.randomUUID(), data, microarea, texto: valor, concluido: false, criadoEm: Date.now(), atualizadoEm: Date.now() };
  await db.lembretes.add(lembrete);
  return lembrete;
}

export async function alternarLembrete(id: string, concluido: boolean) {
  await db.lembretes.update(id, { concluido, atualizadoEm: Date.now() });
}

export async function apagarLembrete(id: string) {
  await db.lembretes.delete(id);
}

export async function criarTarefaAtualizacaoPec(cidadaoId: string, motivo: string) {
  const texto = motivo.trim();
  if (!texto) return null;
  const tarefa = { id: crypto.randomUUID(), cidadaoId, motivo: texto, concluida: false, criadaEm: Date.now(), concluidaEm: null };
  await db.tarefasPec.add(tarefa);
  return tarefa;
}

export async function concluirTarefaAtualizacaoPec(id: string) {
  await db.tarefasPec.update(id, { concluida: true, concluidaEm: Date.now() });
}
