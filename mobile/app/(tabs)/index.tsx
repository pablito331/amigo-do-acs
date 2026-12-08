import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { ScreenContainer } from "@/components/screen-container";
import { colors, priorityColor } from "@/constants/theme";
import { useOfflineData } from "@/lib/offline-context";
import { calcularPainel } from "@/shared/metrics";
import { mesmaMicroarea } from "@/shared/microarea";
import { formatarRecenciaPec } from "@/shared/recencia";
import type { NivelPrioridade, Prioridade } from "@/shared/domain";

const nivelRotulo: Record<NivelPrioridade, string> = {
  alta: "Prioridade alta",
  media: "Atenção",
  atencao: "Acompanhar",
};

export default function PainelScreen() {
  const { cidadaos, configuracoes, carregando, recarregar, definirMicroarea } = useOfflineData();
  const [filtroAberto, setFiltroAberto] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void recarregar();
    }, [recarregar]),
  );

  const painel = useMemo(
    () => calcularPainel(cidadaos, [], configuracoes.regras, configuracoes.microareaAtiva),
    [cidadaos, configuracoes],
  );
  const microareas = useMemo(
    () => Array.from(new Set(cidadaos.map((item) => item.microarea).filter((item): item is string => Boolean(item?.trim())))).sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true })),
    [cidadaos],
  );
  const prioridadesVisiveis = painel.prioridades.slice(0, 4);
  const baseFiltrada = cidadaos.filter((item) => mesmaMicroarea(item.microarea, configuracoes.microareaAtiva));

  return (
    <ScreenContainer edges={["top", "left", "right"]}>
      <View style={styles.topStripe} />
      <View style={styles.brandHeader}>
        <View style={styles.brandIcon}>
          <Ionicons name="heart" size={23} color={colors.surface} />
        </View>
        <View style={styles.brandCopy}>
          <Text style={styles.brandEyebrow}>AMIGO DO ACS</Text>
          <Text style={styles.brandTitle}>Painel de trabalho</Text>
          <Text style={styles.brandSubtitle}>Apoio local para a Atenção Primária</Text>
        </View>
        <View style={styles.offlineBadge}>
          <Ionicons name="cloud-offline-outline" size={16} color="#D9ECFF" />
          <Text style={styles.offlineText}>Offline</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.headingRow}>
          <View style={styles.headingCopy}>
            <Text style={styles.kicker}>VISÃO DA MICROÁREA</Text>
            <Text style={styles.heading}>Olá, ACS</Text>
            <Text style={styles.description}>Acompanhe a base que está salva neste dispositivo.</Text>
          </View>
          <Pressable onPress={() => setFiltroAberto(true)} style={({ pressed }) => [styles.filterButton, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel="Selecionar microárea">
            <Ionicons name="filter-outline" size={16} color={colors.primary} />
            <Text style={styles.filterButtonText}>{configuracoes.microareaAtiva ? `Área ${configuracoes.microareaAtiva}` : "Todas"}</Text>
            <Ionicons name="chevron-down" size={15} color={colors.primary} />
          </Pressable>
        </View>

        <View style={styles.statusCard}>
          <View style={styles.statusIcon}><Ionicons name="phone-portrait-outline" size={19} color={colors.success} /></View>
          <View style={styles.statusCopy}>
            <Text style={styles.statusTitle}>{carregando ? "Carregando base local…" : baseFiltrada.length > 0 ? `${baseFiltrada.length} cidadão(s) no recorte atual` : "Base local pronta para receber dados"}</Text>
            <Text style={styles.statusDescription}>{configuracoes.microareaAtiva ? `Filtro ativo: microárea ${configuracoes.microareaAtiva}.` : "Os dados deste painel serão lidos somente do armazenamento do aparelho."}</Text>
          </View>
          <View style={styles.statusDot} />
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Resumo rápido</Text>
          <Text style={styles.sectionHint}>{configuracoes.microareaAtiva ? `Microárea ${configuracoes.microareaAtiva}` : "Todas as áreas"}</Text>
        </View>
        <View style={styles.metricsGrid}>
          <MetricCard icon="people-outline" label="Cidadãos" value={baseFiltrada.length} tone="blue" />
          <MetricCard icon="alert-circle-outline" label="Prioridades" value={painel.prioridades.length} tone="orange" />
          <MetricCard icon="home-outline" label="Domicílios" value={painel.domicilios} tone="green" />
          <MetricCard icon="walk-outline" label="Visitas no app" value={painel.visitasNaSemana} tone="purple" />
        </View>

        <View style={styles.sectionHeaderWithMargin}>
          <View>
            <Text style={styles.sectionTitle}>Busca ativa</Text>
            <Text style={styles.sectionSubtext}>Prioridades calculadas pelas regras compartilhadas com o PWA.</Text>
          </View>
          <Ionicons name="list-outline" size={21} color={colors.primary} />
        </View>

        {prioridadesVisiveis.length > 0 ? (
          <FlatList
            data={prioridadesVisiveis}
            scrollEnabled={false}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => <PriorityRow item={item} />}
            ItemSeparatorComponent={() => <View style={styles.rowSeparator} />}
          />
        ) : (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIcon}><Ionicons name="checkmark-circle-outline" size={25} color={colors.success} /></View>
            <Text style={styles.emptyTitle}>{baseFiltrada.length === 0 ? "Importe as listas do PEC para começar" : "Nenhuma prioridade encontrada"}</Text>
            <Text style={styles.emptyText}>{baseFiltrada.length === 0 ? "A próxima etapa será trazer a importação CSV para o aplicativo nativo, mantendo tudo disponível offline." : "A base atual não possui pendências pelas regras locais configuradas."}</Text>
          </View>
        )}

        <View style={styles.noteCard}>
          <Ionicons name="information-circle-outline" size={19} color={colors.primary} />
          <Text style={styles.noteText}>Nesta primeira versão mobile, a leitura é local. Nenhum dado é enviado automaticamente para a internet.</Text>
        </View>
      </ScrollView>

      <MicroareaModal
        aberto={filtroAberto}
        microareas={microareas}
        selecionada={configuracoes.microareaAtiva}
        onClose={() => setFiltroAberto(false)}
        onSelect={async (value) => {
          await definirMicroarea(value);
          setFiltroAberto(false);
        }}
      />
    </ScreenContainer>
  );
}

function MetricCard({ icon, label, value, tone }: { icon: React.ComponentProps<typeof Ionicons>["name"]; label: string; value: number; tone: "blue" | "orange" | "green" | "purple" }) {
  const toneMap = {
    blue: { background: "#EFF6FF", foreground: colors.primary },
    orange: { background: "#FFF7ED", foreground: "#C2410C" },
    green: { background: colors.successSoft, foreground: colors.success },
    purple: { background: "#F5F3FF", foreground: "#6D28D9" },
  } as const;
  const toneColor = toneMap[tone];
  return (
    <View style={styles.metricCard}>
      <View style={[styles.metricIcon, { backgroundColor: toneColor.background }]}><Ionicons name={icon} size={19} color={toneColor.foreground} /></View>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{value}</Text>
    </View>
  );
}

function PriorityRow({ item }: { item: Prioridade }) {
  const mapped = item.nivel === "alta" ? "high" : item.nivel === "media" ? "medium" : "attention";
  const tone = priorityColor(mapped);
  return (
    <View style={styles.priorityRow}>
      <View style={[styles.priorityIcon, { backgroundColor: tone.background }]}><Ionicons name={item.nivel === "alta" ? "alert-circle" : "time-outline"} size={19} color={tone.foreground} /></View>
      <View style={styles.priorityCopy}>
        <View style={styles.priorityTitleRow}><Text style={styles.priorityTitle} numberOfLines={1}>{item.titulo}</Text><Text style={[styles.priorityLevel, { color: tone.foreground }]}>{nivelRotulo[item.nivel]}</Text></View>
        <Text style={styles.priorityCategory}>{item.categoria}</Text>
        <Text style={styles.priorityDetail} numberOfLines={2}>{item.detalhe}</Text>
      </View>
    </View>
  );
}

function MicroareaModal({ aberto, microareas, selecionada, onClose, onSelect }: { aberto: boolean; microareas: string[]; selecionada: string | null; onClose: () => void; onSelect: (value: string | null) => Promise<void> }) {
  return (
    <Modal visible={aberto} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View style={styles.modalCard}>
          <View style={styles.modalHeader}><View><Text style={styles.modalKicker}>FILTRO MASTER</Text><Text style={styles.modalTitle}>Escolha a microárea</Text></View><Pressable onPress={onClose} style={styles.closeButton}><Ionicons name="close" size={22} color={colors.muted} /></Pressable></View>
          <Pressable onPress={() => void onSelect(null)} style={[styles.option, !selecionada && styles.optionSelected]}><Text style={[styles.optionText, !selecionada && styles.optionTextSelected]}>Todas as microáreas</Text>{!selecionada && <Ionicons name="checkmark" size={19} color={colors.primary} />}</Pressable>
          {microareas.length > 0 ? microareas.map((microarea) => <Pressable key={microarea} onPress={() => void onSelect(microarea)} style={[styles.option, selecionada === microarea && styles.optionSelected]}><Text style={[styles.optionText, selecionada === microarea && styles.optionTextSelected]}>Microárea {microarea}</Text>{selecionada === microarea && <Ionicons name="checkmark" size={19} color={colors.primary} />}</Pressable>) : <Text style={styles.modalEmpty}>As microáreas aparecerão aqui depois da importação.</Text>}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  topStripe: { height: 5, backgroundColor: colors.orange },
  brandHeader: { backgroundColor: colors.navy, paddingHorizontal: 20, paddingVertical: 18, flexDirection: "row", alignItems: "center" },
  brandIcon: { width: 44, height: 44, borderRadius: 13, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center", marginRight: 12 },
  brandCopy: { flex: 1 },
  brandEyebrow: { color: "#D9ECFF", fontSize: 10, fontWeight: "800", letterSpacing: 1.4 },
  brandTitle: { color: colors.surface, fontSize: 20, lineHeight: 24, fontWeight: "800", marginTop: 2 },
  brandSubtitle: { color: "#B8D6F4", fontSize: 11, marginTop: 2 },
  offlineBadge: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", marginTop: 2 },
  offlineText: { color: "#D9ECFF", fontSize: 10, fontWeight: "700" },
  content: { padding: 18, paddingBottom: 32 },
  headingRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 10, marginBottom: 16 },
  headingCopy: { flex: 1 },
  kicker: { color: colors.primary, fontSize: 10, fontWeight: "800", letterSpacing: 1.25 },
  heading: { color: colors.text, fontSize: 27, lineHeight: 32, fontWeight: "800", marginTop: 3 },
  description: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 5 },
  filterButton: { flexDirection: "row", alignItems: "center", gap: 4, borderWidth: 1, borderColor: "#B8D0EA", borderRadius: 10, backgroundColor: colors.surface, paddingHorizontal: 9, paddingVertical: 9, marginTop: 7 },
  filterButtonText: { color: colors.primary, fontSize: 12, fontWeight: "800" },
  pressed: { opacity: 0.72, transform: [{ scale: 0.98 }] },
  statusCard: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 13, padding: 13, flexDirection: "row", alignItems: "center", marginBottom: 22 },
  statusIcon: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: colors.successSoft, marginRight: 10 },
  statusCopy: { flex: 1 },
  statusTitle: { color: colors.text, fontSize: 12, fontWeight: "800" },
  statusDescription: { color: colors.muted, fontSize: 11, lineHeight: 16, marginTop: 3 },
  statusDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.success, marginLeft: 8 },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 10 },
  sectionHeaderWithMargin: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 25, marginBottom: 10 },
  sectionTitle: { color: colors.text, fontSize: 17, fontWeight: "800" },
  sectionHint: { color: colors.muted, fontSize: 11, fontWeight: "700" },
  sectionSubtext: { color: colors.muted, fontSize: 11, lineHeight: 16, marginTop: 2, maxWidth: 290 },
  metricsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  metricCard: { width: "48.5%", minHeight: 108, borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, padding: 12 },
  metricIcon: { width: 32, height: 32, borderRadius: 9, alignItems: "center", justifyContent: "center", marginBottom: 7 },
  metricLabel: { color: colors.muted, fontSize: 11, fontWeight: "700" },
  metricValue: { color: colors.text, fontSize: 25, lineHeight: 29, fontWeight: "800", marginTop: 3 },
  priorityRow: { flexDirection: "row", alignItems: "flex-start", paddingVertical: 13 },
  priorityIcon: { width: 35, height: 35, borderRadius: 10, alignItems: "center", justifyContent: "center", marginRight: 10 },
  priorityCopy: { flex: 1 },
  priorityTitleRow: { flexDirection: "row", alignItems: "center", gap: 7 },
  priorityTitle: { color: colors.text, flex: 1, fontSize: 12, fontWeight: "800" },
  priorityLevel: { fontSize: 9, fontWeight: "800" },
  priorityCategory: { color: colors.primary, fontSize: 10, fontWeight: "700", marginTop: 3 },
  priorityDetail: { color: colors.muted, fontSize: 11, lineHeight: 16, marginTop: 3 },
  rowSeparator: { height: 1, backgroundColor: colors.border, marginLeft: 45 },
  emptyCard: { borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, padding: 18, alignItems: "center" },
  emptyIcon: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.successSoft, alignItems: "center", justifyContent: "center", marginBottom: 9 },
  emptyTitle: { color: colors.text, fontSize: 14, fontWeight: "800", textAlign: "center" },
  emptyText: { color: colors.muted, fontSize: 12, lineHeight: 18, textAlign: "center", marginTop: 5 },
  noteCard: { flexDirection: "row", gap: 8, borderRadius: 12, backgroundColor: colors.primarySoft, padding: 12, marginTop: 18 },
  noteText: { flex: 1, color: colors.primary, fontSize: 11, lineHeight: 16, fontWeight: "600" },
  modalBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(8,43,89,0.38)" },
  modalCard: { backgroundColor: colors.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20, paddingBottom: 28 },
  modalHeader: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 12 },
  modalKicker: { color: colors.primary, fontSize: 10, fontWeight: "800", letterSpacing: 1.2 },
  modalTitle: { color: colors.text, fontSize: 20, fontWeight: "800", marginTop: 3 },
  closeButton: { padding: 3 },
  option: { minHeight: 48, borderRadius: 11, paddingHorizontal: 13, flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 5 },
  optionSelected: { backgroundColor: colors.primarySoft },
  optionText: { color: colors.muted, fontSize: 14, fontWeight: "700" },
  optionTextSelected: { color: colors.primary },
  modalEmpty: { color: colors.muted, fontSize: 13, lineHeight: 19, paddingVertical: 13 },
});
