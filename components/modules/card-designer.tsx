"use client";

import { useState } from "react";
import { saveCardDesign } from "@/lib/actions-admin";
import {
  REWARD_TEXT_MAX,
  THEMES,
  THEME_IDS,
  type CardDesign,
} from "@/lib/card-design";
import { useStore } from "@/lib/store";
import { STAMP_GOAL } from "@/lib/types";
import { Card, ConfirmButton, Field, Input, cx } from "@/components/ui";
import { StampCardFace } from "@/components/stamp-card";

/* ============================================================================
 * Diseño de la tarjeta de sellos.
 *
 * Nada se manda a los celulares hasta guardar, y guardar pide confirmación:
 * cambia la tarjeta que los clientes ya traen, no sólo las nuevas.
 * ========================================================================== */

const PREVIEWS = [3, STAMP_GOAL];

export function CardDesigner() {
  const { state, submit, busy } = useStore();
  const saved = state.settings.cardDesign;
  const [draft, setDraft] = useState<CardDesign>(saved);
  const [stamps, setStamps] = useState(PREVIEWS[0]!);

  const rewardText = draft.rewardText.trim();
  const changed = draft.theme !== saved.theme || rewardText !== saved.rewardText;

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

        <div className="mt-6">
          <Field label="Premio" hint="Si lo cambias, avisa al equipo: la caja no revisa qué producto es.">
            <Input
              value={draft.rewardText}
              maxLength={REWARD_TEXT_MAX}
              onChange={(event) => setDraft({ ...draft, rewardText: event.target.value })}
            />
          </Field>
        </div>

        <div className="mt-6 border-t border-line pt-5">
          <ConfirmButton
            label="Guardar diseño"
            question="Cambia la tarjeta de todos tus clientes."
            confirmLabel="Sí, guardar"
            variant="matcha"
            size="md"
            disabled={busy || !changed || !rewardText}
            onConfirm={() =>
              void submit(() => saveCardDesign({ ...draft, rewardText }), {
                title: "Diseño guardado",
                detail: "Las tarjetas de tus clientes se están actualizando.",
              })
            }
          />
        </div>
      </Card>

      <section aria-label="Vista previa" className="lg:sticky lg:top-24">
        <div className="mb-3 flex gap-2">
          {PREVIEWS.map((count) => (
            <button
              key={count}
              type="button"
              aria-pressed={stamps === count}
              onClick={() => setStamps(count)}
              className={cx(
                "focus-ring min-h-11 flex-1 rounded-full border px-4 text-sm font-bold transition",
                stamps === count
                  ? "border-ink bg-ink text-paper"
                  : "border-line bg-white text-ink hover:border-ink",
              )}
            >
              {count === STAMP_GOAL ? "Al ganar" : `Con ${count} sellos`}
            </button>
          ))}
        </div>
        <StampCardFace design={draft} stamps={stamps} name="Mariana" />
        <p className="mt-3 text-center text-sm text-muted">
          Cada celular acomoda un poco distinto los textos. En Android el color de fondo no cambia
          al ganar.
        </p>
      </section>
    </div>
  );
}
