"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { salesHistory } from "@/lib/actions";
import { useStore } from "@/lib/store";
import { dayKey, dayKeyLabel, money, shiftDayKey, time } from "@/lib/format";
import {
  HISTORY_EXPORT_MAX,
  HISTORY_PAGE_SIZE,
  PAYMENT_META,
  SERVICE_META,
  type HistoryBucket,
  type PaymentMethod,
  type SalesHistory,
  type SalesHistoryOrder,
  type SalesPeriod,
  cardPart,
  cashPart,
} from "@/lib/types";
import { AccessGate, Badge, Button, Card, PageHeader, cx } from "@/components/ui";

/* ============================================================================
 * Reportes.
 *
 * Antes había dos pantallas en una: un panel rápido con lo cargado en memoria
 * (Hoy / 7 días) y abajo el histórico con filtros, tabla y seis tarjetas. Las
 * cifras de arriba y las de abajo hablaban de rangos distintos y había que
 * saber cuál mirar. Ahora hay una sola pregunta, «¿cómo me fue en…?», un solo
 * selector de periodo y todo lo de la pantalla responde a ese periodo.
 *
 * Todo sale de `sales_history`: Postgres agrupa en la zona horaria del negocio,
 * así que «Hoy» cuadra con el corte igual que «Este año». Se hacen hasta tres
 * consultas pequeñas y separadas a propósito:
 *   1. el resumen del periodo (totales, periodos, top, sin lista de tickets),
 *   2. el mismo resumen del periodo anterior, para decir «más» o «menos»,
 *   3. la lista de tickets, solo cuando alguien la abre, con su propio filtro
 *      de pago y paginación, para que filtrar la lista no cambie el resumen.
 *
 * La gráfica por hora usa las ventas ya cargadas en la aplicación (unos 9
 * días). Fuera de esa ventana no se muestra, en lugar de dibujar un hueco que
 * parezca «no se vendió nada».
 * ========================================================================== */

type PresetId = "hoy" | "ayer" | "7d" | "mes" | "mesPasado" | "ano" | "custom";

const PRESETS: { id: Exclude<PresetId, "custom">; label: string }[] = [
  { id: "hoy", label: "Hoy" },
  { id: "ayer", label: "Ayer" },
  { id: "7d", label: "7 días" },
  { id: "mes", label: "Este mes" },
  { id: "mesPasado", label: "Mes pasado" },
  { id: "ano", label: "Este año" },
];

/** Días que la aplicación tiene cargados en memoria (ORDER_WINDOW_DAYS − 1). */
const LOADED_DAYS = 8;

/** Más de esto en un rango a la medida se agrupa por mes, no por día. */
const MAX_DAY_BARS = 62;

interface Range {
  from: string;
  to: string;
}

const PAYMENT_STYLE: Record<PaymentMethod, { emoji: string; color: string }> = {
  efectivo: { emoji: "💵", color: "#5a7d61" },
  tarjeta: { emoji: "💳", color: "#231c16" },
  mercadopago: { emoji: "📱", color: "#eab832" },
  mixto: { emoji: "💵💳", color: "#88ab8b" },
};

/* ------------------------------ Fechas y rangos ------------------------------ */

function lastDayOfMonth(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

function monthShift(key: string, months: number): string {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + months, 1)).toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
}

function presetRange(id: Exclude<PresetId, "custom">, today: string): Range {
  switch (id) {
    case "hoy":
      return { from: today, to: today };
    case "ayer": {
      const y = shiftDayKey(today, -1);
      return { from: y, to: y };
    }
    case "7d":
      return { from: shiftDayKey(today, -6), to: today };
    case "mes":
      return { from: `${today.slice(0, 7)}-01`, to: today };
    case "mesPasado": {
      const first = monthShift(today, -1);
      return { from: first, to: lastDayOfMonth(first) };
    }
    case "ano":
      return { from: `${today.slice(0, 4)}-01-01`, to: today };
  }
}

/** El periodo con el que se compara: el mismo tramo, justo antes. */
function previousRange(preset: PresetId, range: Range): Range {
  if (preset === "mes") {
    const first = monthShift(range.from, -1);
    const sameDay = `${first.slice(0, 7)}-${range.to.slice(8)}`;
    const last = lastDayOfMonth(first);
    return { from: first, to: sameDay > last ? last : sameDay };
  }
  if (preset === "mesPasado") {
    const first = monthShift(range.from, -1);
    return { from: first, to: lastDayOfMonth(first) };
  }
  if (preset === "ano") {
    const y = Number(range.from.slice(0, 4)) - 1;
    return { from: `${y}-01-01`, to: `${y}${range.to.slice(4)}` };
  }
  const n = daysBetween(range.from, range.to);
  return { from: shiftDayKey(range.from, -n), to: shiftDayKey(range.from, -1) };
}

function previousLabel(preset: PresetId): string {
  switch (preset) {
    case "hoy":
      return "ayer";
    case "ayer":
      return "antier";
    case "7d":
      return "los 7 días anteriores";
    case "mes":
      return "el mes pasado a la misma fecha";
    case "mesPasado":
      return "el mes anterior";
    case "ano":
      return "el año pasado a la misma fecha";
    case "custom":
      return "el periodo anterior";
  }
}

function rangeLabel(preset: PresetId, range: Range): string {
  switch (preset) {
    case "hoy":
      return "hoy";
    case "ayer":
      return "ayer";
    case "7d":
      return "en los últimos 7 días";
    case "mes":
      return `en ${dayKeyLabel(range.from, { month: "long" })}`;
    case "mesPasado":
      return `en ${dayKeyLabel(range.from, { month: "long" })}`;
    case "ano":
      return `en ${range.from.slice(0, 4)}`;
    case "custom":
      return range.from === range.to
        ? `el ${dayKeyLabel(range.from, { weekday: "long", day: "numeric", month: "long" })}`
        : `del ${dayKeyLabel(range.from)} al ${dayKeyLabel(range.to, { day: "numeric", month: "short", year: "numeric" })}`;
  }
}

function bucketFor(range: Range): HistoryBucket {
  return daysBetween(range.from, range.to) > MAX_DAY_BARS ? "mes" : "dia";
}

/* ---------------------------------- CSV ---------------------------------- */

function csvCell(value: string | number): string {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

const CSV_HEADERS = [
  "Folio",
  "Fecha",
  "Hora",
  "Estado",
  "Pago",
  "Servicio",
  "Piezas",
  "Subtotal",
  "Descuento",
  "Propina",
  "Total",
  "Cliente",
  "Cobró",
  "Productos",
];

function ticketRows(orders: SalesHistoryOrder[], tz: string): string[][] {
  return orders.map((order) => [
    String(order.folio),
    dayKey(order.createdAt, tz),
    time(order.createdAt, tz),
    order.status,
    order.payment === "mixto"
      ? `${PAYMENT_META.mixto.label} (tarjeta ${cardPart(order).toFixed(2)} / efectivo ${cashPart(order).toFixed(2)})`
      : PAYMENT_META[order.payment].label,
    SERVICE_META[order.serviceMode].label,
    String(order.units),
    order.subtotal.toFixed(2),
    (order.subtotal - order.total + order.tip).toFixed(2),
    order.tip.toFixed(2),
    order.total.toFixed(2),
    order.customerName ?? "",
    order.createdByName ?? "",
    order.items.map((it) => `${it.qty}× ${it.name}`).join(" · "),
  ]);
}

/* ============================================================================
 * Pantalla
 * ========================================================================== */

export function ReportsModule() {
  const { state, tz, currency, notify } = useStore();
  const today = state.todayKey;

  const [preset, setPreset] = useState<PresetId>("hoy");
  const [range, setRange] = useState<Range>(() => presetRange("hoy", today));
  const [showDates, setShowDates] = useState(false);

  const [summary, setSummary] = useState<SalesHistory | null>(null);
  const [previous, setPrevious] = useState<SalesHistory | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const bucket = bucketFor(range);
  const prevRange = useMemo(() => previousRange(preset, range), [preset, range]);

  // Cada consulta lleva número: si cambian el periodo mientras una respuesta
  // viene en camino, la vieja se descarta en vez de pisar la nueva.
  const requestId = useRef(0);

  useEffect(() => {
    const id = ++requestId.current;
    setLoading(true);
    void Promise.all([
      salesHistory({ from: range.from, to: range.to, bucket, limit: 1 }),
      salesHistory({ from: prevRange.from, to: prevRange.to, bucket: "ano", limit: 1 }),
    ])
      .then(([current, prior]) => {
        if (id !== requestId.current) return;
        if (current.ok) {
          setSummary(current.data);
          setError(null);
        } else {
          setError(current.error);
        }
        setPrevious(prior.ok ? prior.data : null);
      })
      .catch(() => {
        if (id === requestId.current) setError("No se pudieron leer las ventas. Revisa la conexión.");
      })
      .finally(() => {
        if (id === requestId.current) setLoading(false);
      });
  }, [range, prevRange, bucket]);

  const pickPreset = useCallback(
    (id: Exclude<PresetId, "custom">) => {
      setPreset(id);
      setRange(presetRange(id, today));
      setShowDates(false);
    },
    [today],
  );

  const pickRange = useCallback((next: Range) => {
    setPreset("custom");
    setRange(next);
  }, []);

  const exportCsv = useCallback(async () => {
    setExporting(true);
    try {
      const result = await salesHistory({
        from: range.from,
        to: range.to,
        bucket,
        includeCancelled: true,
        limit: HISTORY_EXPORT_MAX,
      });
      if (!result.ok) {
        notify("No se pudo descargar", result.error, "warn");
        return;
      }
      const rows = [CSV_HEADERS, ...ticketRows(result.data.orders, tz)];
      // El BOM es lo que hace que Excel abra los acentos bien.
      const csv = `﻿${rows.map((r) => r.map(csvCell).join(",")).join("\r\n")}`;
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `ventas-${range.from}-a-${range.to}.csv`;
      link.click();
      URL.revokeObjectURL(url);
      notify(
        "Listo para Excel",
        result.data.orderCount > result.data.orders.length
          ? `Se descargaron los ${result.data.orders.length} tickets más recientes (el tope por archivo es ${HISTORY_EXPORT_MAX}).`
          : `${result.data.orders.length} tickets en el archivo.`,
      );
    } catch {
      notify("No se pudo descargar", "Se perdió la conexión.", "warn");
    } finally {
      setExporting(false);
    }
  }, [range, bucket, notify, tz]);

  if (state.role === "empleado") return <AccessGate module="Reportes" />;

  const totals = summary?.totals;
  const sold = totals?.total ?? 0;
  const tickets = totals?.tickets ?? 0;
  const label = rangeLabel(preset, range);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Números del negocio"
        title="Reportes"
        actions={
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void exportCsv()}
            disabled={exporting || !tickets}
          >
            {exporting ? "Preparando…" : "⬇ Descargar para Excel"}
          </Button>
        }
      />

      {/* ------------------------------ Periodo ------------------------------ */}
      <div>
        <p className="mb-2 text-sm font-extrabold text-ink">¿Qué periodo quieres ver?</p>
        <div className="flex flex-wrap items-center gap-2">
          {PRESETS.map((p) => (
            <Chip key={p.id} active={preset === p.id} onClick={() => pickPreset(p.id)}>
              {p.label}
            </Chip>
          ))}
          <Chip active={preset === "custom" || showDates} onClick={() => setShowDates((v) => !v)}>
            📅 Otras fechas
          </Chip>
        </div>
        {showDates ? (
          <div className="mt-3 flex flex-wrap items-end gap-3 rounded-xl2 border border-line bg-white p-3">
            <DateField
              label="Desde"
              value={range.from}
              max={range.to}
              onChange={(v) => pickRange({ from: v, to: range.to })}
            />
            <DateField
              label="Hasta"
              value={range.to}
              min={range.from}
              max={today}
              onChange={(v) => pickRange({ from: range.from, to: v })}
            />
            <p className="pb-2 text-xs text-muted">
              {daysBetween(range.from, range.to)} día{daysBetween(range.from, range.to) === 1 ? "" : "s"}
            </p>
          </div>
        ) : null}
      </div>

      {error ? (
        <Card className="border-danger/30 bg-danger/5">
          <p className="text-sm font-bold text-danger">No se pudieron leer las ventas</p>
          <p className="mt-1.5 text-xs leading-5 text-muted">{error}</p>
        </Card>
      ) : null}

      <div
        className={cx("space-y-5 transition-opacity", loading && "pointer-events-none opacity-50")}
        aria-busy={loading}
      >
        <Hero
          label={label}
          sold={sold}
          previousSold={previous?.totals.total ?? null}
          previousText={previousLabel(preset)}
          summary={summary}
        />

        <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
          <WhenCard
            preset={preset}
            range={range}
            bucket={bucket}
            periods={summary?.periods ?? []}
            onOpen={pickRange}
            onOpenDay={(key) => {
              pickRange({ from: key, to: key });
              setShowDates(false);
            }}
          />
          <PaymentCard summary={summary} />
        </div>

        <TopCard summary={summary} />

        {range.from !== range.to && range.from >= shiftDayKey(today, -LOADED_DAYS) ? (
          <HoursCard range={range} />
        ) : null}

        <TicketsCard range={range} bucket={bucket} total={(totals?.tickets ?? 0) + (totals?.cancelados ?? 0)} />
      </div>

      <p className="text-center text-[11px] text-muted">
        Los días se cuentan en la zona horaria del negocio ({tz}), igual que el corte de caja.
        {currency !== "MXN" ? ` Moneda: ${currency}.` : ""}
      </p>
    </div>
  );
}

/* ------------------------------- Piezas chicas ------------------------------- */

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cx(
        "focus-ring rounded-full px-4 py-2 text-sm font-extrabold transition",
        active
          ? "bg-ink text-paper"
          : "border border-line bg-white text-ink hover:border-matcha hover:text-matcha-deep",
      )}
    >
      {children}
    </button>
  );
}

function DateField({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: string;
  min?: string;
  max?: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="block">
      <span className="text-xs font-bold text-muted">{label}</span>
      <input
        type="date"
        value={value}
        min={min}
        max={max}
        onChange={(e) => {
          if (e.target.value) onChange(e.target.value);
        }}
        className="focus-ring mt-1 block rounded-full border border-line bg-white px-4 py-2 text-sm font-bold text-ink"
      />
    </label>
  );
}

/* --------------------------------- Lo vendido -------------------------------- */

function Hero({
  label,
  sold,
  previousSold,
  previousText,
  summary,
}: {
  label: string;
  sold: number;
  previousSold: number | null;
  previousText: string;
  summary: SalesHistory | null;
}) {
  const { currency } = useStore();
  const t = summary?.totals;
  const tickets = t?.tickets ?? 0;
  const avg = tickets ? sold / tickets : 0;

  let comparison: { text: string; tone: "up" | "down" | "same" } | null = null;
  if (previousSold !== null) {
    if (previousSold <= 0) {
      comparison = sold > 0 ? { text: `${previousText} no hubo ventas`, tone: "same" } : null;
    } else {
      const pct = Math.round(((sold - previousSold) / previousSold) * 100);
      comparison =
        pct === 0
          ? { text: `Igual que ${previousText}`, tone: "same" }
          : pct > 0
            ? { text: `▲ ${pct}% más que ${previousText}`, tone: "up" }
            : { text: `▼ ${Math.abs(pct)}% menos que ${previousText}`, tone: "down" };
    }
  }

  const extras: string[] = [];
  if (t?.tip) extras.push(`incluye ${money(t.tip, currency)} de propina`);
  if (t?.discount) extras.push(`${money(t.discount, currency)} en descuentos`);
  if (t?.cancelados) extras.push(`${t.cancelados} ticket${t.cancelados === 1 ? "" : "s"} cancelado${t.cancelados === 1 ? "" : "s"}`);

  return (
    <section
      className="relative overflow-hidden rounded-[28px] px-5 py-6 text-paper shadow-lift sm:px-8 sm:py-7"
      style={{
        background:
          "radial-gradient(120% 140% at 100% 0%, rgba(136,171,139,0.55), transparent 60%), radial-gradient(90% 120% at 0% 100%, rgba(57,61,52,0.25), transparent 60%), #5a7d61",
      }}
    >
      <p className="text-sm font-bold text-paper/80">Vendiste {label}</p>
      <p className="display mt-1 text-5xl leading-none sm:text-6xl">{money(sold, currency)}</p>
      {comparison ? (
        <span
          className={cx(
            "mt-3 inline-flex rounded-full px-3 py-1 text-xs font-extrabold",
            comparison.tone === "up" && "bg-paper text-matcha-deep",
            comparison.tone === "down" && "bg-paper text-amber",
            comparison.tone === "same" && "bg-paper/15 text-paper",
          )}
        >
          {comparison.text}
        </span>
      ) : null}

      <div className="mt-6 grid grid-cols-3 gap-3 border-t border-paper/25 pt-5">
        <HeroFigure value={String(tickets)} label={tickets === 1 ? "venta" : "ventas"} />
        <HeroFigure value={money(Math.round(avg), currency)} label="por venta, en promedio" />
        <HeroFigure value={String(t?.units ?? 0)} label="productos" />
      </div>

      {extras.length ? (
        <p className="mt-4 text-xs text-paper/75">{extras.join(" · ")}</p>
      ) : null}
    </section>
  );
}

function HeroFigure({ value, label }: { value: string; label: string }) {
  return (
    <div className="min-w-0">
      <p className="display truncate text-2xl sm:text-3xl">{value}</p>
      <p className="mt-0.5 text-xs text-paper/75">{label}</p>
    </div>
  );
}

/* ---------------------------------- ¿Cuándo? --------------------------------- */

interface Bar {
  key: string;
  end: string;
  total: number;
  tickets: number;
  short: string;
  long: string;
}

function fillBars(range: Range, bucket: HistoryBucket, periods: SalesPeriod[]): Bar[] {
  const byKey = new Map(periods.map((p) => [p.key, p]));
  const bars: Bar[] = [];
  if (bucket === "mes") {
    let key = `${range.from.slice(0, 7)}-01`;
    while (key <= range.to) {
      const p = byKey.get(key);
      bars.push({
        key,
        end: lastDayOfMonth(key),
        total: p?.total ?? 0,
        tickets: p?.tickets ?? 0,
        short: dayKeyLabel(key, { month: "short" }).replace(".", ""),
        long: dayKeyLabel(key, { month: "long", year: "numeric" }),
      });
      key = monthShift(key, 1);
    }
    return bars;
  }
  let key = range.from;
  while (key <= range.to) {
    const p = byKey.get(key);
    bars.push({
      key,
      end: key,
      total: p?.total ?? 0,
      tickets: p?.tickets ?? 0,
      short: dayKeyLabel(key, { day: "numeric" }),
      long: dayKeyLabel(key, { weekday: "long", day: "numeric", month: "long" }),
    });
    key = shiftDayKey(key, 1);
  }
  return bars;
}

function WhenCard({
  preset,
  range,
  bucket,
  periods,
  onOpen,
  onOpenDay,
}: {
  preset: PresetId;
  range: Range;
  bucket: HistoryBucket;
  periods: SalesPeriod[];
  onOpen: (r: Range) => void;
  onOpenDay: (key: string) => void;
}) {
  const { currency } = useStore();
  const singleDay = range.from === range.to;
  if (singleDay) return <HoursCard range={range} title="¿A qué hora se vendió?" />;

  const bars = fillBars(range, bucket, periods);
  const max = bars.reduce((m, b) => Math.max(m, b.total), 0);
  const best = bars.reduce<Bar | null>((b, x) => (x.total > (b?.total ?? 0) ? x : b), null);
  const many = bars.length > 16;
  const unit = bucket === "mes" ? "mes" : "día";

  return (
    <Card>
      <p className="text-base font-extrabold text-ink">
        ¿Qué {unit} se vendió más?
      </p>
      {best ? (
        <p className="mt-1 text-sm text-muted">
          El mejor fue <span className="font-bold text-ink">{best.long}</span> con{" "}
          <span className="font-bold text-ink">{money(best.total, currency)}</span>.
        </p>
      ) : (
        <p className="mt-1 text-sm text-muted">No hubo ventas en este periodo.</p>
      )}

      <div
        className="mt-5 flex h-44 items-end gap-1"
        role="img"
        aria-label={`Ventas por ${unit}${best ? `, el mejor fue ${best.long}` : ""}`}
      >
        {bars.map((b) => (
          <button
            key={b.key}
            type="button"
            disabled={!b.tickets}
            onClick={() => (bucket === "mes" ? onOpen({ from: b.key, to: b.end > range.to ? range.to : b.end }) : onOpenDay(b.key))}
            title={`${b.long}: ${money(b.total, currency)} · ${b.tickets} venta${b.tickets === 1 ? "" : "s"}`}
            className="focus-ring group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1 rounded-md disabled:cursor-default"
          >
            {!many && b.total > 0 ? (
              <span className="text-[10px] font-bold text-muted">{money(b.total, currency)}</span>
            ) : null}
            <span
              className={cx(
                "block w-full rounded-t-md transition-colors",
                b === best ? "bg-matcha-deep" : b.total ? "bg-matcha-light group-hover:bg-matcha" : "bg-cream",
              )}
              style={{ height: `${max ? Math.max((b.total / max) * 100, b.total ? 4 : 2) : 2}%` }}
            />
          </button>
        ))}
      </div>
      <div className="mt-1.5 flex gap-1">
        {bars.map((b, i) => (
          <span key={b.key} className="min-w-0 flex-1 whitespace-nowrap text-center text-[10px] font-bold text-muted">
            {!many || i % Math.ceil(bars.length / 7) === 0 ? b.short : ""}
          </span>
        ))}
      </div>
      {preset !== "custom" || bars.length > 1 ? (
        <p className="mt-3 text-xs text-muted">Toca una barra para ver ese {unit} a detalle.</p>
      ) : null}
    </Card>
  );
}

function HoursCard({ range, title = "¿A qué hora se vende más?" }: { range: Range; title?: string }) {
  const { state, tz } = useStore();
  const loadedFrom = shiftDayKey(state.todayKey, -LOADED_DAYS);

  const hourFormatter = useMemo(
    () => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: tz }),
    [tz],
  );

  if (range.from < loadedFrom) {
    return (
      <Card>
        <p className="text-base font-extrabold text-ink">{title}</p>
        <p className="mt-3 rounded-xl2 border border-dashed border-line px-4 py-8 text-center text-sm text-muted">
          Las horas solo se ven para los últimos {LOADED_DAYS + 1} días.
        </p>
      </Card>
    );
  }

  const slots: { hour: number; count: number }[] = [];
  for (let h = 7; h <= 22; h++) slots.push({ hour: h, count: 0 });
  for (const o of state.orders) {
    if (o.status === "cancelado") continue;
    const k = dayKey(o.createdAt, tz);
    if (k < range.from || k > range.to) continue;
    const h = Number(hourFormatter.format(new Date(o.createdAt)).slice(0, 2));
    const slot = slots.find((s) => s.hour === h);
    if (slot) slot.count += 1;
  }
  const max = slots.reduce((m, s) => Math.max(m, s.count), 0);
  const peak = max ? slots.find((s) => s.count === max) : null;
  const hourText = (h: number) => `${h > 12 ? h - 12 : h} ${h >= 12 ? "pm" : "am"}`;

  return (
    <Card>
      <p className="text-base font-extrabold text-ink">{title}</p>
      <p className="mt-1 text-sm text-muted">
        {peak ? (
          <>
            La hora más fuerte fue de{" "}
            <span className="font-bold text-ink">
              {hourText(peak.hour)} a {hourText(peak.hour + 1)}
            </span>{" "}
            con {peak.count} venta{peak.count === 1 ? "" : "s"}.
          </>
        ) : (
          "No hubo ventas en este periodo."
        )}
      </p>
      <div className="mt-5 flex h-32 items-end gap-1" role="img" aria-label="Ventas por hora, de 7 am a 10 pm">
        {slots.map((s) => (
          <div key={s.hour} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
            {s.count ? <span className="text-[10px] font-bold text-muted">{s.count}</span> : null}
            <span
              title={`${hourText(s.hour)}: ${s.count} venta${s.count === 1 ? "" : "s"}`}
              className={cx(
                "block w-full rounded-t-md",
                s === peak ? "bg-matcha-deep" : s.count ? "bg-matcha-light" : "bg-cream",
              )}
              style={{ height: `${max ? Math.max((s.count / max) * 100, s.count ? 6 : 3) : 3}%` }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-1">
        {slots.map((s) => (
          <span key={s.hour} className="min-w-0 flex-1 text-center text-[10px] font-bold text-muted">
            {(s.hour - 7) % 3 === 0 ? hourText(s.hour).replace(" ", "") : ""}
          </span>
        ))}
      </div>
    </Card>
  );
}

/* ---------------------------------- ¿Cómo? ---------------------------------- */

function PaymentCard({ summary }: { summary: SalesHistory | null }) {
  const { currency } = useStore();
  const total = summary?.totals.total ?? 0;
  const methods = (Object.keys(PAYMENT_META) as PaymentMethod[])
    .map((m) => ({ method: m, amount: summary?.totals.byPayment[m] ?? 0 }))
    // «Mixto» no tiene columna propia: su dinero ya está en efectivo y tarjeta.
    .filter((m) => m.method !== "mixto" && (m.method !== "mercadopago" || m.amount > 0));

  return (
    <Card>
      <p className="text-base font-extrabold text-ink">¿Cómo te pagaron?</p>
      {total > 0 ? (
        <>
          <div className="mt-4 flex h-4 overflow-hidden rounded-full bg-cream" aria-hidden>
            {methods.map((m) =>
              m.amount > 0 ? (
                <span
                  key={m.method}
                  style={{ width: `${(m.amount / total) * 100}%`, backgroundColor: PAYMENT_STYLE[m.method].color }}
                />
              ) : null,
            )}
          </div>
          <ul className="mt-4 space-y-3">
            {methods.map((m) => (
              <li key={m.method} className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl2 bg-cream text-xl" aria-hidden>
                  {PAYMENT_STYLE[m.method].emoji}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-ink">{PAYMENT_META[m.method].label}</span>
                  <span className="block text-xs text-muted">{Math.round((m.amount / total) * 100)}% de lo vendido</span>
                </span>
                <span className="text-lg font-extrabold text-ink">{money(m.amount, currency)}</span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-3 rounded-xl2 border border-dashed border-line px-4 py-8 text-center text-sm text-muted">
          Sin ventas en este periodo.
        </p>
      )}
    </Card>
  );
}

/* ----------------------------------- ¿Qué? ----------------------------------- */

function TopCard({ summary }: { summary: SalesHistory | null }) {
  const { state, currency } = useStore();
  const [category, setCategory] = useState<string>("todas");
  const [showAll, setShowAll] = useState(false);

  const entries = (summary?.topProducts ?? []).map((e) => {
    const product = e.productId ? state.products.find((p) => p.id === e.productId) : undefined;
    return { ...e, category: product?.category ?? null, deleted: !product };
  });
  const categories = state.categories.filter((c) => entries.some((e) => e.category === c.id));
  const filtered = category === "todas" ? entries : entries.filter((e) => e.category === category);
  const list = showAll ? filtered : filtered.slice(0, 5);
  const max = Math.max(filtered[0]?.qty ?? 1, 1);
  const units = summary?.totals.units ?? 0;

  return (
    <Card>
      <p className="text-base font-extrabold text-ink">¿Qué se vendió más?</p>
      {categories.length > 1 ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Chip active={category === "todas"} onClick={() => setCategory("todas")}>
            Todo
          </Chip>
          {categories.map((c) => (
            <Chip key={c.id} active={category === c.id} onClick={() => setCategory(c.id)}>
              {c.emoji} {c.label}
            </Chip>
          ))}
        </div>
      ) : null}

      {list.length ? (
        <ol className="mt-4 space-y-2">
          {list.map((e, i) => (
            <li
              key={`${e.productId ?? e.name}:${i}`}
              className={cx("flex items-center gap-3 rounded-xl2 px-3 py-2.5", i < 3 ? "bg-cream" : "")}
            >
              <span
                className={cx(
                  "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-extrabold",
                  i === 0 ? "bg-ink text-paper" : i < 3 ? "bg-white text-ink" : "text-muted",
                )}
              >
                {i + 1}
              </span>
              <span className="text-2xl" aria-hidden>
                {e.emoji}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold text-ink">
                  {e.name}
                  {e.deleted ? <span className="ml-1.5 text-[10px] font-bold text-muted">(fuera del menú)</span> : null}
                </span>
                <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-white">
                  <span className="block h-full rounded-full bg-matcha" style={{ width: `${(e.qty / max) * 100}%` }} />
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block text-sm font-extrabold text-ink">{e.qty} vendidos</span>
                <span className="block text-xs text-muted">
                  {money(e.revenue, currency)}
                  {units ? ` · ${Math.round((e.qty / units) * 100)}%` : ""}
                </span>
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-3 rounded-xl2 border border-dashed border-line px-4 py-8 text-center text-sm text-muted">
          {category === "todas" ? "Sin productos vendidos en este periodo." : "Nada de esta categoría en este periodo."}
        </p>
      )}

      {filtered.length > 5 ? (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          aria-expanded={showAll}
          className="focus-ring mt-3 w-full rounded-full border border-line bg-white px-4 py-2 text-sm font-extrabold text-muted transition hover:border-matcha hover:text-matcha-deep"
        >
          {showAll ? "Ver solo los 5 primeros" : `Ver los ${filtered.length}`}
        </button>
      ) : null}
    </Card>
  );
}

/* ---------------------------------- Tickets ---------------------------------- */

function TicketsCard({ range, bucket, total }: { range: Range; bucket: HistoryBucket; total: number }) {
  const [open, setOpen] = useState(false);
  const [payment, setPayment] = useState<PaymentMethod | "">("");
  const [includeCancelled, setIncludeCancelled] = useState(true);
  const [page, setPage] = useState(0);
  const [data, setData] = useState<SalesHistory | null>(null);
  const [loading, setLoading] = useState(false);
  const requestId = useRef(0);

  useEffect(() => {
    setPage(0);
  }, [range, payment, includeCancelled]);

  useEffect(() => {
    if (!open) return;
    const id = ++requestId.current;
    setLoading(true);
    void salesHistory({
      from: range.from,
      to: range.to,
      bucket,
      payment: payment || null,
      includeCancelled,
      limit: HISTORY_PAGE_SIZE,
      offset: page * HISTORY_PAGE_SIZE,
    })
      .then((r) => {
        if (id === requestId.current && r.ok) setData(r.data);
      })
      .finally(() => {
        if (id === requestId.current) setLoading(false);
      });
  }, [open, range, bucket, payment, includeCancelled, page]);

  const pages = data ? Math.ceil(data.orderCount / HISTORY_PAGE_SIZE) : 0;

  return (
    <Card>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="focus-ring flex w-full items-center justify-between gap-3 rounded-lg text-left"
      >
        <span>
          <span className="block text-base font-extrabold text-ink">🧾 Ver cada venta</span>
          <span className="block text-sm text-muted">
            {total} ticket{total === 1 ? "" : "s"} en este periodo
          </span>
        </span>
        <span className="rounded-full border border-line px-4 py-2 text-sm font-extrabold text-ink">
          {open ? "Ocultar" : "Abrir"}
        </span>
      </button>

      {open ? (
        <div className="mt-4">
          <div className="flex flex-wrap items-center gap-2">
            <Chip active={payment === ""} onClick={() => setPayment("")}>
              Todos
            </Chip>
            {(["efectivo", "tarjeta"] as PaymentMethod[]).map((m) => (
              <Chip key={m} active={payment === m} onClick={() => setPayment(m)}>
                {PAYMENT_STYLE[m].emoji} {PAYMENT_META[m].label}
              </Chip>
            ))}
            <label className="ml-auto flex items-center gap-2 text-xs font-bold text-ink">
              <input
                type="checkbox"
                checked={includeCancelled}
                onChange={(e) => setIncludeCancelled(e.target.checked)}
                className="focus-ring h-4 w-4 rounded border-line accent-matcha-deep"
              />
              Mostrar cancelados
            </label>
          </div>

          <div className={cx("transition-opacity", loading && "opacity-50")} aria-busy={loading}>
            {data?.orders.length ? (
              <ul className="mt-3">
                {data.orders.map((o) => (
                  <HistoryTicket key={o.id} order={o} />
                ))}
              </ul>
            ) : (
              <p className="mt-3 rounded-xl2 border border-dashed border-line px-4 py-8 text-center text-sm text-muted">
                {loading ? "Buscando…" : "No hay ventas con este filtro."}
              </p>
            )}
          </div>

          {pages > 1 ? (
            <div className="mt-4 flex items-center justify-between gap-3">
              <Button variant="ghost" size="sm" onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0 || loading}>
                ← Más recientes
              </Button>
              <p className="text-xs font-bold text-muted">
                {page + 1} de {pages}
              </p>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setPage((p) => Math.min(pages - 1, p + 1))}
                disabled={page >= pages - 1 || loading}
              >
                Más antiguas →
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}

function HistoryTicket({ order }: { order: SalesHistoryOrder }) {
  const { currency, tz } = useStore();
  const [open, setOpen] = useState(false);
  const cancelled = order.status === "cancelado";
  const discount = order.subtotal - order.total + order.tip;

  return (
    <li className="border-b border-line last:border-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="focus-ring flex w-full items-center justify-between gap-4 rounded-lg px-1 py-3 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="text-sm font-extrabold text-ink">#{order.folio}</span>
          <span className="ml-2 text-xs text-muted">
            {dayKeyLabel(dayKey(order.createdAt, tz))} · {time(order.createdAt, tz)}
          </span>
          <span className="mt-0.5 block truncate text-xs text-muted">
            {PAYMENT_STYLE[order.payment].emoji} {order.items.map((it) => `${it.qty} ${it.name}`).join(", ")}
            {order.customerName ? ` · ${order.customerName}` : ""}
          </span>
        </span>
        <span className="flex items-center gap-2.5">
          {cancelled ? <Badge tone="amber">Cancelado</Badge> : null}
          <span className={cx("text-sm font-extrabold", cancelled ? "text-muted line-through" : "text-ink")}>
            {money(order.total, currency)}
          </span>
          <span aria-hidden className="text-muted">
            {open ? "▴" : "▾"}
          </span>
        </span>
      </button>

      {open ? (
        <div className="pb-3 pl-1">
          <ul className="space-y-1.5">
            {order.items.map((item, i) => (
              <li
                key={`${order.id}:${i}`}
                className="flex items-center justify-between gap-3 rounded-xl2 bg-cream px-3 py-2 text-sm"
              >
                <span className="min-w-0 truncate text-ink">
                  <span aria-hidden className="mr-1.5">
                    {item.emoji}
                  </span>
                  <span className="font-bold">
                    {item.qty}× {item.name}
                  </span>
                </span>
                <span className="shrink-0 text-xs font-extrabold text-muted">{money(item.amount, currency)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted">
            {order.payment === "mixto"
              ? `Mixto: 💳 ${money(cardPart(order), currency)} · 💵 ${money(cashPart(order), currency)}`
              : PAYMENT_META[order.payment].label}{" "}
            · {SERVICE_META[order.serviceMode].label}
            {discount > 0.004
              ? ` · descuento ${money(discount, currency)}${order.discountLabel ? ` (${order.discountLabel})` : ""}`
              : ""}
            {order.tip > 0 ? ` · propina ${money(order.tip, currency)}` : ""}
            {order.createdByName ? ` · cobró ${order.createdByName}` : ""}
          </p>
        </div>
      ) : null}
    </li>
  );
}
