import { onBackdropClick } from "./backdrop.ts";

export function setupPhoneMenu(diary: () => void, paired = true) {
  const row = document.querySelector<HTMLElement>(".hud-top-row")!;
  const toggle = document.createElement("button");
  toggle.id = "phone-menu-toggle";
  toggle.className = "hud-btn";
  toggle.innerHTML = '<img class="ui-ico" src="/assets/ui/bag.png" alt="">菜单';
  toggle.setAttribute("aria-haspopup","dialog");
  row.append(toggle);
  const menu = document.createElement("dialog");
  menu.id = "phone-menu";
  menu.setAttribute("aria-label","小镇菜单");
  menu.innerHTML = '<header>小镇菜单<button aria-label="收起菜单">×</button></header><div></div>';
  document.body.append(menu);
  const grid = menu.querySelector("div")!;
  const journal = document.createElement("button");
  journal.className = "hud-btn";
  journal.innerHTML = '<img class="ui-ico" src="/assets/ui/diary.png" alt="">日记';
  journal.onclick = diary;
  const controls = ["#btn-pause","#btn-speed-toggle","#btn-save","#btn-handbook",
    "#btn-char-studio","diary","#btn-trace-drawer","#btn-catchup-digest","#btn-photo-mode",
    "#btn-audio-toggle","[data-enhanced-light]","#btn-pure"];
  const desktop = ["#btn-desktop-companion","[data-enhanced-light]","#btn-trace-drawer","#btn-catchup-digest","#btn-photo-mode","#btn-audio-toggle",
    "#btn-pure","#btn-conn-status","#btn-hud-return-title"];
  for (const id of paired ? controls : desktop) {
    const button = id === "diary" ? journal : row.querySelector<HTMLButtonElement>(id);
    if (!button) continue; // Optional lighting control depends on the renderer build.
    button.classList.remove("hide-sm");
    grid.append(button);
  }
  if (!paired) {
    toggle.lastChild!.textContent = "更多";
    const compact = window.matchMedia("(max-width: 1080px)");
    const tiny = window.matchMedia("(max-width: 820px)");
    const movable = ["btn-handbook","btn-chat-drawer","btn-char-studio","btn-save","btn-manage-modal"]
      .map(id => document.getElementById(id)!);
    function arrange() {
      for (const [index,button] of movable.entries()) {
        button.classList.remove("hide-sm");
        if (tiny.matches || (compact.matches && (index === 0 || index === 2))) grid.append(button);
        else row.insertBefore(button,toggle);
      }
    }
    compact.addEventListener("change",arrange);
    tiny.addEventListener("change",arrange);
    arrange();
  }
  toggle.onclick = () => menu.showModal();
  onBackdropClick(menu, () => menu.close());
  menu.addEventListener("click", e => {
    if ((e.target as Element).closest("button")) menu.close();
  }, true);
}

export function setupPhone() {
  const tabs = document.querySelector<HTMLElement>("#link-tabs")!;
  const [server, phone] = tabs.querySelectorAll("button");
  const form = document.querySelector<HTMLElement>("#conn-form")!;
  const panel = document.querySelector<HTMLElement>("#link-phone")!;
  const note = panel.querySelector("strong")!;
  const network = panel.querySelector("select")!;
  const qr = panel.querySelector("img")!;
  const button = panel.querySelector("button")!;
  let timer = 0, generation = 0;
  function close() {
    generation++;
    window.clearTimeout(timer);
    qr.removeAttribute("src");
    qr.hidden = true;
  }
  async function update(action = "") {
    const id = ++generation;
    window.clearTimeout(timer);
    button.disabled = true;
    try {
      if(action==="start"&&network.value==="quick")note.textContent="正在建立临时隧道…";
      const response = await fetch("/api/desktop/phone", action ? {
        method:"POST", body:JSON.stringify({ action, address:network.value })
      } : {});
      const data = await response.json();
      if (id !== generation) return;
      if (data.error) throw Error(data.error);
      const previous = network.value;
      network.replaceChildren(...data.choices.map((i: { name:string; address:string }) =>
        new Option(i.name + " · " + i.address, i.address, false, i.address === previous)));
      network.add(new Option("公网 · Cloudflare 临时隧道","quick",false,previous==="quick"));
      const remote=()=> (data.address||network.value)==="quick";
      const warning=panel.querySelector("p")!;
      const explain=()=>{
        warning.textContent=(remote()?"流量经 Cloudflare 转发，临时地址断开后失效。":"只在可信家庭网络使用，局域网连接未加密。")+"仅限本人扫码，可控制游戏、查看记录和触发付费操作。";
        if(!data.address&&data.active)note.textContent=remote()?"手机可用移动网络扫码":"选择与手机相同的网络";
      };
      network.onchange=explain;
      const sharing = Boolean(data.address);
      network.hidden = sharing || !data.active || !network.length;
      qr.hidden = !data.qr;
      if (data.qr && qr.src !== data.qr) qr.src = data.qr;
      note.textContent = data.paired ? "手机已连接 · " + (remote()?"公网":data.address) :
        sharing&&!data.expires?"正在建立临时隧道…":
        sharing ? (remote()?"打开山谷 APP 扫码 · ":"用同一 Wi-Fi 下的手机扫码 · ") + Math.max(0, Math.ceil((data.expires-Date.now())/1000)) + " 秒" :
        !data.active ? "进入本机小镇后即可配对" : !network.length ? "未找到家庭网络，请检查 Wi-Fi 连接" : "选择与手机相同的网络";
      explain();
      button.textContent = sharing ? (data.paired ? "断开手机" : "取消配对") : "生成二维码";
      button.disabled = !sharing && (!data.active || !network.length);
      button.onclick = () => void update(sharing ? "stop" : "start");
      if (sharing) timer = window.setTimeout(() => void update(), 1000);
    } catch (e) {
      if (id !== generation) return;
      note.textContent = String(e);
      button.disabled = false;
      button.textContent = "刷新状态";
      button.onclick = () => void update();
    }
  }
  function select(mobile:boolean) {
    close();
    form.hidden = mobile;
    panel.hidden = !mobile;
    server!.setAttribute("aria-pressed",String(!mobile));
    phone!.setAttribute("aria-pressed",String(mobile));
    if (mobile) void update();
  }
  server!.onclick = () => select(false);
  phone!.onclick = () => select(true);
  return { close, open(remote:boolean) {
    tabs.hidden = remote || !("chrome" in window && "webview" in (window.chrome as object));
    select(false);
  }};
}
