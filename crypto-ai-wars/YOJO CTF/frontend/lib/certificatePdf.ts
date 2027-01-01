// Turns the certificate on the page into an A4 PDF file, in the browser: no library and no work for the server.
const SCALE = 3; // 3369 x 2382 pixels on A4, about 290 dots per inch

const dataUrl = async (url: string) => {
  const blob = await (await fetch(url)).blob();
  return new Promise<string>((ok, bad) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = bad; r.readAsDataURL(blob); });
};

/** The certificate's own font files, written into the drawing: a picture cannot use the fonts of the page. */
async function fontCss(markup: string): Promise<string> {
  const rules: { css: string; base: string }[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    let list: CSSRuleList;
    try { list = sheet.cssRules; } catch { continue; } // another site's style sheet
    for (const r of Array.from(list)) {
      if (!(r instanceof CSSFontFaceRule)) continue;
      const family = r.style.getPropertyValue("font-family").replace(/["']/g, "");
      if (markup.includes(family) && r.cssText.includes("url(")) rules.push({ css: r.cssText, base: sheet.href ?? location.href });
    }
  }
  const files = new Map<string, Promise<string>>();
  return (await Promise.all(rules.map(async ({ css, base }) => {
    const m = css.match(/url\(["']?([^"')]+)["']?\)/)!;
    const url = new URL(m[1], base).href;
    if (!files.has(url)) files.set(url, dataUrl(url));
    return css.replace(m[0], `url(${await files.get(url)})`);
  }))).join("\n");
}

export async function certificatePdf(svg: SVGSVGElement, fileName: string) {
  const { width, height } = svg.viewBox.baseVal;
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.setAttribute("width", String(width * SCALE));
  copy.setAttribute("height", String(height * SCALE));
  await Promise.all(Array.from(copy.querySelectorAll("image")).map(async (i) => i.setAttribute("href", await dataUrl(i.getAttribute("href")!))));
  const style = document.createElementNS("http://www.w3.org/2000/svg", "style");
  style.textContent = await fontCss(copy.outerHTML);
  copy.prepend(style);
  const src = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = width * SCALE; canvas.height = height * SCALE;
    const pen = canvas.getContext("2d")!;
    pen.drawImage(img, 0, 0);
    await new Promise((r) => setTimeout(r, 150)); // Safari paints the fonts and logos only on the second drawing
    pen.drawImage(img, 0, 0);
    const jpeg = await new Promise<Blob>((ok, bad) => canvas.toBlob((b) => (b ? ok(b) : bad(new Error("no picture"))), "image/jpeg", 0.93));
    const link = document.createElement("a");
    link.href = URL.createObjectURL(pdfPage(new Uint8Array(await jpeg.arrayBuffer()), canvas.width, canvas.height));
    link.download = fileName;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  } finally { URL.revokeObjectURL(src); }
}

/** The smallest valid PDF: one A4 landscape page filled by one JPEG. */
function pdfPage(jpeg: Uint8Array, w: number, h: number): Blob {
  const text = new TextEncoder(), parts: Uint8Array[] = [], at: number[] = [];
  let size = 0;
  const add = (p: string | Uint8Array) => { const b = typeof p === "string" ? text.encode(p) : p; parts.push(b); size += b.length; };
  const obj = (body: string, data?: Uint8Array) => {
    at.push(size);
    add(`${at.length} 0 obj\n${body}\n`);
    if (data) { add("stream\n"); add(data); add("\nendstream\n"); }
    add("endobj\n");
  };
  const draw = text.encode("q 841.89 0 0 595.28 0 0 cm /I Do Q");
  add("%PDF-1.4\n");
  obj("<</Type/Catalog/Pages 2 0 R>>");
  obj("<</Type/Pages/Kids[3 0 R]/Count 1>>");
  obj("<</Type/Page/Parent 2 0 R/MediaBox[0 0 841.89 595.28]/Resources<</XObject<</I 4 0 R>>>>/Contents 5 0 R>>");
  obj(`<</Type/XObject/Subtype/Image/Width ${w}/Height ${h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpeg.length}>>`, jpeg);
  obj(`<</Length ${draw.length}>>`, draw);
  const xref = size;
  add(`xref\n0 6\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts as BlobPart[], { type: "application/pdf" });
}
