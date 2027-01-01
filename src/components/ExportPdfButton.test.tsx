import { act, fireEvent, render, screen } from "@testing-library/react";
import { captureElementToCanvas, saveCanvasAsPolishedPdf } from "../utils/exportPdf";
import ExportPdfButton from "./ExportPdfButton";

vi.mock("../utils/exportPdf", () => ({
  captureElementToCanvas: vi.fn(),
  findPages: vi.fn(),
  saveCanvasAsPolishedPdf: vi.fn(),
}));

it("covers the page until the PDF is ready", async () => {
  let finish = () => {};
  vi.mocked(captureElementToCanvas).mockResolvedValue(document.createElement("canvas"));
  vi.mocked(saveCanvasAsPolishedPdf).mockReturnValue(new Promise((resolve) => (finish = resolve)));
  render(<ExportPdfButton targetRef={{ current: document.createElement("div") }} filename="octocat.pdf" />);

  fireEvent.click(screen.getByRole("button", { name: "Download PDF" }));
  expect(screen.getByRole("status")).toHaveTextContent("Preparing your PDF…");

  await vi.waitFor(() => expect(saveCanvasAsPolishedPdf).toHaveBeenCalled());
  await act(async () => finish());
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});
