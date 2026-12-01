/* ============================================================================
 * Excel (.xlsx) mínimo, sin dependencias.
 *
 * El inventario tiene que descargarse con el mismo aspecto que el Excel que
 * TomoMatcha ya usa (título amarillo, franjas de sección, etiquetas de
 * color). Un CSV no lleva formato, y una librería de hojas de cálculo pesa
 * más que toda esta pantalla. Un .xlsx es un zip con unos cuantos XML, así
 * que se arma aquí: una sola hoja, textos en línea (sin tabla de textos
 * compartidos), estilos deduplicados y un zip sin compresión, que Excel,
 * Numbers y Google Sheets abren sin aviso.
 *
 * Cubre lo que el inventario necesita y nada más: relleno, fuente (familia,
 * tamaño, negrita, color), borde fino, alineación, ajuste de texto, celdas
 * combinadas, anchos de columna, alto de renglón, paneles fijos, filtros en
 * el encabezado y listas desplegables.
 * ========================================================================== */

export interface XlsxStyle {
  /** Relleno sólido, hex sin «#» (p. ej. "F1C232"). */
  fill?: string;
  /** Color de letra, hex sin «#». */
  color?: string;
  bold?: boolean;
  size?: number;
  font?: string;
  align?: "left" | "center" | "right";
  wrap?: boolean;
  border?: boolean;
}

export interface XlsxCell {
  v: string | number | null;
  s?: XlsxStyle;
}

export interface XlsxSheet {
  name: string;
  rows: { cells: XlsxCell[]; height?: number }[];
  /** Ancho por columna, en caracteres. */
  widths?: number[];
  /** Rangos combinados, p. ej. "A1:F1". */
  merges?: string[];
  /** Renglones fijos arriba al desplazarse. */
  freezeRows?: number;
  /** Rango con flechas de filtro en el encabezado, p. ej. "A2:M60". */
  autoFilter?: string;
  /**
   * Listas desplegables. `strict` rechaza lo que no esté en la lista; sin él,
   * la lista sugiere pero se puede escribir otro valor (un proveedor nuevo).
   */
  validations?: { range: string; list: string[]; strict?: boolean }[];
}

const esc = (t: string) =>
  t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function colName(i: number): string {
  let n = i + 1;
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/* -------------------------------- Estilos -------------------------------- */

class Styles {
  fonts = ['<font><sz val="11"/><name val="Calibri"/></font>'];
  fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>'];
  xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
  private cache = new Map<string, number>();

  private add(list: string[], xml: string): number {
    const i = list.indexOf(xml);
    if (i >= 0) return i;
    list.push(xml);
    return list.length - 1;
  }

  id(s?: XlsxStyle): number {
    if (!s) return 0;
    const key = JSON.stringify(s);
    const hit = this.cache.get(key);
    if (hit !== undefined) return hit;

    const font = this.add(
      this.fonts,
      `<font>${s.bold ? "<b/>" : ""}<sz val="${s.size ?? 10}"/>${
        s.color ? `<color rgb="FF${s.color}"/>` : ""
      }<name val="${esc(s.font ?? "Calibri")}"/></font>`,
    );
    const fill = s.fill
      ? this.add(
          this.fills,
          `<fill><patternFill patternType="solid"><fgColor rgb="FF${s.fill}"/><bgColor indexed="64"/></patternFill></fill>`,
        )
      : 0;
    const border = s.border
      ? this.add(
          this.borders,
          '<border><left style="thin"><color rgb="FFBFBFBF"/></left><right style="thin"><color rgb="FFBFBFBF"/></right><top style="thin"><color rgb="FFBFBFBF"/></top><bottom style="thin"><color rgb="FFBFBFBF"/></bottom><diagonal/></border>',
        )
      : 0;
    const align =
      s.align || s.wrap
        ? `<alignment${s.align ? ` horizontal="${s.align}"` : ""} vertical="center"${s.wrap ? ' wrapText="1"' : ""}/>`
        : "";
    const xf = `<xf numFmtId="0" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyFont="1"${
      fill ? ' applyFill="1"' : ""
    }${border ? ' applyBorder="1"' : ""}${align ? ' applyAlignment="1"' : ""}>${align}</xf>`;
    this.xfs.push(xf);
    const id = this.xfs.length - 1;
    this.cache.set(key, id);
    return id;
  }

  xml(): string {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="${this.fonts.length}">${this.fonts.join("")}</fonts>
<fills count="${this.fills.length}">${this.fills.join("")}</fills>
<borders count="${this.borders.length}">${this.borders.join("")}</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${this.xfs.length}">${this.xfs.join("")}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
  }
}

function sheetXml(sheet: XlsxSheet, styles: Styles): string {
  const rows = sheet.rows
    .map((row, r) => {
      const cells = row.cells
        .map((c, ci) => {
          const ref = `${colName(ci)}${r + 1}`;
          const s = styles.id(c.s);
          const sa = s ? ` s="${s}"` : "";
          if (c.v === null || c.v === "") return `<c r="${ref}"${sa}/>`;
          if (typeof c.v === "number" && Number.isFinite(c.v)) return `<c r="${ref}"${sa}><v>${c.v}</v></c>`;
          return `<c r="${ref}"${sa} t="inlineStr"><is><t xml:space="preserve">${esc(String(c.v))}</t></is></c>`;
        })
        .join("");
      const ht = row.height ? ` ht="${row.height}" customHeight="1"` : "";
      return `<row r="${r + 1}"${ht}>${cells}</row>`;
    })
    .join("");
  const cols = sheet.widths?.length
    ? `<cols>${sheet.widths
        .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
        .join("")}</cols>`
    : "";
  const pane = sheet.freezeRows
    ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${sheet.freezeRows}" topLeftCell="A${
        sheet.freezeRows + 1
      }" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
    : "";
  const merges = sheet.merges?.length
    ? `<mergeCells count="${sheet.merges.length}">${sheet.merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>`
    : "";
  const filter = sheet.autoFilter ? `<autoFilter ref="${sheet.autoFilter}"/>` : "";
  // Excel admite hasta 255 caracteres en una lista escrita en la regla.
  const lists = (sheet.validations ?? [])
    .map((v) => {
      const items: string[] = [];
      for (const item of v.list.map((x) => x.replace(/[,"]/g, " ").trim()).filter(Boolean)) {
        if ([...items, item].join(",").length > 250) break;
        items.push(item);
      }
      if (!items.length) return "";
      return `<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="${
        v.strict ? 1 : 0
      }" sqref="${v.range}"><formula1>${esc(`"${items.join(",")}"`)}</formula1></dataValidation>`;
    })
    .filter(Boolean);
  const validations = lists.length ? `<dataValidations count="${lists.length}">${lists.join("")}</dataValidations>` : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${pane}${cols}<sheetData>${rows}</sheetData>${filter}${merges}${validations}</worksheet>`;
}

/* ---------------------------------- Zip ---------------------------------- */

let crcTable: Uint32Array | null = null;
function crc32(data: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = crcTable[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Zip sin compresión («store»): suficiente para unos cuantos XML. */
function zip(files: { name: string; text: string }[]): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  for (const f of files) {
    const name = enc.encode(f.name);
    const data = enc.encode(f.text);
    const crc = crc32(data);

    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // nombres en UTF-8
    lv.setUint16(8, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    parts.push(local, data);

    const cd = new Uint8Array(46 + name.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    cd.set(name, 46);
    central.push(cd);

    offset += local.length + data.length;
  }

  const cdSize = central.reduce((s, c) => s + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const all = [...parts, ...central, end];
  const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  let pos = 0;
  for (const p of all) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

/** Arma el .xlsx de una hoja y lo devuelve listo para descargar. */
export function buildXlsx(sheet: XlsxSheet): Blob {
  const styles = new Styles();
  const ws = sheetXml(sheet, styles); // primero: registra los estilos que usa
  const files = [
    {
      name: "[Content_Types].xml",
      text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    },
    {
      name: "_rels/.rels",
      text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    },
    {
      name: "xl/workbook.xml",
      text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${esc(
        sheet.name.slice(0, 31),
      )}" sheetId="1" r:id="rId1"/></sheets>${
        sheet.autoFilter
          ? `<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">${esc(
              `'${sheet.name.slice(0, 31).replace(/'/g, "''")}'!${sheet.autoFilter
                .split(":")
                .map((c) => c.replace(/^([A-Z]+)(\d+)$/, "$$$1$$$2"))
                .join(":")}`,
            )}</definedName></definedNames>`
          : ""
      }</workbook>`,
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    },
    { name: "xl/styles.xml", text: styles.xml() },
    { name: "xl/worksheets/sheet1.xml", text: ws },
  ];
  const bytes = zip(files);
  return new Blob([bytes.buffer as ArrayBuffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}
