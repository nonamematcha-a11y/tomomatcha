"use client";

import { useEffect, useRef, useState } from "react";
import {
  deleteCategory,
  deleteExtra,
  deleteMilk,
  deleteProduct,
  moveCategory,
  saveCategory,
  saveExtra,
  saveMilk,
  saveProduct,
  setProductMod,
  setProductPrice,
  toggleCategory,
  toggleExtra,
  toggleMilk,
  toggleProduct,
  removeProductImage,
  type CategoryInput,
  type ExtraInput,
  type MilkInput,
  type ProductInput,
  type RecipeInput,
} from "@/lib/actions-admin";
import { useStore } from "@/lib/store";
import { money, unitLabel } from "@/lib/format";
import {
  CATEGORY_FALLBACK_EMOJI,
  categoryLabel,
  slugifyCategory,
  type Category,
  type CategoryId,
  type MilkOption,
  type ModifierSupport,
  type Product,
} from "@/lib/types";
import {
  Badge,
  Button,
  Card,
  ConfirmButton,
  EmptyState,
  Field,
  ImageUpload,
  Input,
  MediaImage,
  Modal,
  NumberInput,
  PageHeader,
  Select,
  Stat,
  Textarea,
  Toggle,
  cx,
  numericText,
} from "@/components/ui";

const MOD_KEYS: (keyof ModifierSupport)[] = [
  "milk",
  "sweetness",
  "temperature",
  "extras",
];

const MOD_LABELS: Record<keyof ModifierSupport, string> = {
  milk: "Leche",
  sweetness: "Dulzor",
  temperature: "Temperatura",
  extras: "Extras",
};

/** Etiqueta de un renglón de receta que sólo se usa con esa temperatura. */
const TEMP_LABEL = { frio: "Solo frío", caliente: "Solo caliente" } as const;

/*
 * Modos de servicio por renglón de receta (`…0024`). El empaque se configura
 * aquí, en el producto, y no en Inventario: TOMO lo buscaba en el producto.
 * Orden de los botones: como se cobra (aquí, aquí en plástico, para llevar).
 */
type ServiceId = "aqui" | "aqui_plastico" | "llevar";
const SERVICE_CHIPS: { id: ServiceId; label: string }[] = [
  { id: "aqui", label: "🍽️ Aquí" },
  { id: "aqui_plastico", label: "🥤 Aquí en plástico" },
  { id: "llevar", label: "🛍️ Para llevar" },
];

/** Qué modos trae un renglón: null o vacío = los tres. */
function servicesOf(row: { services?: ServiceId[] | null }): ServiceId[] {
  return row.services && row.services.length ? row.services : SERVICE_CHIPS.map((c) => c.id);
}

/** Texto corto para la receta en la tarjeta: nada si es siempre. */
function servicesLabel(row: { services?: ServiceId[] | null }): string | null {
  const list = servicesOf(row);
  if (list.length === SERVICE_CHIPS.length) return null;
  return "Solo " + SERVICE_CHIPS.filter((c) => list.includes(c.id)).map((c) => c.label.replace(/^\S+\s/, "").toLowerCase()).join(" y ");
}

/** Empaque nuevo en la receta: arranca con la regla que tenía el insumo. */
function defaultServices(ing: { isPackaging: boolean; toGoOnly: boolean } | undefined): ServiceId[] | null {
  if (!ing?.isPackaging) return null;
  return ing.toGoOnly ? ["llevar"] : ["aqui_plastico", "llevar"];
}

const EMPTY_PRODUCT: ProductInput = {
  name: "",
  category: "",
  price: 0,
  desc: "",
  emoji: "🍵",
  active: true,
  popular: false,
  mods: { milk: false, sweetness: false, temperature: false, extras: false },
  recipe: [],
};

export function ProductsModule() {
  const { state, currency, submit, busy, uploadMedia, notify } = useStore();

  const [category, setCategory] = useState<CategoryId | "todos">("todos");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [priceDraft, setPriceDraft] = useState("");
  const cancelEdit = useRef(false);
  const [productForm, setProductForm] = useState<ProductInput | null>(null);
  // Foto elegida en el modal y aún sin subir: se sube al guardar, cuando ya
  // existe el producto al que colgarla.
  const [productPhoto, setProductPhoto] = useState<File | null>(null);
  const [milkForm, setMilkForm] = useState<MilkInput | null>(null);
  const [extraForm, setExtraForm] = useState<ExtraInput | null>(null);
  const [categoryForm, setCategoryForm] = useState<CategoryInput | null>(null);
  // Categoría en trámite de borrado que todavía tiene productos: hay que decir
  // a dónde se mudan antes de que desaparezca.
  const [categoryToEmpty, setCategoryToEmpty] = useState<Category | null>(null);
  const [moveTarget, setMoveTarget] = useState("");

  /*
   * El empleado ve la carta y puede quitar o devolver un producto al menú
   * cuando se acaba; todo lo demás — precio, receta, categorías, leches,
   * extras, fotos y borrado — sigue siendo de administración, porque cambia
   * lo que se cobra o lo que se descuenta.
   */
  const isAdmin = state.role === "admin";

  const activeProducts = state.products.filter((p) => p.active);
  const pausedCount = state.products.length - activeProducts.length;

  /*
   * Cuántas veces se ha vendido un producto, contado sobre las ventas que ya
   * están cargadas. Sirve para avisar antes de eliminarlo: borrarlo es seguro
   * (el histórico guarda su propia copia de cada renglón), pero quien lo borra
   * merece saber que había ventas de por medio.
   */
  const soldCount = (productId: string): number => {
    let n = 0;
    for (const order of state.orders) {
      if (order.status === "cancelado") continue;
      for (const item of order.items) {
        if (item.productId === productId) n += item.qty;
      }
    }
    return n;
  };
  const avgPrice = activeProducts.length
    ? Math.round(
        activeProducts.reduce((sum, p) => sum + p.price, 0) / activeProducts.length,
      )
    : 0;

  const withoutRecipe = state.products.filter((p) => p.active && !p.recipe.length);

  const visible =
    category === "todos"
      ? state.products
      : state.products.filter((p) => p.category === category);

  const categoryCount = (id: CategoryId) =>
    state.products.filter((p) => p.category === id).length;

  /*
   * Un producto tiene que nacer en alguna categoría: si no hay ninguna, el
   * botón de «nuevo producto» manda a crearla primero en vez de abrir un
   * formulario que no se podría guardar.
   */
  const newProduct = () => {
    const first = state.categories.find((c) => c.active) ?? state.categories[0];
    if (!first) {
      setCategoryForm({ label: "", emoji: CATEGORY_FALLBACK_EMOJI, active: true });
      notify(
        "Primero una categoría",
        "Cada producto va en una categoría. Crea la primera y seguimos.",
        "warn",
      );
      return;
    }
    setProductForm({ ...EMPTY_PRODUCT, category: first.id, recipe: [] });
  };

  const ingredientName = (id: string) =>
    state.ingredients.find((i) => i.id === id)?.name ?? "Insumo eliminado";
  // Un insumo por pieza con contenido (leche de 946 ml) se receta en ml o g.
  const ingredientUnit = (id: string) => {
    const ing = state.ingredients.find((i) => i.id === id);
    return (ing?.pieceSize ? ing.pieceUnit : ing?.unit) ?? "g";
  };

  const startEditingPrice = (p: Product) => {
    setEditingPriceId(p.id);
    setPriceDraft(String(p.price));
  };

  const commitPrice = (p: Product) => {
    if (!cancelEdit.current) {
      const value = Number(priceDraft);
      if (
        priceDraft.trim() !== "" &&
        Number.isFinite(value) &&
        value >= 0 &&
        value !== p.price
      ) {
        void submit(() => setProductPrice(p.id, value), {
          title: "Precio actualizado",
          detail: `${p.name}: ${money(value, currency)}`,
        });
      }
    }
    cancelEdit.current = false;
    setEditingPriceId(null);
  };

  const editProduct = (p: Product) => {
    setProductForm({
      id: p.id,
      name: p.name,
      category: p.category,
      price: p.price,
      desc: p.desc,
      emoji: p.emoji,
      active: p.active,
      popular: p.popular,
      mods: { ...p.mods },
      defaultMilkId: p.defaultMilkId,
      defaultTemperature: p.defaultTemperature,
      recipe: p.recipe.map((r) => ({
        ingredientId: r.ingredientId,
        qty: r.qty,
        temperature: r.temperature ?? null,
        services: r.services ?? null,
      })),
    });
  };

  const submitProduct = async () => {
    if (!productForm) return;
    const saved = await submit(() => saveProduct(productForm), {
      title: productForm.id ? "Producto actualizado" : "Producto creado",
      detail: productForm.name,
    });
    if (!saved) return;

    // `saveProduct` devuelve el id, así que la foto elegida antes de guardar
    // ya tiene a qué producto colgarse.
    if (productPhoto) {
      await uploadMedia(productPhoto, { purpose: "producto", productId: saved });
    }

    setProductPhoto(null);
    setProductForm(null);
  };

  const pickProductPhoto = (file: File | null) => {
    if (file && file.size > 25 * 1024 * 1024) {
      notify("Archivo demasiado grande", "El límite es 25 MB.", "warn");
      return;
    }
    setProductPhoto(file);
  };

  const closeProductForm = () => {
    setProductPhoto(null);
    setProductForm(null);
  };

  const submitCategory = async () => {
    if (!categoryForm) return;
    const saved = await submit(() => saveCategory(categoryForm), {
      title: categoryForm.id ? "Categoría actualizada" : "Categoría creada",
      detail: categoryForm.label,
    });
    if (saved) setCategoryForm(null);
  };

  /** Borrado con mudanza: los productos de la categoría pasan a otra. */
  const submitCategoryMove = async () => {
    if (!categoryToEmpty || !moveTarget) return;
    const target = state.categories.find((c) => c.id === moveTarget);
    const done = await submit(
      () => deleteCategory(categoryToEmpty.id, moveTarget),
      {
        title: "Categoría eliminada",
        detail: (data) =>
          `${data.moved} producto${data.moved === 1 ? "" : "s"} ahora en ${target?.label ?? moveTarget}`,
      },
    );
    if (done) {
      setCategoryToEmpty(null);
      setMoveTarget("");
    }
  };

  const askCategoryDelete = (c: Category) => {
    setCategoryToEmpty(c);
    setMoveTarget(state.categories.find((other) => other.id !== c.id)?.id ?? "");
  };

  const submitMilk = async () => {
    if (!milkForm) return;
    const saved = await submit(() => saveMilk(milkForm), {
      title: milkForm.id ? "Leche actualizada" : "Leche agregada",
      detail: milkForm.name,
    });
    if (saved) setMilkForm(null);
  };

  const submitExtra = async () => {
    if (!extraForm) return;
    const saved = await submit(() => saveExtra(extraForm), {
      title: extraForm.id ? "Extra actualizado" : "Extra agregado",
      detail: extraForm.name,
    });
    if (saved) setExtraForm(null);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Menú · sin tocar código"
        title="Productos"
        desc={
          isAdmin
            ? "Todo lo de cada producto en un solo lugar: precio, receta, empaque para aquí o para llevar y lo que se puede personalizar."
            : "Consulta la carta y quita del menú lo que se haya acabado. Precios, recetas y altas las lleva administración."
        }
        actions={
          isAdmin ? (
            <Button variant="matcha" onClick={newProduct}>
              + Nuevo producto
            </Button>
          ) : null
        }
      />

      {state.products.length === 0 ? (
        <EmptyState
          emoji="🍵"
          title="La carta está vacía"
          desc="Crea tu primer producto, o carga el catálogo sugerido de TomoMatcha desde Ajustes y ajústalo a tu gusto."
          action={
            isAdmin ? (
              <Button variant="matcha" onClick={newProduct}>
                Crear el primero
              </Button>
            ) : null
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat
              label="En el menú"
              value={activeProducts.length}
              hint="Visibles en el punto de venta"
              tone="matcha"
            />
            <Stat
              label="Pausados"
              value={pausedCount}
              hint={pausedCount ? "Ocultos temporalmente" : "Todo el menú activo"}
              tone={pausedCount ? "amber" : "neutral"}
            />
            <Stat
              label="Categorías"
              value={state.categories.length}
              hint={
                state.categories.length
                  ? state.categories
                      .slice(0, 3)
                      .map((c) => c.label)
                      .join(", ") + (state.categories.length > 3 ? "…" : "")
                  : "Aún no hay categorías"
              }
            />
            <Stat
              label="Precio promedio"
              value={money(avgPrice, currency)}
              hint="Solo productos activos"
            />
          </div>

          {/* ---------------------------- Filtro por categoría --------------------------- */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={category === "todos"}
              onClick={() => setCategory("todos")}
              className={cx(
                "focus-ring rounded-full px-4 py-2 text-xs font-extrabold transition",
                category === "todos"
                  ? "bg-ink text-paper"
                  : "border border-line bg-white text-muted hover:border-matcha hover:text-matcha-deep",
              )}
            >
              Todos
            </button>
            {state.categories.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={category === c.id}
                onClick={() => setCategory(c.id)}
                className={cx(
                  "focus-ring inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold transition",
                  category === c.id
                    ? "bg-ink text-paper"
                    : "border border-line bg-white text-muted hover:border-matcha hover:text-matcha-deep",
                  !c.active && category !== c.id && "opacity-60",
                )}
              >
                <span aria-hidden>{c.emoji}</span>
                {c.label}
                {!c.active ? (
                  <span className="text-[10px] font-bold opacity-70">oculta</span>
                ) : null}
              </button>
            ))}
          </div>

          {/* Sin receta el producto se vende y no descuenta nada: se avisa junto. */}
          {isAdmin && state.flags.inventario && withoutRecipe.length ? (
            <div className="rounded-2xl border border-amber/40 bg-amber/5 px-4 py-3 text-xs leading-5 text-ink">
              <span className="font-extrabold">
                {withoutRecipe.length === 1
                  ? "1 producto del menú no tiene receta"
                  : `${withoutRecipe.length} productos del menú no tienen receta`}
              </span>{" "}
              y al venderse no descuentan inventario: {withoutRecipe.map((p) => p.name).join(", ")}.
            </div>
          ) : null}

          {/* -------------------------------- Lista -------------------------------- */}
          <div className="space-y-2.5">
            {visible.map((p) => {
              const isOpen = !!expanded[p.id];
              return (
                <Card key={p.id} className={cx("transition", !p.active && "opacity-60")}>
                  <div className="flex items-start gap-3">
                    <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl2 bg-matcha-mist text-2xl">
                      <MediaImage
                        objectKey={p.imageKey}
                        alt=""
                        className="h-full w-full object-cover"
                        fallback={<span aria-hidden>{p.emoji}</span>}
                      />
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-extrabold text-ink">{p.name}</p>
                        <Badge tone="neutral">
                          {categoryLabel(state.categories, p.category)}
                        </Badge>
                        {p.popular ? <Badge tone="matcha">Popular</Badge> : null}
                        {!p.active ? (
                          <Badge tone="danger">Fuera del menú</Badge>
                        ) : null}
                        {p.recipe.length === 0 && state.flags.inventario ? (
                          <Badge tone="amber">Sin receta</Badge>
                        ) : null}
                      </div>
                      {p.desc ? (
                        <p className="mt-0.5 text-xs text-muted">{p.desc}</p>
                      ) : null}
                    </div>

                    <div className="flex shrink-0 items-center gap-3">
                      {editingPriceId === p.id ? (
                        <input
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          autoFocus
                          aria-label={`Nuevo precio de ${p.name}`}
                          value={priceDraft}
                          onChange={(e) => {
                            const text = numericText(e.target.value);
                            if (text !== null) setPriceDraft(text);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") e.currentTarget.blur();
                            if (e.key === "Escape") {
                              cancelEdit.current = true;
                              e.currentTarget.blur();
                            }
                          }}
                          onBlur={() => commitPrice(p)}
                          className="focus-ring w-24 rounded-full border border-matcha bg-white px-3 py-1.5 text-center text-sm font-extrabold text-ink"
                        />
                      ) : isAdmin ? (
                        <button
                          type="button"
                          aria-label={`Editar precio de ${p.name}`}
                          onClick={() => startEditingPrice(p)}
                          className="focus-ring rounded-full border border-line bg-white px-3.5 py-1.5 text-sm font-extrabold text-ink transition hover:border-matcha hover:text-matcha-deep"
                        >
                          {money(p.price, currency)}
                        </button>
                      ) : (
                        <span className="rounded-full border border-line bg-paper px-3.5 py-1.5 text-sm font-extrabold text-ink">
                          {money(p.price, currency)}
                        </span>
                      )}
                      <Toggle
                        checked={p.active}
                        disabled={busy}
                        onChange={() =>
                          void submit(() => toggleProduct(p.id), { silent: true })
                        }
                        label={`${p.name} disponible en el menú`}
                      />
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={`receta-${p.id}`}
                      onClick={() =>
                        setExpanded((e) => ({ ...e, [p.id]: !e[p.id] }))
                      }
                      className="focus-ring inline-flex items-center gap-1.5 rounded-full text-xs font-extrabold text-matcha-deep hover:underline"
                    >
                      Receta y opciones
                      <span
                        aria-hidden
                        className={cx(
                          "inline-block transition-transform",
                          isOpen && "rotate-180",
                        )}
                      >
                        ▾
                      </span>
                    </button>
                    {isAdmin ? (
                      <>
                        <span className="text-line" aria-hidden>
                          ·
                        </span>
                        <button
                          type="button"
                          onClick={() => editProduct(p)}
                          className="focus-ring rounded-full text-xs font-extrabold text-muted hover:text-ink"
                        >
                          Editar producto
                        </button>
                      </>
                    ) : null}
                  </div>

                  {isOpen ? (
                    <div
                      id={`receta-${p.id}`}
                      className="animate-rise mt-3 grid gap-5 border-t border-line pt-4 md:grid-cols-2"
                    >
                      <div>
                        <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-muted">
                          Receta
                        </p>
                        {p.recipe.length ? (
                          <ul className="mt-2 space-y-1.5 text-sm">
                            {p.recipe.map((r, idx) => (
                              <li
                                key={`${p.id}-${r.ingredientId}-${idx}`}
                                className="flex items-center justify-between gap-3"
                              >
                                <span className="min-w-0 truncate font-bold text-ink">
                                  {r.ingredientId === "milk"
                                    ? "Leche elegida por el cliente"
                                    : ingredientName(r.ingredientId)}
                                  {r.temperature ? (
                                    <span className="ml-2 rounded-full bg-cream px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-muted">
                                      {TEMP_LABEL[r.temperature]}
                                    </span>
                                  ) : null}
                                  {servicesLabel(r) ? (
                                    <span className="ml-2 rounded-full bg-matcha-mist px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-matcha-deep">
                                      {servicesLabel(r)}
                                    </span>
                                  ) : null}
                                </span>
                                <span className="shrink-0 text-xs font-extrabold text-muted">
                                  {unitLabel(
                                    r.qty,
                                    r.ingredientId === "milk"
                                      ? "ml"
                                      : ingredientUnit(r.ingredientId),
                                  )}
                                </span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="mt-2 text-xs leading-5 text-muted">
                            Sin receta: este producto no descuenta inventario al
                            venderse. Edítalo para agregarle insumos.
                          </p>
                        )}

                        <div
                          className={cx(
                            "mt-4 flex-wrap items-center gap-2 border-t border-line pt-3",
                            isAdmin ? "flex" : "hidden",
                          )}
                        >
                          <ImageUpload
                            target={{ purpose: "producto", productId: p.id }}
                            label={p.imageKey ? "Cambiar foto" : "Subir foto"}
                            compact
                          />
                          {p.imageKey ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={busy}
                              onClick={() =>
                                void submit(() => removeProductImage(p.id), {
                                  title: "Foto quitada",
                                })
                              }
                            >
                              Quitar foto
                            </Button>
                          ) : null}
                        </div>
                      </div>

                      <div className={isAdmin ? undefined : "hidden"}>
                        <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-muted">
                          Personalización
                        </p>
                        <div className="mt-2 grid grid-cols-2 gap-2">
                          {MOD_KEYS.map((mod) => (
                            <div
                              key={mod}
                              className="flex items-center justify-between gap-2 rounded-xl2 border border-line bg-paper px-3 py-2"
                            >
                              <span className="text-xs font-bold text-ink">
                                {MOD_LABELS[mod]}
                              </span>
                              <Toggle
                                checked={p.mods[mod]}
                                disabled={busy}
                                onChange={(value) =>
                                  void submit(
                                    () => setProductMod(p.id, mod, value),
                                    { silent: true },
                                  )
                                }
                                label={`Permitir ${MOD_LABELS[mod].toLowerCase()} en ${p.name}`}
                              />
                            </div>
                          ))}
                        </div>

                        <div className="mt-4 border-t border-line pt-3">
                          <ConfirmButton
                            label="Eliminar producto"
                            confirmLabel="Sí, eliminar"
                            question={
                              soldCount(p.id)
                                ? `Se vendió ${soldCount(p.id)} ${soldCount(p.id) === 1 ? "vez" : "veces"}. Los tickets y reportes lo conservan.`
                                : "Se quita del menú y de las recetas."
                            }
                            disabled={busy}
                            onConfirm={() =>
                              void submit(() => deleteProduct(p.id), {
                                title: "Producto eliminado",
                                detail: (data) =>
                                  data.sold > 0
                                    ? `${p.name} · sus ${data.sold} venta${data.sold === 1 ? "" : "s"} siguen en el histórico`
                                    : p.name,
                              })
                            }
                          />
                        </div>
                      </div>
                    </div>
                  ) : null}
                </Card>
              );
            })}
            {!visible.length ? (
              <p className="rounded-xl2 border border-dashed border-line px-4 py-10 text-center text-sm text-muted">
                No hay productos en esta categoría todavía.
              </p>
            ) : null}
          </div>
        </>
      )}

      {/*
       * Catálogo global: categorías, leches y extras. Cambia lo que se puede
       * pedir y lo que cuesta, así que no se le muestra al empleado.
       */}
      {isAdmin ? (
        <>
        {/* ------------------------------- Categorías -------------------------------- */}
        <Card>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="eyebrow">Secciones de la carta</p>
              <h2 className="display mt-1 text-xl text-ink">Categorías</h2>
              <p className="mt-1 max-w-lg text-xs leading-5 text-muted">
                La carta no está casada con el café: crea las secciones que vendas
                — mercancía, matcha para llevar, temporada — y ordénalas como
                quieres verlas en el punto de venta.
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                setCategoryForm({
                  label: "",
                  emoji: CATEGORY_FALLBACK_EMOJI,
                  active: true,
                })
              }
            >
              + Nueva categoría
            </Button>
          </div>

          <ul className="mt-5 space-y-2.5">
            {state.categories.map((c, index) => {
              const count = categoryCount(c.id);
              return (
                <li
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl2 border border-line bg-paper px-3 py-2.5"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="flex shrink-0 flex-col">
                      <button
                        type="button"
                        disabled={busy || index === 0}
                        aria-label={`Subir ${c.label}`}
                        onClick={() =>
                          void submit(() => moveCategory(c.id, "arriba"), {
                            silent: true,
                          })
                        }
                        className="focus-ring rounded text-[11px] leading-4 text-muted hover:text-ink disabled:opacity-30"
                      >
                        ▲
                      </button>
                      <button
                        type="button"
                        disabled={busy || index === state.categories.length - 1}
                        aria-label={`Bajar ${c.label}`}
                        onClick={() =>
                          void submit(() => moveCategory(c.id, "abajo"), {
                            silent: true,
                          })
                        }
                        className="focus-ring rounded text-[11px] leading-4 text-muted hover:text-ink disabled:opacity-30"
                      >
                        ▼
                      </button>
                    </div>

                    <span className="text-xl" aria-hidden>
                      {c.emoji}
                    </span>

                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-ink">
                        {c.label}
                        {!c.active ? <Badge tone="danger">Oculta</Badge> : null}
                      </p>
                      <p className="text-[11px] text-muted">
                        {count
                          ? `${count} producto${count === 1 ? "" : "s"}`
                          : "Sin productos todavía"}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setCategoryForm({
                              id: c.id,
                              label: c.label,
                              emoji: c.emoji,
                              active: c.active,
                            })
                          }
                          className="focus-ring rounded-full text-[11px] font-extrabold text-muted hover:text-ink"
                        >
                          Editar
                        </button>
                        {count ? (
                          <button
                            type="button"
                            disabled={busy || state.categories.length < 2}
                            onClick={() => askCategoryDelete(c)}
                            className="focus-ring rounded-full text-[11px] font-extrabold text-danger hover:opacity-80 disabled:opacity-40"
                          >
                            Eliminar…
                          </button>
                        ) : (
                          <ConfirmButton
                            label="Eliminar"
                            confirmLabel="Sí"
                            disabled={busy}
                            onConfirm={() =>
                              void submit(() => deleteCategory(c.id), {
                                title: "Categoría eliminada",
                                detail: c.label,
                              })
                            }
                          />
                        )}
                      </div>
                    </div>
                  </div>

                  <Toggle
                    checked={c.active}
                    disabled={busy}
                    onChange={() =>
                      void submit(() => toggleCategory(c.id), { silent: true })
                    }
                    label={`Ofrecer la categoría ${c.label}`}
                  />
                </li>
              );
            })}
            {!state.categories.length ? (
              <li className="rounded-xl2 border border-dashed border-line px-4 py-8 text-center text-xs leading-5 text-muted">
                Sin categorías: crea la primera para poder dar de alta productos.
              </li>
            ) : null}
          </ul>

          <p className="mt-4 text-[11px] leading-5 text-muted">
            Una categoría oculta deja de ofrecerse — no sale como filtro en el
            punto de venta ni como opción al crear un producto — pero lo que ya
            está dentro se sigue vendiendo. Para sacar productos del menú, páusalos
            uno a uno.
          </p>
        </Card>

        {/* --------------------- Opciones globales de personalización --------------------- */}
        <Card>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="eyebrow">Opciones globales</p>
              <h2 className="display mt-1 text-xl text-ink">
                Leches y extras de toda la carta
              </h2>
              <p className="mt-1 max-w-lg text-xs leading-5 text-muted">
                Lo que enciendas aquí aparece como opción en cada bebida que lo
                permita, y descuenta el insumo que le asocies.
              </p>
            </div>
          </div>

          <div className="mt-5 grid gap-6 md:grid-cols-2">
            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-muted">
                  Leches
                </p>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setMilkForm({
                      name: "",
                      surcharge: 0,
                      ingredientId: null,
                      available: true,
                    })
                  }
                >
                  + Agregar
                </Button>
              </div>
              <ul className="mt-3 space-y-2.5">
                {state.milks.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-ink">
                        {m.name}
                        {m.surcharge > 0 ? (
                          <span className="text-xs font-extrabold text-matcha-deep">
                            +{money(m.surcharge, currency)}
                          </span>
                        ) : null}
                        {!m.available ? <Badge tone="danger">Apagada</Badge> : null}
                      </p>
                      <p className="text-[11px] text-muted">
                        {m.ingredientId
                          ? `Descuenta: ${ingredientName(m.ingredientId)}`
                          : "No descuenta inventario"}
                      </p>
                      <div className="mt-1 flex gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setMilkForm({
                              id: m.id,
                              name: m.name,
                              surcharge: m.surcharge,
                              ingredientId: m.ingredientId,
                              available: m.available,
                            })
                          }
                          className="focus-ring rounded-full text-[11px] font-extrabold text-muted hover:text-ink"
                        >
                          Editar
                        </button>
                        <ConfirmButton
                          label="Eliminar"
                          confirmLabel="Sí"
                          disabled={busy}
                          onConfirm={() =>
                            void submit(() => deleteMilk(m.id), {
                              title: "Leche eliminada",
                              detail: m.name,
                            })
                          }
                        />
                      </div>
                    </div>
                    <Toggle
                      checked={m.available}
                      disabled={busy}
                      onChange={() =>
                        void submit(() => toggleMilk(m.id), { silent: true })
                      }
                      label={`Leche ${m.name} disponible en el menú`}
                    />
                  </li>
                ))}
                {!state.milks.length ? (
                  <li className="text-xs leading-5 text-muted">
                    Sin leches registradas: las bebidas con opción de leche no
                    mostrarán alternativas.
                  </li>
                ) : null}
              </ul>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-muted">
                  Extras
                </p>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setExtraForm({
                      name: "",
                      price: 0,
                      available: true,
                      recipe: [],
                    })
                  }
                >
                  + Agregar
                </Button>
              </div>
              <ul className="mt-3 space-y-2.5">
                {state.extras.map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-ink">
                        {e.name}
                        <span className="text-xs font-extrabold text-matcha-deep">
                          +{money(e.price, currency)}
                        </span>
                        {!e.available ? <Badge tone="danger">Apagado</Badge> : null}
                      </p>
                      <p className="text-[11px] text-muted">
                        {e.recipe.length
                          ? `Descuenta: ${e.recipe
                              .map((r) => ingredientName(r.ingredientId))
                              .join(", ")}`
                          : "Sin receta asociada"}
                      </p>
                      <div className="mt-1 flex gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setExtraForm({
                              id: e.id,
                              name: e.name,
                              price: e.price,
                              available: e.available,
                              recipe: e.recipe.map((r) => ({
                                ingredientId: r.ingredientId,
                                qty: r.qty,
                              })),
                            })
                          }
                          className="focus-ring rounded-full text-[11px] font-extrabold text-muted hover:text-ink"
                        >
                          Editar
                        </button>
                        <ConfirmButton
                          label="Eliminar"
                          confirmLabel="Sí"
                          disabled={busy}
                          onConfirm={() =>
                            void submit(() => deleteExtra(e.id), {
                              title: "Extra eliminado",
                              detail: e.name,
                            })
                          }
                        />
                      </div>
                    </div>
                    <Toggle
                      checked={e.available}
                      disabled={busy}
                      onChange={() =>
                        void submit(() => toggleExtra(e.id), { silent: true })
                      }
                      label={`Extra ${e.name} disponible en el menú`}
                    />
                  </li>
                ))}
                {!state.extras.length ? (
                  <li className="text-xs leading-5 text-muted">
                    Sin extras registrados.
                  </li>
                ) : null}
              </ul>
            </div>
          </div>
        </Card>
        </>
      ) : null}

      {/* ---------------------------- Modal de producto ---------------------------- */}
      <Modal
        open={!!productForm}
        onClose={closeProductForm}
        title={productForm?.id ? "Editar producto" : "Nuevo producto"}
        wide
      >
        {productForm ? (
          <ProductForm
            value={productForm}
            onChange={setProductForm}
            categories={state.categories}
            ingredients={state.ingredients}
            milks={state.milks}
            currency={currency}
            busy={busy}
            imageKey={
              state.products.find((p) => p.id === productForm.id)?.imageKey ?? null
            }
            photo={productPhoto}
            onPhotoChange={pickProductPhoto}
            mediaReady={state.media.configured}
            onCancel={closeProductForm}
            onSave={() => void submitProduct()}
          />
        ) : null}
      </Modal>

      {/* ---------------------------- Modal de categoría --------------------------- */}
      <Modal
        open={!!categoryForm}
        onClose={() => setCategoryForm(null)}
        title={categoryForm?.id ? "Editar categoría" : "Nueva categoría"}
      >
        {categoryForm ? (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-[1fr_7rem]">
              <Field label="Nombre">
                <Input
                  autoFocus
                  value={categoryForm.label}
                  maxLength={60}
                  onChange={(e) =>
                    setCategoryForm({ ...categoryForm, label: e.target.value })
                  }
                  placeholder="Ej. Mercancía"
                />
              </Field>
              <Field label="Emoji" hint="Se ve en el filtro">
                <Input
                  value={categoryForm.emoji ?? ""}
                  maxLength={8}
                  onChange={(e) =>
                    setCategoryForm({ ...categoryForm, emoji: e.target.value })
                  }
                  placeholder={CATEGORY_FALLBACK_EMOJI}
                  className="text-center text-lg"
                />
              </Field>
            </div>

            <label className="flex items-center justify-between gap-3 rounded-xl2 border border-line bg-paper px-4 py-2.5">
              <span className="text-xs font-bold text-ink">
                Ofrecer en el punto de venta
              </span>
              <Toggle
                checked={categoryForm.active}
                onChange={(v) =>
                  setCategoryForm({ ...categoryForm, active: v })
                }
                label="Ofrecer la categoría en el punto de venta"
              />
            </label>

            <p className="text-[11px] leading-5 text-muted">
              {categoryForm.id
                ? "El nombre se puede cambiar cuando quieras: los productos siguen donde están."
                : `Se guardará con el identificador «${slugifyCategory(categoryForm.label) || "categoria"}» (o parecido, si ya está ocupado). Ese identificador ya no cambia, aunque después le cambies el nombre.`}
            </p>

            <div className="flex justify-end gap-2 border-t border-line pt-4">
              <Button variant="ghost" onClick={() => setCategoryForm(null)}>
                Cancelar
              </Button>
              <Button
                variant="matcha"
                disabled={busy || !categoryForm.label.trim()}
                onClick={() => void submitCategory()}
              >
                {categoryForm.id ? "Guardar" : "Crear categoría"}
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* ------------------ Eliminar categoría con productos dentro ----------------- */}
      <Modal
        open={!!categoryToEmpty}
        onClose={() => setCategoryToEmpty(null)}
        title="Eliminar categoría"
      >
        {categoryToEmpty ? (
          <div className="space-y-4">
            <p className="text-sm leading-6 text-ink">
              «{categoryToEmpty.label}» tiene{" "}
              <strong>
                {categoryCount(categoryToEmpty.id)} producto
                {categoryCount(categoryToEmpty.id) === 1 ? "" : "s"}
              </strong>
              . No se pierden: dime a qué categoría pasan y se mudan antes de
              borrarla.
            </p>

            <Field label="Pasar los productos a">
              <Select
                value={moveTarget}
                onChange={(e) => setMoveTarget(e.target.value)}
              >
                {state.categories
                  .filter((c) => c.id !== categoryToEmpty.id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.emoji} {c.label}
                    </option>
                  ))}
              </Select>
            </Field>

            <div className="flex justify-end gap-2 border-t border-line pt-4">
              <Button variant="ghost" onClick={() => setCategoryToEmpty(null)}>
                Cancelar
              </Button>
              <Button
                variant="danger"
                disabled={busy || !moveTarget}
                onClick={() => void submitCategoryMove()}
              >
                Mudar y eliminar
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* ------------------------------ Modal de leche ----------------------------- */}
      <Modal
        open={!!milkForm}
        onClose={() => setMilkForm(null)}
        title={milkForm?.id ? "Editar leche" : "Nueva leche"}
      >
        {milkForm ? (
          <div className="space-y-4">
            <Field label="Nombre">
              <Input
                autoFocus
                value={milkForm.name}
                maxLength={80}
                onChange={(e) => setMilkForm({ ...milkForm, name: e.target.value })}
                placeholder="Ej. Avena"
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Cargo extra" hint="0 si no cuesta más">
                <NumberInput
                  value={milkForm.surcharge}
                  onValueChange={(v) =>
                    setMilkForm({ ...milkForm, surcharge: v ?? 0 })
                  }
                />
              </Field>
              <Field
                label="Insumo que descuenta"
                hint="Déjalo vacío si se prepara en agua"
              >
                <Select
                  value={milkForm.ingredientId ?? ""}
                  onChange={(e) =>
                    setMilkForm({
                      ...milkForm,
                      ingredientId: e.target.value || null,
                    })
                  }
                >
                  <option value="">No descuenta inventario</option>
                  {state.ingredients.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({i.unit})
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <div className="flex gap-2 pt-2">
              <Button
                variant="ghost"
                className="flex-1"
                onClick={() => setMilkForm(null)}
              >
                Cancelar
              </Button>
              <Button
                variant="matcha"
                className="flex-1"
                disabled={busy || !milkForm.name.trim()}
                onClick={() => void submitMilk()}
              >
                Guardar
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* ------------------------------ Modal de extra ----------------------------- */}
      <Modal
        open={!!extraForm}
        onClose={() => setExtraForm(null)}
        title={extraForm?.id ? "Editar extra" : "Nuevo extra"}
      >
        {extraForm ? (
          <div className="space-y-4">
            <Field label="Nombre">
              <Input
                autoFocus
                value={extraForm.name}
                maxLength={80}
                onChange={(e) =>
                  setExtraForm({ ...extraForm, name: e.target.value })
                }
                placeholder="Ej. Shot extra de espresso"
              />
            </Field>
            <Field label="Precio">
              <NumberInput
                value={extraForm.price}
                onValueChange={(v) =>
                  setExtraForm({ ...extraForm, price: v ?? 0 })
                }
              />
            </Field>

            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-muted">
                Insumos que descuenta
              </p>
              <div className="mt-2 space-y-2">
                {extraForm.recipe.map((row, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <Select
                      aria-label="Insumo"
                      value={row.ingredientId}
                      onChange={(e) => {
                        const recipe = [...extraForm.recipe];
                        recipe[idx] = { ...row, ingredientId: e.target.value };
                        setExtraForm({ ...extraForm, recipe });
                      }}
                    >
                      {state.ingredients.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.name} ({i.pieceSize ? i.pieceUnit : i.unit})
                        </option>
                      ))}
                    </Select>
                    <NumberInput
                      aria-label="Cantidad"
                      value={row.qty}
                      onValueChange={(v) => {
                        const recipe = [...extraForm.recipe];
                        recipe[idx] = { ...row, qty: v ?? 0 };
                        setExtraForm({ ...extraForm, recipe });
                      }}
                      className="w-24 shrink-0"
                    />
                    <button
                      type="button"
                      aria-label="Quitar insumo"
                      onClick={() =>
                        setExtraForm({
                          ...extraForm,
                          recipe: extraForm.recipe.filter((_, i) => i !== idx),
                        })
                      }
                      className="focus-ring shrink-0 rounded-full p-2 text-muted hover:bg-cream hover:text-danger"
                    >
                      ✕
                    </button>
                  </div>
                ))}
                {state.ingredients.length ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setExtraForm({
                        ...extraForm,
                        recipe: [
                          ...extraForm.recipe,
                          { ingredientId: state.ingredients[0].id, qty: 1 },
                        ],
                      })
                    }
                  >
                    + Agregar insumo
                  </Button>
                ) : (
                  <p className="text-xs text-muted">
                    Registra insumos en Inventario para poder asociarlos.
                  </p>
                )}
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <Button
                variant="ghost"
                className="flex-1"
                onClick={() => setExtraForm(null)}
              >
                Cancelar
              </Button>
              <Button
                variant="matcha"
                className="flex-1"
                disabled={busy || !extraForm.name.trim()}
                onClick={() => void submitExtra()}
              >
                Guardar
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

/* ------------------------- Selector de archivo simple ------------------------- */

/**
 * Elige un archivo sin subirlo: la subida ocurre al guardar, cuando ya existe
 * el producto al que se le puede colgar la foto.
 */
function FilePickButton({
  label,
  disabled,
  onPick,
}: {
  label: string;
  disabled?: boolean;
  onPick: (file: File | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <span className="inline-flex items-center">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(e) => {
          onPick(e.target.files?.[0] ?? null);
          e.target.value = "";
        }}
      />
      <Button
        variant="ghost"
        size="sm"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
      >
        {label}
      </Button>
    </span>
  );
}

/* --------------------------- Formulario de producto --------------------------- */

function ProductForm({
  value,
  onChange,
  categories,
  ingredients,
  milks,
  currency,
  busy,
  imageKey,
  photo,
  onPhotoChange,
  mediaReady,
  onCancel,
  onSave,
}: {
  value: ProductInput;
  onChange: (next: ProductInput) => void;
  categories: Category[];
  ingredients: {
    id: string;
    name: string;
    unit: string;
    isPackaging: boolean;
    toGoOnly: boolean;
    pieceSize: number | null;
    pieceUnit: "ml" | "g" | null;
  }[];
  milks: MilkOption[];
  currency: string;
  busy: boolean;
  /** Foto ya guardada del producto (sólo al editar). */
  imageKey: string | null;
  /** Archivo elegido en este formulario y todavía sin subir. */
  photo: File | null;
  onPhotoChange: (file: File | null) => void;
  /** R2 configurado: sin esto no se puede subir nada. */
  mediaReady: boolean;
  onCancel: () => void;
  onSave: () => void;
}) {
  const hasMilkLine = value.recipe.some((r) => r.ingredientId === "milk");

  /*
   * Cantidades que casi siempre son un error de captura. El Pasaporte se dio
   * de alta con 41 por venta (era la existencia) y descontó 123 en tres ventas.
   * Solo avisa: puede haber un producto que de verdad lleve tanto.
   */
  const oddQty = (row: ProductInput["recipe"][number]): string | null => {
    const ing = ingredients.find((i) => i.id === row.ingredientId);
    const unit = row.ingredientId === "milk" ? "ml" : ing?.pieceSize ? ing.pieceUnit : ing?.unit;
    if (unit === "pza" && row.qty > 3) {
      return `Cada venta va a descontar ${row.qty} piezas. Aquí va lo que lleva un producto, no lo que hay en existencia.`;
    }
    if ((unit === "ml" || unit === "g") && row.qty > 1000) {
      return `Cada venta va a descontar ${row.qty} ${unit}. Revisa que sea lo que lleva un solo producto.`;
    }
    return null;
  };

  // El precio se escribe como texto para poder borrarlo por completo; al
  // guardar se manda el número. Sin esto el 0 se queda pegado en el campo.
  const [priceText, setPriceText] = useState(
    value.price === 0 && !value.id ? "" : String(value.price),
  );

  // Vista previa local del archivo elegido; se libera al cambiarlo o cerrar.
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    if (!photo) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
        <Field label="Nombre">
          <Input
            autoFocus
            value={value.name}
            maxLength={120}
            onChange={(e) => onChange({ ...value, name: e.target.value })}
            placeholder="Ej. Matcha Latte"
          />
        </Field>
        <Field label="Emoji" hint="Se usa si no hay foto">
          <Input
            value={value.emoji ?? ""}
            maxLength={8}
            onChange={(e) => onChange({ ...value, emoji: e.target.value })}
            className="w-20 text-center text-lg"
          />
        </Field>
      </div>

      {/* ---------------------------- Foto del producto ---------------------------- */}
      <div>
        <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-muted">
          Foto del producto
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <span className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-xl2 bg-matcha-mist text-2xl">
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={preview}
                alt=""
                className="h-full w-full object-cover"
              />
            ) : (
              <MediaImage
                objectKey={imageKey}
                alt=""
                className="h-full w-full object-cover"
                fallback={<span aria-hidden>{value.emoji || "🍵"}</span>}
              />
            )}
          </span>

          <div className="min-w-0 flex-1">
            {mediaReady ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <FilePickButton
                    label={photo || imageKey ? "Cambiar foto" : "Subir foto"}
                    disabled={busy}
                    onPick={onPhotoChange}
                  />
                  {photo ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() => onPhotoChange(null)}
                    >
                      Quitar la foto elegida
                    </Button>
                  ) : null}
                </div>
                <p className="mt-1.5 text-xs leading-5 text-muted">
                  {photo
                    ? `Se subirá al guardar: ${photo.name}`
                    : "JPG, PNG o WebP, hasta 25 MB. Si no hay foto se muestra el emoji."}
                </p>
              </>
            ) : (
              <p className="text-xs leading-5 text-muted">
                La carga de fotos está desactivada en este ambiente. Se muestra el
                emoji del producto.
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Categoría">
          <Select
            value={value.category}
            onChange={(e) => onChange({ ...value, category: e.target.value })}
          >
            {/*
              Las categorías ocultas no se ofrecen, salvo la del propio producto:
              editar un precio no tiene por qué mudarlo de sección sin avisar.
            */}
            {categories
              .filter((c) => c.active || c.id === value.category)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.emoji} {c.label}
                  {c.active ? "" : " · oculta"}
                </option>
              ))}
          </Select>
        </Field>
        <Field label={`Precio (${currency})`}>
          <Input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            value={priceText}
            onChange={(e) => {
              const text = numericText(e.target.value);
              if (text === null) return;
              setPriceText(text);
              const parsed = Number(text);
              onChange({
                ...value,
                price: text.trim() === "" || !Number.isFinite(parsed) ? 0 : parsed,
              });
            }}
          />
        </Field>
      </div>

      <Field label="Descripción" hint="Aparece en el punto de venta">
        <Textarea
          rows={2}
          maxLength={300}
          value={value.desc ?? ""}
          onChange={(e) => onChange({ ...value, desc: e.target.value })}
          placeholder="Matcha grado latte batido con leche cremosa."
        />
      </Field>

      <div className="grid gap-2 sm:grid-cols-2">
        <label className="flex items-center justify-between gap-3 rounded-xl2 border border-line bg-paper px-4 py-2.5">
          <span className="text-xs font-bold text-ink">Activo en el menú</span>
          <Toggle
            checked={value.active}
            onChange={(v) => onChange({ ...value, active: v })}
            label="Activo en el menú"
          />
        </label>
        <label className="flex items-center justify-between gap-3 rounded-xl2 border border-line bg-paper px-4 py-2.5">
          <span className="text-xs font-bold text-ink">Marcar como popular</span>
          <Toggle
            checked={value.popular}
            onChange={(v) => onChange({ ...value, popular: v })}
            label="Marcar como popular"
          />
        </label>
      </div>

      <div>
        <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-muted">
          Personalización permitida
        </p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {MOD_KEYS.map((mod) => (
            <label
              key={mod}
              className="flex items-center justify-between gap-2 rounded-xl2 border border-line bg-paper px-3 py-2"
            >
              <span className="text-xs font-bold text-ink">{MOD_LABELS[mod]}</span>
              <Toggle
                checked={value.mods[mod]}
                disabled={mod === "milk" && hasMilkLine}
                onChange={(v) =>
                  onChange({ ...value, mods: { ...value.mods, [mod]: v } })
                }
                label={MOD_LABELS[mod]}
              />
            </label>
          ))}
        </div>
        {hasMilkLine ? (
          <p className="mt-2 text-xs leading-5 text-muted">
            La receta usa «leche elegida», así que la opción de leche queda
            encendida.
          </p>
        ) : null}
        {value.mods.milk || value.mods.temperature ? (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {value.mods.milk ? (
              <Field label="Leche que sale elegida" hint="En la caja se puede cambiar">
                <Select
                  value={value.defaultMilkId ?? ""}
                  onChange={(e) => onChange({ ...value, defaultMilkId: e.target.value || null })}
                >
                  <option value="">La primera de la lista</option>
                  {milks
                    .filter((m) => m.available || m.id === value.defaultMilkId)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                        {m.surcharge > 0 ? ` (+${m.surcharge})` : ""}
                        {m.available ? "" : " · apagada"}
                      </option>
                    ))}
                </Select>
              </Field>
            ) : null}
            {value.mods.temperature ? (
              <Field label="Temperatura que sale elegida" hint="En la caja se puede cambiar">
                <Select
                  value={value.defaultTemperature ?? "caliente"}
                  onChange={(e) =>
                    onChange({
                      ...value,
                      defaultTemperature: e.target.value === "frio" ? "frio" : "caliente",
                    })
                  }
                >
                  <option value="caliente">Caliente</option>
                  <option value="frio">Frío</option>
                </Select>
              </Field>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* --------------------------------- Receta --------------------------------- */}
      <div className="border-t border-line pt-4">
        <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-muted">
          Receta · lo que descuenta cada venta
        </p>
        <div className="mt-2 space-y-2">
          {value.recipe.map((row, idx) => {
            const unit =
              row.ingredientId === "milk"
                ? "ml"
                : (() => {
                    const ing = ingredients.find((i) => i.id === row.ingredientId);
                    return (ing?.pieceSize ? ing.pieceUnit : ing?.unit) ?? "g";
                  })();
            const canTag = value.mods.temperature && row.ingredientId !== "milk";
            return (
              <div key={idx} className="flex flex-wrap items-center gap-2 border-b border-line pb-2 last-of-type:border-b-0">
                <Select
                  aria-label="Insumo de la receta"
                  className="!w-auto min-w-0 flex-1 basis-52"
                  value={row.ingredientId}
                  onChange={(e) => {
                    const recipe = [...value.recipe];
                    recipe[idx] = {
                      ...row,
                      ingredientId: e.target.value,
                      // La leche nunca depende de frío o caliente.
                      temperature: e.target.value === "milk" ? null : row.temperature,
                      services: defaultServices(ingredients.find((i) => i.id === e.target.value)),
                    };
                    const usesMilk = recipe.some((r) => r.ingredientId === "milk");
                    onChange({
                      ...value,
                      recipe,
                      mods: usesMilk
                        ? { ...value.mods, milk: true }
                        : value.mods,
                    });
                  }}
                >
                  <option value="milk">Leche elegida por el cliente</option>
                  {ingredients.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({i.pieceSize ? i.pieceUnit : i.unit})
                    </option>
                  ))}
                </Select>
                <span className="inline-flex shrink-0 items-center gap-1">
                  <NumberInput
                    aria-label="Cantidad"
                    value={row.qty}
                    onValueChange={(v) => {
                      const recipe = [...value.recipe];
                      recipe[idx] = { ...row, qty: v ?? 0 };
                      onChange({ ...value, recipe });
                    }}
                    className="!w-24"
                  />
                  <span className="w-8 text-xs font-bold text-muted">{unit}</span>
                </span>
                {canTag ? (
                  <Select
                    aria-label="Cuándo se usa"
                    value={row.temperature ?? ""}
                    onChange={(e) => {
                      const recipe = [...value.recipe];
                      recipe[idx] = {
                        ...row,
                        temperature: (e.target.value || null) as RecipeInput["temperature"],
                      };
                      onChange({ ...value, recipe });
                    }}
                    className="!w-auto shrink-0"
                  >
                    <option value="">Siempre</option>
                    <option value="frio">Solo frío</option>
                    <option value="caliente">Solo caliente</option>
                  </Select>
                ) : null}
                <button
                  type="button"
                  aria-label="Quitar renglón"
                  onClick={() => {
                    const recipe = value.recipe.filter((_, i) => i !== idx);
                    onChange({ ...value, recipe });
                  }}
                  className="focus-ring shrink-0 rounded-full p-2 text-muted hover:bg-cream hover:text-danger"
                >
                  ✕
                </button>
                <div
                  role="group"
                  aria-label="Se descuenta cuando es"
                  className="flex basis-full flex-wrap items-center gap-1.5 pb-1"
                >
                  <span className="text-[11px] font-bold text-muted">Se descuenta en:</span>
                  {SERVICE_CHIPS.map((chip) => {
                    const current = servicesOf(row);
                    const on = current.includes(chip.id);
                    return (
                      <button
                        key={chip.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => {
                          const next = on ? current.filter((x) => x !== chip.id) : [...current, chip.id];
                          if (!next.length) return; // al menos un modo
                          const recipe = [...value.recipe];
                          recipe[idx] = {
                            ...row,
                            services: next.length === SERVICE_CHIPS.length ? null : next,
                          };
                          onChange({ ...value, recipe });
                        }}
                        className={cx(
                          "focus-ring rounded-full border px-2.5 py-1 text-[11px] font-extrabold transition",
                          on
                            ? "border-matcha-deep bg-matcha-mist text-matcha-deep"
                            : "border-line bg-white text-muted line-through hover:border-matcha",
                        )}
                      >
                        {chip.label}
                      </button>
                    );
                  })}
                </div>
                {oddQty(row) ? (
                  <p className="basis-full pb-1 text-xs font-bold text-danger">⚠ {oddQty(row)}</p>
                ) : null}
              </div>
            );
          })}

          {ingredients.length || !hasMilkLine ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                const nextId = !hasMilkLine
                  ? "milk"
                  : (ingredients.find(
                      (i) => !value.recipe.some((r) => r.ingredientId === i.id),
                    )?.id ?? ingredients[0]?.id);
                if (!nextId) return;
                onChange({
                  ...value,
                  recipe: [
                    ...value.recipe,
                    {
                      ingredientId: nextId,
                      qty: 1,
                      services: nextId === "milk" ? null : defaultServices(ingredients.find((i) => i.id === nextId)),
                    },
                  ],
                  mods:
                    nextId === "milk"
                      ? { ...value.mods, milk: true }
                      : value.mods,
                });
              }}
            >
              + Agregar renglón
            </Button>
          ) : null}

          {value.recipe.length ? (
            <p className="text-xs leading-5 text-muted">
              «Se descuenta en» decide el empaque: apaga «Aquí» en el vaso, la tapa
              y el popote si para comer aquí se sirve en loza. Lo tachado no se
              descuenta en ese modo.
            </p>
          ) : null}

          {value.mods.temperature && value.recipe.some((r) => r.ingredientId !== "milk") ? (
            <p className="text-xs leading-5 text-muted">
              «Solo frío» y «Solo caliente» sirven para el empaque: el vaso y la
              tapa que corresponden se descuentan según lo que se pidió.
            </p>
          ) : null}

          {!ingredients.length ? (
            <p className="text-xs leading-5 text-muted">
              Registra insumos en Inventario para poder armar recetas. Sin receta,
              el producto se vende pero no descuenta nada.
            </p>
          ) : null}
        </div>
      </div>

      <div className="flex gap-2 border-t border-line pt-4">
        <Button variant="ghost" className="flex-1" onClick={onCancel}>
          Cancelar
        </Button>
        <Button
          variant="matcha"
          className="flex-1"
          disabled={busy || !value.name.trim()}
          onClick={onSave}
        >
          {value.id ? "Guardar cambios" : "Crear producto"}
        </Button>
      </div>
    </div>
  );
}
