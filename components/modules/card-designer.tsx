"use client";

import { useState } from "react";
import { saveCardDesign } from "@/lib/actions-admin";
import {
  GOALS,
  isReward,
  productKey,
  REWARD_TEXT_MAX,
  THEMES,
  THEME_IDS,
  type CardDesign,
} from "@/lib/card-design";
import { useStore } from "@/lib/store";
import { Card, ConfirmButton, Field, Input, cx } from "@/components/ui";
import { StampCardFace } from "@/components/stamp-card";

/* ============================================================================
 * Diseño de la tarjeta de sellos y regla del premio.
 *
 * Nada se manda a los celulares hasta guardar, y guardar pide confirmación:
 * cambia la tarjeta que los clientes ya traen, no sólo las nuevas.
 * ========================================================================== */

const CHOICE = (on: boolean) =>
  cx(
    "focus-ring min-h-11 flex-1 rounded-full border px-4 text-sm font-bold transition",
    on ? "border-ink bg-ink text-paper" : "border-line bg-white text-ink hover:border-ink",
  );

const people = (n: number) => `${n} ${n === 1 ? "cliente" : "clientes"}`;

export function CardDesigner() {
  const { state, submit, busy } = useStore();
  const saved = state.settings.cardDesign;
  const [draft, setDraft] = useState<CardDesign>(saved);
  const [won, setWon] = useState(false);
  // El texto sale de lo que se escoge, hasta que alguien escribe el suyo.
  const [writing, setWriting] = useState(false);

  const next: CardDesign = { ...draft, rewardText: draft.rewardText.trim() };
  const rewardChanged =
    next.rewardText !== saved.rewardText ||
    [...next.rewardProducts].sort().join("|") !== [...saved.rewardProducts].sort().join("|");
  const changed = next.theme !== saved.theme || next.goal !== saved.goal || rewardChanged;
  const unchosen = !next.rewardProducts.length;

  const ready = state.customers.filter((c) => c.stamps >= saved.goal).length;
  const readyNow = state.customers.filter((c) => c.stamps >= next.goal).length - ready;
  const more = next.goal - saved.goal;

  const groups = state.categories
    .map((category) => ({
      id: category.id,
      label: category.label,
      names: state.products
        .filter((p) => p.active && p.category === category.id)
        .map((p) => p.name),
    }))
    .filter((group) => group.names.length);
  // Los que se eligieron en otra sucursal y aquí no están en el menú.
  const here = new Set(groups.flatMap((group) => group.names.map(productKey)));
  const elsewhere = saved.rewardProducts.filter((name) => !here.has(productKey(name)));
  if (elsewhere.length) groups.push({ id: "~otra", label: "No están en este menú", names: elsewhere });

  /** «Matcha gratis»: el producto si es uno y cabe; si no, sus categorías. */
  const rewardTextFor = (names: string[]): string | null => {
    if (!names.length) return null;
    const keys = new Set(names.map(productKey));
    const labels = groups
      .filter((group) => group.names.some((name) => keys.has(productKey(name))))
      .map((group) => (group.id === "~otra" ? "Producto" : group.label));
    return (
      [...(names.length === 1 ? names : []), labels.join(" o ")]
        .map((what) => `${what} gratis`)
        .find((text) => text.length <= REWARD_TEXT_MAX) ?? "Producto a elegir gratis"
    );
  };

  const chosen = (name: string) => draft.rewardProducts.length > 0 && isReward(draft, name);
  const choose = (names: string[], on: boolean) => {
    const keys = new Set(names.map(productKey));
    const rest = draft.rewardProducts.filter((name) => !keys.has(productKey(name)));
    const rewardProducts = on ? [...rest, ...names] : rest;
    setDraft({
      ...draft,
      rewardProducts,
      rewardText: writing ? draft.rewardText : rewardTextFor(rewardProducts) ?? saved.rewardText,
    });
  };

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
      <Card>
        <fieldset>
          <legend className="text-sm font-bold text-ink">Elige el diseño</legend>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {THEME_IDS.map((theme) => (
              <button
                key={theme}
                type="button"
                aria-pressed={draft.theme === theme}
                onClick={() => setDraft({ ...draft, theme })}
                className={cx(
                  "focus-ring overflow-hidden rounded-2xl border-2 bg-white text-left transition",
                  draft.theme === theme ? "border-ink" : "border-line hover:border-muted",
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/wallet/${theme}/google-3.png`}
                  alt=""
                  width={1032}
                  height={500}
                  className="h-auto w-full"
                />
                <span className="block p-3">
                  <span className="block text-sm font-bold text-ink">
                    {THEMES[theme].label}
                    {saved.theme === theme ? (
                      <span className="font-normal text-muted"> · en uso</span>
                    ) : null}
                  </span>
                  <span className="mt-1 block text-xs text-muted">{THEMES[theme].desc}</span>
                </span>
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="mt-6 border-t border-line pt-5">
          <legend className="float-left w-full text-sm font-bold text-ink">Sellos para ganar</legend>
          <div className="clear-both flex gap-2 pt-3">
            {GOALS.map((goal) => (
              <button
                key={goal}
                type="button"
                aria-pressed={draft.goal === goal}
                onClick={() => setDraft({ ...draft, goal })}
                className={CHOICE(draft.goal === goal)}
              >
                {goal}
              </button>
            ))}
          </div>
          {more ? (
            <p className="mt-2 text-sm text-ink">
              {more > 0
                ? `A quien ya lleva sellos se le suman ${more}: le faltarán los mismos que hoy.`
                : readyNow > 0
                  ? `${people(readyNow)} ya ${readyNow === 1 ? "tendrá" : "tendrán"} premio con los sellos que ${readyNow === 1 ? "lleva" : "llevan"}.`
                  : "Nadie pierde los sellos que lleva."}
            </p>
          ) : null}
        </fieldset>

        <div className="mt-6 border-t border-line pt-5">
          <fieldset>
            <legend className="float-left w-full text-sm font-bold text-ink">Escoge el premio</legend>
            <div className="clear-both pt-3">
              <div className="divide-y divide-line rounded-2xl border border-line">
                {groups.map(({ id, label, names }) => {
                  const count = names.filter(chosen).length;
                  return (
                    <details key={id} className="px-4">
                      <summary className="focus-ring flex min-h-12 cursor-pointer items-center justify-between gap-3 text-sm font-bold text-ink">
                        {label}
                        <span className={cx("font-normal", count ? "text-matcha-deep" : "text-muted")}>
                          {count} de {names.length}
                        </span>
                      </summary>
                      <div className="pb-3">
                        <button
                          type="button"
                          onClick={() => choose(names, count < names.length)}
                          className="focus-ring min-h-11 text-sm font-bold text-matcha-deep underline"
                        >
                          {count < names.length ? "Elegir todos" : "Quitar todos"}
                        </button>
                        <div className="grid sm:grid-cols-2">
                          {names.map((name) => (
                            <label key={name} className="flex min-h-11 items-center gap-3 text-sm text-ink">
                              <input
                                type="checkbox"
                                checked={chosen(name)}
                                onChange={(event) => choose([name], event.target.checked)}
                                className="focus-ring size-5 shrink-0 accent-matcha-deep"
                              />
                              {name}
                            </label>
                          ))}
                        </div>
                      </div>
                    </details>
                  );
                })}
              </div>
            </div>
          </fieldset>
          {unchosen ? (
            <p className="mt-3 text-sm text-ink">
              Falta escoger al menos un producto. Mientras, la caja acepta cualquiera como premio.
            </p>
          ) : writing ? (
            <div className="mt-4">
              <Field label="En la tarjeta dice">
                <Input
                  autoFocus
                  value={draft.rewardText}
                  maxLength={REWARD_TEXT_MAX}
                  onChange={(event) => setDraft({ ...draft, rewardText: event.target.value })}
                />
              </Field>
            </div>
          ) : (
            <p className="mt-2 text-sm text-ink">
              En la tarjeta dice: <strong>{draft.rewardText}</strong>{" "}
              <button
                type="button"
                onClick={() => setWriting(true)}
                className="focus-ring min-h-11 px-2 font-bold text-matcha-deep underline"
              >
                Cambiar texto
              </button>
            </p>
          )}
          {rewardChanged && ready > 0 ? (
            <p className="mt-3 text-sm text-ink">
              {people(ready)} ya {ready === 1 ? "ganó" : "ganaron"} y {ready === 1 ? "recibirá" : "recibirán"} el premio nuevo.
            </p>
          ) : null}
        </div>

        <div className="mt-6 border-t border-line pt-5">
          <ConfirmButton
            label="Guardar cambios"
            question="Cambia la tarjeta de todos tus clientes."
            confirmLabel="Sí, guardar"
            variant="matcha"
            size="md"
            disabled={busy || !changed || unchosen || !next.rewardText}
            onConfirm={() =>
              void submit(() => saveCardDesign(next), {
                title: "Cambios guardados",
                detail: "Las tarjetas de tus clientes se están actualizando.",
              })
            }
          />
        </div>
      </Card>

      <section aria-label="Vista previa" className="lg:sticky lg:top-24">
        <div className="mb-3 flex gap-2">
          <button type="button" aria-pressed={!won} onClick={() => setWon(false)} className={CHOICE(!won)}>
            Con 3 sellos
          </button>
          <button type="button" aria-pressed={won} onClick={() => setWon(true)} className={CHOICE(won)}>
            Al ganar
          </button>
        </div>
        <StampCardFace design={draft} stamps={won ? draft.goal : 3} name="Mariana" />
        <p className="mt-3 text-center text-sm text-muted">
          Cada celular acomoda un poco distinto los textos. En Android el color de fondo no cambia
          al ganar.
        </p>
      </section>
    </div>
  );
}
