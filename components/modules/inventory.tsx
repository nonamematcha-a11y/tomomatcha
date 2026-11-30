"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  adjustStock,
  countStock,
  deleteIngredient,
  ingredientHistory,
  receivePurchase,
  saveIngredient,
  setStock,
  stockUsage,
  type IngredientInput,
} from "@/lib/actions";
import { saveProduct } from "@/lib/actions-admin";
import { useDerived, useStore } from "@/lib/store";
import { dayKeyLabel, money, shortDate, time, unitLabel, weekday } from "@/lib/format";
import {
  PROJECTION_DAYS,
  stockLevel,
  type Ingredient,
  type IngredientMovement,
  type StockLevel,
  type Unit,
} from "@/lib/types";
import {
  Badge,
  Button,
  ConfirmButton,
  EmptyState,
  FlagGate,
  Input,
  Modal,
  PageHeader,
  Select,
  Stat,
  cx,
  numericText,
} from "@/components/ui";

/* ------------------------------- Utilidades ---------------------------------- */

type StockFilter = "todos" | "alerta" | "ok";

const LEVEL_META: Record<
  StockLevel,
  { label: string; tone: "danger" | "amber" | "matcha"; bar: string }
> = {
  critico: { label: "Crítico", tone: "danger", bar: "bg-danger" },
  resurtir: { label: "Resurtir", tone: "amber", bar: "bg-amber" },
  ok: { label: "En orden", tone: "matcha", bar: "bg-matcha" },
};

const FILTERS: { id: StockFilter; label: string }[] = [
  { id: "todos", label: "Todos" },
  { id: "alerta", label: "En alerta" },
  { id: "ok", label: "Correctos" },
];

function ratioFor(ing: Ingredient): number {
  return ing.stock / Math.max(ing.min, 1);
}

/**
 * Cuántos días alcanza la existencia. El consumo diario sale de lo que de
 * verdad se gastó en los últimos días (ventas y preparados, menos
 * devoluciones); si todavía no hay movimientos, del uso semanal capturado a
 * mano, y se marca como estimado.
 */
interface Projection {
  daily: number;
  measured: boolean;
  days: number | null;
  /** Cuánto comprar para cubrir una semana más el umbral, o llegar al objetivo. */
  suggested: number;
}

function projectionFor(ing: Ingredient, used: number | undefined): Projection {
  const measured = (used ?? 0) > 0;
  const daily = measured ? (used ?? 0) / PROJECTION_DAYS : ing.weeklyUse / 7;
  const days = daily > 0 ? Math.max(0, ing.stock) / daily : null;
  const target = Math.max(ing.parLevel ?? 0, daily * 7 + ing.min);
  const suggested = Math.max(0, Math.ceil((target - ing.stock) * 100) / 100);
  return { daily, measured, days, suggested };
}

function daysText(days: number | null): string {
  if (days === null) return "Sin consumo registrado";
  if (days < 1) return "Se acaba hoy";
  const n = Math.floor(days);
  return `Alcanza ≈ ${n} día${n === 1 ? "" : "s"}`;
}

function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

const EMPTY_FORM: IngredientInput = {
  name: "",
  unit: "g",
  min: 0,
  weeklyUse: 0,
  isPackaging: false,
  parLevel: null,
  stock: 0,
  unitCost: null,
};

/**
 * Costo legible: por gramo o mililitro los números son diminutos ($0.0042),
 * así que se muestran por kilo o por litro, que es como se compran.
 */
function costLabel(unitCost: number, unit: Unit, currency: string): string {
  if (unitCost <= 0) return "Sin costo";
  if (unit === "pza") return `${money(unitCost, currency)}/pza`;
  return `${money(unitCost * 1000, currency)}/${unit === "g" ? "kg" : "L"}`;
}

const REASON_META: Record<
  IngredientMovement["reason"],
  { label: string; emoji: string }
> = {
  venta: { label: "Venta", emoji: "🧾" },
  cancelacion: { label: "Devuelto", emoji: "↩️" },
  entrada: { label: "Entrada", emoji: "📥" },
  ajuste: { label: "Ajuste", emoji: "🧮" },
  merma: { label: "Merma", emoji: "🗑️" },
  preparado: { label: "Preparado", emoji: "🫙" },
};

type Tab = "existencias" | "costos";

/* --------------------------------- Módulo ------------------------------------ */

/*
 * Inventario, rediseñado (30/11, pedido de Alejandro). La pantalla se lee de
 * arriba abajo como se trabaja el almacén:
 *
 *   1. Cuatro cifras: cuánto vale lo que hay, cuántos insumos piden resurtir,
 *      cuál se acaba primero y cuántas compras sugiere el sistema.
 *   2. Las tres acciones de todos los días, a la vista: contar todo,
 *      registrar una compra y descargar para Excel.
 *   3. La lista compacta de insumos. Cada renglón abre su ficha, con
 *      existencia, costo, consumo, acciones rápidas e historial.
 *   4. Para administración, la pestaña «Costos y margen»: cuánto cuesta cada
 *      producto según su receta y cuánto deja.
 */
export function InventoryModule() {
  const { state, currency } = useStore();
  const { lowStock } = useDerived();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<StockFilter>("todos");
  const [tab, setTab] = useState<Tab>("existencias");
  const [form, setForm] = useState<IngredientInput | null>(null);
  const [recipeFor, setRecipeFor] = useState<Ingredient | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [counting, setCounting] = useState(false);
  const [purchase, setPurchase] = useState<string | null | false>(false);
  const [usage, setUsage] = useState<Record<string, number> | null>(null);

  // El consumo reciente es una consulta aparte: no viaja en el estado general.
  // Se vuelve a pedir cuando cambian las existencias (una venta, un conteo).
  const stockSignature = state.ingredients.map((i) => `${i.id}:${i.stock}`).join("|");
  const loadUsage = useCallback(async () => {
    try {
      const result = await stockUsage();
      if (result.ok) setUsage(result.data);
    } catch {
      // Sin conexión: la pantalla sigue sirviendo sin la proyección.
    }
  }, []);
  useEffect(() => {
    void loadUsage();
  }, [loadUsage, stockSignature]);

  /**
   * Índice inverso de la receta: para cada insumo, qué productos lo usan y
   * cuánto. Es lo que permite editar el consumo desde el propio inventario.
   */
  const usageByIngredient = useMemo(() => {
    const map = new Map<string, { productId: string; productName: string; qty: number }[]>();
    for (const product of state.products) {
      for (const item of product.recipe) {
        if (item.ingredientId === "milk") continue;
        const list = map.get(item.ingredientId) ?? [];
        list.push({ productId: product.id, productName: product.name, qty: item.qty });
        map.set(item.ingredientId, list);
      }
    }
    // Las leches se consumen a través del renglón "leche elegida".
    for (const milk of state.milks) {
      if (!milk.ingredientId) continue;
      const list = map.get(milk.ingredientId) ?? [];
      for (const product of state.products) {
        const milkLine = product.recipe.find((r) => r.ingredientId === "milk");
        if (!milkLine) continue;
        list.push({
          productId: product.id,
          productName: `${product.name} · si eligen ${milk.name}`,
          qty: milkLine.qty,
        });
      }
      map.set(milk.ingredientId, list);
    }
    return map;
  }, [state.products, state.milks]);

  if (!state.flags.inventario) return <FlagGate module="Inventario" />;

  /*
   * El empleado cuenta, recibe y registra merma —es quien está frente al
   * estante—, pero no da de alta, no borra, no toca recetas y no ve márgenes.
   */
  const isAdmin = state.role === "admin";

  const projections = new Map(
    state.ingredients.map((ing) => [ing.id, usage ? projectionFor(ing, usage[ing.id]) : null]),
  );
  const inventoryValue = state.ingredients.reduce(
    (sum, ing) => sum + Math.max(ing.stock, 0) * ing.unitCost,
    0,
  );
  const withoutCost = state.ingredients.filter((i) => i.unitCost <= 0).length;
  const toBuy = state.ingredients.filter((i) => (projections.get(i.id)?.suggested ?? 0) > 0);
  const firstOut = [...state.ingredients]
    .map((ing) => ({ ing, days: projections.get(ing.id)?.days ?? null }))
    .filter((x): x is { ing: Ingredient; days: number } => x.days !== null)
    .sort((a, b) => a.days - b.days)[0];

  const counts: Record<StockFilter, number> = {
    todos: state.ingredients.length,
    alerta: lowStock.length,
    ok: state.ingredients.length - lowStock.length,
  };

  const queryText = search.trim().toLowerCase();
  const visible = state.ingredients
    .filter((ing) => {
      const matchesQuery = !queryText || ing.name.toLowerCase().includes(queryText);
      const isAlert = ing.stock <= ing.min;
      const matchesFilter = filter === "todos" || (filter === "alerta" ? isAlert : !isAlert);
      return matchesQuery && matchesFilter;
    })
    .sort((a, b) => {
      const aAlert = a.stock <= a.min;
      const bAlert = b.stock <= b.min;
      if (aAlert !== bAlert) return aAlert ? -1 : 1;
      if (aAlert && bAlert) return ratioFor(a) - ratioFor(b) || a.name.localeCompare(b.name, "es");
      return a.name.localeCompare(b.name, "es");
    });

  const exportCsv = () => {
    const header = [
      "Insumo",
      "Unidad",
      "Existencia",
      "Umbral",
      "Nivel objetivo",
      "Costo por unidad",
      "Valor en inventario",
      `Consumo diario (últimos ${PROJECTION_DAYS} días)`,
      "Base del consumo",
      "Días que alcanza",
      "Se acaba aprox.",
      "Sugerido a comprar",
      "Estado",
    ];
    const today = new Date();
    const rows = [...state.ingredients]
      .sort((a, b) => a.name.localeCompare(b.name, "es"))
      .map((ing) => {
        const p = projectionFor(ing, usage?.[ing.id]);
        let endsOn = "";
        if (p.days !== null) {
          const d = new Date(today.getTime() + Math.floor(p.days) * 86_400_000);
          endsOn = dayKeyLabel(d.toISOString().slice(0, 10));
        }
        return [
          ing.name,
          ing.unit,
          ing.stock,
          ing.min,
          ing.parLevel ?? "",
          ing.unitCost,
          Math.round(Math.max(ing.stock, 0) * ing.unitCost * 100) / 100,
          Math.round(p.daily * 1000) / 1000,
          p.measured ? "Ventas y preparados" : p.daily > 0 ? "Uso semanal capturado" : "Sin datos",
          p.days === null ? "" : Math.floor(p.days),
          endsOn,
          p.suggested,
          LEVEL_META[stockLevel(ing)].label,
        ];
      });
    const csv = `﻿${[header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n")}`;
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `inventario-${state.todayKey}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const detail = state.ingredients.find((i) => i.id === detailId) ?? null;
  const empty = state.ingredients.length === 0;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Almacén"
        title="Inventario"
        actions={
          isAdmin ? (
            <Button variant="ghost" onClick={() => setForm({ ...EMPTY_FORM })}>
              + Nuevo insumo
            </Button>
          ) : null
        }
      />

      {empty ? (
        <EmptyState
          emoji="📦"
          title="Todavía no hay insumos"
          desc="Registra matcha, leches, vasos y bakery para que cada venta descuente sola. Si prefieres empezar rápido, carga el catálogo sugerido desde Ajustes."
          action={
            isAdmin ? (
              <Button variant="matcha" onClick={() => setForm({ ...EMPTY_FORM })}>
                Registrar el primero
              </Button>
            ) : null
          }
        />
      ) : (
        <>
          {/* ------------------------------ Resumen ------------------------------ */}
          <section className="overflow-hidden rounded-[28px] border border-line bg-white shadow-card">
            <div className="grid grid-cols-2 divide-line lg:grid-cols-4 lg:divide-x [&>*]:min-w-0">
              <div className="border-b border-line p-5 lg:border-b-0">
                <p className="eyebrow">Vale lo que hay</p>
                <p className="display mt-1 text-3xl tabular-nums text-ink">
                  {money(inventoryValue, currency)}
                </p>
                <p className="mt-1 text-xs text-muted">
                  {withoutCost
                    ? `${withoutCost} insumo${withoutCost === 1 ? "" : "s"} sin costo`
                    : "Con el costo de las compras"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setTab("existencias");
                  setFilter(lowStock.length ? "alerta" : "todos");
                }}
                className="focus-ring border-b border-l border-line p-5 text-left transition hover:bg-cream/60 lg:border-b-0 lg:border-l-0"
              >
                <p className="eyebrow">Por resurtir</p>
                <p
                  className={cx(
                    "display mt-1 text-3xl tabular-nums",
                    lowStock.length ? "text-amber" : "text-ink",
                  )}
                >
                  {lowStock.length}
                </p>
                <p className="mt-1 text-xs text-muted">
                  {lowStock.length ? "En el mínimo o debajo" : "Nada debajo del mínimo"}
                </p>
              </button>
              <div className="p-5">
                <p className="eyebrow">Se acaba primero</p>
                <p className="display mt-1 truncate text-xl leading-8 text-ink">
                  {firstOut ? firstOut.ing.name : "Sin datos"}
                </p>
                <p className={cx("mt-1 text-xs", firstOut && firstOut.days < 3 ? "font-bold text-danger" : "text-muted")}>
                  {firstOut ? daysText(firstOut.days) : "Se calcula con las ventas"}
                </p>
              </div>
              <div className="border-l border-line p-5 lg:border-l-0">
                <p className="eyebrow">Compra sugerida</p>
                <p className="display mt-1 text-3xl tabular-nums text-ink">{toBuy.length}</p>
                <p className="mt-1 text-xs text-muted">
                  {toBuy.length ? "Insumos para una semana" : "No hace falta comprar"}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t border-line bg-cream/50 px-5 py-3">
              <Button variant="matcha" onClick={() => setCounting(true)}>
                🧮 Contar inventario
              </Button>
              <Button variant="ghost" onClick={() => setPurchase(null)}>
                📥 Registrar compra
              </Button>
              <Button variant="ghost" onClick={exportCsv}>
                Descargar para Excel
              </Button>
            </div>
          </section>

          {/* ------------------------------ Pestañas ------------------------------ */}
          {isAdmin ? (
            <div role="tablist" aria-label="Vista" className="inline-flex rounded-full border border-line bg-white p-1">
              {(
                [
                  ["existencias", "Existencias"],
                  ["costos", "Costos y margen"],
                ] as [Tab, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={tab === id}
                  onClick={() => setTab(id)}
                  className={cx(
                    "focus-ring rounded-full px-4 py-2 text-xs font-extrabold transition",
                    tab === id ? "bg-ink text-paper" : "text-muted hover:text-ink",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : null}

          {tab === "costos" && isAdmin ? (
            <CostsPanel onOpenIngredient={setDetailId} />
          ) : (
            <>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <Input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar insumo…"
                  aria-label="Buscar insumo por nombre"
                  className="rounded-full sm:max-w-xs"
                />
                <div className="flex flex-wrap items-center gap-2">
                  {FILTERS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      aria-pressed={filter === f.id}
                      onClick={() => setFilter(f.id)}
                      className={cx(
                        "focus-ring rounded-full px-4 py-2 text-xs font-extrabold transition",
                        filter === f.id
                          ? "bg-ink text-paper"
                          : "border border-line bg-white text-ink hover:border-matcha hover:text-matcha-deep",
                      )}
                    >
                      {f.label} · {counts[f.id]}
                    </button>
                  ))}
                </div>
              </div>

              {visible.length ? (
                <div className="overflow-hidden rounded-[24px] border border-line bg-white shadow-card">
                  <div className="hidden grid-cols-[minmax(0,2.2fr)_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_auto] gap-4 border-b border-line bg-cream/50 px-5 py-2.5 text-[10px] font-extrabold uppercase tracking-[0.14em] text-muted md:grid">
                    <span>Insumo</span>
                    <span>Nivel</span>
                    <span className="text-right">Existencia</span>
                    <span className="text-right">Alcanza</span>
                    <span className="w-6" />
                  </div>
                  <ul className="divide-y divide-line">
                    {visible.map((ing) => {
                      const meta = LEVEL_META[stockLevel(ing)];
                      const proj = projections.get(ing.id) ?? null;
                      const short = proj?.days !== null && proj?.days !== undefined && proj.days < 3;
                      const scale = Math.max(ing.parLevel ?? 0, ing.min * 2, ing.stock, 1);
                      return (
                        <li key={ing.id}>
                          <button
                            type="button"
                            onClick={() => setDetailId(ing.id)}
                            className="focus-ring grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-3.5 text-left transition hover:bg-cream/50 md:grid-cols-[minmax(0,2.2fr)_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
                          >
                            <span className="min-w-0">
                              <span className="flex items-center gap-2">
                                <span aria-hidden className={cx("h-2 w-2 shrink-0 rounded-full", meta.bar)} />
                                <span className="truncate text-sm font-extrabold text-ink">{ing.name}</span>
                                {ing.isPackaging ? <Badge tone="neutral">Empaque</Badge> : null}
                              </span>
                              <span className="mt-0.5 block truncate pl-4 text-xs text-muted">
                                {meta.label} · mínimo {unitLabel(ing.min, ing.unit)}
                                {isAdmin ? ` · ${costLabel(ing.unitCost, ing.unit, currency)}` : ""}
                              </span>
                            </span>

                            {/* Barra con la marca del mínimo: se ve de reojo qué tan cerca está. */}
                            <span className="relative order-last col-span-2 block h-2 rounded-full bg-cream md:order-none md:col-span-1" aria-hidden>
                              <span
                                className={cx("absolute inset-y-0 left-0 rounded-full", meta.bar)}
                                style={{ width: `${Math.min(Math.max(ing.stock, 0) / scale, 1) * 100}%` }}
                              />
                              {ing.min > 0 ? (
                                <span
                                  className="absolute -top-1 h-4 w-0.5 rounded-full bg-ink/40"
                                  style={{ left: `${Math.min(ing.min / scale, 1) * 100}%` }}
                                />
                              ) : null}
                            </span>

                            <span className="text-right">
                              <span className={cx("display text-lg tabular-nums", ing.stock < 0 ? "text-danger" : "text-ink")}>
                                {Math.round(ing.stock * 100) / 100}
                              </span>
                              <span className="ml-1 text-xs text-muted">{ing.unit}</span>
                            </span>

                            <span
                              className={cx(
                                "hidden text-right text-xs font-bold md:block",
                                short ? "text-danger" : "text-muted",
                              )}
                            >
                              {proj ? (proj.days === null ? "—" : proj.days < 1 ? "Hoy" : `${Math.floor(proj.days)} días`) : "…"}
                            </span>
                            <span aria-hidden className="hidden w-6 text-right text-muted md:block">›</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : (
                <EmptyState
                  emoji="🔍"
                  title="Sin resultados"
                  desc="Ningún insumo coincide con la búsqueda o el filtro actual."
                  action={
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setSearch("");
                        setFilter("todos");
                      }}
                    >
                      Limpiar filtros
                    </Button>
                  }
                />
              )}
            </>
          )}
        </>
      )}

      {/* ------------------------------- Ficha -------------------------------- */}
      <Modal open={!!detail} onClose={() => setDetailId(null)} title={detail?.name ?? ""} wide>
        {detail ? (
          <IngredientSheet
            ingredient={detail}
            projection={projections.get(detail.id) ?? null}
            uses={usageByIngredient.get(detail.id) ?? []}
            isAdmin={isAdmin}
            onPurchase={() => {
              setDetailId(null);
              setPurchase(detail.id);
            }}
            onEdit={() => {
              setDetailId(null);
              setForm({
                id: detail.id,
                name: detail.name,
                unit: detail.unit,
                min: detail.min,
                weeklyUse: detail.weeklyUse,
                isPackaging: detail.isPackaging,
                parLevel: detail.parLevel,
                unitCost: detail.unitCost,
              });
            }}
            onRecipe={() => {
              setDetailId(null);
              setRecipeFor(detail);
            }}
            onDeleted={() => setDetailId(null)}
          />
        ) : null}
      </Modal>

      <Modal open={counting} onClose={() => setCounting(false)} title="Contar inventario" wide>
        {counting ? <CountSheet onClose={() => setCounting(false)} /> : null}
      </Modal>

      <Modal open={purchase !== false} onClose={() => setPurchase(false)} title="Registrar compra" wide>
        {purchase !== false ? (
          <PurchaseSheet preselect={purchase} onClose={() => setPurchase(false)} />
        ) : null}
      </Modal>

      <IngredientForm form={form} setForm={setForm} />

      {/* ------------------- Consumo por producto (desde el insumo) ------------------- */}
      <Modal
        open={!!recipeFor}
        onClose={() => setRecipeFor(null)}
        title={recipeFor ? `Consumo de ${recipeFor.name}` : ""}
        wide
      >
        {recipeFor ? (
          <IngredientUsagePanel ingredient={recipeFor} onClose={() => setRecipeFor(null)} />
        ) : null}
      </Modal>
    </div>
  );
}

/* -------------------------------- Ficha del insumo ------------------------------- */

function IngredientSheet({
  ingredient: ing,
  projection,
  uses,
  isAdmin,
  onPurchase,
  onEdit,
  onRecipe,
  onDeleted,
}: {
  ingredient: Ingredient;
  projection: Projection | null;
  uses: { productId: string; productName: string; qty: number }[];
  isAdmin: boolean;
  onPurchase: () => void;
  onEdit: () => void;
  onRecipe: () => void;
  onDeleted: () => void;
}) {
  const { submit, busy, currency, tz } = useStore();
  const [history, setHistory] = useState<IngredientMovement[] | null>(null);
  const [mode, setMode] = useState<"contar" | "merma" | null>(null);
  const [value, setValue] = useState("");
  const meta = LEVEL_META[stockLevel(ing)];

  useEffect(() => {
    let alive = true;
    setHistory(null);
    void ingredientHistory(ing.id)
      .then((r) => {
        if (alive) setHistory(r.ok ? r.data : []);
      })
      .catch(() => {
        if (alive) setHistory([]);
      });
    return () => {
      alive = false;
    };
  }, [ing.id, ing.stock]);

  const apply = async () => {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || value.trim() === "") return;
    const done =
      mode === "contar"
        ? await submit(() => setStock(ing.id, n), {
            title: "Conteo registrado",
            detail: `${ing.name}: ${unitLabel(n, ing.unit)}`,
          })
        : await submit(() => adjustStock(ing.id, -n, "merma", "Merma"), {
            title: "Merma registrada",
            detail: `−${unitLabel(n, ing.unit)} de ${ing.name}`,
          });
    if (done !== null) {
      setMode(null);
      setValue("");
    }
  };

  const cell = (label: string, main: ReactNode, sub?: ReactNode) => (
    <div className="min-w-0 rounded-2xl bg-cream/70 px-4 py-3">
      <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-muted">{label}</p>
      <p className="display mt-1 truncate text-xl tabular-nums text-ink">{main}</p>
      {sub ? <p className="mt-0.5 truncate text-[11px] text-muted">{sub}</p> : null}
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="-mt-2 flex flex-wrap items-center gap-2">
        <Badge tone={meta.tone}>{meta.label}</Badge>
        {ing.isPackaging ? <Badge tone="neutral">Empaque · solo para llevar</Badge> : null}
        {ing.stock < 0 ? <Badge tone="danger">Se vendió más de lo registrado · cuenta</Badge> : null}
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {cell("Existencia", unitLabel(Math.round(ing.stock * 100) / 100, ing.unit), `Mínimo ${unitLabel(ing.min, ing.unit)}`)}
        {cell(
          "Alcanza",
          projection ? (projection.days === null ? "—" : projection.days < 1 ? "Hoy" : `${Math.floor(projection.days)} días`) : "…",
          projection
            ? projection.measured
              ? `Gasta ${unitLabel(Math.round(projection.daily * 10) / 10, ing.unit)} al día`
              : projection.daily > 0
                ? "Estimado con el uso semanal"
                : "Sin consumo registrado"
            : undefined,
        )}
        {cell("Costo", costLabel(ing.unitCost, ing.unit, currency), ing.unitCost > 0 ? `Vale ${money(Math.max(ing.stock, 0) * ing.unitCost, currency)}` : "Se calcula al registrar compras")}
        {cell(
          "Comprar",
          projection && projection.suggested > 0 ? unitLabel(projection.suggested, ing.unit) : "Nada",
          "Para una semana",
        )}
      </div>

      {/* --------------------------- Acciones rápidas --------------------------- */}
      <div className="rounded-2xl border border-line p-4">
        <div className="flex flex-wrap gap-2">
          <Button variant="matcha" size="sm" onClick={onPurchase}>
            📥 Llegó mercancía
          </Button>
          <Button
            variant={mode === "contar" ? "primary" : "ghost"}
            size="sm"
            onClick={() => {
              setMode(mode === "contar" ? null : "contar");
              setValue(String(Math.round(Math.max(ing.stock, 0) * 100) / 100));
            }}
          >
            🧮 Contar
          </Button>
          <Button
            variant={mode === "merma" ? "primary" : "ghost"}
            size="sm"
            onClick={() => {
              setMode(mode === "merma" ? null : "merma");
              setValue("");
            }}
          >
            🗑️ Merma
          </Button>
        </div>
        {mode ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-ink">
              {mode === "contar" ? "Hay en total" : "Se tiró o echó a perder"}
            </span>
            <Input
              autoFocus
              type="text"
              inputMode="decimal"
              autoComplete="off"
              aria-label={mode === "contar" ? "Cantidad contada" : "Cantidad de merma"}
              value={value}
              onChange={(e) => {
                const text = numericText(e.target.value);
                if (text !== null) setValue(text);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") void apply();
              }}
              className="w-28 text-center"
            />
            <span className="text-xs font-bold text-muted">{ing.unit}</span>
            <Button variant="matcha" size="sm" disabled={busy || value.trim() === ""} onClick={() => void apply()}>
              Guardar
            </Button>
          </div>
        ) : null}
      </div>

      {/* ------------------------------ Recetas ------------------------------ */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-matcha-mist px-4 py-3">
        <p className="text-sm text-ink">
          {uses.length
            ? `Lo usan ${uses.length} producto${uses.length === 1 ? "" : "s"}`
            : "Ningún producto lo consume todavía"}
        </p>
        {isAdmin ? (
          <button type="button" onClick={onRecipe} className="focus-ring text-xs font-extrabold text-matcha-deep hover:underline">
            Editar consumo →
          </button>
        ) : null}
      </div>

      {/* ------------------------------ Historial ------------------------------ */}
      <div>
        <p className="eyebrow">Historial</p>
        {history === null ? (
          <p className="mt-3 text-sm text-muted">Cargando…</p>
        ) : history.length ? (
          <ul className="mt-2 max-h-80 divide-y divide-line overflow-y-auto rounded-2xl border border-line">
            {history.map((m) => (
              <li key={m.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 text-sm">
                <span aria-hidden className="text-base">{REASON_META[m.reason].emoji}</span>
                <span className="min-w-0">
                  <span className="block truncate font-bold text-ink">
                    {REASON_META[m.reason].label}
                    {m.folio ? ` · ticket #${m.folio}` : ""}
                    {m.note && m.reason !== "venta" ? ` · ${m.note}` : ""}
                  </span>
                  <span className="block truncate text-[11px] text-muted">
                    {weekday(m.createdAt, tz)} {shortDate(m.createdAt, tz)} · {time(m.createdAt, tz)}
                    {m.staffName ? ` · ${m.staffName}` : ""}
                    {m.unitCost !== null ? ` · ${costLabel(m.unitCost, ing.unit, currency)}` : ""}
                  </span>
                </span>
                <span className="text-right">
                  <span className={cx("block whitespace-nowrap font-extrabold tabular-nums", m.delta < 0 ? "text-danger" : "text-matcha-deep")}>
                    {m.delta > 0 ? "+" : "−"}
                    {unitLabel(Math.round(Math.abs(m.delta) * 1000) / 1000, ing.unit)}
                  </span>
                  <span className="block whitespace-nowrap text-[11px] tabular-nums text-muted">
                    queda {Math.round(m.stockAfter * 100) / 100}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 rounded-2xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">
            Todavía no hay movimientos de este insumo.
          </p>
        )}
      </div>

      {isAdmin ? (
        <div className="flex flex-wrap justify-between gap-2 border-t border-line pt-4">
          <Button variant="ghost" size="sm" onClick={onEdit}>
            Editar insumo
          </Button>
          <ConfirmButton
            label="Eliminar insumo"
            confirmLabel="Sí, eliminar"
            disabled={busy}
            onConfirm={async () => {
              const done = await submit(() => deleteIngredient(ing.id), {
                title: "Insumo eliminado",
                detail: ing.name,
              });
              if (done !== null) onDeleted();
            }}
          />
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------ Campo de cantidad ------------------------------ */

/**
 * Campo corto con la unidad adentro («120 g», «$ 450»). Las ventanas de
 * inventario se rehicieron el 30/11 para ser «extremadamente sencillas»: un
 * campo por pregunta, del tamaño de lo que se escribe, nunca a todo lo ancho.
 */
function QtyField({
  value,
  onChange,
  unit,
  prefix,
  label,
  placeholder = "0",
  autoFocus,
  wide,
}: {
  value: string;
  onChange: (v: string) => void;
  unit?: string;
  prefix?: string;
  label: string;
  placeholder?: string;
  autoFocus?: boolean;
  wide?: boolean;
}) {
  return (
    <span
      className={cx(
        "inline-flex h-12 items-center gap-1 rounded-2xl border border-line bg-white px-3 focus-within:border-matcha focus-within:ring-2 focus-within:ring-matcha/25",
        wide ? "w-40" : "w-32",
      )}
    >
      {prefix ? <span className="text-sm font-bold text-muted">{prefix}</span> : null}
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        autoFocus={autoFocus}
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(e) => {
          const text = numericText(e.target.value);
          if (text !== null) onChange(text);
        }}
        className="w-full min-w-0 bg-transparent text-right text-lg font-bold tabular-nums text-ink outline-none placeholder:text-sm placeholder:font-semibold placeholder:text-muted/60"
      />
      {unit ? <span className="text-sm font-bold text-muted">{unit}</span> : null}
    </span>
  );
}

const UNIT_ICON: Record<Unit, string> = { g: "⚖️", ml: "🥛", pza: "📦" };

/* ---------------------------------- Conteo ---------------------------------- */

/**
 * Conteo de todo el almacén. Por insumo: lo que dice el sistema y un campo.
 * Si coincide, «✓ Igual» lo marca de un toque. Lo vacío no se toca; la
 * diferencia sale al momento.
 */
function CountSheet({ onClose }: { onClose: () => void }) {
  const { state, submit, busy } = useStore();
  const [values, setValues] = useState<Record<string, string>>({});
  const [onlyAlert, setOnlyAlert] = useState(false);
  const list = [...state.ingredients]
    .filter((i) => !onlyAlert || i.stock <= i.min)
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
  const filled = Object.entries(values).filter(([, v]) => v.trim() !== "");
  const changed = filled.filter(([id, v]) => {
    const ing = state.ingredients.find((i) => i.id === id);
    return ing && Math.round((Number(v) - ing.stock) * 1000) !== 0;
  }).length;
  const shown = (n: number) => String(Math.round(Math.max(n, 0) * 100) / 100);

  const save = async () => {
    const lines = filled.map(([ingredientId, v]) => ({ ingredientId, counted: Number(v) }));
    if (!lines.length) return;
    const done = await submit(() => countStock(lines), {
      title: "Conteo guardado",
      detail: (n) => (n ? `${n} insumo${n === 1 ? "" : "s"} ajustado${n === 1 ? "" : "s"}` : "Todo cuadraba"),
    });
    if (done !== null) onClose();
  };

  return (
    <div className="space-y-4">
      <div className="-mt-2 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-matcha-mist px-4 py-3">
        <p className="text-sm text-ink">
          <strong>Cuenta lo que hay y escríbelo.</strong> Si cuadra, toca «✓ Igual».
        </p>
        <button
          type="button"
          aria-pressed={onlyAlert}
          onClick={() => setOnlyAlert((v) => !v)}
          className={cx(
            "focus-ring rounded-full px-3 py-1.5 text-xs font-extrabold transition",
            onlyAlert ? "bg-ink text-paper" : "border border-line bg-white text-ink",
          )}
        >
          Solo los que faltan
        </button>
      </div>

      <ul className="max-h-[55vh] space-y-2 overflow-y-auto pr-1">
        {list.map((ing) => {
          const v = values[ing.id] ?? "";
          const diff = v.trim() === "" ? null : Math.round((Number(v) - ing.stock) * 1000) / 1000;
          return (
            <li
              key={ing.id}
              className={cx(
                "flex flex-wrap items-center gap-3 rounded-2xl border bg-white px-4 py-3",
                diff === null ? "border-line" : diff === 0 ? "border-matcha" : "border-amber",
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-extrabold text-ink">{ing.name}</span>
                <span className="block text-xs text-muted">
                  Dice el sistema: <strong className="text-ink">{shown(ing.stock)} {ing.unit}</strong>
                </span>
              </span>
              <span className="flex items-center gap-2">
                {diff === null ? (
                  <button
                    type="button"
                    onClick={() => setValues((s) => ({ ...s, [ing.id]: shown(ing.stock) }))}
                    className="focus-ring h-12 rounded-2xl border border-line bg-cream px-3 text-xs font-extrabold text-ink hover:border-matcha"
                  >
                    ✓ Igual
                  </button>
                ) : (
                  <span
                    className={cx(
                      "w-16 text-right text-xs font-extrabold tabular-nums",
                      diff === 0 ? "text-matcha-deep" : diff > 0 ? "text-matcha-deep" : "text-danger",
                    )}
                  >
                    {diff === 0 ? "Cuadra ✓" : `${diff > 0 ? "+" : "−"}${Math.abs(diff)}`}
                  </span>
                )}
                <QtyField
                  label={`Hay de ${ing.name}`}
                  placeholder="¿Cuánto?"
                  value={v}
                  unit={ing.unit}
                  onChange={(text) => setValues((s) => ({ ...s, [ing.id]: text }))}
                />
              </span>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <p className="text-sm text-ink">
          <strong>{filled.length}</strong> de {list.length} contados
          {changed ? <span className="text-amber"> · {changed} con diferencia</span> : null}
        </p>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="matcha" disabled={busy || !filled.length} onClick={() => void save()}>
            Guardar conteo
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------- Compra ---------------------------------- */

interface PurchaseDraft {
  ingredientId: string;
  qty: string;
  total: string;
}

/**
 * Lo que llegó del proveedor. Primero se tocan los insumos que llegaron; cada
 * uno aparece con dos preguntas: «¿Cuánto llegó?» y «¿Cuánto pagaste?». El
 * proveedor va al final y es opcional.
 */
function PurchaseSheet({ preselect, onClose }: { preselect: string | null; onClose: () => void }) {
  const { state, submit, busy, currency } = useStore();
  const [supplier, setSupplier] = useState("");
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<PurchaseDraft[]>(
    preselect ? [{ ingredientId: preselect, qty: "", total: "" }] : [],
  );
  const picked = new Set(rows.map((r) => r.ingredientId));
  const q = search.trim().toLowerCase();
  const options = [...state.ingredients]
    .filter((i) => !picked.has(i.id) && (!q || i.name.toLowerCase().includes(q)))
    .sort((a, b) => Number(b.stock <= b.min) - Number(a.stock <= a.min) || a.name.localeCompare(b.name, "es"));
  const valid = rows.filter((r) => Number(r.qty) > 0);
  const totalPaid = valid.reduce((s, r) => s + (Number(r.total) || 0), 0);

  const update = (id: string, patch: Partial<PurchaseDraft>) =>
    setRows((rs) => rs.map((r) => (r.ingredientId === id ? { ...r, ...patch } : r)));

  const save = async () => {
    if (!valid.length) return;
    const done = await submit(
      () =>
        receivePurchase(
          valid.map((r) => ({
            ingredientId: r.ingredientId,
            qty: Number(r.qty),
            total: r.total.trim() === "" ? null : Number(r.total),
          })),
          supplier.trim() || undefined,
        ),
      {
        title: "Compra registrada",
        detail: (n) => `${n} insumo${n === 1 ? "" : "s"}${totalPaid ? ` · ${money(totalPaid, currency)}` : ""}`,
      },
    );
    if (done !== null) onClose();
  };

  return (
    <div className="space-y-5">
      {/* 1 · Qué llegó */}
      <section>
        <p className="text-sm font-extrabold text-ink">1. ¿Qué llegó? Tócalo</p>
        <Input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar…"
          aria-label="Buscar insumo"
          className="mt-2 rounded-full"
        />
        <div className="mt-2 flex max-h-36 flex-wrap gap-2 overflow-y-auto">
          {options.map((i) => (
            <button
              key={i.id}
              type="button"
              onClick={() => {
                setRows((rs) => [...rs, { ingredientId: i.id, qty: "", total: "" }]);
                setSearch("");
              }}
              className={cx(
                "focus-ring inline-flex items-center gap-1.5 rounded-full border px-3 py-2 text-sm font-bold transition hover:border-matcha hover:bg-matcha-mist",
                i.stock <= i.min ? "border-amber/50 bg-amber/5 text-ink" : "border-line bg-white text-ink",
              )}
            >
              <span aria-hidden>{UNIT_ICON[i.unit]}</span>
              {i.name}
              <span aria-hidden className="text-matcha-deep">+</span>
            </button>
          ))}
          {!options.length ? <p className="text-xs text-muted">No hay más insumos con ese nombre.</p> : null}
        </div>
      </section>

      {/* 2 · Cuánto y cuánto costó */}
      {rows.length ? (
        <section>
          <p className="text-sm font-extrabold text-ink">2. ¿Cuánto llegó y cuánto pagaste?</p>
          <ul className="mt-2 space-y-2">
            {rows.map((r) => {
              const ing = state.ingredients.find((i) => i.id === r.ingredientId);
              if (!ing) return null;
              const unitCost = Number(r.qty) > 0 && r.total.trim() !== "" ? Number(r.total) / Number(r.qty) : null;
              return (
                <li key={r.ingredientId} className="rounded-2xl border border-line bg-white p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-extrabold text-ink">
                      <span aria-hidden>{UNIT_ICON[ing.unit]} </span>
                      {ing.name}
                    </span>
                    <button
                      type="button"
                      aria-label={`Quitar ${ing.name}`}
                      onClick={() => setRows((rs) => rs.filter((x) => x.ingredientId !== r.ingredientId))}
                      className="focus-ring flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-cream hover:text-ink"
                    >
                      ×
                    </button>
                  </div>
                  <div className="mt-2 flex flex-wrap items-end gap-4">
                    <label className="grid gap-1">
                      <span className="text-[11px] font-bold text-muted">Llegó</span>
                      <QtyField
                        label={`Cuánto llegó de ${ing.name}`}
                        value={r.qty}
                        unit={ing.unit}
                        autoFocus
                        onChange={(t) => update(r.ingredientId, { qty: t })}
                      />
                    </label>
                    <label className="grid gap-1">
                      <span className="text-[11px] font-bold text-muted">Pagaste (opcional)</span>
                      <QtyField
                        label={`Cuánto pagaste por ${ing.name}`}
                        value={r.total}
                        prefix="$"
                        onChange={(t) => update(r.ingredientId, { total: t })}
                      />
                    </label>
                    {unitCost !== null ? (
                      <p className="pb-3 text-xs text-muted">
                        Sale a <strong className="text-ink">{costLabel(unitCost, ing.unit, currency)}</strong>
                      </p>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : (
        <p className="rounded-2xl border border-dashed border-line px-4 py-5 text-center text-sm text-muted">
          Toca arriba los insumos que llegaron.
        </p>
      )}

      {rows.length ? (
        <label className="block">
          <span className="text-xs font-bold text-muted">¿De qué proveedor? (opcional)</span>
          <Input
            value={supplier}
            maxLength={80}
            onChange={(e) => setSupplier(e.target.value)}
            placeholder="Ej. Distribuidora del centro"
            className="mt-1 rounded-full"
          />
        </label>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <p className="text-sm text-ink">
          {valid.length ? (
            <>
              <strong>{valid.length}</strong> insumo{valid.length === 1 ? "" : "s"}
              {totalPaid ? <> · <strong>{money(totalPaid, currency)}</strong></> : null}
            </>
          ) : (
            "Escribe cuánto llegó"
          )}
        </p>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="matcha" disabled={busy || !valid.length} onClick={() => void save()}>
            Registrar compra
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------ Costos y margen ------------------------------ */

/**
 * Cuánto cuesta hacer cada producto según su receta y el costo de sus
 * insumos, y cuánto deja. La leche elegida se calcula con la leche de la casa
 * (la primera disponible); los extras se cobran aparte y no entran. Incluye
 * el empaque, es decir, el costo «para llevar».
 */
function CostsPanel({ onOpenIngredient }: { onOpenIngredient: (id: string) => void }) {
  const { state, currency } = useStore();
  const byId = new Map(state.ingredients.map((i) => [i.id, i]));
  const houseMilk = state.milks.find((m) => m.available && m.ingredientId);
  const rows = state.products
    .filter((p) => p.active)
    .map((p) => {
      let cost = 0;
      const missing: Ingredient[] = [];
      for (const item of p.recipe) {
        const id = item.ingredientId === "milk" ? houseMilk?.ingredientId ?? null : item.ingredientId;
        const ing = id ? byId.get(id) : undefined;
        if (!ing) continue;
        if (ing.unitCost <= 0) missing.push(ing);
        cost += item.qty * ing.unitCost;
      }
      const margin = p.price - cost;
      const pct = p.price > 0 ? (margin / p.price) * 100 : 0;
      return { p, cost, margin, pct, missing, hasRecipe: p.recipe.length > 0 };
    })
    .sort((a, b) => Number(a.hasRecipe) === Number(b.hasRecipe) ? a.pct - b.pct : a.hasRecipe ? -1 : 1);

  const priced = rows.filter((r) => r.hasRecipe && !r.missing.length);
  const avg = priced.length ? priced.reduce((s, r) => s + r.pct, 0) / priced.length : null;
  const noCost = state.ingredients.filter((i) => i.unitCost <= 0);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Margen promedio" value={avg === null ? "—" : `${Math.round(avg)}%`} hint={`De ${priced.length} producto${priced.length === 1 ? "" : "s"} con costo completo`} tone="matcha" />
        <Stat label="Sin receta" value={rows.filter((r) => !r.hasRecipe).length} hint="No descuentan inventario ni tienen costo" />
        <Stat label="Insumos sin costo" value={noCost.length} hint={noCost.length ? "Registra una compra con lo que pagaste" : "Todos tienen costo"} tone={noCost.length ? "amber" : "neutral"} />
      </div>

      {noCost.length ? (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-amber/30 bg-amber/5 px-4 py-3 text-xs text-ink">
          <span className="font-bold">Falta el costo de:</span>
          {noCost.slice(0, 8).map((i) => (
            <button key={i.id} type="button" onClick={() => onOpenIngredient(i.id)} className="focus-ring rounded-full border border-line bg-white px-2.5 py-1 font-bold hover:border-matcha">
              {i.name}
            </button>
          ))}
          {noCost.length > 8 ? <span className="text-muted">y {noCost.length - 8} más</span> : null}
        </div>
      ) : null}

      <div className="overflow-hidden rounded-[24px] border border-line bg-white shadow-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-line bg-cream/50 text-left text-[10px] font-extrabold uppercase tracking-[0.14em] text-muted">
                <th className="px-5 py-2.5">Producto</th>
                <th className="px-3 py-2.5 text-right">Precio</th>
                <th className="px-3 py-2.5 text-right">Cuesta</th>
                <th className="px-3 py-2.5 text-right">Deja</th>
                <th className="w-[28%] px-5 py-2.5">Margen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map(({ p, cost, margin, pct, missing, hasRecipe }) => (
                <tr key={p.id}>
                  <td className="px-5 py-3">
                    <span className="font-bold text-ink">
                      <span aria-hidden>{p.emoji} </span>
                      {p.name}
                    </span>
                    {!hasRecipe ? (
                      <span className="block text-[11px] text-muted">Sin receta</span>
                    ) : missing.length ? (
                      <span className="block text-[11px] text-amber">Falta costo de {missing.map((m) => m.name).join(", ")}</span>
                    ) : null}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">{money(p.price, currency)}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-muted">{hasRecipe ? money(cost, currency) : "—"}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-right font-extrabold tabular-nums text-ink">{hasRecipe ? money(margin, currency) : "—"}</td>
                  <td className="px-5 py-3">
                    {hasRecipe ? (
                      <span className="flex items-center gap-2">
                        <span className="h-2 flex-1 overflow-hidden rounded-full bg-cream">
                          <span
                            className={cx("block h-full rounded-full", pct < 50 ? "bg-amber" : "bg-matcha-deep")}
                            style={{ width: `${Math.min(Math.max(pct, 0), 100)}%` }}
                          />
                        </span>
                        <span className={cx("w-10 text-right text-xs font-extrabold tabular-nums", pct < 50 ? "text-amber" : "text-matcha-deep")}>
                          {Math.round(pct)}%
                        </span>
                      </span>
                    ) : (
                      <span className="text-xs text-muted">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <p className="text-xs text-muted">
        Costo con la leche de la casa{houseMilk ? ` (${houseMilk.name})` : ""} y con empaque, como un pedido para llevar. Los extras se cobran aparte y no entran.
      </p>
    </div>
  );
}

/* ------------------------------ Alta y edición ------------------------------ */

/**
 * Alta de insumo en preguntas: cómo se llama, cómo se mide, cuánto hay y
 * cuándo avisar. Lo demás (costo, nivel objetivo, uso semanal) queda en
 * «Más opciones», cerrado, porque casi nunca hace falta al crear.
 */
function IngredientForm({
  form,
  setForm,
}: {
  form: IngredientInput | null;
  setForm: (f: IngredientInput | null) => void;
}) {
  const { submit, busy } = useStore();
  const [more, setMore] = useState(false);
  const submitForm = async () => {
    if (!form) return;
    const saved = await submit(() => saveIngredient(form), {
      title: form.id ? "Insumo actualizado" : "Insumo agregado",
      detail: form.name,
    });
    if (saved) {
      setForm(null);
      setMore(false);
    }
  };
  const str = (n: number | null | undefined) => (n === null || n === undefined || n === 0 ? "" : String(n));
  const perBig = form && form.unit !== "pza";
  const units: { id: Unit; label: string }[] = [
    { id: "g", label: "Gramos" },
    { id: "ml", label: "Mililitros" },
    { id: "pza", label: "Piezas" },
  ];

  return (
    <Modal
      open={!!form}
      onClose={() => {
        setForm(null);
        setMore(false);
      }}
      title={form?.id ? "Editar insumo" : "Nuevo insumo"}
    >
      {form ? (
        <div className="space-y-5">
          <label className="block">
            <span className="text-sm font-extrabold text-ink">¿Cómo se llama?</span>
            <Input
              autoFocus
              value={form.name}
              maxLength={120}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Ej. Matcha Hikari"
              className="mt-2 text-base"
            />
          </label>

          <div>
            <p className="text-sm font-extrabold text-ink">¿Cómo lo mides?</p>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {units.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  aria-pressed={form.unit === u.id}
                  onClick={() => setForm({ ...form, unit: u.id })}
                  className={cx(
                    "focus-ring flex flex-col items-center gap-1 rounded-2xl border px-2 py-3 text-sm font-bold transition",
                    form.unit === u.id
                      ? "border-matcha-deep bg-matcha-mist text-ink ring-2 ring-matcha/30"
                      : "border-line bg-white text-muted hover:border-matcha",
                  )}
                >
                  <span aria-hidden className="text-2xl">{UNIT_ICON[u.id]}</span>
                  {u.label}
                </button>
              ))}
            </div>
          </div>

          {!form.id ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm font-extrabold text-ink">¿Cuánto tienes ahora?</span>
              <QtyField
                label="Existencia inicial"
                value={str(form.stock)}
                unit={form.unit}
                onChange={(t) => setForm({ ...form, stock: t === "" ? 0 : Number(t) })}
              />
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-extrabold text-ink">Avísame cuando queden menos de</span>
            <QtyField
              label="Mínimo para avisar"
              value={str(form.min)}
              unit={form.unit}
              onChange={(t) => setForm({ ...form, min: t === "" ? 0 : Number(t) })}
            />
          </div>

          <button
            type="button"
            aria-pressed={form.isPackaging}
            onClick={() => setForm({ ...form, isPackaging: !form.isPackaging })}
            className={cx(
              "focus-ring flex w-full items-center gap-3 rounded-2xl border px-4 py-3 text-left transition",
              form.isPackaging ? "border-matcha-deep bg-matcha-mist" : "border-line bg-white hover:border-matcha",
            )}
          >
            <span aria-hidden className="text-2xl">🥤</span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-extrabold text-ink">Es vaso, tapa o desechable</span>
              <span className="block text-xs text-muted">Solo se gasta en pedidos para llevar</span>
            </span>
            <span
              aria-hidden
              className={cx(
                "flex h-6 w-6 items-center justify-center rounded-full border text-xs font-extrabold",
                form.isPackaging ? "border-matcha-deep bg-matcha-deep text-white" : "border-line text-transparent",
              )}
            >
              ✓
            </span>
          </button>

          <div className="rounded-2xl border border-line">
            <button
              type="button"
              aria-expanded={more}
              onClick={() => setMore((v) => !v)}
              className="focus-ring flex w-full items-center justify-between px-4 py-3 text-sm font-bold text-ink"
            >
              Más opciones
              <span aria-hidden className="text-muted">{more ? "−" : "+"}</span>
            </button>
            {more ? (
              <div className="space-y-3 border-t border-line px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-sm text-ink">
                    Costo por {perBig ? (form.unit === "g" ? "kilo" : "litro") : "pieza"}
                    <span className="block text-[11px] text-muted">Las compras lo actualizan solas</span>
                  </span>
                  <QtyField
                    label="Costo"
                    prefix="$"
                    value={
                      form.unitCost ? String(perBig ? Math.round(form.unitCost * 1000 * 100) / 100 : form.unitCost) : ""
                    }
                    onChange={(t) =>
                      setForm({ ...form, unitCost: t === "" ? null : perBig ? Number(t) / 1000 : Number(t) })
                    }
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-sm text-ink">
                    Cuando está lleno hay
                    <span className="block text-[11px] text-muted">Sirve para sugerir cuánto comprar</span>
                  </span>
                  <QtyField
                    label="Nivel objetivo"
                    value={str(form.parLevel)}
                    unit={form.unit}
                    onChange={(t) => setForm({ ...form, parLevel: t === "" ? null : Number(t) })}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-sm text-ink">
                    Se gasta a la semana
                    <span className="block text-[11px] text-muted">Mientras no haya ventas registradas</span>
                  </span>
                  <QtyField
                    label="Uso semanal"
                    value={str(form.weeklyUse)}
                    unit={form.unit}
                    onChange={(t) => setForm({ ...form, weeklyUse: t === "" ? 0 : Number(t) })}
                  />
                </div>
              </div>
            ) : null}
          </div>

          <div className="flex gap-2">
            <Button
              variant="ghost"
              className="flex-1"
              onClick={() => {
                setForm(null);
                setMore(false);
              }}
            >
              Cancelar
            </Button>
            <Button variant="matcha" className="flex-1" disabled={busy || !form.name.trim()} onClick={() => void submitForm()}>
              {form.id ? "Guardar cambios" : "Agregar insumo"}
            </Button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}

/* --------------------- Panel de consumo por producto ------------------------- */

/**
 * «¿Cuánto lleva cada producto?» — la receta vista desde el insumo.
 *
 * Rediseñado el 30/11 porque la versión anterior no se entendía: un campo y
 * un «Guardar» por renglón, textos largos y la leche explicada aparte. Ahora:
 *
 *   · Una pregunta clara arriba y, por producto, una tarjeta con − / + y la
 *     cantidad en palabras («3 g por bebida»), más lo que cuesta si hay costo.
 *   · Los cambios se marcan (borde verde, «Se quitará») y se guardan todos
 *     juntos con un solo botón al final, que dice cuántos cambios lleva.
 *   · Agregar a otro producto es un renglón más en la misma lista.
 *   · La leche va en su propio bloque con una frase corta.
 */
function IngredientUsagePanel({
  ingredient,
  onClose,
}: {
  ingredient: Ingredient;
  onClose: () => void;
}) {
  const { state, submit, busy, currency, notify } = useStore();
  type Product = (typeof state.products)[number];

  // Cantidades en edición, por clave «productId» o «milk-productId».
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [removed, setRemoved] = useState<Record<string, boolean>>({});
  const [added, setAdded] = useState<{ productId: string; qty: string }[]>([]);

  const step = ingredient.unit === "pza" ? 1 : ingredient.unit === "g" ? 1 : 10;
  const unitWord =
    ingredient.unit === "pza" ? "pza" : ingredient.unit === "g" ? "g" : "ml";

  const direct = state.products
    .map((product) => {
      const line = product.recipe.find((r) => r.ingredientId === ingredient.id);
      return line ? { product, qty: line.qty } : null;
    })
    .filter((x): x is { product: Product; qty: number } => Boolean(x))
    .sort((a, b) => a.product.name.localeCompare(b.product.name, "es"));

  const asMilk = state.milks.find((m) => m.ingredientId === ingredient.id);
  const viaMilk = asMilk
    ? state.products
        .filter((p) => p.recipe.some((r) => r.ingredientId === "milk"))
        .sort((a, b) => a.name.localeCompare(b.name, "es"))
    : [];

  const takenIds = new Set([...direct.map((d) => d.product.id), ...added.map((a) => a.productId)]);
  const available = state.products
    .filter((p) => !takenIds.has(p.id))
    .sort((a, b) => a.name.localeCompare(b.name, "es"));

  const costOf = (qty: number) =>
    ingredient.unitCost > 0 && qty > 0 ? money(qty * ingredient.unitCost, currency) : null;

  /* ------------------------------ Cambios ------------------------------ */

  const changedKeys = [
    ...direct
      .filter(({ product, qty }) => {
        const k = product.id;
        return removed[k] || (drafts[k] !== undefined && Number(drafts[k]) !== qty && Number(drafts[k]) > 0);
      })
      .map(({ product }) => product.id),
    ...viaMilk
      .filter((p) => {
        const k = `milk-${p.id}`;
        const qty = p.recipe.find((r) => r.ingredientId === "milk")?.qty ?? 0;
        return drafts[k] !== undefined && Number(drafts[k]) !== qty && Number(drafts[k]) > 0;
      })
      .map((p) => `milk-${p.id}`),
  ];
  const validAdds = added.filter((a) => a.productId && Number(a.qty) > 0);
  const pending = changedKeys.length + validAdds.length;

  /** Guarda un producto con su receta nueva. */
  const saveRecipe = (product: Product, recipe: { ingredientId: string; qty: number }[]) =>
    submit(
      () =>
        saveProduct({
          id: product.id,
          name: product.name,
          category: product.category,
          price: product.price,
          desc: product.desc,
          emoji: product.emoji,
          active: product.active,
          popular: product.popular,
          mods: product.mods,
          recipe,
        }),
      { silent: true },
    );

  const saveAll = async () => {
    // Se junta todo lo que cambia por producto, para guardar cada uno una vez.
    const touched = new Map<string, Product>();
    for (const k of changedKeys) {
      const id = k.startsWith("milk-") ? k.slice(5) : k;
      const p = state.products.find((x) => x.id === id);
      if (p) touched.set(id, p);
    }
    for (const a of validAdds) {
      const p = state.products.find((x) => x.id === a.productId);
      if (p) touched.set(p.id, p);
    }

    let saved = 0;
    for (const product of touched.values()) {
      let recipe = product.recipe.map((r) => ({ ingredientId: r.ingredientId, qty: r.qty }));
      const k = product.id;
      if (removed[k]) {
        recipe = recipe.filter((r) => r.ingredientId !== ingredient.id);
      } else if (drafts[k] !== undefined && Number(drafts[k]) > 0) {
        recipe = recipe.map((r) => (r.ingredientId === ingredient.id ? { ...r, qty: Number(drafts[k]) } : r));
      }
      const mk = `milk-${product.id}`;
      if (drafts[mk] !== undefined && Number(drafts[mk]) > 0) {
        recipe = recipe.map((r) => (r.ingredientId === "milk" ? { ...r, qty: Number(drafts[mk]) } : r));
      }
      const add = validAdds.find((a) => a.productId === product.id);
      if (add) recipe.push({ ingredientId: ingredient.id, qty: Number(add.qty) });

      const ok = await saveRecipe(product, recipe);
      if (ok === null) return; // el aviso de error ya salió; lo guardado hasta aquí se queda
      saved += 1;
    }
    setDrafts({});
    setRemoved({});
    setAdded([]);
    notify(
      "Cambios guardados",
      `${saved} producto${saved === 1 ? "" : "s"} actualizado${saved === 1 ? "" : "s"}`,
    );
  };

  /* ------------------------------ Renglón ------------------------------ */

  /** Una tarjeta por producto. Función, no componente, para no perder el foco. */
  const card = (
    key: string,
    product: Product,
    original: number,
    opts: { removable?: boolean; isNew?: boolean } = {},
  ) => {
    const isRemoved = !!removed[key];
    const value = drafts[key] ?? String(original);
    const n = Number(value);
    const changed = !isRemoved && !opts.isNew && drafts[key] !== undefined && n !== original;
    const set = (v: string) => setDrafts((d) => ({ ...d, [key]: v }));
    const bump = (delta: number) => set(String(Math.max(0, Math.round((n + delta) * 1000) / 1000)));
    return (
      <li
        key={key}
        className={cx(
          "rounded-2xl border bg-white p-3.5 transition",
          isRemoved ? "border-danger/30 bg-danger/5" : changed ? "border-matcha" : "border-line",
        )}
      >
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-cream text-xl" aria-hidden>
            {product.emoji}
          </span>
          <span className="min-w-0 flex-1">
            <span className={cx("block truncate text-sm font-extrabold text-ink", isRemoved && "line-through opacity-60")}>
              {product.name}
            </span>
            <span className="block text-xs text-muted">
              {isRemoved
                ? "Se quitará: ya no descontará este insumo"
                : n > 0
                  ? `Cada uno descuenta ${unitLabel(n, ingredient.unit)}${costOf(n) ? ` · cuesta ${costOf(n)}` : ""}`
                  : "Escribe una cantidad"}
            </span>
          </span>
          {isRemoved ? (
            <Button variant="ghost" size="sm" onClick={() => setRemoved((r) => ({ ...r, [key]: false }))}>
              Deshacer
            </Button>
          ) : (
            <span className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Menos"
                onClick={() => bump(-step)}
                className="focus-ring flex h-9 w-9 items-center justify-center rounded-full border border-line text-base font-extrabold text-ink hover:border-matcha"
              >
                −
              </button>
              <Input
                type="text"
                inputMode="decimal"
                autoComplete="off"
                aria-label={`Cantidad de ${ingredient.name} en ${product.name}`}
                value={value}
                onChange={(e) => {
                  const text = numericText(e.target.value);
                  if (text !== null) set(text);
                }}
                className="w-20 text-center font-bold"
              />
              <span className="w-7 text-xs font-bold text-muted">{unitWord}</span>
              <button
                type="button"
                aria-label="Más"
                onClick={() => bump(step)}
                className="focus-ring flex h-9 w-9 items-center justify-center rounded-full border border-line text-base font-extrabold text-ink hover:border-matcha"
              >
                +
              </button>
              {opts.removable ? (
                <button
                  type="button"
                  aria-label={`Quitar de ${product.name}`}
                  title="Quitar de este producto"
                  onClick={() => setRemoved((r) => ({ ...r, [key]: true }))}
                  className="focus-ring ml-1 flex h-9 w-9 items-center justify-center rounded-full text-muted hover:bg-danger/10 hover:text-danger"
                >
                  🗑️
                </button>
              ) : null}
            </span>
          )}
        </div>
      </li>
    );
  };

  return (
    <div className="space-y-5">
      {/* La pregunta, en grande, para que se entienda qué es esta pantalla. */}
      <div className="-mt-2 rounded-2xl bg-matcha-mist px-4 py-3.5">
        <p className="display text-lg leading-snug text-ink">
          ¿Cuánto {ingredient.name.toLowerCase()} lleva cada producto?
        </p>
        <p className="mt-1 text-xs leading-5 text-muted">
          Cada vez que se vende uno, se descuenta esa cantidad del inventario.
          {ingredient.isPackaging ? " Como es empaque, solo en pedidos para llevar." : ""}
        </p>
      </div>

      <section>
        <p className="eyebrow">Productos que lo usan · {direct.length + added.length}</p>
        {direct.length || added.length ? (
          <ul className="mt-2 space-y-2">
            {direct.map(({ product, qty }) => card(product.id, product, qty, { removable: true }))}
            {added.map((a, idx) => {
              const product = state.products.find((p) => p.id === a.productId);
              return (
                <li key={`new-${idx}`} className="rounded-2xl border border-dashed border-matcha bg-matcha-mist/40 p-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-matcha-deep px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-white">Nuevo</span>
                    <Select
                      aria-label="Producto"
                      value={a.productId}
                      onChange={(e) =>
                        setAdded((list) => list.map((x, i) => (i === idx ? { ...x, productId: e.target.value } : x)))
                      }
                      className="min-w-0 flex-1"
                    >
                      <option value="">¿Qué producto?</option>
                      {product ? <option value={product.id}>{product.name}</option> : null}
                      {available.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.emoji} {p.name}
                        </option>
                      ))}
                    </Select>
                    <span className="flex items-center gap-1.5">
                      <Input
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        aria-label="Cantidad"
                        placeholder="0"
                        value={a.qty}
                        onChange={(e) => {
                          const text = numericText(e.target.value);
                          if (text !== null)
                            setAdded((list) => list.map((x, i) => (i === idx ? { ...x, qty: text } : x)));
                        }}
                        className="w-20 text-center font-bold"
                      />
                      <span className="w-7 text-xs font-bold text-muted">{unitWord}</span>
                    </span>
                    <button
                      type="button"
                      aria-label="Cancelar"
                      onClick={() => setAdded((list) => list.filter((_, i) => i !== idx))}
                      className="focus-ring flex h-9 w-9 items-center justify-center rounded-full text-muted hover:bg-cream hover:text-ink"
                    >
                      ×
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-2 rounded-2xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">
            {asMilk && viaMilk.length
              ? "Ningún producto lo lleva fijo. Se gasta cuando el cliente elige esta leche (abajo)."
              : "Todavía ningún producto lo usa. Agrégalo a uno para que se descuente al venderlo."}
          </p>
        )}
        {available.length ? (
          <Button
            variant="ghost"
            size="sm"
            className="mt-2"
            onClick={() => setAdded((list) => [...list, { productId: "", qty: "" }])}
          >
            + Agregar a otro producto
          </Button>
        ) : null}
      </section>

      {asMilk && viaMilk.length ? (
        <section>
          <p className="eyebrow">Cuando el cliente elige «{asMilk.name}»</p>
          <p className="mt-1 text-xs leading-5 text-muted">
            Estos productos llevan leche. Esta cantidad es la misma sin importar qué leche elija el cliente.
          </p>
          <ul className="mt-2 space-y-2">
            {viaMilk.map((p) =>
              card(`milk-${p.id}`, p, p.recipe.find((r) => r.ingredientId === "milk")?.qty ?? 0),
            )}
          </ul>
        </section>
      ) : null}

      {/* Un solo botón para todo: dice cuántos cambios lleva. */}
      <div className="sticky bottom-0 -mx-1 flex flex-wrap items-center justify-between gap-3 border-t border-line bg-white px-1 pt-4">
        <p className="text-xs text-muted">
          {pending ? `${pending} cambio${pending === 1 ? "" : "s"} sin guardar` : "Sin cambios"}
        </p>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={onClose}>
            {pending ? "Descartar" : "Cerrar"}
          </Button>
          <Button variant="matcha" disabled={busy || !pending} onClick={() => void saveAll()}>
            Guardar cambios
          </Button>
        </div>
      </div>
    </div>
  );
}
