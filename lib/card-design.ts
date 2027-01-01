/* ============================================================================
 * Diseños de la tarjeta de sellos.
 *
 * Son tres ya dibujados, no colores sueltos: cada uno trae una imagen por sello
 * (`public/wallet/<diseño>/0…8`; con otra meta, en `/<diseño>/<meta>/`), así no
 * se puede guardar una combinación que no se lea. La imagen de Google va aparte porque es más alta y porque en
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
  win: Look & { title: (name: string, goal: number) => string; phrase: (name: string) => string };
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
      title: (_name, goal) => `${goal} sellos, ¿quién estaba contando?`,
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
  /** Sellos que pide el premio. */
  goal: Goal;
  /**
   * Nombres de los productos que se pueden regalar; vacío es cualquiera. Van por
   * nombre porque cada sucursal tiene sus propios ids.
   */
  rewardProducts: string[];
}

/** Sólo las metas que tienen sus imágenes dibujadas (scripts/arte-tarjeta.mjs). */
export const GOALS = [6, 8, 10] as const;
export type Goal = (typeof GOALS)[number];
export const DEFAULT_GOAL: Goal = 8;

export const DEFAULT_DESIGN: CardDesign = {
  theme: "vertido",
  rewardText: "Matcha gratis",
  goal: DEFAULT_GOAL,
  rewardProducts: [],
};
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
    goal: GOALS.find((goal) => goal === raw.goal) ?? DEFAULT_GOAL,
    rewardProducts: Array.isArray(raw.rewardProducts)
      ? raw.rewardProducts.filter((name): name is string => typeof name === "string")
      : [],
  };
}

/** «Cold Brew Manzana» y «Cold brew  manzana» son el mismo producto. */
export const productKey = (name: string): string =>
  name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

/** ¿Este producto se puede regalar como premio? */
export const isReward = (design: CardDesign, productName: string): boolean =>
  !design.rewardProducts.length ||
  design.rewardProducts.some((name) => productKey(name) === productKey(productName));

/** Lo que dice la tarjeta sobre el premio, igual en la web y en el celular. */
export const stampTerms = (design: CardDesign): string =>
  `Un sello por compra. Al juntar ${design.goal}: ${design.rewardText}.`;

/** «5 sellos», para «Te faltan». */
const stampsLeft = (stamps: number, goal: number): string => {
  const left = Math.max(0, goal - stamps);
  return `${left} ${left === 1 ? "sello" : "sellos"}`;
};

/** Lo que dice el iPhone al pasar cerca; en Android el texto lo pone Google. */
export const nearbyText = (stamps: number, design: CardDesign): string =>
  stamps >= design.goal
    ? `Estás cerca de Tomo. Tu premio te espera: ${design.rewardText}.`
    : `Estás cerca de Tomo. Te ${design.goal - stamps === 1 ? "falta" : "faltan"} ${stampsLeft(stamps, design.goal)} para tu premio: ${design.rewardText}.`;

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
  const { goal } = card.design;
  const won = card.stamps >= goal;
  const shown = Math.min(card.stamps, goal);
  const firstName = card.name?.trim().split(/\s+/)[0];
  const all: Record<FieldKey, CardField | null> = {
    sellos: { key: "sellos", label: "Sellos", value: `${shown} de ${goal}` },
    cliente: firstName ? { key: "cliente", label: "Cliente", value: firstName } : null,
    faltan: { key: "faltan", label: "Te faltan", value: stampsLeft(card.stamps, goal) },
    premio: { key: "premio", label: "Premio", value: card.design.rewardText },
  };
  const comma = firstName ? `, ${firstName}` : "";
  // Sin nombre, los sellos suben a su lugar y no se repiten abajo.
  const header = (won ? null : all[theme.header]) ?? all.sellos!;
  const fields: CardField[] = won
    ? [{ key: "premio", label: theme.win.title(comma, goal), value: theme.win.phrase(comma) }]
    : theme.fields.flatMap((key) => (all[key] && key !== header.key ? [all[key]] : []));
  const { background, text } = won ? theme.win : theme;
  const dir = `/wallet/${card.design.theme}`;
  const steps = goal === DEFAULT_GOAL ? dir : `${dir}/${goal}`;
  return {
    won,
    shown,
    firstName,
    header,
    fields,
    background,
    text,
    /** Franja de Apple, con el logo de Bastión en la esquina. */
    strip: `${steps}/${shown}`,
    /** Imagen de Google y de la página, sin logo: ahí va abajo del QR. */
    art: `${steps}/google-${shown}.png`,
    logo: `${dir}/${won ? "logo-premio" : "logo"}`,
  };
}
