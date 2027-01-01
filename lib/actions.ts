"use server";

import {
  ValidationError,
  oneOf,
  optDayKey,
  optText,
  query,
  readState,
  reqId,
  reqNumber,
  reqText,
  run,
  type ActionResult,
  type QueryResult,
} from "./action-utils";
import { requireAdmin, requireStaff } from "./auth";
import { loadFrequentCustomers, loadSalesHistory, loadSettingsRow } from "./data";
import { dayKey } from "./format";
import { CARD_TOKEN_RE, realName, unnamed } from "./card-token";
import { pullCards, refreshCard, withReward } from "./stamps";
import { db, num } from "./supabase";
import type { MovementReasonDb } from "./database.types";
import {
  EXTRA_MAX_UNITS,
  HISTORY_BUCKET_IDS,
  HISTORY_EXPORT_MAX,
  HISTORY_PAGE_SIZE,
  ORDER_FLOW,
  type CheckoutPayload,
  type OrderStatus,
  type PaymentMethod,
  type SalesHistory,
  type FrequentCustomer,
  type SalesHistoryFilters,
  type ServiceMode,
  PROJECTION_DAYS,
  INGREDIENT_KINDS,
  INGREDIENT_SECTIONS,
  type IngredientKind,
  type IngredientMovement,
  type IngredientSection,
} from "./types";

const INGREDIENT_SECTION_IDS = INGREDIENT_SECTIONS.map((s) => s.id) as readonly IngredientSection[];
const INGREDIENT_KIND_IDS = Object.keys(INGREDIENT_KINDS) as IngredientKind[];

/* ============================================================================
 * Acciones de operación diaria: cobrar, mover comandas, inventario, clientes y
 * corte de caja.
 *
 * Todas empiezan autorizando (`requireStaff` o `requireAdmin`) y validando la
 * entrada. Los precios NUNCA se toman de lo que manda el navegador: la función
 * `create_order` de Postgres los relee de la base.
 * ========================================================================== */

/* ---------------------------------- Estado ---------------------------------- */

export async function refreshState(): Promise<ActionResult<undefined>> {
  return readState(requireStaff);
}

/* -------------------------------- Punto de venta ----------------------------- */

const PAYMENTS: PaymentMethod[] = ["efectivo", "tarjeta", "mercadopago", "mixto"];
const SERVICE_MODES: ServiceMode[] = ["aqui", "aqui_plastico", "llevar"];
const TEMPERATURES = ["caliente", "frio"] as const;
const SWEETNESS = [0, 25, 50, 75, 100];
/** Tope de extras por bebida, contando cada unidad repetida. */
const LINE_EXTRAS_MAX = 60;

/** Valida los renglones de un cobro: sólo ids, cantidades y elecciones. */
function parseLines(raw: CheckoutPayload["lines"]) {
  return raw.map((line) => {
    const sweetness = line.modifiers?.sweetness;
    if (sweetness !== undefined && !SWEETNESS.includes(sweetness)) {
      throw new ValidationError("El nivel de dulzor no es válido.");
    }
    // Se rechaza en vez de recortar: recortar cobraría menos de lo que la
    // pantalla acaba de enseñar.
    const extraIds = (line.modifiers?.extraIds ?? []).map((id) =>
      reqId(id, "El extra"),
    );
    if (extraIds.length > LINE_EXTRAS_MAX) {
      throw new ValidationError("Demasiados extras en una sola bebida.");
    }
    const units = new Map<string, number>();
    for (const id of extraIds) units.set(id, (units.get(id) ?? 0) + 1);
    if ([...units.values()].some((n) => n > EXTRA_MAX_UNITS)) {
      throw new ValidationError(
        `De un mismo extra se pueden poner hasta ${EXTRA_MAX_UNITS} por bebida.`,
      );
    }
    return {
      productId: reqId(line.productId, "El producto"),
      qty: reqNumber(line.qty, "La cantidad", { min: 1, max: 99 }),
      milkId: line.modifiers?.milkId
        ? reqId(line.modifiers.milkId, "La leche")
        : null,
      sweetness: sweetness ?? null,
      temperature: line.modifiers?.temperature
        ? oneOf(line.modifiers.temperature, TEMPERATURES, "La temperatura")
        : null,
      extraIds,
      notes: optText(line.modifiers?.notes, 200),
    };
  });
}

export async function checkout(
  payload: CheckoutPayload,
): Promise<ActionResult<{ orderId: string; folio: number }>> {
  return run(requireStaff, async (staff) => {
    if (!payload?.lines?.length) {
      throw new ValidationError("El ticket está vacío.");
    }
    if (payload.lines.length > 60) {
      throw new ValidationError("Demasiados renglones en un solo ticket.");
    }

    const lines = parseLines(payload.lines);

    const supabase = db();
    const order = {
      lines,
      discountPct: reqNumber(payload.discountPct ?? 0, "El descuento", {
        min: 0,
        max: 100,
      }),
      discountLabel: optText(payload.discountLabel, 80),
      payment: oneOf(payload.payment, PAYMENTS, "El método de pago"),
      serviceMode: oneOf(
        payload.serviceMode ?? "llevar",
        SERVICE_MODES,
        "El modo de servicio",
      ),
      // El tope real (no mayor que el consumo) lo aplica `create_order`,
      // que es quien conoce los precios de verdad.
      tip: reqNumber(payload.tip ?? 0, "La propina", { min: 0 }),
      customerId: payload.customerId
        ? reqId(payload.customerId, "El cliente")
        : null,
      cashReceived:
        payload.cashReceived === undefined || payload.cashReceived === null
          ? null
          : reqNumber(payload.cashReceived, "El efectivo recibido"),
      // Sólo en pago dividido. Que sea mayor a cero y menor que el total lo
      // valida `create_order`, que es quien conoce el total de verdad.
      cardAmount:
        payload.payment === "mixto"
          ? reqNumber(payload.cardAmount, "La parte con tarjeta", { min: 0.01 })
          : null,
    };
    if (payload.redeem && !order.customerId) throw new ValidationError("Elige al cliente del premio.");
    if (payload.redeem && lines.length !== 1) {
      throw new ValidationError("El premio es un solo producto: cóbralo en un ticket aparte.");
    }
    const { data, error } = payload.redeem
      ? await withReward(order.customerId!, lines[0]!.productId, async (goal) =>
          supabase.rpc("redeem_stamp_reward", {
            payload: order,
            p_goal: goal,
            p_staff_id: staff.id,
          }),
        )
      : await supabase.rpc("create_order", { payload: order, p_staff_id: staff.id });

    if (error) throw new Error(error.message);

    const orderId = data as unknown as string;

    /*
     * Nombre para llamar al cliente en barra. Se guarda en `customer_name`,
     * el mismo campo que ya pinta la comanda, sólo si el ticket no quedó
     * ligado a un cliente de lealtad (ese nombre manda). Es un dato de
     * cortesía: si fallara, la venta ya quedó bien hecha y no se revierte.
     */
    const pickupName = optText(payload.pickupName, 40);
    if (pickupName) {
      await supabase
        .from("orders")
        .update({ customer_name: pickupName })
        .eq("id", orderId)
        .is("customer_id", null);
    }

    const created = await supabase
      .from("orders")
      .select("folio")
      .eq("id", orderId)
      .single();

    return { orderId, folio: created.data?.folio ?? 0 };
  });
}

/* ---------------------------------- Comandas -------------------------------- */

export async function moveOrder(
  orderId: string,
  direction: 1 | -1,
): Promise<ActionResult<OrderStatus>> {
  return run(requireStaff, async () => {
    const id = reqId(orderId, "El ticket");
    const supabase = db();

    const current = await supabase
      .from("orders")
      .select("status")
      .eq("id", id)
      .single();

    if (current.error || !current.data) {
      throw new Error("El ticket no existe.");
    }
    if (current.data.status === "cancelado") {
      throw new ValidationError("Un ticket cancelado ya no se mueve.");
    }

    // Un ticket viejo «en preparación» o «listo» cuenta como «por hacer».
    const status =
      current.data.status === "preparando" || current.data.status === "listo"
        ? "nuevo"
        : current.data.status;
    const index = ORDER_FLOW.indexOf(status);
    const next =
      ORDER_FLOW[
        Math.min(Math.max(index + (direction === -1 ? -1 : 1), 0), ORDER_FLOW.length - 1)
      ];

    const { error } = await supabase
      .from("orders")
      .update({
        status: next,
        delivered_at: next === "entregado" ? new Date().toISOString() : null,
      })
      .eq("id", id);

    if (error) throw new Error(error.message);
    return next;
  });
}

/**
 * Insumos del ticket que se contaron o ajustaron DESPUÉS de venderlo.
 *
 * Cancelar regresa lo que el ticket descontó. Si en medio hubo un conteo
 * físico, ese conteo ya reflejaba la venta y lo regresado queda de más. No se
 * corrige solo a propósito: cuando el ticket se vuelve a cobrar (pasó con el
 * #864 y el #869), el cobro nuevo descuenta otra vez y las cuentas cuadran.
 * Solo quien está en la barra sabe cuál de los dos casos es, así que se avisa.
 * Es un aviso: si la consulta falla, no estorba a la cancelación.
 */
async function recountedSince(orderId: string): Promise<string[]> {
  const supabase = db();
  const sold = await supabase
    .from("inventory_movements")
    .select("ingredient_id, delta, created_at")
    .eq("order_id", orderId);
  if (sold.error || !sold.data?.length) return [];

  const net = new Map<string, { qty: number; at: string }>();
  for (const m of sold.data) {
    const prev = net.get(m.ingredient_id);
    net.set(m.ingredient_id, {
      qty: (prev?.qty ?? 0) + num(m.delta),
      at: prev && prev.at < m.created_at ? prev.at : m.created_at,
    });
  }
  const pending = [...net.entries()].filter(([, v]) => v.qty < 0);
  if (!pending.length) return [];

  const counts = await supabase
    .from("inventory_movements")
    .select("ingredient_id, created_at, ingredients(name)")
    .eq("reason", "ajuste")
    .in("ingredient_id", pending.map(([id]) => id))
    .gt("created_at", pending.map(([, v]) => v.at).sort()[0]!);
  if (counts.error) return [];

  const names = new Set<string>();
  for (const c of (counts.data ?? []) as unknown as {
    ingredient_id: string;
    created_at: string;
    ingredients: { name: string } | null;
  }[]) {
    const sale = net.get(c.ingredient_id);
    if (sale && c.created_at > sale.at && c.ingredients) names.add(c.ingredients.name);
  }
  return [...names];
}

/** Anula un ticket: devuelve insumos y retira los puntos otorgados. */
export async function cancelOrder(
  orderId: string,
): Promise<ActionResult<{ recounted: string[] }>> {
  return run(requireAdmin, async (staff) => {
    const recounted = await recountedSince(reqId(orderId, "El ticket"));
    const { error } = await db().rpc("cancel_order", {
      p_order_id: reqId(orderId, "El ticket"),
      p_staff_id: staff.id,
    });
    if (error) throw new Error(error.message);
    return { recounted };
  });
}

/**
 * Borra un ticket de la base, devolviendo insumos y puntos antes.
 *
 * No es lo mismo que anular. `cancelOrder` conserva el ticket porque la venta
 * ocurrió y el histórico debe poder explicarla; esto lo elimina, y existe para
 * limpiar datos de prueba. Borrar la venta es lo que después deja borrar el
 * producto que se vendió, y luego el insumo de su receta.
 *
 * Sólo administradores: es la única operación del sistema que destruye
 * histórico sin dejar rastro.
 */
export async function deleteOrder(
  orderId: string,
): Promise<ActionResult<{ folio: number; recounted: string[] }>> {
  return run(requireAdmin, async (staff) => {
    // Antes de borrar: el borrado se lleva los movimientos del ticket.
    const recounted = await recountedSince(reqId(orderId, "El ticket"));
    const { data, error } = await db().rpc("delete_order", {
      p_order_id: reqId(orderId, "El ticket"),
      p_staff_id: staff.id,
    });
    if (error) throw new Error(error.message);
    return { folio: (data as unknown as number) ?? 0, recounted };
  });
}

/**
 * Quita un producto de un ticket ya cobrado, devolviendo sus insumos y
 * rehaciendo las cuentas del ticket (subtotal, total y puntos).
 *
 * Como `deleteOrder`, existe para limpiar capturas de prueba, y por eso es sólo
 * para administradores. No se permite si el renglón es el único del ticket: un
 * ticket vacío no significa nada, y para eso está `deleteOrder`.
 */
export async function deleteOrderItem(
  itemId: string,
): Promise<ActionResult<undefined>> {
  return run(requireAdmin, async (staff) => {
    const { error } = await db().rpc("delete_order_item", {
      p_item_id: reqId(itemId, "El renglón"),
      p_staff_id: staff.id,
    });
    if (error) throw new Error(error.message);
    return undefined;
  });
}

/**
 * Agrega productos a un ticket del día. Igual que en el cobro, llegan sólo ids
 * y cantidades: el precio lo pone `add_order_lines`.
 */
export async function addOrderLines(
  orderId: string,
  lines: CheckoutPayload["lines"],
): Promise<ActionResult<undefined>> {
  return run(requireAdmin, async (staff) => {
    if (!lines?.length) throw new ValidationError("Elige qué producto agregar.");
    if (lines.length > 30) throw new ValidationError("Demasiados renglones a la vez.");
    const { error } = await db().rpc("add_order_lines", {
      p_order_id: reqId(orderId, "El ticket"),
      p_lines: parseLines(lines),
      p_staff_id: staff.id,
    });
    if (error) throw new Error(error.message);
    return undefined;
  });
}

/** Cambia cuántas piezas lleva un renglón; inventario y cuentas se rehacen en SQL. */
export async function setOrderItemQty(
  itemId: string,
  qty: number,
): Promise<ActionResult<undefined>> {
  return run(requireAdmin, async (staff) => {
    const { error } = await db().rpc("set_order_item_qty", {
      p_item_id: reqId(itemId, "El renglón"),
      p_qty: Math.round(reqNumber(qty, "La cantidad", { min: 1, max: 99 })),
      p_staff_id: staff.id,
    });
    if (error) throw new Error(error.message);
    return undefined;
  });
}

/* --------------------------------- Inventario -------------------------------- */

const MOVEMENT_REASONS: MovementReasonDb[] = [
  "ajuste",
  "entrada",
  "merma",
];

export async function adjustStock(
  ingredientId: string,
  delta: number,
  reason: MovementReasonDb = "ajuste",
  note?: string,
): Promise<ActionResult<number>> {
  return run(requireStaff, async (staff) => {
    const value = reqNumber(delta, "El ajuste", {
      min: -1_000_000,
      max: 1_000_000,
    });
    if (value === 0) throw new ValidationError("El ajuste no puede ser cero.");

    const { data, error } = await db().rpc("adjust_stock", {
      p_ingredient_id: reqId(ingredientId, "El insumo"),
      p_delta: value,
      p_reason: oneOf(reason, MOVEMENT_REASONS, "El motivo"),
      p_staff_id: staff.id,
      p_note: optText(note, 200),
    });

    if (error) throw new Error(error.message);
    return num(data);
  });
}

/**
 * Entrada de mercancía: suma una cantidad escrita a mano.
 *
 * El cliente pidió esto expresamente: cuando llegan 200 vasos no tiene sentido
 * picarle 200 veces al botón de +.
 */
export async function receiveStock(
  ingredientId: string,
  amount: number,
  note?: string,
): Promise<ActionResult<number>> {
  return run(requireStaff, async (staff) => {
    const value = reqNumber(amount, "La cantidad recibida", {
      min: 0.001,
      max: 1_000_000,
    });

    const { data, error } = await db().rpc("adjust_stock", {
      p_ingredient_id: reqId(ingredientId, "El insumo"),
      p_delta: value,
      p_reason: "entrada",
      p_staff_id: staff.id,
      p_note: optText(note, 200) ?? "Entrada de mercancía",
    });

    if (error) throw new Error(error.message);
    return num(data);
  });
}

/** Fija el stock a una cantidad contada, registrando la diferencia. */
export async function setStock(
  ingredientId: string,
  counted: number,
  note?: string,
): Promise<ActionResult<number>> {
  return run(requireStaff, async (staff) => {
    const id = reqId(ingredientId, "El insumo");
    const target = reqNumber(counted, "La cantidad contada", { min: 0 });

    const supabase = db();
    const current = await supabase
      .from("ingredients")
      .select("stock")
      .eq("id", id)
      .single();

    if (current.error || !current.data) throw new Error("El insumo no existe.");

    // Contarlo es justo lo que pedía la marca «Revisar».
    await supabase.from("ingredients").update({ review_note: null }).eq("id", id).not("review_note", "is", null);

    const delta = Math.round((target - num(current.data.stock)) * 1000) / 1000;
    if (delta === 0) return target;

    const { data, error } = await supabase.rpc("adjust_stock", {
      p_ingredient_id: id,
      p_delta: delta,
      p_reason: "ajuste",
      p_staff_id: staff.id,
      p_note: optText(note, 200) ?? "Conteo físico",
    });

    if (error) throw new Error(error.message);
    return num(data);
  });
}

export interface IngredientInput {
  id?: string;
  name: string;
  unit: "g" | "ml" | "pza";
  /** Umbral de alerta, en la unidad del insumo */
  min: number;
  weeklyUse: number;
  /** Vasos, tapas y demás desechables: solo se gastan en pedidos para llevar */
  isPackaging: boolean;
  /** Nivel objetivo de resurtido; deja leer el umbral como porcentaje */
  parLevel?: number | null;
  /** Sólo al crear: existencia inicial */
  stock?: number;
  /** Costo por unidad capturado a mano (por g, ml o pza). Las compras lo recalculan. */
  unitCost?: number | null;
  section?: IngredientSection;
  kind?: IngredientKind;
  supplier?: string | null;
  /** Peso del envase vacío, en la unidad del insumo. */
  containerWeight?: number;
  /** Empaque que sólo va para llevar (tapas). */
  toGoOnly?: boolean;
  /** Sólo en piezas: cuánto trae cada una (ml o g). null = no aplica. */
  pieceSize?: number | null;
  pieceUnit?: "ml" | "g" | null;
  /** Días que dura en buen estado una vez hecho. null = no aplica. */
  shelfDays?: number | null;
}

export async function saveIngredient(
  input: IngredientInput,
): Promise<ActionResult<string>> {
  return run(requireAdmin, async (staff) => {
    const supabase = db();
    const patch = {
      name: reqText(input.name, "El nombre del insumo", 120),
      unit: oneOf(input.unit, ["g", "ml", "pza"] as const, "La unidad"),
      min_stock: reqNumber(input.min, "El umbral de alerta", { min: 0 }),
      weekly_use: reqNumber(input.weeklyUse ?? 0, "El uso semanal", { min: 0 }),
      is_packaging: !!input.isPackaging,
      section: oneOf(input.section ?? "materia_prima", INGREDIENT_SECTION_IDS, "La sección"),
      kind: oneOf(input.kind ?? "insumo", INGREDIENT_KIND_IDS, "La categoría"),
      supplier: optText(input.supplier, 80),
      container_weight: reqNumber(input.containerWeight ?? 0, "El peso del envase", { min: 0, max: 100_000 }),
      // Sólo tiene sentido en empaque; fuera de él se guarda apagado.
      to_go_only: !!input.isPackaging && !!input.toGoOnly,
      // Contenido por pieza: sólo en insumos por pieza (lo exige también la base).
      ...(input.unit === "pza" && input.pieceSize
        ? {
            piece_size: reqNumber(input.pieceSize, "El contenido de cada pieza", { min: 0.001, max: 100_000 }),
            piece_unit: oneOf(input.pieceUnit ?? "ml", ["ml", "g"] as const, "La unidad del contenido"),
          }
        : { piece_size: null, piece_unit: null }),
      shelf_days: input.shelfDays
        ? Math.round(reqNumber(input.shelfDays, "Cuánto dura", { min: 1, max: 730 }))
        : null,
      par_level:
        input.parLevel === null || input.parLevel === undefined
          ? null
          : reqNumber(input.parLevel, "El nivel objetivo", { min: 0 }),
      ...(input.unitCost === null || input.unitCost === undefined
        ? {}
        : { unit_cost: reqNumber(input.unitCost, "El costo por unidad", { min: 0, max: 100_000 }) }),
    };

    if (input.id) {
      const id = reqId(input.id, "El insumo");
      const { error } = await supabase
        .from("ingredients")
        .update(patch)
        .eq("id", id);
      if (error) throw new Error(error.message);
      return id;
    }

    const stock = reqNumber(input.stock ?? 0, "La existencia inicial", { min: 0 });
    const { data, error } = await supabase
      .from("ingredients")
      .insert({ ...patch, stock })
      .select("id")
      .single();

    if (error) throw new Error(error.message);

    if (stock > 0 && data) {
      await supabase.from("inventory_movements").insert({
        ingredient_id: data.id,
        delta: stock,
        stock_after: stock,
        reason: "entrada",
        staff_id: staff.id,
        note: "Existencia inicial",
      });
    }
    return data!.id;
  });
}

export async function deleteIngredient(
  ingredientId: string,
): Promise<ActionResult<undefined>> {
  return run(requireAdmin, async () => {
    const id = reqId(ingredientId, "El insumo");
    const supabase = db();

    // Si alguna receta lo usa, se archiva en lugar de borrarse: borrar en
    // cascada dejaría productos sin receta sin avisar a nadie.
    const [inProducts, inExtras] = await Promise.all([
      supabase
        .from("product_recipe_items")
        .select("id", { count: "exact", head: true })
        .eq("ingredient_id", id),
      supabase
        .from("extra_recipe_items")
        .select("id", { count: "exact", head: true })
        .eq("ingredient_id", id),
    ]);

    const used = (inProducts.count ?? 0) + (inExtras.count ?? 0);
    if (used > 0) {
      throw new ValidationError(
        `Este insumo se usa en ${used} receta${used === 1 ? "" : "s"}. Quítalo de ahí antes de eliminarlo.`,
      );
    }

    const { error } = await supabase.from("ingredients").delete().eq("id", id);
    if (error) throw new Error(error.message);
    return undefined;
  });
}

/* ---------------------------------- Clientes -------------------------------- */

/*
 * El módulo de Clientes es sólo para administradores, así que estas acciones
 * exigen lo mismo. Al cobrar sí se puede elegir a un cliente y sumar puntos:
 * eso ocurre dentro de `create_order`, que un empleado sí puede ejecutar.
 */

export interface CustomerInput {
  id?: string;
  name: string;
  phone?: string;
  email?: string;
  notes?: string;
}

export async function saveCustomer(
  input: CustomerInput,
): Promise<ActionResult<string>> {
  return run(requireAdmin, async () => {
    const email = optText(input.email, 160);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      throw new ValidationError("El correo no tiene un formato válido.");
    }

    const patch = {
      name: reqText(input.name, "El nombre", 120),
      phone: optText(input.phone, 40),
      email,
      notes: optText(input.notes, 500),
    };

    const supabase = db();
    if (input.id) {
      const id = reqId(input.id, "El cliente");
      const { error } = await supabase.from("customers").update(patch).eq("id", id);
      if (error) throw new Error(translateCustomerError(error.message));
      return id;
    }

    const { data, error } = await supabase
      .from("customers")
      .insert(patch)
      .select("id")
      .single();
    if (error) throw new Error(translateCustomerError(error.message));
    return data!.id;
  });
}

/**
 * Alta rápida desde la caja. Existe aparte de `saveCustomer` (que es de
 * administradores y sirve para editar) porque en mostrador cobra también la
 * cuenta de empleado: aquí solo se crea, con nombre y teléfono, nunca se
 * edita ni se borra. El teléfono es obligatorio porque es por donde se le
 * manda la tarjeta y porque evita registrar dos veces a la misma persona.
 */
export async function registerCustomerAtCheckout(input: {
  name: string;
  phone: string;
}): Promise<ActionResult<{ id: string; cardToken: string }>> {
  return run(requireStaff, async () => {
    const name = reqText(input.name, "El nombre", 120);
    const phone = reqText(input.phone, "El teléfono", 40);
    if (phone.replace(/\D/g, "").length < 10) {
      throw new ValidationError("El teléfono debe tener al menos 10 dígitos.");
    }
    const { data, error } = await db()
      .from("customers")
      .insert({ name, phone })
      .select("id, card_token")
      .single();
    if (error) throw new Error(translateCustomerError(error.message));
    return { id: data!.id, cardToken: data!.card_token };
  });
}

function translateCustomerError(message: string): string {
  if (message.includes("customers_phone_key")) {
    return "Ya hay un cliente registrado con ese teléfono.";
  }
  return message;
}

/** Baja lógica: el histórico de ventas del cliente se conserva. */
export async function archiveCustomer(
  customerId: string,
): Promise<ActionResult<undefined>> {
  return run(requireAdmin, async () => {
    const { error } = await db()
      .from("customers")
      .update({ active: false })
      .eq("id", reqId(customerId, "El cliente"));
    if (error) throw new Error(error.message);
    return undefined;
  });
}

/** Un sello de regalo, fuera de una compra. Queda registrado quién lo dio. */
export async function addStamp(customerId: string): Promise<ActionResult<undefined>> {
  return run(requireAdmin, async (staff) => {
    const { error } = await db().from("stamp_moves").insert({
      customer_id: reqId(customerId, "El cliente"),
      delta: 1,
      reason: "Cortesía",
      staff_id: staff.id,
    });
    if (error) throw new Error(error.message);
    return undefined;
  });
}

/**
 * Quita un sello dado por error. Queda registrado quién lo quitó.
 *
 * shortcut: dos administradores a la vez sobre el último sello podrían quitarlo
 * dos veces; si llega a pasar, mover la revisión a una función de Postgres.
 */
export async function removeStamp(customerId: string): Promise<ActionResult<undefined>> {
  return run(requireAdmin, async (staff) => {
    const id = reqId(customerId, "El cliente");
    const { data, error: readError } = await db()
      .from("customer_stamps")
      .select("stamps")
      .eq("customer_id", id)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!data?.stamps) throw new ValidationError("El cliente no tiene sellos que quitar.");
    const { error } = await db().from("stamp_moves").insert({
      customer_id: id,
      delta: -1,
      reason: "Corrección",
      staff_id: staff.id,
    });
    if (error) throw new Error(error.message);
    return undefined;
  });
}

/**
 * Registra la tarjeta que el cliente agregó por su cuenta.
 *
 * Quien escanea el código del mostrador se lleva la tarjeta sin dar datos y sin
 * escribir en la base: si cada escaneo creara un cliente, cualquiera podría
 * llenarla desde la calle. El cliente nace aquí, cuando el personal escanea su
 * tarjeta por primera vez.
 */
export async function claimCard(
  token: string,
  name?: string,
): Promise<ActionResult<{ id: string; name: string } | { needsName: true }>> {
  return run(requireStaff, async () => {
    if (!CARD_TOKEN_RE.test(token)) throw new ValidationError("La tarjeta no es válida.");
    const known = await refreshCard(token).catch((error) => {
      console.error("Sellos, leer tarjeta:", error);
      return null;
    });
    // Nueva en todas las sucursales: la caja pregunta el nombre y vuelve a llamar.
    if (name === undefined && !known) return { needsName: true as const };
    const supabase = db();
    const { error } = await supabase.from("customers").upsert(
      { name: known ?? optText(name, 120) ?? unnamed(token), card_token: token },
      { onConflict: "card_token", ignoreDuplicates: true },
    );
    if (error) throw new Error(error.message);
    const { data } = await supabase
      .from("customers")
      .select("id, name, active")
      .eq("card_token", token)
      .single();
    if (!data?.active) throw new ValidationError("Esa tarjeta está dada de baja.");
    // Otra vez, ya con el cliente en esta base: trae sus sellos de las demás.
    await refreshCard(token).catch(() => null);
    return { id: data.id, name: realName(data.name) ?? "" };
  });
}

/** Trae los sellos que el cliente juntó en otras sucursales; si no se puede, sigue con los últimos. */
export async function refreshStamps(customerId: string): Promise<ActionResult<undefined>> {
  return run(requireStaff, async () => {
    const { data } = await db()
      .from("customers")
      .select("card_token")
      .eq("id", reqId(customerId, "El cliente"))
      .maybeSingle();
    if (data) {
      await refreshCard(data.card_token).catch((error) =>
        console.error("Sellos, leer tarjeta:", error),
      );
    }
    return undefined;
  });
}

/** Trae a los clientes de las demás sucursales; si no se puede, deja los que ya están. */
export async function refreshCustomers(): Promise<ActionResult<undefined>> {
  return run(requireAdmin, async () => {
    await pullCards().catch((error) => console.error("Sellos, traer clientes:", error));
    return undefined;
  });
}

/* ----------------------------- Histórico de ventas --------------------------- */

/**
 * Todas las ventas, agrupadas por día, semana, mes o año. No pasa por `run`
 * porque no cambia nada y no necesita devolver el estado entero: es una
 * pregunta al histórico, y se hace muchas veces seguidas mientras alguien
 * mueve los filtros.
 *
 * Es de administración, como el resto de Reportes: son las cifras del negocio.
 */
export async function salesHistory(
  filters: SalesHistoryFilters,
): Promise<QueryResult<SalesHistory>> {
  return query(requireAdmin, async () => {
    const from = optDayKey(filters?.from, "La fecha inicial");
    const to = optDayKey(filters?.to, "La fecha final");
    if (from && to && from > to) {
      throw new ValidationError(
        "La fecha inicial es posterior a la final. Revisa el rango.",
      );
    }

    return loadSalesHistory({
      from,
      to,
      bucket: filters?.bucket
        ? oneOf(filters.bucket, HISTORY_BUCKET_IDS, "El agrupamiento")
        : "dia",
      payment: filters?.payment
        ? oneOf(filters.payment, PAYMENTS, "El método de pago")
        : null,
      includeCancelled: filters?.includeCancelled === true,
      limit: reqNumber(filters?.limit ?? HISTORY_PAGE_SIZE, "El tamaño de página", {
        min: 1,
        max: HISTORY_EXPORT_MAX,
      }),
      offset: reqNumber(filters?.offset ?? 0, "La página", { min: 0 }),
    });
  });
}

/* ------------------------------- Corte de caja ------------------------------- */

export async function closeCash(
  counted: number,
  notes?: string,
): Promise<ActionResult<undefined>> {
  // Cualquier persona activa del equipo cierra la caja: quien hace el último
  // turno suele ser una barista. Reabrir un corte sigue siendo de admin.
  return run(requireStaff, async (staff) => {
    const { error } = await db().rpc("close_cash", {
      p_counted: reqNumber(counted, "El efectivo contado", { min: 0 }),
      p_notes: optText(notes, 400),
      p_staff_id: staff.id,
    });
    if (error) throw new Error(error.message);
    return undefined;
  });
}

/**
 * Registra dinero que salió del cajón (una compra, un pago a proveedor). Lo
 * puede hacer cualquier persona activa, como cerrar el día: es quien está en
 * la barra la que paga. Resta del efectivo esperado del cierre y del turno.
 */
export async function registerExpense(
  amount: number,
  concept: string,
): Promise<ActionResult<undefined>> {
  return run(requireStaff, async (staff) => {
    const { error } = await db().rpc("register_expense", {
      p_amount: reqNumber(amount, "El monto del gasto", { min: 0.01, max: 1_000_000 }),
      p_concept: reqText(concept, "En qué se gastó", 120),
      p_staff_id: staff.id,
    });
    if (error) throw new Error(error.message);
    return undefined;
  });
}

/** Quita un gasto capturado por error, mientras el día no se haya cerrado. */
export async function deleteExpense(id: string): Promise<ActionResult<undefined>> {
  return run(requireStaff, async () => {
    const { error } = await db().rpc("delete_expense", {
      p_id: reqId(id, "El gasto"),
    });
    if (error) throw new Error(error.message);
    return undefined;
  });
}

/**
 * Inicia el día con el fondo de caja contado. Cualquier persona activa del
 * equipo puede abrir (quien llega primero abre la tienda); cerrar sigue siendo
 * de administradores.
 */
export async function openShift(
  openingFloat: number,
  workerName?: string,
): Promise<ActionResult<undefined>> {
  return run(requireStaff, async (staff) => {
    const { error } = await db().rpc("open_shift", {
      p_float: reqNumber(openingFloat, "El fondo de caja", { min: 0, max: 1_000_000 }),
      p_staff_id: staff.id,
      p_worker: optText(workerName, 80) ?? null,
    });
    if (error) throw new Error(error.message);
    return undefined;
  });
}

/**
 * Relevo a mitad del día: cierra el turno abierto con el efectivo contado y
 * abre el de quien entra con ese mismo efectivo de fondo. No es el corte del
 * día; cualquier persona activa del equipo puede entregar la caja.
 */
export async function handoverShift(
  counted: number,
  nextWorker: string,
): Promise<ActionResult<undefined>> {
  return run(requireStaff, async (staff) => {
    const next = optText(nextWorker, 80);
    if (!next) throw new Error("Escribe quién recibe el turno");
    const { error } = await db().rpc("handover_shift", {
      p_counted: reqNumber(counted, "El efectivo contado", { min: 0, max: 1_000_000 }),
      p_staff_id: staff.id,
      p_next_worker: next,
    });
    if (error) throw new Error(error.message);
    return undefined;
  });
}

/** Reabre el turno del día borrando el corte, para poder seguir cobrando. */
export async function reopenCash(): Promise<ActionResult<undefined>> {
  return run(requireAdmin, async () => {
    // El día operativo se calcula con la zona horaria del negocio, la misma que
    // usó `close_cash` al registrar el corte.
    const settings = await loadSettingsRow();
    const today = dayKey(new Date(), settings.timezone);

    const { error } = await db()
      .from("cash_closes")
      .delete()
      .eq("date_key", today);
    if (error) throw new Error(error.message);
    return undefined;
  });
}

/* --------------------------- Productos preparados ---------------------------- */

export interface PreparedItemInput {
  id?: string;
  name: string;
  qty: number;
  unit: "g" | "ml" | "pza";
  producedOn: string;
  expiresOn: string;
  notes?: string;
  /** Sólo al dar de alta: insumos que se gastaron y se descuentan del inventario. */
  inputs?: { ingredientId: string; qty: number }[];
  /**
   * Sólo al dar de alta: insumo de Producción o Repostería al que se suma lo
   * que salió del lote. Vacío = el lote no entra a ningún insumo.
   */
  outputIngredientId?: string | null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function reqDate(value: unknown, label: string): string {
  const text = reqText(value, label, 10);
  if (!DATE_RE.test(text) || Number.isNaN(Date.parse(`${text}T12:00:00Z`))) {
    throw new ValidationError(`${label} no es una fecha válida (AAAA-MM-DD).`);
  }
  return text;
}

/** Alta o edición de un lote elaborado en casa (mermelada, jarabe, pastel…). */
export async function savePreparedItem(
  input: PreparedItemInput,
): Promise<ActionResult<string>> {
  return run(requireAdmin, async (staff) => {
    const producedOn = reqDate(input.producedOn, "La fecha de elaboración");
    const expiresOn = reqDate(input.expiresOn, "La fecha de caducidad");
    if (expiresOn < producedOn) {
      throw new ValidationError(
        "La caducidad no puede ser anterior a la elaboración.",
      );
    }

    const patch = {
      name: reqText(input.name, "El nombre", 120),
      qty: reqNumber(input.qty ?? 0, "La cantidad", { min: 0, max: 100_000 }),
      unit: oneOf(input.unit, ["g", "ml", "pza"] as const, "La unidad"),
      produced_on: producedOn,
      expires_on: expiresOn,
      notes: optText(input.notes, 400),
    };

    const supabase = db();
    if (input.id) {
      const id = reqId(input.id, "El producto preparado");
      // Al mover la caducidad, la alerta atendida vuelve a contar desde cero.
      const { error } = await supabase
        .from("prepared_items")
        .update({ ...patch, acknowledged_at: null, acknowledged_by: null })
        .eq("id", id);
      if (error) throw new Error(error.message);
      return id;
    }

    // Alta: `register_prepared` crea el lote y descuenta sus insumos en la
    // misma transacción.
    const inputs = (input.inputs ?? []).slice(0, 20).map((it) => ({
      ingredientId: reqId(it.ingredientId, "El insumo"),
      qty: reqNumber(it.qty, "La cantidad del insumo", { min: 0, max: 1_000_000 }),
    }));
    const outputIngredientId = input.outputIngredientId
      ? reqId(input.outputIngredientId, "El insumo que produce el lote")
      : null;
    const { data, error } = await supabase.rpc("register_prepared", {
      p_payload: {
        name: patch.name,
        qty: patch.qty,
        unit: patch.unit,
        producedOn: patch.produced_on,
        expiresOn: patch.expires_on,
        notes: patch.notes,
        inputs,
        outputIngredientId,
      },
      p_staff_id: staff.id,
    });
    if (error) throw new Error(error.message);
    return data as string;
  });
}

/**
 * Marca la alerta como atendida. La alerta del último día no desaparece sola:
 * sigue en rojo hasta que alguien la revisa, que fue justo lo que pidió el
 * cliente para no perder de vista un lote a punto de vencer.
 */
export async function acknowledgePreparedItem(
  itemId: string,
): Promise<ActionResult<undefined>> {
  return run(requireAdmin, async (staff) => {
    const { error } = await db()
      .from("prepared_items")
      .update({
        acknowledged_at: new Date().toISOString(),
        acknowledged_by: staff.id,
      })
      .eq("id", reqId(itemId, "El producto preparado"));
    if (error) throw new Error(error.message);
    return undefined;
  });
}

/** Se acabó o se tiró: sale de la lista pero queda el registro. */
export async function discardPreparedItem(
  itemId: string,
): Promise<ActionResult<undefined>> {
  return run(requireAdmin, async () => {
    const { error } = await db()
      .from("prepared_items")
      .update({ discarded_at: new Date().toISOString() })
      .eq("id", reqId(itemId, "El producto preparado"));
    if (error) throw new Error(error.message);
    return undefined;
  });
}

/* ------------------------- Proyección de inventario ------------------------- */

/**
 * Cuánto se gastó de cada insumo en los últimos días (ventas y preparados,
 * menos devoluciones). Es una pregunta: no cambia nada ni rehace el estado.
 */
export async function stockUsage(): Promise<QueryResult<Record<string, number>>> {
  return query(requireStaff, async () => {
    const { data, error } = await db().rpc("stock_usage", { p_days: PROJECTION_DAYS });
    if (error) throw new Error(error.message);
    const out: Record<string, number> = {};
    for (const row of data ?? []) out[row.ingredient_id] = num(row.used);
    return out;
  });
}

/* ------------------------- Compras, conteo e historial ------------------------- */

export interface PurchaseLine {
  ingredientId: string;
  /** Cantidad que llegó, en la unidad del insumo. */
  qty: number;
  /** Lo que se pagó por esa cantidad. Opcional: sin total no cambia el costo. */
  total?: number | null;
}

/**
 * Registra una compra: suma lo que llegó y actualiza el costo por unidad de
 * cada insumo (promedio ponderado) en una sola transacción.
 */
export async function receivePurchase(
  lines: PurchaseLine[],
  supplier?: string,
): Promise<ActionResult<number>> {
  return run(requireStaff, async (staff) => {
    if (!Array.isArray(lines) || !lines.length) {
      throw new ValidationError("Agrega al menos un insumo a la compra.");
    }
    if (lines.length > 60) throw new ValidationError("Demasiados renglones en una compra.");
    const items = lines.map((l) => ({
      ingredientId: reqId(l.ingredientId, "El insumo"),
      qty: reqNumber(l.qty, "La cantidad", { min: 0.001, max: 1_000_000 }),
      total:
        l.total === null || l.total === undefined
          ? null
          : reqNumber(l.total, "El total pagado", { min: 0, max: 10_000_000 }),
    }));
    const { data, error } = await db().rpc("receive_purchase", {
      p_items: items,
      p_supplier: optText(supplier, 80),
      p_staff_id: staff.id,
    });
    if (error) throw new Error(error.message);
    return num(data);
  });
}

export interface CountLine {
  ingredientId: string;
  counted: number;
}

/** Conteo físico de varios insumos a la vez; devuelve cuántos cambiaron. */
export async function countStock(lines: CountLine[]): Promise<ActionResult<number>> {
  return run(requireStaff, async (staff) => {
    if (!Array.isArray(lines) || !lines.length) {
      throw new ValidationError("Escribe al menos un conteo.");
    }
    if (lines.length > 500) throw new ValidationError("Demasiados insumos en un conteo.");
    const counts = lines.map((l) => ({
      ingredientId: reqId(l.ingredientId, "El insumo"),
      counted: reqNumber(l.counted, "El conteo", { min: 0, max: 1_000_000 }),
    }));
    const { data, error } = await db().rpc("count_stock", {
      p_counts: counts,
      p_staff_id: staff.id,
    });
    if (error) throw new Error(error.message);
    return Array.isArray(data) ? data.length : 0;
  });
}

const MOVEMENT_KINDS = ["venta", "ajuste", "entrada", "merma", "cancelacion", "preparado"] as const;

/** Historial de un insumo: una pregunta, no cambia nada. */
export async function ingredientHistory(
  ingredientId: string,
): Promise<QueryResult<IngredientMovement[]>> {
  return query(requireStaff, async () => {
    const { data, error } = await db().rpc("ingredient_movements", {
      p_ingredient_id: reqId(ingredientId, "El insumo"),
      p_limit: 80,
    });
    if (error) throw new Error(error.message);
    return (data ?? []).map((m) => ({
      id: m.id,
      createdAt: m.created_at,
      delta: num(m.delta),
      stockAfter: num(m.stock_after),
      reason: (MOVEMENT_KINDS as readonly string[]).includes(m.reason)
        ? (m.reason as IngredientMovement["reason"])
        : "ajuste",
      note: m.note,
      staffName: m.staff_name,
      folio: m.folio,
      unitCost: m.unit_cost === null ? null : num(m.unit_cost),
      supplier: m.supplier,
    }));
  });
}

/* ---------------------------------------------------------------------------
 * Importar inventario desde Excel
 * ---------------------------------------------------------------------------
 * Lo que la pantalla ya comparó y la persona confirmó. Tres partes, en este
 * orden: datos del insumo (mínimo, proveedor, categoría, sección), insumos
 * nuevos y, al final, las cantidades, que entran con `count_stock` como un
 * conteo físico (movimiento «ajuste», quita la marca «Por verificar»). Nada
 * se borra. Solo administración, porque cambia datos del catálogo.
 */
export interface InventoryImportInput {
  updates: {
    id: string;
    min?: number;
    supplier?: string | null;
    kind?: IngredientKind;
    section?: IngredientSection;
  }[];
  creates: {
    name: string;
    unit: "g" | "ml" | "pza";
    stock: number;
    min: number;
    supplier: string | null;
    kind: IngredientKind;
    section: IngredientSection;
  }[];
  counts: CountLine[];
}

export async function applyInventoryImport(
  input: InventoryImportInput,
): Promise<ActionResult<{ updated: number; created: number; counted: number }>> {
  return run(requireAdmin, async (staff) => {
    const updates = Array.isArray(input?.updates) ? input.updates : [];
    const creates = Array.isArray(input?.creates) ? input.creates : [];
    const counts = Array.isArray(input?.counts) ? input.counts : [];
    if (updates.length + creates.length + counts.length === 0) {
      throw new ValidationError("No hay cambios que aplicar.");
    }
    if (updates.length > 500 || creates.length > 200 || counts.length > 500) {
      throw new ValidationError("El archivo trae demasiados renglones.");
    }
    const supabase = db();

    // Se valida todo antes de escribir nada.
    const patches = updates.map((u) => {
      const patch: {
        min_stock?: number;
        supplier?: string | null;
        kind?: IngredientKind;
        section?: IngredientSection;
      } = {};
      if (u.min !== undefined) patch.min_stock = reqNumber(u.min, "El mínimo", { min: 0, max: 1_000_000 });
      if (u.supplier !== undefined) patch.supplier = optText(u.supplier, 80);
      if (u.kind !== undefined) patch.kind = oneOf(u.kind, INGREDIENT_KIND_IDS, "La categoría");
      if (u.section !== undefined) patch.section = oneOf(u.section, INGREDIENT_SECTION_IDS, "La sección");
      return { id: reqId(u.id, "El insumo"), patch };
    });
    const rows = creates.map((c) => ({
      name: reqText(c.name, "El nombre del insumo", 120),
      unit: oneOf(c.unit, ["g", "ml", "pza"] as const, "La unidad"),
      stock: reqNumber(c.stock, "La existencia", { min: 0, max: 1_000_000 }),
      min_stock: reqNumber(c.min, "El mínimo", { min: 0, max: 1_000_000 }),
      weekly_use: 0,
      supplier: optText(c.supplier, 80),
      kind: oneOf(c.kind, INGREDIENT_KIND_IDS, "La categoría"),
      section: oneOf(c.section, INGREDIENT_SECTION_IDS, "La sección"),
      is_packaging: false,
    }));
    const lines = counts.map((l) => ({
      ingredientId: reqId(l.ingredientId, "El insumo"),
      counted: reqNumber(l.counted, "El conteo", { min: 0, max: 1_000_000 }),
    }));

    let updated = 0;
    for (const { id, patch } of patches) {
      if (!Object.keys(patch).length) continue;
      const { error } = await supabase.from("ingredients").update(patch).eq("id", id);
      if (error) throw new Error(error.message);
      updated++;
    }

    let created = 0;
    for (const row of rows) {
      const { data, error } = await supabase.from("ingredients").insert(row).select("id").single();
      if (error) throw new Error(error.message);
      created++;
      if (row.stock > 0 && data) {
        const { error: mErr } = await supabase.from("inventory_movements").insert({
          ingredient_id: data.id,
          delta: row.stock,
          stock_after: row.stock,
          reason: "entrada",
          staff_id: staff.id,
          note: "Alta desde Excel",
        });
        if (mErr) throw new Error(mErr.message);
      }
    }

    let counted = 0;
    if (lines.length) {
      const { data, error } = await supabase.rpc("count_stock", {
        p_counts: lines,
        p_staff_id: staff.id,
      });
      if (error) throw new Error(error.message);
      counted = Array.isArray(data) ? data.length : 0;
    }

    return { updated, created, counted };
  });
}

/**
 * Clientes que vuelven, agrupados por el nombre del ticket. Es una consulta:
 * no cambia nada, así que va por `query`. La ve todo el equipo, porque sirve
 * en la barra para saber qué pide alguien que viene seguido.
 */
export async function frequentCustomers(): Promise<QueryResult<FrequentCustomer[]>> {
  return query(requireStaff, () => loadFrequentCustomers());
}
