import { idadeEmAnos, idadeEmMeses, mesesDesde, paraData } from "./date-utils";
import { normalizarRegrasPrioridade, type Cidadao, type Prioridade, type RegrasPrioridade } from "./domain";
import { avaliarAcompanhamentoAntropometrico } from "./bolsa-familia";
import { recenciaDinamicaPec } from "./recencia";
import { avaliarGestacao } from "./gestacao";

function consultasEsperadas(igSemanas: string | null): number {
  const semanas = Number(String(igSemanas ?? "").match(/\d+/)?.[0]);
  if (!Number.isFinite(semanas) || semanas <= 0) return 1;
  return Math.min(7, Math.max(1, Math.ceil((semanas / 40) * 7)));
}

export function gerarPrioridades(cidadaos: Cidadao[], regras: RegrasPrioridade): Prioridade[] {
  const regrasAtivas = normalizarRegrasPrioridade(regras);
  const prioridades: Prioridade[] = [];

  cidadaos.forEach((cidadaoOriginal) => {
    const cidadao = recenciaDinamicaPec(cidadaoOriginal);
    const identificador = cidadao.nome || "Cidadão sem nome informado";
    const gestacao = avaliarGestacao(cidadao);
    const gestanteAtiva = gestacao.ativa;
    const mesesVisita = cidadao.mesesUltimaVisitaDomiciliar;
    const diasVisita = mesesVisita !== null ? mesesVisita * 30 + (cidadao.diasUltimaVisitaDomiciliar ?? 0) : cidadao.diasUltimaVisitaDomiciliar;
    const beneficiarioBolsa = /^(sim|s|true|1|yes)$/i.test(cidadao.beneficiarioBolsaFamilia ?? "");
    const condicaoEspecial = Boolean(cidadao.isDiabetico || cidadao.isHipertenso || cidadao.isAcamado || cidadao.isDomiciliado || gestanteAtiva || cidadao.isIdoso || beneficiarioBolsa);
    const pendenciasCriticas = [
      cidadao.isDiabetico && (mesesDesde(cidadao.dataUltimaHemoglobinaGlicada) === null || mesesDesde(cidadao.dataUltimaHemoglobinaGlicada)! > regrasAtivas.mesesDiabetes),
      cidadao.isHipertenso && (mesesDesde(cidadao.dataUltimaConsultaHipertensao) === null || mesesDesde(cidadao.dataUltimaConsultaHipertensao)! > regrasAtivas.mesesHipertensao),
      cidadao.isMulher && (mesesDesde(cidadao.examePreventivoUltimaAvaliacao) === null || mesesDesde(cidadao.examePreventivoUltimaAvaliacao)! > regrasAtivas.mesesPreventivo),
      (cidadao.vacinasBuscaAtiva ?? []).some((vacina) => /atrasad|pendente|não realizada|nao realizada/i.test(vacina.status ?? "")),
    ].filter(Boolean).length;
    const limiteVermelho = condicaoEspecial ? 60 : 90;
    const limiteAmarelo = condicaoEspecial ? 30 : 60;
    if (regrasAtivas.categoriasAtivas.visitaDomiciliar && diasVisita !== null && diasVisita > limiteAmarelo) {
      prioridades.push({
        id: `${cidadao.id}:visita`,
        cidadaoId: cidadao.id,
        nivel: (diasVisita !== null && (diasVisita > limiteVermelho || (diasVisita > 30 && pendenciasCriticas >= 2))) ? "alta" : "media",
        categoria: "Visita domiciliar",
        titulo: `${identificador}: visita em atraso`,
        detalhe: `A última visita registrada foi há aproximadamente ${diasVisita ?? 0} dia(s).${condicaoEspecial ? " Este cidadão possui condição de acompanhamento prioritário." : ""}`,
        referencia: null,
      });
    }

    const dataDesfecho = paraData(cidadao.dataDesfechoGestacao);
    const diasPuerperio = dataDesfecho ? Math.floor((Date.now() - dataDesfecho.getTime()) / 86_400_000) : null;
    if (regrasAtivas.categoriasAtivas.gestacao && diasPuerperio !== null && diasPuerperio >= 0 && diasPuerperio <= 42 && ((cidadao.qtdConsultasPuerperio ?? 0) < 1 || (cidadao.qtdVisitasPuerperio ?? 0) < 1)) {
      prioridades.push({ id: `${cidadao.id}:puerperio`, cidadaoId: cidadao.id, nivel: diasPuerperio > 30 ? "alta" : "media", categoria: "Gestação e puerpério", titulo: `${identificador}: acompanhamento puerperal pendente`, detalhe: `Puerpério há ${diasPuerperio} dia(s); registre consulta e visita puerperal.`, referencia: cidadao.dataDesfechoGestacao ?? null });
    }

    const idade = idadeEmAnos(cidadao.dataNascimento);
    const mesesPreventivo = mesesDesde(cidadao.examePreventivoUltimaAvaliacao);
    if (regrasAtivas.categoriasAtivas.saudeMulher && cidadao.isMulher && idade !== null && idade >= 25 && idade <= 64 && (mesesPreventivo === null || mesesPreventivo > regrasAtivas.mesesPreventivo)) {
      prioridades.push({
        id: `${cidadao.id}:preventivo`,
        cidadaoId: cidadao.id,
        nivel: "media",
        categoria: "Saúde da mulher",
        titulo: `${identificador}: rastreamento pendente`,
        detalhe: mesesPreventivo === null ? "Não há avaliação de rastreamento registrada." : `Última avaliação há ${mesesPreventivo} mês(es).`,
        referencia: cidadao.examePreventivoUltimaAvaliacao,
      });
    }

    const mesesHemoglobina = mesesDesde(cidadao.dataUltimaHemoglobinaGlicada);
    const mesesConsultaDiabetes = mesesDesde(cidadao.dataUltimaConsultaDiabetes);
    if (regrasAtivas.categoriasAtivas.diabetes && cidadao.isDiabetico && (mesesHemoglobina === null || mesesHemoglobina > regrasAtivas.mesesDiabetes || mesesConsultaDiabetes === null || mesesConsultaDiabetes > regrasAtivas.mesesDiabetes)) {
      prioridades.push({
        id: `${cidadao.id}:diabetes`,
        cidadaoId: cidadao.id,
        nivel: "alta",
        categoria: "Diabetes",
        titulo: `${identificador}: acompanhamento de diabetes`,
        detalhe: "Há pendência de hemoglobina glicada ou de consulta no intervalo configurado.",
        referencia: cidadao.dataUltimaHemoglobinaGlicada ?? cidadao.dataUltimaConsultaDiabetes,
      });
    }

    const mesesConsultaHiper = mesesDesde(cidadao.dataUltimaConsultaHipertensao);
    const mesesPressao = mesesDesde(cidadao.dataUltimaMedicaoPressao);
    if (regrasAtivas.categoriasAtivas.hipertensao && cidadao.isHipertenso && (mesesConsultaHiper === null || mesesConsultaHiper > regrasAtivas.mesesHipertensao || mesesPressao === null || mesesPressao > regrasAtivas.mesesHipertensao)) {
      prioridades.push({
        id: `${cidadao.id}:hipertensao`,
        cidadaoId: cidadao.id,
        nivel: "alta",
        categoria: "Hipertensão",
        titulo: `${identificador}: acompanhamento de hipertensão`,
        detalhe: "Há pendência de consulta ou aferição de pressão no intervalo configurado.",
        referencia: cidadao.dataUltimaConsultaHipertensao ?? cidadao.dataUltimaMedicaoPressao,
      });
    }

    const esperado = consultasEsperadas(gestacao.semanas !== null ? String(gestacao.semanas) : cidadao.igSemanas);
    if (regrasAtivas.categoriasAtivas.gestacao && gestanteAtiva && (cidadao.qtdConsultasPreNatal ?? 0) < esperado) {
      prioridades.push({
        id: `${cidadao.id}:gestacao`,
        cidadaoId: cidadao.id,
        nivel: "alta",
        categoria: "Gestação e puerpério",
        titulo: `${identificador}: pré-natal requer atenção`,
        detalhe: `Há ${cidadao.qtdConsultasPreNatal ?? 0} consulta(s); referência esperada: ${esperado} para aproximadamente ${gestacao.semanas ?? cidadao.igSemanas ?? "?"} semana(s).`,
        referencia: cidadao.dataDum ?? cidadao.igSemanas,
      });
    }

    const idadeMeses = idadeEmMeses(cidadao.dataNascimento);
    if (regrasAtivas.categoriasAtivas.puericultura && idadeMeses !== null && idadeMeses <= 24 && cidadao.qtdConsultasAte24Meses !== null && cidadao.qtdConsultasAte24Meses < regrasAtivas.metaConsultasPuericultura) {
      prioridades.push({ id: `${cidadao.id}:puericultura`, cidadaoId: cidadao.id, nivel: "media", categoria: "Puericultura", titulo: `${identificador}: consultas de puericultura`, detalhe: `${cidadao.qtdConsultasAte24Meses} consulta(s) até 24 meses; referência local: ${regrasAtivas.metaConsultasPuericultura}.`, referencia: cidadao.dataPrimeiraConsultaInfantil });
    }

    const antropometria = avaliarAcompanhamentoAntropometrico(cidadao);
    if (regrasAtivas.categoriasAtivas.antropometriaInfantil && idadeMeses !== null && idadeMeses < 12 * 12 && (antropometria.situacao === "sem-registro" || (antropometria.diasDesdeMedicao ?? 0) > regrasAtivas.diasAcompanhamentoAntropometrico)) {
      prioridades.push({ id: `${cidadao.id}:antropometria`, cidadaoId: cidadao.id, nivel: "media", categoria: "Peso e altura infantil", titulo: `${identificador}: acompanhamento antropométrico`, detalhe: antropometria.situacao === "sem-registro" ? "Peso, altura ou data da medição não foram informados." : `Última medição há ${antropometria.diasDesdeMedicao} dia(s); limite local: ${regrasAtivas.diasAcompanhamentoAntropometrico}.`, referencia: cidadao.dataUltimaMedicaoPesoAltura });
    }

    const mesesAtendimentoIdoso = Math.min(...[cidadao.mesesUltimoAtendimentoMedico, cidadao.mesesUltimoAtendimentoEnfermagem].filter((valor): valor is number => valor !== null));
    if (regrasAtivas.categoriasAtivas.pessoaIdosa && cidadao.isIdoso && (!Number.isFinite(mesesAtendimentoIdoso) || mesesAtendimentoIdoso > regrasAtivas.mesesIdosoAtendimento)) {
      prioridades.push({ id: `${cidadao.id}:idoso`, cidadaoId: cidadao.id, nivel: "media", categoria: "Pessoa idosa", titulo: `${identificador}: acompanhamento da pessoa idosa`, detalhe: "Não há atendimento médico ou de enfermagem no intervalo local definido.", referencia: null });
    }

    const mesesOdontologico = cidadao.mesesUltimoAtendimentoOdontologico;
    if (regrasAtivas.categoriasAtivas.saudeBucal && cidadao.isSaudeBucal && (mesesOdontologico === null || mesesOdontologico > regrasAtivas.mesesSaudeBucal)) {
      prioridades.push({ id: `${cidadao.id}:bucal`, cidadaoId: cidadao.id, nivel: "atencao", categoria: "Saúde bucal", titulo: `${identificador}: acompanhamento odontológico`, detalhe: mesesOdontologico === null ? "Não há atendimento odontológico informado." : `Último atendimento há ${mesesOdontologico} mês(es); limite local: ${regrasAtivas.mesesSaudeBucal}.`, referencia: null });
    }
  });

  const ordem = { alta: 0, media: 1, atencao: 2 };
  return prioridades.sort((a, b) => ordem[a.nivel] - ordem[b.nivel] || a.titulo.localeCompare(b.titulo));
}
