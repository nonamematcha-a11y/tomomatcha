/* ============================================================================
 * PDF mínimo, sin dependencias.
 *
 * TOMO pidió una lista de compras en PDF «simple y clara» para llevar al
 * súper. Igual que con el Excel (`xlsx-lite.ts`), una librería de PDF pesaría
 * más que toda la pantalla de Inventario para imprimir unas cuantas líneas, así
 * que se arma aquí: hoja carta, Helvetica y Helvetica Bold (las fuentes base
 * que todo lector de PDF trae, sin incrustar nada), texto, líneas y cuadros.
 *
 * El texto va en WinAnsiEncoding, que cubre acentos, ñ, ¿ y ¡. Lo que no
 * cabe en esa tabla (emojis) se quita en lugar de salir como basura.
 * ========================================================================== */

export const PAGE_W = 612; // carta, en puntos
export const PAGE_H = 792;

/** Ancho aproximado de Helvetica, para recortar textos largos. */
export function textWidth(text: string, size: number, bold = false): number {
  let units = 0;
  for (const ch of text) {
    if (ch === " ") units += 278;
    else if ("iljI.,:;'|!".includes(ch)) units += 250;
    else if ("mwMW".includes(ch)) units += 860;
    else if (ch >= "A" && ch <= "Z") units += 680;
    else units += 556;
  }
  return (units / 1000) * size * (bold ? 1.06 : 1);
}

/** Recorta con «…» para que el texto quepa en `max` puntos. */
export function fit(text: string, size: number, max: number, bold = false): string {
  if (textWidth(text, size, bold) <= max) return text;
  let out = text;
  while (out.length > 1 && textWidth(`${out}...`, size, bold) > max) out = out.slice(0, -1);
  return `${out.trimEnd()}...`;
}

/** Pasa a WinAnsi (Latin-1 para lo que se usa aquí) y escapa lo que PDF exige. */
function encode(text: string): string {
  let out = "";
  for (const ch of text.normalize("NFC")) {
    const code = ch.codePointAt(0) ?? 0;
    if (ch === "\\" || ch === "(" || ch === ")") out += `\\${ch}`;
    else if (code >= 32 && code <= 126) out += ch;
    else if (code >= 160 && code <= 255) out += `\\${code.toString(8).padStart(3, "0")}`;
    else if (ch === "\u2022") out += "\\225"; // viñeta
    else if (ch === "\u2014" || ch === "\u2013") out += "-";
    // El resto (emojis, símbolos fuera de la tabla) se omite.
  }
  return out;
}

export class PdfDoc {
  private pages: string[][] = [[]];

  private get ops(): string[] {
    return this.pages[this.pages.length - 1];
  }

  addPage(): void {
    this.pages.push([]);
  }

  get pageCount(): number {
    return this.pages.length;
  }

  /** `y` se mide desde arriba, como se piensa una hoja. */
  text(x: number, y: number, text: string, size = 11, opts: { bold?: boolean; gray?: boolean } = {}): void {
    const font = opts.bold ? "F2" : "F1";
    const color = opts.gray ? "0.42 0.42 0.42 rg" : "0.07 0.07 0.07 rg";
    this.ops.push(`BT ${color} /${font} ${size} Tf ${x.toFixed(2)} ${(PAGE_H - y).toFixed(2)} Td (${encode(text)}) Tj ET`);
  }

  line(x1: number, y1: number, x2: number, y2: number, width = 0.6, gray = 0.8): void {
    this.ops.push(
      `${gray} G ${width} w ${x1.toFixed(2)} ${(PAGE_H - y1).toFixed(2)} m ${x2.toFixed(2)} ${(PAGE_H - y2).toFixed(2)} l S`,
    );
  }

  /** Cuadro sin relleno (la casilla para palomear) o relleno con un gris. */
  rect(x: number, y: number, w: number, h: number, fillGray?: number): void {
    const top = PAGE_H - y - h;
    this.ops.push(
      fillGray === undefined
        ? `0.2 G 0.9 w ${x.toFixed(2)} ${top.toFixed(2)} ${w} ${h} re S`
        : `${fillGray} g ${x.toFixed(2)} ${top.toFixed(2)} ${w} ${h} re f`,
    );
  }

  /** Barra de color (RGB 0-1), para el encabezado. */
  bar(x: number, y: number, w: number, h: number, rgb: [number, number, number]): void {
    this.ops.push(`${rgb.join(" ")} rg ${x} ${(PAGE_H - y - h).toFixed(2)} ${w} ${h} re f`);
  }

  toBlob(): Blob {
    const objects: string[] = [];
    const add = (body: string) => {
      objects.push(body);
      return objects.length; // número de objeto
    };

    const catalogId = add("");
    const pagesId = add("");
    const f1 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    const f2 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");

    const pageIds: number[] = [];
    for (const ops of this.pages) {
      const stream = ops.join("\n");
      const contentId = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
      pageIds.push(
        add(
          `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] ` +
            `/Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${contentId} 0 R >>`,
        ),
      );
    }
    objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
    objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

    // Todo el contenido ya es ASCII (lo demás va en octal), así que la
    // longitud en caracteres es la longitud en bytes.
    let out = "%PDF-1.4\n";
    const offsets: number[] = [];
    objects.forEach((body, i) => {
      offsets.push(out.length);
      out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    });
    const xref = out.length;
    out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (const off of offsets) out += `${String(off).padStart(10, "0")} 00000 n \n`;
    out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xref}\n%%EOF`;

    return new Blob([out], { type: "application/pdf" });
  }
}
