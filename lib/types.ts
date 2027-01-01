/* ============================================================================
 * Tipos de dominio de TomoMatcha.
 *
 * Son la forma en que la aplicación (servidor y cliente) ve los datos; la capa
 * `lib/data.ts` los construye a partir de las filas de Supabase.
 * ========================================================================== */

import type { CardDesign } from "./card-design";

export type Role = "admin" | "empleado";

/**
 * Identificador de categoría: un slug de texto ('matcha', 'mercancia', …). Ya
 * no es una unión cerrada porque las categorías las crea el administrador desde
 * Productos; la lista viva está en `AppState.categories`.
 */
export type CategoryId = string;

export type Unit = "g" | "ml" | "pza";

export interface Staff {
  id: string;
  clerkUserId: string;
  email: string | null;
  fullName: string;
  imageUrl: string | null;
  role: Role;
  active: boolean;
  createdAt: string;
  lastSeenAt: string | null;
}

export interface Ingredient {
  id: string;
  name: string;
  unit: Unit;
  stock: number;
  /** Umbral: por debajo de esto el insumo entra en alerta */
  min: number;
  /** Consumo típico semanal, referencia para resurtir */
  weeklyUse: number;
  /** Vasos, tapas, servilletas: solo se gastan en pedidos para llevar */
  isPackaging: boolean;
  /** Nivel objetivo de resurtido. Permite leer el umbral como porcentaje. */
  parLevel: number | null;
  /** Costo por unidad (g, ml o pza), promedio de las compras. 0 = sin costo. */
  unitCost: number;
  /** Bloque del inventario de TomoMatcha (materia prima, preparaciones…). */
  section: IngredientSection;
  /** Etiqueta de la columna CATEGORIA del Excel. */
  kind: IngredientKind;
  /** A quién se le compra. La compra sugerida se agrupa por esto. */
  supplier: string | null;
  /** Si no es null, la cifra se cargó aproximada y hay que contarla. */
  reviewNote: string | null;
  /**
   * Peso del envase vacío (bolsa, bote, biberón) en la unidad del insumo
   * (`…0023`). Al contar con báscula se resta por cada envase pesado. 0 = no aplica.
   */
  containerWeight: number;
  /**
   * Empaque que sólo va en pedidos para llevar, aun cuando se sirve aquí en
   * plástico: tapas, porta vasos (`…0023`).
   */
  toGoOnly: boolean;
  /**
   * Contenido de cada pieza (`…0025`): una leche de 946 ml. Existencia,
   * compras y conteo siguen en piezas; las recetas se escriben en ml o g y al
   * vender se divide entre esto. null = no aplica.
   */
  pieceSize: number | null;
  pieceUnit: "ml" | "g" | null;
  /**
   * Vida útil en días una vez hecho (`…0026`): jarabe de limón 30, merengue
   * 14. Si existe, Inventario la muestra en lugar de la duración calculada y
   * Preparados la usa para la caducidad del lote. null = no aplica.
   */
  shelfDays: number | null;
  active: boolean;
}

/*
 * Secciones y categorías del inventario, copiadas del Excel con el que
 * TomoMatcha llevaba el almacén (01/12). El orden es el del Excel; los colores
 * son los de sus etiquetas, para que se reconozcan de un vistazo.
 */
export type IngredientSection = "materia_prima" | "preparaciones" | "postres" | "merch";
export type IngredientKind = "liquido" | "insumo" | "empaque" | "produccion" | "reposteria" | "venta";

/**
 * Cada sección lleva un color de la paleta de la marca (01/12, pedido de
 * Alejandro): franja de la lista, botón de filtro y encabezado del conteo.
 *   bar   · fondo sólido (franja y botón activo)
 *   soft  · botón inactivo
 */
export const INGREDIENT_SECTIONS: {
  id: IngredientSection;
  label: string;
  emoji: string;
  bar: string;
  soft: string;
}[] = [
  // Naranja 01
  { id: "materia_prima", label: "Materia prima", emoji: "📦", bar: "bg-[#CF4E2E] text-white", soft: "bg-[#CF4E2E]/10 text-[#A02C2A] hover:bg-[#CF4E2E]/20" },
  // Tomo verde
  { id: "preparaciones", label: "Preparaciones", emoji: "🫙", bar: "bg-[#5A7D61] text-white", soft: "bg-[#5A7D61]/10 text-[#5A7D61] hover:bg-[#5A7D61]/20" },
  // Ladrillo 01
  { id: "postres", label: "Postres", emoji: "🍰", bar: "bg-[#7C413C] text-white", soft: "bg-[#7C413C]/10 text-[#7C413C] hover:bg-[#7C413C]/20" },
  // Tiger
  { id: "merch", label: "Merch", emoji: "🧢", bar: "bg-[#EAB832] text-[#231C16]", soft: "bg-[#EAB832]/20 text-[#7A5A0A] hover:bg-[#EAB832]/30" },
];

export const INGREDIENT_KINDS: Record<IngredientKind, { label: string; chip: string }> = {
  liquido: { label: "Líquido", chip: "bg-[#E7D9F5] text-[#5B3F86]" },
  insumo: { label: "Insumo", chip: "bg-[#FAD3BC] text-[#8A3A16]" },
  empaque: { label: "Empaque", chip: "bg-[#CFE3F7] text-[#22507E]" },
  produccion: { label: "Producción", chip: "bg-[#D5ECCF] text-[#2E6A2A]" },
  reposteria: { label: "Repostería", chip: "bg-[#F8D3D3] text-[#8E2424]" },
  venta: { label: "Venta", chip: "bg-[#D3DAEA] text-[#36425E]" },
};

/** Un renglón del historial de un insumo. */
export interface IngredientMovement {
  id: string;
  createdAt: string;
  delta: number;
  stockAfter: number;
  reason: "venta" | "ajuste" | "entrada" | "merma" | "cancelacion" | "preparado";
  note: string | null;
  staffName: string | null;
  folio: number | null;
  unitCost: number | null;
  supplier: string | null;
}

export interface Category {
  /** Slug estable. No cambia al renombrar: las ventas ya lo tienen escrito. */
  id: CategoryId;
  label: string;
  emoji: string;
  sortOrder: number;
  /** Apagada: deja de ofrecerse, pero sus productos se siguen vendiendo. */
  active: boolean;
}

export interface RecipeItem {
  /** `"milk"` se resuelve con la leche que elige el cliente en el punto de venta */
  ingredientId: string | "milk";
  qty: number;
  /**
   * Sólo se usa cuando la bebida se pide así (`…0019_empaque_temperatura.sql`).
   * Sin valor se usa siempre. Sirve para el empaque: vaso frío o caliente.
   */
  temperature?: Temperature | null;
  /**
   * En qué modos de servicio se descuenta (`…0024_empaque_por_receta.sql`).
   * Nulo o vacío = siempre. Sirve para el empaque: el vaso y la tapa solo
   * para llevar, el popote también en «aquí en plástico».
   */
  services?: ServiceMode[] | null;
}

export interface ModifierSupport {
  milk: boolean;
  sweetness: boolean;
  temperature: boolean;
  extras: boolean;
}

export interface Product {
  id: string;
  name: string;
  category: CategoryId;
  price: number;
  desc: string;
  emoji: string;
  imageKey: string | null;
  active: boolean;
  popular: boolean;
  sortOrder: number;
  recipe: RecipeItem[];
  mods: ModifierSupport;
  /** Leche que sale elegida en la caja; null = la primera disponible. */
  defaultMilkId: string | null;
  /** Temperatura que sale elegida en la caja; null = caliente. */
  defaultTemperature: Temperature | null;
}

export interface MilkOption {
  id: string;
  name: string;
  surcharge: number;
  ingredientId: string | null;
  available: boolean;
  sortOrder: number;
}

export interface ExtraOption {
  id: string;
  name: string;
  price: number;
  recipe: RecipeItem[];
  available: boolean;
  sortOrder: number;
}

export type Sweetness = 0 | 25 | 50 | 75 | 100;
export type Temperature = "caliente" | "frio";

export interface OrderExtraSnapshot {
  id: string;
  name: string;
  price: number;
}

/** Cuántas unidades de un mismo extra admite una bebida. */
export const EXTRA_MAX_UNITS = 9;

/**
 * Junta los extras repetidos de un renglón: 2 g de matcha se guardan como el
 * mismo extra dos veces, y en pantalla se leen «2× …» con su importe sumado.
 */
export function groupExtras<T extends { id: string; name: string; price: number }>(
  extras: T[],
): { label: string; amount: number }[] {
  const byId = new Map<string, { name: string; count: number; amount: number }>();
  for (const e of extras) {
    const group = byId.get(e.id) ?? { name: e.name, count: 0, amount: 0 };
    group.count += 1;
    group.amount = Math.round((group.amount + e.price) * 100) / 100;
    byId.set(e.id, group);
  }
  return [...byId.values()].map((g) => ({
    label: g.count > 1 ? `${g.count}× ${g.name}` : g.name,
    amount: g.amount,
  }));
}

export interface LineModifiers {
  milkId?: string;
  /** Nombre de la leche al momento de la venta (el histórico no cambia después) */
  milkName?: string;
  sweetness?: Sweetness;
  temperature?: Temperature;
  /** Un id por unidad: el mismo extra dos veces son dos porciones. */
  extraIds: string[];
  extras?: OrderExtraSnapshot[];
  notes?: string;
}

export interface OrderItem {
  /** Identificador del renglón, necesario para poder quitarlo del ticket. */
  id: string;
  productId: string | null;
  name: string;
  emoji: string;
  imageKey: string | null;
  qty: number;
  unitPrice: number;
  /** Cargo adicional por leche y extras, por unidad */
  modsPrice: number;
  modifiers: LineModifiers;
}

export type OrderStatus =
  | "nuevo"
  | "preparando"
  | "listo"
  | "entregado"
  | "cancelado";

/**
 * «mixto» = una parte con tarjeta y el resto en efectivo (`…0021`). Cuánto fue
 * con tarjeta vive en `cardAmount`; para sumar por método usa `cashPart` y
 * `cardPart`, nunca `payment` solo.
 */
export type PaymentMethod = "efectivo" | "tarjeta" | "mercadopago" | "mixto";

/** Dónde se consume el pedido. Decide si se gasta empaque o no. */
/**
 * «aqui» se sirve en vidrio o loza (no gasta empaque); «aqui_plastico» se sirve
 * aquí en vaso de plástico: gasta el empaque salvo lo marcado «solo para
 * llevar» (tapas, porta vasos); «llevar» gasta todo el empaque (`…0023`).
 */
export type ServiceMode = "aqui" | "aqui_plastico" | "llevar";

export const SERVICE_MODE_IDS: ServiceMode[] = ["aqui", "aqui_plastico", "llevar"];

export const SERVICE_META: Record<
  ServiceMode,
  { label: string; short: string; emoji: string }
> = {
  aqui: { label: "Para aquí", short: "Aquí", emoji: "🍽️" },
  aqui_plastico: { label: "Aquí en plástico", short: "Aquí plástico", emoji: "🥤" },
  llevar: { label: "Para llevar", short: "Llevar", emoji: "🛍️" },
};

export interface Order {
  id: string;
  folio: number;
  items: OrderItem[];
  subtotal: number;
  discountPct: number;
  discountLabel?: string;
  /** Propina dejada por el cliente. Ya viene incluida en `total`. */
  tip: number;
  total: number;
  payment: PaymentMethod;
  /** Sólo en pago «mixto»: cuánto se pagó con tarjeta. El resto fue efectivo. */
  cardAmount?: number;
  /** Con cuánto pagó en efectivo, si se capturó. */
  cashReceived?: number;
  status: OrderStatus;
  serviceMode: ServiceMode;
  createdAt: string;
  deliveredAt?: string;
  customerId?: string;
  customerName?: string;
  createdByName?: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string;
  notes: string;
  stamps: number;
  visits: number;
  cardToken: string;
  since: string;
  lastVisit: string | null;
}

/** Producto elaborado en casa: lo que importa de él es la caducidad. */
export interface PreparedItem {
  id: string;
  name: string;
  qty: number;
  unit: Unit;
  producedOn: string;
  expiresOn: string;
  notes: string;
  acknowledgedAt: string | null;
  discardedAt: string | null;
  /** Insumos que se gastaron al elaborarlo (se descontaron del inventario). */
  inputs: PreparedInput[];
  /** Insumo al que se sumó lo que salió del lote, o `null` si no se ligó. */
  outputIngredientId: string | null;
}

/** Un insumo usado en un lote preparado, tal como quedó al registrarlo. */
export interface PreparedInput {
  ingredientId: string;
  name: string;
  unit: Unit;
  qty: number;
}

/**
 * Un turno del día: quién atiende, con cuánto efectivo recibió el cajón y,
 * si ya entregó, cuánto contó y cuánto debía haber.
 */
export interface ShiftOpen {
  id: string;
  dateKey: string;
  openedAt: string;
  openingFloat: number;
  /** Quien atiende el turno (puede no tener cuenta propia). */
  workerName: string;
  /** Quien lo registró en el sistema. */
  openedBy: string;
  closedAt: string | null;
  countedDrawer: number | null;
  expectedDrawer: number | null;
}

/** Ticket borrado desde Administración de pedidos, con su copia. */
export interface OrderDeletion {
  id: string;
  folio: number;
  orderCreatedAt: string;
  status: OrderStatus;
  payment: PaymentMethod;
  total: number;
  deletedAt: string;
  deletedBy: string;
  items: { name: string; emoji: string; qty: number; amount: number }[];
}

export interface CashClose {
  id: string;
  dateKey: string;
  closedAt: string;
  expectedCash: number;
  expectedCard: number;
  countedCash: number;
  difference: number;
  /** Propina cobrada en efectivo: la parte del cajón que se reparte. */
  tipsCash: number;
  /** Propina del día por todos los métodos de pago. */
  tipsTotal: number;
  orders: number;
  notes?: string;
  closedBy: string;
  /** Gastos pagados con efectivo del cajón ese día (`…0022`). */
  expenses: number;
}

/** Dinero que salió del cajón durante el día (`…0022_gastos_efectivo.sql`). */
export interface CashExpense {
  id: string;
  dateKey: string;
  amount: number;
  concept: string;
  createdAt: string;
  createdBy: string;
}

export interface FeatureFlags {
  inventario: boolean;
  lealtad: boolean;
  resenasGoogle: boolean;
  mercadoPago: boolean;
}

export interface Settings {
  businessName: string;
  branchName: string;
  timezone: string;
  currency: string;
  logoKey: string | null;
  cashFloat: number;
  pointsPerCurrency: number;
  rewardCost: number;
  googleReviewUrl: string | null;
  googleRating: number | null;
  googleReviewsCount: number | null;
  catalogSeededAt: string | null;
  cardDesign: CardDesign;
}

/** Todo lo que la aplicación necesita para pintar cualquier módulo. */
export interface AppState {
  /** Momento en que el servidor construyó este estado */
  loadedAt: string;
  /** Día operativo (YYYY-MM-DD) en la zona horaria del negocio */
  todayKey: string;
  me: Staff;
  role: Role;
  settings: Settings;
  flags: FeatureFlags;
  staff: Staff[];
  categories: Category[];
  products: Product[];
  ingredients: Ingredient[];
  milks: MilkOption[];
  extras: ExtraOption[];
  orders: Order[];
  customers: Customer[];
  preparedItems: PreparedItem[];
  cashCloses: CashClose[];
  /** Turno abierto ahora, o `null` si el día no se ha iniciado. */
  todayShift: ShiftOpen | null;
  /** Todos los turnos de hoy, del primero al último. */
  todayShifts: ShiftOpen[];
  /** Gastos en efectivo de hoy; restan del efectivo esperado en el cajón. */
  todayExpenses: CashExpense[];
  /** Últimos tickets borrados; sólo se envían a administradores. */
  deletions: OrderDeletion[];
  /** Configuración de infraestructura visible para la interfaz */
  media: { configured: boolean; publicBase: string | null };
}

export interface CartLine {
  key: string;
  productId: string;
  qty: number;
  modifiers: LineModifiers;
}

export interface CheckoutPayload {
  lines: CartLine[];
  discountPct: number;
  discountLabel?: string;
  payment: PaymentMethod;
  serviceMode: ServiceMode;
  /** Propina en importe. El servidor la valida contra el consumo. */
  tip?: number;
  customerId?: string;
  /** Canjea los sellos del cliente: el único producto del ticket sale gratis. */
  redeem?: boolean;
  cashReceived?: number;
  /** Sólo con pago «mixto»: la parte con tarjeta. El servidor la valida. */
  cardAmount?: number;
  /** Nombre para llamar al cliente en barra; sale en la comanda. */
  pickupName?: string;
}

/** Emoji de una categoría recién creada, hasta que el administrador elija otro. */
export const CATEGORY_FALLBACK_EMOJI = "🏷️";

/**
 * Nombre visible de una categoría. Un producto puede quedar apuntando a una
 * categoría recién borrada mientras el cliente no ha recargado su estado, así
 * que la búsqueda siempre tiene salida: se muestra el slug antes que nada.
 */
export function categoryLabel(
  categories: Category[],
  id: CategoryId,
): string {
  return categories.find((c) => c.id === id)?.label ?? id;
}

export function categoryEmoji(categories: Category[], id: CategoryId): string {
  return categories.find((c) => c.id === id)?.emoji ?? CATEGORY_FALLBACK_EMOJI;
}

/**
 * Slug a partir del nombre escrito: sin acentos, minúsculas y con guiones.
 * El servidor lo vuelve a calcular — esto sólo sirve para que la interfaz pueda
 * anticipar el identificador — pero la regla tiene que ser la misma en los dos
 * lados, así que vive aquí y no duplicada.
 */
export function slugifyCategory(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}

export const UNIT_LABELS: Record<Unit, string> = {
  g: "gramos",
  ml: "mililitros",
  pza: "piezas",
};

/**
 * Estados por los que avanza una comanda en la barra. Son dos pasos: por hacer
 * y entregado (TomoMatcha, 04/12; antes había un paso «listo» en medio).
 * «preparando» y «listo» siguen existiendo en la base para tickets viejos,
 * pero ya no se ofrecen: se tratan como «por hacer».
 */
export const ORDER_FLOW: OrderStatus[] = ["nuevo", "entregado"];

export const STATUS_META: Record<
  OrderStatus,
  { label: string; action: string }
> = {
  nuevo: { label: "Por hacer", action: "Marcar entregado" },
  preparando: { label: "Por hacer", action: "Marcar entregado" },
  listo: { label: "Por hacer", action: "Marcar entregado" },
  entregado: { label: "Entregado", action: "" },
  cancelado: { label: "Cancelado", action: "" },
};

export const PAYMENT_META: Record<
  PaymentMethod,
  { label: string; short: string }
> = {
  efectivo: { label: "Efectivo", short: "Efectivo" },
  tarjeta: { label: "Tarjeta", short: "Tarjeta" },
  mercadopago: { label: "Mercado Pago", short: "Mercado Pago" },
  mixto: { label: "Efectivo y tarjeta", short: "Mixto" },
};

/**
 * Cuánto de un ticket entró al cajón y cuánto a la terminal. Mercado Pago
 * cuenta como tarjeta, igual que en el corte. Mismo criterio que
 * `order_cash_part` / `order_card_part` en la base.
 */
export function cashPart(o: { payment: PaymentMethod; total: number; cardAmount?: number | null }): number {
  if (o.payment === "efectivo") return o.total;
  if (o.payment === "mixto") return Math.max(0, Math.round((o.total - (o.cardAmount ?? 0)) * 100) / 100);
  return 0;
}

export function cardPart(o: { payment: PaymentMethod; total: number; cardAmount?: number | null }): number {
  return Math.round((o.total - cashPart(o)) * 100) / 100;
}

/** Cuánto se descontó del consumo, en pesos (sin tocar la propina). */
export function discountAmount(o: { subtotal: number; total: number; tip: number }): number {
  return Math.max(0, Math.round((o.subtotal - (o.total - o.tip)) * 100) / 100);
}

export const SWEETNESS_STEPS: Sweetness[] = [0, 25, 50, 75, 100];

/** Tarjeta de sellos: uno por compra; al juntarlos, el siguiente es gratis. */
export const STAMP_GOAL = 8;

/** Lo que dice la tarjeta sobre el premio, igual en la web y en el celular. */
export const stampTerms = (design: CardDesign): string =>
  `Un sello por compra. Al juntar ${STAMP_GOAL}: ${design.rewardText}.`;

/** «5 sellos», para «Te faltan». */
export const stampsLeft = (stamps: number): string => {
  const left = Math.max(0, STAMP_GOAL - stamps);
  return `${left} ${left === 1 ? "sello" : "sellos"}`;
};

/** Lo que dice el iPhone al pasar cerca; en Android el texto lo pone Google. */
export const nearbyText = (stamps: number, design: CardDesign): string =>
  stamps >= STAMP_GOAL
    ? `Estás cerca de Tomo. Tu premio te espera: ${design.rewardText}.`
    : `Estás cerca de Tomo. Te ${STAMP_GOAL - stamps === 1 ? "falta" : "faltan"} ${stampsLeft(stamps)} para tu premio: ${design.rewardText}.`;

/* --------------------------- Reglas de inventario ---------------------------- */

export type StockLevel = "critico" | "resurtir" | "ok";

/** Días hacia atrás con los que se calcula «alcanza para N días». */
export const PROJECTION_DAYS = 14;

/** Un insumo entra en alerta cuando su existencia cae hasta el umbral. */
export function stockLevel(ing: Ingredient): StockLevel {
  // En negativo se vendió más de lo registrado: urge contar, haya umbral o no.
  if (ing.stock < 0) return "critico";
  if (ing.min <= 0) return "ok";
  if (ing.stock <= ing.min * 0.5) return "critico";
  if (ing.stock <= ing.min) return "resurtir";
  return "ok";
}

/** El umbral leído como porcentaje del nivel objetivo, si hay uno definido. */
export function thresholdPct(ing: Ingredient): number | null {
  if (!ing.parLevel || ing.parLevel <= 0) return null;
  return Math.round((ing.min / ing.parLevel) * 100);
}

/* -------------------------- Reglas de caducidad ------------------------------ */

/** Días que faltan para caducar. Negativo = ya caducó. */
export function daysUntil(expiresOn: string, todayKey: string): number {
  const toUtc = (key: string) => {
    const [y, m, d] = key.split("-").map(Number);
    return Date.UTC(y, (m ?? 1) - 1, d ?? 1);
  };
  return Math.round((toUtc(expiresOn) - toUtc(todayKey)) / 86_400_000);
}

export type ExpiryLevel = "caducado" | "critico" | "pronto" | "ok";

/**
 * El cliente pidió cuenta regresiva y alerta destacada el último día. Un lote
 * al que le queda un día o menos es crítico, y sigue marcado hasta que un
 * administrador lo atienda.
 */
export function expiryLevel(days: number): ExpiryLevel {
  if (days < 0) return "caducado";
  if (days <= 1) return "critico";
  if (days <= 3) return "pronto";
  return "ok";
}

export const EXPIRY_META: Record<
  ExpiryLevel,
  { label: string; tone: "danger" | "amber" | "matcha" }
> = {
  caducado: { label: "Caducado", tone: "danger" },
  critico: { label: "Último día", tone: "danger" },
  pronto: { label: "Por vencer", tone: "amber" },
  ok: { label: "En buen estado", tone: "matcha" },
};

/* ============================================================================
 * Histórico de ventas.
 *
 * El estado de la aplicación sólo carga los últimos días. Estos tipos
 * describen lo que devuelve la consulta aparte (`sales_history` en Postgres),
 * que sí recorre todas las ventas: la suma se hace en la base y al navegador
 * sólo llega el resumen más una página de tickets.
 * ========================================================================== */

/** Cómo se agrupan los periodos del histórico. */
export type HistoryBucket = "dia" | "semana" | "mes" | "ano";

/** Tickets por página de la lista del histórico. */
export const HISTORY_PAGE_SIZE = 50;

/**
 * Tope de tickets que devuelve una sola consulta. Lo impone también la función
 * de Postgres, así que ponerlo aquí evita el viaje perdido, no la protección.
 */
export const HISTORY_EXPORT_MAX = 5000;

export const HISTORY_BUCKETS: { id: HistoryBucket; label: string }[] = [
  { id: "dia", label: "Día" },
  { id: "semana", label: "Semana" },
  { id: "mes", label: "Mes" },
  { id: "ano", label: "Año" },
];

/** Los mismos identificadores sueltos, para validar lo que llega de fuera. */
export const HISTORY_BUCKET_IDS: HistoryBucket[] = HISTORY_BUCKETS.map((b) => b.id);

/** Cifras de un conjunto de ventas: sirven para un periodo y para el total. */
export interface SalesTotals {
  /** Tickets que contaron como venta (los anulados van aparte). */
  tickets: number;
  /** Tickets anulados: se cuentan siempre, pero no suman dinero. */
  cancelados: number;
  units: number;
  /** Consumo a precio de lista, antes de descuento. */
  subtotal: number;
  /** Lo que se dejó de cobrar por descuentos. */
  discount: number;
  /** Propina, ya incluida en `total`. */
  tip: number;
  total: number;
  byPayment: Record<PaymentMethod, number>;
}

/** Un periodo del histórico (un día, una semana, un mes o un año). */
export interface SalesPeriod extends SalesTotals {
  /** Primer día operativo del periodo (YYYY-MM-DD). */
  key: string;
  /** Último día operativo del periodo (YYYY-MM-DD). */
  end: string;
}

export interface SalesHistoryLine {
  name: string;
  emoji: string;
  qty: number;
  amount: number;
}

/** Un ticket del histórico: lo justo para reconocerlo sin cargar todo. */
export interface SalesHistoryOrder {
  id: string;
  folio: number;
  createdAt: string;
  status: OrderStatus;
  payment: PaymentMethod;
  serviceMode: ServiceMode;
  subtotal: number;
  discountPct: number;
  discountLabel?: string;
  tip: number;
  total: number;
  cardAmount?: number;
  units: number;
  customerName?: string;
  createdByName?: string;
  items: SalesHistoryLine[];
}

/** Producto más vendido del rango. `productId` es null si ya no está en el menú. */
export interface SalesHistoryProduct {
  productId: string | null;
  name: string;
  emoji: string;
  qty: number;
  revenue: number;
}

export interface SalesHistoryFilters {
  /** Día operativo inicial (YYYY-MM-DD). `null` = desde la primera venta. */
  from?: string | null;
  /** Día operativo final, incluido. `null` = hasta la última venta. */
  to?: string | null;
  bucket?: HistoryBucket;
  payment?: PaymentMethod | null;
  /** Mostrar los tickets anulados en la lista (el resumen siempre los cuenta). */
  includeCancelled?: boolean;
  limit?: number;
  offset?: number;
}

export interface SalesHistory {
  /** Zona horaria con la que se agruparon los periodos. */
  tz: string;
  bucket: HistoryBucket;
  from: string | null;
  to: string | null;
  /** Días de la primera y la última venta registradas, sin filtros de por medio. */
  firstSaleDay: string | null;
  lastSaleDay: string | null;
  totals: SalesTotals;
  periods: SalesPeriod[];
  orders: SalesHistoryOrder[];
  /** Tickets que caben en el rango: con esto pagina la lista. */
  orderCount: number;
  topProducts: SalesHistoryProduct[];
  limit: number;
  offset: number;
}

/* --------------------------- Clientes frecuentes --------------------------- */

/**
 * Quien vuelve seguido, armado con el nombre que se escribe en «¿A nombre
 * de?» al cobrar. No es la base de clientes de lealtad: es lo que ya queda en
 * cada ticket, agrupado por nombre (sin distinguir mayúsculas ni acentos).
 */
export interface FrequentCustomer {
  /** Nombre como se escribió la última vez. */
  name: string;
  visits: number;
  spent: number;
  lastVisit: string;
  /** Lo que más pide, de más a menos. */
  favorites: { name: string; qty: number }[];
  /** Lo que pidió la última vez. */
  lastOrder: { name: string; qty: number }[];
}

/** Ventana del historial de clientes frecuentes, en días. */
export const FREQUENT_DAYS = 180;
