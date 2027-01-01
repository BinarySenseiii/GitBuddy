import { vi } from "vitest";
import { computePdfLayout, DEFAULT_PDF_TEMPLATE, PDF_TEMPLATE_PRESETS } from "../lib/pdfTemplate";
import { findPages, safeFilenameSegment, saveCanvasAsPolishedPdf } from "./exportPdf";

const pdfCalls = {
  ctor: [] as unknown[],
  addPage: 0,
  images: [] as { y: number; height: number; compression: unknown }[],
  texts: [] as string[],
  saved: [] as string[],
};

vi.mock("jspdf", () => ({
  jsPDF: class MockJsPDF {
    private pages = 1;
    constructor(opts: unknown) {
      pdfCalls.ctor.push(opts);
    }
    setFillColor() {}
    rect() {}
    setDrawColor() {}
    setLineWidth() {}
    line() {}
    setFont() {}
    setFontSize() {}
    setTextColor() {}
    text(str: string) {
      pdfCalls.texts.push(str);
    }
    addImage(_data: unknown, _format: string, _x: number, y: number, _w: number, height: number, _alias: unknown, compression: unknown) {
      pdfCalls.images.push({ y, height, compression });
    }
    saveGraphicsState() {}
    restoreGraphicsState() {}
    setGState() {}
    GState() {}
    addPage() {
      this.pages += 1;
      pdfCalls.addPage += 1;
    }
    getNumberOfPages() {
      return this.pages;
    }
    setPage() {}
    save(name: string) {
      pdfCalls.saved.push(name);
    }
  },
}));

/** A page whose rows are all busy, except the given ones, which are a single colour. */
function makeCanvas(width: number, height: number, calmRows: number[] = []): HTMLCanvasElement {
  const getImageData = (_x: number, top: number, w: number, h: number) => {
    const px = new Uint32Array(w * h);
    for (let y = 0; y < h; y++) {
      if (!calmRows.includes(top + y)) for (let x = 0; x < w; x += 2) px[y * w + x] = 1;
    }
    return { data: new Uint8ClampedArray(px.buffer), width: w, height: h };
  };
  return { width, height, getContext: () => ({ getImageData }) } as unknown as HTMLCanvasElement;
}

describe("safeFilenameSegment", () => {
  it("keeps safe characters", () => {
    expect(safeFilenameSegment("octo-cat_1")).toBe("octo-cat_1");
  });

  it("replaces unsafe characters and trims dashes", () => {
    expect(safeFilenameSegment("  a/b\\c?  ")).toBe("a-b-c");
  });

  it("falls back for empty input", () => {
    expect(safeFilenameSegment("")).toBe("export");
    expect(safeFilenameSegment("///")).toBe("export");
  });

  it("caps length at 80 characters", () => {
    expect(safeFilenameSegment("x".repeat(200))).toHaveLength(80);
  });
});

describe("findPages", () => {
  it("ends a page at the last gap that fits", () => {
    // An A4 page holds 1,693 px of a 1,200 px wide canvas.
    expect(findPages(makeCanvas(1200, 3000, [1300, 1500, 1800]), DEFAULT_PDF_TEMPLATE)).toEqual([
      { top: 0, bottom: 1500 },
      { top: 1500, bottom: 3000 },
    ]);
  });

  it("fills the page when there is no gap near its end", () => {
    expect(findPages(makeCanvas(1200, 3000, [200]), DEFAULT_PDF_TEMPLATE)[0]).toEqual({ top: 0, bottom: 1692 });
  });

  it("leaves out a last page that would be blank", () => {
    const margin = Array.from({ length: 100 }, (_, i) => 1650 + i);
    expect(findPages(makeCanvas(1200, 1750, margin), DEFAULT_PDF_TEMPLATE)).toEqual([{ top: 0, bottom: 1692 }]);
  });

  it("keeps everything on one page when it fits, and in resume mode", () => {
    expect(findPages(makeCanvas(1200, 1693), DEFAULT_PDF_TEMPLATE)).toHaveLength(1);
    expect(findPages(makeCanvas(1200, 9000), PDF_TEMPLATE_PRESETS.resume)).toEqual([{ top: 0, bottom: 9000 }]);
  });
});

describe("saveCanvasAsPolishedPdf", () => {
  const drawn: { top: number; height: number }[] = [];

  beforeEach(() => {
    pdfCalls.ctor = [];
    pdfCalls.addPage = 0;
    pdfCalls.images = [];
    drawn.length = 0;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: (...args: number[]) => drawn.push({ top: args[2], height: args[4] }),
    } as unknown as RenderingContext);
    pdfCalls.texts = [];
    pdfCalls.saved = [];
  });

  afterEach(() => vi.restoreAllMocks());

  it("slices tall canvases across multiple pages in report mode", async () => {
    await saveCanvasAsPolishedPdf(makeCanvas(1200, 4800), "report.pdf", {
      subtitle: "@octocat",
      template: DEFAULT_PDF_TEMPLATE,
    });
    expect(pdfCalls.ctor[0]).toEqual({ orientation: "portrait", unit: "mm", format: "a4" });
    expect(pdfCalls.addPage).toBe(2);
    expect(pdfCalls.images).toHaveLength(3);
    expect(pdfCalls.texts).toContain("Page 1 of 3");
    expect(pdfCalls.saved).toEqual(["report.pdf"]);
  });

  it.each([
    DEFAULT_PDF_TEMPLATE,
    { ...DEFAULT_PDF_TEMPLATE, paperSize: "letter", orientation: "landscape", margins: "wide", showHeader: false } as const,
  ])("keeps every slice inside the content area, without repeating or skipping rows", async (template) => {
    await saveCanvasAsPolishedPdf(makeCanvas(1200, 4800, [1400, 2500]), "report.pdf", { template });

    const { headerBand, innerH } = computePdfLayout(1200, 4800, template);
    for (const { y, height, compression } of pdfCalls.images) {
      expect(y).toBe(headerBand);
      expect(height).toBeLessThanOrEqual(innerH);
      expect(compression).toBe("FAST");
    }
    let next = 0;
    for (const { top, height } of drawn) {
      expect(top).toBe(next);
      next = top + height;
    }
    expect(next).toBe(4800);
  });

  it("fits tall canvases onto a single page in resume mode and respects toggles", async () => {
    await saveCanvasAsPolishedPdf(makeCanvas(1200, 4800), "resume.pdf", {
      template: {
        ...PDF_TEMPLATE_PRESETS.resume,
        paperSize: "letter",
        orientation: "landscape",
        showHeader: false,
        showPageNumbers: false,
        showWatermark: false,
      },
    });
    expect(pdfCalls.ctor[0]).toEqual({ orientation: "landscape", unit: "mm", format: "letter" });
    expect(pdfCalls.addPage).toBe(0);
    expect(pdfCalls.images).toHaveLength(1);
    expect(pdfCalls.texts).toEqual([]);
    expect(pdfCalls.saved).toEqual(["resume.pdf"]);
  });
});
