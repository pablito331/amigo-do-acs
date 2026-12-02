import Papa from "papaparse";
import { db } from "./acs-db";
import { LISTAS_TEMATICAS, type Cidadao, type Importacao, type ListaTematica, type RegistroVacinaBuscaAtiva } from "./domain";
import { faixaDoMes, rankingVisitasPec } from "./reports";

type LinhaCsv = Record<string, string | undefined>;

export type ResultadoImportacao = Pick<Importacao, "listaTematica" | "microarea" | "totalLinhas" | "atualizados" | "novos" | "ignorados"> & {
  arquivo: string;
};

export function normalizarTextoCsv(valor: string | undefined): string | null {
  const limpo = valor?.replace(/^\uFEFF/, "").trim();
  return !limpo || limpo === "-" ? null : limpo;
}

export function numeroCsv(valor: string | undefined): number | null {
  const limpo = normalizarTextoCsv(valor);
  if (!limpo) return null;
  const normalizado = limpo.replace(/[^0-9,.-]/g, "").replace(",", ".");
  const resultado = Number(normalizado);
  return Number.isFinite(resultado) ? resultado : null;
}

function booleanoCsv(...valores: Array<string | undefined>): boolean | undefined {
  const presentes = valores.map(normalizarTextoCsv).filter((valor): valor is string => valor !== null);
  return presentes.length ? presentes.some((valor) => /^(sim|s|true|1|yes)$/i.test(valor)) : undefined;
}

export function alturaEmCentimetros(valor: string | undefined): number | null {
  const medida = numeroCsv(valor);
  if (medida === null || medida <= 0) return null;
  return medida <= 3 ? Math.round(medida * 100) : Math.round(medida);
}

export function normalizarIdentificador(valor: string | null): string | null {
  const digitos = valor?.replace(/\D/g, "") ?? "";
  return digitos.length ? digitos : null;
}

export function chaveImportacaoCidadao(linha: LinhaCsv): string | null {
  const identificador = normalizarIdentificador(normalizarTextoCsv(linha["CPF"]) ?? normalizarTextoCsv(linha["CPF/CNS"]));
  if (identificador) return `${identificador.length === 15 ? "cns" : "cpf"}:${identificador}`;
  const cns = normalizarIdentificador(normalizarTextoCsv(linha["CNS"]));
  if (cns) return `cns:${cns}`;
  const nome = normalizarTextoCsv(linha["Nome"]) ?? normalizarTextoCsv(linha["Nome do cidadão"]);
  const nascimento = normalizarTextoCsv(linha["Data de nascimento"]);
  if (!nome || !nascimento) return null;
  return `nome:${nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ")}|${nascimento}`;
}

function chaveNomeNascimento(linha: LinhaCsv): string | null {
  const nome = normalizarTextoCsv(linha["Nome"]) ?? normalizarTextoCsv(linha["Nome do cidadão"]);
  const nascimento = normalizarTextoCsv(linha["Data de nascimento"]);
  if (!nome || !nascimento) return null;
  return `nome:${nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ")}|${nascimento}`;
}

function endereco(linha: LinhaCsv): string | null {
  const partes = [linha["Rua"], linha["Número"], linha["Complemento"], linha["Bairro"]].map(normalizarTextoCsv).filter(Boolean);
  return partes.length ? partes.join(", ") : null;
}

function listaNoArquivo(texto: string): ListaTematica | null {
  const linhas = texto.split(/\r?\n/);
  const semAcentos = (valor: string) => valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleUpperCase("pt-BR");
  if (linhas.some((item) => semAcentos(item).includes("RELATORIO DE BUSCA ATIVA DE VACINACAO") || semAcentos(item).includes("BUSCA ATIVA DE VACINACAO"))) return "Busca ativa de vacinação";
  if (linhas.some((item) => semAcentos(item).includes("ACOMPANHAMENTO DE CIDADAOS VINCULADOS"))) return "Acompanhamento de cidadãos vinculados";
  const linha = linhas.find((item) => semAcentos(item).startsWith("LISTA TEMATICA;"));
  const valor = linha?.split(";").slice(1).join(";").trim() ?? "";
  const listaEncontrada = (LISTAS_TEMATICAS as readonly string[]).find((lista) => semAcentos(lista) === semAcentos(valor));
  return (listaEncontrada as ListaTematica | undefined) ?? null;
}

function microareaNoArquivo(texto: string): string | null {
  const linha = texto.split(/\r?\n/).find((item) => item.startsWith("Microárea(s);"));
  const microarea = normalizarTextoCsv(linha?.split(";").slice(1).join(";"));
  return microarea?.toLowerCase() === "todas" ? null : microarea;
}

function filtroNoArquivo(texto: string, rotulo: string): string | null {
  const linha = texto.split(/\r?\n/).find((item) => item.startsWith(`${rotulo};`));
  return normalizarTextoCsv(linha?.split(";").slice(1).join(";"));
}

function dadosAposCabecalho(texto: string): string {
  const linhas = texto.split(/\r?\n/);
  const indice = linhas.findIndex((linha) => {
    const normalizada = linha.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
    return normalizada.startsWith("nome;") || normalizada.startsWith("nome equipe;") || normalizada.startsWith("nome do cidadao;");
  });
  if (indice < 0) throw new Error("Não foi localizado o cabeçalho de cidadãos no CSV. Exporte um relatório do PEC/e-SUS.");
  return linhas.slice(indice).join("\n");
}

function valoresBase(linha: LinhaCsv): Partial<Cidadao> {
  const identificador = normalizarIdentificador(normalizarTextoCsv(linha["CPF"]) ?? normalizarTextoCsv(linha["CPF/CNS"]));
  const telefone = normalizarTextoCsv(linha["Telefone de contato"]) ?? normalizarTextoCsv(linha["Telefone celular"]) ?? normalizarTextoCsv(linha["Telefone residencial"]);
  const acamado = booleanoCsv(linha["Acamado"], linha["Pessoa acamada"], linha["Acamado/Domiciliado"]);
  const domiciliado = booleanoCsv(linha["Domiciliado"], linha["Pessoa domiciliada"], linha["Acamado/Domiciliado"]);
  return {
    nome: normalizarTextoCsv(linha["Nome"]) ?? normalizarTextoCsv(linha["Nome do cidadão"]) ?? "Cidadão sem nome",
    dataNascimento: normalizarTextoCsv(linha["Data de nascimento"]),
    idadeStr: normalizarTextoCsv(linha["Idade"]),
    sexo: normalizarTextoCsv(linha["Sexo"]),
    racaCor: normalizarTextoCsv(linha["Sexo, identidade de gênero e raça/cor"]),
    identidadeGenero: normalizarTextoCsv(linha["Identidade de gênero"]),
    condicaoGestacional: normalizarTextoCsv(linha["Condição"]),
    cpf: linha["CPF/CNS"] ? (identificador?.length === 11 ? identificador : null) : normalizarIdentificador(normalizarTextoCsv(linha["CPF"])),
    cns: linha["CPF/CNS"] ? (identificador?.length === 15 ? identificador : null) : normalizarIdentificador(normalizarTextoCsv(linha["CNS"])),
    microarea: normalizarTextoCsv(linha["Microárea"]),
    telefone,
    endereco: endereco(linha) ?? normalizarTextoCsv(linha["Endereço"]),
    equipeResponsavel: normalizarTextoCsv(linha["Nome equipe"]),
    ineEquipe: normalizarTextoCsv(linha["INE equipe"]),
    origemCadastro: normalizarTextoCsv(linha["Origem"]),
    dataUltimaAtualizacaoCadastral: normalizarTextoCsv(linha["Última atualização cadastral"]),
    diasUltimoAtendimentoMedico: numeroCsv(linha["Dias desde o último atendimento médico"]),
    mesesUltimoAtendimentoMedico: numeroCsv(linha["Meses desde o último atendimento médico"]),
    diasUltimoAtendimentoEnfermagem: numeroCsv(linha["Dias desde o último atendimento de enfermagem"]),
    mesesUltimoAtendimentoEnfermagem: numeroCsv(linha["Meses desde o último atendimento de enfermagem"]),
    diasUltimoAtendimentoOdontologico: numeroCsv(linha["Dias desde o último atendimento odontológico"]),
    mesesUltimoAtendimentoOdontologico: numeroCsv(linha["Meses desde o último atendimento odontológico"]),
    mesesUltimaVisitaDomiciliar: numeroCsv(linha["Meses desde a última visita domiciliar"]),
    diasUltimaVisitaDomiciliar: numeroCsv(linha["Dias desde a última visita domiciliar"]),
    pesoKg: numeroCsv(linha["Última medição de peso"]),
    alturaCm: alturaEmCentimetros(linha["Última medição de altura"]),
    dataUltimaMedicaoPesoAltura: normalizarTextoCsv(linha["Data da última medição de peso e altura"]),
    beneficiarioBolsaFamilia: normalizarTextoCsv(linha["Beneficiário do programa Bolsa Família"]),
    vigenciaBolsaFamilia: normalizarTextoCsv(linha["Vigência do programa Bolsa Família"]),
    registrosPesoAltura12Meses: normalizarTextoCsv(linha["Registros de peso e altura simultâneos nos últimos 12 meses"]),
    ultimaMedicaoPressao: normalizarTextoCsv(linha["Última medição de pressão arterial"]),
    dataUltimaMedicaoPressao: normalizarTextoCsv(linha["Data da última medição de pressão arterial"]),
    ...(acamado === undefined ? {} : { isAcamado: acamado }),
    ...(domiciliado === undefined ? {} : { isDomiciliado: domiciliado }),
  };
}

function limparCamposDaLista(cidadao: Cidadao, lista: ListaTematica): Cidadao {
  const copia = { ...cidadao, fontes: cidadao.fontes.filter((fonte) => fonte !== lista) };
  if (lista === "Gestação e puerpério") Object.assign(copia, { isGestante: false, dataDum: null, igSemanas: null, qtdConsultasPreNatal: null });
  if (lista === "Diabetes") Object.assign(copia, { isDiabetico: false, dataUltimaHemoglobinaGlicada: null, dataUltimaConsultaDiabetes: null });
  if (lista === "Hipertensão") Object.assign(copia, { isHipertenso: false, dataUltimaConsultaHipertensao: null });
  if (lista === "Saúde da mulher") Object.assign(copia, { isMulher: false, examePreventivoUltimaAvaliacao: null });
  if (lista === "Pessoa idosa") copia.isIdoso = false;
  if (lista === "Desenvolvimento infantil") Object.assign(copia, { isCrianca: false, qtdConsultasAte24Meses: null, dataPrimeiraConsultaInfantil: null, qtdMedicoesPesoAlturaAte24Meses: null });
  if (lista === "Saúde bucal") copia.isSaudeBucal = false;
  return copia;
}

function aplicarLista(base: Cidadao, linha: LinhaCsv, lista: ListaTematica): Cidadao {
  const fontes = Array.from(new Set([...base.fontes, lista])) as ListaTematica[];
  const proximo: Cidadao = { ...base, ...valoresBase(linha), fontes, atualizadoEm: Date.now() };
  if (lista === "Geral") proximo.recenciaImportadaEm = Date.now();
  if (lista === "Gestação e puerpério") {
    proximo.isGestante = true;
    proximo.dataDum = normalizarTextoCsv(linha["DUM"]) ?? normalizarTextoCsv(linha["Data da última menstruação"]);
    proximo.dppDum = normalizarTextoCsv(linha["DPP (DUM)"]);
    proximo.igSemanas = normalizarTextoCsv(linha["IG (ecografia obstétrica) (semanas)"]) ?? normalizarTextoCsv(linha["IG (DUM) (semanas)"]);
    proximo.igEcografiaSemanas = normalizarTextoCsv(linha["IG (ecografia obstétrica)"]) ?? normalizarTextoCsv(linha["IG (ecografia obstétrica) (semanas)"]);
    proximo.dppEcografia = normalizarTextoCsv(linha["DPP (ecografia obstétrica)"]);
    proximo.qtdConsultasPreNatal = numeroCsv(linha["Quantidade de atendimentos no pré-natal"]);
    proximo.qtdConsultasAte12Semanas = numeroCsv(linha["Consultas até 12 semanas"]);
    proximo.dataUltimaConsultaGestacao = normalizarTextoCsv(linha["Última consulta"]);
    proximo.qtdConsultasOdontologicasGestacao = numeroCsv(linha["Consultas odontológicas"]);
    proximo.vacinaDtpa = normalizarTextoCsv(linha["dTpa"]);
    proximo.qtdRegistrosAlturaUterina = numeroCsv(linha["Registros de altura uterina"]);
    proximo.qtdRegistrosPressaoGestacao = numeroCsv(linha["Registros de pressão arterial"]);
    proximo.qtdRegistrosPesoAlturaGestacao = numeroCsv(linha["Registros de peso e altura simultâneos"]);
    proximo.examesGestacao = {
      hiv1Trimestre: normalizarTextoCsv(linha["HIV (1º trimestre)"]),
      sifilis1Trimestre: normalizarTextoCsv(linha["Sífilis (1º trimestre)"]),
      hepatiteB1Trimestre: normalizarTextoCsv(linha["Hepatite B (1º trimestre)"]),
      hepatiteC1Trimestre: normalizarTextoCsv(linha["Hepatite C (1º trimestre)"]),
      hiv3Trimestre: normalizarTextoCsv(linha["HIV (3º trimestre)"]),
      sifilis3Trimestre: normalizarTextoCsv(linha["Sífilis (3º trimestre)"]),
    };
    proximo.qtdVisitasPrenatal = numeroCsv(linha["Pré-natal"]);
    proximo.qtdVisitasPuerperio = numeroCsv(linha["Puerpério"]);
    proximo.qtdConsultasPuerperio = numeroCsv(linha["Consultas"]);
    proximo.dataUltimaConsultaPuerperio = normalizarTextoCsv(linha["Última consulta"]);
    proximo.dataDesfechoGestacao = normalizarTextoCsv(linha["Data do desfecho da gestação"]) ?? normalizarTextoCsv(linha["Data do parto"]) ?? normalizarTextoCsv(linha["Data do desfecho"]);
  }
  if (lista === "Diabetes") {
    proximo.isDiabetico = true;
    proximo.dataUltimaHemoglobinaGlicada = normalizarTextoCsv(linha["Data da última solicitação de hemoglobina glicada"]) ?? normalizarTextoCsv(linha["Data da última avaliação de hemoglobina glicada"]);
    proximo.dataUltimaConsultaDiabetes = normalizarTextoCsv(linha["Data da última consulta"]);
    proximo.qtdConsultasDiabetes = numeroCsv(linha["Consultas (últimos 36 meses)"]);
    proximo.valorUltimaHemoglobinaGlicada = normalizarTextoCsv(linha["Hemoglobina glicada (última avaliação)"]);
    proximo.avaliacaoPesDiabetes = normalizarTextoCsv(linha["Avaliação dos pés"]);
    proximo.qtdVisitasDiabetes = numeroCsv(linha["Quantidade"]);
    proximo.ultimasVisitasDiabetes = normalizarTextoCsv(linha["Últimas visitas"]);
  }
  if (lista === "Hipertensão") {
    proximo.isHipertenso = true;
    proximo.dataUltimaConsultaHipertensao = normalizarTextoCsv(linha["Data da última consulta"]);
    proximo.qtdConsultasHipertensao = numeroCsv(linha["Consultas (últimos 36 meses)"]);
    proximo.qtdMedicoesPressaoHipertensao = numeroCsv(linha["Medições de P.A. (últimos 36 meses)"]);
    proximo.qtdVisitasHipertensao = numeroCsv(linha["Quantidade"]);
    proximo.ultimasVisitasHipertensao = normalizarTextoCsv(linha["Últimas visitas"]);
  }
  if (lista === "Saúde da mulher") {
    proximo.isMulher = true;
    proximo.examePreventivoUltimaAvaliacao = normalizarTextoCsv(linha["Exame de rastreamento de câncer de colo de útero data última avaliação"]) ?? normalizarTextoCsv(linha["Exame de rastreamento de câncer de colo de útero última avaliação"]);
    proximo.dataUltimaConsultaSaudeMulher = normalizarTextoCsv(linha["Última consulta"]);
    proximo.avaliacaoHiv = normalizarTextoCsv(linha["HIV"]);
    proximo.avaliacaoSifilis = normalizarTextoCsv(linha["Sífilis"]);
    proximo.avaliacaoHepatiteB = normalizarTextoCsv(linha["Hepatite B"]);
    proximo.avaliacaoHepatiteC = normalizarTextoCsv(linha["Hepatite C"]);
    proximo.dataUltimaSolicitacaoPreventivo = normalizarTextoCsv(linha["Última solicitação"]);
    proximo.detalhesUltimaAvaliacaoPreventivo = normalizarTextoCsv(linha["Última avaliação"]);
    proximo.rastreioCancerMama = normalizarTextoCsv(linha["Rastreio para câncer de mama"]);
    proximo.vacinaHpv = normalizarTextoCsv(linha["HPV"]);
  }
  if (lista === "Pessoa idosa") proximo.isIdoso = true;
  if (lista === "Desenvolvimento infantil") {
    proximo.isCrianca = true;
    proximo.dataPrimeiraConsultaInfantil = normalizarTextoCsv(linha["Data da primeira consulta"]);
    proximo.idadePrimeiraConsultaInfantil = normalizarTextoCsv(linha["Idade na primeira consulta"]);
    proximo.qtdConsultasAte24Meses = numeroCsv(linha["Quantidade de consultas até 24 meses"]);
    proximo.qtdMedicoesPesoAlturaAte24Meses = numeroCsv(linha["Quantidade de medições de peso/altura simultâneas até 24 meses"]);
    proximo.vacinasInfantis = normalizarTextoCsv(linha["Difteria, Tétano, Pertusis, Hepatite B, Haemophilus Influenza B"]) ?? normalizarTextoCsv(linha["Poliomielite"]);
    proximo.ultimaSuplementacaoVitaminaA = normalizarTextoCsv(linha["Última suplementação"]);
    proximo.idadeUltimaSuplementacaoVitaminaA = normalizarTextoCsv(linha["Idade na última suplementação"]);
    proximo.dosesVitaminaA6a11 = numeroCsv(linha["Doses de 6 a 11 meses"]);
    proximo.dosesVitaminaA12a23 = numeroCsv(linha["Doses de 12 a 23 meses"]);
    proximo.dosesVitaminaA24a59 = numeroCsv(linha["Doses de 24 a 59 meses"]);
    proximo.qtdVisitasAte24Meses = numeroCsv(linha["Até 24 meses (quantidade)"]);
    proximo.primeiraVisitaAte24Meses = normalizarTextoCsv(linha["Primeira visita"]);
    proximo.segundaVisitaAte24Meses = normalizarTextoCsv(linha["Segunda visita"]);
  }
  if (lista === "Pessoa idosa") {
    proximo.isIdoso = true;
    proximo.vacinaInfluenzaIdoso = normalizarTextoCsv(linha["Influenza (últimos 12 meses)"]);
    proximo.ivcfRisco = normalizarTextoCsv(linha["Risco"]);
    proximo.ivcfRegistradoEm = normalizarTextoCsv(linha["Registrado em"]);
    proximo.ivcfDimensoesAlteradas = normalizarTextoCsv(linha["Dimensões alteradas"]);
    proximo.qtdVisitasIdoso = numeroCsv(linha["Quantidade"]);
    proximo.ultimasVisitasIdoso = normalizarTextoCsv(linha["Últimas visitas"]);
  }
  if (lista === "Saúde bucal") {
    proximo.isSaudeBucal = true;
    proximo.dataPrimeiraConsultaBucal = normalizarTextoCsv(linha["Primeira consulta"]);
    proximo.tratamentoOdontologicoConcluido = normalizarTextoCsv(linha["Tratamento odontológico concluído"]);
    proximo.ultimoTratamentoRestaurador = normalizarTextoCsv(linha["Último tratamento restaurador atraumático"]);
    proximo.escovacaoSupervisionada = normalizarTextoCsv(linha["Registro de escovação supervisionada em atividade coletiva"]);
    proximo.exodontiasPermanentes = normalizarTextoCsv(linha["Exodontias de dentes realizadas (permanentes)"]);
    proximo.procedimentosOdontologicosPreventivos = normalizarTextoCsv(linha["Procedimentos odontológicos preventivos"]);
  }
  if (lista === "Busca ativa de vacinação") {
    const vacina: RegistroVacinaBuscaAtiva = {
      grupoAlvo: normalizarTextoCsv(linha.__grupoAlvo),
      faixaEtaria: normalizarTextoCsv(linha.__faixaEtaria),
      status: normalizarTextoCsv(linha["Status da vacina"]),
      imunobiologico: normalizarTextoCsv(linha["Imunobiológico"]),
      dose: normalizarTextoCsv(linha["Dose"]),
    };
    const anteriores = base.vacinasBuscaAtiva ?? [];
    const chaveVacina = (item: RegistroVacinaBuscaAtiva) => [item.grupoAlvo, item.faixaEtaria, item.status, item.imunobiologico, item.dose].join("|");
    proximo.vacinasBuscaAtiva = Array.from(new Map([...anteriores, vacina].map((item) => [chaveVacina(item), item])).values());
  }
  return proximo;
}

function cidadaoNovo(chave: string): Cidadao {
  return {
    id: crypto.randomUUID(), chave, nome: "Cidadão sem nome", dataNascimento: null, idadeStr: null, sexo: null, cpf: null, cns: null, microarea: null, telefone: null, endereco: null,
    diasUltimoAtendimentoMedico: null, mesesUltimoAtendimentoMedico: null, diasUltimoAtendimentoEnfermagem: null, mesesUltimoAtendimentoEnfermagem: null, diasUltimoAtendimentoOdontologico: null, mesesUltimoAtendimentoOdontologico: null, mesesUltimaVisitaDomiciliar: null, diasUltimaVisitaDomiciliar: null, pesoKg: null, alturaCm: null, dataUltimaMedicaoPesoAltura: null, beneficiarioBolsaFamilia: null, vigenciaBolsaFamilia: null, registrosPesoAltura12Meses: null, ultimaMedicaoPressao: null, dataUltimaMedicaoPressao: null,
    isMulher: false, examePreventivoUltimaAvaliacao: null, isGestante: false, dataDum: null, igSemanas: null, qtdConsultasPreNatal: null,
    isHipertenso: false, isDiabetico: false, isAcamado: false, isDomiciliado: false, dataUltimaHemoglobinaGlicada: null, dataUltimaConsultaHipertensao: null, dataUltimaConsultaDiabetes: null,
    isIdoso: false, isCrianca: false, qtdConsultasAte24Meses: null, dataPrimeiraConsultaInfantil: null, qtdMedicoesPesoAlturaAte24Meses: null, isSaudeBucal: false, fontes: [], atualizadoEm: Date.now(),
  };
}

async function lerTextoCsv(arquivo: File): Promise<string> {
  const buffer = await arquivo.arrayBuffer();
  return new TextDecoder("iso-8859-1").decode(buffer).replace(/^\uFEFF/, "");
}

export async function importarArquivo(arquivo: File): Promise<ResultadoImportacao> {
  const texto = await lerTextoCsv(arquivo);
  const listaTematica = listaNoArquivo(texto);
  if (!listaTematica) throw new Error("A lista temática não foi identificada. Importe um CSV exportado do relatório Acompanhamento de Condições de Saúde do PEC.");
  const microarea = microareaNoArquivo(texto);
  const parseado = Papa.parse<LinhaCsv>(dadosAposCabecalho(texto), { header: true, delimiter: ";", skipEmptyLines: "greedy" });
  const grupoAlvo = filtroNoArquivo(texto, "Grupo-alvo");
  const faixaEtaria = filtroNoArquivo(texto, "Faixa etária");
  const linhas = parseado.data.map((linha) => ({ ...linha, __grupoAlvo: grupoAlvo ?? undefined, __faixaEtaria: faixaEtaria ?? undefined }));
  if (parseado.errors.length) throw new Error(`O arquivo possui um problema de leitura: ${parseado.errors[0]?.message ?? "erro desconhecido"}`);

  let novos = 0;
  let atualizados = 0;
  let ignorados = 0;
  const importados = new Set<string>();

  await db.transaction("rw", db.cidadaos, db.importacoes, async () => {
    const existentesDaLista = (await db.cidadaos.toArray()).filter((item) => item.fontes.includes(listaTematica));
    const todosExistentes = await db.cidadaos.toArray();
    const porChave = new Map(todosExistentes.map((item) => [item.chave, item]));
    const porNomeNascimento = new Map(todosExistentes.filter((item) => item.dataNascimento).map((item) => [chaveNomeNascimento({ Nome: item.nome, "Data de nascimento": item.dataNascimento ?? undefined }), item]));

    for (const linha of linhas) {
      const chave = chaveImportacaoCidadao(linha);
      if (!chave) {
        ignorados += 1;
        continue;
      }
      importados.add(chave);
      const existente = porChave.get(chave) ?? (listaTematica === "Busca ativa de vacinação" ? porNomeNascimento.get(chaveNomeNascimento(linha) ?? "") : undefined);
      const consolidado = aplicarLista(existente ?? cidadaoNovo(chave), linha, listaTematica);
      if (existente) atualizados += 1;
      else novos += 1;
      porChave.set(chave, consolidado);
      const chaveNome = chaveNomeNascimento(linha);
      if (chaveNome) porNomeNascimento.set(chaveNome, consolidado);
      await db.cidadaos.put(consolidado);
    }

    for (const cidadao of existentesDaLista) {
      if (!importados.has(cidadao.chave)) await db.cidadaos.put({ ...limparCamposDaLista(cidadao, listaTematica), atualizadoEm: Date.now() });
    }

    await db.importacoes.add({ id: crypto.randomUUID(), arquivo: arquivo.name, listaTematica, microarea, importadaEm: Date.now(), totalLinhas: linhas.length, atualizados, novos, ignorados });
  });

  if (listaTematica === "Geral") {
    const competencia = faixaDoMes().inicio.slice(0, 7);
    const rankings = rankingVisitasPec(await db.cidadaos.toArray(), faixaDoMes());
    await db.historicoDomiciliosPec.bulkPut(rankings.map((item) => ({
      id: `${competencia}|${item.microarea}`,
      competencia,
      microarea: item.microarea,
      domiciliosVisitados: item.domiciliosVisitadosPec,
      pessoasComRecencia: item.cidadaosComVisitaPec,
      semEnderecoValido: Math.max(0, item.cidadaosComVisitaPec - item.domiciliosVisitadosPec),
      geradoEm: Date.now(),
    })));
  }

  return { arquivo: arquivo.name, listaTematica, microarea, totalLinhas: linhas.length, atualizados, novos, ignorados };
}

export async function importarArquivos(arquivos: File[]): Promise<ResultadoImportacao[]> {
  const resultados: ResultadoImportacao[] = [];
  for (const arquivo of arquivos) resultados.push(await importarArquivo(arquivo));
  return resultados;
}
