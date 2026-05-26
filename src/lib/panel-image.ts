import panel1 from "@/assets/panel-1.jpg";
import panel2 from "@/assets/panel-2.jpg";
import panel3 from "@/assets/panel-3.jpg";

const PANEL_IMAGES = [panel1, panel2, panel3];

export function panelImageFor(idOrUrl: string | string[] | undefined | null, fallbackKey?: string): string {
  if (Array.isArray(idOrUrl) && idOrUrl.length > 0) {
    const first = idOrUrl[0];
    if (first?.startsWith("http") || first?.startsWith("blob:") || first?.startsWith("data:")) return first;
  }
  // Hash the key to pick a deterministic image
  const key = (fallbackKey ?? (typeof idOrUrl === "string" ? idOrUrl : "")) || "x";
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return PANEL_IMAGES[h % PANEL_IMAGES.length];
}
