// Plain-text extraction for DOCX, PPTX and XLSX uploads.
//
// officeparser 6 and later return a document tree, not a string. The old call
// sites did String(result), which produced the literal text "[object Object]"
// for every Office upload. This helper is the one place that knows the
// library's shape, and it is covered by src/lib/office-text.test.ts.

export async function extractOfficeText(buffer: Buffer): Promise<string> {
  const officeparser = await import("officeparser");
  // Server-side parsing never fetches helper files from a CDN.
  const ast = await officeparser.parseOffice(buffer, { allowRemoteAssets: false });
  const output = await ast.to("text");
  return typeof output.value === "string" ? output.value : "";
}
