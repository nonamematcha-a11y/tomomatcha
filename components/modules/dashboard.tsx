"use client";

/* ============================================================================
 * Inicio · el tablero del día
 * ----------------------------------------------------------------------------
 * Rediseño pedido por Alejandro (29/11): Inicio deja de ser una lista de
 * tarjetas iguales y se ordena por lo que importa al abrir la app a media
 * jornada.
 *
 *   1. Un encabezado oscuro con la venta del día como protagonista, quién
 *      está en turno y los dos atajos que se usan siempre (cobrar y barra).
 *   2. El pulso de hoy: venta por hora y cómo se cobró (efectivo / tarjeta).
 *   3. Lo que pide atención: comandas en barra y una sola lista de avisos
 *      (insumos por resurtir y preparados por vencer).
 *   4. Contexto: la semana, lo más vendido y los últimos cortes.
 *
 * El manual ya no vive aquí: se movió a Ajustes, donde también lo ve el
 * empleado. Todo se calcula con lo que ya trae el estado; no hay consultas
 * nuevas.
 * ========================================================================== */

import Link from "next/link";
import type { ReactNode } from "react";
import { useDerived, useStore } from "@/lib/store";
import { money, shortDate, time, weekday } from "@/lib/format";
import { STATUS_META, cardPart, cashPart, daysUntil, expiryLevel } from "@/lib/types";
import { SHOW_LEALTAD_UI } from "@/lib/feature-visibility";
import { Icons } from "@/components/icons";
import { AccessGate, Badge, Card, QrCode, cx } from "@/components/ui";

/** Hora (0-23) de un instante en la zona del negocio. */
function hourIn(iso: string, tz: string): number {
  return Number(
    new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: tz })
      .format(new Date(iso))
      .slice(0, 2),
  ) % 24;
}

function longDate(iso: string, tz: string): string {
  return new Intl.DateTimeFormat("es-MX", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: tz,
  }).format(new Date(iso));
}

/** Cifra pequeña dentro del encabezado oscuro. */
function HeroStat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="min-w-0 rounded-2xl bg-paper/[0.06] px-4 py-3 ring-1 ring-inset ring-paper/10">
      <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-paper/55">
        {label}
      </p>
      <p className="display mt-1 truncate text-2xl tabular-nums text-paper">{value}</p>
      {hint ? <p className="mt-0.5 truncate text-[11px] text-paper/55">{hint}</p> : null}
    </div>
  );
}

function SectionTitle({
  eyebrow,
  title,
  action,
}: {
  eyebrow: string;
  title: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="eyebrow">{eyebrow}</p>
        <h2 className="display mt-1 text-xl text-ink">{title}</h2>
      </div>
      {action}
    </div>
  );
}

function SmallLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="focus-ring shrink-0 rounded-full border border-line bg-white px-3.5 py-1.5 text-xs font-extrabold text-ink transition hover:border-matcha hover:text-matcha-deep"
    >
      {children}
    </Link>
  );
}

export function DashboardModule() {
  const { state, tz, currency } = useStore();
  const {
    todayOrders,
    todaySales,
    todayUnits,
    activeOrders,
    lowStock,
    topProducts,
    cashClosedToday,
    week,
  } = useDerived();

  if (state.role === "empleado") {
    return (
      <div className="space-y-4">
        <AccessGate module="Inicio" />
        <p className="text-center text-xs text-muted">
          ¿Dudas de cómo se usa? El manual está en{" "}
          <Link href="/ajustes" className="font-extrabold text-matcha-deep hover:underline">
            Ajustes
          </Link>
          .
        </p>
      </div>
    );
  }

  /* ------------------------------- Cálculos ------------------------------- */

  const nowHour = hourIn(state.loadedAt, tz);
  const greeting =
    nowHour < 12 ? "Buenos días" : nowHour < 19 ? "Buenas tardes" : "Buenas noches";
  const firstName = state.me.fullName.split(" ")[0];

  const avgTicket = todayOrders.length ? todaySales / todayOrders.length : 0;
  const tipsToday = todayOrders.reduce((sum, o) => sum + o.tip, 0);

  // Cómo se cobró hoy. Mercado Pago sólo aparece si hubo alguno.
  const byPayment = (["efectivo", "tarjeta", "mercadopago"] as const)
    .map((method) => {
      // El pago dividido reparte su parte entre efectivo y tarjeta.
      const part = (o: (typeof todayOrders)[number]) =>
        method === "efectivo"
          ? cashPart(o)
          : method === "tarjeta"
            ? o.payment === "mercadopago" ? 0 : cardPart(o)
            : o.payment === "mercadopago" ? o.total : 0;
      const list = todayOrders.filter((o) => part(o) > 0);
      return {
        method,
        total: list.reduce((sum, o) => sum + part(o), 0),
        count: list.length,
      };
    })
    .filter((p) => p.method !== "mercadopago" || p.count > 0);
  const paymentLabel = { efectivo: "Efectivo", tarjeta: "Tarjeta", mercadopago: "Mercado Pago" };
  const paymentColor = {
    efectivo: "bg-matcha-deep",
    tarjeta: "bg-ink",
    mercadopago: "bg-amber",
  };

  // Venta por hora: de la primera venta (o las 7) a la hora actual.
  const hourly = new Map<number, number>();
  for (const o of todayOrders) {
    const h = hourIn(o.createdAt, tz);
    hourly.set(h, (hourly.get(h) ?? 0) + o.total);
  }
  const salesHours = [...hourly.keys()];
  const fromHour = Math.min(7, ...salesHours);
  const toHour = Math.max(fromHour + 5, nowHour, ...salesHours);
  const hours = Array.from({ length: toHour - fromHour + 1 }, (_, i) => fromHour + i);
  const maxHour = Math.max(...hours.map((h) => hourly.get(h) ?? 0), 1);
  const bestHour = salesHours.length
    ? salesHours.reduce((a, b) => ((hourly.get(a) ?? 0) >= (hourly.get(b) ?? 0) ? a : b))
    : null;

  const maxDay = Math.max(...week.map((d) => d.total), 1);
  const weekTotal = week.reduce((sum, d) => sum + d.total, 0);
  const yesterday = week[week.length - 2]?.total ?? 0;
  const vsYesterday =
    yesterday > 0 ? Math.round(((todaySales - yesterday) / yesterday) * 100) : null;

  // Una sola lista de avisos: insumos bajos y preparados por vencer.
  const expiring = state.preparedItems
    .map((item) => ({ item, days: daysUntil(item.expiresOn, state.todayKey) }))
    .filter(({ days }) => expiryLevel(days) === "critico" || days < 0)
    .sort((a, b) => a.days - b.days);
  const alerts: { key: string; emoji: string; title: string; detail: string; tone: "amber" | "danger"; href: string }[] = [
    ...expiring.map(({ item, days }) => ({
      key: `p-${item.id}`,
      emoji: "🫙",
      title: item.name,
      detail: days < 0 ? "Caducado" : days === 0 ? "Vence hoy" : "Vence mañana",
      tone: "danger" as const,
      href: "/preparados",
    })),
    ...(state.flags.inventario
      ? lowStock.map((ing) => ({
          key: `i-${ing.id}`,
          emoji: "📦",
          title: ing.name,
          detail: `${Math.round(ing.stock)} de ${Math.round(ing.min)} ${ing.unit}`,
          tone: "amber" as const,
          href: "/inventario",
        }))
      : []),
  ];

  const shift = state.todayShift;
  const catalogEmpty = state.products.length === 0;

  return (
    <div className="space-y-6">
      {/* ================================ Encabezado ================================ */}
      <section
        className="relative overflow-hidden rounded-[28px] px-5 py-6 text-paper shadow-lift sm:px-8 sm:py-8"
        style={{
          background:
            "radial-gradient(110% 130% at 100% 0%, rgba(90,125,97,0.55), transparent 55%), radial-gradient(80% 120% at 0% 100%, rgba(136,171,139,0.16), transparent 60%), #231c16",
        }}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-paper/55">
              {state.settings.branchName} · <span className="capitalize">{longDate(state.loadedAt, tz)}</span>
            </p>
            <h1 className="display mt-2 text-3xl leading-tight sm:text-4xl">
              {greeting}, {firstName}
            </h1>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span
                className={cx(
                  "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-extrabold",
                  cashClosedToday ? "bg-paper/15 text-paper" : "bg-matcha-light text-ink",
                )}
              >
                <span
                  aria-hidden
                  className={cx(
                    "h-1.5 w-1.5 rounded-full",
                    cashClosedToday ? "bg-paper/60" : "animate-pulse bg-matcha-deep motion-reduce:animate-none",
                  )}
                />
                {cashClosedToday ? "Día cerrado" : "Caja abierta"}
              </span>
              {shift && !cashClosedToday ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-paper/10 px-3 py-1 text-[11px] font-bold text-paper/80">
                  🙋 {shift.workerName || "En turno"} · desde {time(shift.openedAt, tz)}
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              href="/pos"
              className="focus-ring inline-flex items-center gap-2 rounded-full bg-matcha-light px-5 py-3 text-sm font-extrabold text-ink transition hover:bg-white"
            >
              <Icons.pos className="h-4 w-4" />
              Cobrar
            </Link>
            <Link
              href="/comandas"
              className="focus-ring inline-flex items-center gap-2 rounded-full border border-paper/25 px-5 py-3 text-sm font-extrabold text-paper transition hover:bg-paper/10"
            >
              Barra
              {activeOrders.length ? (
                <span className="rounded-full bg-amber px-2 py-0.5 text-[11px] text-ink">
                  {activeOrders.length}
                </span>
              ) : null}
            </Link>
          </div>
        </div>

        <div className="mt-7 grid gap-5 lg:grid-cols-[1.1fr_1.9fr] lg:items-end">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-paper/55">
              Venta de hoy
            </p>
            <p className="display mt-1 text-6xl leading-none tabular-nums sm:text-7xl">
              {money(todaySales, currency)}
            </p>
            {vsYesterday !== null ? (
              <p className="mt-2 text-xs font-bold text-paper/60">
                <span className={vsYesterday >= 0 ? "text-matcha-light" : "text-amber"}>
                  {vsYesterday >= 0 ? "▲" : "▼"} {Math.abs(vsYesterday)}%
                </span>{" "}
                contra ayer ({money(yesterday, currency)})
              </p>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <HeroStat label="Tickets" value={todayOrders.length} />
            <HeroStat label="Promedio" value={money(avgTicket, currency)} hint="por ticket" />
            <HeroStat label="Piezas" value={todayUnits} />
            <HeroStat label="Propinas" value={money(tipsToday, currency)} />
          </div>
        </div>
      </section>

      {catalogEmpty ? (
        <Card className="border-matcha/40 bg-matcha-mist">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-ink">Todavía no hay productos en la carta</p>
              <p className="mt-1 text-xs leading-5 text-muted">
                Crea tu menú en Productos, o carga el catálogo sugerido desde Ajustes.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <SmallLink href="/productos">Crear productos</SmallLink>
              <SmallLink href="/ajustes">Cargar catálogo</SmallLink>
            </div>
          </div>
        </Card>
      ) : null}

      {/* ============================== Pulso de hoy ============================== */}
      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <Card>
          <SectionTitle
            eyebrow="Pulso de hoy"
            title="Venta por hora"
            action={
              bestHour !== null ? (
                <Badge tone="matcha">
                  Mejor hora · {bestHour}:00
                </Badge>
              ) : undefined
            }
          />
          <div
            className="mt-5 flex h-40 items-end gap-1.5"
            role="img"
            aria-label="Venta de hoy por hora"
          >
            {hours.map((h) => {
              const value = hourly.get(h) ?? 0;
              const isNow = h === nowHour && !cashClosedToday;
              return (
                <div key={h} className="group flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                  <span
                    className={cx(
                      "text-[9px] font-bold tabular-nums text-muted opacity-0 transition group-hover:opacity-100",
                      value > 0 && h === bestHour && "opacity-100",
                    )}
                  >
                    {value > 0 ? money(value, currency) : ""}
                  </span>
                  <div
                    className={cx(
                      "w-full rounded-md transition-all duration-500 motion-reduce:transition-none",
                      value === 0
                        ? "bg-cream"
                        : h === bestHour
                          ? "bg-matcha-deep"
                          : "bg-matcha-light",
                      isNow && "ring-2 ring-matcha ring-offset-2 ring-offset-white",
                    )}
                    style={{ height: `${Math.max((value / maxHour) * 100, 4)}%` }}
                  />
                  <span
                    className={cx(
                      "text-[10px] font-extrabold tabular-nums",
                      isNow ? "text-matcha-deep" : "text-muted",
                    )}
                  >
                    {h}
                  </span>
                </div>
              );
            })}
          </div>
          {!todayOrders.length ? (
            <p className="mt-3 text-center text-xs text-muted">
              Aún no hay ventas hoy. La gráfica se llena con cada cobro.
            </p>
          ) : null}
        </Card>

        <Card>
          <SectionTitle eyebrow="Caja" title="Cómo se cobró" />
          <div className="mt-5 flex h-3 overflow-hidden rounded-full bg-cream">
            {todaySales > 0
              ? byPayment.map((p) =>
                  p.total > 0 ? (
                    <div
                      key={p.method}
                      className={paymentColor[p.method]}
                      style={{ width: `${(p.total / todaySales) * 100}%` }}
                    />
                  ) : null,
                )
              : null}
          </div>
          <ul className="mt-4 space-y-3">
            {byPayment.map((p) => (
              <li key={p.method} className="flex items-center gap-3">
                <span aria-hidden className={cx("h-2.5 w-2.5 rounded-full", paymentColor[p.method])} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-extrabold text-ink">
                    {paymentLabel[p.method]}
                  </span>
                  <span className="block text-[11px] text-muted">
                    {p.count} ticket{p.count === 1 ? "" : "s"}
                  </span>
                </span>
                <span className="display text-lg tabular-nums text-ink">
                  {money(p.total, currency)}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-4 border-t border-line pt-3">
            <Link
              href="/corte"
              className="focus-ring text-xs font-extrabold text-matcha-deep hover:underline"
            >
              {cashClosedToday ? "Ver el corte de hoy →" : "Ir a Corte de caja →"}
            </Link>
          </div>
        </Card>
      </div>

      {/* ============================ Lo que pide atención ============================ */}
      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <Card>
          <SectionTitle
            eyebrow="En barra ahora"
            title={
              activeOrders.length
                ? `${activeOrders.length} pedido${activeOrders.length === 1 ? "" : "s"} en curso`
                : "La barra está al día"
            }
            action={<SmallLink href="/comandas">Ver comandas</SmallLink>}
          />
          <div className="mt-4 space-y-2">
            {activeOrders.slice(0, 5).map((order) => {
              const waited = Math.max(
                0,
                Math.round((new Date(state.loadedAt).getTime() - new Date(order.createdAt).getTime()) / 60000),
              );
              return (
                <Link
                  key={order.id}
                  href="/comandas"
                  className={cx(
                    "focus-ring flex items-center gap-3 rounded-2xl border px-4 py-3 transition hover:border-matcha",
                    waited >= 20 ? "border-danger/40 bg-danger/5" : "border-line bg-paper",
                  )}
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-xl shadow-card" aria-hidden>
                    {order.items[0]?.emoji ?? "🍵"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-extrabold text-ink">
                      #{order.folio}
                      {order.customerName ? ` · ${order.customerName}` : ""}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-muted">
                      {order.items.map((it) => `${it.qty}× ${it.name}`).join(", ")}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <Badge tone={order.status === "listo" ? "ink" : "amber"}>
                      {STATUS_META[order.status].label}
                    </Badge>
                    <span className={cx("text-[10px] font-bold", waited >= 20 ? "text-danger" : "text-muted")}>
                      hace {waited} min
                    </span>
                  </span>
                </Link>
              );
            })}
            {activeOrders.length > 5 ? (
              <p className="text-center text-xs text-muted">y {activeOrders.length - 5} más en Comandas</p>
            ) : null}
            {!activeOrders.length ? (
              <div className="flex flex-col items-center gap-1 rounded-2xl border border-dashed border-line px-4 py-8 text-center">
                <span aria-hidden className="text-3xl">🍵</span>
                <p className="text-sm text-muted">No hay pedidos esperando.</p>
              </div>
            ) : null}
          </div>
        </Card>

        <Card className={cx(alerts.length > 0 && "border-amber/40")}>
          <SectionTitle
            eyebrow="Avisos"
            title={alerts.length ? `${alerts.length} por atender` : "Todo en orden"}
          />
          {alerts.length ? (
            <ul className="mt-4 space-y-2">
              {alerts.slice(0, 6).map((a) => (
                <li key={a.key}>
                  <Link
                    href={a.href}
                    className="focus-ring flex items-center gap-3 rounded-2xl px-2 py-1.5 transition hover:bg-cream"
                  >
                    <span aria-hidden className="text-lg">{a.emoji}</span>
                    <span className="min-w-0 flex-1 truncate text-sm font-bold text-ink">{a.title}</span>
                    <Badge tone={a.tone}>{a.detail}</Badge>
                  </Link>
                </li>
              ))}
              {alerts.length > 6 ? (
                <li className="px-2 text-xs text-muted">y {alerts.length - 6} más…</li>
              ) : null}
            </ul>
          ) : (
            <div className="mt-4 flex items-center gap-3 rounded-2xl bg-matcha-mist px-4 py-4">
              <span aria-hidden className="text-2xl">✅</span>
              <p className="text-xs leading-5 text-muted">
                {state.flags.inventario && !state.ingredients.length
                  ? "Todavía no hay insumos registrados. Captúralos en Inventario para recibir avisos de resurtido."
                  : "Ningún insumo bajo el mínimo y ningún preparado por vencer."}
              </p>
            </div>
          )}
        </Card>
      </div>

      {/* ================================= Contexto ================================= */}
      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <Card>
          <SectionTitle
            eyebrow="Últimos 7 días"
            title={money(weekTotal, currency)}
            action={<SmallLink href="/reportes">Reportes</SmallLink>}
          />
          <div className="mt-5 flex h-32 items-end gap-2" role="img" aria-label="Ventas de los últimos 7 días">
            {week.map((d, i) => {
              const today = i === week.length - 1;
              return (
                <div key={d.key} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                  <span className="text-[10px] font-bold tabular-nums text-muted">
                    {d.total > 0 ? money(d.total, currency) : ""}
                  </span>
                  <div
                    className={cx(
                      "w-full rounded-lg transition-all duration-500 motion-reduce:transition-none",
                      today ? "bg-ink" : "bg-matcha-light",
                    )}
                    style={{ height: `${Math.max((d.total / maxDay) * 100, 4)}%` }}
                  />
                  <span className={cx("text-[10px] font-extrabold uppercase", today ? "text-ink" : "text-muted")}>
                    {today ? "Hoy" : weekday(`${d.key}T12:00:00`, tz)}
                  </span>
                </div>
              );
            })}
          </div>
        </Card>

        <Card>
          <SectionTitle eyebrow="Lo que más sale" title="Top productos" />
          {topProducts.length ? (
            <ol className="mt-4 space-y-3">
              {topProducts.slice(0, 5).map((entry, i) => (
                <li key={entry.product.id} className="flex items-center gap-3">
                  <span
                    className={cx(
                      "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-extrabold",
                      i === 0 ? "bg-ink text-paper" : "bg-cream text-muted",
                    )}
                  >
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="truncate text-sm font-bold text-ink">
                        <span aria-hidden>{entry.product.emoji} </span>
                        {entry.product.name}
                        {entry.deleted ? (
                          <span className="ml-1.5 text-[10px] font-bold text-muted">(fuera del menú)</span>
                        ) : null}
                      </p>
                      <p className="shrink-0 text-xs font-extrabold tabular-nums text-muted">{entry.qty}</p>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-cream">
                      <div
                        className="h-full rounded-full bg-matcha"
                        style={{ width: `${(entry.qty / Math.max(topProducts[0]?.qty ?? 1, 1)) * 100}%` }}
                      />
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-3 text-sm leading-6 text-muted">
              Cuando empiecen a entrar ventas, aquí verás qué se vende más.
            </p>
          )}
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <Card>
          <SectionTitle
            eyebrow="Cortes"
            title="Últimos cierres"
            action={<SmallLink href="/corte">Corte de caja</SmallLink>}
          />
          {state.cashCloses.length ? (
            <ul className="mt-3 divide-y divide-line">
              {state.cashCloses.slice(0, 4).map((close) => {
                const diff = close.countedCash - close.expectedCash;
                return (
                  <li key={close.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">
                    <span className="font-bold capitalize text-ink">
                      {weekday(close.closedAt, tz)} · {shortDate(close.closedAt, tz)}
                    </span>
                    <span className="flex items-center gap-2 text-xs text-muted">
                      {close.orders} ticket{close.orders === 1 ? "" : "s"} ·
                      <span className="font-extrabold text-ink">
                        {money(close.expectedCash + close.expectedCard, currency)}
                      </span>
                      <Badge tone={Math.abs(diff) < 0.5 ? "matcha" : "amber"}>
                        {Math.abs(diff) < 0.5 ? "Cuadró" : `${diff > 0 ? "+" : "−"}${money(Math.abs(diff), currency)}`}
                      </Badge>
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-3 text-sm leading-6 text-muted">
              Aún no hay cortes. Al terminar el día, regístralo en Corte de caja.
            </p>
          )}
        </Card>

        {state.flags.resenasGoogle ? (
          <Card className="bg-ink text-paper">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-matcha-light">
                Reseñas de Google
              </p>
              {state.settings.googleRating !== null ? (
                <span className="flex items-center gap-1 text-sm font-extrabold">
                  <Icons.star className="h-4 w-4 text-matcha-light" />
                  {state.settings.googleRating.toFixed(1)}
                </span>
              ) : null}
            </div>
            <p className="mt-3 text-sm leading-6 text-paper/75">
              {state.settings.googleReviewUrl
                ? state.settings.googleReviewsCount
                  ? `${state.settings.googleReviewsCount.toLocaleString("es-MX")} reseñas registradas.`
                  : "Pide reseñas en barra con el enlace de tu negocio."
                : "Pega el enlace de reseñas de tu negocio en Ajustes y se generará el QR para imprimir en barra."}
            </p>
            {/* El QR vive aquí: Clientes está oculto por ahora y era el único lugar. */}
            {state.settings.googleReviewUrl ? (
              <div className="mt-4 flex items-center gap-4">
                <div className="shrink-0 rounded-xl bg-white p-2">
                  <QrCode
                    value={state.settings.googleReviewUrl}
                    className="h-24 w-24"
                    alt="Código QR para dejar una reseña en Google"
                  />
                </div>
                <div className="space-y-2">
                  <p className="text-xs leading-5 text-paper/70">
                    Imprímelo y ponlo en barra: al escanearlo, el cliente llega directo a dejar su reseña.
                  </p>
                  <a
                    href={state.settings.googleReviewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="focus-ring inline-block rounded-full border border-paper/25 px-4 py-2 text-xs font-extrabold text-paper hover:border-matcha-light"
                  >
                    Abrir página de reseñas
                  </a>
                  {SHOW_LEALTAD_UI ? (
                    <Link
                      href="/clientes"
                      className="focus-ring ml-2 inline-block text-xs font-extrabold text-matcha-light hover:underline"
                    >
                      Ver en Tarjeta de sellos
                    </Link>
                  ) : null}
                </div>
              </div>
            ) : null}
          </Card>
        ) : (
          <Card className="flex flex-col justify-between bg-matcha-mist">
            <div>
              <p className="eyebrow">¿Dudas?</p>
              <h2 className="display mt-1 text-xl text-ink">Manual del sistema</h2>
              <p className="mt-2 text-xs leading-5 text-muted">
                Cómo se usa cada pantalla, paso a paso. Ahora vive en Ajustes.
              </p>
            </div>
            <div className="mt-4">
              <SmallLink href="/ajustes#manual">Abrir manual</SmallLink>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
