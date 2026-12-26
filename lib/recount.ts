/* =============================================================================
 * Aviso de conteo posterior a la venta
 * -----------------------------------------------------------------------------
 * Al cancelar o borrar un ticket se regresan sus insumos. Si alguno se contó
 * después de esa venta, el conteo ya la reflejaba y ahora sobra. El sistema no
 * puede saber si el ticket se volverá a cobrar, así que se le dice a la persona
 * qué insumos revisar. Lo comparten Comandas y Administración de pedidos.
 * ===========================================================================*/

export function recountNotice(names: string[]): string | undefined {
  if (!names.length) return undefined;
  const shown = names.slice(0, 3).join(", ");
  const rest = names.length > 3 ? ` y ${names.length - 3} más` : "";
  return `Hubo un conteo después de esta venta. Si no la vuelves a cobrar, cuenta de nuevo: ${shown}${rest}.`;
}
