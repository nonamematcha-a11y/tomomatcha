import { STAMP_GOAL, stampsLeft } from "./types";

/* ============================================================================
 * Diseños de la tarjeta de sellos.
 *
 * Son tres ya dibujados, no colores sueltos: cada uno trae sus nueve imágenes
 * (`public/wallet/<diseño>/0…8`), así no se puede guardar una combinación que
 * no se lea. La imagen de Google va aparte porque es más alta y porque en
 * Android el logo de Bastión sí cabe abajo del QR; Apple no permite nada ahí.
 *
 * El nombre del archivo es parte del trato: Google guarda cada dirección para
 * siempre. Para cambiar un dibujo hay que estrenar nombre, no reemplazarlo.
 * ========================================================================== */

type FieldKey = "sellos" | "cliente" | "faltan" | "premio";

interface Look {
  background: string;
  text: string;
}

interface Theme extends Look {
  label: string;
  desc: string;
  /** El dato que va arriba a la derecha y los que van bajo los sellos. */
  header: FieldKey;
  fields: readonly FieldKey[];
  /** Al juntar los sellos; en Android el fondo no cambia, Google no lo permite. */
  win: Look & { title: (name: string) => string; phrase: (name: string) => string };
}

export const THEMES = {
  vertido: {
    label: "Vertido",
    desc: "El matcha cubre la leche y cada compra trae un dibujo.",
    background: "#eee8da",
    text: "#231c16",
    header: "cliente",
    fields: ["sellos", "premio"],
    win: {
      background: "#4b8416",
      text: "#fff6e0",
      title: (name) => `Se llenó${name}`,
      phrase: () => "El siguiente va por la casa",
    },
  },
  barra: {
    label: "En la barra",
    desc: "Cada compra sirve un vaso de matcha sobre la madera.",
    background: "#2d1810",
    text: "#ffc93c",
    header: "sellos",
    fields: ["cliente", "premio"],
    win: {
      background: "#ffc93c",
      text: "#2d1810",
      title: () => `${STAMP_GOAL} sellos, ¿quién estaba contando?`,
      phrase: (name) => `Nosotros. Va por la casa${name}`,
    },
  },
  azulejo: {
    label: "La barra verde",
    desc: "Se encienden los azulejos de la barra, uno por compra.",
    background: "#14261b",
    text: "#f3ecd8",
    header: "faltan",
    fields: ["cliente", "sellos", "premio"],
    win: {
      background: "#b93a22",
      text: "#fff0d6",
      title: (name) => `Prendiste la barra${name}`,
      phrase: () => "El siguiente va por la casa",
    },
  },
} as const satisfies Record<string, Theme>;

export type ThemeId = keyof typeof THEMES;
export const THEME_IDS = Object.keys(THEMES) as ThemeId[];

export interface CardDesign {
  theme: ThemeId;
  rewardText: string;
}

export const DEFAULT_DESIGN: CardDesign = { theme: "vertido", rewardText: "Matcha gratis" };
export const REWARD_TEXT_MAX = 24;

/** Lo guardado en la base; lo que falte o no sirva toma el diseño de inicio. */
export function parseCardDesign(value: unknown): CardDesign {
  const raw = (value ?? {}) as Record<string, unknown>;
  return {
    theme: THEME_IDS.find((id) => id === raw.theme) ?? DEFAULT_DESIGN.theme,
    rewardText:
      typeof raw.rewardText === "string" && raw.rewardText.trim()
        ? raw.rewardText
        : DEFAULT_DESIGN.rewardText,
  };
}

export interface CardField {
  key: FieldKey;
  label: string;
  value: string;
}

/**
 * Todo lo que muestra la tarjeta según cuántos sellos lleva. Lo usan igual el
 * iPhone, la página web y la vista previa, para que digan siempre lo mismo.
 */
export function cardFace(card: { stamps: number; name: string | null; design: CardDesign }) {
  const theme: Theme = THEMES[card.design.theme];
  const won = card.stamps >= STAMP_GOAL;
  const shown = Math.min(card.stamps, STAMP_GOAL);
  const firstName = card.name?.trim().split(/\s+/)[0];
  const all: Record<FieldKey, CardField | null> = {
    sellos: { key: "sellos", label: "Sellos", value: `${shown} de ${STAMP_GOAL}` },
    cliente: firstName ? { key: "cliente", label: "Cliente", value: firstName } : null,
    faltan: { key: "faltan", label: "Te faltan", value: stampsLeft(card.stamps) },
    premio: { key: "premio", label: "Premio", value: card.design.rewardText },
  };
  const comma = firstName ? `, ${firstName}` : "";
  // Sin nombre, los sellos suben a su lugar y no se repiten abajo.
  const header = (won ? null : all[theme.header]) ?? all.sellos!;
  const fields: CardField[] = won
    ? [{ key: "premio", label: theme.win.title(comma), value: theme.win.phrase(comma) }]
    : theme.fields.flatMap((key) => (all[key] && key !== header.key ? [all[key]] : []));
  const { background, text } = won ? theme.win : theme;
  const dir = `/wallet/${card.design.theme}`;
  return {
    won,
    shown,
    firstName,
    header,
    fields,
    background,
    text,
    /** Franja de Apple, con el logo de Bastión en la esquina. */
    strip: `${dir}/${shown}`,
    /** Imagen de Google y de la página, sin logo: ahí va abajo del QR. */
    art: `${dir}/google-${shown}.png`,
    logo: `${dir}/${won ? "logo-premio" : "logo"}`,
  };
}
