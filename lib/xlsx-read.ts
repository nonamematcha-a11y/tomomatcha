/* ============================================================================
 * Lectura de un .xlsx en el navegador, sin dependencias.
 *
 * Pareja de `xlsx-lite.ts`: Valeria descarga el inventario, lo edita en
 * Excel y lo vuelve a subir. Excel guarda el archivo comprimido (deflate),
 * así que aquí se lee el directorio del zip, se descomprime cada parte con
 * `DecompressionStream` (lo traen todos los navegadores actuales) y se lee la
 * primera hoja como una tabla de textos. No interpreta fórmulas ni formatos:
 * de cada celda toma el valor que Excel dejó guardado.
 * ========================================================================== */

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data.slice().buffer as ArrayBuffer]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Lee las entradas de un zip: nombre → contenido descomprimido. */
async function unzip(buf: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const bytes = new Uint8Array(buf);
  const view = new DataView(buf);
  // El registro final del directorio está al final, antes de un comentario opcional.
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error("El archivo no es un Excel (.xlsx) válido.");
  const count = view.getUint16(end + 10, true);
  let p = view.getUint32(end + 16, true);
  const dec = new TextDecoder();
  const out = new Map<string, Uint8Array>();

  for (let n = 0; n < count; n++) {
    if (view.getUint32(p, true) !== 0x02014b50) break;
    const method = view.getUint16(p + 10, true);
    const compSize = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const localOffset = view.getUint32(p + 42, true);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;

    const lNameLen = view.getUint16(localOffset + 26, true);
    const lExtraLen = view.getUint16(localOffset + 28, true);
    const start = localOffset + 30 + lNameLen + lExtraLen;
    const raw = bytes.subarray(start, start + compSize);
    if (method === 0) out.set(name, raw);
    else if (method === 8) out.set(name, await inflate(raw));
  }
  return out;
}

function colIndex(ref: string): number {
  const letters = ref.replace(/[0-9]/g, "");
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** Texto de todos los <t> de un nodo (cadenas con formato traen varios). */
function textOf(node: Element | null | undefined): string {
  if (!node) return "";
  return Array.from(node.getElementsByTagName("t"))
    .map((t) => t.textContent ?? "")
    .join("");
}

/**
 * Devuelve la primera hoja como renglones de textos. Los renglones vacíos se
 * conservan como arreglos vacíos para no mover la numeración.
 */
export async function readFirstSheet(file: File): Promise<string[][]> {
  const files = await unzip(await file.arrayBuffer());
  const dec = new TextDecoder();
  const parse = (xml: Uint8Array) => new DOMParser().parseFromString(dec.decode(xml), "application/xml");

  const shared: string[] = [];
  const sst = files.get("xl/sharedStrings.xml");
  if (sst) {
    for (const si of Array.from(parse(sst).getElementsByTagName("si"))) shared.push(textOf(si));
  }

  const sheetName =
    [...files.keys()]
      .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k))
      .sort((a, b) => Number(a.match(/\d+/)?.[0]) - Number(b.match(/\d+/)?.[0]))[0] ?? null;
  if (!sheetName) throw new Error("El archivo no tiene hojas.");
  const doc = parse(files.get(sheetName)!);

  const rows: string[][] = [];
  for (const row of Array.from(doc.getElementsByTagName("row"))) {
    const r = Number(row.getAttribute("r") ?? rows.length + 1) - 1;
    const cells: string[] = [];
    for (const c of Array.from(row.getElementsByTagName("c"))) {
      const ref = c.getAttribute("r");
      const i = ref ? colIndex(ref) : cells.length;
      const t = c.getAttribute("t");
      const v = c.getElementsByTagName("v")[0]?.textContent ?? "";
      let value = "";
      if (t === "s") value = shared[Number(v)] ?? "";
      else if (t === "inlineStr") value = textOf(c.getElementsByTagName("is")[0]);
      else value = v;
      cells[i] = value.trim();
    }
    rows[r] = Array.from(cells, (x) => x ?? "");
  }
  return Array.from(rows, (x) => x ?? []);
}
