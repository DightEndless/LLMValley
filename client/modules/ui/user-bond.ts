import { el, select, textarea } from "./title-dom.ts";

export function defaultBond(count: number) {
  return count > 1 ? "远方的朋友" : "用户与 AI";
}

export function bondEditor(initial: string, update: (value: string) => void) {
  const choices = ["用户与 AI", "远方的朋友", "家人", "初次相识"];
  const preset = choices.includes(initial);
  const box = el("div", "", "user-bond");
  box.style.cssText = "display:grid;gap:6px;min-width:0";
  const custom = textarea(preset ? "" : initial, update, 200);
  custom.placeholder = "例如：我们是从小一起长大的邻居，搬家后一直有联系。";
  custom.setAttribute("aria-label","自定义关系");
  custom.style.cssText = "box-sizing:border-box;width:100%;font:inherit;resize:vertical";
  custom.hidden = preset;
  const menu = select(preset ? initial : "自定义", Object.fromEntries([...choices,"自定义"].map(v=>[v,v])), value=>{
    custom.hidden = value !== "自定义";
    update(custom.hidden ? value : custom.value);
  });
  menu.setAttribute("aria-label","与你的关系");
  box.append(menu,custom);
  return box;
}
