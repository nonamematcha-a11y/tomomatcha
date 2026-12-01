/* ============================================================================
 * Importar el inventario desde el Excel.
 *
 * Valeria quiere seguir moviéndole al Excel (01/12). El sistema sigue siendo
 * la fuente de verdad —cada venta descuenta sola y el Excel no lo sabe—, así
 * que el Excel no se sincroniza: se sube, se compara y se muestra qué
 * cambiaría antes de tocar nada. Este módulo es la parte pura de eso: lee la
 * tabla, entiende cantidades escritas a mano y arma la lista de cambios.
 *
 * Reglas:
 *   · El encabezado se busca (un renglón con PRODUCTO y CANTIDAD), así que
 *     sirve el archivo que exporta el sistema y la plantilla original.
 *   · Un renglón con solo el nombre de una sección cambia la sección actual.
 *   · Los productos se emparejan por nombre, sin mayúsculas ni acentos. Lo
 *     que no existe se propone como insumo nuevo; nada se borra.
 *   · CANTIDAD se toma como un conteo nuevo. Se entienden números con o sin
 *     unidad («1400 g», «4 litros», «1kg + 400g»); lo que trae palabras
 *     («bote lleno») no se adivina: se reporta y esa cantidad no cambia.
 *     En insumos de gramos o mililitros la unidad es obligatoria: un «5»
 *     solo podría ser 5 ml o 5 botellas.
 *   · MÍNIMO, PROVEEDOR y CATEGORIA solo se comparan si la columna existe.
 * ========================================================================== */

import {
  INGREDIENT_KINDS,
  INGREDIENT_SECTIONS,
  type Ingredient,
  type IngredientKind,
  type IngredientSection,
  type Unit,
} from "./types";

export interface ImportChange {
  /** id del insumo, o «nuevo:<nombre>» para uno que no existe. */
  key: string;
  ingredientId: string | null;
  name: string;
  unit: Unit;
  row: number;
  stock?: { from: number; to: number };
  min?: { from: number; to: number };
  supplier?: { from: string | null; to: string | null };
  kind?: { from: IngredientKind; to: IngredientKind };
  section?: { from: IngredientSection; to: IngredientSection };
}

export interface ImportProblem {
  row: number;
  name: string;
  text: string;
  reason: string;
}

export interface ImportAnalysis {
  changes: ImportChange[];
  problems: ImportProblem[];
  /** Renglones de producto leídos. */
  read: number;
  /** Productos que ya coincidían con el sistema. */
  unchanged: number;
}

export const norm = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

const UNIT_WORDS: Record<string, { dim: "g" | "ml" | "pza"; factor: number }> = {
  kg: { dim: "g", factor: 1000 },
  kilo: { dim: "g", factor: 1000 },
  kilos: { dim: "g", factor: 1000 },
  g: { dim: "g", factor: 1 },
  gr: { dim: "g", factor: 1 },
  grs: { dim: "g", factor: 1 },
  gramo: { dim: "g", factor: 1 },
  gramos: { dim: "g", factor: 1 },
  l: { dim: "ml", factor: 1000 },
  lt: { dim: "ml", factor: 1000 },
  lts: { dim: "ml", factor: 1000 },
  litro: { dim: "ml", factor: 1000 },
  litros: { dim: "ml", factor: 1000 },
  ml: { dim: "ml", factor: 1 },
  mililitro: { dim: "ml", factor: 1 },
  mililitros: { dim: "ml", factor: 1 },
  pz: { dim: "pza", factor: 1 },
  pza: { dim: "pza", factor: 1 },
  pzas: { dim: "pza", factor: 1 },
  pieza: { dim: "pza", factor: 1 },
  piezas: { dim: "pza", factor: 1 },
};

const TOKEN = /(\d+(?:[.,]\d+)?)\s*([a-z]+)?/g;

/** La unidad que sugiere un texto («500 g» → g), si trae una reconocible. */
export function unitHint(text: string): Unit | null {
  for (const m of norm(text).matchAll(TOKEN)) {
    const u = m[2] ? UNIT_WORDS[m[2]] : undefined;
    if (u) return u.dim;
  }
  return null;
}

/**
 * Convierte una cantidad escrita a mano a la unidad del insumo. Devuelve null
 * si el texto trae algo que no es número y unidad, o una unidad que no
 * corresponde (gramos en un insumo de mililitros).
 */
/** Un número sin unidad en un insumo que se mide en gramos o mililitros. */
export function missingUnit(text: string, unit: Unit): boolean {
  return unit !== "pza" && /^\d+(?:[.,]\d+)?$/.test(norm(text));
}

export function parseQty(text: string, unit: Unit): number | null {
  const t = norm(text);
  if (!t) return null;
  let total = 0;
  let found = false;
  const rest = t.replace(TOKEN, (_, num: string, word: string | undefined) => {
    const n = Number(num.replace(",", "."));
    if (!word) {
      // En gramos o mililitros, un número solo es ambiguo («5» de leche
      // eran 5 botellas en el Excel original): se exige la unidad.
      if (unit !== "pza") {
        total = Number.NaN;
        return " ";
      }
      total += n;
      found = true;
      return " ";
    }
    const u = UNIT_WORDS[word];
    if (!u) return `${num}${word}`; // número pegado a una palabra: no se entiende
    if (u.dim !== unit) {
      total = Number.NaN;
      return " ";
    }
    total += n * u.factor;
    found = true;
    return " ";
  });
  if (!found || !Number.isFinite(total)) return null;
  if (rest.replace(/[+\s]/g, "") !== "") return null;
  return Math.round(total * 1000) / 1000;
}

const KIND_BY_LABEL = new Map(
  (Object.keys(INGREDIENT_KINDS) as IngredientKind[]).map((k) => [norm(INGREDIENT_KINDS[k].label), k]),
);
const SECTION_BY_LABEL = new Map(INGREDIENT_SECTIONS.map((s) => [norm(s.label), s.id]));

const cleanSupplier = (t: string) => {
  const s = t.trim().replace(/\s+/g, " ");
  return s ? s.slice(0, 80) : null;
};

export function analyzeImport(rows: string[][], ingredients: Ingredient[]): ImportAnalysis {
  const headerAt = rows.findIndex(
    (r) => r.some((c) => norm(c ?? "") === "producto") && r.some((c) => norm(c ?? "") === "cantidad"),
  );
  if (headerAt < 0) {
    throw new Error("No se encontró el encabezado con las columnas PRODUCTO y CANTIDAD.");
  }
  const header = rows[headerAt].map((c) => norm(c ?? ""));
  const col = (name: string) => header.findIndex((h) => h.startsWith(name));
  const C = {
    kind: col("categoria"),
    name: col("producto"),
    qty: col("cantidad"),
    supplier: col("proveedor"),
    min: col("minimo"),
  };

  const byName = new Map(ingredients.map((i) => [norm(i.name), i]));
  const seen = new Set<string>();
  const changes: ImportChange[] = [];
  const problems: ImportProblem[] = [];
  let section: IngredientSection | null = null;
  let read = 0;
  let unchanged = 0;

  for (let r = headerAt + 1; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const cell = (i: number) => (i >= 0 ? (row[i] ?? "").trim() : "");
    const name = cell(C.name);
    const excelRow = r + 1;

    if (!name) {
      // Franja de sección: el único texto del renglón es el nombre de una sección.
      const texts = row.map((c) => (c ?? "").trim()).filter(Boolean);
      const sec = texts.length === 1 ? SECTION_BY_LABEL.get(norm(texts[0])) : undefined;
      if (sec) section = sec;
      continue;
    }

    read++;
    const key = norm(name);
    if (seen.has(key)) {
      problems.push({ row: excelRow, name, text: "", reason: "Producto repetido en el archivo; se tomó el primero." });
      continue;
    }
    seen.add(key);

    const ing = byName.get(key);
    const qtyText = cell(C.qty);
    const kindText = cell(C.kind);
    const kind = kindText ? KIND_BY_LABEL.get(norm(kindText)) : undefined;
    if (kindText && !kind) {
      problems.push({ row: excelRow, name, text: kindText, reason: "Categoría no reconocida; se conserva la actual." });
    }

    const unit: Unit = ing?.unit ?? unitHint(qtyText) ?? "pza";
    const change: ImportChange = {
      key: ing ? ing.id : `nuevo:${key}`,
      ingredientId: ing?.id ?? null,
      name: ing?.name ?? name.slice(0, 120),
      unit,
      row: excelRow,
    };

    if (qtyText) {
      const qty = parseQty(qtyText, unit);
      if (qty === null) {
        const why = missingUnit(qtyText, unit)
          ? `Falta la unidad (${unit === "g" ? "g o kg" : "ml o L"})`
          : "No se entendió la cantidad";
        problems.push({
          row: excelRow,
          name,
          text: qtyText,
          reason: ing ? `${why}; se conserva la del sistema.` : `${why}; se dará de alta en 0.`,
        });
      } else if (!ing || Math.round((qty - ing.stock) * 1000) !== 0) {
        change.stock = { from: ing?.stock ?? 0, to: qty };
      }
    }

    if (C.min >= 0) {
      const minText = cell(C.min);
      const min = minText ? parseQty(minText, unit) : 0;
      if (min === null) {
        problems.push({
          row: excelRow,
          name,
          text: minText,
          reason: missingUnit(minText, unit)
            ? `Falta la unidad del mínimo (${unit === "g" ? "g o kg" : "ml o L"}); se conserva el actual.`
            : "No se entendió el mínimo; se conserva el actual.",
        });
      } else if (!ing ? min > 0 : Math.round((min - ing.min) * 1000) !== 0) {
        change.min = { from: ing?.min ?? 0, to: min };
      }
    }

    if (C.supplier >= 0) {
      const supplier = cleanSupplier(cell(C.supplier));
      if (!ing ? supplier !== null : (supplier ?? "") !== (ing.supplier ?? "")) {
        change.supplier = { from: ing?.supplier ?? null, to: supplier };
      }
    }

    if (kind && (!ing || kind !== ing.kind)) change.kind = { from: ing?.kind ?? "insumo", to: kind };
    if (section && (!ing || section !== ing.section)) {
      change.section = { from: ing?.section ?? "materia_prima", to: section };
    }

    const touched = change.stock || change.min || change.supplier || change.kind || change.section;
    if (!ing || touched) changes.push(change);
    else unchanged++;
  }

  return { changes, problems, read, unchanged };
}
