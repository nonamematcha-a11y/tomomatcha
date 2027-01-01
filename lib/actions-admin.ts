"use server";

import { after } from "next/server";
import {
  ValidationError,
  oneOf,
  optText,
  optUrl,
  reqId,
  reqNumber,
  reqSlug,
  reqText,
  reqTimezone,
  run,
  type ActionResult,
} from "./action-utils";
import { requireAdmin, requireStaff } from "./auth";
import {
  CATALOG_CATEGORIES,
  CATALOG_EXTRAS,
  CATALOG_INGREDIENTS,
  CATALOG_MILKS,
  CATALOG_PRODUCTS,
} from "./catalog";
import { DEFAULT_GOAL, GOALS, productKey, REWARD_TEXT_MAX, THEME_IDS, type CardDesign } from "./card-design";
import { forgetDesign, loadSettingsRow } from "./data";
import { db, loyaltyDb } from "./supabase";
import { pushAllCards } from "./wallet-sync";
import {
  ALLOWED_MEDIA_TYPES,
  MEDIA_MAX_BYTES,
  buildObjectKey,
  deleteObject,
  isR2Configured,
  isSafeObjectKey,
  presignUpload,
  r2Bucket,
  type MediaPurpose,
} from "./r2";
import {
  CATEGORY_FALLBACK_EMOJI,
  slugifyCategory,
  type CategoryId,
  type FeatureFlags,
  type Role,
} from "./types";

/* ============================================================================
 * Acciones de administración: carta, insumos globales, ajustes, equipo y media.
 *
 * Todas exigen rol de administrador.
 * ========================================================================== */

/* ---------------------------------- Productos -------------------------------- */

export interface RecipeInput {
  /** `"milk"` = la leche que elija el cliente */
  ingredientId: string | "milk";
  qty: number;
  /** Sólo con esta temperatura (vaso frío o caliente); null = siempre. */
  temperature?: "frio" | "caliente" | null;
  /** Modos de servicio en que se descuenta; null = siempre. */
  services?: ("aqui" | "llevar" | "aqui_plastico")[] | null;
}

const SERVICE_IDS = ["aqui", "llevar", "aqui_plastico"] as const;
type ServiceId = (typeof SERVICE_IDS)[number];

/**
 * Normaliza los modos de un renglón. Los tres juntos equivalen a «siempre» y
 * se guardan como null. Sin ninguno no tiene sentido: el renglón nunca se
 * descontaría, así que se rechaza.
 */
function normalizeServices(value: unknown): ServiceId[] | null {
  if (value === null || value === undefined) return null;
  if (!Array.isArray(value)) throw new ValidationError("Los modos del renglón no son válidos.");
  const picked = SERVICE_IDS.filter((id) => value.includes(id));
  if (picked.length !== value.length || !picked.length) {
    throw new ValidationError("Marca al menos un modo (aquí, aquí en plástico o para llevar) en cada renglón.");
  }
  return picked.length === SERVICE_IDS.length ? null : picked;
}

/**
 * Modos por omisión para un renglón que nadie configuró (extras y catálogo):
 * la misma regla que antes vivía en el insumo, para que nada cambie.
 */
async function defaultServicesFor(ids: string[]): Promise<Map<string, ServiceId[] | null>> {
  const map = new Map<string, ServiceId[] | null>();
  if (!ids.length) return map;
  const { data, error } = await db()
    .from("ingredients")
    .select("id, is_packaging, to_go_only")
    .in("id", ids);
  if (error) throw new Error(error.message);
  for (const row of data ?? []) {
    map.set(
      row.id,
      row.is_packaging ? (row.to_go_only ? ["llevar"] : ["llevar", "aqui_plastico"]) : null,
    );
  }
  return map;
}

export interface ProductInput {
  id?: string;
  name: string;
  category: CategoryId;
  price: number;
  desc?: string;
  emoji?: string;
  active: boolean;
  popular: boolean;
  mods: {
    milk: boolean;
    sweetness: boolean;
    temperature: boolean;
    extras: boolean;
  };
  /** Con qué abre en la caja; null = primera leche disponible y caliente. */
  defaultMilkId?: string | null;
  defaultTemperature?: "frio" | "caliente" | null;
  recipe: RecipeInput[];
}

function normalizeRecipe(recipe: RecipeInput[], hasTemperature: boolean): RecipeInput[] {
  if (recipe.length > 30) {
    throw new ValidationError("Una receta no puede pasar de 30 renglones.");
  }
  const seen = new Set<string>();
  return recipe.map((item) => {
    const key =
      item.ingredientId === "milk" ? "milk" : reqId(item.ingredientId, "El insumo");
    if (seen.has(key)) {
      throw new ValidationError(
        "La receta repite un insumo. Súmalo en un solo renglón.",
      );
    }
    seen.add(key);
    return {
      ingredientId: key,
      qty: reqNumber(item.qty, "La cantidad de la receta", {
        min: 0.001,
        max: 100_000,
      }),
      // La marca sólo tiene sentido si el producto ofrece frío/caliente; sin
      // esa opción el ticket no guarda temperatura y el renglón se usaría
      // siempre. La leche nunca se marca (lo exige también la base).
      temperature:
        hasTemperature && key !== "milk" && item.temperature
          ? oneOf(item.temperature, ["frio", "caliente"] as const, "La temperatura del renglón")
          : null,
      services: normalizeServices(item.services),
    };
  });
}

async function writeRecipe(productId: string, recipe: RecipeInput[]) {
  const supabase = db();
  const { error: clearError } = await supabase
    .from("product_recipe_items")
    .delete()
    .eq("product_id", productId);
  if (clearError) throw new Error(clearError.message);

  if (!recipe.length) return;

  const { error } = await supabase.from("product_recipe_items").insert(
    recipe.map((item) => ({
      product_id: productId,
      ingredient_id: item.ingredientId === "milk" ? null : item.ingredientId,
      is_milk: item.ingredientId === "milk",
      qty: item.qty,
      temperature: item.temperature ?? null,
      services: item.services ?? null,
    })),
  );
  if (error) throw new Error(error.message);
}

export async function saveProduct(
  input: ProductInput,
): Promise<ActionResult<string>> {
  return run(requireAdmin, async () => {
    const recipe = normalizeRecipe(input.recipe ?? [], !!input.mods?.temperature);
    const usesMilk = recipe.some((r) => r.ingredientId === "milk");
    if (usesMilk && !input.mods?.milk) {
      throw new ValidationError(
        "La receta usa «leche elegida», así que el producto debe permitir elegir leche.",
      );
    }

    const patch = {
      name: reqText(input.name, "El nombre del producto", 120),
      category: await requireCategory(input.category),
      price: reqNumber(input.price, "El precio", { min: 0, max: 100_000 }),
      description: optText(input.desc, 300) ?? "",
      emoji: (optText(input.emoji, 8) ?? "🍵").slice(0, 8),
      active: !!input.active,
      popular: !!input.popular,
      mod_milk: !!input.mods?.milk,
      mod_sweetness: !!input.mods?.sweetness,
      mod_temperature: !!input.mods?.temperature,
      mod_extras: !!input.mods?.extras,
      default_milk_id:
        input.mods?.milk && input.defaultMilkId
          ? reqId(input.defaultMilkId, "La leche que sale elegida")
          : null,
      default_temperature:
        input.mods?.temperature && input.defaultTemperature
          ? oneOf(input.defaultTemperature, ["frio", "caliente"] as const, "La temperatura que sale elegida")
          : null,
    };

    const supabase = db();

    if (input.id) {
      const id = reqId(input.id, "El producto");
      const { error } = await supabase.from("products").update(patch).eq("id", id);
      if (error) throw new Error(translateNameConflict(error.message, "producto"));
      await writeRecipe(id, recipe);
      return id;
    }

    const { data, error } = await supabase
      .from("products")
      // Al final de su categoría: el orden del menú empieza en 1 y un 0 por
      // omisión pondría cada producto nuevo hasta arriba.
      .insert({ ...patch, sort_order: 100 })
      .select("id")
      .single();
    if (error) throw new Error(translateNameConflict(error.message, "producto"));
    await writeRecipe(data!.id, recipe);
    return data!.id;
  });
}

function translateNameConflict(message: string, what: string): string {
  return /_name_key/.test(message)
    ? `Ya existe un ${what} con ese nombre.`
    : message;
}

/*
 * Quitar o devolver un producto al menú es operación de barra, no diseño de la
 * carta: cuando se acaba el matcha hay que sacarlo del punto de venta en ese
 * momento, y esperar a que llegue un administrador significa venderlo sin
 * tenerlo. Por eso es la única acción del menú que un empleado puede ejecutar
 * — el precio, la receta y el borrado siguen siendo de administración.
 */
export async function toggleProduct(
  productId: string,
): Promise<ActionResult<boolean>> {
  return run(requireStaff, async () => {
    const id = reqId(productId, "El producto");
    const supabase = db();
    const current = await supabase
      .from("products")
      .select("active")
      .eq("id", id)
      .single();
    if (current.error || !current.data) throw new Error("El producto no existe.");

    const next = !current.data.active;
    const { error } = await supabase
      .from("products")
      .update({ active: next })
      .eq("id", id);
    if (error) throw new Error(error.message);
    return next;
  });
}

export async function setProductPrice(
  productId: string,
  price: number,
): Promise<ActionResult<number>> {
  return run(requireAdmin, async () => {
    const value = reqNumber(price, "El precio", { min: 0, max: 100_000 });
    const { error } = await db()
      .from("products")
      .update({ price: value })
      .eq("id", reqId(productId, "El producto"));
    if (error) throw new Error(error.message);
    return value;
  });
}

export async function setProductMod(
  productId: string,
  mod: "milk" | "sweetness" | "temperature" | "extras",
  value: boolean,
): Promise<ActionResult<undefined>> {
  return run(requireAdmin, async () => {
    const id = reqId(productId, "El producto");
    const key = oneOf(
      mod,
      ["milk", "sweetness", "temperature", "extras"] as const,
      "La opción",
    );
    const supabase = db();

    if (key === "milk" && !value) {
      const milkLine = await supabase
        .from("product_recipe_items")
        .select("id", { count: "exact", head: true })
        .eq("product_id", id)
        .eq("is_milk", true);
      if ((milkLine.count ?? 0) > 0) {
        throw new ValidationError(
          "La receta de este producto usa «leche elegida». Quita ese renglón antes de apagar la opción de leche.",
        );
      }
    }

    const on = !!value;
    const patch =
      key === "milk"
        ? { mod_milk: on }
        : key === "sweetness"
          ? { mod_sweetness: on }
          : key === "temperature"
            ? { mod_temperature: on }
            : { mod_extras: on };

    const { error } = await supabase.from("products").update(patch).eq("id", id);
    if (error) throw new Error(error.message);
    return undefined;
  });
}

/**
 * Elimina un producto, tenga ventas o no.
 *
 * Borrarlo no rompe el histórico porque cada renglón de `order_items` guardó su
 * propia foto del producto al momento de la venta (nombre, precio, imagen) y la
 * llave apunta con `on delete set null`: los tickets viejos siguen diciendo
 * exactamente qué se vendió y por cuánto. Los reportes agrupan esas ventas por
 * el nombre grabado, así que el producto eliminado sigue apareciendo en "más
 * vendidos" marcado como fuera del menú.
 *
 * Lo único que se limpia a mano es la receta: `product_recipe_items` cae en
 * cascada, y el inventario ya descontado no se toca porque ese consumo ocurrió
 * de verdad.
 */
export async function deleteProduct(
  productId: string,
): Promise<ActionResult<{ sold: number }>> {
  return run(requireAdmin, async () => {
    const id = reqId(productId, "El producto");
    const supabase = db();

    const sold = await supabase
      .from("order_items")
      .select("id", { count: "exact", head: true })
      .eq("product_id", id);

    const { error } = await supabase.from("products").delete().eq("id", id);
    if (error) throw new Error(error.message);

    return { sold: sold.count ?? 0 };
  });
}

/* --------------------------------- Categorías -------------------------------- */

/*
 * Las categorías son datos, no una constante del código: la cafetería vende
 * mercancía, matcha en polvo y lo que se le ocurra mañana, y nada de eso puede
 * esperar a un despliegue. Lo único que no se edita es el identificador — las
 * filas de `products` lo tienen escrito —, así que renombrar «Bakery» a
 * «Panadería» cambia lo que se lee, no a qué apunta.
 */

export interface CategoryInput {
  /** Sólo al editar. Al crear, el identificador se calcula del nombre. */
  id?: string;
  label: string;
  emoji?: string;
  active: boolean;
}

/**
 * Identificador libre a partir del nombre, evitando los que ya existen. El
 * sufijo numérico es feo pero honesto: dos categorías con nombres que se
 * reducen al mismo slug («Té frío» y «Te frio») siguen siendo dos categorías.
 */
async function freeCategoryId(label: string): Promise<string> {
  const base = slugifyCategory(label) || "categoria";
  const supabase = db();
  const { data, error } = await supabase.from("categories").select("id");
  if (error) throw new Error(error.message);
  // «todos» es el filtro «ver toda la carta» en el punto de venta: una
  // categoría con ese identificador se pisaría con él.
  const taken = new Set(["todos", ...(data ?? []).map((row) => row.id)]);

  if (!taken.has(base)) return base;
  for (let n = 2; n < 100; n += 1) {
    const candidate = `${base.slice(0, 37)}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
  throw new ValidationError("Demasiadas categorías con ese nombre.");
}

/** La categoría que manda el cliente tiene que existir hoy, no cuando cargó. */
async function requireCategory(value: unknown): Promise<CategoryId> {
  const id = reqSlug(value, "La categoría");
  const { data, error } = await db()
    .from("categories")
    .select("id")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) {
    throw new ValidationError("Esa categoría ya no existe. Elige otra.");
  }
  return data.id;
}

export async function saveCategory(
  input: CategoryInput,
): Promise<ActionResult<string>> {
  return run(requireAdmin, async () => {
    const patch = {
      label: reqText(input.label, "El nombre de la categoría", 60),
      emoji: (optText(input.emoji, 8) ?? CATEGORY_FALLBACK_EMOJI).slice(0, 8),
      active: !!input.active,
    };

    const supabase = db();

    if (input.id) {
      const id = reqSlug(input.id, "La categoría");
      const { data, error } = await supabase
        .from("categories")
        .update(patch)
        .eq("id", id)
        .select("id")
        .maybeSingle();
      if (error) throw new Error(translateCategoryConflict(error.message));
      // Sin fila devuelta la categoría se borró desde otra caja: decirlo es
      // mejor que anunciar un guardado que no ocurrió.
      if (!data) throw new ValidationError("La categoría ya no existe.");
      return id;
    }

    // Al final de la lista: el orden lo decide después el administrador.
    const last = await supabase
      .from("categories")
      .select("sort_order")
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (last.error) throw new Error(last.error.message);

    const { data, error } = await supabase
      .from("categories")
      .insert({
        ...patch,
        id: await freeCategoryId(patch.label),
        sort_order: (last.data?.sort_order ?? -1) + 1,
      })
      .select("id")
      .single();
    if (error) throw new Error(translateCategoryConflict(error.message));
    return data!.id;
  });
}

function translateCategoryConflict(message: string): string {
  return /categories_label_key/.test(message)
    ? "Ya existe una categoría con ese nombre."
    : message;
}

export async function toggleCategory(
  categoryId: string,
): Promise<ActionResult<boolean>> {
  return run(requireAdmin, async () => {
    const id = reqSlug(categoryId, "La categoría");
    const supabase = db();
    const current = await supabase
      .from("categories")
      .select("active")
      .eq("id", id)
      .maybeSingle();
    if (current.error) throw new Error(current.error.message);
    if (!current.data) throw new ValidationError("La categoría no existe.");

    const next = !current.data.active;
    const { error } = await supabase
      .from("categories")
      .update({ active: next })
      .eq("id", id);
    if (error) throw new Error(error.message);
    return next;
  });
}

/**
 * Sube o baja una categoría un lugar. Reescribe el orden completo (0, 1, 2, …)
 * en vez de intercambiar dos números, porque así los empates que pudieran venir
 * de la migración o de una carga masiva se enderezan solos.
 */
export async function moveCategory(
  categoryId: string,
  direction: "arriba" | "abajo",
): Promise<ActionResult<undefined>> {
  return run(requireAdmin, async () => {
    const id = reqSlug(categoryId, "La categoría");
    const dir = oneOf(direction, ["arriba", "abajo"] as const, "La dirección");

    const supabase = db();
    const { data, error } = await supabase
      .from("categories")
      .select("id")
      .order("sort_order", { ascending: true })
      .order("label", { ascending: true });
    if (error) throw new Error(error.message);

    const list = (data ?? []).map((row) => row.id);
    const from = list.indexOf(id);
    if (from < 0) throw new ValidationError("La categoría no existe.");

    const to = dir === "arriba" ? from - 1 : from + 1;
    if (to < 0 || to >= list.length) return undefined;

    list.splice(to, 0, list.splice(from, 1)[0]);

    for (const [index, catId] of list.entries()) {
      const { error: writeError } = await supabase
        .from("categories")
        .update({ sort_order: index })
        .eq("id", catId);
      if (writeError) throw new Error(writeError.message);
    }
    return undefined;
  });
}

/**
 * Borrar una categoría con productos dentro dejaría la carta sin dónde
 * colgarlos, así que o está vacía o se dice a qué categoría se mudan. La llave
 * foránea (`on delete restrict`) es la última red; el aviso claro se da aquí.
 */
export async function deleteCategory(
  categoryId: string,
  moveToCategoryId?: string,
): Promise<ActionResult<{ moved: number }>> {
  return run(requireAdmin, async () => {
    const id = reqSlug(categoryId, "La categoría");
    const supabase = db();

    const used = await supabase
      .from("products")
      .select("id", { count: "exact", head: true })
      .eq("category", id);
    if (used.error) throw new Error(used.error.message);

    const count = used.count ?? 0;
    let moved = 0;

    if (count > 0) {
      if (!moveToCategoryId) {
        throw new ValidationError(
          `Esa categoría tiene ${count} producto${count === 1 ? "" : "s"}. Elige a qué categoría pasarlos antes de eliminarla.`,
        );
      }
      const target = await requireCategory(moveToCategoryId);
      if (target === id) {
        throw new ValidationError(
          "Elige una categoría distinta a la que vas a eliminar.",
        );
      }
      const { error } = await supabase
        .from("products")
        .update({ category: target })
        .eq("category", id);
      if (error) throw new Error(error.message);
      moved = count;
    }

    const { error } = await supabase.from("categories").delete().eq("id", id);
    if (error) throw new Error(error.message);
    return { moved };
  });
}

/* ------------------------------ Leches y extras ------------------------------ */

export interface MilkInput {
  id?: string;
  name: string;
  surcharge: number;
  ingredientId: string | null;
  available: boolean;
}

export async function saveMilk(input: MilkInput): Promise<ActionResult<string>> {
  return run(requireAdmin, async () => {
    const patch = {
      name: reqText(input.name, "El nombre de la leche", 80),
      surcharge: reqNumber(input.surcharge ?? 0, "El cargo extra", {
        min: 0,
        max: 10_000,
      }),
      ingredient_id: input.ingredientId
        ? reqId(input.ingredientId, "El insumo")
        : null,
      available: !!input.available,
    };

    const supabase = db();
    if (input.id) {
      const id = reqId(input.id, "La leche");
      const { error } = await supabase.from("milk_options").update(patch).eq("id", id);
      if (error) throw new Error(translateNameConflict(error.message, "tipo de leche"));
      return id;
    }
    const { data, error } = await supabase
      .from("milk_options")
      .insert(patch)
      .select("id")
      .single();
    if (error) throw new Error(translateNameConflict(error.message, "tipo de leche"));
    return data!.id;
  });
}

export async function toggleMilk(milkId: string): Promise<ActionResult<boolean>> {
  return run(requireAdmin, async () => {
    const id = reqId(milkId, "La leche");
    const supabase = db();
    const current = await supabase
      .from("milk_options")
      .select("available")
      .eq("id", id)
      .single();
    if (current.error || !current.data) throw new Error("La leche no existe.");
    const next = !current.data.available;
    const { error } = await supabase
      .from("milk_options")
      .update({ available: next })
      .eq("id", id);
    if (error) throw new Error(error.message);
    return next;
  });
}

export async function deleteMilk(milkId: string): Promise<ActionResult<undefined>> {
  return run(requireAdmin, async () => {
    const { error } = await db()
      .from("milk_options")
      .delete()
      .eq("id", reqId(milkId, "La leche"));
    if (error) throw new Error(error.message);
    return undefined;
  });
}

export interface ExtraInput {
  id?: string;
  name: string;
  price: number;
  available: boolean;
  recipe: { ingredientId: string; qty: number }[];
}

export async function saveExtra(input: ExtraInput): Promise<ActionResult<string>> {
  return run(requireAdmin, async () => {
    const patch = {
      name: reqText(input.name, "El nombre del extra", 80),
      price: reqNumber(input.price ?? 0, "El precio", { min: 0, max: 10_000 }),
      available: !!input.available,
    };

    const recipe = (input.recipe ?? []).slice(0, 10).map((item) => ({
      ingredient_id: reqId(item.ingredientId, "El insumo"),
      qty: reqNumber(item.qty, "La cantidad", { min: 0.001, max: 100_000 }),
    }));

    const supabase = db();
    let id: string;

    if (input.id) {
      id = reqId(input.id, "El extra");
      const { error } = await supabase.from("extras").update(patch).eq("id", id);
      if (error) throw new Error(translateNameConflict(error.message, "extra"));
    } else {
      const { data, error } = await supabase
        .from("extras")
        .insert(patch)
        .select("id")
        .single();
      if (error) throw new Error(translateNameConflict(error.message, "extra"));
      id = data!.id;
    }

    const cleared = await supabase
      .from("extra_recipe_items")
      .delete()
      .eq("extra_id", id);
    if (cleared.error) throw new Error(cleared.error.message);

    if (recipe.length) {
      // Los extras no tienen pantalla de modos: el empaque sigue la regla del insumo.
      const modes = await defaultServicesFor(recipe.map((r) => r.ingredient_id));
      const { error } = await supabase
        .from("extra_recipe_items")
        .insert(recipe.map((item) => ({ ...item, extra_id: id, services: modes.get(item.ingredient_id) ?? null })));
      if (error) throw new Error(error.message);
    }
    return id;
  });
}

export async function toggleExtra(extraId: string): Promise<ActionResult<boolean>> {
  return run(requireAdmin, async () => {
    const id = reqId(extraId, "El extra");
    const supabase = db();
    const current = await supabase
      .from("extras")
      .select("available")
      .eq("id", id)
      .single();
    if (current.error || !current.data) throw new Error("El extra no existe.");
    const next = !current.data.available;
    const { error } = await supabase
      .from("extras")
      .update({ available: next })
      .eq("id", id);
    if (error) throw new Error(error.message);
    return next;
  });
}

export async function deleteExtra(extraId: string): Promise<ActionResult<undefined>> {
  return run(requireAdmin, async () => {
    const { error } = await db()
      .from("extras")
      .delete()
      .eq("id", reqId(extraId, "El extra"));
    if (error) throw new Error(error.message);
    return undefined;
  });
}

/* ----------------------------------- Ajustes --------------------------------- */

const FLAG_KEYS: (keyof FeatureFlags)[] = [
  "inventario",
  "lealtad",
  "resenasGoogle",
  "mercadoPago",
];

export async function setFlag(
  flag: keyof FeatureFlags,
  value: boolean,
): Promise<ActionResult<undefined>> {
  return run(requireAdmin, async () => {
    const key = oneOf(flag, FLAG_KEYS, "El módulo");
    const on = !!value;
    const patch =
      key === "inventario"
        ? { flag_inventario: on }
        : key === "lealtad"
          ? { flag_lealtad: on }
          : key === "resenasGoogle"
            ? { flag_resenas_google: on }
            : { flag_mercadopago: on };

    const { error } = await db().from("settings").update(patch).eq("id", 1);
    if (error) throw new Error(error.message);
    return undefined;
  });
}

export interface SettingsInput {
  businessName: string;
  branchName: string;
  timezone: string;
  cashFloat: number;
  pointsPerCurrency: number;
  rewardCost: number;
  googleReviewUrl?: string;
  googleRating?: number | null;
  googleReviewsCount?: number | null;
}

export async function saveSettings(
  input: SettingsInput,
): Promise<ActionResult<undefined>> {
  return run(requireAdmin, async () => {
    const { error } = await db()
      .from("settings")
      .update({
        business_name: reqText(input.businessName, "El nombre del negocio", 120),
        branch_name: reqText(input.branchName, "El nombre de la sucursal", 120),
        timezone: reqTimezone(input.timezone),
        cash_float: reqNumber(input.cashFloat ?? 0, "El fondo de caja", {
          min: 0,
          max: 1_000_000,
        }),
        points_per_currency: reqNumber(
          input.pointsPerCurrency ?? 1,
          "Los puntos por peso",
          { min: 0, max: 100 },
        ),
        reward_cost: Math.round(
          reqNumber(input.rewardCost ?? 500, "El costo del canje", {
            min: 1,
            max: 1_000_000,
          }),
        ),
        google_review_url: optUrl(input.googleReviewUrl),
        google_rating:
          input.googleRating === null || input.googleRating === undefined
            ? null
            : reqNumber(input.googleRating, "La calificación", { min: 0, max: 5 }),
        google_reviews_count:
          input.googleReviewsCount === null ||
          input.googleReviewsCount === undefined
            ? null
            : Math.round(
                reqNumber(input.googleReviewsCount, "El número de reseñas", {
                  min: 0,
                  max: 10_000_000,
                }),
              ),
      })
      .eq("id", 1);
    if (error) throw new Error(error.message);
    return undefined;
  });
}

/** Tope de productos en la regla del premio; un menú completo cabe de sobra. */
const REWARD_PRODUCTS_MAX = 300;

/**
 * Guarda el diseño y la regla del premio.
 *
 * Son de todas las sucursales, por eso se guardan con el registro de sellos. Si
 * ahora pide más, `save_card_design` cuida a quien ya llevaba sellos.
 */
export async function saveCardDesign(input: CardDesign): Promise<ActionResult<undefined>> {
  return run(requireAdmin, async () => {
    const goal = GOALS.find((option) => option === input.goal);
    if (!goal) throw new ValidationError("El número de sellos no es válido.");
    const design: CardDesign = {
      theme: oneOf(input.theme, THEME_IDS, "El diseño"),
      rewardText: reqText(input.rewardText, "El premio", REWARD_TEXT_MAX),
      goal,
      rewardProducts: [
        ...new Map(
          input.rewardProducts
            .slice(0, REWARD_PRODUCTS_MAX)
            .map((name) => reqText(name, "El producto", 120))
            .map((name) => [productKey(name), name] as const),
        ).values(),
      ],
    };
    const { data: goalChanged, error } = await loyaltyDb().rpc("save_card_design", {
      p_design: { ...design },
      p_default_goal: DEFAULT_GOAL,
    });
    if (error) throw new Error(error.message);
    forgetDesign();
    if (goalChanged) {
      // Como pendientes de publicar: así vuelven con los sellos ya ajustados.
      const touched = await db().from("customers").update({ synced_at: null }).eq("active", true);
      if (touched.error) console.error("Sellos, releer:", touched.error.message);
    }
    after(() => pushAllCards());
    return undefined;
  });
}

/* ------------------------------ Catálogo inicial ----------------------------- */

/**
 * Inserta el catálogo sugerido. Sólo funciona con la carta vacía, para que no
 * pueda duplicar productos por accidente.
 */
export async function seedCatalog(): Promise<ActionResult<{ products: number }>> {
  return run(requireAdmin, async (staff) => {
    const supabase = db();

    const existing = await supabase
      .from("products")
      .select("id", { count: "exact", head: true });
    if ((existing.count ?? 0) > 0) {
      throw new ValidationError(
        "Ya hay productos en la carta. El catálogo inicial sólo se puede cargar cuando está vacía.",
      );
    }

    /* Categorías: el catálogo cuelga de ellas, así que van primero. */
    for (const [index, category] of CATALOG_CATEGORIES.entries()) {
      const exists = await supabase
        .from("categories")
        .select("id")
        .eq("id", category.id)
        .maybeSingle();
      if (exists.data) continue;
      const { error } = await supabase.from("categories").insert({
        id: category.id,
        label: category.label,
        emoji: category.emoji,
        sort_order: index,
      });
      if (error) throw new Error(error.message);
    }

    /* Insumos */
    const ingredientRows = CATALOG_INGREDIENTS.map((item) => ({
      name: item.name,
      unit: item.unit,
      stock: 0,
      min_stock: item.min,
      weekly_use: item.weeklyUse,
      is_packaging: item.packaging ?? false,
    }));
    const ingredients = await supabase
      .from("ingredients")
      .upsert(ingredientRows, { onConflict: "name", ignoreDuplicates: false })
      .select("id, name");

    if (ingredients.error) {
      // `upsert` con índice sobre `lower(name)` puede no resolverse; se
      // reintenta insumo por insumo leyendo el existente.
      for (const row of ingredientRows) {
        const found = await supabase
          .from("ingredients")
          .select("id")
          .ilike("name", row.name)
          .maybeSingle();
        if (!found.data) {
          const inserted = await supabase.from("ingredients").insert(row);
          if (inserted.error) throw new Error(inserted.error.message);
        }
      }
    }

    const allIngredients = await supabase.from("ingredients").select("id, name");
    if (allIngredients.error) throw new Error(allIngredients.error.message);

    const idByName = new Map<string, string>();
    for (const row of allIngredients.data ?? []) {
      idByName.set(row.name.toLowerCase(), row.id);
    }
    const idBySlug = new Map<string, string>();
    for (const item of CATALOG_INGREDIENTS) {
      const id = idByName.get(item.name.toLowerCase());
      if (id) idBySlug.set(item.slug, id);
    }

    /* Leches */
    for (const [index, milk] of CATALOG_MILKS.entries()) {
      const exists = await supabase
        .from("milk_options")
        .select("id")
        .ilike("name", milk.name)
        .maybeSingle();
      if (exists.data) continue;
      const { error } = await supabase.from("milk_options").insert({
        name: milk.name,
        surcharge: milk.surcharge,
        ingredient_id: milk.ingredient ? idBySlug.get(milk.ingredient) ?? null : null,
        available: true,
        sort_order: index,
      });
      if (error) throw new Error(error.message);
    }

    /* Extras */
    for (const [index, extra] of CATALOG_EXTRAS.entries()) {
      const exists = await supabase
        .from("extras")
        .select("id")
        .ilike("name", extra.name)
        .maybeSingle();
      let extraId = exists.data?.id;
      if (!extraId) {
        const inserted = await supabase
          .from("extras")
          .insert({
            name: extra.name,
            price: extra.price,
            available: true,
            sort_order: index,
          })
          .select("id")
          .single();
        if (inserted.error) throw new Error(inserted.error.message);
        extraId = inserted.data.id;
      }
      const rows = extra.recipe
        .map((item) => ({
          extra_id: extraId!,
          ingredient_id: idBySlug.get(item.ingredient),
          qty: item.qty,
        }))
        .filter((r): r is { extra_id: string; ingredient_id: string; qty: number } =>
          Boolean(r.ingredient_id),
        );
      if (rows.length) {
        const { error } = await supabase
          .from("extra_recipe_items")
          .upsert(rows, { onConflict: "extra_id,ingredient_id" });
        if (error) throw new Error(error.message);
      }
    }

    /* Productos */
    let created = 0;
    for (const [index, product] of CATALOG_PRODUCTS.entries()) {
      const inserted = await supabase
        .from("products")
        .insert({
          name: product.name,
          category: product.category,
          price: product.price,
          description: product.desc,
          emoji: product.emoji,
          active: true,
          popular: !!product.popular,
          sort_order: index,
          mod_milk: product.mods.milk,
          mod_sweetness: product.mods.sweetness,
          mod_temperature: product.mods.temperature,
          mod_extras: product.mods.extras,
        })
        .select("id")
        .single();
      if (inserted.error) throw new Error(inserted.error.message);
      created += 1;

      const recipeRows = product.recipe
        .map((item) => ({
          product_id: inserted.data.id,
          ingredient_id:
            item.ingredient === "milk" ? null : idBySlug.get(item.ingredient) ?? null,
          is_milk: item.ingredient === "milk",
          qty: item.qty,
        }))
        .filter((row) => row.is_milk || row.ingredient_id);

      if (recipeRows.length) {
        const modes = await defaultServicesFor(
          recipeRows.map((r) => r.ingredient_id).filter((x): x is string => !!x),
        );
        const { error } = await supabase
          .from("product_recipe_items")
          .insert(recipeRows.map((r) => ({ ...r, services: r.ingredient_id ? modes.get(r.ingredient_id) ?? null : null })));
        if (error) throw new Error(error.message);
      }
    }

    await supabase
      .from("settings")
      .update({ catalog_seeded_at: new Date().toISOString() })
      .eq("id", 1);

    void staff;
    return { products: created };
  });
}

/* ----------------------------------- Equipo ---------------------------------- */

export async function setStaffRole(
  staffId: string,
  role: Role,
): Promise<ActionResult<undefined>> {
  return run(requireAdmin, async (me) => {
    const id = reqId(staffId, "El usuario");
    if (id === me.id) {
      throw new ValidationError(
        "No puedes cambiar tu propio rol. Pídele a otro administrador que lo haga.",
      );
    }
    const { error } = await db()
      .from("staff")
      .update({ role: oneOf(role, ["admin", "empleado"] as const, "El rol") })
      .eq("id", id);
    if (error) throw new Error(error.message);
    return undefined;
  });
}

export async function setStaffActive(
  staffId: string,
  active: boolean,
): Promise<ActionResult<undefined>> {
  return run(requireAdmin, async (me) => {
    const id = reqId(staffId, "El usuario");
    if (id === me.id) {
      throw new ValidationError("No puedes desactivar tu propia cuenta.");
    }

    const supabase = db();
    if (!active) {
      // Nunca dejar el sistema sin administradores activos.
      const admins = await supabase
        .from("staff")
        .select("id")
        .eq("role", "admin")
        .eq("active", true);
      const remaining = (admins.data ?? []).filter((row) => row.id !== id);
      if (remaining.length === 0) {
        throw new ValidationError(
          "Tiene que quedar al menos un administrador activo.",
        );
      }
    }

    const { error } = await supabase
      .from("staff")
      .update({ active: !!active })
      .eq("id", id);
    if (error) throw new Error(error.message);
    return undefined;
  });
}

export async function removeStaff(
  staffId: string,
): Promise<ActionResult<undefined>> {
  return run(requireAdmin, async (me) => {
    const id = reqId(staffId, "El usuario");
    if (id === me.id) {
      throw new ValidationError("No puedes eliminar tu propia cuenta.");
    }
    const { error } = await db().from("staff").delete().eq("id", id);
    if (error) throw new Error(error.message);
    return undefined;
  });
}

/* ------------------------------------ Media ---------------------------------- */

const PURPOSES: MediaPurpose[] = ["producto", "logo", "general"];

export interface UploadTicket {
  uploadUrl: string;
  key: string;
}

/**
 * Devuelve una URL firmada para subir un archivo directo a R2 desde el
 * navegador. El servidor nunca recibe el archivo, así que el tamaño no lo
 * limita Next.js.
 */
export async function requestUpload(input: {
  purpose: MediaPurpose;
  contentType: string;
  size: number;
  name?: string;
}): Promise<ActionResult<UploadTicket>> {
  return run(requireAdmin, async () => {
    if (!isR2Configured()) {
      throw new ValidationError(
        "Cloudflare R2 no está configurado todavía. Revisa INSTRUCCIONES.md.",
      );
    }
    const purpose = oneOf(input.purpose, PURPOSES, "El destino del archivo");
    const contentType = oneOf(
      input.contentType,
      ALLOWED_MEDIA_TYPES,
      "El tipo de archivo",
    );
    const size = reqNumber(input.size, "El tamaño", { min: 1, max: MEDIA_MAX_BYTES });
    if (size > MEDIA_MAX_BYTES) {
      throw new ValidationError(
        `El archivo pasa de ${Math.round(MEDIA_MAX_BYTES / 1024 / 1024)} MB.`,
      );
    }

    const key = buildObjectKey(purpose, contentType, optText(input.name, 120) ?? undefined);
    return { uploadUrl: await presignUpload(key, contentType), key };
  });
}

/** Registra el archivo ya subido y lo asocia a un producto o al logo. */
export async function attachMedia(input: {
  key: string;
  purpose: MediaPurpose;
  contentType: string;
  size: number;
  name?: string;
  productId?: string;
}): Promise<ActionResult<undefined>> {
  return run(requireAdmin, async (staff) => {
    const key = reqText(input.key, "La clave del archivo", 512);
    if (!isSafeObjectKey(key)) {
      throw new ValidationError("La clave del archivo no es válida.");
    }
    const purpose = oneOf(input.purpose, PURPOSES, "El destino del archivo");
    const supabase = db();

    const { error: assetError } = await supabase.from("media_assets").upsert(
      {
        object_key: key,
        bucket: r2Bucket(),
        purpose,
        content_type: oneOf(
          input.contentType,
          ALLOWED_MEDIA_TYPES,
          "El tipo de archivo",
        ),
        size_bytes: Math.round(
          reqNumber(input.size, "El tamaño", { min: 0, max: MEDIA_MAX_BYTES }),
        ),
        original_name: optText(input.name, 200),
        uploaded_by: staff.id,
      },
      { onConflict: "object_key" },
    );
    if (assetError) throw new Error(assetError.message);

    if (purpose === "producto") {
      const productId = reqId(input.productId, "El producto");
      const previous = await supabase
        .from("products")
        .select("image_key")
        .eq("id", productId)
        .single();

      const { error } = await supabase
        .from("products")
        .update({ image_key: key })
        .eq("id", productId);
      if (error) throw new Error(error.message);

      await discardOrphan(previous.data?.image_key ?? null, key);
    }

    if (purpose === "logo") {
      const previous = await supabase
        .from("settings")
        .select("logo_key")
        .eq("id", 1)
        .single();

      const { error } = await supabase
        .from("settings")
        .update({ logo_key: key })
        .eq("id", 1);
      if (error) throw new Error(error.message);

      await discardOrphan(previous.data?.logo_key ?? null, key);
    }

    return undefined;
  });
}

/** Borra del bucket la imagen que acaba de quedar sin dueño. */
async function discardOrphan(previousKey: string | null, newKey: string) {
  if (!previousKey || previousKey === newKey) return;
  const supabase = db();
  const [products, settings] = await Promise.all([
    supabase
      .from("products")
      .select("id", { count: "exact", head: true })
      .eq("image_key", previousKey),
    supabase
      .from("settings")
      .select("id", { count: "exact", head: true })
      .eq("logo_key", previousKey),
  ]);
  if ((products.count ?? 0) > 0 || (settings.count ?? 0) > 0) return;

  await supabase.from("media_assets").delete().eq("object_key", previousKey);
  try {
    await deleteObject(previousKey);
  } catch {
    // El archivo queda huérfano en el bucket: no vale la pena romper la acción.
  }
}

export async function removeProductImage(
  productId: string,
): Promise<ActionResult<undefined>> {
  return run(requireAdmin, async () => {
    const id = reqId(productId, "El producto");
    const supabase = db();
    const current = await supabase
      .from("products")
      .select("image_key")
      .eq("id", id)
      .single();

    const { error } = await supabase
      .from("products")
      .update({ image_key: null })
      .eq("id", id);
    if (error) throw new Error(error.message);

    await discardOrphan(current.data?.image_key ?? null, "");
    return undefined;
  });
}

export async function removeLogo(): Promise<ActionResult<undefined>> {
  return run(requireAdmin, async () => {
    const settings = await loadSettingsRow();
    const { error } = await db()
      .from("settings")
      .update({ logo_key: null })
      .eq("id", 1);
    if (error) throw new Error(error.message);
    await discardOrphan(settings.logo_key, "");
    return undefined;
  });
}
