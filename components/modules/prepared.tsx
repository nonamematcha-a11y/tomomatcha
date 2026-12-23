"use client";

/* ============================================================================
 * Productos preparados · la cuenta regresiva de lo que sale de cocina
 * ----------------------------------------------------------------------------
 * Rediseño del 30/11 (pedido de Alejandro y Valeria). Lo que más se usa, y lo
 * que se pidió conservar, es «Faltan N días»: ahora es lo primero que se ve de
 * cada lote, en grande y con color de semáforo (verde, naranja, rojo).
 *
 *   · Arriba, una sola franja roja con lo que hay que revisar hoy.
 *   · Los lotes van como tarjetas de anaquel, del que vence primero al último,
 *     con una barra que se va vaciando entre el día que se hizo y el que
 *     caduca.
 *   · Registrar un lote son tres preguntas: qué preparaste, cuánto salió y
 *     cuánto dura (con atajos de 1, 3, 5, 7 y 15 días). Fecha de elaboración,
 *     insumos y notas quedan en «Más opciones».
 * ========================================================================== */

import { useState } from "react";
import {
  acknowledgePreparedItem,
  discardPreparedItem,
  savePreparedItem,
  type PreparedItemInput,
} from "@/lib/actions";
import { useStore } from "@/lib/store";
import { shortDate, unitLabel, weekday } from "@/lib/format";
import {
  daysUntil,
  expiryLevel,
  type ExpiryLevel,
  type PreparedItem,
  type Unit,
} from "@/lib/types";
import {
  AccessGate,
  Button,
  ConfirmButton,
  EmptyState,
  Input,
  Modal,
  PageHeader,
  QtyField,
  Select,
  Textarea,
  Toggle,
  cx,
} from "@/components/ui";

type Filter = "todos" | "pronto" | "bien";

/** Cuenta regresiva en palabras: 5 días → 4 → … → hoy → caducado. */
function countdownLabel(days: number): string {
  if (days < 0) return `Caducó hace ${Math.abs(days)} día${Math.abs(days) === 1 ? "" : "s"}`;
  if (days === 0) return "Caduca hoy";
  if (days === 1) return "Caduca mañana";
  return `Faltan ${days} días`;
}

/** Colores del semáforo por nivel. */
const LEVEL: Record<ExpiryLevel, { ring: string; text: string; bar: string; label: string; card: string }> = {
  ok: { ring: "bg-matcha-mist", text: "text-matcha-deep", bar: "bg-matcha", label: "En buen estado", card: "border-line" },
  pronto: { ring: "bg-amber/10", text: "text-amber", bar: "bg-amber", label: "Pronto", card: "border-amber/40" },
  critico: { ring: "bg-danger/10", text: "text-danger", bar: "bg-danger", label: "Por vencer", card: "border-danger/50" },
  caducado: { ring: "bg-danger", text: "text-white", bar: "bg-danger", label: "Caducado", card: "border-danger" },
};

function addDays(key: string, n: number): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, (m ?? 1) - 1, (d ?? 1) + n)).toISOString().slice(0, 10);
}

const DURATIONS = [1, 3, 5, 7, 15];

function emptyForm(todayKey: string): PreparedItemInput {
  return {
    name: "",
    qty: 1,
    unit: "pza",
    producedOn: todayKey,
    expiresOn: addDays(todayKey, 5),
    notes: "",
    inputs: [],
    outputIngredientId: null,
  };
}

export function PreparedModule() {
  const { state, submit, busy } = useStore();
  const [filter, setFilter] = useState<Filter>("todos");
  const [form, setForm] = useState<PreparedItemInput | null>(null);

  if (state.role === "empleado") return <AccessGate module="Productos preparados" />;

  const today = state.todayKey;
  const items = state.preparedItems
    .map((item) => {
      const days = daysUntil(item.expiresOn, today);
      return { item, days, level: expiryLevel(days) };
    })
    .sort((a, b) => a.days - b.days);

  const urgent = (l: ExpiryLevel) => l === "critico" || l === "caducado";
  const needsAttention = items.filter((e) => urgent(e.level) && !e.item.acknowledgedAt);
  const soon = items.filter((e) => e.level !== "ok").length;

  const visible = items.filter((e) =>
    filter === "pronto" ? e.level !== "ok" : filter === "bien" ? e.level === "ok" : true,
  );

  /*
   * Una mermelada se hace casi siempre con lo mismo: al escribir el nombre de
   * un lote que ya existió, se proponen los insumos que usó la última vez.
   */
  const suggestInputs = (name: string) => {
    const key = name.trim().toLowerCase();
    if (!key) return null;
    const last = state.preparedItems.find((p) => p.name.trim().toLowerCase() === key && p.inputs.length);
    return last
      ? last.inputs
          .filter((i) => state.ingredients.some((g) => g.id === i.ingredientId))
          .map((i) => ({ ingredientId: i.ingredientId, qty: i.qty }))
      : null;
  };

  const editItem = (item: PreparedItem) =>
    setForm({
      id: item.id,
      name: item.name,
      qty: item.qty,
      unit: item.unit,
      producedOn: item.producedOn,
      expiresOn: item.expiresOn,
      notes: item.notes,
      outputIngredientId: item.outputIngredientId,
    });

  const ack = (item: PreparedItem) =>
    void submit(() => acknowledgePreparedItem(item.id), { title: "Listo, revisado", detail: item.name });
  const discard = (item: PreparedItem) =>
    void submit(() => discardPreparedItem(item.id), { title: "Lote desechado", detail: item.name });

  const chips: [Filter, string, number][] = [
    ["todos", "Todos", items.length],
    ["pronto", "Por vencer", soon],
    ["bien", "En buen estado", items.length - soon],
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Cocina"
        title="Preparados"
        desc="Lotes que se hacen en el local (masa, jarabes, mermeladas). Descuentan lo que se usó y suman lo que salió a un insumo, que después gastan los productos."
        actions={
          <Button variant="matcha" onClick={() => setForm(emptyForm(today))}>
            + Nuevo lote
          </Button>
        }
      />

      {/* ------------------------- Lo que hay que revisar ------------------------- */}
      {needsAttention.length ? (
        <section className="rounded-[24px] border-2 border-danger/40 bg-danger/5 p-4 sm:p-5">
          <p className="flex items-center gap-2 text-base font-extrabold text-danger">
            <span aria-hidden>⚠</span>
            Revisa {needsAttention.length === 1 ? "este lote" : `estos ${needsAttention.length} lotes`}
          </p>
          <ul className="mt-3 space-y-2">
            {needsAttention.map(({ item, days }) => (
              <li key={item.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-white px-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-extrabold text-ink">{item.name}</span>
                  <span className="text-xs font-bold text-danger">{countdownLabel(days)}</span>
                </span>
                <Button variant="ghost" size="sm" disabled={busy} onClick={() => ack(item)}>
                  ✓ Ya lo revisé
                </Button>
                <ConfirmButton label="Desechar" confirmLabel="Sí, desechar" disabled={busy} onConfirm={() => discard(item)} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {!items.length ? (
        <EmptyState
          emoji="🫙"
          title="Todavía no hay preparados"
          desc="Registra cada lote que salga de cocina y el sistema te dirá cuántos días le quedan."
          action={
            <Button variant="matcha" onClick={() => setForm(emptyForm(today))}>
              Registrar el primero
            </Button>
          }
        />
      ) : (
        <>
          {/* Resumen en una línea y filtros. */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink">
              <strong>{items.length}</strong> lote{items.length === 1 ? "" : "s"} en cocina
              {soon ? (
                <>
                  {" "}· <strong className="text-amber">{soon} por vencer</strong>
                </>
              ) : (
                " · todo en buen estado"
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              {chips.map(([id, label, n]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={filter === id}
                  onClick={() => setFilter(id)}
                  className={cx(
                    "focus-ring rounded-full px-4 py-2 text-xs font-extrabold transition",
                    filter === id ? "bg-ink text-paper" : "border border-line bg-white text-ink hover:border-matcha",
                  )}
                >
                  {label} · {n}
                </button>
              ))}
            </div>
          </div>

          {visible.length ? (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {visible.map(({ item, days, level }) => (
                <LotCard
                  key={item.id}
                  item={item}
                  days={days}
                  level={level}
                  onEdit={() => editItem(item)}
                  onAck={() => ack(item)}
                  onDiscard={() => discard(item)}
                />
              ))}
            </div>
          ) : (
            <p className="rounded-2xl border border-dashed border-line px-4 py-10 text-center text-sm text-muted">
              Ningún lote en este filtro.
            </p>
          )}
        </>
      )}

      <LotForm form={form} setForm={setForm} suggestInputs={suggestInputs} />
    </div>
  );
}

/* --------------------------------- Tarjeta ----------------------------------- */

function LotCard({
  item,
  days,
  level,
  onEdit,
  onAck,
  onDiscard,
}: {
  item: PreparedItem;
  days: number;
  level: ExpiryLevel;
  onEdit: () => void;
  onAck: () => void;
  onDiscard: () => void;
}) {
  const { busy, state } = useStore();
  const meta = LEVEL[level];
  const outputName = item.outputIngredientId
    ? state.ingredients.find((i) => i.id === item.outputIngredientId)?.name ?? null
    : null;
  const isUrgent = level === "critico" || level === "caducado";
  const life = Math.max(daysUntil(item.expiresOn, item.producedOn), 1);
  const left = Math.min(Math.max(days, 0), life) / life;

  // Lo grande de la tarjeta: el número de días, o la palabra cuando ya no hay número.
  const big = days < 0 ? "✕" : days === 0 ? "Hoy" : days === 1 ? "1" : String(days);
  const small = days < 0 ? "caducó" : days === 0 ? "caduca" : days === 1 ? "día" : "días";

  return (
    <article className={cx("card flex flex-col gap-4 border-2 p-4", meta.card)}>
      <div className="flex items-start gap-4">
        <div
          className={cx(
            "flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-2xl",
            meta.ring,
          )}
          aria-hidden
        >
          <span className={cx("display text-3xl leading-none tabular-nums", meta.text)}>{big}</span>
          <span className={cx("mt-1 text-[11px] font-extrabold uppercase tracking-wide", meta.text)}>{small}</span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-extrabold text-ink">{item.name}</p>
          <p className={cx("mt-0.5 text-sm font-bold", level === "caducado" ? "text-danger" : meta.text)}>
            {countdownLabel(days)}
          </p>
          <p className="mt-1 text-xs text-muted">
            {unitLabel(item.qty, item.unit)} · caduca el {weekday(`${item.expiresOn}T12:00:00`)}{" "}
            {shortDate(`${item.expiresOn}T12:00:00`)}
          </p>
        </div>
      </div>

      {/* La vida del lote: se vacía del día que se hizo al que caduca. */}
      <div>
        <div className="h-2 overflow-hidden rounded-full bg-cream">
          <div className={cx("h-full rounded-full", meta.bar)} style={{ width: `${left * 100}%` }} />
        </div>
        <p className="mt-1.5 flex justify-between text-[11px] text-muted">
          <span>Hecho {shortDate(`${item.producedOn}T12:00:00`)}</span>
          <span>Caduca {shortDate(`${item.expiresOn}T12:00:00`)}</span>
        </p>
      </div>

      {item.inputs.length || item.notes || outputName ? (
        <div className="space-y-0.5 text-xs text-muted">
          {item.inputs.length ? (
            <p>Usó {item.inputs.map((i) => `${unitLabel(i.qty, i.unit)} de ${i.name}`).join(", ")}</p>
          ) : null}
          {outputName ? <p>Se sumó a {outputName} en Inventario</p> : null}
          {item.notes ? <p className="italic">«{item.notes}»</p> : null}
        </div>
      ) : null}

      <div className="mt-auto flex flex-wrap gap-2 border-t border-line pt-3">
        {isUrgent && !item.acknowledgedAt ? (
          <Button variant="matcha" size="sm" disabled={busy} onClick={onAck}>
            ✓ Ya lo revisé
          </Button>
        ) : isUrgent ? (
          <span className="self-center text-xs font-bold text-muted">Revisado ✓</span>
        ) : null}
        <Button variant="ghost" size="sm" disabled={busy} onClick={onEdit}>
          Editar
        </Button>
        <span className="ml-auto">
          <ConfirmButton label="Desechar" confirmLabel="Sí, desechar" disabled={busy} onConfirm={onDiscard} />
        </span>
      </div>
    </article>
  );
}

/* ------------------------------ Alta y edición ------------------------------ */

function LotForm({
  form,
  setForm,
  suggestInputs,
}: {
  form: PreparedItemInput | null;
  setForm: (f: PreparedItemInput | null) => void;
  suggestInputs: (name: string) => { ingredientId: string; qty: number }[] | null;
}) {
  const { state, submit, busy } = useStore();
  const [more, setMore] = useState(false);

  // Si este lote ya se hizo antes y se sumó a un insumo, se propone el mismo.
  const suggestOutput = (name: string) => {
    const key = name.trim().toLowerCase();
    if (!key) return null;
    const last = state.preparedItems.find(
      (p) => p.name.trim().toLowerCase() === key && p.outputIngredientId,
    );
    return last ? state.ingredients.find((i) => i.id === last.outputIngredientId) ?? null : null;
  };
  const [customDate, setCustomDate] = useState(false);
  const today = state.todayKey;

  const close = () => {
    setForm(null);
    setMore(false);
    setCustomDate(false);
  };

  const submitForm = async () => {
    if (!form) return;
    const payload = { ...form, inputs: (form.inputs ?? []).filter((i) => i.ingredientId && i.qty > 0) };
    const saved = await submit(() => savePreparedItem(payload), {
      title: form.id ? "Lote actualizado" : "Lote registrado",
      detail: `${form.name} · ${countdownLabel(daysUntil(form.expiresOn, today))}`,
    });
    if (saved) close();
  };

  const duration = form ? daysUntil(form.expiresOn, form.producedOn) : 0;
  const units: { id: Unit; label: string }[] = [
    { id: "pza", label: "Piezas" },
    { id: "g", label: "Gramos" },
    { id: "ml", label: "Mililitros" },
  ];

  return (
    <Modal open={!!form} onClose={close} title={form?.id ? "Editar lote" : "Nuevo lote"}>
      {form ? (
        <div className="space-y-5">
          <label className="block">
            <span className="text-sm font-extrabold text-ink">¿Qué preparaste?</span>
            <Input
              autoFocus
              value={form.name}
              maxLength={120}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              onBlur={() => {
                if (form.id) return;
                const next = { ...form };
                if (!form.inputs?.length) {
                  const suggested = suggestInputs(form.name);
                  if (suggested?.length) next.inputs = suggested;
                }
                if (!form.outputIngredientId) {
                  const output = suggestOutput(form.name);
                  if (output) {
                    next.outputIngredientId = output.id;
                    next.unit = output.unit;
                  }
                }
                setForm(next);
              }}
              placeholder="Ej. Mermelada de fresa"
              className="mt-2 text-base"
            />
          </label>

          {!form.id && state.flags.inventario ? (
            <OutputPicker
              value={form.outputIngredientId ?? null}
              onChange={(id) => {
                const ing = id ? state.ingredients.find((i) => i.id === id) : null;
                setForm({
                  ...form,
                  outputIngredientId: id,
                  unit: ing ? ing.unit : form.unit,
                  name: form.name.trim() || !ing ? form.name : ing.name,
                  // Vida útil del insumo (`…0026`): la caducidad se llena sola.
                  expiresOn: ing?.shelfDays ? addDays(form.producedOn, ing.shelfDays) : form.expiresOn,
                });
              }}
            />
          ) : null}

          <div>
            <p className="text-sm font-extrabold text-ink">¿Cuánto salió?</p>
            {form.id && form.outputIngredientId ? (
              <p className="mt-0.5 text-[11px] leading-4 text-muted">
                Este lote ya se sumó al inventario. Si cambias la cantidad aquí, corrige
                la existencia con Contar en Inventario.
              </p>
            ) : null}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <QtyField
                label="Cantidad"
                value={form.qty ? String(form.qty) : ""}
                unit={form.unit}
                onChange={(t) => setForm({ ...form, qty: t === "" ? 0 : Number(t) })}
              />
              <div role="group" aria-label="Unidad" className="flex gap-1 rounded-full border border-line bg-white p-1">
                {units.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    aria-pressed={form.unit === u.id}
                    disabled={!form.id && !!form.outputIngredientId && form.unit !== u.id}
                    onClick={() => setForm({ ...form, unit: u.id })}
                    className={cx(
                      "focus-ring rounded-full px-3 py-1.5 text-xs font-extrabold transition",
                      form.unit === u.id ? "bg-ink text-paper" : "text-muted hover:text-ink",
                      "disabled:cursor-not-allowed disabled:opacity-40",
                    )}
                  >
                    {u.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <p className="text-sm font-extrabold text-ink">¿Cuánto dura?</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {DURATIONS.map((d) => {
                const on = !customDate && duration === d;
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      setCustomDate(false);
                      setForm({ ...form, expiresOn: addDays(form.producedOn, d) });
                    }}
                    className={cx(
                      "focus-ring min-w-[4.5rem] rounded-2xl border px-3 py-2.5 text-sm font-extrabold transition",
                      on ? "border-matcha-deep bg-matcha-mist text-ink ring-2 ring-matcha/30" : "border-line bg-white text-ink hover:border-matcha",
                    )}
                  >
                    {d} día{d === 1 ? "" : "s"}
                  </button>
                );
              })}
              <button
                type="button"
                aria-pressed={customDate || !DURATIONS.includes(duration)}
                onClick={() => setCustomDate(true)}
                className={cx(
                  "focus-ring rounded-2xl border px-3 py-2.5 text-sm font-extrabold transition",
                  customDate || !DURATIONS.includes(duration)
                    ? "border-matcha-deep bg-matcha-mist text-ink"
                    : "border-line bg-white text-ink hover:border-matcha",
                )}
              >
                📅 Otra fecha
              </button>
            </div>
            {customDate || !DURATIONS.includes(duration) ? (
              <Input
                type="date"
                aria-label="Fecha de caducidad"
                value={form.expiresOn}
                min={form.producedOn}
                onChange={(e) => setForm({ ...form, expiresOn: e.target.value })}
                className="mt-2 max-w-[14rem]"
              />
            ) : null}
            {form.expiresOn ? (
              <p className="mt-3 rounded-2xl bg-matcha-mist px-4 py-3 text-sm text-ink">
                Caduca el{" "}
                <strong>
                  {weekday(`${form.expiresOn}T12:00:00`)} {shortDate(`${form.expiresOn}T12:00:00`)}
                </strong>{" "}
                · <strong className="text-matcha-deep">{countdownLabel(daysUntil(form.expiresOn, today))}</strong>
              </p>
            ) : null}
          </div>

          <div className="rounded-2xl border border-line">
            <button
              type="button"
              aria-expanded={more}
              onClick={() => setMore((v) => !v)}
              className="focus-ring flex w-full items-center justify-between px-4 py-3 text-sm font-bold text-ink"
            >
              Más opciones
              <span className="text-xs font-semibold text-muted">
                {!form.id && form.inputs?.length ? `${form.inputs.length} insumo${form.inputs.length === 1 ? "" : "s"} · ` : ""}
                {more ? "−" : "+"}
              </span>
            </button>
            {more ? (
              <div className="space-y-4 border-t border-line px-4 py-4">
                <label className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-sm text-ink">¿Cuándo se hizo?</span>
                  <Input
                    type="date"
                    value={form.producedOn}
                    max={today}
                    onChange={(e) => {
                      const producedOn = e.target.value;
                      // Se conserva la duración elegida al mover el día en que se hizo.
                      setForm({ ...form, producedOn, expiresOn: producedOn ? addDays(producedOn, Math.max(duration, 0)) : form.expiresOn });
                    }}
                    className="max-w-[12rem]"
                  />
                </label>
                {!form.id && state.flags.inventario ? (
                  <InputsEditor value={form.inputs ?? []} onChange={(inputs) => setForm({ ...form, inputs })} />
                ) : null}
                <label className="block">
                  <span className="text-sm text-ink">Notas</span>
                  <Textarea
                    rows={2}
                    maxLength={400}
                    value={form.notes ?? ""}
                    placeholder="Dónde está guardado, de qué tanda es…"
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    className="mt-1"
                  />
                </label>
              </div>
            ) : null}
          </div>

          <div className="flex gap-2">
            <Button variant="ghost" className="flex-1" onClick={close}>
              Cancelar
            </Button>
            <Button
              variant="matcha"
              className="flex-1"
              disabled={busy || !form.name.trim() || !form.expiresOn}
              onClick={() => void submitForm()}
            >
              {form.id ? "Guardar cambios" : "Registrar lote"}
            </Button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}

/* --------------------------- Insumo que produce ----------------------------- */

/**
 * A qué insumo se suma lo que salió del lote, y cómo lo van a descontar los
 * productos (pedido de TOMO, 23/12): con el interruptor «Por piezas» se cuentan
 * las piezas que salieron (20 galletas → cada galleta vendida resta 1); sin él
 * se suma el peso o volumen (1000 g de masa → cada galleta resta los gramos
 * que diga su receta). El interruptor solo filtra la lista: piezas muestra
 * insumos en pza; peso, los que van en g o ml. Sólo se ofrecen insumos de
 * Producción y Repostería (mermeladas, jarabes, merengue, galletas): ligar un
 * lote a un vaso o a la leche sería un error de captura. Al elegir uno, el lote
 * toma su unidad para que no se sumen gramos a mililitros.
 */
function OutputPicker({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (id: string | null) => void;
}) {
  const { state } = useStore();
  const all = state.ingredients.filter((i) => i.kind === "produccion" || i.kind === "reposteria");
  const current = all.find((i) => i.id === value);
  const [byPieces, setByPieces] = useState(current ? current.unit === "pza" : false);
  const options = all
    .filter((i) => (byPieces ? i.unit === "pza" : i.unit !== "pza"))
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
  const chosen = options.find((i) => i.id === value);

  return (
    <div className="space-y-3">
    <div className="flex items-start justify-between gap-3 rounded-2xl border border-line bg-paper px-4 py-3">
      <span className="min-w-0">
        <span className="block text-sm font-extrabold text-ink">Por piezas</span>
        <span className="block text-[11px] leading-4 text-muted">
          {byPieces
            ? "Cuentas las piezas que salieron (20 galletas) y cada producto vendido resta 1 pieza."
            : "Apagado: se suma el peso o volumen (1000 g de masa) y cada producto resta los gramos de su receta."}
        </span>
      </span>
      <Toggle
        checked={byPieces}
        onChange={(v) => {
          setByPieces(v);
          // Lo elegido ya no está en la lista nueva: se suelta.
          if (current && (current.unit === "pza") !== v) onChange(null);
        }}
        label="Por piezas"
      />
    </div>
    <label className="block">
      <span className="text-sm font-extrabold text-ink">¿A qué insumo se suma?</span>
      <Select
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value || null)}
        className="mt-2"
      >
        <option value="">No se suma a ningún insumo</option>
        {options.map((ing) => (
          <option key={ing.id} value={ing.id}>
            {ing.name}
          </option>
        ))}
      </Select>
      <span className="mt-1 block text-[11px] leading-4 text-muted">
        {chosen
          ? `Lo que salió se suma a ${chosen.name} en Inventario, y cada venta que lo lleve en su receta lo descuenta.`
          : options.length
            ? "Elige uno para que lo que salió entre al inventario. Solo aparecen insumos de Producción y Repostería."
            : byPieces
              ? "No hay insumos de Producción o Repostería en piezas. Dalos de alta en Inventario para poder ligarlos."
              : "No hay insumos de Producción o Repostería en gramos o mililitros. Dalos de alta en Inventario para poder ligarlos."}
      </span>
    </label>
    </div>
  );
}

/* ----------------------------- Insumos del lote ------------------------------ */

type LotInput = NonNullable<PreparedItemInput["inputs"]>[number];

/**
 * Qué se gastó para hacer el lote. Al registrarlo, esas cantidades salen del
 * inventario con el motivo «preparado», igual que una venta: si la existencia
 * queda en negativo es aviso de que hay que contar, no se bloquea.
 */
function InputsEditor({
  value,
  onChange,
}: {
  value: LotInput[];
  onChange: (next: LotInput[]) => void;
}) {
  const { state } = useStore();
  const ingredients = [...state.ingredients].sort((a, b) =>
    a.name.localeCompare(b.name, "es"),
  );
  const unitOf = (id: string) => ingredients.find((i) => i.id === id)?.unit;

  return (
    <div className="rounded-xl2 border border-line bg-cream px-4 py-3">
      <p className="text-xs font-extrabold text-ink">Insumos que usaste</p>
      <p className="mt-0.5 text-[11px] leading-4 text-muted">
        Se descuentan del inventario al registrar el lote. Si ya hiciste este
        producto antes, se proponen los de la última vez.
      </p>
      <ul className="mt-2.5 space-y-2">
        {value.map((row, idx) => (
          <li key={idx} className="flex items-center gap-2">
            <Select
              aria-label="Insumo"
              value={row.ingredientId}
              onChange={(e) =>
                onChange(
                  value.map((r, i) =>
                    i === idx ? { ...r, ingredientId: e.target.value } : r,
                  ),
                )
              }
              className="min-w-0 flex-1"
            >
              <option value="">Elige un insumo…</option>
              {ingredients.map((ing) => (
                <option key={ing.id} value={ing.id}>
                  {ing.name}
                </option>
              ))}
            </Select>
            <QtyField
              label="Cantidad usada"
              value={row.qty ? String(row.qty) : ""}
              unit={unitOf(row.ingredientId) ?? undefined}
              onChange={(t) =>
                onChange(value.map((r, i) => (i === idx ? { ...r, qty: t === "" ? 0 : Number(t) } : r)))
              }
            />
            <button
              type="button"
              aria-label="Quitar insumo"
              onClick={() => onChange(value.filter((_, i) => i !== idx))}
              className="focus-ring grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted hover:bg-white hover:text-danger"
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <Button
        size="sm"
        variant="ghost"
        className="mt-2.5"
        disabled={!ingredients.length || value.length >= 20}
        onClick={() => onChange([...value, { ingredientId: "", qty: 0 }])}
      >
        + Agregar insumo
      </Button>
      {!ingredients.length ? (
        <p className="mt-2 text-[11px] text-muted">
          Primero registra insumos en Inventario.
        </p>
      ) : null}
    </div>
  );
}
