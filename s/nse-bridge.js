/* ==========================================================================
   NSE Cloud <-> OmniClip Seamless Bridge & Dual Theme Layer
   ========================================================================== */
(function () {
  if (window.__nseOmniBridge) return;
  window.__nseOmniBridge = true;

  let exportMode = "cloud"; // "cloud" | "download"
  let pendingFile = null;
  let importedOnce = false;
  const blobUrlMap = new Map();

  /* 1. Track all Blob URLs created by OmniClip for instant zero-copy capture */
  const origCreateObjUrl = URL.createObjectURL.bind(URL);
  URL.createObjectURL = function (obj) {
    const url = origCreateObjUrl(obj);
    if (obj instanceof Blob) blobUrlMap.set(url, obj);
    return url;
  };

  async function forwardBlobToParent(href, fileName) {
    const captured = blobUrlMap.get(href);
    const blob = captured || (await (await fetch(href)).blob());
    window.parent.postMessage(
      {
        type: "NSE_EXPORT_READY",
        blob,
        fileName: fileName || "video_edited.mp4",
        mode: "cloud",
      },
      "*"
    );
  }

  function isVideoExportAnchor(anchor) {
    if (!anchor) return false;
    const href = anchor.href || "";
    const dlName = anchor.download || "";
    if (!href.startsWith("blob:")) return false;
    const mapped = blobUrlMap.get(href);
    return (
      /\.(mp4|webm|mov|mkv)$/i.test(dlName) ||
      Boolean(mapped && /^video\//i.test(mapped.type || ""))
    );
  }

  /* 2. Intercept programmatic and user-clicked MP4 downloads inside iframe */
  const origAnchorClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    const isInIframe = window.self !== window.top;
    if (isInIframe && exportMode === "cloud" && !this.__nseBypass && isVideoExportAnchor(this)) {
      forwardBlobToParent(this.href, this.download).catch(() => {
        this.__nseBypass = true;
        origAnchorClick.call(this);
      });
      return;
    }
    return origAnchorClick.call(this);
  };

  document.addEventListener(
    "click",
    (e) => {
      if (window.self === window.top || exportMode !== "cloud") return;
      const a = e.target && e.target.closest ? e.target.closest("a[href^='blob:']") : null;
      if (a && !a.__nseBypass && isVideoExportAnchor(a)) {
        e.preventDefault();
        e.stopPropagation();
        forwardBlobToParent(a.href, a.download).catch(() => {
          a.__nseBypass = true;
          origAnchorClick.call(a);
        });
      }
    },
    true
  );

  /* 3. Recursive DOM + Shadow DOM lookup (OmniClip uses Lit Web Components) */
  function queryAllDeep(selector, root = document) {
    const out = [];
    const walk = (node) => {
      if (!node) return;
      try {
        if (node.querySelectorAll) {
          node.querySelectorAll(selector).forEach((el) => out.push(el));
        }
      } catch (_) {}
      const children = node.children || node.childNodes || [];
      for (let i = 0; i < children.length; i++) {
        const ch = children[i];
        if (ch && ch.shadowRoot) walk(ch.shadowRoot);
        if (ch && ch.nodeType === 1) walk(ch);
      }
    };
    walk(root);
    return out;
  }

  function tryInjectVideoIntoOmniClip(file) {
    if (!file) return false;
    const inputs = queryAllDeep('input[type="file"]');
    const targetInput =
      inputs.find((inp) => !inp.accept || /video|\*/i.test(inp.accept)) || inputs[0];

    if (targetInput) {
      try {
        const dt = new DataTransfer();
        dt.items.add(file);
        targetInput.files = dt.files;
        targetInput.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
        targetInput.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
        return true;
      } catch (_) {}
    }
    return false;
  }

  function showLoadPill(file) {
    let pill = document.getElementById("nse-import-pill");
    if (!pill) {
      pill = document.createElement("button");
      pill.id = "nse-import-pill";
      pill.type = "button";
      pill.style.cssText =
        "position:fixed;bottom:18px;right:18px;z-index:2147483640;padding:10px 16px;border-radius:999px;" +
        "border:1px solid rgba(255,255,255,0.18);background:rgba(15,23,42,0.92);color:#fff;font-weight:700;" +
        "font-size:12.5px;cursor:pointer;box-shadow:0 12px 32px rgba(0,0,0,0.45);backdrop-filter:blur(16px);" +
        "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;";
      document.body.appendChild(pill);
    }
    pill.textContent = `Import "${file.name}" to Media`;
    pill.onclick = () => {
      if (tryInjectVideoIntoOmniClip(file)) {
        pill.textContent = "Loaded into Media!";
        setTimeout(() => pill.remove(), 1800);
      } else {
        pill.textContent = "Open Media tab first, then click again";
      }
    };
  }

  function attemptAutoImport(file) {
    pendingFile = file;
    importedOnce = false;
    let tries = 0;
    const timer = setInterval(() => {
      tries++;
      if (importedOnce || tries > 24) {
        clearInterval(timer);
        if (!importedOnce && pendingFile) showLoadPill(pendingFile);
        return;
      }
      if (tryInjectVideoIntoOmniClip(pendingFile)) {
        importedOnce = true;
        clearInterval(timer);
        const oldPill = document.getElementById("nse-import-pill");
        if (oldPill) oldPill.remove();
        window.parent.postMessage({ type: "NSE_VIDEO_IMPORTED" }, "*");
      }
    }, 650);
  }

  /* 4. Dual Theme Styling (Dark Obsidian / White Liquid Glass) */
  function applyTheme(theme) {
    let st = document.getElementById("nse-omni-theme");
    if (!st) {
      st = document.createElement("style");
      st.id = "nse-omni-theme";
      document.head.appendChild(st);
    }
    if (theme === "light") {
      st.textContent = `
        html {
          filter: invert(0.92) hue-rotate(180deg);
          background: #f8fafc !important;
        }
        video, canvas, img {
          filter: invert(1) hue-rotate(180deg) !important;
        }
        ::-webkit-scrollbar { width: 6px; height: 6px; }
        ::-webkit-scrollbar-thumb { background: rgba(15, 23, 42, 0.25); border-radius: 99px; }
      `;
    } else {
      st.textContent = `
        html, body {
          background: #0a0b0e !important;
          font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, sans-serif !important;
        }
        ::-webkit-scrollbar { width: 6px; height: 6px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.16); border-radius: 99px; }
        ::-webkit-scrollbar-thumb:hover { background: rgba(0, 212, 216, 0.55); }
      `;
    }
  }

  /* 5. Parent Window Message Listener */
  window.addEventListener("message", (e) => {
    const msg = e.data;
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "NSE_SET_THEME") {
      applyTheme(msg.theme || "dark");
    } else if (msg.type === "NSE_SET_EXPORT_MODE") {
      exportMode = msg.mode === "download" ? "download" : "cloud";
    } else if (msg.type === "NSE_IMPORT_VIDEO" && msg.file) {
      attemptAutoImport(msg.file);
    }
  });

  applyTheme("dark");
  if (window.self !== window.top) {
    window.parent.postMessage({ type: "NSE_OMNI_BRIDGE_READY" }, "*");
  }
})();
