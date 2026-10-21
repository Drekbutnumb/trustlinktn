export function installCursor(opts) {
  if (location.protocol === "file:") return;
  if (window.__demoCursor) return;
  window.__demoCursor = true;
  const KEY = "__demo_cursor_pos";
  let pos = { x: opts.touch ? 187 : 720, y: opts.touch ? 600 : 520 };
  try {
    const stored = sessionStorage.getItem(KEY);
    if (stored) pos = JSON.parse(stored);
  } catch {}
  const arrow =
    '<svg xmlns="http://www.w3.org/2000/svg" width="26" height="34" viewBox="0 0 26 34" style="display:block;overflow:visible;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))">' +
    '<path d="M2 2 L2 25 L8 19.5 L12.6 30 L17 28 L12.4 17.8 L21 17.8 Z" fill="#14171c" stroke="#ffffff" stroke-width="2" stroke-linejoin="round"/></svg>';
  const finger =
    '<div style="width:34px;height:34px;border-radius:50%;background:rgba(20,23,28,.38);border:2px solid rgba(255,255,255,.9);box-shadow:0 2px 6px rgba(0,0,0,.3);transform:translate(-17px,-17px)"></div>';
  let box = null;
  let ringHost = null;
  let lastTop = -1;
  const mount = () => {
    if (box || !document.documentElement) return;
    box = document.createElement("div");
    box.id = "demo-cursor";
    box.setAttribute("popover", "manual");
    box.setAttribute("aria-hidden", "true");
    box.style.cssText =
      "position:fixed;inset:auto;left:0;top:0;margin:0;padding:0;border:0;background:transparent;overflow:visible;" +
      "width:0;height:0;pointer-events:none;color:inherit;transition:transform 30ms linear;will-change:transform;" +
      "view-transition-name:demo-cursor;";
    box.innerHTML = opts.touch ? finger : arrow;
    ringHost = document.createElement("div");
    ringHost.id = "demo-cursor-rings";
    ringHost.setAttribute("popover", "manual");
    ringHost.style.cssText =
      "position:fixed;inset:0;margin:0;padding:0;border:0;background:transparent;overflow:visible;pointer-events:none;width:0;height:0;";
    const style = document.createElement("style");
    style.textContent =
      "::view-transition-old(demo-cursor){display:none}::view-transition-new(demo-cursor){animation:none}" +
      "::view-transition-group(demo-cursor){animation:none}" +
      "@keyframes demo-ring{from{transform:translate(-50%,-50%) scale(.35);opacity:.55}to{transform:translate(-50%,-50%) scale(1.5);opacity:0}}";
    document.documentElement.append(style, ringHost, box);
    try {
      ringHost.showPopover();
      box.showPopover();
    } catch {}
    place();
    setInterval(() => {
      const top = document.querySelectorAll("dialog:modal, [popover]:popover-open").length;
      if (top !== lastTop) {
        lastTop = top;
        try {
          box.hidePopover();
          box.showPopover();
        } catch {}
      }
    }, 250);
  };
  const place = () => {
    if (box) box.style.transform = `translate(${pos.x}px, ${pos.y}px)`;
  };
  const save = () => {
    try {
      sessionStorage.setItem(KEY, JSON.stringify(pos));
    } catch {}
  };
  window.addEventListener(
    "mousemove",
    (e) => {
      pos = { x: e.clientX, y: e.clientY };
      mount();
      place();
      save();
    },
    true,
  );
  window.addEventListener(
    "mousedown",
    (e) => {
      mount();
      if (!ringHost) return;
      const ring = document.createElement("div");
      ring.style.cssText =
        `position:fixed;left:${e.clientX}px;top:${e.clientY}px;width:46px;height:46px;border-radius:50%;` +
        "border:3px solid rgba(231,0,19,.75);background:rgba(231,0,19,.12);pointer-events:none;" +
        "animation:demo-ring 520ms ease-out forwards;";
      ringHost.append(ring);
      setTimeout(() => ring.remove(), 600);
    },
    true,
  );
  const wait = () => {
    if (document.documentElement) mount();
    else requestAnimationFrame(wait);
  };
  wait();
  document.addEventListener("DOMContentLoaded", mount);
}

export function sessionBridge() {
  const get = (name) => {
    const hit = document.cookie.split("; ").find((c) => c.startsWith(name + "="));
    return hit ? decodeURIComponent(hit.slice(name.length + 1)) : null;
  };
  try {
    const mark = get("demo_mark") ?? "out";
    if (sessionStorage.getItem("demo_mark") === mark) return;
    sessionStorage.setItem("demo_mark", mark);
    if (mark !== "out") {
      localStorage.setItem("tl_session_hint", "1");
      const rt = get("demo_rt");
      if (rt) localStorage.setItem("tl_refresh_token", rt);
    } else {
      localStorage.removeItem("tl_session_hint");
      localStorage.removeItem("tl_refresh_token");
    }
  } catch {}
}

export function forceLightTheme() {
  try {
    localStorage.setItem("tl-theme", "light");
    localStorage.setItem("tl_theme", "light");
  } catch {}
}

export function hideDevPersonas() {
  const add = () => {
    if (!document.documentElement || document.getElementById("demo-hide-dev")) return;
    const st = document.createElement("style");
    st.id = "demo-hide-dev";
    st.textContent = '[data-testid="demo-personas"],[data-slot="demo-box"]{display:none!important}';
    document.documentElement.append(st);
  };
  add();
  document.addEventListener("DOMContentLoaded", add);
}
