/// <reference types="@figma/plugin-typings" />

figma.showUI(__html__, {
  width: 920,
  height: 680,
  title: "Fisheye Studio",
});

async function exportSelection() {
  const selection = figma.currentPage.selection;

  if (selection.length === 0) {
    figma.ui.postMessage({ type: "no-selection" });
    return;
  }

  const node = selection[0] as SceneNode & { width: number; height: number };

  try {
    const bytes = await (node as ExportMixin).exportAsync({
      format: "PNG",
      constraint: { type: "SCALE", value: 1 },
    });

    figma.ui.postMessage({
      type: "selection",
      bytes: Array.from(bytes),
      width: Math.round(node.width),
      height: Math.round(node.height),
      name: node.name,
    });
  } catch {
    figma.ui.postMessage({ type: "no-selection" });
  }
}

exportSelection();

figma.on("selectionchange", () => {
  exportSelection();
});

figma.ui.on("message", async (msg) => {
  if (msg.type === "apply") {
    const bytes = new Uint8Array(msg.bytes as number[]);
    const image = figma.createImage(bytes);

    const rect = figma.createRectangle();
    rect.resize(msg.width as number, msg.height as number);

    const sel = figma.currentPage.selection;
    if (sel.length > 0) {
      const ref = sel[0] as SceneNode & { x: number; y: number; width: number };
      rect.x = ref.x + ref.width + 24;
      rect.y = (ref as SceneNode & { y: number }).y;
    } else {
      rect.x = figma.viewport.center.x - (msg.width as number) / 2;
      rect.y = figma.viewport.center.y - (msg.height as number) / 2;
    }

    rect.fills = [{ type: "IMAGE", scaleMode: "FILL", imageHash: image.hash }];
    rect.name = `Fisheye — ${msg.lensType as string}`;

    figma.currentPage.appendChild(rect);
    figma.currentPage.selection = [rect];
    figma.viewport.scrollAndZoomIntoView([rect]);

    figma.ui.postMessage({ type: "applied", name: rect.name });
  }

  if (msg.type === "close") {
    figma.closePlugin();
  }
});
