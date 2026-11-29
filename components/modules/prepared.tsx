"use client";

import { useState } from "react";
import {
  acknowledgePreparedItem,
  discardPreparedItem,
  savePreparedItem,
  type PreparedItemInput,
} from "@/lib/actions";
import { useStore } from "@/lib/store";
import { shortDate, unitLabel } from "@/lib/format";
import {
  EXPIRY_META,
  UNIT_LABELS,
  daysUntil,
  expiryLevel,
  type ExpiryLevel,
  type PreparedItem,
  type Unit,
} from "@/lib/types";
import {
  AccessGate,
  Badge,
  Button,
  Card,
  ConfirmButton,
  EmptyState,
  Field,
  Input,
  Modal,
  NumberInput,
  PageHeader,
  Select,
  Stat,
  Textarea,
  cx,
} from "@/components/ui";

type Filter = "todos" | "critico" | "bien";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "todos", label: "Todos" },
  { id: "critico", label: "Críticos" },
  { id: "bien", label: "En buen estado" },
];

/** Cuenta regresiva en palabras: 5 días → 4 → … → hoy → caducado. */
function countdownLabel(days: number): string {
  if (days < 0) return `Caducó hace ${Math.abs(days)} día${Math.abs(days) === 1 ? "" : "s"}`;
  if (days === 0) return "Caduca hoy";
  if (days === 1) return "Caduca mañana";
  return `Faltan ${days} días`;
}

function emptyForm(todayKey: string): PreparedItemInput {
  const inDays = (n: number) => {
    const [y, m, d] = todayKey.split("-").map(Number);
    const date = new Date(Date.UTC(y, (m ?? 1) - 1, (d ?? 1) + n));
    return date.toISOString().slice(0, 10);
  };
  return {
    name: "",
    qty: 1,
    unit: "pza",
    producedOn: todayKey,
    expiresOn: inDays(5),
    notes: "",
    inputs: [],
  };
}

export function PreparedModule() {
  const { state, submit, busy } = useStore();
  const [filter, setFilter] = useState<Filter>("todos");
  const [form, setForm] = useState<PreparedItemInput | null>(null);

  if (state.role === "empleado") return <AccessGate module="Productos preparados" />;

  const today = state.todayKey;
  const items = state.preparedItems.map((item) => {
    const days = daysUntil(item.expiresOn, today);
    return { item, days, level: expiryLevel(days) };
  });

  const needsAttention = items.filter(
    (e) =>
      (e.level === "critico" || e.level === "caducado") &&
      !e.item.acknowledgedAt,
  );
  const criticalCount = items.filter(
    (e) => e.level === "critico" || e.level === "caducado",
  ).length;

  const visible = items
    .filter((e) => {
      if (filter === "critico") {
        return e.level === "critico" || e.level === "caducado";
      }
      if (filter === "bien") {
        return e.level === "ok" || e.level === "pronto";
      }
      return true;
    })
    .sort((a, b) => a.days - b.days);

  const counts: Record<Filter, number> = {
    todos: items.length,
    critico: criticalCount,
    bien: items.length - criticalCount,
  };

  /*
   * Una mermelada se hace casi siempre con lo mismo: al escribir el nombre de
   * un lote que ya existió, se proponen los insumos que usó la última vez.
   */
  const suggestInputs = (name: string) => {
    const key = name.trim().toLowerCase();
    if (!key) return null;
    const last = state.preparedItems.find(
      (p) => p.name.trim().toLowerCase() === key && p.inputs.length,
    );
    return last
      ? last.inputs
          .filter((i) => state.ingredients.some((g) => g.id === i.ingredientId))
          .map((i) => ({ ingredientId: i.ingredientId, qty: i.qty }))
      : null;
  };

  const submitForm = async () => {
    if (!form) return;
    const payload = {
      ...form,
      inputs: (form.inputs ?? []).filter((i) => i.ingredientId && i.qty > 0),
    };
    const saved = await submit(() => savePreparedItem(payload), {
      title: form.id ? "Lote actualizado" : "Lote registrado",
      detail: form.name,
    });
    if (saved) setForm(null);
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
    });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Cocina · caducidades"
        title="Productos preparados"
        desc="Mermeladas, jarabes, roles, pasteles: lo que se elabora en casa. El sistema cuenta los días que faltan y avisa antes de que se venza."
        actions={
          <Button variant="matcha" onClick={() => setForm(emptyForm(today))}>
            + Nuevo lote
          </Button>
        }
      />

      {/* -------------------------- Alertas sin atender -------------------------- */}
      {needsAttention.length ? (
        <Card className="border-danger/40 bg-danger/5">
          <p className="text-sm font-extrabold text-danger">
            {needsAttention.length} lote{needsAttention.length === 1 ? "" : "s"}{" "}
            necesita{needsAttention.length === 1 ? "" : "n"} tu atención
          </p>
          <p className="mt-1 text-xs leading-5 text-muted">
            Este aviso no desaparece solo: marca cada lote como atendido cuando lo
            revises, o deséchalo si ya no sirve.
          </p>
          <ul className="mt-3 space-y-2">
            {needsAttention.map(({ item, days }) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl2 border border-danger/25 bg-white px-4 py-2.5"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold text-ink">
                    {item.name}
                  </span>
                  <span className="text-xs text-danger">
                    {countdownLabel(days)}
                  </span>
                </span>
                <span className="flex flex-wrap gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      void submit(() => acknowledgePreparedItem(item.id), {
                        title: "Alerta atendida",
                        detail: item.name,
                      })
                    }
                  >
                    Ya lo revisé
                  </Button>
                  <ConfirmButton
                    label="Desechar"
                    confirmLabel="Sí, desechar"
                    disabled={busy}
                    onConfirm={() =>
                      void submit(() => discardPreparedItem(item.id), {
                        title: "Lote desechado",
                        detail: item.name,
                      })
                    }
                  />
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {!items.length ? (
        <EmptyState
          emoji="🧁"
          title="Todavía no hay productos preparados"
          desc="Registra cada lote que salga de cocina con su fecha de caducidad y el sistema llevará la cuenta regresiva por ti."
          action={
            <Button variant="matcha" onClick={() => setForm(emptyForm(today))}>
              Registrar el primero
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Lotes activos" value={items.length} hint="Sin desechar" />
            <Stat
              label="Críticos"
              value={criticalCount}
              hint={criticalCount ? "Caducan hoy o mañana" : "Nada por vencer"}
              tone={criticalCount ? "amber" : "neutral"}
            />
            <Stat
              label="Sin atender"
              value={needsAttention.length}
              hint="Alertas pendientes de revisar"
              tone={needsAttention.length ? "amber" : "neutral"}
            />
            <Stat
              label="Próximo a vencer"
              value={
                visible[0] ? (
                  <span className="text-lg leading-6">{visible[0].item.name}</span>
                ) : (
                  "—"
                )
              }
              hint={visible[0] ? countdownLabel(visible[0].days) : ""}
            />
          </div>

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

          <div className="space-y-2.5">
            {visible.map(({ item, days, level }) => (
              <PreparedRow
                key={item.id}
                item={item}
                days={days}
                level={level}
                onEdit={() => editItem(item)}
              />
            ))}
            {!visible.length ? (
              <p className="rounded-xl2 border border-dashed border-line px-4 py-10 text-center text-sm text-muted">
                Ningún lote en este filtro.
              </p>
            ) : null}
          </div>
        </>
      )}

      {/* ------------------------------ Alta y edición ------------------------------ */}
      <Modal
        open={!!form}
        onClose={() => setForm(null)}
        title={form?.id ? "Editar lote" : "Nuevo lote"}
      >
        {form ? (
          <div className="space-y-4">
            <Field label="Producto">
              <Input
                autoFocus
                value={form.name}
                maxLength={120}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                onBlur={() => {
                  if (form.id || form.inputs?.length) return;
                  const suggested = suggestInputs(form.name);
                  if (suggested?.length) setForm({ ...form, inputs: suggested });
                }}
                placeholder="Ej. Mermelada de fresa"
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Cantidad">
                <NumberInput
                  value={form.qty}
                  onValueChange={(v) => setForm({ ...form, qty: v ?? 0 })}
                />
              </Field>
              <Field label="Unidad">
                <Select
                  value={form.unit}
                  onChange={(e) =>
                    setForm({ ...form, unit: e.target.value as Unit })
                  }
                >
                  {(Object.keys(UNIT_LABELS) as Unit[]).map((unit) => (
                    <option key={unit} value={unit}>
                      {unit} · {UNIT_LABELS[unit]}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Se elaboró">
                <Input
                  type="date"
                  value={form.producedOn}
                  onChange={(e) =>
                    setForm({ ...form, producedOn: e.target.value })
                  }
                />
              </Field>
              <Field label="Caduca" hint="De aquí sale la cuenta regresiva">
                <Input
                  type="date"
                  value={form.expiresOn}
                  min={form.producedOn}
                  onChange={(e) => setForm({ ...form, expiresOn: e.target.value })}
                />
              </Field>
            </div>

            {form.expiresOn ? (
              <p className="rounded-xl2 bg-cream px-4 py-2.5 text-xs font-bold text-ink">
                {countdownLabel(daysUntil(form.expiresOn, today))}
              </p>
            ) : null}

            {!form.id && state.flags.inventario ? (
              <InputsEditor
                value={form.inputs ?? []}
                onChange={(inputs) => setForm({ ...form, inputs })}
              />
            ) : null}

            <Field label="Notas" hint="Lote, tanda, dónde está guardado…">
              <Textarea
                rows={2}
                maxLength={400}
                value={form.notes ?? ""}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </Field>

            <div className="flex gap-2 pt-2">
              <Button variant="ghost" className="flex-1" onClick={() => setForm(null)}>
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
    </div>
  );
}

/* --------------------------------- Renglón ----------------------------------- */

function PreparedRow({
  item,
  days,
  level,
  onEdit,
}: {
  item: PreparedItem;
  days: number;
  level: ExpiryLevel;
  onEdit: () => void;
}) {
  const { submit, busy } = useStore();
  const meta = EXPIRY_META[level];
  const urgent = level === "critico" || level === "caducado";

  return (
    <Card className={cx(urgent && "border-danger/50 bg-danger/5")}>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <div className="min-w-0 flex-1 basis-full md:basis-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate text-sm font-extrabold text-ink">{item.name}</p>
            <Badge tone={meta.tone}>{meta.label}</Badge>
            {urgent && item.acknowledgedAt ? (
              <Badge tone="neutral">Revisado</Badge>
            ) : null}
          </div>
          <p className="mt-1 text-xs text-muted">
            {unitLabel(item.qty, item.unit)} · elaborado{" "}
            {shortDate(`${item.producedOn}T12:00:00`)} · caduca{" "}
            {shortDate(`${item.expiresOn}T12:00:00`)}
          </p>
          {item.inputs.length ? (
            <p className="mt-0.5 text-xs text-muted">
              Usó{" "}
              {item.inputs
                .map((i) => `${unitLabel(i.qty, i.unit)} de ${i.name}`)
                .join(", ")}
            </p>
          ) : null}
          {item.notes ? (
            <p className="mt-0.5 text-xs italic text-muted">«{item.notes}»</p>
          ) : null}
        </div>

        <p
          className={cx(
            "display whitespace-nowrap text-xl",
            urgent ? "text-danger" : "text-ink",
          )}
        >
          {countdownLabel(days)}
        </p>

        <div className="flex flex-wrap items-center gap-2">
          {urgent && !item.acknowledgedAt ? (
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() =>
                void submit(() => acknowledgePreparedItem(item.id), {
                  title: "Alerta atendida",
                  detail: item.name,
                })
              }
            >
              Ya lo revisé
            </Button>
          ) : null}
          <Button variant="ghost" size="sm" disabled={busy} onClick={onEdit}>
            Editar
          </Button>
          <ConfirmButton
            label="Desechar"
            confirmLabel="Sí, desechar"
            disabled={busy}
            onConfirm={() =>
              void submit(() => discardPreparedItem(item.id), {
                title: "Lote desechado",
                detail: item.name,
              })
            }
          />
        </div>
      </div>
    </Card>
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
            <div className="w-24 shrink-0">
              <NumberInput
                aria-label="Cantidad usada"
                value={row.qty}
                onValueChange={(v) =>
                  onChange(
                    value.map((r, i) => (i === idx ? { ...r, qty: v ?? 0 } : r)),
                  )
                }
              />
            </div>
            <span className="w-8 shrink-0 text-xs font-bold text-muted">
              {unitOf(row.ingredientId) ?? ""}
            </span>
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
