export const colors = {
  navy: "#082B59",
  primary: "#0757A5",
  primarySoft: "#EAF3FF",
  orange: "#F28C28",
  background: "#F4F6FA",
  surface: "#FFFFFF",
  text: "#172B4D",
  muted: "#5C6B7A",
  border: "#D9E2EF",
  success: "#059669",
  successSoft: "#ECFDF5",
  warning: "#B45309",
  warningSoft: "#FFF7ED",
  danger: "#B91C1C",
  dangerSoft: "#FEF2F2",
};

export type PriorityTone = "high" | "medium" | "attention";

export function priorityColor(level: PriorityTone): { background: string; foreground: string } {
  if (level === "high") return { background: colors.dangerSoft, foreground: colors.danger };
  if (level === "medium") return { background: colors.warningSoft, foreground: colors.warning };
  return { background: colors.primarySoft, foreground: colors.primary };
}
