import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = join(dirname(fileURLToPath(import.meta.url)), "..");

function openBrowser(url: string): void {
  if (process.platform === "win32") {
    spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore" }).unref();
  } else if (process.platform === "darwin") {
    spawn("open", [url], { detached: true, stdio: "ignore" }).unref();
  } else {
    spawn("xdg-open", [url], { detached: true, stdio: "ignore" }).unref();
  }
}

async function main(): Promise<void> {
  console.log("============================================================");
  console.log("  拉拉米山谷 · LLM Valley 本地启动器");
  console.log("============================================================");
  console.log("  [1] 正常启动（真模型，按配置调用 API）");
  console.log("  [2] 免费观光启动（假 LLM，不花 API 费用）");
  console.log("============================================================");

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await new Promise<string>((resolve) => {
    rl.question("请选择启动模式 [1/2，直接回车默认 1]: ", (ans) => {
      rl.close();
      resolve(ans.trim());
    });
  });

  const args = [join(rootDir, "src", "serve.ts"), "--auto-port"];
  if (answer !== "2") {
    args.push("--live");
  }

  console.log("");
  console.log("正在启动本地服务，就绪后会自动打开浏览器...");
  console.log("如需关闭服务，可在网页「设置 → 控制台与费用」点击「保存并关闭后端」，或在此窗口按 Ctrl+C。");
  console.log("");

  const child = spawn(process.execPath, args, {
    cwd: rootDir,
    stdio: ["inherit", "pipe", "inherit"],
  });

  let opened = false;
  child.stdout?.on("data", (chunk: Buffer) => {
    const text = chunk.toString("utf8");
    process.stdout.write(text);
    if (!opened) {
      const match = text.match(/http:\/\/127\.0\.0\.1:\d+/);
      if (match) {
        opened = true;
        openBrowser(match[0]);
      }
    }
  });

  child.on("exit", (code) => {
    process.exit(code ?? 0);
  });
}

void main();
