import { ValleyLight } from "../../engine/valley-light.ts";
import type { VoxelFarmRenderer } from "../../renderer.ts";

// A per-device preference: switching saves or residents must not affect it.
export function mountLightSwitch(view: VoxelFarmRenderer): void {
  const key = "ai-town:valley-light";
  const buttons = document.querySelectorAll<HTMLButtonElement>("[data-enhanced-light]");
  const available = ValleyLight.supported(view.renderer);
  let enabled = false;
  try { enabled = available && localStorage.getItem(key) === "1"; } catch { /* session only */ }
  function apply(): void {
    view.setEnhancedLight(enabled);
    for (const button of buttons) {
      button.disabled = !available;
      button.title = available ? "柔光与接触阴影 · 若画面卡顿可关闭" : "当前设备不支持柔光";
      button.textContent = available ? (enabled ? "柔光：开" : "柔光：关") : "柔光不可用";
      button.setAttribute("aria-pressed", String(enabled));
      button.classList.toggle("active", enabled);
    }
  }
  apply();
  for (const button of buttons) {
    button.addEventListener("click", () => {
      enabled = !enabled;
      apply();
      try { localStorage.setItem(key, enabled ? "1" : "0"); } catch { /* session only */ }
    });
  }
}
