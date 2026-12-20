import type { InteractionSound } from "../audio/soundscape.ts";

const settle = "cubic-bezier(.18,.7,.21,1)";
export function canAnimate(): boolean {
  return !document.hidden && !!Element.prototype.animate && !matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** All cues originate from an explicit choice, never the game's background refresh. */
export function createJournalMotion(play: (kind: InteractionSound) => void) {
  let turning: Animation | undefined;
  let lastStitch: HTMLElement | undefined;

  function page(body: HTMLElement | null, backwards = false) {
    if (!body) return;
    play("page");
    turning?.cancel();
    if (!canAnimate()) return;
    const side = backwards ? -1 : 1;
    turning = body.animate([
      { opacity: .52, transformOrigin: backwards ? "right" : "left",
        transform: `perspective(950px) translateX(${side * 10}px) rotateY(${side * 12}deg)` },
      { opacity: 1, transformOrigin: backwards ? "right" : "left", transform: "none" },
    ], { duration: 260, easing: settle });
  }

  function card(el: HTMLElement | null, backwards = false) {
    if (!el) return;
    play("card");
    turning?.cancel();
    if (!canAnimate()) return;
    const side = backwards ? -1 : 1;
    turning = el.animate([
      { transform: `perspective(820px) rotateY(${side * -79}deg) scale(.9)`, opacity: .4 },
      { transform: `perspective(820px) rotateY(${side * 3}deg) scale(1)`, opacity: 1, offset: .78 },
      { transform: "none" },
    ], { duration: 345, easing: "cubic-bezier(.22,.65,.36,1)" });
  }

  function collect(el: HTMLElement | null) {
    if (!el) return;
    play("collect");
    if (!canAnimate()) return;
    el.animate([
      { transform: "translateY(-12px) rotate(-4deg) scale(1.08)", opacity: .6 },
      { transform: "translateY(2px) rotate(1deg) scale(.98)", opacity: 1, offset: .67 },
      { transform: "none" },
    ], { duration: 310, easing: settle });
  }

  // The title closet uses aria-pressed, while the studio uses .active. Check
  // after the click handlers have applied the actual selection, including layers.
  function bindCloset(root: HTMLElement) {
    const selected = (btn: HTMLElement) => btn.matches(".active, [aria-pressed=true]");
    root.addEventListener("click", event => {
      const btn = (event.target as Element).closest<HTMLElement>(
        ".lv-piece, [data-wardrobe-slot] button, button[data-aipreset]",
      );
      if (!btn) return;
      const wasSelected = selected(btn);
      requestAnimationFrame(() => {
        if (!btn.isConnected || wasSelected === selected(btn)) return;
        play("cloth");
        lastStitch?.remove();
        if (!canAnimate()) return;
        const edge = document.createElement("span");
        edge.className = "lv-stitched-edge";
        edge.ariaHidden = "true";
        btn.append(edge);
        lastStitch = edge;
        const stitch = edge.animate([
          { clipPath: "inset(0 100% 0 0)" },
          { clipPath: "inset(0)", offset: .64, opacity: 1 },
          { clipPath: "inset(0)", opacity: 0 },
        ], { duration: 490, easing: "ease-out" });
        stitch.onfinish = () => {
          edge.remove();
          if (lastStitch === edge) lastStitch = undefined;
        };
      });
    }, true);
  }
  return { page, card, collect, bindCloset };
}
