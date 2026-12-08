import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from "react";

import type { Cidadao, ConfiguracoesLocais } from "@/shared/domain";
import { carregarCidadaos, carregarConfiguracoes, salvarConfiguracoes } from "@/lib/offline-store";

interface OfflineContextValue {
  cidadaos: Cidadao[];
  configuracoes: ConfiguracoesLocais;
  carregando: boolean;
  recarregar: () => Promise<void>;
  definirMicroarea: (microarea: string | null) => Promise<void>;
}

const OfflineContext = createContext<OfflineContextValue | null>(null);

export function OfflineProvider({ children }: PropsWithChildren) {
  const [cidadaos, setCidadaos] = useState<Cidadao[]>([]);
  const [configuracoes, setConfiguracoes] = useState<ConfiguracoesLocais>({
    chave: "configuracoes",
    nomeDispositivo: "Meu dispositivo ACS",
    microareaAtiva: null,
    regras: {
      mesesVisitaAtrasada: 2,
      mesesPreventivo: 36,
      mesesDiabetes: 6,
      mesesHipertensao: 6,
      mesesIdosoAtendimento: 6,
      mesesSaudeBucal: 12,
      metaConsultasPuericultura: 9,
      diasAcompanhamentoAntropometrico: 60,
      categoriasAtivas: {
        visitaDomiciliar: true,
        saudeMulher: true,
        diabetes: true,
        hipertensao: true,
        gestacao: true,
        puericultura: true,
        antropometriaInfantil: true,
        pessoaIdosa: true,
        saudeBucal: true,
      },
    },
    atualizadoEm: 0,
  });
  const [carregando, setCarregando] = useState(true);

  const recarregar = useCallback(async () => {
    setCarregando(true);
    const [dados, config] = await Promise.all([carregarCidadaos(), carregarConfiguracoes()]);
    setCidadaos(dados);
    setConfiguracoes(config);
    setCarregando(false);
  }, []);

  useEffect(() => {
    void recarregar();
  }, [recarregar]);

  const definirMicroarea = useCallback(async (microarea: string | null) => {
    const proxima = { ...configuracoes, microareaAtiva: microarea || null };
    setConfiguracoes(proxima);
    await salvarConfiguracoes(proxima);
  }, [configuracoes]);

  const value = useMemo(() => ({ cidadaos, configuracoes, carregando, recarregar, definirMicroarea }), [cidadaos, configuracoes, carregando, recarregar, definirMicroarea]);

  return <OfflineContext.Provider value={value}>{children}</OfflineContext.Provider>;
}

export function useOfflineData(): OfflineContextValue {
  const context = useContext(OfflineContext);
  if (!context) throw new Error("useOfflineData deve ser usado dentro de OfflineProvider");
  return context;
}
