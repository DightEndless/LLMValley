// A drag across siblings can produce a click on their common ancestor.
export function onBackdropClick(root: HTMLElement | null, close: () => void): void {
  if (!root) return;
  let pressed = false;
  root.addEventListener("pointerdown", e => {
    pressed = e.isPrimary && e.button === 0 && e.target === root;
  }, true);
  root.addEventListener("pointercancel", () => { pressed = false; });
  root.addEventListener("pointerup", e => {
    pressed = pressed && e.target === root;
  }, true);
  root.addEventListener("click", e => {
    const dismiss = pressed && e.target === root;
    pressed = false;
    if (dismiss) close();
  });
}
