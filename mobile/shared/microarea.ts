export const FILTRO_SEM_MICROAREA = "__sem_microarea__";

export function normalizarMicroarea(valor: string | null | undefined): string | null {
  const texto = valor?.trim().replace(/^["']|["']$/g, "");
  if (!texto) return null;
  if (/^\d+$/.test(texto)) return String(Number(texto));
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
}

export function mesmaMicroarea(valor: string | null | undefined, filtro: string | null | undefined): boolean {
  if (filtro === FILTRO_SEM_MICROAREA) return normalizarMicroarea(valor) === null;
  const filtroNormalizado = normalizarMicroarea(filtro);
  return !filtroNormalizado || normalizarMicroarea(valor) === filtroNormalizado;
}
