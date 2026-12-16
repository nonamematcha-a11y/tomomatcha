"use client";

import { useState } from "react";
import { closeCash, reopenCash } from "@/lib/actions";
import { useDerived, useStore } from "@/lib/store";
import { money, shortDate, time, weekday } from "@/lib/format";
import { PAYMENT_META, cardPart, cashPart } from "@/lib/types";
import {
  Badge,
  Button,
  Card,
  ConfirmButton,
  Field,
  Input,
  PageHeader,
  Stat,
  cx,
  numericText,
} from "@/components/ui";

import { ClosingCurtain } from "@/components/shift-animations";
import { CashExpenses } from "@/components/cash-expenses";

export function CashCloseModule() {
  const { state, tz, currency, submit, busy } = useStore();
  const { todayOrders, todaySales, cashClosedToday, todayClose } = useDerived();

  const [counted, setCounted] = useState("");
  const [notes, setNotes] = useState("");
  // Resumen para la cortina de cierre; null = no se muestra.
  const [curtain, setCurtain] = useState<string[] | null>(null);

  // El empleado hace el corte del día; reabrir y ver cortes anteriores es de
  // administración.
  const isAdmin = state.role === "admin";

  // El punto de venta solo cobra en efectivo o con tarjeta (la terminal de
  // Mercado Pago es tarjeta). Tickets viejos marcados «Mercado Pago» se suman
  // a tarjeta para que el corte cuadre con lo que se ve en la caja.
  // Un ticket con pago dividido suma su parte a cada método y cuenta en los dos.
  const byMethod = { efectivo: { total: 0, count: 0 }, tarjeta: { total: 0, count: 0 } };
  for (const o of todayOrders) {
    const cash = cashPart(o);
    const card = cardPart(o);
    if (cash > 0 || o.payment === "efectivo") {
      byMethod.efectivo.total += cash;
      byMethod.efectivo.count += 1;
    }
    if (card > 0 || (o.payment !== "efectivo" && o.payment !== "mixto")) {
      byMethod.tarjeta.total += card;
      byMethod.tarjeta.count += 1;
    }
  }
  byMethod.efectivo.total = Math.round(byMethod.efectivo.total * 100) / 100;
  byMethod.tarjeta.total = Math.round(byMethod.tarjeta.total * 100) / 100;
  const cashSales = byMethod.efectivo.total;
  const totalDay = todaySales;

  // El fondo del día es el del primer turno: en los relevos el efectivo solo
  // cambia de manos. En el cajón debe haber fondo + ventas en efectivo; el
  // corte guarda solo lo de ventas (lo contado menos el fondo), igual que el
  // cierre desde la pantalla de turno.
  const fondo = state.todayShifts[0]?.openingFloat ?? 0;
  // Lo que salió del cajón para pagar algo ya no está: se resta.
  const expenses = Math.round(state.todayExpenses.reduce((s, e) => s + e.amount, 0) * 100) / 100;
  const expectedCash = Math.round((fondo + cashSales - expenses) * 100) / 100;

  // La propina va dentro del efectivo esperado, porque físicamente está en el
  // cajón. Se muestra aparte para saber qué parte de lo contado se reparte.
  const tipsTotal = todayOrders.reduce((sum, o) => sum + o.tip, 0);
  // En un pago dividido la propina se reparte en proporción, como en la base.
  const tipsCash = todayOrders.reduce(
    (sum, o) =>
      sum +
      (o.payment === "efectivo"
        ? o.tip
        : o.payment === "mixto" && o.total > 0
          ? Math.round(((o.tip * cashPart(o)) / o.total) * 100) / 100
          : 0),
    0,
  );

  const breakdown = [
    { id: "efectivo", label: PAYMENT_META.efectivo.label, short: PAYMENT_META.efectivo.short, ...byMethod.efectivo, barClass: "bg-matcha-deep" },
    { id: "tarjeta", label: PAYMENT_META.tarjeta.label, short: PAYMENT_META.tarjeta.short, ...byMethod.tarjeta, barClass: "bg-ink" },
  ];

  const parsed = counted.trim() === "" ? null : Number(counted);
  const valid = parsed !== null && Number.isFinite(parsed) && parsed >= 0;
  const difference = valid
    ? Math.round((parsed - expectedCash) * 100) / 100
    : 0;

  const diffLabel = (value: number): string => {
    if (value === 0) return "Exacto ✓";
    return value > 0
      ? `+${money(value, currency)}`
      : `−${money(Math.abs(value), currency)}`;
  };

  const handleConfirm = async () => {
    if (!valid || parsed === null) return;
    const saved = await submit(
      () =>
        closeCash(
          Math.max(Math.round((parsed - fondo) * 100) / 100, 0),
          [notes.trim(), parsed < fondo ? "En el cajón había menos que el fondo de apertura." : ""]
            .filter(Boolean)
            .join(" ") || undefined,
        ),
      {
        title: "Corte registrado",
        detail:
          difference === 0
            ? "La caja cuadró exacta."
            : difference > 0
              ? `Sobraron ${money(difference, currency)} en el cajón.`
              : `Faltaron ${money(Math.abs(difference), currency)} en el cajón.`,
      },
    );
    if (saved !== null) {
      setCurtain([
        `${money(totalDay, currency)} vendidos`,
        `${todayOrders.length} ticket${todayOrders.length === 1 ? "" : "s"}`,
        difference === 0 ? "Caja cuadrada ✓" : `Diferencia ${diffLabel(difference)}`,
      ]);
      setCounted("");
      setNotes("");
    }
  };

  const history = [...state.cashCloses]
    .sort((a, b) => b.dateKey.localeCompare(a.dateKey))
    .slice(0, 12);

  const curtainView = curtain ? (
    <ClosingCurtain
      name={state.me.fullName}
      tz={tz}
      chips={curtain}
      onDone={() => setCurtain(null)}
    />
  ) : null;

  return (
    <div className="space-y-6">
      {curtainView}
      <PageHeader
        eyebrow="Cierre del día · conciliación"
        title="Corte de caja"
        desc="Separa lo cobrado en efectivo y con tarjeta, y compara el efectivo del cajón contra lo esperado. Después del corte no se pueden registrar más ventas del día."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Venta total del día"
          value={money(totalDay, currency)}
          hint={
            tipsTotal > 0
              ? `Incluye ${money(tipsTotal, currency)} de propina`
              : `${todayOrders.length} ticket${todayOrders.length === 1 ? "" : "s"}`
          }
          tone="matcha"
        />
        <Stat
          label="Ventas en efectivo"
          value={money(cashSales, currency)}
          hint={`${byMethod.efectivo.count} ticket${byMethod.efectivo.count === 1 ? "" : "s"}`}
        />
        <Stat
          label="Ventas con tarjeta"
          value={money(byMethod.tarjeta.total, currency)}
          hint={`${byMethod.tarjeta.count} ticket${byMethod.tarjeta.count === 1 ? "" : "s"}`}
        />
        <Stat
          label="Efectivo esperado en caja"
          value={money(expectedCash, currency)}
          hint={fondo > 0 ? `Fondo ${money(fondo, currency)} + ventas en efectivo` : "Sin fondo de apertura registrado"}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
        {/* ----------------------------- Cierre de hoy ----------------------------- */}
        <Card>
          <p className="eyebrow">Cierre de hoy</p>

          {cashClosedToday && todayClose ? (
            <>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <h2 className="display text-xl text-ink">La caja ya está cerrada</h2>
                <Badge tone="ink">Turno cerrado</Badge>
              </div>
              <p className="mt-1 text-xs text-muted">
                Cerró {todayClose.closedBy} a las {time(todayClose.closedAt, tz)}
              </p>

              <dl className="mt-4 divide-y divide-line">
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="text-sm font-bold text-ink">Efectivo de ventas esperado</dt>
                  <dd className="display text-lg text-ink">
                    {money(todayClose.expectedCash, currency)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="text-sm font-bold text-ink">Efectivo de ventas contado</dt>
                  <dd className="display text-lg text-ink">
                    {money(todayClose.countedCash, currency)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="text-sm font-bold text-ink">Tarjeta</dt>
                  <dd className="display text-lg text-ink">
                    {money(todayClose.expectedCard, currency)}
                  </dd>
                </div>
                {todayClose.expenses > 0 ? (
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-sm font-bold text-ink">Gastos en efectivo</dt>
                    <dd className="display text-lg text-danger">
                      −{money(todayClose.expenses, currency)}
                    </dd>
                  </div>
                ) : null}
                {todayClose.tipsTotal > 0 ? (
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-sm font-bold text-ink">
                      Propina del día
                    </dt>
                    <dd className="text-right">
                      <span className="display text-lg text-ink">
                        {money(todayClose.tipsTotal, currency)}
                      </span>
                      <span className="ml-2 text-xs text-muted">
                        {money(todayClose.tipsCash, currency)} en efectivo
                      </span>
                    </dd>
                  </div>
                ) : null}
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="text-sm font-bold text-ink">Diferencia</dt>
                  <dd>
                    <Badge tone={todayClose.difference === 0 ? "matcha" : "amber"}>
                      {diffLabel(todayClose.difference)}
                    </Badge>
                  </dd>
                </div>
              </dl>

              {todayClose.notes ? (
                <p className="mt-3 rounded-xl2 bg-cream px-4 py-3 text-xs italic leading-5 text-muted">
                  «{todayClose.notes}»
                </p>
              ) : null}

              {isAdmin ? (
              <div className="mt-5 border-t border-line pt-4">
                <ConfirmButton
                  label="Reabrir turno"
                  confirmLabel="Sí, reabrir"
                  question="Se eliminará el corte de hoy."
                  variant="ghost"
                  size="md"
                  disabled={busy}
                  onConfirm={() =>
                    void submit(() => reopenCash(), {
                      title: "Turno reabierto",
                      detail: "El punto de venta puede volver a cobrar.",
                    })
                  }
                />
                <p className="mt-2 text-xs leading-5 text-muted">
                  Al reabrir se elimina el registro del corte y el punto de venta
                  vuelve a cobrar. Al terminar, se debe hacer el corte de nuevo.
                </p>
              </div>
              ) : (
                <p className="mt-5 border-t border-line pt-4 text-xs leading-5 text-muted">
                  Para corregir algo después del corte, solicita a un
                  administrador que lo reabra.
                </p>
              )}
            </>
          ) : (
            <>
              <h2 className="display mt-2 text-xl text-ink">
                Conciliación de efectivo
              </h2>

              <dl className="mt-4 divide-y divide-line">
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="text-sm text-ink">Fondo de apertura</dt>
                  <dd className="text-sm font-bold text-ink">{money(fondo, currency)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="text-sm text-ink">Ventas en efectivo</dt>
                  <dd className="text-sm font-bold text-ink">{money(cashSales, currency)}</dd>
                </div>
                {tipsCash > 0 ? (
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-sm text-ink">Propina en efectivo</dt>
                    <dd className="text-xs text-muted">
                      {money(tipsCash, currency)} incluidos en las ventas
                    </dd>
                  </div>
                ) : null}
                {expenses > 0 ? (
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-sm text-ink">Gastos en efectivo</dt>
                    <dd className="text-sm font-bold text-danger">−{money(expenses, currency)}</dd>
                  </div>
                ) : null}
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="text-sm font-bold text-ink">Efectivo esperado en caja</dt>
                  <dd className="display text-lg text-ink">{money(expectedCash, currency)}</dd>
                </div>
              </dl>

              <div className="mt-4">
                <CashExpenses closed={cashClosedToday} compact />
              </div>

              <div className="mt-4">
                <Field label="Efectivo contado en caja (incluye el fondo)">
                  <Input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={counted}
                    onChange={(e) => {
                      const text = numericText(e.target.value);
                      if (text !== null) setCounted(text);
                    }}
                    aria-label="Efectivo contado"
                    placeholder="0"
                    className="py-3 text-lg"
                  />
                </Field>
              </div>

              <div className="mt-3 min-h-[1.5rem]">
                {!valid ? (
                  <p className="text-sm text-muted">
                    Captura el efectivo contado en la caja.
                  </p>
                ) : difference === 0 ? (
                  <p className="text-sm font-bold text-matcha-deep">
                    El efectivo coincide ✓
                  </p>
                ) : difference > 0 ? (
                  <p className="text-sm font-bold text-amber">
                    Sobrante de {money(difference, currency)}
                  </p>
                ) : (
                  <p className="text-sm font-bold text-amber">
                    Faltante de {money(Math.abs(difference), currency)}
                  </p>
                )}
              </div>

              <Input
                type="text"
                value={notes}
                maxLength={400}
                onChange={(e) => setNotes(e.target.value)}
                aria-label="Notas del corte (opcional)"
                placeholder="Notas del corte (opcional)"
                className="mt-3"
              />

              <Button
                variant="matcha"
                size="lg"
                className="mt-4 w-full"
                disabled={!valid || busy}
                onClick={() => void handleConfirm()}
              >
                {busy ? "Guardando…" : "Confirmar corte del día"}
              </Button>
              <p className="mt-2.5 text-xs leading-5 text-muted">
                Después del corte no se pueden registrar más ventas del día. Solo un
                administrador puede reabrirlo.
              </p>
            </>
          )}
        </Card>

        {/* --------------------------- Desglose por método -------------------------- */}
        <Card>
          <p className="eyebrow">Desglose por método</p>
          <h2 className="display mt-2 text-xl text-ink">
            Ventas del día por forma de pago
          </h2>

          <div className="mt-4 space-y-3.5">
            {breakdown.map((seg) => (
              <div key={seg.id} className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={cx("h-2.5 w-2.5 shrink-0 rounded-full", seg.barClass)}
                    aria-hidden
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-ink">
                      {seg.label}
                    </p>
                    <p className="text-xs text-muted">
                      {seg.count} ticket{seg.count === 1 ? "" : "s"}
                    </p>
                  </div>
                </div>
                <p className="display shrink-0 text-lg text-ink">
                  {money(seg.total, currency)}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-5 border-t border-line pt-4">
            <div
              className="flex h-3 overflow-hidden rounded-full bg-cream"
              role="img"
              aria-label="Distribución de la venta de hoy por método de pago"
            >
              {totalDay > 0
                ? breakdown
                    .filter((seg) => seg.total > 0)
                    .map((seg) => (
                      <div
                        key={seg.id}
                        className={cx("h-full min-w-[6px]", seg.barClass)}
                        style={{ width: `${(seg.total / totalDay) * 100}%` }}
                      />
                    ))
                : null}
            </div>
            <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1">
              {breakdown.map((seg) => (
                <span
                  key={seg.id}
                  className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.08em] text-muted"
                >
                  <span
                    className={cx("h-2 w-2 rounded-full", seg.barClass)}
                    aria-hidden
                  />
                  {seg.short}
                </span>
              ))}
            </div>
            {totalDay === 0 ? (
              <p className="mt-3 text-xs text-muted">
                No hay ventas registradas en el día.
              </p>
            ) : (
              <p className="mt-3 text-xs leading-5 text-muted">
                Solo el efectivo se concilia contra la caja; las ventas con tarjeta
                se comparan con el reporte de la terminal.
              </p>
            )}
          </div>
        </Card>
      </div>

      {/* ------------------------------ Historial ------------------------------ */}
      {isAdmin ? (
      <div>
        <h2 className="eyebrow">Cortes anteriores</h2>
        {history.length ? (
          <div className="mt-3 space-y-2.5">
            {history.map((close) => (
              <div key={close.id} className="card px-4 py-3.5">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold capitalize text-ink">
                      {weekday(close.closedAt, tz)} ·{" "}
                      {shortDate(close.closedAt, tz)}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {close.orders} ticket{close.orders === 1 ? "" : "s"} · cerró{" "}
                      {close.closedBy}
                      {close.tipsTotal > 0
                        ? ` · ${money(close.tipsTotal, currency)} de propina`
                        : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <p className="text-xs text-muted">
                      Esperado{" "}
                      <span className="font-extrabold text-ink">
                        {money(close.expectedCash, currency)}
                      </span>{" "}
                      · Contado{" "}
                      <span className="font-extrabold text-ink">
                        {money(close.countedCash, currency)}
                      </span>
                    </p>
                    <Badge tone={close.difference === 0 ? "matcha" : "amber"}>
                      {diffLabel(close.difference)}
                    </Badge>
                  </div>
                </div>
                {close.notes ? (
                  <p className="mt-2 text-xs italic text-muted">«{close.notes}»</p>
                ) : null}
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-sm text-muted">
            Aún no hay cortes registrados.
          </p>
        )}
      </div>
      ) : null}
    </div>
  );
}
