// The 3D models and canvases draw with the same colour tokens as globals.css.
import { useEffect, useState } from "react";

export type Palette = ReturnType<typeof readPalette>;

export function readPalette() {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(name).trim();
  return {
    light: document.documentElement.getAttribute("data-theme") !== "dark",
    lime: v("--lime"), toxic: v("--toxic"), emerald: v("--emerald"), moss: v("--moss"), spark: v("--spark"), pale: v("--pale"),
  };
}

/** Changes when the light / dark button is pressed, so a canvas can redraw in the new colours. */
export function useThemeName(): string {
  const [name, setName] = useState("");
  useEffect(() => {
    const el = document.documentElement;
    const read = () => setName(el.getAttribute("data-theme") || "light");
    read();
    const mo = new MutationObserver(read);
    mo.observe(el, { attributes: true, attributeFilter: ["data-theme"] });
    return () => mo.disconnect();
  }, []);
  return name;
}
