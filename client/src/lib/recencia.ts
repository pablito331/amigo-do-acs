export type CamposRecenciaPec = {
  mesesUltimaVisitaDomiciliar: number | null;
  diasUltimaVisitaDomiciliar: number | null;
  mesesUltimoAtendimentoMedico: number | null;
  diasUltimoAtendimentoMedico: number | null;
  mesesUltimoAtendimentoEnfermagem: number | null;
  diasUltimoAtendimentoEnfermagem: number | null;
  mesesUltimoAtendimentoOdontologico: number | null;
  diasUltimoAtendimentoOdontologico: number | null;
  recenciaImportadaEm?: number | null;
};

function ajustarRecencia(meses: number | null, dias: number | null, diasDecorridos: number) {
  if (meses === null && dias === null) return { meses, dias };
  const total = Math.max(0, Math.trunc((meses ?? 0) * 30 + (dias ?? 0) + diasDecorridos));
  return { meses: Math.floor(total / 30), dias: total % 30 };
}

/** Recalcula a recência sem alterar os valores originais salvos no CSV. */
export function recenciaDinamicaPec<T extends CamposRecenciaPec>(cidadao: T, agora = Date.now()): T {
  if (!cidadao.recenciaImportadaEm || cidadao.recenciaImportadaEm > agora) return cidadao;
  const diasDecorridos = Math.floor((agora - cidadao.recenciaImportadaEm) / 86_400_000);
  if (diasDecorridos <= 0) return cidadao;
  const visita = ajustarRecencia(cidadao.mesesUltimaVisitaDomiciliar, cidadao.diasUltimaVisitaDomiciliar, diasDecorridos);
  const medico = ajustarRecencia(cidadao.mesesUltimoAtendimentoMedico, cidadao.diasUltimoAtendimentoMedico, diasDecorridos);
  const enfermagem = ajustarRecencia(cidadao.mesesUltimoAtendimentoEnfermagem, cidadao.diasUltimoAtendimentoEnfermagem, diasDecorridos);
  const odontologico = ajustarRecencia(cidadao.mesesUltimoAtendimentoOdontologico, cidadao.diasUltimoAtendimentoOdontologico, diasDecorridos);
  return { ...cidadao, mesesUltimaVisitaDomiciliar: visita.meses, diasUltimaVisitaDomiciliar: visita.dias, mesesUltimoAtendimentoMedico: medico.meses, diasUltimoAtendimentoMedico: medico.dias, mesesUltimoAtendimentoEnfermagem: enfermagem.meses, diasUltimoAtendimentoEnfermagem: enfermagem.dias, mesesUltimoAtendimentoOdontologico: odontologico.meses, diasUltimoAtendimentoOdontologico: odontologico.dias };
}

export function formatarRecenciaPec(meses: number | null | undefined, dias: number | null | undefined): string {
  const mesesValidos = meses !== null && meses !== undefined && meses >= 0 ? Math.trunc(meses) : null;
  const diasValidos = dias !== null && dias !== undefined && dias >= 0 ? Math.trunc(dias) : null;
  if (mesesValidos === null && diasValidos === null) return "—";
  const partes: string[] = [];
  if (mesesValidos !== null) partes.push(`${mesesValidos} ${mesesValidos === 1 ? "mês" : "meses"}`);
  if (diasValidos !== null) partes.push(`${diasValidos} ${diasValidos === 1 ? "dia" : "dias"}`);
  return `Há ${partes.join(" e ")}`;
}
