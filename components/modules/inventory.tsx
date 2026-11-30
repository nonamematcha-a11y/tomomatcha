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
  UNIT_LABELS,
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
  Field,
  FlagGate,
  Input,
  Modal,
  NumberInput,
  PageHeader,
  Select,
  Stat,
  Toggle,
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

/* ---------------------------------- Conteo ---------------------------------- */

/**
 * Conteo de todo el almacén de una sentada: se escribe lo que hay frente a
 * cada insumo, se ve la diferencia al momento y se guarda todo junto. Lo que
 * se deja vacío no se toca.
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
      <div className="-mt-2 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">Escribe lo que hay. Lo que dejes vacío no cambia.</p>
        <label className="flex items-center gap-2 text-xs font-bold text-ink">
          <Toggle checked={onlyAlert} onChange={setOnlyAlert} label="Solo los que están en alerta" />
          Solo en alerta
        </label>
      </div>
      <ul className="max-h-[55vh] divide-y divide-line overflow-y-auto rounded-2xl border border-line">
        {list.map((ing) => {
          const v = values[ing.id] ?? "";
          const diff = v.trim() === "" ? null : Math.round((Number(v) - ing.stock) * 1000) / 1000;
          return (
            <li key={ing.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 px-4 py-2.5">
              <span className="min-w-0">
                <span className="block truncate text-sm font-bold text-ink">{ing.name}</span>
                <span className="block text-[11px] text-muted">
                  Sistema: {unitLabel(Math.round(ing.stock * 100) / 100, ing.unit)}
                </span>
              </span>
              <span
                className={cx(
                  "w-20 text-right text-xs font-extrabold tabular-nums",
                  diff === null || diff === 0 ? "text-muted" : diff > 0 ? "text-matcha-deep" : "text-danger",
                )}
              >
                {diff === null ? "" : diff === 0 ? "Igual ✓" : `${diff > 0 ? "+" : "−"}${Math.abs(diff)}`}
              </span>
              <span className="flex items-center gap-1.5">
                <Input
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  aria-label={`Contado de ${ing.name}`}
                  placeholder="—"
                  value={v}
                  onChange={(e) => {
                    const text = numericText(e.target.value);
                    if (text !== null) setValues((s) => ({ ...s, [ing.id]: text }));
                  }}
                  className="w-24 text-center"
                />
                <span className="w-7 text-xs font-bold text-muted">{ing.unit}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted">
          {filled.length
            ? `${filled.length} contado${filled.length === 1 ? "" : "s"} · ${changed} con diferencia`
            : "Aún no has escrito ningún conteo"}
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
 * Lo que llegó del proveedor, con lo que se pagó. Suma la existencia y
 * recalcula el costo por unidad de cada insumo (promedio ponderado).
 */
function PurchaseSheet({ preselect, onClose }: { preselect: string | null; onClose: () => void }) {
  const { state, submit, busy, currency } = useStore();
  const [supplier, setSupplier] = useState("");
  const [rows, setRows] = useState<PurchaseDraft[]>([
    { ingredientId: preselect ?? "", qty: "", total: "" },
  ]);
  const ingredients = [...state.ingredients].sort((a, b) => a.name.localeCompare(b.name, "es"));
  const valid = rows.filter((r) => r.ingredientId && Number(r.qty) > 0);
  const totalPaid = valid.reduce((s, r) => s + (Number(r.total) || 0), 0);

  const update = (idx: number, patch: Partial<PurchaseDraft>) =>
    setRows((rs) => rs.map((r, i) => (i === idx ? { ...r, ...patch } : r)));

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
        detail: (n) =>
          `${n} insumo${n === 1 ? "" : "s"}${totalPaid ? ` · ${money(totalPaid, currency)}` : ""}`,
      },
    );
    if (done !== null) onClose();
  };

  return (
    <div className="space-y-4">
      <Field label="Proveedor" hint="Opcional · queda en el historial">
        <Input value={supplier} maxLength={80} onChange={(e) => setSupplier(e.target.value)} placeholder="Ej. Distribuidora del centro" />
      </Field>

      <div className="space-y-2">
        <div className="hidden grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] gap-2 px-1 text-[10px] font-extrabold uppercase tracking-[0.14em] text-muted sm:grid">
          <span>Insumo</span>
          <span>Llegó</span>
          <span>Pagaste</span>
          <span className="w-8" />
        </div>
        {rows.map((r, idx) => {
          const ing = state.ingredients.find((i) => i.id === r.ingredientId);
          const unitCost = Number(r.qty) > 0 && r.total.trim() !== "" ? Number(r.total) / Number(r.qty) : null;
          return (
            <div key={idx} className="rounded-2xl border border-line p-3 sm:border-0 sm:p-0">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-center">
                <Select
                  aria-label="Insumo"
                  value={r.ingredientId}
                  onChange={(e) => update(idx, { ingredientId: e.target.value })}
                  className="col-span-2 sm:col-span-1"
                >
                  <option value="">Elige un insumo…</option>
                  {ingredients.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                    </option>
                  ))}
                </Select>
                <span className="flex items-center gap-1.5">
                  <Input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    aria-label="Cantidad que llegó"
                    placeholder="0"
                    value={r.qty}
                    onChange={(e) => {
                      const text = numericText(e.target.value);
                      if (text !== null) update(idx, { qty: text });
                    }}
                    className="text-center"
                  />
                  <span className="w-7 text-xs font-bold text-muted">{ing?.unit ?? ""}</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-muted">$</span>
                  <Input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    aria-label="Total pagado"
                    placeholder="Opcional"
                    value={r.total}
                    onChange={(e) => {
                      const text = numericText(e.target.value);
                      if (text !== null) update(idx, { total: text });
                    }}
                    className="text-center"
                  />
                </span>
                <button
                  type="button"
                  aria-label="Quitar renglón"
                  disabled={rows.length === 1}
                  onClick={() => setRows((rs) => rs.filter((_, i) => i !== idx))}
                  className="focus-ring hidden h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-cream hover:text-danger disabled:opacity-30 sm:flex"
                >
                  ×
                </button>
              </div>
              {ing && unitCost !== null ? (
                <p className="mt-1.5 px-1 text-[11px] text-muted">
                  Sale a <strong className="text-ink">{costLabel(unitCost, ing.unit, currency)}</strong>
                  {ing.unitCost > 0 ? ` · antes ${costLabel(ing.unitCost, ing.unit, currency)}` : ""}
                </p>
              ) : null}
            </div>
          );
        })}
        <Button
          variant="ghost"
          size="sm"
          disabled={rows.length >= 40}
          onClick={() => setRows((rs) => [...rs, { ingredientId: "", qty: "", total: "" }])}
        >
          + Otro insumo
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <p className="text-sm text-ink">
          {valid.length} insumo{valid.length === 1 ? "" : "s"}
          {totalPaid ? (
            <>
              {" "}· <strong>{money(totalPaid, currency)}</strong>
            </>
          ) : null}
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

function IngredientForm({
  form,
  setForm,
}: {
  form: IngredientInput | null;
  setForm: (f: IngredientInput | null) => void;
}) {
  const { submit, busy } = useStore();
  const submitForm = async () => {
    if (!form) return;
    const saved = await submit(() => saveIngredient(form), {
      title: form.id ? "Insumo actualizado" : "Insumo agregado",
      detail: form.name,
    });
    if (saved) setForm(null);
  };
  const perBig = form && form.unit !== "pza";
  return (
    <Modal open={!!form} onClose={() => setForm(null)} title={form?.id ? "Editar insumo" : "Nuevo insumo"}>
      {form ? (
        <div className="space-y-4">
          <Field label="Nombre">
            <Input autoFocus value={form.name} maxLength={120} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ej. Matcha grado latte" />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Unidad" hint="Cómo se mide este insumo">
              <Select value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value as Unit })}>
                {(Object.keys(UNIT_LABELS) as Unit[]).map((unit) => (
                  <option key={unit} value={unit}>
                    {unit} · {UNIT_LABELS[unit]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label={perBig ? `Costo por ${form.unit === "g" ? "kilo" : "litro"}` : "Costo por pieza"}
              hint="Opcional · las compras lo actualizan solas"
            >
              <NumberInput
                value={form.unitCost === null || form.unitCost === undefined ? null : perBig ? Math.round(form.unitCost * 1000 * 100) / 100 : form.unitCost}
                onValueChange={(v) => setForm({ ...form, unitCost: v === null ? null : perBig ? v / 1000 : v })}
              />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Mínimo" hint="Debajo de esto se marca por resurtir">
              <NumberInput value={form.min} onValueChange={(v) => setForm({ ...form, min: v ?? 0 })} />
            </Field>
            <Field label="Nivel objetivo" hint="Cuánto hay cuando está bien surtido (opcional)">
              <NumberInput value={form.parLevel} onValueChange={(v) => setForm({ ...form, parLevel: v })} />
            </Field>
          </div>

          {form.parLevel && form.parLevel > 0 ? (
            <div className="flex flex-wrap items-center gap-2 rounded-xl2 bg-cream px-4 py-3">
              <p className="text-xs font-bold text-ink">
                El mínimo es el {Math.round((form.min / form.parLevel) * 100)}% del objetivo
              </p>
              {[25, 50, 75].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setForm({ ...form, min: Math.round(((form.parLevel ?? 0) * pct) / 100 * 100) / 100 })}
                  className="focus-ring rounded-full border border-line bg-white px-3 py-1 text-xs font-extrabold text-ink hover:border-matcha"
                >
                  Avisar al {pct}%
                </button>
              ))}
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Uso semanal" hint="Referencia mientras no haya ventas (opcional)">
              <NumberInput value={form.weeklyUse} onValueChange={(v) => setForm({ ...form, weeklyUse: v ?? 0 })} />
            </Field>
            {!form.id ? (
              <Field label="Existencia inicial" hint="Lo que hay ahora en la barra">
                <NumberInput value={form.stock} onValueChange={(v) => setForm({ ...form, stock: v ?? 0 })} />
              </Field>
            ) : null}
          </div>

          <label className="flex items-start justify-between gap-3 rounded-xl2 border border-line bg-paper px-4 py-3">
            <span className="min-w-0">
              <span className="block text-sm font-bold text-ink">Es empaque</span>
              <span className="mt-0.5 block text-xs leading-5 text-muted">
                Vasos, tapas, servilletas, popotes. Solo se descuentan cuando el pedido es para llevar.
              </span>
            </span>
            <Toggle checked={form.isPackaging} onChange={(v) => setForm({ ...form, isPackaging: v })} label="Es empaque" />
          </label>

          <div className="flex gap-2 pt-2">
            <Button variant="ghost" className="flex-1" onClick={() => setForm(null)}>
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
 * La vista inversa de la receta: partiendo de un insumo, cuánto gasta cada
 * producto y la posibilidad de corregirlo ahí mismo. El cliente lo pidió así
 * porque es como piensa el inventario: "¿quién se está comiendo mi leche?".
 */
function IngredientUsagePanel({
  ingredient,
  onClose,
}: {
  ingredient: Ingredient;
  onClose: () => void;
}) {
  const { state, submit, busy } = useStore();
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  // Productos que lo usan directamente en su receta.
  const direct = state.products
    .map((product) => {
      const line = product.recipe.find((r) => r.ingredientId === ingredient.id);
      return line ? { product, qty: line.qty } : null;
    })
    .filter((x): x is { product: (typeof state.products)[number]; qty: number } =>
      Boolean(x),
    );

  // Si el insumo es una leche, se consume por el renglón "leche elegida".
  const asMilk = state.milks.find((m) => m.ingredientId === ingredient.id);
  const viaMilk = asMilk
    ? state.products.filter((p) => p.recipe.some((r) => r.ingredientId === "milk"))
    : [];

  const available = state.products.filter(
    (p) => !p.recipe.some((r) => r.ingredientId === ingredient.id),
  );
  const [addProductId, setAddProductId] = useState("");
  const [addQty, setAddQty] = useState("");

  /**
   * Guarda el producto completo con la cantidad nueva para un renglón de su
   * receta. `targetId` es el insumo, o "milk" para el renglón «leche elegida».
   */
  const saveQty = async (
    product: (typeof state.products)[number],
    targetId: string,
    qty: number | null,
  ) => {
    const recipe = product.recipe
      .filter((r) => r.ingredientId !== targetId)
      .map((r) => ({ ingredientId: r.ingredientId, qty: r.qty }));
    if (qty !== null && qty > 0) {
      recipe.push({ ingredientId: targetId, qty });
    }
    return submit(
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
      {
        title: qty === null ? "Insumo quitado de la receta" : "Receta actualizada",
        detail: product.name,
      },
    );
  };

  /**
   * Un renglón editable. Es una función, no un componente, para que el campo
   * no pierda el foco mientras se escribe.
   */
  const usageRow = (
    draftKey: string,
    product: (typeof state.products)[number],
    qty: number,
    unit: string,
    onSave: (value: number) => void,
    onRemove?: () => void,
  ) => {
    const value = drafts[draftKey] ?? String(qty);
    const changed = Number(value) !== qty;
    return (
      <div
        key={draftKey}
        className="flex flex-wrap items-center gap-3 rounded-xl2 border border-line bg-paper px-4 py-3"
      >
        <span className="text-lg" aria-hidden>
          {product.emoji}
        </span>
        <span className="min-w-0 flex-1 truncate text-sm font-bold text-ink">
          {product.name}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            aria-label={`Cantidad de ${ingredient.name} en ${product.name}`}
            value={value}
            onChange={(e) => {
              const text = numericText(e.target.value);
              if (text !== null) setDrafts((d) => ({ ...d, [draftKey]: text }));
            }}
            className="w-24 text-center"
          />
          <span className="w-8 text-xs font-bold text-muted">{unit}</span>
        </span>
        <Button
          variant={changed ? "matcha" : "ghost"}
          size="sm"
          disabled={busy || !changed || !(Number(value) > 0)}
          onClick={() => onSave(Number(value))}
        >
          Guardar
        </Button>
        {onRemove ? (
          <ConfirmButton
            label="Quitar"
            confirmLabel="Sí"
            disabled={busy}
            onConfirm={onRemove}
          />
        ) : null}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <p className="-mt-2 text-sm leading-6 text-muted">
        Cuánto <strong>{ingredient.name}</strong> gasta cada producto al venderse.
        Lo que cambies aquí es lo que se descontará del inventario en la próxima
        venta.
      </p>

      {direct.length ? (
        <div className="space-y-2">
          {direct.map(({ product, qty }) =>
            usageRow(
              product.id,
              product,
              qty,
              ingredient.unit,
              (value) => void saveQty(product, ingredient.id, value),
              () => void saveQty(product, ingredient.id, null),
            ),
          )}
        </div>
      ) : (
        <p className="rounded-xl2 border border-dashed border-line px-4 py-6 text-center text-sm leading-6 text-muted">
          {asMilk && viaMilk.length
            ? "Ningún producto lo lleva por receta fija; se consume por la leche que elige el cliente, abajo."
            : "Ningún producto tiene este insumo en su receta todavía."}
        </p>
      )}

      {/* ------------------------- Alta desde este panel ------------------------- */}
      {available.length ? (
        <div className="border-t border-line pt-4">
          <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-muted">
            Agregar a la receta de otro producto
          </p>
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <span className="min-w-[12rem] flex-1">
              <Select
                aria-label="Producto"
                value={addProductId}
                onChange={(e) => setAddProductId(e.target.value)}
              >
                <option value="">Elige un producto…</option>
                {available.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Input
                type="text"
                inputMode="decimal"
                autoComplete="off"
                aria-label="Cantidad"
                placeholder="Cantidad"
                value={addQty}
                onChange={(e) => {
                  const text = numericText(e.target.value);
                  if (text !== null) setAddQty(text);
                }}
                className="w-28"
              />
              <span className="w-8 text-xs font-bold text-muted">
                {ingredient.unit}
              </span>
            </span>
            <Button
              variant="matcha"
              disabled={busy || !addProductId || !(Number(addQty) > 0)}
              onClick={async () => {
                const product = available.find((p) => p.id === addProductId);
                if (!product) return;
                const done = await saveQty(product, ingredient.id, Number(addQty));
                if (done) {
                  setAddProductId("");
                  setAddQty("");
                }
              }}
            >
              Agregar
            </Button>
          </div>
        </div>
      ) : null}

      {/* ------------------------- Consumo indirecto (leche) ------------------------- */}
      {asMilk && viaMilk.length ? (
        <div className="border-t border-line pt-4">
          <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-muted">
            También se consume como leche «{asMilk.name}»
          </p>
          <p className="mt-1 text-xs leading-5 text-muted">
            Estos productos llevan el renglón «leche elegida por el cliente»:
            descuentan de este insumo sólo cuando el cliente pide{" "}
            {asMilk.name.toLowerCase()}. La cantidad es la misma para cualquier
            leche que elija, así que cambiarla aquí la cambia para todas.
          </p>
          <div className="mt-2 space-y-2">
            {viaMilk.map((product) => {
              const qty =
                product.recipe.find((r) => r.ingredientId === "milk")?.qty ?? 0;
              return usageRow(
                `milk-${product.id}`,
                product,
                qty,
                "ml",
                (value) => void saveQty(product, "milk", value),
              );
            })}
          </div>
        </div>
      ) : null}

      {ingredient.isPackaging ? (
        <div className="rounded-xl2 border border-matcha/30 bg-matcha-mist px-4 py-3 text-xs leading-5 text-ink">
          Este insumo está marcado como <strong>empaque</strong>: solo se descuenta
          cuando el pedido se cobra «para llevar».
        </div>
      ) : null}

      <div className="border-t border-line pt-4">
        <Button variant="ghost" className="w-full" onClick={onClose}>
          Cerrar
        </Button>
      </div>
    </div>
  );
}
