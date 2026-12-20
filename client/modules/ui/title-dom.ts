import { onBackdropClick } from "./backdrop.ts";

// Small DOM helpers shared only by the standalone title surface. User text never becomes HTML.
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = "", className = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}
export function button(text: string, action: () => void, primary = false): HTMLButtonElement {
  const node = el("button", text, primary ? "lv-button lv-primary" : "lv-button");
  node.type = "button";
  node.addEventListener("click", action);
  return node;
}
export function field(text: string, control: HTMLElement): HTMLLabelElement {
  const label = el("label", "", "lv-field");
  label.append(el("span", text), control);
  return label;
}
export function input(value: string, update: (value: string) => void, maxLength = 120): HTMLInputElement {
  const node = el("input");
  node.type = "text";
  node.value = value;
  node.maxLength = maxLength;
  node.addEventListener("input", () => update(node.value));
  return node;
}
export function textarea(value: string, update: (value: string) => void, maxLength = 1000): HTMLTextAreaElement {
  const node = el("textarea");
  node.rows = 3;
  node.value = value;
  node.maxLength = maxLength;
  node.addEventListener("input", () => update(node.value));
  return node;
}
export function select<T extends string>(value: T, choices: Readonly<Record<T, string>>, update: (value: T) => void): HTMLSelectElement {
  const node = el("select");
  for (const [key, text] of Object.entries(choices)) {
    const option = el("option", String(text));
    option.value = key;
    node.append(option);
  }
  node.value = value;
  node.addEventListener("change", () => update(node.value as T));
  return node;
}
export function check(text: string, value: boolean, update: (value: boolean) => void): HTMLLabelElement {
  const node = el("input");
  node.type = "checkbox";
  node.checked = value;
  node.addEventListener("change", () => update(node.checked));
  const label = el("label", "", "lv-check");
  label.append(node, el("span", text));
  return label;
}
export function numberField(text: string, value: number, min: number, max: number, step: number, update: (value: number) => void): HTMLLabelElement {
  const node = el("input");
  node.type = "number";
  node.value = String(value);
  node.min = String(min);
  node.max = String(max);
  node.step = String(step);
  node.required = true;
  node.addEventListener("input", () => update(node.valueAsNumber));
  return field(text, node);
}
export function focusHeading(root: HTMLElement): void {
  const target = root.querySelector<HTMLElement>("[data-focus-heading]");
  if (target) { target.tabIndex = -1; target.focus(); }
}
export function heading(text: string): HTMLHeadingElement {
  const node = el("h2", text);
  node.dataset.focusHeading = "";
  return node;
}
export function factList(facts: ReadonlyArray<readonly [string, string]>): HTMLDListElement {
  const list = el("dl", "", "lv-facts");
  for (const [label, value] of facts) list.append(el("dt", label), el("dd", value));
  return list;
}

/** 站内风格确认弹窗（替代浏览器原生 window.confirm） */
export function showConfirmDialog(message: string, onConfirm: () => void, onCancel?: () => void): void {
  const backdrop = el("div", "", "lv-confirm-backdrop");
  backdrop.style.cssText =
    "position:fixed;inset:0;z-index:2200;display:flex;align-items:center;justify-content:center;background:rgba(28,18,10,0.58);padding:16px;";
  const dialog = el("div", "", "lv-confirm-dialog");
  dialog.setAttribute("role", "alertdialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.style.cssText =
    "width:min(420px,100%);background:#fbf4e4;color:#3d2817;border:2px solid #8a623c;border-radius:14px;box-shadow:0 18px 42px rgba(0,0,0,0.42);padding:20px 22px;display:flex;flex-direction:column;gap:14px;font-family:inherit;";
  const title = el("h3", "请确认操作");
  title.style.cssText = "margin:0;font-size:16px;font-weight:700;color:#4a2e18;";
  const body = el("p", message);
  body.style.cssText = "margin:0;font-size:14px;line-height:1.6;color:#543a24;";
  const actions = el("div", "", "lv-actions");
  actions.style.cssText = "display:flex;justify-content:flex-end;gap:10px;margin-top:4px;";
  const close = (confirmed: boolean): void => {
    backdrop.remove();
    window.removeEventListener("keydown", onKey);
    if (confirmed) onConfirm();
    else onCancel?.();
  };
  const onKey = (ev: KeyboardEvent): void => {
    if (ev.key === "Escape" && !ev.isComposing && ev.keyCode !== 229 && !ev.repeat) { ev.preventDefault(); close(false); }
  };
  const cancelBtn = button("取消", () => close(false));
  const okBtn = button("确定", () => close(true), true);
  actions.append(cancelBtn, okBtn);
  dialog.append(title, body, actions);
  backdrop.append(dialog);
  onBackdropClick(backdrop, () => close(false));
  window.addEventListener("keydown", onKey);
  document.body.append(backdrop);
  okBtn.focus();
}
