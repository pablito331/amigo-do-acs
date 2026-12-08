import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { ScreenContainer } from "@/components/screen-container";
import { colors } from "@/constants/theme";
import { useOfflineData } from "@/lib/offline-context";
import { gerarPrioridades } from "@/shared/priority";
import { mesmaMicroarea } from "@/shared/microarea";
import { formatarRecenciaPec, recenciaDinamicaPec } from "@/shared/recencia";
import { resumoAcompanhamento } from "@/shared/metrics";
import type { Cidadao } from "@/shared/domain";

export default function CidadaosScreen() {
  const { cidadaos, configuracoes, carregando, recarregar } = useOfflineData();
  const [busca, setBusca] = useState("");
  const [abertoId, setAbertoId] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      void recarregar();
    }, [recarregar]),
  );

  const prioridades = useMemo(() => gerarPrioridades(cidadaos, configuracoes.regras), [cidadaos, configuracoes.regras]);
  const prioridadesPorCidadao = useMemo(() => {
    const mapa = new Map<string, string[]>();
    prioridades.forEach((item) => mapa.set(item.cidadaoId, [...(mapa.get(item.cidadaoId) ?? []), item.categoria]));
    return mapa;
  }, [prioridades]);
  const lista = useMemo(() => {
    const termo = busca.trim().toLocaleLowerCase("pt-BR");
    return cidadaos
      .filter((item) => mesmaMicroarea(item.microarea, configuracoes.microareaAtiva))
      .filter((item) => {
        if (!termo) return true;
        return [item.nome, item.cpf, item.cns, item.endereco, item.microarea].some((valor) => valor?.toLocaleLowerCase("pt-BR").includes(termo));
      })
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }, [busca, cidadaos, configuracoes.microareaAtiva]);

  return (
    <ScreenContainer edges={["top", "left", "right"]}>
      <View style={styles.topStripe} />
      <View style={styles.header}>
        <View style={styles.headerIcon}><Ionicons name="people" size={22} color={colors.surface} /></View>
        <View style={styles.headerCopy}><Text style={styles.eyebrow}>BASE LOCAL</Text><Text style={styles.title}>Cidadãos</Text><Text style={styles.subtitle}>{configuracoes.microareaAtiva ? `Microárea ${configuracoes.microareaAtiva}` : "Todas as microáreas"}</Text></View>
        <View style={styles.counter}><Text style={styles.counterValue}>{lista.length}</Text><Text style={styles.counterLabel}>visíveis</Text></View>
      </View>

      <View style={styles.content}>
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={19} color={colors.muted} />
          <TextInput value={busca} onChangeText={setBusca} placeholder="Pesquisar nome, CPF, CNS ou endereço" placeholderTextColor="#8492A2" style={styles.searchInput} returnKeyType="search" clearButtonMode="while-editing" />
          {busca.length > 0 && <Pressable onPress={() => setBusca("")} accessibilityLabel="Limpar pesquisa"><Ionicons name="close-circle" size={18} color={colors.muted} /></Pressable>}
        </View>
        <View style={styles.infoRow}><Ionicons name="cloud-offline-outline" size={15} color={colors.success} /><Text style={styles.infoText}>{carregando ? "Atualizando armazenamento local…" : lista.length === 0 ? "Nenhum cadastro local encontrado" : `${lista.length} cadastro(s) exibido(s) sem internet`}</Text></View>

        <FlatList
          data={lista}
          keyExtractor={(item) => item.id}
          contentContainerStyle={lista.length === 0 ? styles.emptyList : styles.list}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          renderItem={({ item }) => <CidadaoCard cidadao={item} aberto={abertoId === item.id} categorias={prioridadesPorCidadao.get(item.id) ?? []} onPress={() => setAbertoId((atual) => atual === item.id ? null : item.id)} />}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          ListEmptyComponent={<View style={styles.emptyCard}><View style={styles.emptyIcon}><Ionicons name="people-outline" size={27} color={colors.primary} /></View><Text style={styles.emptyTitle}>{busca ? "Nenhum resultado para esta pesquisa" : "Nenhum cidadão importado"}</Text><Text style={styles.emptyText}>{busca ? "Tente buscar por outro nome, documento ou endereço." : "A importação das listas CSV do PEC será adicionada na próxima etapa mobile. Até lá, esta tela permanece pronta para trabalhar offline."}</Text></View>}
        />
      </View>
    </ScreenContainer>
  );
}

function CidadaoCard({ cidadao, aberto, categorias, onPress }: { cidadao: Cidadao; aberto: boolean; categorias: string[]; onPress: () => void }) {
  const atual = recenciaDinamicaPec(cidadao);
  const prioridade = categorias.length > 0;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.card, aberto && styles.cardOpen, pressed && styles.cardPressed]} accessibilityRole="button" accessibilityLabel={`Abrir dados de ${cidadao.nome}`}>
      <View style={styles.cardMain}>
        <View style={styles.avatar}><Text style={styles.avatarText}>{cidadao.nome.trim().charAt(0).toLocaleUpperCase("pt-BR") || "?"}</Text></View>
        <View style={styles.cardCopy}>
          <Text style={styles.cardName} numberOfLines={1}>{cidadao.nome || "Nome não informado"}</Text>
          <Text style={styles.cardMeta} numberOfLines={1}>{cidadao.endereco || "Endereço não informado"}</Text>
          <View style={styles.badgesRow}>
            {cidadao.microarea && <Badge text={`Área ${cidadao.microarea}`} tone="blue" />}
            <Badge text={resumoAcompanhamento(cidadao)} tone={prioridade ? "orange" : "gray"} />
            {prioridade && <Badge text={`${categorias.length} pendência(s)`} tone="red" />}
          </View>
        </View>
        <Ionicons name={aberto ? "chevron-up" : "chevron-down"} size={19} color={colors.muted} />
      </View>
      {aberto && <View style={styles.details}><DetailLine label="Última visita" value={formatarRecenciaPec(atual.mesesUltimaVisitaDomiciliar, atual.diasUltimaVisitaDomiciliar)} /><DetailLine label="Nascimento" value={cidadao.dataNascimento || "Não informado"} /><DetailLine label="CPF / CNS" value={cidadao.cpf || cidadao.cns || "Não informado"} /><DetailLine label="Telefone" value={cidadao.telefone || "Não informado"} /><DetailLine label="Condições" value={categorias.length > 0 ? categorias.join(" · ") : "Nenhuma pendência calculada"} /></View>}
    </Pressable>
  );
}

function DetailLine({ label, value }: { label: string; value: string }) {
  return <View style={styles.detailLine}><Text style={styles.detailLabel}>{label}</Text><Text style={styles.detailValue}>{value}</Text></View>;
}

function Badge({ text, tone }: { text: string; tone: "blue" | "orange" | "red" | "gray" }) {
  const map = { blue: { background: colors.primarySoft, foreground: colors.primary }, orange: { background: colors.warningSoft, foreground: colors.warning }, red: { background: colors.dangerSoft, foreground: colors.danger }, gray: { background: "#F1F5F9", foreground: colors.muted } } as const;
  return <View style={[styles.badge, { backgroundColor: map[tone].background }]}><Text style={[styles.badgeText, { color: map[tone].foreground }]} numberOfLines={1}>{text}</Text></View>;
}

const styles = StyleSheet.create({
  topStripe: { height: 5, backgroundColor: colors.orange },
  header: { backgroundColor: colors.navy, paddingHorizontal: 20, paddingVertical: 17, flexDirection: "row", alignItems: "center" },
  headerIcon: { width: 43, height: 43, borderRadius: 13, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center", marginRight: 11 },
  headerCopy: { flex: 1 },
  eyebrow: { color: "#D9ECFF", fontSize: 10, fontWeight: "800", letterSpacing: 1.35 },
  title: { color: colors.surface, fontSize: 23, lineHeight: 27, fontWeight: "800", marginTop: 2 },
  subtitle: { color: "#B8D6F4", fontSize: 11, marginTop: 2 },
  counter: { alignItems: "flex-end" },
  counterValue: { color: colors.surface, fontSize: 22, lineHeight: 25, fontWeight: "800" },
  counterLabel: { color: "#B8D6F4", fontSize: 10, fontWeight: "700" },
  content: { flex: 1, paddingHorizontal: 16, paddingTop: 15 },
  searchBox: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: "#B8D0EA", backgroundColor: colors.surface, borderRadius: 12, paddingHorizontal: 12, minHeight: 48 },
  searchInput: { flex: 1, minWidth: 0, color: colors.text, fontSize: 13, marginLeft: 8, paddingVertical: 0 },
  infoRow: { flexDirection: "row", alignItems: "center", gap: 6, marginVertical: 11 },
  infoText: { color: colors.muted, fontSize: 11, fontWeight: "600" },
  list: { paddingBottom: 28 },
  emptyList: { flexGrow: 1, justifyContent: "center", paddingBottom: 32 },
  card: { borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, padding: 12 },
  cardOpen: { borderColor: "#9EBADF", shadowColor: colors.primary, shadowOpacity: 0.08, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  cardPressed: { opacity: 0.76 },
  cardMain: { flexDirection: "row", alignItems: "flex-start" },
  avatar: { width: 39, height: 39, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.primarySoft, marginRight: 10 },
  avatarText: { color: colors.primary, fontSize: 16, fontWeight: "800" },
  cardCopy: { flex: 1, minWidth: 0 },
  cardName: { color: colors.text, fontSize: 14, fontWeight: "800" },
  cardMeta: { color: colors.muted, fontSize: 11, marginTop: 3 },
  badgesRow: { flexDirection: "row", flexWrap: "wrap", gap: 5, marginTop: 7 },
  badge: { borderRadius: 7, paddingHorizontal: 7, paddingVertical: 3, maxWidth: "100%" },
  badgeText: { fontSize: 9, fontWeight: "800" },
  separator: { height: 8 },
  details: { borderTopWidth: 1, borderTopColor: colors.border, marginTop: 12, paddingTop: 10, gap: 7 },
  detailLine: { flexDirection: "row", alignItems: "flex-start" },
  detailLabel: { color: colors.muted, fontSize: 11, fontWeight: "700", width: 93 },
  detailValue: { color: colors.text, fontSize: 11, flex: 1, lineHeight: 16 },
  emptyCard: { borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, padding: 20, alignItems: "center" },
  emptyIcon: { width: 50, height: 50, borderRadius: 25, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center", marginBottom: 10 },
  emptyTitle: { color: colors.text, fontSize: 15, fontWeight: "800", textAlign: "center" },
  emptyText: { color: colors.muted, fontSize: 12, lineHeight: 18, textAlign: "center", marginTop: 6 },
});
