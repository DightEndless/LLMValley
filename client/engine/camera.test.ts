import assert from "node:assert/strict";
import { test } from "node:test";
import { FarmCameraController } from "./camera.ts";

function camera() {
  const listeners = new Map<string, (event: any) => void>();
  const element = { clientWidth: 1366, clientHeight: 768,
    addEventListener: (name: string, handler: (event: any) => void) => listeners.set(name, handler),
    setPointerCapture: () => {}, hasPointerCapture: () => false };
  return { controller: new FarmCameraController(element as unknown as HTMLElement), listeners };
}

test("标题远景缓慢环绕，退出平滑推回农舍且不改变游戏地图视角协议", () => {
  const { controller } = camera();
  const before = controller.camera.position.clone();
  controller.setTitleMode(true, -5);
  controller.update(4);
  const far = controller.camera.position.clone();
  assert.ok(far.y > before.y * 1.8);
  assert.ok(controller.showingValley && controller.camera.near > 10);
  controller.update(4);
  assert.ok(controller.camera.position.distanceTo(far) > 0.1);
  const leaving = controller.camera.position.clone();
  controller.setTitleMode(false);
  assert.ok(controller.camera.position.equals(leaving), "切换本身不瞬移");
  controller.update(1 / 60);
  assert.ok(controller.camera.position.distanceTo(leaving) < 10);
  for (let i = 0; i < 600; i++) controller.update(1 / 60);
  assert.equal(controller.camera.near, 1);
  assert.equal(controller.showingValley, false);
  assert.deepEqual(controller.getViewState(), { x: 25, z: 12, zoom: 0.95 });
  assert.ok(Math.abs(controller.camera.position.y - 38 * 0.95) < 0.01);
});

test("标题期间不接受世界平移/滚轮，退出后恢复控制", () => {
  const { controller, listeners } = camera();
  controller.setTitleMode(true);
  const before = controller.getViewState();
  listeners.get("wheel")!({ deltaY: -100, preventDefault() {} });
  listeners.get("pointerdown")!({ button: 0, clientX: 100, clientY: 100, pointerId: 1 });
  listeners.get("pointermove")!({ clientX: 140, clientY: 140 });
  assert.deepEqual(controller.getViewState(), before);
  controller.setTitleMode(false);
  listeners.get("wheel")!({ deltaY: -100, preventDefault() {} });
  assert.ok(controller.getViewState().zoom < 0.95);
});

test("低动态偏好禁用环绕与推镜动画", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "matchMedia");
  Object.defineProperty(globalThis, "matchMedia", { configurable: true, value: () => ({ matches: true }) });
  try {
    const { controller } = camera();
    controller.setTitleMode(true);
    controller.update(1);
    const first = controller.camera.position.clone();
    controller.update(60);
    assert.ok(first.equals(controller.camera.position));
    controller.setTitleMode(false);
    controller.update(60);
    assert.ok(Math.abs(controller.camera.position.y - 38 * 0.95) < 0.01);
  } finally {
    if (original) Object.defineProperty(globalThis, "matchMedia", original);
    else Reflect.deleteProperty(globalThis, "matchMedia");
  }
});
