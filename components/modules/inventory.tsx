"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  adjustStock,
  applyInventoryImport,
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
import { buildXlsx, colName, type XlsxSheet, type XlsxStyle } from "@/lib/xlsx-lite";
import { readFirstSheet } from "@/lib/xlsx-read";
import { analyzeImport, type ImportAnalysis, type ImportChange } from "@/lib/inventory-import";
import {
  dayKeyLabel,
  isPurchaseDay,
  money,
  shortDate,
  time,
  unitLabel,
  weekday,
} from "@/lib/format";
import {
  INGREDIENT_KINDS,
  INGREDIENT_SECTIONS,
  PROJECTION_DAYS,
  stockLevel,
  type Ingredient,
  type IngredientKind,
  type IngredientSection,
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
  QtyField,
  cx,
  numericText,
} from "@/components/ui";

/* ------------------------------- Utilidades ---------------------------------- */

type StockFilter = "todos" | "alerta" | "ok" | "revisar";
type SectionFilter = "todas" | IngredientSection;
type KindFilter = "todas" | IngredientKind;

/** Orden fijo de las categorías dentro de cada sección: líquidos, insumos, empaque… */
const KIND_ORDER = Object.keys(INGREDIENT_KINDS) as IngredientKind[];
const kindRank = (k: IngredientKind) => KIND_ORDER.indexOf(k);

const LEVEL_META: Record<
  StockLevel,
  { label: string; tone: "danger" | "amber" | "matcha"; bar: string }
> = {
  critico: { label: "Crítico", tone: "danger", bar: "bg-danger" },
  resurtir: { label: "Reabastecer", tone: "amber", bar: "bg-amber" },
  ok: { label: "Suficiente", tone: "matcha", bar: "bg-matcha" },
};

const FILTERS: { id: StockFilter; label: string }[] = [
  { id: "todos", label: "Todos" },
  { id: "alerta", label: "Bajo mínimo" },
  { id: "ok", label: "Suficientes" },
  { id: "revisar", label: "Por verificar" },
];

/** Etiqueta de color de la columna CATEGORIA del Excel de TomoMatcha. */
function KindChip({ ing }: { ing: Ingredient }) {
  const meta = INGREDIENT_KINDS[ing.kind];
  return (
    <span className={cx("inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.06em]", meta.chip)}>
      {meta.label}
    </span>
  );
}

/** Proveedores ya usados, para sugerirlos al escribir. */
function knownSuppliers(ingredients: Ingredient[]): string[] {
  return [...new Set(ingredients.map((i) => i.supplier).filter((x): x is string => !!x))].sort((a, b) =>
    a.localeCompare(b, "es"),
  );
}

/** Colores de las etiquetas CATEGORIA tal como están en el Excel de Valeria. */
const XLSX_KIND: Record<keyof typeof INGREDIENT_KINDS, { fill: string; color: string }> = {
  liquido: { fill: "E6D5F7", color: "6F42A6" },
  insumo: { fill: "FBD3B8", color: "B04A12" },
  empaque: { fill: "CFE2F3", color: "1F5A96" },
  produccion: { fill: "D9EAD3", color: "38761D" },
  reposteria: { fill: "F4CCCC", color: "990000" },
  venta: { fill: "C9D3E8", color: "3C4A6B" },
};

const SECTION_ORDER = new Map(INGREDIENT_SECTIONS.map((s, i) => [s.id, i]));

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

/**
 * La duración estimada solo se muestra en Producción y Repostería: TOMO pidió
 * quitarla del resto porque en leches, empaques y materia prima confundía
 * (decía «Se agota hoy» con existencia de sobra).
 */
function showsDuration(ing: Ingredient): boolean {
  return ing.kind === "produccion" || ing.kind === "reposteria";
}

function daysText(days: number | null): string {
  if (days === null) return "Sin consumo registrado";
  if (days < 1) return "Se agota hoy";
  const n = Math.floor(days);
  return `Duración estimada: ${n} día${n === 1 ? "" : "s"}`;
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
  section: "materia_prima",
  kind: "insumo",
  supplier: null,
  containerWeight: 0,
  toGoOnly: false,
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
  const { state, currency, tz } = useStore();
  const { lowStock } = useDerived();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<StockFilter>("todos");
  const [section, setSection] = useState<SectionFilter>("todas");
  const [kind, setKind] = useState<KindFilter>("todas");
  const [shopping, setShopping] = useState(false);
  const [imported, setImported] = useState<ImportAnalysis | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { notify } = useStore();
  const [tab, setTab] = useState<Tab>("existencias");
  const [form, setForm] = useState<IngredientInput | null>(null);
  const [recipeFor, setRecipeFor] = useState<Ingredient | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [counting, setCounting] = useState(false);
  const [purchase, setPurchase] = useState<PurchasePreset | null | false>(false);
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
    .filter(showsDuration)
    .map((ing) => ({ ing, days: projections.get(ing.id)?.days ?? null }))
    .filter((x): x is { ing: Ingredient; days: number } => x.days !== null)
    .sort((a, b) => a.days - b.days)[0];

  const counts: Record<StockFilter, number> = {
    todos: state.ingredients.length,
    alerta: lowStock.length,
    ok: state.ingredients.length - lowStock.length,
    revisar: state.ingredients.filter((i) => i.reviewNote).length,
  };

  const queryText = search.trim().toLowerCase();
  const visible = state.ingredients
    .filter((ing) => {
      const matchesQuery = !queryText || ing.name.toLowerCase().includes(queryText);
      const isAlert = ing.stock <= ing.min;
      const matchesFilter =
        filter === "todos" ||
        (filter === "revisar" ? !!ing.reviewNote : filter === "alerta" ? isAlert : !isAlert);
      const matchesSection = section === "todas" || ing.section === section;
      const matchesKind = kind === "todas" || ing.kind === kind;
      return matchesQuery && matchesFilter && matchesSection && matchesKind;
    })
    // Dentro de cada sección van juntos los de la misma categoría (todos los
    // líquidos, luego los insumos…, pedido de TomoMatcha 04/12); dentro de la
    // categoría, primero lo que está bajo mínimo.
    .sort((a, b) => {
      const byKind = kindRank(a.kind) - kindRank(b.kind);
      if (byKind) return byKind;
      const aAlert = a.stock <= a.min;
      const bAlert = b.stock <= b.min;
      if (aAlert !== bAlert) return aAlert ? -1 : 1;
      if (aAlert && bAlert) return ratioFor(a) - ratioFor(b) || a.name.localeCompare(b.name, "es");
      return a.name.localeCompare(b.name, "es");
    });

  /*
   * El archivo sale como un Excel de verdad (.xlsx) con la plantilla de
   * inventario de TomoMatcha: título amarillo, encabezado crema, franja roja
   * por sección, la categoría con su color y en amarillo el producto y la
   * cantidad de lo que está bajo mínimo, igual que lo marcaba Valeria a mano.
   * Las columnas A–F son las suyas; de la G en adelante, bajo «DATOS DEL
   * SISTEMA», lo que el sistema agrega.
   */
  const exportXlsx = () => {
    const FONT = "Roboto Mono";
    const base: XlsxStyle = { font: FONT, size: 10, align: "center", border: true, color: "231C16" };
    const head = [
      "CATEGORIA",
      "PRODUCTO",
      "CANTIDAD",
      "PROVEEDOR",
      "FECHA DE PREPARACION/ ENTREGA",
      "FECHA DE SALIDA",
    ];
    const sys = [
      "MÍNIMO",
      "ESTADO",
      "POR VERIFICAR",
      "COMPRAR (1 SEMANA)",
      "DURACIÓN ESTIMADA (DÍAS)",
      "COSTO POR UNIDAD",
      "VALOR",
    ];
    const width = head.length + sys.length;
    const lastCol = colName(width - 1);
    const kindOrder = Object.keys(INGREDIENT_KINDS);

    // Las fechas salen del lote más reciente de Preparados con el mismo nombre.
    const norm = (t: string) => t.trim().toLowerCase();
    const lots = new Map<string, { producedOn: string; expiresOn: string }>();
    for (const lot of [...state.preparedItems]
      .filter((l) => !l.discardedAt)
      .sort((x, y) => x.producedOn.localeCompare(y.producedOn))) {
      lots.set(norm(lot.name), { producedOn: lot.producedOn, expiresOn: lot.expiresOn });
    }
    const longDate = (key: string) => dayKeyLabel(key, { weekday: "long", day: "numeric", month: "long" });

    const rows: XlsxSheet["rows"] = [
      {
        height: 22,
        cells: [
          { v: "INVENTARIO", s: { ...base, fill: "F1C232", bold: true, size: 11 } },
          ...Array.from({ length: head.length - 1 }, () => ({ v: null, s: { ...base, fill: "F1C232" } })),
          { v: "DATOS DEL SISTEMA", s: { ...base, fill: "D9D9D9", bold: true } },
          ...Array.from({ length: sys.length - 1 }, () => ({ v: null, s: { ...base, fill: "D9D9D9" } })),
        ],
      },
      {
        height: 32,
        cells: [
          ...head.map((h) => ({ v: h, s: { ...base, fill: "FFE599", wrap: true } })),
          ...sys.map((h) => ({ v: h, s: { ...base, fill: "EFEFEF", wrap: true } })),
        ],
      },
    ];
    const merges = [`A1:${colName(head.length - 1)}1`, `${colName(head.length)}1:${lastCol}1`];

    for (const sec of INGREDIENT_SECTIONS) {
      const list = state.ingredients
        .filter((i) => i.section === sec.id)
        .sort(
          (x, y) =>
            kindOrder.indexOf(x.kind) - kindOrder.indexOf(y.kind) || x.name.localeCompare(y.name, "es"),
        );
      if (!list.length) continue;
      const r = rows.length + 1;
      rows.push({
        height: 18,
        cells: Array.from({ length: width }, (_, i) => ({
          v: i === 0 ? sec.label.toUpperCase() : null,
          s: { ...base, fill: "E06666", color: "FFFFFF", bold: true },
        })),
      });
      // Combinada sobre las columnas de la plantilla, para que el nombre quede
      // centrado ahí; las del sistema solo llevan el color.
      merges.push(`A${r}:${colName(head.length - 1)}${r}`, `${colName(head.length)}${r}:${lastCol}${r}`);

      for (const ing of list) {
        const p = projectionFor(ing, usage?.[ing.id]);
        const lot = lots.get(norm(ing.name));
        const kind = XLSX_KIND[ing.kind];
        const low = ing.min > 0 && ing.stock <= ing.min;
        const mark: XlsxStyle = low ? { ...base, fill: "FFFF00" } : base;
        const stock = Math.round(ing.stock * 1000) / 1000;
        rows.push({
          cells: [
            { v: INGREDIENT_KINDS[ing.kind].label.toUpperCase(), s: { ...base, fill: kind.fill, color: kind.color } },
            { v: ing.name, s: mark },
            { v: ing.unit === "pza" ? stock : `${stock} ${ing.unit}`, s: mark },
            { v: ing.supplier ?? "", s: ing.supplier === "TM" ? { ...base, color: "6AA84F" } : base },
            { v: lot ? longDate(lot.producedOn) : "", s: { ...base, color: "6AA84F" } },
            { v: lot ? longDate(lot.expiresOn) : "", s: { ...base, color: "CC0000" } },
            { v: ing.min ? unitLabel(ing.min, ing.unit) : "", s: base },
            {
              v: ing.stock <= 0 && ing.min <= 0 ? "Sin existencia" : LEVEL_META[stockLevel(ing)].label,
              s: low ? { ...base, color: "CC0000", bold: true } : base,
            },
            { v: ing.reviewNote ?? "", s: { ...base, align: "left", wrap: true, size: 9 } },
            { v: p.suggested > 0 ? unitLabel(p.suggested, ing.unit) : "", s: base },
            { v: p.days === null ? "" : Math.floor(p.days), s: base },
            { v: ing.unitCost > 0 ? costLabel(ing.unitCost, ing.unit, currency) : "", s: base },
            {
              v: ing.unitCost > 0 ? Math.round(Math.max(ing.stock, 0) * ing.unitCost * 100) / 100 : "",
              s: base,
            },
          ],
        });
      }
    }

    // Listas desplegables para capturar sin escribir: categoría (solo las
    // de la lista) y proveedor (sugiere los conocidos, acepta uno nuevo).
    // Se extienden 100 renglones abajo para productos nuevos.
    const lastRow = rows.length + 100;
    const blob = buildXlsx({
      name: "Inventario",
      rows,
      merges,
      freezeRows: 2,
      autoFilter: `A2:${lastCol}${rows.length}`,
      validations: [
        {
          range: `A3:A${lastRow}`,
          list: Object.values(INGREDIENT_KINDS).map((k) => k.label.toUpperCase()),
          strict: true,
        },
        { range: `D3:D${lastRow}`, list: knownSuppliers(state.ingredients) },
      ],
      widths: [15, 34, 18, 18, 24, 18, 12, 14, 44, 14, 14, 16, 12],
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `inventario-${state.todayKey}.xlsx`;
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

      {state.flags.inventario && !empty && isPurchaseDay(tz) ? (
        <StockAlert
          items={lowStock}
          onView={() => {
            setTab("existencias");
            setFilter("alerta");
          }}
        />
      ) : null}

      {empty ? (
        <EmptyState
          emoji="📦"
          title="Todavía no hay insumos"
          desc="Da de alta matcha, leches, empaques y repostería para que cada venta descuente su consumo. También puedes cargar el catálogo sugerido desde Ajustes."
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
                <p className="eyebrow">Valor del inventario</p>
                <p className="display mt-1 text-3xl tabular-nums text-ink">
                  {money(inventoryValue, currency)}
                </p>
                <p className="mt-1 text-xs text-muted">
                  {withoutCost
                    ? `${withoutCost} insumo${withoutCost === 1 ? "" : "s"} sin costo`
                    : "Valuado a costo de compra"}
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
                <p className="eyebrow">Bajo mínimo</p>
                <p
                  className={cx(
                    "display mt-1 text-3xl tabular-nums",
                    lowStock.length ? "text-amber" : "text-ink",
                  )}
                >
                  {lowStock.length}
                </p>
                <p className="mt-1 text-xs text-muted">
                  {lowStock.length ? "En el mínimo o por debajo" : "Ningún insumo bajo el mínimo"}
                </p>
              </button>
              <div className="p-5">
                <p className="eyebrow">Próximo a agotarse</p>
                <p className="display mt-1 truncate text-xl leading-8 text-ink">
                  {firstOut ? firstOut.ing.name : "Sin datos"}
                </p>
                <p className={cx("mt-1 text-xs", firstOut && firstOut.days < 3 ? "font-bold text-danger" : "text-muted")}>
                  {firstOut ? daysText(firstOut.days) : "Requiere historial de consumo"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShopping(true)}
                className="focus-ring border-l border-line p-5 text-left transition hover:bg-cream/60 lg:border-l-0"
              >
                <p className="eyebrow">Compra sugerida</p>
                <p className="display mt-1 text-3xl tabular-nums text-ink">{toBuy.length}</p>
                <p className="mt-1 text-xs text-muted">
                  {toBuy.length ? "Ver lista por proveedor ›" : "Sin compras pendientes"}
                </p>
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t border-line bg-cream/50 px-5 py-3">
              <Button variant="matcha" onClick={() => setCounting(true)}>
                🧮 Conteo físico
              </Button>
              <Button variant="ghost" onClick={() => setPurchase(null)}>
                📥 Registrar compra
              </Button>
              <Button variant="ghost" onClick={exportXlsx}>
                Exportar a Excel
              </Button>
              {isAdmin ? (
                <>
                  <Button variant="ghost" onClick={() => fileRef.current?.click()}>
                    📤 Importar desde Excel
                  </Button>
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      try {
                        const rows = await readFirstSheet(file);
                        setImported(analyzeImport(rows, state.ingredients));
                      } catch (err) {
                        notify(
                          "No se pudo leer el archivo",
                          err instanceof Error ? err.message : "Verifica que sea el Excel de inventario (.xlsx).",
                          "warn",
                        );
                      }
                    }}
                  />
                </>
              ) : null}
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
                  {FILTERS.filter((f) => f.id !== "revisar" || counts.revisar > 0).map((f) => (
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
                      {f.id === "revisar" ? "⚠ " : ""}
                      {f.label} · {counts[f.id]}
                    </button>
                  ))}
                </div>
              </div>

              {/* Las mismas secciones del Excel de inventario. */}
              <div className="flex flex-wrap gap-2">
                {[
                  // Carbón para «Todo»; cada sección con su color.
                  { id: "todas" as SectionFilter, label: "Todo", emoji: "", bar: "bg-ink text-paper", soft: "bg-ink/10 text-ink hover:bg-ink/20" },
                  ...INGREDIENT_SECTIONS,
                ].map((sec) => {
                  const n =
                    sec.id === "todas"
                      ? state.ingredients.length
                      : state.ingredients.filter((i) => i.section === sec.id).length;
                  if (sec.id !== "todas" && !n) return null;
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      aria-pressed={section === sec.id}
                      onClick={() => setSection(sec.id)}
                      className={cx(
                        "focus-ring rounded-xl px-3.5 py-2 text-xs font-extrabold transition",
                        section === sec.id ? sec.bar : sec.soft,
                      )}
                    >
                      {sec.emoji ? `${sec.emoji} ` : ""}
                      {sec.label} · {n}
                    </button>
                  );
                })}
              </div>

              {/* Tipo de insumo, contado dentro de la sección elegida. */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-muted">Tipo</span>
                {(["todas", ...KIND_ORDER] as KindFilter[]).map((k) => {
                  const inSection = state.ingredients.filter((i) => section === "todas" || i.section === section);
                  const n = k === "todas" ? inSection.length : inSection.filter((i) => i.kind === k).length;
                  if (k !== "todas" && !n) return null;
                  const active = kind === k;
                  return (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setKind(k)}
                      className={cx(
                        "focus-ring rounded-full px-3 py-1.5 text-[11px] font-extrabold transition",
                        k === "todas"
                          ? active
                            ? "bg-ink text-paper"
                            : "bg-ink/10 text-ink hover:bg-ink/20"
                          : cx(INGREDIENT_KINDS[k].chip, active ? "ring-2 ring-ink ring-offset-1" : "opacity-80 hover:opacity-100"),
                      )}
                    >
                      {k === "todas" ? "Todos" : INGREDIENT_KINDS[k].label} · {n}
                    </button>
                  );
                })}
              </div>

              {visible.length ? (
                <div className="space-y-5">
                  {INGREDIENT_SECTIONS.map((sec) => ({ ...sec, items: visible.filter((i) => i.section === sec.id) }))
                    .filter((group) => group.items.length)
                    .map((group) => (
                <section key={group.id} className="overflow-hidden rounded-[24px] border border-line bg-white shadow-card">
                  <p className={cx("px-5 py-2 text-center text-xs font-extrabold uppercase tracking-[0.18em]", group.bar)}>
                    {group.emoji} {group.label} · {group.items.length}
                  </p>
                  <div className="hidden grid-cols-[minmax(0,2.2fr)_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_auto] gap-4 border-b border-line bg-cream/50 px-5 py-2.5 text-[10px] font-extrabold uppercase tracking-[0.14em] text-muted md:grid">
                    <span>Insumo</span>
                    <span className="text-center">Nivel</span>
                    <span className="text-center">Existencia</span>
                    <span className="text-center" title="Días que cubre la existencia al ritmo de consumo de los últimos 14 días">
                      {group.items.some(showsDuration) ? "Duración estimada" : ""}
                    </span>
                    <span className="w-6" />
                  </div>
                  <ul className="divide-y divide-line">
                    {group.items.map((ing, idx) => {
                      const meta = LEVEL_META[stockLevel(ing)];
                      const newKind = idx === 0 || group.items[idx - 1].kind !== ing.kind;
                      const proj = projections.get(ing.id) ?? null;
                      const short = proj?.days !== null && proj?.days !== undefined && proj.days < 3;
                      const scale = Math.max(ing.parLevel ?? 0, ing.min * 2, ing.stock, 1);
                      return (
                        <li key={ing.id}>
                          {newKind ? (
                            <p className="flex items-center gap-2 bg-cream/40 px-5 py-1.5">
                              <span
                                className={cx(
                                  "rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide",
                                  INGREDIENT_KINDS[ing.kind].chip,
                                )}
                              >
                                {INGREDIENT_KINDS[ing.kind].label}
                              </span>
                              <span className="text-[11px] font-bold text-muted">
                                {group.items.filter((x) => x.kind === ing.kind).length}
                              </span>
                            </p>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => setDetailId(ing.id)}
                            className="focus-ring grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-3.5 text-left transition hover:bg-cream/50 md:grid-cols-[minmax(0,2.2fr)_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
                          >
                            <span className="min-w-0">
                              <span className="flex items-center gap-2">
                                <span aria-hidden className={cx("h-2 w-2 shrink-0 rounded-full", meta.bar)} />
                                <span className="truncate text-sm font-extrabold text-ink">{ing.name}</span>
                                <KindChip ing={ing} />
                                {ing.reviewNote ? <Badge tone="amber">Por verificar</Badge> : null}
                              </span>
                              <span className="mt-0.5 block truncate pl-4 text-xs text-muted">
                                {ing.stock <= 0 && ing.min <= 0 ? "Sin existencia" : meta.label} · mínimo {unitLabel(ing.min, ing.unit)}
                                {ing.supplier ? ` · ${ing.supplier}` : ""}
                              </span>
                            </span>

                            {/* Barra con la marca del mínimo: se ve de reojo qué tan cerca está. */}
                            <span className="order-last col-span-2 flex justify-center md:order-none md:col-span-1" aria-hidden>
                            <span className="relative block h-2 w-full rounded-full bg-cream md:max-w-[220px]">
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
                            </span>

                            <span className="text-right md:text-center">
                              <span className={cx("display text-lg tabular-nums", ing.stock < 0 ? "text-danger" : "text-ink")}>
                                {Math.round(ing.stock * 100) / 100}
                              </span>
                              <span className="ml-1 text-xs text-muted">{ing.unit}</span>
                            </span>

                            <span
                              className={cx(
                                "hidden text-center text-xs font-bold md:block",
                                short ? "text-danger" : "text-muted",
                              )}
                            >
                              {!showsDuration(ing)
                                ? null
                                : proj
                                ? proj.days === null
                                  ? <span className="font-normal">Sin consumo</span>
                                  : proj.days < 1
                                    ? "Se agota hoy"
                                    : `${Math.floor(proj.days)} días`
                                : "…"}
                            </span>
                            <span aria-hidden className="hidden w-6 text-right text-muted md:block">›</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
                    ))}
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
              setPurchase({ ids: [detail.id], supplier: detail.supplier ?? "" });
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
                section: detail.section,
                kind: detail.kind,
                supplier: detail.supplier,
                containerWeight: detail.containerWeight,
                toGoOnly: detail.toGoOnly,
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

      <Modal open={counting} onClose={() => setCounting(false)} title="Conteo físico" wide>
        {counting ? <CountSheet onClose={() => setCounting(false)} /> : null}
      </Modal>

      <Modal open={purchase !== false} onClose={() => setPurchase(false)} title="Registrar compra" wide>
        {purchase !== false ? (
          <PurchaseSheet preselect={purchase} projections={projections} onClose={() => setPurchase(false)} />
        ) : null}
      </Modal>

      <Modal open={shopping} onClose={() => setShopping(false)} title="Lista de compras" wide>
        {shopping ? (
          <ShoppingSheet
            projections={projections}
            onReceive={(preset) => {
              setShopping(false);
              setPurchase(preset);
            }}
          />
        ) : null}
      </Modal>

      <Modal open={!!imported} onClose={() => setImported(null)} title="Importar desde Excel" wide>
        {imported ? <ImportSheet analysis={imported} onClose={() => setImported(null)} /> : null}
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
  // La merma se marca como «para llevar» o «para comer aquí»: el equipo lo pidió
  // para saber de dónde salió lo que se tiró. Va en la nota del movimiento.
  const [where, setWhere] = useState<"llevar" | "aqui" | null>(null);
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
    if (mode === "merma" && !where) return;
    const whereLabel = where === "llevar" ? "Para llevar" : "Para comer aquí";
    const done =
      mode === "contar"
        ? await submit(() => setStock(ing.id, n), {
            title: "Conteo registrado",
            detail: `${ing.name}: ${unitLabel(n, ing.unit)}`,
          })
        : await submit(() => adjustStock(ing.id, -n, "merma", whereLabel), {
            title: "Merma registrada",
            detail: `−${unitLabel(n, ing.unit)} de ${ing.name} · ${whereLabel.toLowerCase()}`,
          });
    if (done !== null) {
      setMode(null);
      setValue("");
      setWhere(null);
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
        <KindChip ing={ing} />
        <span className="text-xs font-bold text-muted">
          {INGREDIENT_SECTIONS.find((x) => x.id === ing.section)?.label}
          {ing.supplier ? ` · se compra en ${ing.supplier}` : ""}
        </span>
        {ing.isPackaging ? <Badge tone="neutral">Solo para llevar</Badge> : null}
        {ing.stock < 0 ? <Badge tone="danger">Existencia negativa · realizar conteo</Badge> : null}
      </div>

      {ing.reviewNote ? (
        <div className="rounded-2xl border border-amber/40 bg-amber/5 px-4 py-3 text-sm text-ink">
          <p className="font-extrabold">⚠ Cantidad por verificar</p>
          <p className="mt-0.5 text-xs leading-5 text-muted">
            {ing.reviewNote}. Al registrar un conteo se elimina esta marca.
          </p>
        </div>
      ) : null}

      <div className={cx("grid grid-cols-2 gap-2.5", showsDuration(ing) ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
        {cell("Existencia", unitLabel(Math.round(ing.stock * 100) / 100, ing.unit), `Mínimo ${unitLabel(ing.min, ing.unit)}`)}
        {showsDuration(ing) && cell(
          "Duración estimada",
          projection ? (projection.days === null ? "—" : projection.days < 1 ? "Se agota hoy" : `${Math.floor(projection.days)} días`) : "…",
          projection
            ? projection.measured
              ? `Consumo de ${unitLabel(Math.round(projection.daily * 10) / 10, ing.unit)} por día`
              : projection.daily > 0
                ? "Con base en el consumo semanal estimado"
                : "Sin consumo registrado"
            : undefined,
        )}
        {cell(
          "Compra sugerida",
          projection && projection.suggested > 0 ? unitLabel(projection.suggested, ing.unit) : "—",
          "Mínimo más una semana",
        )}
      </div>

      {/* --------------------------- Acciones rápidas --------------------------- */}
      <div className="rounded-2xl border border-line p-4">
        <div className="flex flex-wrap gap-2">
          <Button variant="matcha" size="sm" onClick={onPurchase}>
            📥 Registrar compra
          </Button>
          <Button
            variant={mode === "contar" ? "primary" : "ghost"}
            size="sm"
            onClick={() => {
              setMode(mode === "contar" ? null : "contar");
              setValue(String(Math.round(Math.max(ing.stock, 0) * 100) / 100));
            }}
          >
            🧮 Conteo
          </Button>
          <Button
            variant={mode === "merma" ? "primary" : "ghost"}
            size="sm"
            onClick={() => {
              setMode(mode === "merma" ? null : "merma");
              setValue("");
              setWhere(null);
            }}
          >
            🗑️ Merma
          </Button>
        </div>
        {mode === "merma" ? (
          <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="¿De dónde fue la merma?">
            <span className="text-sm font-bold text-ink">¿Fue para llevar o para comer aquí?</span>
            <Button variant={where === "llevar" ? "primary" : "ghost"} size="sm" aria-pressed={where === "llevar"} onClick={() => setWhere("llevar")}>
              🥤 Para llevar
            </Button>
            <Button variant={where === "aqui" ? "primary" : "ghost"} size="sm" aria-pressed={where === "aqui"} onClick={() => setWhere("aqui")}>
              ☕ Para comer aquí
            </Button>
          </div>
        ) : null}
        {mode ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-ink">
              {mode === "contar" ? "Existencia contada" : "Cantidad de merma"}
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
            <Button variant="matcha" size="sm" disabled={busy || value.trim() === "" || (mode === "merma" && !where)} onClick={() => void apply()}>
              Guardar
            </Button>
          </div>
        ) : null}
      </div>

      {/* ------------------------------ Recetas ------------------------------ */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-matcha-mist px-4 py-3">
        <p className="text-sm text-ink">
          {uses.length
            ? `Se utiliza en ${uses.length} producto${uses.length === 1 ? "" : "s"}`
            : "Sin productos asociados"}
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

const UNIT_ICON: Record<Unit, string> = { g: "⚖️", ml: "🥛", pza: "📦" };

/* ---------------------------------- Conteo ---------------------------------- */

/**
 * Conteo de todo el almacén. Por insumo: lo que dice el sistema y un campo.
 * Si coincide, «✓ Coincide» lo marca de un toque. Lo vacío no se toca; la
 * diferencia sale al momento.
 */
function CountSheet({ onClose }: { onClose: () => void }) {
  const { state, submit, busy } = useStore();
  const [values, setValues] = useState<Record<string, string>>({});
  const [onlyAlert, setOnlyAlert] = useState(false);
  // Insumos con peso de envase: si lo que se escribe es lo que marcó la
  // báscula (con envase), se resta el envase por cada uno que se pesó.
  const [net, setNet] = useState<Record<string, boolean>>({});
  const [jars, setJars] = useState<Record<string, string>>({});
  const byId = new Map(state.ingredients.map((i) => [i.id, i]));
  const tare = (id: string) => {
    const ing = byId.get(id);
    if (!ing || ing.containerWeight <= 0 || net[id]) return 0;
    const n = Math.max(0, Math.floor(Number(jars[id] ?? "1") || 0));
    return Math.round(ing.containerWeight * n * 1000) / 1000;
  };
  const counted = (id: string, v: string) =>
    Math.max(0, Math.round((Number(v) - tare(id)) * 1000) / 1000);
  const list = [...state.ingredients]
    .filter((i) => !onlyAlert || i.stock <= i.min || !!i.reviewNote)
    .sort(
      (a, b) =>
        (SECTION_ORDER.get(a.section) ?? 0) - (SECTION_ORDER.get(b.section) ?? 0) ||
        kindRank(a.kind) - kindRank(b.kind) ||
        a.name.localeCompare(b.name, "es"),
    );
  const filled = Object.entries(values).filter(([, v]) => v.trim() !== "");
  const changed = filled.filter(([id, v]) => {
    const ing = byId.get(id);
    return ing && Math.round((counted(id, v) - ing.stock) * 1000) !== 0;
  }).length;
  const shown = (n: number) => String(Math.round(Math.max(n, 0) * 100) / 100);

  const save = async () => {
    const lines = filled.map(([ingredientId, v]) => ({ ingredientId, counted: counted(ingredientId, v) }));
    if (!lines.length) return;
    const done = await submit(() => countStock(lines), {
      title: "Conteo guardado",
      detail: (n) => (n ? `${n} insumo${n === 1 ? "" : "s"} ajustado${n === 1 ? "" : "s"}` : "Sin diferencias"),
    });
    if (done !== null) onClose();
  };

  return (
    <div className="space-y-4">
      <div className="-mt-2 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-matcha-mist px-4 py-3">
        <p className="text-sm text-ink">
          <strong>Captura la existencia física de cada insumo.</strong> Si coincide con el sistema, selecciona «✓ Coincide».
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
          Solo bajo mínimo o por verificar
        </button>
      </div>

      <ul className="max-h-[55vh] space-y-2 overflow-y-auto pr-1">
        {list.map((ing, idx) => {
          const v = values[ing.id] ?? "";
          const diff = v.trim() === "" ? null : Math.round((counted(ing.id, v) - ing.stock) * 1000) / 1000;
          const withJar = ing.containerWeight > 0 && !net[ing.id];
          const newSection = idx === 0 || list[idx - 1].section !== ing.section;
          return (
            <li key={ing.id} className="space-y-2">
              {newSection ? (
                <p className={cx("rounded-xl px-3 py-1.5 text-center text-[11px] font-extrabold uppercase tracking-[0.16em]", INGREDIENT_SECTIONS.find((x) => x.id === ing.section)?.bar)}>
                  {INGREDIENT_SECTIONS.find((x) => x.id === ing.section)?.label}
                </p>
              ) : null}
            <div
              className={cx(
                "flex flex-wrap items-center gap-3 rounded-2xl border bg-white px-4 py-3",
                diff === null ? "border-line" : diff === 0 ? "border-matcha" : "border-amber",
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate text-sm font-extrabold text-ink">{ing.name}</span>
                  {ing.reviewNote ? <Badge tone="amber">Por verificar</Badge> : null}
                </span>
                <span className="block text-xs text-muted">
                  En sistema: <strong className="text-ink">{shown(ing.stock)} {ing.unit}</strong>
                  {ing.reviewNote ? <span className="block truncate text-amber">{ing.reviewNote}</span> : null}
                </span>
                {ing.containerWeight > 0 ? (
                  <span className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted">
                    <button
                      type="button"
                      aria-pressed={withJar}
                      onClick={() => setNet((s) => ({ ...s, [ing.id]: !s[ing.id] }))}
                      className={cx(
                        "focus-ring rounded-full px-2.5 py-1 font-extrabold transition",
                        withJar ? "bg-ink text-paper" : "border border-line bg-white text-ink",
                      )}
                    >
                      ⚖️ {withJar ? "Peso con envase" : "Ya sin envase"}
                    </button>
                    {withJar ? (
                      <>
                        <span>envases</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          aria-label={`Envases de ${ing.name} en la báscula`}
                          value={jars[ing.id] ?? "1"}
                          onChange={(e) => {
                            const text = e.target.value.replace(/[^0-9]/g, "").slice(0, 3);
                            setJars((s) => ({ ...s, [ing.id]: text }));
                          }}
                          className="focus-ring w-10 rounded-lg border border-line bg-white px-1.5 py-0.5 text-center font-extrabold text-ink"
                        />
                        <span>
                          × {shown(ing.containerWeight)} {ing.unit}
                          {v.trim() !== "" ? (
                            <strong className="ml-1 text-ink">= {shown(counted(ing.id, v))} {ing.unit} netos</strong>
                          ) : null}
                        </span>
                      </>
                    ) : null}
                  </span>
                ) : null}
              </span>
              <span className="flex items-center gap-2">
                {diff === null ? (
                  <button
                    type="button"
                    onClick={() => {
                      // «Coincide» escribe la cifra del sistema, que ya es neta.
                      setNet((s) => ({ ...s, [ing.id]: true }));
                      setValues((s) => ({ ...s, [ing.id]: shown(ing.stock) }));
                    }}
                    className="focus-ring h-12 rounded-2xl border border-line bg-cream px-3 text-xs font-extrabold text-ink hover:border-matcha"
                  >
                    ✓ Coincide
                  </button>
                ) : (
                  <span
                    className={cx(
                      "w-16 text-right text-xs font-extrabold tabular-nums",
                      diff === 0 ? "text-matcha-deep" : diff > 0 ? "text-matcha-deep" : "text-danger",
                    )}
                  >
                    {diff === 0 ? "Coincide" : `${diff > 0 ? "+" : "−"}${Math.abs(diff)}`}
                  </span>
                )}
                <QtyField
                  label={`Hay de ${ing.name}`}
                  placeholder={withJar ? "Báscula" : "Conteo"}
                  value={v}
                  unit={ing.unit}
                  onChange={(text) => setValues((s) => ({ ...s, [ing.id]: text }))}
                />
              </span>
            </div>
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

/**
 * Con qué abre «Registrar compra»: los insumos ya elegidos, su proveedor y,
 * desde la lista de compras, la cantidad sugerida como punto de partida.
 */
interface PurchasePreset {
  ids: string[];
  supplier: string;
  qty?: Record<string, number>;
}

interface PurchaseDraft {
  ingredientId: string;
  qty: string;
  total: string;
}

/**
 * Registro de compra en tres pasos, en el orden en que se piensa una compra
 * (ajuste del 01/12, a pedido de Alejandro):
 *
 *   1. Producto: qué llegó. Se marcan los insumos con un toque; los que están
 *      bajo mínimo salen primero y hay buscador.
 *   2. Proveedor: se llena solo con el proveedor habitual del primer producto
 *      marcado y se puede cambiar.
 *   3. Detalles: por producto, cantidad recibida e importe; el costo unitario
 *      se calcula solo. Los renglones sin cantidad no se registran.
 *
 * Desde la lista de compras llega con los productos, el proveedor y las
 * cantidades sugeridas ya escritas.
 */
function PurchaseSheet({
  preselect,
  projections,
  onClose,
}: {
  preselect: PurchasePreset | null;
  projections: Map<string, Projection | null>;
  onClose: () => void;
}) {
  const { state, submit, busy, currency } = useStore();
  const [supplier, setSupplier] = useState(preselect?.supplier ?? "");
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<PurchaseDraft[]>(
    (preselect?.ids ?? []).map((ingredientId) => {
      const q = preselect?.qty?.[ingredientId];
      return { ingredientId, qty: q ? String(Math.ceil(q * 100) / 100) : "", total: "" };
    }),
  );
  const suppliers = knownSuppliers(state.ingredients);
  const byId = new Map(state.ingredients.map((i) => [i.id, i]));
  const picked = new Set(rows.map((r) => r.ingredientId));
  const q = search.trim().toLowerCase();
  const isLow = (i: Ingredient) => i.min > 0 && i.stock <= i.min;
  const catalog = state.ingredients
    .filter((i) => !q || i.name.toLowerCase().includes(q))
    .sort((x, y) => Number(isLow(y)) - Number(isLow(x)) || x.name.localeCompare(y.name, "es"));
  const valid = rows.filter((r) => Number(r.qty) > 0);
  const totalPaid = valid.reduce((sum, r) => sum + (Number(r.total) || 0), 0);
  const firstWithSupplier = rows.map((r) => byId.get(r.ingredientId)).find((i) => i?.supplier);

  const update = (id: string, patch: Partial<PurchaseDraft>) =>
    setRows((rs) => rs.map((r) => (r.ingredientId === id ? { ...r, ...patch } : r)));

  const toggle = (ing: Ingredient) => {
    if (picked.has(ing.id)) {
      setRows((rs) => rs.filter((r) => r.ingredientId !== ing.id));
      return;
    }
    setRows((rs) => [...rs, { ingredientId: ing.id, qty: "", total: "" }]);
    // El proveedor habitual del primer producto marcado llena el paso 2.
    if (!supplier.trim() && ing.supplier) setSupplier(ing.supplier);
  };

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
        detail: (n) => `${n} producto${n === 1 ? "" : "s"}${totalPaid ? ` · ${money(totalPaid, currency)}` : ""}`,
      },
    );
    if (done !== null) onClose();
  };

  const stepTitle = (n: number, title: string, aside?: ReactNode) => (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-cream/60 px-4 py-2.5">
      <p className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.14em] text-ink">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-matcha-deep text-[10px] text-white">{n}</span>
        {title}
      </p>
      {aside}
    </div>
  );

  return (
    <div className="space-y-4">
      {/* --------------------------------- 1 · Producto --------------------------------- */}
      <section className="overflow-hidden rounded-2xl border border-line bg-white">
        {stepTitle(
          1,
          "Producto",
          <p className="text-[11px] text-muted">
            {rows.length ? `${rows.length} seleccionado${rows.length === 1 ? "" : "s"}` : "Selecciona lo que se recibió"}
          </p>,
        )}
        <div className="p-4">
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar producto…"
            aria-label="Buscar producto"
            className="rounded-full"
          />
          <div className="mt-3 flex max-h-40 flex-wrap gap-2 overflow-y-auto">
            {catalog.map((i) => {
              const on = picked.has(i.id);
              return (
                <button
                  key={i.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(i)}
                  className={cx(
                    "focus-ring inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition",
                    on
                      ? "bg-ink text-paper"
                      : isLow(i)
                        ? "border border-amber/50 bg-amber/5 text-ink hover:border-amber"
                        : "border border-line bg-white text-ink hover:border-matcha",
                  )}
                >
                  {on ? <span aria-hidden>✓</span> : null}
                  {i.name}
                </button>
              );
            })}
            {!catalog.length ? <p className="text-xs text-muted">Sin coincidencias.</p> : null}
          </div>
          <p className="mt-2 text-[11px] text-muted">Con borde naranja: productos bajo mínimo.</p>
        </div>
      </section>

      {/* -------------------------------- 2 · Proveedor -------------------------------- */}
      <section className="overflow-hidden rounded-2xl border border-line bg-white">
        {stepTitle(
          2,
          "Proveedor",
          firstWithSupplier && supplier === firstWithSupplier.supplier ? (
            <p className="text-[11px] text-muted">Proveedor habitual de {firstWithSupplier.name}</p>
          ) : null,
        )}
        <div className="p-4">
          <div className="flex flex-wrap gap-2">
            {suppliers.map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={supplier === name}
                onClick={() => setSupplier(supplier === name ? "" : name)}
                className={cx(
                  "focus-ring rounded-full px-3.5 py-1.5 text-xs font-extrabold transition",
                  supplier === name ? "bg-ink text-paper" : "border border-line bg-white text-ink hover:border-matcha",
                )}
              >
                {name}
              </button>
            ))}
          </div>
          <Input
            value={supplier}
            maxLength={80}
            list="proveedores-compra"
            onChange={(e) => setSupplier(e.target.value)}
            placeholder="Otro proveedor (opcional)"
            aria-label="Proveedor"
            className="mt-3 rounded-full sm:max-w-xs"
          />
          <datalist id="proveedores-compra">
            {suppliers.map((x) => (
              <option key={x} value={x} />
            ))}
          </datalist>
        </div>
      </section>

      {/* --------------------------------- 3 · Detalles --------------------------------- */}
      <section className="overflow-hidden rounded-2xl border border-line bg-white">
        {stepTitle(
          3,
          "Detalles",
          rows.length ? <p className="text-[11px] text-muted">Los renglones sin cantidad no se registran</p> : null,
        )}

        {rows.length ? (
          <>
            <div className="hidden grid-cols-[minmax(0,1fr)_128px_128px_84px_32px] items-center gap-3 border-b border-line px-4 py-2 text-[10px] font-extrabold uppercase tracking-[0.12em] text-muted md:grid">
              <span>Producto</span>
              <span className="text-center">Cantidad recibida</span>
              <span className="text-center">Importe</span>
              <span className="text-right">Costo unit.</span>
              <span />
            </div>
            <ul className="max-h-[40vh] divide-y divide-line overflow-y-auto">
              {rows.map((r) => {
                const ing = byId.get(r.ingredientId);
                if (!ing) return null;
                const unitCost =
                  Number(r.qty) > 0 && r.total.trim() !== "" ? Number(r.total) / Number(r.qty) : null;
                const suggested = projections.get(ing.id)?.suggested ?? 0;
                const low = isLow(ing);
                return (
                  <li
                    key={r.ingredientId}
                    className={cx(
                      "grid grid-cols-2 items-center gap-x-3 gap-y-2 px-4 py-3 md:grid-cols-[minmax(0,1fr)_128px_128px_84px_32px]",
                      Number(r.qty) > 0 && "bg-matcha-mist/40",
                    )}
                  >
                    <span className="col-span-2 min-w-0 md:col-span-1">
                      <span className="block truncate text-sm font-extrabold text-ink" title={ing.name}>
                        {ing.name}
                      </span>
                      <span className={cx("block text-[11px] leading-4", low ? "font-bold text-amber" : "text-muted")}>
                        Existencia {unitLabel(Math.round(Math.max(ing.stock, 0) * 100) / 100, ing.unit)}
                        {low ? " · bajo mínimo" : ""}
                        {suggested > 0 ? ` · sugerido ${unitLabel(Math.ceil(suggested * 100) / 100, ing.unit)}` : ""}
                      </span>
                    </span>
                    <QtyField
                      label={`Cantidad recibida de ${ing.name}`}
                      placeholder="0"
                      value={r.qty}
                      unit={ing.unit}
                      onChange={(t) => update(r.ingredientId, { qty: t })}
                    />
                    <QtyField
                      label={`Importe de ${ing.name}`}
                      placeholder="0.00"
                      value={r.total}
                      prefix="$"
                      onChange={(t) => update(r.ingredientId, { total: t })}
                    />
                    <span className="text-xs tabular-nums text-muted md:text-right">
                      {unitCost !== null ? (
                        <strong className="text-ink">{costLabel(unitCost, ing.unit, currency)}</strong>
                      ) : (
                        "—"
                      )}
                    </span>
                    <button
                      type="button"
                      aria-label={`Quitar ${ing.name}`}
                      onClick={() => setRows((rs) => rs.filter((x) => x.ingredientId !== r.ingredientId))}
                      className="focus-ring flex h-8 w-8 items-center justify-center justify-self-end rounded-full text-muted hover:bg-cream hover:text-danger"
                    >
                      ×
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <p className="px-4 py-6 text-center text-sm text-muted">Selecciona al menos un producto en el paso 1.</p>
        )}
      </section>

      {/* ---------------------------------- Totales ---------------------------------- */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-ink px-5 py-4 text-paper">
        <div className="flex gap-6">
          <span>
            <span className="block text-[10px] font-extrabold uppercase tracking-[0.14em] text-paper/60">Productos recibidos</span>
            <span className="display text-2xl tabular-nums">{valid.length}</span>
          </span>
          <span>
            <span className="block text-[10px] font-extrabold uppercase tracking-[0.14em] text-paper/60">Importe total</span>
            <span className="display text-2xl tabular-nums">{money(totalPaid, currency)}</span>
          </span>
        </div>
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

/* --------------------------- Importar desde Excel --------------------------- */

/**
 * Vista previa de lo que cambiaría el Excel subido. Nada se guarda hasta
 * «Aplicar cambios»; cada producto se puede desmarcar. Las cantidades entran
 * como conteo físico, así que quedan en el historial de cada insumo.
 */
function ImportSheet({ analysis, onClose }: { analysis: ImportAnalysis; onClose: () => void }) {
  const { submit, busy } = useStore();
  const [off, setOff] = useState<Record<string, boolean>>({});
  const chosen = analysis.changes.filter((c) => !off[c.key]);
  const created = analysis.changes.filter((c) => !c.ingredientId).length;
  const sectionLabel = (id: string) => INGREDIENT_SECTIONS.find((x) => x.id === id)?.label ?? id;

  const lines = (c: ImportChange): string[] => {
    const out: string[] = [];
    if (c.stock) out.push(`Cantidad: ${unitLabel(c.stock.from, c.unit)} → ${unitLabel(c.stock.to, c.unit)}`);
    if (c.min) out.push(`Mínimo: ${unitLabel(c.min.from, c.unit)} → ${unitLabel(c.min.to, c.unit)}`);
    if (c.supplier) out.push(`Proveedor: ${c.supplier.from ?? "sin proveedor"} → ${c.supplier.to ?? "sin proveedor"}`);
    if (c.kind) out.push(`Categoría: ${INGREDIENT_KINDS[c.kind.from].label} → ${INGREDIENT_KINDS[c.kind.to].label}`);
    if (c.section) out.push(`Sección: ${sectionLabel(c.section.from)} → ${sectionLabel(c.section.to)}`);
    return out;
  };

  const apply = async () => {
    const updates: Parameters<typeof applyInventoryImport>[0]["updates"] = [];
    const creates: Parameters<typeof applyInventoryImport>[0]["creates"] = [];
    const counts: { ingredientId: string; counted: number }[] = [];
    for (const c of chosen) {
      if (c.ingredientId) {
        if (c.min || c.supplier || c.kind || c.section) {
          updates.push({
            id: c.ingredientId,
            ...(c.min ? { min: c.min.to } : {}),
            ...(c.supplier ? { supplier: c.supplier.to } : {}),
            ...(c.kind ? { kind: c.kind.to } : {}),
            ...(c.section ? { section: c.section.to } : {}),
          });
        }
        if (c.stock) counts.push({ ingredientId: c.ingredientId, counted: c.stock.to });
      } else {
        creates.push({
          name: c.name,
          unit: c.unit,
          stock: c.stock?.to ?? 0,
          min: c.min?.to ?? 0,
          supplier: c.supplier?.to ?? null,
          kind: c.kind?.to ?? "insumo",
          section: c.section?.to ?? "materia_prima",
        });
      }
    }
    const done = await submit(() => applyInventoryImport({ updates, creates, counts }), {
      title: "Inventario actualizado desde Excel",
      detail: (r) =>
        [
          r.counted ? `${r.counted} cantidad${r.counted === 1 ? "" : "es"} ajustada${r.counted === 1 ? "" : "s"}` : "",
          r.updated ? `${r.updated} insumo${r.updated === 1 ? "" : "s"} actualizado${r.updated === 1 ? "" : "s"}` : "",
          r.created ? `${r.created} nuevo${r.created === 1 ? "" : "s"}` : "",
        ]
          .filter(Boolean)
          .join(" · ") || "Sin cambios",
    });
    if (done !== null) onClose();
  };

  return (
    <div className="space-y-4">
      <div className="-mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ["Productos leídos", analysis.read],
          ["Sin cambios", analysis.unchanged],
          ["Con cambios", analysis.changes.length - created],
          ["Nuevos", created],
        ].map(([label, n]) => (
          <div key={label} className="rounded-2xl bg-cream/70 px-4 py-3">
            <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-muted">{label}</p>
            <p className="display mt-1 text-2xl tabular-nums text-ink">{n}</p>
          </div>
        ))}
      </div>

      <p className="rounded-2xl bg-matcha-mist px-4 py-3 text-sm text-ink">
        Revisa los cambios antes de aplicarlos. Las cantidades se registran como <strong>conteo físico</strong> y
        reemplazan la existencia del sistema; los productos que ya no están en el archivo no se eliminan.
      </p>

      {analysis.changes.length ? (
        <ul className="max-h-[42vh] divide-y divide-line overflow-y-auto rounded-2xl border border-line bg-white">
          {analysis.changes.map((c) => {
            const on = !off[c.key];
            return (
              <li key={c.key}>
                <label className={cx("flex cursor-pointer items-start gap-3 px-4 py-3", !on && "opacity-50")}>
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => setOff((o) => ({ ...o, [c.key]: on }))}
                    className="focus-ring mt-1 h-4 w-4 rounded border-line accent-matcha-deep"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-sm font-extrabold text-ink">{c.name}</span>
                      {!c.ingredientId ? <Badge tone="matcha">Nuevo</Badge> : null}
                      <span className="text-[11px] text-muted">renglón {c.row}</span>
                    </span>
                    {!c.ingredientId ? (
                      <span className="block text-xs text-muted">
                        Alta en {UNIT_LABEL_LONG[c.unit]} con {unitLabel(c.stock?.to ?? 0, c.unit)}
                        {c.section ? ` · ${sectionLabel(c.section.to)}` : ""}
                        {c.kind ? ` · ${INGREDIENT_KINDS[c.kind.to].label}` : ""}
                        {c.supplier?.to ? ` · ${c.supplier.to}` : ""}
                      </span>
                    ) : (
                      lines(c).map((l) => (
                        <span key={l} className="block text-xs text-muted">
                          {l}
                        </span>
                      ))
                    )}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">
          El archivo coincide con el sistema. No hay cambios que aplicar.
        </p>
      )}

      {analysis.problems.length ? (
        <div className="rounded-2xl border border-amber/40 bg-amber/5 px-4 py-3">
          <p className="text-sm font-extrabold text-ink">
            ⚠ {analysis.problems.length} aviso{analysis.problems.length === 1 ? "" : "s"}
          </p>
          <ul className="mt-1.5 max-h-36 space-y-1 overflow-y-auto text-xs text-muted">
            {analysis.problems.map((pr, i) => (
              <li key={`${pr.row}:${i}`}>
                <strong className="text-ink">Renglón {pr.row} · {pr.name}</strong>
                {pr.text ? ` («${pr.text}»)` : ""}: {pr.reason}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <p className="text-sm text-ink">
          <strong>{chosen.length}</strong> de {analysis.changes.length} cambios seleccionados
        </p>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="matcha" disabled={busy || !chosen.length} onClick={() => void apply()}>
            Aplicar cambios
          </Button>
        </div>
      </div>
    </div>
  );
}

const UNIT_LABEL_LONG: Record<Unit, string> = { g: "gramos", ml: "mililitros", pza: "piezas" };

/* ------------------------------ Lista de compras ------------------------------ */

/**
 * La compra sugerida separada por proveedor, como se sale a comprar: lo de
 * Costco, lo de Multi E, lo de MM. Cada bloque se copia de un toque (para
 * mandarlo por WhatsApp) o se convierte en «Registrar compra» con esos
 * insumos ya elegidos cuando llega la mercancía.
 */
function ShoppingSheet({
  projections,
  onReceive,
}: {
  projections: Map<string, Projection | null>;
  onReceive: (preset: PurchasePreset) => void;
}) {
  const { state, notify } = useStore();
  const items = state.ingredients
    .map((ing) => ({ ing, qty: projections.get(ing.id)?.suggested ?? 0 }))
    .filter((x) => x.qty > 0);
  const groups = new Map<string, typeof items>();
  for (const x of items) {
    const key = x.ing.supplier ?? "";
    groups.set(key, [...(groups.get(key) ?? []), x]);
  }
  const ordered = [...groups.entries()].sort(([a], [b]) => (!a ? 1 : !b ? -1 : a.localeCompare(b, "es")));
  const qtyText = (n: number, unit: Unit) => unitLabel(Math.ceil(n * 100) / 100, unit);

  const copy = async (name: string, list: typeof items) => {
    const text = [`Pedido ${name || "sin proveedor"}:`, ...list.map((x) => `- ${x.ing.name}: ${qtyText(x.qty, x.ing.unit)}`)].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      notify("Lista copiada", "Lista disponible para pegar en WhatsApp o correo.");
    } catch {
      notify("No se pudo copiar", "El navegador no permitió acceder al portapapeles.", "warn");
    }
  };

  if (!items.length) {
    return (
      <p className="rounded-2xl border border-dashed border-line px-4 py-8 text-center text-sm text-muted">
        No hay compras sugeridas. Aquí aparecen los insumos en su mínimo o por debajo, o cuya existencia no cubre una semana.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <p className="-mt-2 rounded-2xl bg-matcha-mist px-4 py-3 text-sm text-ink">
        Cantidades sugeridas para cubrir el mínimo y una semana de consumo, agrupadas por proveedor.
      </p>
      {ordered.map(([name, list]) => (
        <section key={name || "sin"} className="overflow-hidden rounded-2xl border border-line bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-cream/60 px-4 py-2.5">
            <p className="text-sm font-extrabold text-ink">
              🛒 {name || "Sin proveedor"} <span className="font-bold text-muted">· {list.length}</span>
            </p>
            <span className="flex gap-2">
              <Button variant="ghost" size="sm" onClick={() => void copy(name, list)}>
                Copiar lista
              </Button>
              <Button
                variant="matcha"
                size="sm"
                onClick={() =>
                  onReceive({
                    ids: list.map((x) => x.ing.id),
                    supplier: name,
                    qty: Object.fromEntries(list.map((x) => [x.ing.id, x.qty])),
                  })
                }
              >
                Registrar recepción
              </Button>
            </span>
          </div>
          <ul className="divide-y divide-line">
            {list.map(({ ing, qty }) => (
              <li key={ing.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <span className="min-w-0">
                  <span className="block truncate font-bold text-ink">{ing.name}</span>
                  <span className="block text-xs text-muted">
                    Existencia {unitLabel(Math.round(Math.max(ing.stock, 0) * 100) / 100, ing.unit)} · mínimo {unitLabel(ing.min, ing.unit)}
                  </span>
                </span>
                <span className="shrink-0 text-right font-extrabold tabular-nums text-ink">{qtyText(qty, ing.unit)}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/* ------------------------------ Costos y margen ------------------------------ */

/**
 * Cuánto cuesta hacer cada producto según su receta y el costo de sus
 * insumos, y cuánto deja. La leche elegida se calcula con la leche de la casa
 * (la primera disponible); los extras se cobran aparte y no entran. Incluye
 * el empaque, es decir, el costo «para llevar». Si la receta trae renglones
 * de «solo frío» y «solo caliente», se toma la versión que cuesta más, para
 * no presumir un margen que una de las dos no deja.
 */
function CostsPanel({ onOpenIngredient }: { onOpenIngredient: (id: string) => void }) {
  const { state, currency } = useStore();
  const byId = new Map(state.ingredients.map((i) => [i.id, i]));
  const houseMilk = state.milks.find((m) => m.available && m.ingredientId);
  const rows = state.products
    .filter((p) => p.active)
    .map((p) => {
      let cost = 0;
      const byTemp = { frio: 0, caliente: 0 };
      const missing: Ingredient[] = [];
      for (const item of p.recipe) {
        const id = item.ingredientId === "milk" ? houseMilk?.ingredientId ?? null : item.ingredientId;
        const ing = id ? byId.get(id) : undefined;
        if (!ing) continue;
        if (ing.unitCost <= 0) missing.push(ing);
        if (item.temperature) byTemp[item.temperature] += item.qty * ing.unitCost;
        else cost += item.qty * ing.unitCost;
      }
      cost += Math.max(byTemp.frio, byTemp.caliente);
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
        <Stat label="Sin receta" value={rows.filter((r) => !r.hasRecipe).length} hint="Sin descuento de inventario ni costo" />
        <Stat label="Insumos sin costo" value={noCost.length} hint={noCost.length ? "Se obtiene al registrar compras con importe" : "Todos los insumos tienen costo"} tone={noCost.length ? "amber" : "neutral"} />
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
  const { state, submit, busy } = useStore();
  const [more, setMore] = useState(false);
  const suppliers = knownSuppliers(state.ingredients);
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
            <span className="text-sm font-extrabold text-ink">Nombre</span>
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
            <p className="text-sm font-extrabold text-ink">Sección</p>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {INGREDIENT_SECTIONS.map((sec) => (
                <button
                  key={sec.id}
                  type="button"
                  aria-pressed={form.section === sec.id}
                  onClick={() => setForm({ ...form, section: sec.id })}
                  className={cx(
                    "focus-ring flex flex-col items-center gap-1 rounded-2xl border px-2 py-3 text-xs font-bold transition",
                    form.section === sec.id
                      ? "border-matcha-deep bg-matcha-mist text-ink ring-2 ring-matcha/30"
                      : "border-line bg-white text-muted hover:border-matcha",
                  )}
                >
                  <span aria-hidden className="text-2xl">{sec.emoji}</span>
                  {sec.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-sm font-extrabold text-ink">Categoría</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {(Object.keys(INGREDIENT_KINDS) as (keyof typeof INGREDIENT_KINDS)[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={form.kind === k}
                  onClick={() => setForm({ ...form, kind: k })}
                  className={cx(
                    "focus-ring rounded-full px-3.5 py-2 text-xs font-extrabold uppercase tracking-[0.06em] transition",
                    INGREDIENT_KINDS[k].chip,
                    form.kind === k ? "ring-2 ring-ink ring-offset-2" : "opacity-60 hover:opacity-100",
                  )}
                >
                  {INGREDIENT_KINDS[k].label}
                </button>
              ))}
            </div>
          </div>

          <label className="block">
            <span className="text-sm font-extrabold text-ink">Proveedor habitual</span>
            <Input
              value={form.supplier ?? ""}
              maxLength={80}
              list="proveedores-insumo"
              onChange={(e) => setForm({ ...form, supplier: e.target.value })}
              placeholder="Ej. Costco"
              className="mt-2"
            />
            <datalist id="proveedores-insumo">
              {suppliers.map((x) => (
                <option key={x} value={x} />
              ))}
            </datalist>
          </label>

          <div>
            <p className="text-sm font-extrabold text-ink">Unidad de medida</p>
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
              <span className="text-sm font-extrabold text-ink">Existencia inicial</span>
              <QtyField
                label="Existencia inicial"
                value={str(form.stock)}
                unit={form.unit}
                onChange={(t) => setForm({ ...form, stock: t === "" ? 0 : Number(t) })}
              />
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-extrabold text-ink">Mínimo para alerta de reabastecimiento</span>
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
              <span className="block text-sm font-extrabold text-ink">Empaque para llevar</span>
              <span className="block text-xs text-muted">Solo se descuenta en pedidos para llevar</span>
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

          {form.isPackaging ? (
            <button
              type="button"
              aria-pressed={!!form.toGoOnly}
              onClick={() => setForm({ ...form, toGoOnly: !form.toGoOnly })}
              className={cx(
                "focus-ring -mt-2 flex w-full items-center gap-3 rounded-2xl border px-4 py-3 text-left transition",
                form.toGoOnly ? "border-matcha-deep bg-matcha-mist" : "border-line bg-white hover:border-matcha",
              )}
            >
              <span aria-hidden className="text-2xl">🧢</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-extrabold text-ink">No va en «Para aquí en plástico»</span>
                <span className="block text-xs text-muted">
                  Para tapas y porta vasos: en plástico se descuentan vaso y popote, pero esto no
                </span>
              </span>
              <span
                aria-hidden
                className={cx(
                  "flex h-6 w-6 items-center justify-center rounded-full border text-xs font-extrabold",
                  form.toGoOnly ? "border-matcha-deep bg-matcha-deep text-white" : "border-line text-transparent",
                )}
              >
                ✓
              </span>
            </button>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-extrabold text-ink">
              Peso del envase vacío
              <span className="block text-[11px] font-normal text-muted">
                Bolsa, bote o biberón. Al contar con báscula se resta solo. Vacío si no aplica.
              </span>
            </span>
            <QtyField
              label="Peso del envase vacío"
              value={form.containerWeight ? str(form.containerWeight) : ""}
              unit={form.unit}
              onChange={(t) => setForm({ ...form, containerWeight: t === "" ? 0 : Number(t) })}
            />
          </div>

          <div className="rounded-2xl border border-line">
            <button
              type="button"
              aria-expanded={more}
              onClick={() => setMore((v) => !v)}
              className="focus-ring flex w-full items-center justify-between px-4 py-3 text-sm font-bold text-ink"
            >
              Opciones avanzadas
              <span aria-hidden className="text-muted">{more ? "−" : "+"}</span>
            </button>
            {more ? (
              <div className="space-y-3 border-t border-line px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-sm text-ink">
                    Costo por {perBig ? (form.unit === "g" ? "kilo" : "litro") : "pieza"}
                    <span className="block text-[11px] text-muted">Se actualiza con cada compra</span>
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
                    Nivel objetivo
                    <span className="block text-[11px] text-muted">Base para calcular la compra sugerida</span>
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
                    Consumo semanal estimado
                    <span className="block text-[11px] text-muted">Se usa mientras no haya historial de ventas</span>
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
                ? "Se eliminará de la receta de este producto"
                : n > 0
                  ? `Descuenta ${unitLabel(n, ingredient.unit)} por unidad${costOf(n) ? ` · costo ${costOf(n)}` : ""}`
                  : "Captura una cantidad"}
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
          Consumo de {ingredient.name.toLowerCase()} por producto
        </p>
        <p className="mt-1 text-xs leading-5 text-muted">
          En cada venta se descuenta del inventario la cantidad indicada.
          {ingredient.isPackaging ? " Como es empaque, solo en pedidos para llevar." : ""}
        </p>
      </div>

      <section>
        <p className="eyebrow">Productos que lo utilizan · {direct.length + added.length}</p>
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
                      <option value="">Seleccionar producto</option>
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
              ? "Ningún producto lo incluye de forma fija. Se descuenta cuando el cliente elige esta leche (ver abajo)."
              : "Ningún producto utiliza este insumo. Asígnalo a un producto para descontarlo en cada venta."}
          </p>
        )}
        {available.length ? (
          <Button
            variant="ghost"
            size="sm"
            className="mt-2"
            onClick={() => setAdded((list) => [...list, { productId: "", qty: "" }])}
          >
            + Asignar a otro producto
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

/* ------------------------------ Aviso de stock ------------------------------- */

/**
 * Aviso de insumos por resurtir. Vivía arriba de todas las pantallas; desde el
 * 07/12 sale solo aquí, a pedido de Alejandro: en el punto de venta y en
 * comandas distraía a quien cobra, y el número verde del menú ya avisa. «Ver»
 * filtra la lista a «Bajo mínimo». Se puede cerrar, pero vuelve a salir en
 * cuanto entra a la lista un insumo nuevo: lo cerrado se recuerda por el
 * conjunto exacto de insumos en alerta.
 */
function StockAlert({ items, onView }: { items: Ingredient[]; onView: () => void }) {
  const signature = items.map((i) => i.id).sort().join(",");
  const [dismissed, setDismissed] = useState<string | null>(null);
  useEffect(() => {
    try {
      setDismissed(window.sessionStorage.getItem("tm-stock-alert"));
    } catch {
      /* sin almacenamiento: el aviso se muestra */
    }
  }, []);

  if (!items.length || dismissed === signature) return null;

  const close = () => {
    setDismissed(signature);
    try {
      window.sessionStorage.setItem("tm-stock-alert", signature);
    } catch {
      /* sin almacenamiento: sólo se oculta en esta vista */
    }
  };

  const names = items.slice(0, 3).map((i) => i.name).join(", ");
  const extra = items.length > 3 ? ` y ${items.length - 3} más` : "";

  return (
    <div
      role="status"
      className="flex items-center gap-3 rounded-full border border-amber/40 bg-amber/10 py-1.5 pl-4 pr-1.5 text-xs"
    >
      <span aria-hidden>📦</span>
      <p className="min-w-0 flex-1 truncate text-ink">
        <strong className="font-extrabold">
          Compras urgentes · {items.length} insumo{items.length === 1 ? "" : "s"} por resurtir:
        </strong>{" "}
        {names}
        {extra}
      </p>
      <button
        type="button"
        onClick={onView}
        className="focus-ring shrink-0 rounded-full bg-white px-3 py-1 font-extrabold text-ink hover:text-matcha-deep"
      >
        Ver
      </button>
      <button
        type="button"
        aria-label="Ocultar aviso"
        onClick={close}
        className="focus-ring grid h-7 w-7 shrink-0 place-items-center rounded-full text-muted hover:bg-white hover:text-ink"
      >
        ×
      </button>
    </div>
  );
}
