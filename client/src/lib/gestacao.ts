import { paraData } from "./date-utils";
import type { Cidadao } from "./domain";

export interface EstadoGestacao {
  ativa: boolean;
  dias: number | null;
  semanas: number | null;
  encerradaPorDum: boolean;
  motivo: string;
}

/**
 * Usa a DUM como fonte temporal. Sem desfecho informado, uma gestação com
 * mais de 294 dias é considerada encerrada para evitar manter a flag antiga.
 */
export function avaliarGestacao(cidadao: Pick<Cidadao, "isGestante" | "dataDum" | "dataDesfechoGestacao">, referencia = new Date()): EstadoGestacao {
  const dum = paraData(cidadao.dataDum);
  const desfecho = paraData(cidadao.dataDesfechoGestacao);
  if (desfecho && desfecho <= referencia) {
    return { ativa: false, dias: null, semanas: null, encerradaPorDum: false, motivo: "Desfecho da gestação informado" };
  }
  if (!dum) {
    return { ativa: Boolean(cidadao.isGestante), dias: null, semanas: null, encerradaPorDum: false, motivo: cidadao.isGestante ? "Gestação informada sem DUM" : "Gestação não identificada" };
  }
  const dias = Math.floor((referencia.getTime() - dum.getTime()) / 86_400_000);
  if (dias < 0) return { ativa: false, dias, semanas: 0, encerradaPorDum: false, motivo: "DUM futura ou inválida" };
  if (dias > 294) return { ativa: false, dias, semanas: Math.floor(dias / 7), encerradaPorDum: true, motivo: "DUM ultrapassou 42 semanas sem desfecho informado" };
  return { ativa: true, dias, semanas: Math.floor(dias / 7), encerradaPorDum: false, motivo: "Gestação ativa calculada pela DUM" };
}

export function gestacaoAtiva(cidadao: Pick<Cidadao, "isGestante" | "dataDum" | "dataDesfechoGestacao">, referencia?: Date): boolean {
  return avaliarGestacao(cidadao, referencia).ativa;
}
