    const WORKER_SCRAPE_BASE = "https://builder-market.yeupbe.workers.dev/scrape";
    const STORAGE_KEY = "ssr_builds_v2";
    const SORT_KEY = "ssr_builds_sort_v1";

    const CAR_TAGS = [
      "MATSUDOKI RUSE",
      "TOKAI PUBLIC A11",
      "TOKAI PUBLIC A20",
      "ROGUE DAJIBAN",
      "TAIKYU HUNTER 80",
      "FALCO CORONA",
      "TAIKYU RUNNER KAMINARI",
      "SAKURAI EIGHTY",
      "SAKURAI WEIGHTY",
      "KORUKU RE-Z F3",
      "SAKURAI HORIZON BN1",
      "SAKURAI WARBLER",
      "SAKURAI EIBLER",
      "LEISTUNG RL30",
      "BOKUSA BRC",
      "YAMAUCHI GEN V",
      "SAKURAI HORIZON BN4",
      "ROSENBERG RENNEN",
      "KORUKU RE-Z F4",
      "TAIKYU HYPRA",
    ];
    const STYLE_TAGS = ["MINIMAL", "MODDED", "RICED", "MOTORSPORTS"];
    const LIVERY_TAGS = ["NO LIVERY", "MINIMAL LIVERY", "MEDIUM LIVERY", "HIGH LIVERY", "MAX LIVERY"];
    const LEVEL_TAGS = ["UNDER LEVEL 5", "UNDER LEVEL 10", "UNDER LEVEL 20", "MAX LEVEL"];
    const TAG_GROUPS = [
      { key: "car", label: "Car", catLabel: "CARS", tags: CAR_TAGS, cls: "car" },
      { key: "style", label: "Style", catLabel: "STYLES", tags: STYLE_TAGS, cls: "style" },
      { key: "livery", label: "Livery", catLabel: "LIVERY", tags: LIVERY_TAGS, cls: "livery" },
      { key: "level", label: "Level", catLabel: "LEVELS", tags: LEVEL_TAGS, cls: "level" },
    ];
    const OTHER_GROUP = { key: "other", label: "Other", catLabel: "OTHER", cls: "other", custom: true };
    const CUSTOM_TAGS_KEY = "ssr_custom_tags_v1";

    function loadCustomTags() {
      const out = [];
      try {
        const raw = JSON.parse(localStorage.getItem(CUSTOM_TAGS_KEY) || "[]");
        let list = [];
        if (Array.isArray(raw)) list = raw;
        else if (raw && Array.isArray(raw.tags)) list = raw.tags;
        else if (raw && typeof raw === "object") {
          for (const v of Object.values(raw)) if (Array.isArray(v)) list = list.concat(v);
        }
        const builtin = TAG_GROUPS.flatMap((g) => g.tags);
        for (const t of list) {
          const tag = String(t || "").trim().replace(/\s+/g, " ").toUpperCase().slice(0, 24);
          if (!tag || out.includes(tag) || builtin.includes(tag)) continue;
          out.push(tag);
        }
      } catch {}
      return out;
    }
    let customTags = loadCustomTags();

    function saveCustomTags() {
      try { localStorage.setItem(CUSTOM_TAGS_KEY, JSON.stringify(customTags)); } catch {}
    }
    function allGroups() {
      return TAG_GROUPS.concat([OTHER_GROUP]);
    }
    function groupTags(g) {
      return g.custom ? customTags.slice() : g.tags;
    }
    function allTags() {
      return TAG_GROUPS.flatMap((g) => g.tags).concat(customTags);
    }
    function tagGroupOf(tag) {
      return TAG_GROUPS.find((g) => g.tags.includes(tag)) || null;
    }
    function addCustomTag(raw) {
      const tag = String(raw || "").trim().replace(/\s+/g, " ").toUpperCase();
      if (!tag) return { ok: false, error: "Type a tag name." };
      if (tag.length > 24) return { ok: false, error: "Use 24 characters or less." };
      if (allTags().some((t) => t.toLowerCase() === tag.toLowerCase())) {
        return { ok: false, error: "That tag already exists." };
      }
      customTags.push(tag);
      saveCustomTags();
      return { ok: true, tag };
    }
    function sanitizeTags(tags) {
      const usedGroups = new Set();
      const out = [];
      for (const t of Array.isArray(tags) ? tags : []) {
        const tag = String(t || "").trim();
        if (!tag) continue;
        const g = tagGroupOf(tag);
        if (g) {
          if (usedGroups.has(g.key)) continue;
          usedGroups.add(g.key);
          out.push(tag);
        } else if (!out.includes(tag)) {
          out.push(tag);
        }
      }
      return out;
    }
    function orderedTags(tags, includeCar) {
      const rankOf = (t) => {
        const g = tagGroupOf(t);
        const key = g ? g.key : "other";
        return { car: 0, style: 1, livery: 2, level: 3, other: 4 }[key];
      };
      return (Array.isArray(tags) ? tags : [])
        .filter((t) => {
          const g = tagGroupOf(t);
          return includeCar || !(g && g.key === "car");
        })
        .slice()
        .sort((a, b) => rankOf(a) - rankOf(b));
    }
    function titleFromAuthor(author) {
      const name = String(author || "").trim();
      if (!name || /staticshiftracing\.com/i.test(name)) return "Shared Build";
      return `${name}'s build`;
    }

    const FALLBACK_IMAGE =
      "data:image/svg+xml;utf8," +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="340" viewBox="0 0 800 340">
          <rect width="800" height="340" fill="#0e171e"/>
          <text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle"
                fill="#8fa5b5" font-family="Filson Pro, sans-serif" font-size="20">
            SSR BUILD PREVIEW UNAVAILABLE
          </text>
        </svg>`
      );

    /* Element refs */
    const buildsGrid    = document.getElementById("buildsGrid");
    const buildCount    = document.getElementById("buildCount");
    const favCount      = document.getElementById("favCount");
    const searchInput   = document.getElementById("searchInput");
    const sortSelect    = document.getElementById("sortSelect");
    const favFilterBtn  = document.getElementById("favFilterBtn");
    const tagsFilterBtn = document.getElementById("tagsFilterBtn");
    const tagFilterBar = document.getElementById("tagFilterBar");
    const tagFilterPill = document.getElementById("tagFilterPill");
    const tagFilterClearBtn = document.getElementById("tagFilterClearBtn");

    const addBuildBtn   = document.getElementById("addBuildBtn");
    const menuBtn       = document.getElementById("menuBtn");
    const menuBackdrop  = document.getElementById("menuBackdrop");
    const menuDropdown  = document.getElementById("menuDropdown");
    const menuRandom    = document.getElementById("menuRandom");
    const menuIO        = document.getElementById("menuIO");
    const menuClear     = document.getElementById("menuClear");

    const modal           = document.getElementById("buildModal");
    const modalImg        = document.getElementById("modalImg");
    const modalTitle      = document.getElementById("modalTitle");
    const modalAuthor     = document.getElementById("modalAuthor");
    const modalMeta       = document.getElementById("modalMeta");
    const modalNotes      = document.getElementById("modalNotes");
    const modalTags       = document.getElementById("modalTags");
    const modalUrlChip    = document.getElementById("modalUrl");
    const modalUrlText    = document.getElementById("modalUrlText");
    const modalCloseBtn   = document.getElementById("modalCloseBtn");
    const modalOpenAppBtn = document.getElementById("modalOpenAppBtn");
    const modalCopyBtn    = document.getElementById("modalCopyBtn");
    const modalEditBtn    = document.getElementById("modalEditBtn");
    const modalFavBtn     = document.getElementById("modalFavBtn");
    const modalDeleteBtn  = document.getElementById("modalDeleteBtn");

    const confirmModal     = document.getElementById("confirmModal");
    const confirmText      = document.getElementById("confirmText");
    const confirmCancelBtn = document.getElementById("confirmCancelBtn");
    const confirmOkBtn     = document.getElementById("confirmOkBtn");

    const addModal      = document.getElementById("addModal");
    const addCloseBtn   = document.getElementById("addCloseBtn");
    const buildForm     = document.getElementById("buildForm");
    const buildUrlInput = document.getElementById("buildUrlInput");
    const addStatus     = document.getElementById("addStatus");
    const addTagPicker  = document.getElementById("addTagPicker");
    const addTagCount   = document.getElementById("addTagCount");

    const editModal       = document.getElementById("editModal");
    const editCloseBtn    = document.getElementById("editCloseBtn");
    const editForm        = document.getElementById("editForm");
    const editAuthorInput = document.getElementById("editAuthorInput");
    const editNotesInput  = document.getElementById("editNotesInput");
    const editTagPicker   = document.getElementById("editTagPicker");
    const editTagCount    = document.getElementById("editTagCount");

    const tagFilterModal    = document.getElementById("tagFilterModal");
    const tagFilterCloseBtn = document.getElementById("tagFilterCloseBtn");
    const tagBrowseList     = document.getElementById("tagBrowseList");
    const tagSearchInput    = document.getElementById("tagSearchInput");

    const ioModal     = document.getElementById("ioModal");
    const ioCloseBtn  = document.getElementById("ioCloseBtn");
    const ioTextarea  = document.getElementById("ioTextarea");
    const exportBtn   = document.getElementById("exportBtn");
    const uploadBtn   = document.getElementById("uploadBtn");
    const downloadBtn = document.getElementById("downloadBtn");
    const importBtn   = document.getElementById("importBtn");
    const ioStatus    = document.getElementById("ioStatus");
    const fileInput   = document.getElementById("fileInput");

    const toastStack  = document.getElementById("toastStack");

    let activeBuildId = null;
    let editingBuildId = null;
    let importing = false;
    let searchQuery = "";
    let favOnly = false;
    let sortMode = localStorage.getItem(SORT_KEY) || "newest";
    let lastDeleted = null;
    let addSelectedTags = new Set();
    let editSelectedTags = new Set();
    let tagFilterQuery = "";
    let activeTagFilter = "";

    /* Dialog focus handling */
    const dialogStack = [];
    const dialogClosers = new Map();
    function focusableIn(root) {
      const nodes = root.querySelectorAll(
        'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      return Array.prototype.filter.call(nodes, (el) => el.offsetParent !== null || el === document.activeElement);
    }
    function isTextField(node) {
      if (!node) return false;
      const tag = node.tagName;
      if (tag === "TEXTAREA" || tag === "SELECT") return true;
      if (tag !== "INPUT") return false;
      const type = (node.getAttribute("type") || "text").toLowerCase();
      return !["button", "submit", "reset", "checkbox", "radio", "file", "range", "color", "hidden", "image"].includes(type);
    }
    function openDialog(el, focusTarget, opener) {
      if (el.classList.contains("open")) return;
      const from = opener || document.activeElement;
      dialogStack.push({ el, opener: from });
      el.classList.add("open");
      setTimeout(() => {
        if (!el.classList.contains("open")) return;
        // Never open a text field or textarea automatically (it pops up the keyboard)
        if (isTextField(focusTarget)) return;
        const target = focusTarget || focusableIn(el).find((n) => !isTextField(n)) || el;
        if (isTextField(target)) return;
        try { target.focus(); } catch {}
      }, 40);
    }
    function closeDialog(el) {
      if (!el.classList.contains("open")) return;
      el.classList.remove("open");
      const idx = dialogStack.map((d) => d.el).lastIndexOf(el);
      let opener = null;
      if (idx !== -1) {
        opener = dialogStack[idx].opener;
        dialogStack.splice(idx, 1);
      }
      if (opener && document.contains(opener) && typeof opener.focus === "function") {
        try { opener.focus({ preventScroll: true }); } catch { try { opener.focus(); } catch {} }
      }
    }

    /* Helpers */
    function makeId() {
      if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
      return `b_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    }

    function esc(str) {
      return String(str == null ? "" : str)
        .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    }

    function formatDate(ts) {
      if (!ts) return "";
      try {
        return new Date(ts).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
      } catch { return ""; }
    }

    function parseStrictBuildUrl(rawUrl) {
      const trimmed = (rawUrl || "").trim();
      if (!trimmed) return null;

      let candidate = trimmed;
      const md = candidate.match(/^\[[^\]]*\]\((https?:\/\/[^\s)]+)\)$/i);
      if (md) candidate = md[1];
      if (/^(?:www\.)?staticshiftracing\.com\/b\//i.test(candidate)) {
        candidate = `https://${candidate}`;
      }

      let parsed;
      try { parsed = new URL(candidate); } catch { return null; }

      if (!["http:", "https:"].includes(parsed.protocol)) return null;
      const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();
      if (host !== "staticshiftracing.com") return null;

      const match = parsed.pathname.match(/^\/b\/([A-Za-z0-9_-]+)\/?$/);
      if (!match || !match[1]) return null;

      return `https://www.staticshiftracing.com/b/${match[1]}/`;
    }

    function extractLinksFromInput(raw) {
      const text = (raw || "").trim();
      if (!text) return [];

      if (text.startsWith("[") || text.startsWith("{")) {
        try {
          const parsed = JSON.parse(text);
          const arr = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.builds) ? parsed.builds : null);
          if (arr) {
            return arr
              .map((x) => (typeof x === "string" ? x : x && x.url))
              .filter(Boolean);
          }
        } catch { /* not JSON, fall through */ }
      }

      return text.split(/\r?\n|\s+/).map((s) => s.trim()).filter(Boolean);
    }

    function buildSsrAppUrl(cleanUrl) {
      const parsed = new URL(cleanUrl);
      const path = parsed.pathname.endsWith("/") ? parsed.pathname : `${parsed.pathname}/`;
      return `intent://play-ssr${path}#Intent;scheme=play-ssr;package=com.timbojimbo.ssr;end`;
    }

    function openInSsrApp(cleanUrl) {
      window.location.href = buildSsrAppUrl(cleanUrl);
    }

    function setAddStatus(text, isError = false) {
      addStatus.textContent = text;
      addStatus.classList.toggle("error", isError);
    }
    function setIoStatus(text, isError = false) {
      ioStatus.textContent = text;
      ioStatus.classList.toggle("error", isError);
    }

    /* Toasts: stacked; important ones (Undo) stick at the top */
    const TOAST_MS = 3800;
    const TOAST_IMPORTANT_MS = 8000;
    function toastRingPath(w, h, r, sw) {
      const x = sw / 2, y = sw / 2, W = w - sw, H = h - sw;
      const rr = Math.min(r, W / 2, H / 2);
      return `M ${x + rr} ${y} H ${x + W - rr} A ${rr} ${rr} 0 0 1 ${x + W} ${y + rr} V ${y + H - rr} A ${rr} ${rr} 0 0 1 ${x + W - rr} ${y + H} H ${x + rr} A ${rr} ${rr} 0 0 1 ${x} ${y + H - rr} V ${y + rr} A ${rr} ${rr} 0 0 1 ${x + rr} ${y} Z`;
    }
    function showToast(text, actionLabel, onAction, durationMs, isError = false) {
      const important = !!(actionLabel && onAction);
      const ms = durationMs || (important ? TOAST_IMPORTANT_MS : TOAST_MS);
      const el = document.createElement("div");
      el.className = "toast" + (important ? " toast-important" : "") + (isError ? " toast-error" : "");
      el.style.setProperty("--toast-dur", `${ms}ms`);
      const textEl = document.createElement("span");
      textEl.className = "toast-text";
      textEl.textContent = text;
      el.appendChild(textEl);
      let timer = null;
      const remove = () => {
        clearTimeout(timer);
        el.classList.remove("show");
        setTimeout(() => el.remove(), 320);
      };
      const ring = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      ring.setAttribute("class", "toast-ring");
      ring.setAttribute("aria-hidden", "true");
      ring.setAttribute("focusable", "false");
      const ringPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
      ringPath.setAttribute("pathLength", "100");
      ring.appendChild(ringPath);
      el.appendChild(ring);
      if (important) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = actionLabel;
        btn.addEventListener("click", () => {
          remove();
          onAction();
        });
        el.appendChild(btn);
        toastStack.prepend(el);
      } else {
        toastStack.appendChild(el);
      }
      // Keep at most 4 toasts; drop the oldest normal one first
      const items = [...toastStack.children];
      while (items.length > 4) {
        const idx = items.findIndex((t) => !t.classList.contains("toast-important"));
        const drop = items.splice(idx === -1 ? 0 : idx, 1)[0];
        drop.remove();
      }
      void el.offsetWidth;
      const sw = 1.5;
      const w = el.clientWidth, h = el.clientHeight;
      ring.setAttribute("viewBox", `0 0 ${w} ${h}`);
      ringPath.setAttribute("d", toastRingPath(w, h, 11.25, sw));
      el.classList.add("show");
      timer = setTimeout(remove, ms);
    }

    /* Persistence */
    function normalizeBuild(b, index) {
      const clean = parseStrictBuildUrl(b && b.url);
      if (!clean) return null;
      const author = ((b && b.author) || "").trim() || "www.staticshiftracing.com";
      return {
        id: (b && b.id) || makeId(),
        url: clean,
        title: titleFromAuthor(author),
        author,
        image: ((b && b.image) || "").trim() || FALLBACK_IMAGE,
        favorite: !!(b && b.favorite),
        notes: (b && typeof b.notes === "string") ? b.notes : "",
        openCount: (b && Number(b.openCount)) || 0,
        lastOpenedAt: (b && Number(b.lastOpenedAt)) || 0,
        addedAt: (b && Number(b.addedAt)) || (Date.now() - index * 1000),
        tags: sanitizeTags(b && b.tags),
      };
    }

    function loadSavedBuilds() {
      try {
        const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
        if (!Array.isArray(raw)) return [];
        return raw.map((b, i) => normalizeBuild(b, i)).filter(Boolean);
      } catch { return []; }
    }
    let builds = loadSavedBuilds();

    function saveBuilds() {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(builds)); } catch {}
    }

    function findBuild(id) {
      return builds.find((b) => b.id === id) || null;
    }

    /* Sort + filter */
    function getVisibleBuilds() {
      const q = searchQuery;
      let list = builds.filter((b) => {
        if (favOnly && !b.favorite) return false;
        if (!q) return true;
        if (b.title.toLowerCase().includes(q)) return true;
        if (b.author.toLowerCase().includes(q)) return true;
        if (b.url.toLowerCase().includes(q)) return true;
        if (b.notes && b.notes.toLowerCase().includes(q)) return true;
        if (Array.isArray(b.tags) && b.tags.some((t) => t.toLowerCase().includes(q))) return true;
        return false;
      });

      const comparators = {
        newest:     (a, b) => (b.addedAt || 0) - (a.addedAt || 0),
        oldest:     (a, b) => (a.addedAt || 0) - (b.addedAt || 0),
        authorAZ:   (a, b) => a.author.localeCompare(b.author, undefined, { sensitivity: "base" }),
        authorZA:   (a, b) => b.author.localeCompare(a.author, undefined, { sensitivity: "base" }),
        tagAZ:      (a, b) => {
          const at = (a.tags || []).slice().sort()[0] || "~";
          const bt = (b.tags || []).slice().sort()[0] || "~";
          return at.localeCompare(bt, undefined, { sensitivity: "base" });
        },
        recentOpen: (a, b) => (b.lastOpenedAt || 0) - (a.lastOpenedAt || 0),
        mostOpened: (a, b) => (b.openCount || 0) - (a.openCount || 0),
      };
      const cmp = comparators[sortMode] || comparators.newest;

      return list.slice().sort(cmp);
    }

    /* Delete + undo */
    function deleteBuild(buildId) {
      const idx = builds.findIndex((b) => b.id === buildId);
      if (idx === -1) return;
      const removed = builds[idx];
      builds.splice(idx, 1);
      lastDeleted = { build: removed, index: idx };
      saveBuilds();
      renderBuilds();
      closeModal();
      showToast("Build deleted.", "Undo", undoDelete);
    }

    function undoDelete() {
      if (!lastDeleted) return;
      const { build, index } = lastDeleted;
      if (!builds.some((b) => b.id === build.id)) {
        builds.splice(Math.min(index, builds.length), 0, build);
        saveBuilds();
        renderBuilds();
        showToast("Build restored.");
      }
      lastDeleted = null;
    }

    function clearAllBuilds() {
      if (!builds.length) { showToast("No builds to delete."); return; }
      const count = builds.length;
      openConfirm({
        title: "Delete all builds?",
        text: `Delete all ${count} saved build${count === 1 ? "" : "s"}? This cannot be undone.`,
        okLabel: count === 1 ? "Delete build" : `Delete all ${count} builds`,
        opener: menuBtn,
        onConfirm: () => {
          builds = [];
          lastDeleted = null;
          saveBuilds();
          renderBuilds();
          showToast("All builds deleted.", null, null, 7000);
        },
      });
    }

    /* Scrape */
    async function scrapeMetadata(cleanUrl) {
      const fallbackAuthor = "www.staticshiftracing.com";
      const fallbackTitle  = "Shared Build";
      const base = {
        id: makeId(),
        url: cleanUrl,
        addedAt: Date.now(),
        favorite: false,
        notes: "",
        tags: [],
        openCount: 0,
        lastOpenedAt: 0,
      };
      try {
        const endpoint = `${WORKER_SCRAPE_BASE}?url=${encodeURIComponent(cleanUrl)}`;
        const response = await fetch(endpoint);
        const data = await response.json().catch(() => ({}));
        if (!response.ok || data.error) {
          throw new Error(data.error || `Request failed (${response.status})`);
        }
        if (data.status !== 200) {
          throw new Error(data.status === 404 ? "Build not found (404)" : "Build data unavailable");
        }
        const author = (data.author || "").trim() || fallbackAuthor;
        return {
          ...base,
          title:  titleFromAuthor(author),
          author,
          image:  (data.image  || "").trim() || FALLBACK_IMAGE,
        };
      } catch (err) {
        return {
          ...base,
          title: fallbackTitle,
          author: fallbackAuthor,
          image: FALLBACK_IMAGE,
          _error: err.message,
        };
      }
    }

    /* Menu */
    function openMenu() {
      menuBackdrop.classList.add("open");
      menuBtn.setAttribute("aria-expanded", "true");
    }
    function closeMenu() {
      menuBackdrop.classList.remove("open");
      menuBtn.setAttribute("aria-expanded", "false");
    }
    menuBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (menuBackdrop.classList.contains("open")) closeMenu();
      else openMenu();
    });
    menuBackdrop.addEventListener("click", (e) => {
      if (!menuDropdown.contains(e.target)) closeMenu();
    });

    /* Tags */
    function updateTagCount(el, set) {
      if (!el) return;
      el.textContent = `${set.size} selected`;
    }

    function createTagField(g, ctx) {
      const open = ctx.openKey === g.key;
      const tags = groupTags(g);
      const field = document.createElement("div");
      field.className = "tag-field";
      field.dataset.group = g.key;

      const row = document.createElement("div");
      row.className = "tag-field-row";

      const chosen = ctx.mode === "select" ? tags.filter((t) => ctx.selected.has(t)) : [];
      const replaced = !g.custom && chosen.length > 0;

      if (!replaced) {
        const pill = document.createElement("button");
        pill.type = "button";
        pill.className = "tag-cat";
        pill.setAttribute("aria-haspopup", "true");
        pill.setAttribute("aria-expanded", open ? "true" : "false");
        pill.setAttribute("aria-label", g.catLabel + " tags");
        const pillText = document.createElement("span");
        pillText.textContent = g.catLabel;
        const pillPlus = document.createElement("span");
        pillPlus.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"><path d="M12 5v14"/><path d="M5 12h14"/></svg>`;
        pill.append(pillText, pillPlus);
        pill.addEventListener("click", () => ctx.rerender(open ? null : g.key));
        row.appendChild(pill);
      }

      for (const tag of chosen) {
        const cls = g.cls && g.cls !== "car" ? " " + g.cls : "";
        let chip;
        if (g.custom) {
          chip = document.createElement("span");
          chip.className = "picker-chip on tag-picked" + cls;
        } else {
          chip = document.createElement("button");
          chip.type = "button";
          chip.className = "picker-chip on tag-picked clickable" + cls;
          chip.setAttribute("aria-haspopup", "true");
          chip.setAttribute("aria-expanded", open ? "true" : "false");
          chip.setAttribute("aria-label", g.catLabel + " tag: " + tag + ". Tap to change.");
          chip.addEventListener("click", () => ctx.rerender(open ? null : g.key));
        }
        chip.textContent = tag;
        row.appendChild(chip);
      }
      field.appendChild(row);
      if (!open) return field;

      const menu = document.createElement("div");
      menu.className = "tag-menu";
      const options = document.createElement("div");
      options.className = "tag-options";

      const pickTag = (tag) => {
        if (ctx.mode === "filter") {
          closeTagFilterModal();
          searchByTag(tag);
          return;
        }
        if (g.custom) {
          if (ctx.selected.has(tag)) ctx.selected.delete(tag);
          else ctx.selected.add(tag);
        } else {
          for (const other of tags) ctx.selected.delete(other);
          if (tag) ctx.selected.add(tag);
        }
        updateTagCount(ctx.countEl, ctx.selected);
        ctx.rerender(null);
      };

      if (ctx.mode === "select" && !g.custom) {
        const hasChosen = tags.some((t) => ctx.selected.has(t));
        const none = document.createElement("button");
        none.type = "button";
        none.className = "picker-chip" + (hasChosen ? "" : " on");
        none.textContent = "None";
        none.addEventListener("click", () => pickTag(""));
        options.appendChild(none);
      }
      if (g.custom && !tags.length) {
        const empty = document.createElement("p");
        empty.className = "tag-opt-empty";
        empty.textContent = "No custom tags yet.";
        menu.appendChild(empty);
      }
      for (const tag of tags) {
        const chip = document.createElement("button");
        chip.type = "button";
        const cls = g.cls && g.cls !== "car" ? " " + g.cls : "";
        const on = ctx.mode === "select" && ctx.selected.has(tag);
        chip.className = "picker-chip" + cls + (on ? " on" : "");
        chip.textContent = tag;
        chip.dataset.tag = tag;
        chip.title = ctx.mode === "filter" ? `Show builds tagged "${tag}"` : tag;
        chip.setAttribute("aria-pressed", on ? "true" : "false");
        chip.addEventListener("click", () => pickTag(tag));
        options.appendChild(chip);
      }
      menu.appendChild(options);

      if (g.custom) {
        const newRow = document.createElement("div");
        newRow.className = "tag-new-row";
        const newInput = document.createElement("input");
        newInput.type = "text";
        newInput.className = "tag-new-input";
        newInput.placeholder = "New tag…";
        newInput.maxLength = 24;
        newInput.setAttribute("aria-label", "New tag");
        const newBtn = document.createElement("button");
        newBtn.type = "button";
        newBtn.className = "tag-new-add";
        newBtn.textContent = "Add";
        const newErr = document.createElement("p");
        newErr.className = "tag-new-error";
        newErr.setAttribute("role", "alert");
        const submitNew = () => {
          const res = addCustomTag(newInput.value);
          if (!res.ok) { newErr.textContent = res.error; return; }
          showToast(`Tag "${res.tag}" added.`);
          if (ctx.mode === "select") {
            ctx.selected.add(res.tag);
            updateTagCount(ctx.countEl, ctx.selected);
            ctx.rerender(null);
          } else {
            ctx.rerender(g.key);
          }
        };
        newBtn.addEventListener("click", submitNew);
        newInput.addEventListener("keydown", (e) => {
          if (e.key === "Enter") { e.preventDefault(); submitNew(); }
        });
        newRow.append(newInput, newBtn);
        menu.append(newRow, newErr);
      }
      if (ctx.pendingMenus) ctx.pendingMenus.push(menu);
      else field.appendChild(menu);

      return field;
    }

    function renderTagPicker(container, selected, countEl, openKey) {
      container.innerHTML = "";
      const pendingMenus = [];
      for (const g of allGroups()) {
        container.appendChild(createTagField(g, {
          mode: "select",
          selected,
          countEl,
          openKey: openKey || null,
          pendingMenus,
          rerender: (key) => renderTagPicker(container, selected, countEl, key),
        }));
      }
      for (const menu of pendingMenus) container.appendChild(menu);
      updateTagCount(countEl, selected);
    }

    function renderTagBrowser(openKey) {
      tagBrowseList.innerHTML = "";
      const raw = (tagFilterQuery || "").trim();
      const q = raw.toLowerCase();

      if (q) {
        let found = 0;
        for (const g of allGroups()) {
          const matches = groupTags(g).filter((t) => t.toLowerCase().includes(q));
          if (!matches.length) continue;
          found += matches.length;
          const label = document.createElement("div");
          label.className = "picker-group-label";
          label.textContent = g.label;
          const chips = document.createElement("div");
          chips.className = "picker-chips";
          for (const tag of matches) {
            const cls = g.cls && g.cls !== "car" ? " " + g.cls : "";
            const chip = document.createElement("button");
            chip.type = "button";
            chip.className = "picker-chip" + cls;
            chip.textContent = tag;
            chip.title = `Show builds tagged "${tag}"`;
            chip.addEventListener("click", () => {
              closeTagFilterModal();
              searchByTag(tag);
            });
            chips.appendChild(chip);
          }
          tagBrowseList.append(label, chips);
        }
        if (!found) {
          const empty = document.createElement("p");
          empty.className = "picker-empty";
          empty.textContent = `No tags match "${raw}".`;
          tagBrowseList.appendChild(empty);
        }
        return;
      }

      const pendingMenus = [];
      for (const g of allGroups()) {
        tagBrowseList.appendChild(createTagField(g, {
          mode: "filter",
          openKey: openKey || null,
          pendingMenus,
          rerender: (key) => renderTagBrowser(key),
        }));
      }
      for (const menu of pendingMenus) tagBrowseList.appendChild(menu);
    }

    function openTagFilterModal() {
      closeMenu();
      tagFilterQuery = "";
      if (tagSearchInput) tagSearchInput.value = "";
      renderTagBrowser();
      openDialog(tagFilterModal, tagSearchInput);
      tagsFilterBtn.setAttribute("aria-expanded", "true");
    }
    function closeTagFilterModal() {
      closeDialog(tagFilterModal);
      tagsFilterBtn.setAttribute("aria-expanded", "false");
    }

    function renderTagFilterBar() {
      if (!tagFilterBar) return;
      if (!activeTagFilter) { tagFilterBar.hidden = true; return; }
      const grp = tagGroupOf(activeTagFilter);
      tagFilterPill.className = "tag-filter-pill" + (grp && grp.cls !== "car" ? " " + grp.cls : "");
      tagFilterPill.textContent = activeTagFilter;
      tagFilterBar.hidden = false;
    }

    function clearAllFilters() {
      searchQuery = "";
      searchInput.value = "";
      activeTagFilter = "";
      renderTagFilterBar();
      favOnly = false;
      favFilterBtn.classList.remove("active");
      favFilterBtn.setAttribute("aria-pressed", "false");
      renderBuilds();
    }

    function searchByTag(tag) {
      searchQuery = tag.toLowerCase();
      searchInput.value = tag;
      activeTagFilter = tag;
      renderTagFilterBar();
      favOnly = false;
      favFilterBtn.classList.remove("active");
      favFilterBtn.setAttribute("aria-pressed", "false");
      closeModal();
      renderBuilds();
      window.scrollTo({ top: 0, behavior: "auto" });
      showToast(`Showing builds tagged "${tag}".`);
    }

    function createTagChip(tag, clickable) {
      const el = document.createElement(clickable ? "button" : "span");
      if (clickable) el.type = "button";
      const grp = tagGroupOf(tag);
      el.className = "b-tag" + (grp && grp.cls !== "car" ? " " + grp.cls : "");
      el.textContent = tag;
      if (clickable) {
        el.title = `Find builds tagged "${tag}"`;
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          searchByTag(tag);
        });
      }
      return el;
    }

    /* Detail modal */
    function renderDetail(build) {
      modalTags.innerHTML = "";
      const tags = orderedTags(build.tags || [], true);
      if (tags.length) {
        for (const tag of tags) modalTags.appendChild(createTagChip(tag, true));
        modalTags.hidden = false;
      } else {
        modalTags.hidden = true;
      }

      modalImg.src = build.image || FALLBACK_IMAGE;
      modalImg.alt = build.title;
      modalImg.onerror = () => { modalImg.src = FALLBACK_IMAGE; };
      modalTitle.textContent = build.title;
      modalAuthor.textContent = "";
      modalAuthor.hidden = true;

      const metaParts = [];
      if (build.addedAt) metaParts.push(`Added ${formatDate(build.addedAt)}`);
      metaParts.push(`Opened ${build.openCount || 0} time${(build.openCount || 0) === 1 ? "" : "s"}`);
      modalMeta.textContent = metaParts.join(" · ");

      if (build.notes && build.notes.trim()) {
        modalNotes.textContent = build.notes.trim();
        modalNotes.hidden = false;
      } else {
        modalNotes.hidden = true;
      }

      const id = build.url.replace(/\/$/, "").split("/").pop();
      modalUrlText.textContent = id;
      modalUrlChip.title = build.url;
      const favLabel = build.favorite ? "Remove from favorites" : "Add to favorites";
      modalFavBtn.classList.toggle("fav-on", !!build.favorite);
      modalFavBtn.setAttribute("aria-pressed", build.favorite ? "true" : "false");
      modalFavBtn.setAttribute("aria-label", favLabel);
      modalFavBtn.title = favLabel;
    }

    const confirmTitle = document.getElementById("confirmTitle");
    let confirmAction = null;
    function openConfirm({ title, text, okLabel, opener, onConfirm }) {
      confirmTitle.textContent = title;
      confirmText.textContent = text;
      confirmOkBtn.textContent = okLabel;
      confirmAction = onConfirm;
      openDialog(confirmModal, confirmCancelBtn, opener);
    }
    function openDeleteConfirm() {
      const build = activeBuildId ? findBuild(activeBuildId) : null;
      if (!build) return;
      openConfirm({
        title: "Delete this build?",
        text: `"${build.title}" will be removed from your list. You can undo right after.`,
        okLabel: "Delete build",
        opener: modalDeleteBtn,
        onConfirm: () => deleteBuild(build.id),
      });
    }
    function closeDeleteConfirm() {
      confirmAction = null;
      closeDialog(confirmModal);
    }

    function openModal(buildId) {
      const build = findBuild(buildId);
      if (!build) return;
      activeBuildId = build.id;
      renderDetail(build);
      openDialog(modal, modalCloseBtn);
    }
    function closeModal() {
      closeDialog(modal);
      activeBuildId = null;
    }

    function markOpened(buildId) {
      const build = findBuild(buildId);
      if (!build) return null;
      build.openCount = (build.openCount || 0) + 1;
      build.lastOpenedAt = Date.now();
      saveBuilds();
      return build;
    }

    /* Edit modal */
    function openEditModal(buildId) {
      const build = findBuild(buildId);
      if (!build) return;
      editingBuildId = build.id;
      editAuthorInput.value = build.author;
      editNotesInput.value = build.notes || "";
      editSelectedTags = new Set(sanitizeTags(build.tags || []));
      renderTagPicker(editTagPicker, editSelectedTags, editTagCount);
      openDialog(editModal, editNotesInput);
    }
    function closeEditModal() {
      closeDialog(editModal);
      editingBuildId = null;
    }

    /* Add modal */
    function openAddModal() {
      closeMenu();
      setAddStatus("");
      buildUrlInput.value = "";
      addSelectedTags = new Set();
      renderTagPicker(addTagPicker, addSelectedTags, addTagCount);
      openDialog(addModal, buildUrlInput);
    }
    function closeAddModal() { closeDialog(addModal); }

    /* IO modal */
    function openIoModal() {
      closeMenu();
      setIoStatus("");
      ioTextarea.value = builds.map((b) => b.url).join("\n");
      openDialog(ioModal, ioCloseBtn);
    }
    function closeIoModal() {
      if (importing) return;
      closeDialog(ioModal);
    }

    /* Render */
    function createEmptyState(iconSvg, title, text, btnLabel, onClick) {
      const wrap = document.createElement("div");
      wrap.className = "empty-state";
      wrap.innerHTML = `${iconSvg}<h2>${esc(title)}</h2><p>${esc(text)}</p>`;
      if (btnLabel) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn-primary";
        btn.textContent = btnLabel;
        btn.addEventListener("click", onClick);
        wrap.appendChild(btn);
      }
      return wrap;
    }

    /* Favorite star reveal: stays visible for 5s after touch release or favorite toggle */
    const STAR_SHOW_MS = 5000;
    let starShowId = null;
    let starShowTimer = null;
    function scheduleStarHide() {
      clearTimeout(starShowTimer);
      starShowTimer = setTimeout(() => {
        starShowId = null;
        document.querySelectorAll(".card.star-show").forEach((c) => c.classList.remove("star-show"));
      }, STAR_SHOW_MS);
    }
    function hideOtherStars(keepCard) {
      document.querySelectorAll(".card.star-show").forEach((c) => {
        if (c !== keepCard) c.classList.remove("star-show");
      });
    }

    function createCard(build) {
      const card = document.createElement("article");
      card.className = "card";
      if (starShowId === build.id) card.classList.add("star-show");
      card.addEventListener("pointerdown", (e) => {
        if (e.pointerType === "mouse") return;
        clearTimeout(starShowTimer);
        hideOtherStars(card);
        starShowId = build.id;
        card.classList.add("star-show");
      });
      card.addEventListener("focusin", () => {
        if (starShowId && starShowId !== build.id) {
          clearTimeout(starShowTimer);
          hideOtherStars(null);
          starShowId = null;
        }
      });
      const releaseStar = (e) => {
        if (e && e.pointerType === "mouse") return;
        if (starShowId !== build.id) return;
        scheduleStarHide();
      };
      card.addEventListener("pointerup", releaseStar);
      card.addEventListener("pointercancel", releaseStar);
      card.addEventListener("pointerleave", releaseStar);

      const media = document.createElement("div");
      media.className = "card-media";

      const hit = document.createElement("button");
      hit.type = "button";
      hit.className = "card-hit";
      hit.setAttribute("aria-label", `View details for ${build.title}`);
      hit.addEventListener("click", (e) => {
        e.stopPropagation();
        openModal(build.id);
      });

      const img = document.createElement("img");
      img.className = "image";
      img.src = build.image || FALLBACK_IMAGE;
      img.alt = build.title;
      img.loading = "lazy";
      img.onerror = () => { img.src = FALLBACK_IMAGE; };

      const star = document.createElement("button");
      star.type = "button";
      star.className = "fav-star" + (build.favorite ? " on" : "");
      star.setAttribute("aria-pressed", build.favorite ? "true" : "false");
      star.setAttribute("aria-label", build.favorite ? "Remove from favorites" : "Add to favorites");
      star.title = build.favorite ? "Remove from favorites" : "Add to favorites";
      star.innerHTML = `<svg viewBox="0 0 24 24" fill="${build.favorite ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l2.9 5.9 6.5 0.9-4.7 4.6 1.1 6.5L12 17.8 6.2 20.9l1.1-6.5L2.6 9.8l6.5-0.9L12 3z"/></svg>`;
      star.addEventListener("click", (e) => {
        e.stopPropagation();
        build.favorite = !build.favorite;
        saveBuilds();
        clearTimeout(starShowTimer);
        starShowId = build.id;
        renderBuilds();
        scheduleStarHide();
        showToast(build.favorite ? "Added to favorites." : "Removed from favorites.");
      });

      media.append(img, hit, star);

      const carTag = (build.tags || []).find((t) => {
        const g = tagGroupOf(t);
        return g && g.key === "car";
      });
      if (carTag) {
        const carChip = createTagChip(carTag, true);
        carChip.classList.add("card-car");
        media.append(carChip);
      }

      const body = document.createElement("div");
      body.className = "card-body";

      const titleEl = document.createElement("h2");
      titleEl.className = "card-title";
      titleEl.textContent = build.title;
      titleEl.title = build.title;


      const tagsWrap = document.createElement("div");
      tagsWrap.className = "card-tags";
      const tags = orderedTags(build.tags || [], false);
      const shownTags = tags.slice(0, 3);
      for (const tag of shownTags) tagsWrap.appendChild(createTagChip(tag, true));
      if (tags.length > shownTags.length) {
        const more = document.createElement("span");
        more.className = "b-tag more";
        more.textContent = `+${tags.length - shownTags.length}`;
        more.title = tags.slice(3).join(", ");
        tagsWrap.appendChild(more);
      }
      if (shownTags.length) tagsWrap.style.marginTop = "6px";

      const actions = document.createElement("div");
      actions.className = "card-actions";

      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "btn-in";
      openBtn.textContent = "Open Build";
      openBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        markOpened(build.id);
        openInSsrApp(build.url);
      });

      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "mini-btn";
      copyBtn.title = "Copy link";
      copyBtn.setAttribute("aria-label", "Copy link");
      copyBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`;
      copyBtn.addEventListener("click", async (e) => {
        e.stopPropagation();
        const ok = await copyToClipboard(build.url);
        showToast(ok ? "Link copied." : "Unable to copy.");
      });

      actions.append(openBtn, copyBtn);
      body.append(titleEl);
      if (shownTags.length) body.append(tagsWrap);
      body.append(actions);
      card.append(media, body);

      const openDetail = () => openModal(build.id);
      card.addEventListener("click", openDetail);

      return card;
    }

    function renderBuilds() {
      const seen = new Set();
      builds = builds.filter((b) => {
        const clean = parseStrictBuildUrl(b.url);
        if (!clean || seen.has(clean)) return false;
        seen.add(clean);
        b.url = clean;
        return true;
      });

      const visible = getVisibleBuilds();
      const favTotal = builds.filter((b) => b.favorite).length;

      buildCount.textContent = (searchQuery || favOnly) ? `${visible.length}/${builds.length}` : String(builds.length);
      favCount.textContent = String(favTotal);

      buildsGrid.innerHTML = "";

      if (!builds.length) {
        buildsGrid.appendChild(createEmptyState(
          `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/></svg>`,
          "No builds yet",
          "Paste a Static Shift Racing build link to save it here for quick access.",
          "Add your first build",
          openAddModal
        ));
        saveBuilds();
        return;
      }

      if (!visible.length) {
        buildsGrid.appendChild(createEmptyState(
          `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>`,
          "No builds match",
          favOnly && !searchQuery ? "You have no favorite builds yet. Tap the star on a build to add one." :           "Try a different search or clear the filters.",
          "Clear filters",
          clearAllFilters
        ));
        saveBuilds();
        return;
      }

      const frag = document.createDocumentFragment();
      for (const build of visible) frag.appendChild(createCard(build));
      buildsGrid.appendChild(frag);
      saveBuilds();
    }

    /* Clipboard */
    async function copyToClipboard(text) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        try { await navigator.clipboard.writeText(text); return true; } catch {}
      }
      const helper = document.createElement("textarea");
      helper.value = text;
      helper.setAttribute("readonly", "");
      helper.style.position = "fixed";
      helper.style.opacity = "0";
      document.body.appendChild(helper);
      helper.select();
      helper.setSelectionRange(0, helper.value.length);
      let ok = false;
      try { ok = document.execCommand("copy"); } catch {}
      document.body.removeChild(helper);
      return ok;
    }

    /* Import logic */
    async function importLinks(rawText) {
      if (importing) return;
      const rawLinks = extractLinksFromInput(rawText);
      if (!rawLinks.length) {
        setIoStatus("Paste at least one link first.", true);
        return;
      }

      const existingUrls = new Set(builds.map((b) => parseStrictBuildUrl(b.url)));
      const seen = new Set();
      const toAdd = [];
      let invalid = 0, dupExisting = 0, dupInput = 0;

      for (const link of rawLinks) {
        const clean = parseStrictBuildUrl(link);
        if (!clean) { invalid++; continue; }
        if (existingUrls.has(clean)) { dupExisting++; continue; }
        if (seen.has(clean)) { dupInput++; continue; }
        seen.add(clean);
        toAdd.push(clean);
      }

      if (!toAdd.length) {
        setIoStatus(
          `Nothing to import. ${invalid} invalid, ${dupExisting} already saved, ${dupInput} duplicates.`,
          true
        );
        return;
      }

      importing = true;
      importBtn.disabled = true;
      exportBtn.disabled = true;
      uploadBtn.disabled = true;

      let added = 0, failed = 0;
      const total = toAdd.length;

      for (let i = 0; i < toAdd.length; i++) {
        const clean = toAdd[i];
        setIoStatus(`Importing ${i + 1}/${total}...`);
        const meta = await scrapeMetadata(clean);
        if (meta._error) {
          failed++;
        } else {
          builds.unshift(meta);
          added++;
        }
        saveBuilds();
        renderBuilds();
      }

      importing = false;
      importBtn.disabled = false;
      exportBtn.disabled = false;
      uploadBtn.disabled = false;

      const parts = [];
      parts.push(`Imported ${added} build${added === 1 ? "" : "s"}`);
      if (failed) parts.push(`${failed} had no data and were skipped`);
      if (invalid) parts.push(`${invalid} invalid`);
      if (dupExisting) parts.push(`${dupExisting} already saved`);
      if (dupInput) parts.push(`${dupInput} duplicates in input`);
      setIoStatus(parts.join(" · "));
      if (failed) showToast(`${failed} link${failed === 1 ? "" : "s"} had no data and were not added.`, null, null, 5000, true);
      ioTextarea.value = builds.map((b) => b.url).join("\n");
    }

    /* Wiring */
    dialogClosers.set(modal, closeModal);
    dialogClosers.set(confirmModal, closeDeleteConfirm);
    dialogClosers.set(addModal, closeAddModal);
    dialogClosers.set(editModal, closeEditModal);
    dialogClosers.set(tagFilterModal, closeTagFilterModal);
    dialogClosers.set(ioModal, closeIoModal);
    addBuildBtn.addEventListener("click", openAddModal);

    menuRandom.addEventListener("click", () => {
      closeMenu();
      if (!builds.length) { showToast("Add a build first."); return; }
      const pick = builds[Math.floor(Math.random() * builds.length)];
      markOpened(pick.id);
      openInSsrApp(pick.url);
    });
    menuIO.addEventListener("click", openIoModal);
    menuClear.addEventListener("click", () => { closeMenu(); clearAllBuilds(); });

    if (!["newest", "oldest", "authorAZ", "authorZA", "tagAZ", "recentOpen", "mostOpened"].includes(sortMode)) sortMode = "newest";
    sortSelect.value = sortMode;
    sortSelect.addEventListener("change", () => {
      sortMode = sortSelect.value;
      try { localStorage.setItem(SORT_KEY, sortMode); } catch {}
      renderBuilds();
    });

    searchInput.addEventListener("input", () => {
      searchQuery = searchInput.value.trim().toLowerCase();
      if (activeTagFilter) { activeTagFilter = ""; renderTagFilterBar(); }
      renderBuilds();
    });
    if (tagFilterClearBtn) tagFilterClearBtn.addEventListener("click", clearAllFilters);

    favFilterBtn.addEventListener("click", () => {
      favOnly = !favOnly;
      favFilterBtn.classList.toggle("active", favOnly);
      favFilterBtn.setAttribute("aria-pressed", favOnly ? "true" : "false");
      renderBuilds();
    });

    tagsFilterBtn.addEventListener("click", openTagFilterModal);
    tagFilterCloseBtn.addEventListener("click", closeTagFilterModal);
    tagFilterModal.addEventListener("click", (e) => { if (e.target === tagFilterModal) closeTagFilterModal(); });
    if (tagSearchInput) {
      tagSearchInput.addEventListener("input", () => {
        tagFilterQuery = tagSearchInput.value;
        renderTagBrowser();
      });
    }
    modalCloseBtn.addEventListener("click", closeModal);
    modal.addEventListener("click", (e) => { if (e.target === modal) closeModal(); });
    modalOpenAppBtn.addEventListener("click", () => {
      if (!activeBuildId) return;
      const build = markOpened(activeBuildId);
      if (build) openInSsrApp(build.url);
    });
    const copyActiveBuildLink = async () => {
      const build = activeBuildId ? findBuild(activeBuildId) : null;
      if (!build) return;
      const ok = await copyToClipboard(build.url);
      showToast(ok ? "Link copied." : "Unable to copy.");
    };
    modalCopyBtn.addEventListener("click", copyActiveBuildLink);
    modalUrlChip.addEventListener("click", copyActiveBuildLink);
    modalUrlChip.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); copyActiveBuildLink(); }
    });
    modalEditBtn.addEventListener("click", () => {
      if (activeBuildId) openEditModal(activeBuildId);
    });
    modalFavBtn.addEventListener("click", () => {
      const build = activeBuildId ? findBuild(activeBuildId) : null;
      if (!build) return;
      build.favorite = !build.favorite;
      saveBuilds();
      renderDetail(build);
      renderBuilds();
      showToast(build.favorite ? "Added to favorites." : "Removed from favorites.");
    });
    modalDeleteBtn.addEventListener("click", openDeleteConfirm);
    confirmCancelBtn.addEventListener("click", closeDeleteConfirm);
    confirmModal.addEventListener("click", (e) => { if (e.target === confirmModal) closeDeleteConfirm(); });
    confirmOkBtn.addEventListener("click", () => {
      const action = confirmAction;
      closeDeleteConfirm();
      if (action) action();
    });

    addCloseBtn.addEventListener("click", closeAddModal);
    addModal.addEventListener("click", (e) => { if (e.target === addModal) closeAddModal(); });

    editCloseBtn.addEventListener("click", closeEditModal);
    editModal.addEventListener("click", (e) => { if (e.target === editModal) closeEditModal(); });
    editForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const build = editingBuildId ? findBuild(editingBuildId) : null;
      if (!build) { closeEditModal(); return; }
      build.title = titleFromAuthor(build.author);
      build.notes = editNotesInput.value.trim();
      build.tags = sanitizeTags([...editSelectedTags]);
      saveBuilds();
      renderBuilds();
      if (activeBuildId === build.id) renderDetail(build);
      closeEditModal();
      showToast("Changes saved.");
    });

    ioCloseBtn.addEventListener("click", closeIoModal);
    ioModal.addEventListener("click", (e) => { if (e.target === ioModal) closeIoModal(); });

    /* Add build */
    buildForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const cleanUrl = parseStrictBuildUrl(buildUrlInput.value);
      if (!cleanUrl) {
        setAddStatus("Only staticshiftracing.com/b/####/ links are allowed.", true);
        return;
      }
      if (builds.some((b) => parseStrictBuildUrl(b.url) === cleanUrl)) {
        setAddStatus("That build is already in your list.");
        return;
      }

      setAddStatus("Fetching build info…");
      const newBuild = await scrapeMetadata(cleanUrl);
      if (newBuild._error) {
        setAddStatus(newBuild._error, true);
        showToast(newBuild._error, null, null, 4000, true);
        return;
      }
      newBuild.tags = sanitizeTags([...addSelectedTags]);
      builds.unshift(newBuild);
      saveBuilds();
      renderBuilds();

      setAddStatus(`Added "${newBuild.title}".`);
      showToast(`Added "${newBuild.title}".`);
      buildUrlInput.value = "";
      setTimeout(closeAddModal, 700);
    });

    /* Export / download / upload */
    exportBtn.addEventListener("click", async () => {
      const payload = builds.map((b) => b.url).join("\n");
      ioTextarea.value = payload;
      if (!builds.length) { setIoStatus("No builds to export.", true); return; }
      const ok = await copyToClipboard(payload);
      setIoStatus(
        ok
          ? `Exported ${builds.length} link${builds.length === 1 ? "" : "s"} and copied to clipboard.`
          : `Exported ${builds.length} link${builds.length === 1 ? "" : "s"} to the box above.`
      );
    });

    downloadBtn.addEventListener("click", () => {
      if (!builds.length) { setIoStatus("No builds to back up.", true); return; }
      try {
        const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), builds }, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        const date = new Date().toISOString().slice(0, 10);
        a.href = url;
        a.download = `ssr-builds-${date}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setIoStatus(`Downloaded backup with ${builds.length} build${builds.length === 1 ? "" : "s"}.`);
      } catch (err) {
        setIoStatus("Could not create the backup file.", true);
      }
    });

    uploadBtn.addEventListener("click", () => {
      if (importing) return;
      fileInput.value = "";
      fileInput.click();
    });
    fileInput.addEventListener("change", () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        ioTextarea.value = String(reader.result || "");
        setIoStatus(`Loaded "${file.name}". Press Import Links to add them.`);
      };
      reader.onerror = () => setIoStatus("Could not read that file.", true);
      reader.readAsText(file);
    });

    importBtn.addEventListener("click", () => importLinks(ioTextarea.value));

    /* Keyboard shortcuts */
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        const top = dialogStack[dialogStack.length - 1];
        if (top) {
          const close = dialogClosers.get(top.el);
          if (close) close();
          return;
        }
        if (menuBackdrop.classList.contains("open")) { closeMenu(); menuBtn.focus(); return; }
        return;
      }
      if (e.key === "Tab" && dialogStack.length) {
        const topEl = dialogStack[dialogStack.length - 1].el;
        const items = focusableIn(topEl);
        if (!items.length) { e.preventDefault(); return; }
        const first = items[0];
        const last = items[items.length - 1];
        const active = document.activeElement;
        if (!topEl.contains(active)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); return; }
        if (e.shiftKey && active === first) { e.preventDefault(); last.focus(); return; }
        if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); return; }
      }
      const tag = (e.target && e.target.tagName) || "";
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag) || e.ctrlKey || e.metaKey || e.altKey) return;
      const anyModalOpen = modal.classList.contains("open") || addModal.classList.contains("open")
        || editModal.classList.contains("open") || ioModal.classList.contains("open")
        || tagFilterModal.classList.contains("open");
      if (anyModalOpen) return;
      if (e.key === "/") {
        e.preventDefault();
        searchInput.focus();
      } else if (e.key.toLowerCase() === "n") {
        e.preventDefault();
        openAddModal();
      }
    });

    renderBuilds();
