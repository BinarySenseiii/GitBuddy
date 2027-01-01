import { usePdfCapture } from "../stores/pdfCapture";
import {
  computePdfLayout,
  DEFAULT_PDF_TEMPLATE,
  type PdfTemplateSettings,
} from "../lib/pdfTemplate";

/**
 * Sanitize a string for use as a filename segment.
 */
export function safeFilenameSegment(name: string | null | undefined): string {
  if (!name || typeof name !== "string") return "export";
  const s = name.replace(/[^a-z0-9-_]+/gi, "-").replace(/^-+|-+$/g, "");
  return s.slice(0, 80) || "export";
}

const PDF_MAX_CANVAS_EDGE = 8192;
/**
 * A canvas taller than 65,535 px comes out blank. The limit here is a bit lower, because
 * the copy html2canvas draws can be slightly taller than the page.
 */
const CAPTURE_MAX_CANVAS_EDGE = 65_000;

/** 1×1 transparent PNG — avoids html-to-image rejecting failed image fetches */
const IMAGE_PLACEHOLDER =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

/** Wait until all <img> descendants have finished loading (avatars, etc.). */
function waitForImages(container: HTMLElement) {
  const imgs = container.querySelectorAll("img");
  return Promise.all(
    Array.from(imgs).map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete && img.naturalWidth > 0) {
            resolve();
            return;
          }
          const done = () => resolve();
          img.addEventListener("load", done, { once: true });
          img.addEventListener("error", done, { once: true });
        })
    )
  );
}

function assertCanvasExportable(canvas: HTMLCanvasElement) {
  if (!canvas || canvas.width < 2 || canvas.height < 2) {
    throw new Error("Capture produced an empty image");
  }
  try {
    canvas.toDataURL("image/png", 0.92);
  } catch {
    throw new Error(
      "Cannot export this page to PDF (blocked image). Try refreshing the page."
    );
  }
}

/** html2canvas options; `foreignObjectRendering` helps Recharts/SVG render correctly */
function buildHtml2CanvasOptions(
  backgroundColor: string,
  pixelRatio: number,
  fontCss: string,
  extra: { foreignObjectRendering?: boolean } = {}
) {
  const { foreignObjectRendering = true } = extra;
  return {
    scale: pixelRatio,
    useCORS: true,
    allowTaint: false,
    logging: false,
    backgroundColor,
    imageTimeout: 25000,
    width: 1200,
    windowWidth: 1200,
    foreignObjectRendering,
    onclone(clonedDoc: Document, clonedEl: HTMLElement) {
      // The copy is drawn as an image, which can't use the page's fonts unless they are inside it.
      const fonts = clonedDoc.createElement("style");
      fonts.textContent = fontCss;
      clonedEl.prepend(fonts);
    },
  };
}

/**
 * Full-size canvas of a DOM node (for preview + PDF).
 * Primary: html2canvas + foreignObject (reliable for Recharts/SVG + real pixels).
 * Fallback: raster path, then html-to-image without forced width/height (avoids empty foreignObject).
 */
export async function captureElementToCanvas(
  element: HTMLElement | null
): Promise<HTMLCanvasElement> {
  if (!element) {
    throw new Error("Nothing to capture");
  }

  const bgPrimary = getComputedStyle(document.documentElement)
    .getPropertyValue("--bg-primary")
    .trim();
  const backgroundColor =
    bgPrimary && bgPrimary !== "" ? bgPrimary : "#0a0c10";

  const originalStyles = {
    position: element.style.position,
    top: element.style.top,
    left: element.style.left,
    width: element.style.width,
    zIndex: element.style.zIndex,
    margin: element.style.margin,
    padding: element.style.padding,
    backgroundColor: element.style.backgroundColor,
  };

  const bodyOverflow = document.body.style.overflow;
  const scrollX = window.scrollX;
  const scrollY = window.scrollY;

  try {
    // Force a clean state at the top for fixed capture
    window.scrollTo(0, 0);
    document.body.style.overflow = "hidden";

    element.classList.add("pdf-capture-active");
    // Counting numbers jump to their final value.
    usePdfCapture.getState().setCapturing(true);
    // The UI scales with screen size; PDFs always render at the base size.
    document.documentElement.style.fontSize = "16px";
    element.scrollTop = 0;

    // Small delay for layout recalculation
    await new Promise<void>((r) => requestAnimationFrame(() => r()));
    await waitForImages(element);
    await new Promise((r) => setTimeout(r, 150));

    // High quality fixed ratio for 1200px, less only for pages too tall for one canvas
    const pixelRatio = Math.min(2, CAPTURE_MAX_CANVAS_EDGE / element.scrollHeight);

    const { getFontEmbedCSS } = await import("html-to-image");
    const fontCss = await getFontEmbedCSS(element);

    try {
      const html2canvasModule = await import("html2canvas");
      const html2canvas = html2canvasModule.default;

      let canvas;
      try {
        canvas = await html2canvas(
          element,
          buildHtml2CanvasOptions(backgroundColor, pixelRatio, fontCss, {
            foreignObjectRendering: true,
          })
        );
      } catch (e1) {
        console.warn("html2canvas (foreignObject) failed, retrying raster…", e1);
        try {
          canvas = await html2canvas(
            element,
            buildHtml2CanvasOptions(backgroundColor, pixelRatio, fontCss, {
              foreignObjectRendering: false,
            })
          );
        } catch (e2) {
          console.warn(
            "html2canvas (raster) failed, last html2canvas attempt…",
            e2
          );
          canvas = await html2canvas(
            element,
            buildHtml2CanvasOptions(
              backgroundColor,
              Math.min(1.25, pixelRatio),
              fontCss,
              {
                foreignObjectRendering: true,
              }
            )
          );
        }
      }

      assertCanvasExportable(canvas);
      return canvas;
    } catch (e) {
      console.warn("html2canvas failed:", e);
    }

    try {
      const htmlToImageModule = await import("html-to-image");
      const toCanvas = htmlToImageModule.toCanvas;
      const opts = {
        pixelRatio,
        backgroundColor,
        width: 1200,
        cacheBust: true,
        fontEmbedCSS: fontCss,
        imagePlaceholder: IMAGE_PLACEHOLDER,
        fetchRequestInit: { mode: "cors" as const, credentials: "omit" as const },
      };

      const canvas = await toCanvas(element, opts);
      assertCanvasExportable(canvas);
      return canvas;
    } catch (e) {
      console.warn("html-to-image (natural size) failed:", e);
    }

    try {
      const htmlToImageModule = await import("html-to-image");
      const toCanvas = htmlToImageModule.toCanvas;
      const height = Math.max(
        1,
        element.scrollHeight,
        element.offsetHeight,
        element.clientHeight
      );

      const lastCanvas = await toCanvas(element, {
        width: 1200,
        height,
        pixelRatio,
        backgroundColor,
        cacheBust: true,
        fontEmbedCSS: fontCss,
        imagePlaceholder: IMAGE_PLACEHOLDER,
        fetchRequestInit: { mode: "cors" as const, credentials: "omit" as const },
      });
      assertCanvasExportable(lastCanvas);
      return lastCanvas;
    } catch (e) {
      console.warn("html-to-image capture failed:", e);
      throw e;
    }
  } catch (e) {
    console.error(e);
    throw new Error("Could not capture the page");
  } finally {
    element.classList.remove("pdf-capture-active");
    usePdfCapture.getState().setCapturing(false);
    document.documentElement.style.fontSize = "";
    Object.assign(element.style, originalStyles);
    document.body.style.overflow = bodyOverflow;
    window.scrollTo(scrollX, scrollY);
  }
}

/** One page's part of the canvas, shrunk if it is too tall for jsPDF. */
function cutSlice(canvas: HTMLCanvasElement, top: number, bottom: number): HTMLCanvasElement {
  const height = bottom - top;
  const scale = Math.min(1, PDF_MAX_CANVAS_EDGE / height);
  const slice = document.createElement("canvas");
  slice.width = Math.max(1, Math.round(canvas.width * scale));
  slice.height = Math.round(height * scale);
  slice.getContext("2d")?.drawImage(canvas, 0, top, canvas.width, height, 0, 0, slice.width, slice.height);
  return slice;
}

/** How many times the colour changes along each row: 0 is a gap between cards. */
function rowChanges({ data, width, height }: ImageData): number[] {
  const px = new Uint32Array(data.buffer);
  return Array.from({ length: height }, (_, y) => {
    let changes = 0;
    for (let x = y * width + 1; x < (y + 1) * width; x++) if (px[x] !== px[x - 1]) changes++;
    return changes;
  });
}

/** The rows on each page. A page ends at the calmest row in its last third, so cards and text aren't cut in half. */
export function findPages(canvas: HTMLCanvasElement, template: PdfTemplateSettings): { top: number; bottom: number }[] {
  const { innerW, innerH } = computePdfLayout(canvas.width, canvas.height, template);
  const pageHeight = Math.floor((innerH * canvas.width) / innerW);
  const ctx = canvas.getContext("2d");
  const pages = [];
  let top = 0;
  while (ctx && template.layout !== "resume" && canvas.height - top > pageHeight) {
    const from = top + Math.floor((pageHeight * 2) / 3);
    const changes = rowChanges(ctx.getImageData(0, from, canvas.width, top + pageHeight - from));
    const bottom = from + changes.lastIndexOf(Math.min(...changes));
    pages.push({ top, bottom });
    top = bottom;
  }
  const rest = canvas.height - top;
  const isBlank = pages.length > 0 && rowChanges(ctx!.getImageData(0, top, canvas.width, rest)).every((n) => n === 0);
  if (!isBlank) pages.push({ top, bottom: canvas.height });
  return pages;
}

/**
 * Builds a styled PDF from a canvas using the selected template settings.
 */
export interface PdfOptions {
  subtitle?: string;
  template?: PdfTemplateSettings;
}

export async function saveCanvasAsPolishedPdf(
  canvas: HTMLCanvasElement,
  filename: string,
  options: PdfOptions = {}
): Promise<void> {
  const { subtitle = "", template = DEFAULT_PDF_TEMPLATE } = options;

  const jspdfModule = await import("jspdf");
  const jsPDF = jspdfModule.jsPDF;

  const layout = computePdfLayout(canvas.width, canvas.height, template);

  const pdf = new jsPDF({
    orientation: template.orientation,
    unit: "mm",
    format: template.paperSize,
  });

  const { pageW, pageH, marginX, headerBand, drawX, drawY, drawW } = layout;

  const drawBaseFill = () => {
    pdf.setFillColor(250, 251, 253);
    pdf.rect(0, 0, pageW, pageH, "F");
  };

  const drawHeader = () => {
    if (!template.showHeader) return;
    const textY = Math.max(8, headerBand - 5);
    pdf.setFillColor(88, 166, 255);
    pdf.rect(0, 0, pageW, 3.5, "F");
    pdf.setDrawColor(218, 226, 238);
    pdf.setLineWidth(0.15);
    pdf.line(marginX, headerBand - 1, pageW - marginX, headerBand - 1);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.setTextColor(66, 74, 88);
    pdf.text("GitBuddy", marginX, textY);
    if (subtitle) {
      pdf.setFontSize(7.4);
      pdf.setTextColor(108, 116, 132);
      const short =
        subtitle.length > 92 ? `${subtitle.slice(0, 89)}…` : subtitle;
      pdf.text(short, pageW - marginX, textY, { align: "right" });
    }
  };

  const drawWatermark = () => {
    if (!template.showWatermark) return;
    pdf.saveGraphicsState();
    pdf.setGState(pdf.GState({ opacity: 0.1 }));
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(36);
    pdf.setTextColor(128, 128, 128);
    pdf.text("GitBuddy", pageW / 2, pageH / 2 + 6, { align: "center", angle: 32 });
    pdf.restoreGraphicsState();
    pdf.setFont("helvetica", "normal");
  };

  findPages(canvas, template).forEach(({ top, bottom }, i) => {
    if (i > 0) pdf.addPage();
    drawBaseFill();
    const height = ((bottom - top) * drawW) / canvas.width;
    pdf.addImage(cutSlice(canvas, top, bottom), "PNG", drawX, drawY, drawW, height, undefined, "FAST");
    drawHeader();
    drawWatermark();
  });

  if (template.showPageNumbers) {
    const totalPages = pdf.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      pdf.setPage(i);
      pdf.setFontSize(7);
      pdf.setTextColor(128, 134, 145);
      pdf.text(`Page ${i} of ${totalPages}`, pageW / 2, pageH - 4, {
        align: "center",
      });
    }
  }

  pdf.save(filename);
}

/**
 * One-shot export (no preview).
 */
export async function exportElementToPdf(
  element: HTMLElement,
  filename = "export.pdf",
  options: PdfOptions = {}
): Promise<void> {
  const canvas = await captureElementToCanvas(element);
  await saveCanvasAsPolishedPdf(canvas, filename, options);
}