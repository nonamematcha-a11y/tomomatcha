import "server-only";

import { loadCardDesign } from "./card";
import { parseCardDesign, type CardDesign } from "./card-design";
import { dayKey } from "./format";
import { r2PublicBase, isR2Configured } from "./r2";
import { db, loyaltyIsRemote, num } from "./supabase";
import type {
  OrderDeletion,
  CashClose,
  Category,
  Customer,
  ExtraOption,
  FeatureFlags,
  Ingredient,
  LineModifiers,
  MilkOption,
  Order,
  OrderExtraSnapshot,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  PreparedItem,
  PreparedInput,
  Product,
  RecipeItem,
  SalesHistory,
  SalesHistoryFilters,
  SalesHistoryLine,
  SalesHistoryOrder,
  SalesHistoryProduct,
  SalesPeriod,
  SalesTotals,
  ServiceMode,
  Settings,
  Staff,
  AppState,
  Sweetness,
  Temperature,
  Unit,
} from "./types";
import type {
  ShiftOpenRow,
  CashExpenseRow,
  OrderDeletionRow,
  CashCloseRow,
  CategoryRow,
  CustomerRow,
  ExtraRecipeItemRow,
  ExtraRow,
  IngredientRow,
  Json,
  MilkOptionRow,
  OrderItemRow,
  OrderRow,
  PreparedItemRow,
  ProductRecipeItemRow,
  ProductRow,
  SettingsRow,
} from "./database.types";
import { FREQUENT_DAYS, HISTORY_BUCKET_IDS, HISTORY_PAGE_SIZE, type FrequentCustomer } from "./types";
import { toStaff } from "./auth";

/* ============================================================================
 * Carga del estado de la aplicación.
 *
 * Un único punto de entrada, `loadAppState`, arma todo lo que los módulos
 * necesitan. Las ventanas de tiempo están acotadas a propósito: el panel usa
 * los últimos días, no el histórico completo, para que la aplicación siga
 * ligera cuando la cafetería lleve años de ventas.
 * ========================================================================== */

/** Días de ventas que se cargan al panel (7 para las gráficas + margen). */
const ORDER_WINDOW_DAYS = 9;
const CUSTOMER_LIMIT = 1000;
const CASH_CLOSE_LIMIT = 60;
/** Tickets borrados que se muestran en Administración de pedidos. */
const DELETION_LIMIT = 50;
/** Gastos recientes; sólo se muestran los de hoy, pero así no depende de la zona horaria. */
const EXPENSE_LIMIT = 100;
const PREPARED_LIMIT = 200;

/* ------------------------------- Traductores -------------------------------- */

/**
 * El diseño es de todas las sucursales y vive con el registro de sellos. Para la
 * pantalla basta uno de hace un minuto; si no contesta, el último conocido.
 */
let designCache: { at: number; value: CardDesign } | null = null;
async function sharedDesign(fallback: CardDesign): Promise<CardDesign> {
  if (!designCache || Date.now() - designCache.at > 60_000) {
    const value = await loadCardDesign().catch(() => designCache?.value ?? fallback);
    designCache = { at: Date.now(), value };
  }
  return designCache.value;
}
/** Quien acaba de guardar el diseño lo ve en la misma respuesta. */
export const forgetDesign = (): void => void (designCache = null);

function toSettings(row: SettingsRow): Settings {
  return {
    businessName: row.business_name,
    branchName: row.branch_name,
    timezone: row.timezone,
    currency: row.currency,
    logoKey: row.logo_key,
    cashFloat: num(row.cash_float),
    pointsPerCurrency: num(row.points_per_currency, 1),
    rewardCost: Math.round(num(row.reward_cost, 500)),
    googleReviewUrl: row.google_review_url,
    googleRating: row.google_rating === null ? null : num(row.google_rating),
    googleReviewsCount:
      row.google_reviews_count === null
        ? null
        : Math.round(num(row.google_reviews_count)),
    catalogSeededAt: row.catalog_seeded_at,
    cardDesign: parseCardDesign(row.card_design),
  };
}

function toFlags(row: SettingsRow): FeatureFlags {
  return {
    inventario: row.flag_inventario,
    lealtad: row.flag_lealtad,
    resenasGoogle: row.flag_resenas_google,
    mercadoPago: row.flag_mercadopago,
  };
}

function toCategory(row: CategoryRow): Category {
  return {
    id: row.id,
    label: row.label,
    emoji: row.emoji,
    sortOrder: row.sort_order,
    active: row.active,
  };
}

function toIngredient(row: IngredientRow): Ingredient {
  return {
    id: row.id,
    name: row.name,
    unit: row.unit,
    stock: num(row.stock),
    min: num(row.min_stock),
    weeklyUse: num(row.weekly_use),
    isPackaging: row.is_packaging,
    parLevel: row.par_level === null ? null : num(row.par_level),
    unitCost: num(row.unit_cost ?? 0),
    section: row.section ?? "materia_prima",
    kind: row.kind ?? "insumo",
    supplier: row.supplier ?? null,
    reviewNote: row.review_note ?? null,
    containerWeight: num(row.container_weight ?? 0),
    toGoOnly: !!row.to_go_only,
    pieceSize: row.piece_size === null || row.piece_size === undefined ? null : num(row.piece_size),
    pieceUnit: row.piece_unit ?? null,
    shelfDays: row.shelf_days ?? null,
    active: row.active,
  };
}

function toPreparedItem(row: PreparedItemRow): PreparedItem {
  return {
    id: row.id,
    name: row.name,
    qty: num(row.qty),
    unit: row.unit,
    producedOn: row.produced_on,
    expiresOn: row.expires_on,
    notes: row.notes ?? "",
    acknowledgedAt: row.acknowledged_at,
    discardedAt: row.discarded_at,
    inputs: parsePreparedInputs(row.inputs),
    outputIngredientId: row.output_ingredient_id ?? null,
  };
}

/** `inputs` es jsonb sin tipo de fila: se valida campo por campo. */
function parsePreparedInputs(value: unknown): PreparedInput[] {
  if (!Array.isArray(value)) return [];
  const units = ["g", "ml", "pza"];
  return value.flatMap((raw) => {
    if (!raw || typeof raw !== "object") return [];
    const r = raw as Record<string, unknown>;
    if (typeof r.ingredientId !== "string" || typeof r.name !== "string") return [];
    const qty = Number(r.qty);
    if (!Number.isFinite(qty)) return [];
    const unit = (units.includes(String(r.unit)) ? r.unit : "pza") as Unit;
    return [{ ingredientId: r.ingredientId, name: r.name, unit, qty }];
  });
}

function toMilk(row: MilkOptionRow): MilkOption {
  return {
    id: row.id,
    name: row.name,
    surcharge: num(row.surcharge),
    ingredientId: row.ingredient_id,
    available: row.available,
    sortOrder: row.sort_order,
  };
}

function toCustomer(row: CustomerRow, stamps: number): Customer {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone ?? "",
    email: row.email ?? "",
    notes: row.notes ?? "",
    stamps,
    visits: row.visits,
    cardToken: row.card_token,
    since: row.since,
    lastVisit: row.last_visit,
  };
}

function toCashClose(row: CashCloseRow): CashClose {
  return {
    id: row.id,
    dateKey: row.date_key,
    closedAt: row.closed_at,
    expectedCash: num(row.expected_cash),
    expectedCard: num(row.expected_card),
    countedCash: num(row.counted_cash),
    difference: num(row.difference),
    tipsCash: num(row.tips_cash),
    tipsTotal: num(row.tips_total),
    orders: row.orders_count,
    notes: row.notes ?? undefined,
    closedBy: row.closed_by_name || "Equipo",
    expenses: num(row.expenses ?? 0),
  };
}

/**
 * La copia del ticket es JSON de la base: se lee campo por campo, igual que
 * `parseModifiers`, y lo que no tenga forma de renglón se descarta.
 */
function toOrderDeletion(row: OrderDeletionRow): OrderDeletion {
  const snap =
    row.snapshot && typeof row.snapshot === "object" && !Array.isArray(row.snapshot)
      ? row.snapshot
      : {};
  const rawItems = Array.isArray(snap.items) ? snap.items : [];
  const items = rawItems.flatMap((raw) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return [];
    const qty = num(raw.qty as number);
    const unit = num(raw.unit_price as number) + num(raw.mods_price as number);
    return [
      {
        name: typeof raw.name === "string" ? raw.name : "Producto",
        emoji: typeof raw.emoji === "string" ? raw.emoji : "🍵",
        qty,
        amount: Math.round(unit * qty * 100) / 100,
      },
    ];
  });
  return {
    id: row.id,
    folio: row.folio,
    orderCreatedAt: row.order_created_at,
    status: row.status,
    payment: row.payment,
    total: num(row.total),
    deletedAt: row.deleted_at,
    deletedBy: row.deleted_by_name || "Equipo",
    items,
  };
}

const SWEETNESS_VALUES: Sweetness[] = [0, 25, 50, 75, 100];

/** El JSON de `modifiers` viene de la base: se valida antes de confiar en él. */
function parseModifiers(raw: Json): LineModifiers {
  const obj =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  const sweetnessRaw = Number(obj.sweetness);
  const sweetness = SWEETNESS_VALUES.includes(sweetnessRaw as Sweetness)
    ? (sweetnessRaw as Sweetness)
    : undefined;

  const temperature =
    obj.temperature === "caliente" || obj.temperature === "frio"
      ? (obj.temperature as Temperature)
      : undefined;

  const extras: OrderExtraSnapshot[] = Array.isArray(obj.extras)
    ? obj.extras.flatMap((e) => {
        if (!e || typeof e !== "object") return [];
        const item = e as Record<string, unknown>;
        return typeof item.id === "string" && typeof item.name === "string"
          ? [{ id: item.id, name: item.name, price: num(item.price) }]
          : [];
      })
    : [];

  const extraIds = Array.isArray(obj.extraIds)
    ? obj.extraIds.filter((id): id is string => typeof id === "string")
    : extras.map((e) => e.id);

  return {
    milkId: typeof obj.milkId === "string" ? obj.milkId : undefined,
    milkName: typeof obj.milkName === "string" ? obj.milkName : undefined,
    sweetness,
    temperature,
    extraIds,
    extras,
    notes:
      typeof obj.notes === "string" && obj.notes.trim() !== ""
        ? obj.notes
        : undefined,
  };
}

function toOrderItem(row: OrderItemRow): OrderItem {
  return {
    id: row.id,
    productId: row.product_id,
    name: row.name,
    emoji: row.emoji,
    imageKey: row.image_key,
    qty: row.qty,
    unitPrice: num(row.unit_price),
    modsPrice: num(row.mods_price),
    modifiers: parseModifiers(row.modifiers),
  };
}

function toOrder(row: OrderRow, items: OrderItem[]): Order {
  return {
    id: row.id,
    folio: row.folio,
    items,
    subtotal: num(row.subtotal),
    discountPct: num(row.discount_pct),
    discountLabel: row.discount_label ?? undefined,
    tip: num(row.tip),
    total: num(row.total),
    payment: row.payment,
    cardAmount: row.card_amount === null || row.card_amount === undefined ? undefined : num(row.card_amount),
    cashReceived: row.cash_received === null || row.cash_received === undefined ? undefined : num(row.cash_received),
    status: row.status,
    serviceMode: row.service_mode,
    createdAt: row.created_at,
    deliveredAt: row.delivered_at ?? undefined,
    customerId: row.customer_id ?? undefined,
    customerName: row.customer_name ?? undefined,
    createdByName: row.created_by_name ?? undefined,
  };
}

/* --------------------------------- Consultas -------------------------------- */

export async function loadSettingsRow(): Promise<SettingsRow> {
  const supabase = db();
  const { data, error } = await supabase
    .from("settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle();

  if (error) throw new Error(`No se pudo leer la configuración: ${error.message}`);

  if (!data) {
    // La fila única se crea en la migración; si falta, se restituye sola.
    const created = await supabase
      .from("settings")
      .insert({ id: 1 })
      .select("*")
      .single();
    if (created.error || !created.data) {
      throw new Error(
        `No se pudo crear la configuración: ${created.error?.message ?? "sin datos"}`,
      );
    }
    return created.data;
  }
  return data;
}

async function loadProducts(): Promise<Product[]> {
  const supabase = db();
  const [products, recipes] = await Promise.all([
    supabase
      .from("products")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
    supabase.from("product_recipe_items").select("*"),
  ]);

  if (products.error) {
    throw new Error(`No se pudieron leer los productos: ${products.error.message}`);
  }
  if (recipes.error) {
    throw new Error(`No se pudieron leer las recetas: ${recipes.error.message}`);
  }

  const byProduct = new Map<string, RecipeItem[]>();
  for (const row of (recipes.data ?? []) as ProductRecipeItemRow[]) {
    const list = byProduct.get(row.product_id) ?? [];
    list.push({
      ingredientId: row.is_milk ? "milk" : (row.ingredient_id as string),
      qty: num(row.qty),
      temperature: row.temperature ?? null,
      services: row.services ?? null,
    });
    byProduct.set(row.product_id, list);
  }

  return ((products.data ?? []) as ProductRow[]).map((row) => ({
    id: row.id,
    name: row.name,
    category: row.category,
    price: num(row.price),
    desc: row.description,
    emoji: row.emoji,
    imageKey: row.image_key,
    active: row.active,
    popular: row.popular,
    sortOrder: row.sort_order,
    recipe: byProduct.get(row.id) ?? [],
    mods: {
      milk: row.mod_milk,
      sweetness: row.mod_sweetness,
      temperature: row.mod_temperature,
      extras: row.mod_extras,
    },
    defaultMilkId: row.default_milk_id ?? null,
    defaultTemperature: row.default_temperature ?? null,
  }));
}

async function loadExtras(): Promise<ExtraOption[]> {
  const supabase = db();
  const [extras, recipes] = await Promise.all([
    supabase
      .from("extras")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
    supabase.from("extra_recipe_items").select("*"),
  ]);

  if (extras.error) {
    throw new Error(`No se pudieron leer los extras: ${extras.error.message}`);
  }
  if (recipes.error) {
    throw new Error(`No se pudieron leer las recetas: ${recipes.error.message}`);
  }

  const byExtra = new Map<string, RecipeItem[]>();
  for (const row of (recipes.data ?? []) as ExtraRecipeItemRow[]) {
    const list = byExtra.get(row.extra_id) ?? [];
    list.push({ ingredientId: row.ingredient_id, qty: num(row.qty) });
    byExtra.set(row.extra_id, list);
  }

  return ((extras.data ?? []) as ExtraRow[]).map((row) => ({
    id: row.id,
    name: row.name,
    price: num(row.price),
    recipe: byExtra.get(row.id) ?? [],
    available: row.available,
    sortOrder: row.sort_order,
  }));
}

async function loadOrders(): Promise<Order[]> {
  const supabase = db();
  const since = new Date(
    Date.now() - ORDER_WINDOW_DAYS * 86_400_000,
  ).toISOString();

  // Dos consultas en vez de un `or` complejo: las comandas abiertas se cargan
  // siempre, aunque sean de un turno anterior que quedó sin entregar.
  const [recent, active] = await Promise.all([
    supabase
      .from("orders")
      .select("*")
      .gte("created_at", since)
      .order("created_at", { ascending: true }),
    supabase
      .from("orders")
      .select("*")
      .in("status", ["nuevo", "preparando", "listo"])
      .order("created_at", { ascending: true }),
  ]);

  if (recent.error) {
    throw new Error(`No se pudieron leer las ventas: ${recent.error.message}`);
  }
  if (active.error) {
    throw new Error(`No se pudieron leer las comandas: ${active.error.message}`);
  }

  const rows = new Map<string, OrderRow>();
  for (const row of [
    ...((recent.data ?? []) as OrderRow[]),
    ...((active.data ?? []) as OrderRow[]),
  ]) {
    rows.set(row.id, row);
  }
  if (rows.size === 0) return [];

  const items = await supabase
    .from("order_items")
    .select("*")
    .in("order_id", [...rows.keys()])
    .order("line_no", { ascending: true });

  if (items.error) {
    throw new Error(`No se pudieron leer los renglones: ${items.error.message}`);
  }

  const byOrder = new Map<string, OrderItem[]>();
  for (const row of (items.data ?? []) as OrderItemRow[]) {
    const list = byOrder.get(row.order_id) ?? [];
    list.push(toOrderItem(row));
    byOrder.set(row.order_id, list);
  }

  return [...rows.values()]
    .map((row) => toOrder(row, byOrder.get(row.id) ?? []))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/* -------------------------------- Estado total ------------------------------- */

export async function loadAppState(me: Staff): Promise<AppState> {
  const supabase = db();

  const settingsRow = await loadSettingsRow();

  const [
    ingredients,
    milks,
    extras,
    categories,
    products,
    customers,
    stamps,
    orders,
    cashCloses,
    preparedItems,
    staffRows,
    deletions,
    shiftOpens,
    expenses,
  ] = await Promise.all([
    supabase
      .from("ingredients")
      .select("*")
      .order("name", { ascending: true }),
    supabase
      .from("milk_options")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
    loadExtras(),
    supabase
      .from("categories")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("label", { ascending: true }),
    loadProducts(),
    supabase
      .from("customers")
      .select("*")
      .eq("active", true)
      .order("last_visit", { ascending: false, nullsFirst: false })
      .limit(CUSTOMER_LIMIT),
    supabase
      .from("customer_stamps")
      .select("customer_id, stamps")
      .eq("active", true)
      .order("last_visit", { ascending: false, nullsFirst: false })
      .limit(CUSTOMER_LIMIT),
    loadOrders(),
    supabase
      .from("cash_closes")
      .select("*")
      .order("date_key", { ascending: false })
      .limit(CASH_CLOSE_LIMIT),
    // Los lotes desechados salen de la vista; el resto se ordena por urgencia.
    supabase
      .from("prepared_items")
      .select("*")
      .is("discarded_at", null)
      .order("expires_on", { ascending: true })
      .limit(PREPARED_LIMIT),
    // Los datos del equipo (correos incluidos) sólo se envían a administradores.
    me.role === "admin"
      ? supabase
          .from("staff")
          .select("*")
          .order("active", { ascending: false })
          .order("created_at", { ascending: true })
      : Promise.resolve({ data: null, error: null }),
    // La bitácora de borrados también es sólo para administradores.
    me.role === "admin"
      ? supabase
          .from("order_deletions")
          .select("*")
          .order("deleted_at", { ascending: false })
          .limit(DELETION_LIMIT)
      : Promise.resolve({ data: null, error: null }),
    // Los turnos más recientes; abajo se quedan solo los de `todayKey`, para
    // no depender aquí de la zona horaria.
    supabase
      .from("shift_opens")
      .select("*")
      .order("opened_at", { ascending: false })
      .limit(20),
    // Gastos de los últimos días; abajo se quedan los de `todayKey`.
    supabase
      .from("cash_expenses")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(EXPENSE_LIMIT),
  ]);

  if (ingredients.error) {
    throw new Error(`No se pudieron leer los insumos: ${ingredients.error.message}`);
  }
  if (milks.error) {
    throw new Error(`No se pudieron leer las leches: ${milks.error.message}`);
  }
  if (categories.error) {
    throw new Error(
      `No se pudieron leer las categorías: ${categories.error.message}`,
    );
  }
  if (customers.error) {
    throw new Error(`No se pudieron leer los clientes: ${customers.error.message}`);
  }
  // Los sellos no pueden tirar la caja: si fallan, se cobra igual y salen en 0.
  if (stamps.error) console.error("Sellos, leer:", stamps.error.message);
  const stampsOf = new Map((stamps.data ?? []).map((s) => [s.customer_id, s.stamps]));
  if (cashCloses.error) {
    throw new Error(`No se pudieron leer los cortes: ${cashCloses.error.message}`);
  }
  if (preparedItems.error) {
    throw new Error(
      `No se pudieron leer los productos preparados: ${preparedItems.error.message}`,
    );
  }
  if (shiftOpens.error) {
    throw new Error(`No se pudo leer la apertura del día: ${shiftOpens.error.message}`);
  }
  if (deletions.error) {
    throw new Error(
      `No se pudo leer la bitácora de borrados: ${deletions.error.message}`,
    );
  }
  if (expenses.error) {
    throw new Error(`No se pudieron leer los gastos: ${expenses.error.message}`);
  }
  if (staffRows.error) {
    throw new Error(`No se pudo leer el equipo: ${staffRows.error.message}`);
  }

  // El orden de cada producto cuenta dentro de su categoría (1, 2, 3…). Sin
  // esto, «Todos» intercalaba el primero de Café con el primero de Matcha. El
  // orden de la consulta (sort_order, nombre) se respeta dentro de cada una.
  const categoryOrder = new Map(
    ((categories.data ?? []) as CategoryRow[]).map((c, i) => [c.id, i] as const),
  );
  const orderedProducts = [...products].sort(
    (x, y) =>
      (categoryOrder.get(x.category) ?? Number.MAX_SAFE_INTEGER) -
      (categoryOrder.get(y.category) ?? Number.MAX_SAFE_INTEGER),
  );

  const settings = toSettings(settingsRow);
  if (loyaltyIsRemote()) settings.cardDesign = await sharedDesign(settings.cardDesign);
  const todayKey = dayKey(new Date(), settings.timezone);
  const todayShifts = ((shiftOpens.data ?? []) as ShiftOpenRow[])
    .filter((r) => r.date_key === todayKey)
    .map((r) => ({
      id: r.id,
      dateKey: r.date_key,
      openedAt: r.opened_at,
      openingFloat: num(r.opening_float),
      workerName: r.worker_name || r.opened_by_name || "Equipo",
      openedBy: r.opened_by_name || "Equipo",
      closedAt: r.closed_at,
      countedDrawer: r.counted_drawer === null ? null : num(r.counted_drawer),
      expectedDrawer: r.expected_drawer === null ? null : num(r.expected_drawer),
    }))
    .sort((x, y) => x.openedAt.localeCompare(y.openedAt));

  return {
    loadedAt: new Date().toISOString(),
    todayKey,
    todayShifts,
    todayShift: todayShifts.find((t) => t.closedAt === null) ?? null,
    todayExpenses: ((expenses.data ?? []) as CashExpenseRow[])
      .filter((r) => r.date_key === todayKey)
      .map((r) => ({
        id: r.id,
        dateKey: r.date_key,
        amount: num(r.amount),
        concept: r.concept,
        createdAt: r.created_at,
        createdBy: r.created_by_name || "Equipo",
      }))
      .sort((x, y) => x.createdAt.localeCompare(y.createdAt)),
    me,
    role: me.role,
    settings,
    flags: toFlags(settingsRow),
    staff: staffRows.data ? staffRows.data.map(toStaff) : [me],
    categories: ((categories.data ?? []) as CategoryRow[]).map(toCategory),
    products: orderedProducts,
    ingredients: ((ingredients.data ?? []) as IngredientRow[]).map(toIngredient),
    milks: ((milks.data ?? []) as MilkOptionRow[]).map(toMilk),
    extras,
    orders,
    customers: ((customers.data ?? []) as CustomerRow[]).map((row) =>
      toCustomer(row, stampsOf.get(row.id) ?? 0),
    ),
    preparedItems: ((preparedItems.data ?? []) as PreparedItemRow[]).map(
      toPreparedItem,
    ),
    cashCloses: ((cashCloses.data ?? []) as CashCloseRow[]).map(toCashClose),
    deletions: ((deletions.data ?? []) as OrderDeletionRow[]).map(toOrderDeletion),
    media: { configured: isR2Configured(), publicBase: r2PublicBase() },
  };
}

/* --------------------------- Histórico de ventas ----------------------------- */

/* ============================================================================
 * El histórico no cabe en `loadAppState`: son todas las ventas desde que abrió
 * la cafetería, y la ventana de días existe justamente para no cargarlas. Vive
 * aquí como consulta aparte, y la suma la hace Postgres (`sales_history`): al
 * navegador sólo llegan los periodos ya totalizados y una página de tickets.
 * ========================================================================== */

const STATUS_IDS: OrderStatus[] = [
  "nuevo",
  "preparando",
  "listo",
  "entregado",
  "cancelado",
];
const PAYMENT_IDS: PaymentMethod[] = ["efectivo", "tarjeta", "mercadopago", "mixto"];

/*
 * El resultado llega como un único `jsonb`, así que no hay tipos de fila que
 * lo respalden: se valida campo por campo igual que `parseModifiers`.
 */
function jsonObject(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === "object" && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
}

function jsonArray(raw: unknown): unknown[] {
  return Array.isArray(raw) ? raw : [];
}

function jsonInt(raw: unknown): number {
  return Math.round(num(raw));
}

function jsonText(raw: unknown): string | null {
  return typeof raw === "string" && raw.trim() !== "" ? raw : null;
}

function jsonOneOf<T extends string>(raw: unknown, allowed: T[], fallback: T): T {
  return typeof raw === "string" && (allowed as string[]).includes(raw)
    ? (raw as T)
    : fallback;
}

function toSalesTotals(raw: unknown): SalesTotals {
  const row = jsonObject(raw);
  return {
    tickets: jsonInt(row.tickets),
    cancelados: jsonInt(row.cancelados),
    units: jsonInt(row.units),
    subtotal: num(row.subtotal),
    discount: num(row.discount),
    tip: num(row.tip),
    total: num(row.total),
    byPayment: {
      efectivo: num(row.efectivo),
      tarjeta: num(row.tarjeta),
      mercadopago: num(row.mercadopago),
      // Un ticket mixto ya está repartido entre efectivo y tarjeta.
      mixto: 0,
    },
  };
}

function toSalesPeriod(raw: unknown): SalesPeriod {
  const row = jsonObject(raw);
  const key = jsonText(row.key) ?? "";
  return {
    ...toSalesTotals(row),
    key,
    end: jsonText(row.end) ?? key,
  };
}

function toHistoryLine(raw: unknown): SalesHistoryLine {
  const row = jsonObject(raw);
  return {
    name: jsonText(row.name) ?? "Producto",
    emoji: jsonText(row.emoji) ?? "🍵",
    qty: jsonInt(row.qty),
    amount: num(row.amount),
  };
}

function toHistoryOrder(raw: unknown): SalesHistoryOrder {
  const row = jsonObject(raw);
  return {
    id: jsonText(row.id) ?? "",
    folio: jsonInt(row.folio),
    createdAt: jsonText(row.createdAt) ?? new Date(0).toISOString(),
    status: jsonOneOf(row.status, STATUS_IDS, "entregado"),
    payment: jsonOneOf(row.payment, PAYMENT_IDS, "efectivo"),
    serviceMode: jsonOneOf<ServiceMode>(row.serviceMode, ["aqui", "aqui_plastico", "llevar"], "llevar"),
    subtotal: num(row.subtotal),
    discountPct: num(row.discountPct),
    discountLabel: jsonText(row.discountLabel) ?? undefined,
    tip: num(row.tip),
    total: num(row.total),
    cardAmount: row.cardAmount === null || row.cardAmount === undefined ? undefined : num(row.cardAmount),
    units: jsonInt(row.units),
    customerName: jsonText(row.customerName) ?? undefined,
    createdByName: jsonText(row.createdByName) ?? undefined,
    items: jsonArray(row.items).map(toHistoryLine),
  };
}

function toHistoryProduct(raw: unknown): SalesHistoryProduct {
  const row = jsonObject(raw);
  return {
    productId: jsonText(row.productId),
    name: jsonText(row.name) ?? "Producto",
    emoji: jsonText(row.emoji) ?? "🍵",
    qty: jsonInt(row.qty),
    revenue: num(row.revenue),
  };
}

export async function loadSalesHistory(
  filters: SalesHistoryFilters,
): Promise<SalesHistory> {
  const { data, error } = await db().rpc("sales_history", {
    p_from: filters.from ?? null,
    p_to: filters.to ?? null,
    p_bucket: filters.bucket ?? "dia",
    p_payment: filters.payment ?? null,
    p_include_cancelled: filters.includeCancelled ?? false,
    p_limit: filters.limit ?? HISTORY_PAGE_SIZE,
    p_offset: filters.offset ?? 0,
  });

  if (error) {
    /*
     * La función llegó en una migración aparte, así que puede faltar en una
     * instalación que todavía no la aplicó. Se exige que el error diga que no
     * existe, para no confundir un fallo cualquiera con una actualización
     * pendiente.
     *
     * Lo que ve quien atiende la barra es una frase sin tecnicismos: el nombre
     * del archivo y el panel donde se pega no le sirven de nada y sólo asustan.
     * El detalle va a la consola del servidor, que es donde lo busca quien sí
     * puede arreglarlo.
     */
    const missing =
      error.code === "PGRST202" ||
      (error.message.includes("sales_history") &&
        /does not exist|no existe|could not find/i.test(error.message));
    if (missing) {
      console.error(
        "Falta aplicar la migración supabase/migrations/20260824000011_historico_ventas.sql (función sales_history).",
        error.message,
      );
      throw new Error(
        "El histórico de ventas todavía no está disponible: falta una actualización de la base de datos. Pídesela a quien instaló la aplicación.",
      );
    }
    throw new Error(`No se pudo leer el histórico: ${error.message}`);
  }

  const row = jsonObject(data);
  return {
    tz: jsonText(row.tz) ?? "UTC",
    bucket: jsonOneOf(row.bucket, HISTORY_BUCKET_IDS, "dia"),
    from: jsonText(row.from),
    to: jsonText(row.to),
    firstSaleDay: jsonText(row.firstSaleDay),
    lastSaleDay: jsonText(row.lastSaleDay),
    totals: toSalesTotals(row.totals),
    periods: jsonArray(row.buckets).map(toSalesPeriod),
    orders: jsonArray(row.orders).map(toHistoryOrder),
    orderCount: jsonInt(row.orderCount),
    topProducts: jsonArray(row.topProducts).map(toHistoryProduct),
    limit: jsonInt(row.limit),
    offset: jsonInt(row.offset),
  };
}

/* --------------------------- Clientes frecuentes --------------------------- */

/** Nombre para agrupar: sin acentos, sin mayúsculas y sin espacios de más. */
function nameKey(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Clientes que vuelven, agrupados por el nombre del ticket («¿A nombre de?»)
 * en los últimos `FREQUENT_DAYS` días. Se consulta aparte, como el histórico
 * de ventas: no entra en `loadAppState`. El tope de tickets evita leer de más
 * si un día el negocio crece; con eso cubre de sobra medio año de TOMO.
 */
export async function loadFrequentCustomers(): Promise<FrequentCustomer[]> {
  const since = new Date(Date.now() - FREQUENT_DAYS * 86_400_000).toISOString();
  const { data, error } = await db()
    .from("orders")
    .select("customer_name, total, created_at, status, order_items(name, qty)")
    .not("customer_name", "is", null)
    .neq("status", "cancelado")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(5000);
  if (error) throw new Error(`No se pudo leer el historial de clientes: ${error.message}`);

  type Row = {
    customer_name: string | null;
    total: number | string;
    created_at: string;
    order_items: { name: string; qty: number }[] | null;
  };
  const groups = new Map<
    string,
    FrequentCustomer & { counts: Map<string, number> }
  >();
  // Las filas vienen de la más reciente a la más vieja: la primera de cada
  // nombre es la última visita.
  for (const row of (data ?? []) as unknown as Row[]) {
    const raw = (row.customer_name ?? "").trim();
    const key = nameKey(raw);
    if (!key) continue;
    const items = (row.order_items ?? []).map((i) => ({ name: i.name, qty: Number(i.qty) || 0 }));
    let g = groups.get(key);
    if (!g) {
      g = {
        name: raw,
        visits: 0,
        spent: 0,
        lastVisit: row.created_at,
        favorites: [],
        lastOrder: items,
        counts: new Map(),
      };
      groups.set(key, g);
    }
    g.visits += 1;
    g.spent += num(row.total);
    for (const it of items) g.counts.set(it.name, (g.counts.get(it.name) ?? 0) + it.qty);
  }

  return [...groups.values()]
    .map(({ counts, ...g }) => ({
      ...g,
      spent: Math.round(g.spent * 100) / 100,
      favorites: [...counts.entries()]
        .map(([name, qty]) => ({ name, qty }))
        .sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name, "es"))
        .slice(0, 3),
    }))
    .sort((a, b) => b.visits - a.visits || b.lastVisit.localeCompare(a.lastVisit));
}
