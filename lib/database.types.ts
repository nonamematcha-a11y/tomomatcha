/* ============================================================================
 * Tipos de las tablas de Supabase.
 *
 * Espejo del esquema de `supabase/migrations/`. Se escribe a mano (en lugar de
 * volcar el archivo generado completo) para que el contrato con la base quede
 * legible y revisable en el mismo repositorio.
 *
 * Al cambiar una migración, actualizar también este archivo.
 * ========================================================================== */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type StaffRoleDb = "admin" | "empleado";
export type UnitDb = "g" | "ml" | "pza";
/**
 * La categoría dejó de ser un enum: `categories.id` es un slug de texto que el
 * administrador crea desde Productos (ver `…0010_categorias.sql`).
 */
export type CategoryDb = string;
export type OrderStatusDb =
  | "nuevo"
  | "preparando"
  | "listo"
  | "entregado"
  | "cancelado";
export type PaymentDb = "efectivo" | "tarjeta" | "mercadopago" | "mixto";
export type ServiceModeDb = "aqui" | "aqui_plastico" | "llevar";
export type MovementReasonDb =
  | "venta"
  | "ajuste"
  | "entrada"
  | "merma"
  | "cancelacion"
  | "preparado";

export type StaffRow = {
  id: string;
  clerk_user_id: string;
  email: string | null;
  full_name: string | null;
  image_url: string | null;
  role: StaffRoleDb;
  active: boolean;
  last_seen_at: string | null;
  created_at: string;
  updated_at: string;
}

export type SettingsRow = {
  id: number;
  business_name: string;
  branch_name: string;
  timezone: string;
  currency: string;
  logo_key: string | null;
  cash_float: number;
  points_per_currency: number;
  reward_cost: number;
  flag_inventario: boolean;
  flag_lealtad: boolean;
  flag_resenas_google: boolean;
  flag_mercadopago: boolean;
  google_review_url: string | null;
  google_rating: number | null;
  google_reviews_count: number | null;
  next_folio: number;
  catalog_seeded_at: string | null;
  /** Se valida con `parseCardDesign` (`…0031_diseno_tarjeta.sql`). */
  card_design: Json;
  created_at: string;
  updated_at: string;
}

export type IngredientRow = {
  id: string;
  name: string;
  unit: UnitDb;
  stock: number;
  min_stock: number;
  weekly_use: number;
  active: boolean;
  /** Vasos, tapas, servilletas: solo se gastan en pedidos para llevar */
  is_packaging: boolean;
  /** Nivel objetivo de resurtido; permite fijar el umbral como porcentaje */
  par_level: number | null;
  /** Costo por unidad (g, ml o pza), promedio ponderado de las compras (`…0017`). */
  unit_cost: number;
  /** Bloque y categoría del inventario de TomoMatcha (`…0018`). */
  section: "materia_prima" | "preparaciones" | "postres" | "merch";
  kind: "liquido" | "insumo" | "empaque" | "produccion" | "reposteria" | "venta";
  supplier: string | null;
  /** Lo que decía el Excel cuando la cifra se cargó aproximada; null = contada. */
  review_note: string | null;
  /** Peso del envase vacío en la unidad del insumo (`…0023`). */
  container_weight: number;
  /** Empaque que no va en «Para aquí en plástico», sólo para llevar (`…0023`). */
  to_go_only: boolean;
  /** `…0025`: contenido de cada pieza (sólo insumos en pza); null = no aplica. */
  piece_size: number | null;
  piece_unit: "ml" | "g" | null;
  /** `…0026`: días que dura en buen estado una vez hecho; null = no aplica. */
  shelf_days: number | null;
  created_at: string;
  updated_at: string;
}

export type MilkOptionRow = {
  id: string;
  name: string;
  surcharge: number;
  ingredient_id: string | null;
  available: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export type ExtraRow = {
  id: string;
  name: string;
  price: number;
  available: boolean;
  sort_order: number;
  /** `…0029`: donde la receta pida este insumo, usa `swap_to_ingredient_id`. */
  swap_from_ingredient_id: string | null;
  swap_to_ingredient_id: string | null;
  created_at: string;
  updated_at: string;
}

export type ExtraRecipeItemRow = {
  id: string;
  extra_id: string;
  ingredient_id: string;
  qty: number;
  /** `…0024`: modos en que se descuenta; null = siempre. */
  services: ("aqui" | "llevar" | "aqui_plastico")[] | null;
}

export type CategoryRow = {
  id: string;
  label: string;
  emoji: string;
  sort_order: number;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export type ProductRow = {
  id: string;
  name: string;
  category: CategoryDb;
  price: number;
  description: string;
  emoji: string;
  image_key: string | null;
  active: boolean;
  popular: boolean;
  sort_order: number;
  mod_milk: boolean;
  mod_sweetness: boolean;
  mod_temperature: boolean;
  mod_extras: boolean;
  /** `…0027`: con qué leche y temperatura abre en la caja; null = la regla general. */
  default_milk_id: string | null;
  default_temperature: "frio" | "caliente" | null;
  created_at: string;
  updated_at: string;
}

export type ProductRecipeItemRow = {
  id: string;
  product_id: string;
  ingredient_id: string | null;
  is_milk: boolean;
  qty: number;
  /** `…0019`: «frio» / «caliente» = sólo con esa temperatura; null = siempre. */
  temperature: "frio" | "caliente" | null;
  /** `…0024`: modos en que se descuenta; null = siempre. */
  services: ("aqui" | "llevar" | "aqui_plastico")[] | null;
}

export type CustomerRow = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  notes: string | null;
  points: number;
  visits: number;
  card_token: string;
  /** `…0032`: sellos de las demás sucursales y hasta dónde se publicó. */
  other_stamps: number;
  synced_at: string | null;
  since: string;
  last_visit: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
}

/** `…0030`: canjes (−) y cortesías (+) de la tarjeta de sellos. */
export type StampMoveRow = {
  id: string;
  customer_id: string;
  delta: number;
  reason: string;
  order_id: string | null;
  staff_id: string | null;
  created_at: string;
}

/** `…0030`: iPhone que guardaron una tarjeta. */
export type AppleDeviceRow = {
  device_id: string;
  card_token: string;
  push_token: string;
  created_at: string;
}

/** `…0030`: vista con los sellos ya contados. */
export type CustomerStampsRow = {
  customer_id: string;
  card_token: string;
  name: string;
  active: boolean;
  last_visit: string | null;
  updated_at: string;
  stamps: number;
  /** Sólo lo de esta sucursal; puede ser negativo. */
  net: number;
  /** Cambió y no se ha publicado en el registro común. */
  dirty: boolean;
}

/** `…0032`: lo que lleva cada tarjeta en cada sucursal. */
export type CardStampsRow = {
  card_token: string;
  branch: string;
  stamps: number;
  name: string | null;
  active: boolean;
  hold: number;
  hold_until: string;
  updated_at: string;
}

export type CardTotalsRow = {
  card_token: string;
  name: string | null;
  stamps: number;
  active: boolean;
}

export type OrderRow = {
  id: string;
  folio: number;
  subtotal: number;
  discount_pct: number;
  discount_label: string | null;
  tip: number;
  total: number;
  payment: PaymentDb;
  status: OrderStatusDb;
  service_mode: ServiceModeDb;
  cash_received: number | null;
  /** Parte pagada con tarjeta en un pago «mixto» (`…0021`). */
  card_amount: number | null;
  customer_id: string | null;
  customer_name: string | null;
  points_earned: number | null;
  created_by: string | null;
  created_by_name: string | null;
  created_at: string;
  delivered_at: string | null;
  updated_at: string;
}

export type OrderItemRow = {
  id: string;
  order_id: string;
  product_id: string | null;
  name: string;
  emoji: string;
  image_key: string | null;
  qty: number;
  unit_price: number;
  mods_price: number;
  modifiers: Json;
  line_no: number;
}

export type InventoryMovementRow = {
  id: string;
  ingredient_id: string;
  delta: number;
  stock_after: number;
  reason: MovementReasonDb;
  order_id: string | null;
  staff_id: string | null;
  note: string | null;
  created_at: string;
}

export type LoyaltyTransactionRow = {
  id: string;
  customer_id: string;
  points: number;
  balance_after: number;
  reason: string;
  order_id: string | null;
  staff_id: string | null;
  created_at: string;
}

export type CashCloseRow = {
  id: string;
  date_key: string;
  closed_at: string;
  expected_cash: number;
  expected_card: number;
  counted_cash: number;
  difference: number;
  tips_cash: number;
  tips_total: number;
  orders_count: number;
  notes: string | null;
  closed_by: string | null;
  closed_by_name: string;
  created_at: string;
  /** Gastos en efectivo del día (`…0022`). */
  expenses: number;
}

/** Gasto pagado con efectivo del cajón (`…0022_gastos_efectivo.sql`). */
export type CashExpenseRow = {
  id: string;
  date_key: string;
  amount: number;
  concept: string;
  created_at: string;
  created_by: string | null;
  created_by_name: string;
};

/** Apertura del día con su fondo (`…0014_apertura_turno.sql`). */
export type ShiftOpenRow = {
  id: string;
  date_key: string;
  opened_at: string;
  opening_float: number;
  opened_by: string | null;
  opened_by_name: string;
  worker_name: string;
  closed_at: string | null;
  closed_by_name: string | null;
  counted_drawer: number | null;
  expected_drawer: number | null;
};

/** Copia de un ticket borrado (`…0013_bitacora_borrados.sql`). */
export type OrderDeletionRow = {
  id: string;
  order_id: string;
  folio: number;
  order_created_at: string;
  status: OrderStatusDb;
  payment: PaymentDb;
  total: number;
  snapshot: Json;
  deleted_by: string | null;
  deleted_by_name: string;
  deleted_at: string;
}

export type PreparedItemRow = {
  id: string;
  name: string;
  qty: number;
  unit: UnitDb;
  produced_on: string;
  expires_on: string;
  notes: string | null;
  acknowledged_at: string | null;
  acknowledged_by: string | null;
  discarded_at: string | null;
  /** Insumos que gastó el lote (`…0016`): [{ingredientId, name, unit, qty}]. */
  inputs: Json;
  /** Insumo al que se sumó el lote al registrarlo (`…0020`), si se eligió uno. */
  output_ingredient_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type MediaAssetRow = {
  id: string;
  object_key: string;
  bucket: string;
  purpose: string;
  content_type: string;
  size_bytes: number;
  original_name: string | null;
  uploaded_by: string | null;
  created_at: string;
}

type Table<Row extends Record<string, unknown>, Required extends keyof Row> = {
  Row: Row;
  Insert: Partial<Row> & Pick<Row, Required>;
  Update: Partial<Row>;
  Relationships: [];
};

// `type` y no `interface`: supabase-js necesita que el esquema tenga índice
// implícito de cadena, y las interfaces de TypeScript no lo obtienen.
export type Database = {
  __InternalSupabase: { PostgrestVersion: "14" };
  public: {
    Tables: {
      staff: Table<StaffRow, "clerk_user_id">;
      settings: Table<SettingsRow, "id">;
      ingredients: Table<IngredientRow, "name">;
      milk_options: Table<MilkOptionRow, "name">;
      extras: Table<ExtraRow, "name">;
      extra_recipe_items: Table<
        ExtraRecipeItemRow,
        "extra_id" | "ingredient_id" | "qty"
      >;
      categories: Table<CategoryRow, "id" | "label">;
      products: Table<ProductRow, "name" | "category">;
      product_recipe_items: Table<ProductRecipeItemRow, "product_id" | "qty">;
      customers: Table<CustomerRow, "name">;
      orders: Table<OrderRow, "folio">;
      order_items: Table<OrderItemRow, "order_id" | "name" | "qty">;
      inventory_movements: Table<
        InventoryMovementRow,
        "ingredient_id" | "delta" | "stock_after"
      >;
      loyalty_transactions: Table<
        LoyaltyTransactionRow,
        "customer_id" | "points" | "balance_after"
      >;
      stamp_moves: Table<StampMoveRow, "customer_id" | "delta">;
      card_stamps: Table<CardStampsRow, "card_token" | "branch">;
      apple_devices: Table<AppleDeviceRow, "device_id" | "card_token" | "push_token">;
      cash_closes: Table<CashCloseRow, "date_key">;
      media_assets: Table<MediaAssetRow, "object_key">;
      prepared_items: Table<PreparedItemRow, "name" | "expires_on">;
      shift_opens: Table<ShiftOpenRow, "date_key">;
      cash_expenses: Table<CashExpenseRow, "date_key" | "amount" | "concept">;
      order_deletions: Table<
        OrderDeletionRow,
        "order_id" | "folio" | "order_created_at" | "status" | "payment" | "snapshot"
      >;
    };
    Views: {
      customer_stamps: { Row: CustomerStampsRow; Relationships: [] };
      card_totals: { Row: CardTotalsRow; Relationships: [] };
    };
    Functions: {
      business_day: { Args: { at?: string }; Returns: string };
      open_shift: {
        Args: { p_float: number; p_staff_id?: string | null; p_worker?: string | null };
        Returns: string;
      };
      register_expense: {
        Args: { p_amount: number; p_concept: string; p_staff_id?: string | null };
        Returns: string;
      };
      delete_expense: { Args: { p_id: string }; Returns: undefined };
      handover_shift: {
        Args: { p_counted: number; p_staff_id?: string | null; p_next_worker?: string | null };
        Returns: string;
      };
      create_order: {
        Args: { payload: Json; p_staff_id?: string | null };
        Returns: string;
      };
      cancel_order: {
        Args: { p_order_id: string; p_staff_id?: string | null };
        Returns: undefined;
      };
      /** Borra la venta de verdad; devuelve el folio que tenía. */
      delete_order: {
        Args: { p_order_id: string; p_staff_id?: string | null };
        Returns: number;
      };
      /** Quita un renglón y rehace las cuentas; devuelve el ticket afectado. */
      delete_order_item: {
        Args: { p_item_id: string; p_staff_id?: string | null };
        Returns: string;
      };
      /** Agrega productos a un ticket del día (`…0016`). */
      add_order_lines: {
        Args: { p_order_id: string; p_lines: Json; p_staff_id?: string | null };
        Returns: string;
      };
      /** Cambia la cantidad de un renglón y rehace inventario y cuentas. */
      set_order_item_qty: {
        Args: { p_item_id: string; p_qty: number; p_staff_id?: string | null };
        Returns: string;
      };
      /** Alta de un lote preparado que descuenta sus insumos. */
      register_prepared: {
        Args: { p_payload: Json; p_staff_id?: string | null };
        Returns: string;
      };
      /** Entrada de compra con costo (`…0017`). Devuelve cuántos insumos entraron. */
      receive_purchase: {
        Args: { p_items: Json; p_supplier?: string | null; p_staff_id?: string | null };
        Returns: number;
      };
      /** Conteo físico de varios insumos; devuelve sólo los que cambiaron. */
      count_stock: {
        Args: { p_counts: Json; p_staff_id?: string | null };
        Returns: Json;
      };
      /** Historial de movimientos de un insumo, el más reciente primero. */
      ingredient_movements: {
        Args: { p_ingredient_id: string; p_limit?: number };
        Returns: {
          id: string;
          created_at: string;
          delta: number;
          stock_after: number;
          reason: string;
          note: string | null;
          staff_name: string | null;
          folio: number | null;
          unit_cost: number | null;
          supplier: string | null;
        }[];
      };
      /** Consumo neto por insumo en los últimos días (ventas y preparados). */
      stock_usage: {
        Args: { p_days?: number };
        Returns: { ingredient_id: string; used: number }[];
      };
      /**
       * Lo que un ticket consumió y aún no se le ha devuelto, por insumo
       * (`…0012_inventario_exacto.sql`). La usan las devoluciones en SQL.
       */
      order_net_usage: {
        Args: { p_order_id: string };
        Returns: { ingredient_id: string; qty: number }[];
      };
      close_cash: {
        Args: {
          p_counted: number;
          p_notes: string | null;
          p_staff_id: string | null;
        };
        Returns: string;
      };
      adjust_stock: {
        Args: {
          p_ingredient_id: string;
          p_delta: number;
          p_reason: MovementReasonDb;
          p_staff_id: string | null;
          p_note?: string | null;
        };
        Returns: number;
      };
      redeem_stamp_reward: {
        Args: { payload: Json; p_goal: number; p_staff_id: string | null };
        Returns: string;
      };
      save_card_design: {
        Args: { p_design: Json; p_default_goal: number };
        Returns: boolean;
      };
      mark_synced: { Args: { p_cards: Json }; Returns: undefined };
      publish_cards: {
        Args: { p_branch: string; p_cards: Json; p_release?: boolean };
        Returns: (CardTotalsRow & { others: number })[];
      };
      claim_reward: {
        Args: { p_branch: string; p_token: string; p_stamps: number; p_goal: number };
        Returns: number;
      };
      adjust_points: {
        Args: {
          p_customer_id: string;
          p_points: number;
          p_reason: string;
          p_staff_id: string | null;
        };
        Returns: number;
      };
      /**
       * Histórico de ventas ya resumido (`…0011_historico_ventas.sql`). Suma en
       * la base para no bajar años de tickets al navegador; la zona horaria la
       * lee de `settings`, no se recibe como parámetro.
       */
      sales_history: {
        Args: {
          p_from?: string | null;
          p_to?: string | null;
          p_bucket?: string;
          p_payment?: PaymentDb | null;
          p_include_cancelled?: boolean;
          p_limit?: number;
          p_offset?: number;
        };
        Returns: Json;
      };
    };
    Enums: {
      staff_role: StaffRoleDb;
      service_mode: ServiceModeDb;
      unit_type: UnitDb;
      order_status: OrderStatusDb;
      payment_method: PaymentDb;
      movement_reason: MovementReasonDb;
    };
    CompositeTypes: { [_ in never]: never };
  };
};
