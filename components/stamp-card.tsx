import { BRAND_NAME } from "@/lib/branch";
import { cardFace, type CardDesign } from "@/lib/card-design";
import { STAMP_GOAL } from "@/lib/types";

/* ============================================================================
 * La tarjeta de sellos dibujada en pantalla.
 *
 * Una sola para la página del cliente, su ficha y la vista previa del diseño:
 * si cada una la dibujara por su cuenta, dejarían de parecerse a la del celular.
 * ========================================================================== */

export function StampCardFace({
  design,
  stamps,
  name,
}: {
  design: CardDesign;
  stamps: number;
  name: string | null;
}) {
  const face = cardFace({ design, stamps, name });
  const last = face.fields.length - 1;
  return (
    <div
      className="overflow-hidden rounded-xl3 shadow-lift"
      style={{ background: face.background, color: face.text }}
    >
      <div className="flex items-center justify-between gap-3 px-5 py-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${face.logo}.png`} alt={BRAND_NAME} className="h-11 w-auto" />
        <p className="min-w-0 text-right">
          <span className="block text-xs">{face.header.label}</span>
          <span className="block truncate text-2xl font-bold">{face.header.value}</span>
        </p>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={face.art}
        alt={`${face.shown} de ${STAMP_GOAL} sellos`}
        width={1032}
        height={500}
        className="h-auto w-full"
      />
      <div className="flex justify-between gap-4 px-5 py-4">
        {face.fields.map((field, i) => (
          <p key={field.key} className={`min-w-0 ${i > 0 && i === last ? "text-right" : ""}`}>
            <span className="block text-xs">{field.label}</span>
            <span className="block font-bold">{field.value}</span>
          </p>
        ))}
      </div>
    </div>
  );
}
