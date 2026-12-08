import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  CONFIGURACOES_PADRAO,
  normalizarRegrasPrioridade,
  type Cidadao,
  type ConfiguracoesLocais,
} from "@/shared/domain";

const CIDADAOS_KEY = "@amigo-do-acs/cidadaos/v1";
const CONFIGURACOES_KEY = "@amigo-do-acs/configuracoes/v1";

function eListaDeCidadaos(valor: unknown): valor is Cidadao[] {
  return Array.isArray(valor) && valor.every((item) => item && typeof item === "object" && typeof item.id === "string" && typeof item.nome === "string");
}

export async function carregarCidadaos(): Promise<Cidadao[]> {
  try {
    const bruto = await AsyncStorage.getItem(CIDADAOS_KEY);
    if (!bruto) return [];
    const valor: unknown = JSON.parse(bruto);
    return eListaDeCidadaos(valor) ? valor : [];
  } catch {
    return [];
  }
}

export async function salvarCidadaos(cidadaos: Cidadao[]): Promise<void> {
  await AsyncStorage.setItem(CIDADAOS_KEY, JSON.stringify(cidadaos));
}

export async function carregarConfiguracoes(): Promise<ConfiguracoesLocais> {
  try {
    const bruto = await AsyncStorage.getItem(CONFIGURACOES_KEY);
    if (!bruto) return { ...CONFIGURACOES_PADRAO, atualizadoEm: Date.now() };
    const valor = JSON.parse(bruto) as Partial<ConfiguracoesLocais>;
    return {
      ...CONFIGURACOES_PADRAO,
      ...valor,
      regras: normalizarRegrasPrioridade(valor.regras),
      atualizadoEm: typeof valor.atualizadoEm === "number" ? valor.atualizadoEm : Date.now(),
    };
  } catch {
    return { ...CONFIGURACOES_PADRAO, atualizadoEm: Date.now() };
  }
}

export async function salvarConfiguracoes(configuracoes: ConfiguracoesLocais): Promise<void> {
  await AsyncStorage.setItem(
    CONFIGURACOES_KEY,
    JSON.stringify({
      ...configuracoes,
      regras: normalizarRegrasPrioridade(configuracoes.regras),
      atualizadoEm: Date.now(),
    }),
  );
}

export function formatarUltimaSincronizacao(total: number): string {
  return total > 0 ? `${total} cidadão(s) disponível(is) neste dispositivo` : "Nenhum cidadão importado neste dispositivo";
}
