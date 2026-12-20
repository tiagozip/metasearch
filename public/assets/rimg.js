const ENGINES = ["yandex", "bing", "tineye"];
const PAGE_STEP = 20;

const CAMERA = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 7h1a2 2 0 0 0 2-2a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1a2 2 0 0 0 2 2h1a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2"/><circle cx="12" cy="13" r="3"/></svg>`;
const CLOSE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>`;

const h = (tag, props = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...kids.flat().filter((k) => k != null && k !== false));
  return el;
};

const safe = (u) => (/^https?:\/\//i.test(u || "") ? u : "");

export const isImageUrl = (q) =>
  /^https?:\/\/\S+\.(?:jpe?g|png|webp|gif|avif|bmp)(?:[?#]\S*)?$/i.test(q);

const upload = async (file, signal) => {
  let body = file;
  if (file.size > 600_000) {
    const bitmap = await createImageBitmap(file).catch(() => null);
    if (bitmap) {
      const scale = Math.min(
        1,
        Math.sqrt(1e6 / (bitmap.width * bitmap.height)),
      );
      const canvas = new OffscreenCanvas(
        Math.round(bitmap.width * scale),
        Math.round(bitmap.height * scale),
      );
      canvas
        .getContext("2d")
        .drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.9, 0.8, 0.7]) {
        body = await canvas.convertToBlob({ type: "image/jpeg", quality });
        if (body.size <= 600_000) break;
      }
    }
  }
  const res = await fetch("/rimg/up", {
    method: "POST",
    signal,
    headers: { "content-type": body.type },
    body,
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok || !out.id) throw new Error(out.error || "upload failed");
  return out.id;
};

const go = (q) => {
  location.href = `/?q=${encodeURIComponent(q)}`;
};

export function attachImageSearch(bar, input) {
  if (bar.querySelector(".rimg-btn")) return;
  const picker = h("input", {
    type: "file",
    accept: "image/png,image/jpeg,image/webp,image/gif,image/avif,image/bmp",
    hidden: true,
  });
  const btn = h("button", {
    type: "button",
    class: "rimg-btn",
    title: "search by image",
    "aria-label": "search by image",
  });
  btn.innerHTML = CAMERA;
  btn.onclick = () => picker.click();

  let chip = null;
  let chipQuery = "";
  const dropChip = () => {
    chip?.remove();
    chip = null;
    chipQuery = "";
    input.placeholder = "search…";
  };
  const showChip = (src, { query = "", pending = false, onClear } = {}) => {
    chip?.remove();
    const clear = h("button", {
      type: "button",
      class: "rimg-qchip-x",
      "aria-label": pending ? "cancel upload" : "remove image",
      title: pending ? "cancel upload" : "remove image",
      onclick: () => {
        onClear?.();
        dropChip();
        input.focus();
      },
    });
    clear.innerHTML = CLOSE;
    chip = h(
      "span",
      { class: `rimg-qchip${pending ? " pending" : ""}` },
      h(
        "span",
        { class: "rimg-qchip-img" },
        h("img", { src, alt: "the image you're searching with" }),
      ),
      clear,
    );
    chipQuery = query;
    input.before(chip);
    input.value = "";
    input.placeholder = pending ? "uploading image…" : "search by image";
  };
  input.form?.addEventListener("submit", () => {
    if (chipQuery && !input.value.trim()) input.value = chipQuery;
  });

  const busy = (on) => {
    bar.classList.toggle("rimg-busy", on);
    btn.disabled = on;
  };
  const send = async (file) => {
    if (!file?.type.startsWith("image/")) return;
    const ctrl = new AbortController();
    const preview = URL.createObjectURL(file);
    showChip(preview, { pending: true, onClear: () => ctrl.abort() });
    busy(true);
    try {
      go(`img:${await upload(file, ctrl.signal)}`);
    } catch (e) {
      busy(false);
      dropChip();
      URL.revokeObjectURL(preview);
      if (e.name !== "AbortError") input.placeholder = e.message;
    }
  };
  picker.onchange = () => send(picker.files?.[0]);

  input.addEventListener("paste", (e) => {
    const file = [...(e.clipboardData?.files || [])].find((f) =>
      f.type.startsWith("image/"),
    );
    if (!file) return;
    e.preventDefault();
    send(file);
  });

  let depth = 0;
  const hasImage = (e) =>
    [...(e.dataTransfer?.items || [])].some(
      (i) => i.type.startsWith("image/") || i.type === "text/uri-list",
    );
  document.addEventListener("dragenter", (e) => {
    if (!hasImage(e)) return;
    depth++;
    bar.classList.add("rimg-drop");
  });
  document.addEventListener("dragleave", () => {
    depth = Math.max(0, depth - 1);
    if (!depth) bar.classList.remove("rimg-drop");
  });
  document.addEventListener("dragover", (e) => {
    if (hasImage(e)) e.preventDefault();
  });
  document.addEventListener("drop", (e) => {
    depth = 0;
    bar.classList.remove("rimg-drop");
    const file = [...(e.dataTransfer?.files || [])].find((f) =>
      f.type.startsWith("image/"),
    );
    if (file) {
      e.preventDefault();
      send(file);
      return;
    }
    const url = e.dataTransfer
      ?.getData("text/uri-list")
      ?.split("\n")
      .find((l) => /^https?:\/\//.test(l.trim()));
    if (!url) return;
    e.preventDefault();
    showChip(url.trim(), { pending: true });
    go(url.trim());
  });

  const q = new URLSearchParams(location.search).get("q") || "";
  const linked = q.match(/^img:(https?:\/\/\S+)$/)?.[1];
  if (/^img:[0-9a-f]{24}$/.test(q) || linked || isImageUrl(q))
    showChip(linked || (q.startsWith("img:") ? `/rimg/img/${q.slice(4)}` : q), {
      query: q,
    });

  const submit = bar.querySelector('button[type="submit"]');
  if (submit) submit.before(btn);
  else bar.append(btn);
  bar.append(picker);
}

export function fillReverseImage(section, { id, url }) {
  const imageUrl = id ? `${location.origin}/rimg/img/${id}` : url;
  const param = id ? `id=${id}` : `url=${encodeURIComponent(url)}`;
  const enc = encodeURIComponent(imageUrl);
  document.body.classList.add("rimg-mode");
  document.getElementById("results-all")?.before(section);

  let own = 0;
  let ownAr = 0;
  const frame = h(
    "a",
    { class: "rimg-q-frame", href: imageUrl, rel: "noopener noreferrer" },
    h("img", {
      src: id ? `/rimg/img/${id}` : url,
      alt: "the image you searched with",
      onload() {
        own = this.naturalWidth * this.naturalHeight;
        meta.textContent = `${this.naturalWidth} × ${this.naturalHeight}`;
        ownAr = this.naturalWidth / this.naturalHeight;
        counts();
        render();
      },
      onerror() {
        frame.classList.add("broken");
      },
    }),
  );
  const title = h("h1", { class: "rimg-title" }, "search by image");
  const fails = h("p", { class: "rimg-fails", hidden: true });
  const meta = h("p", { class: "rimg-q-meta" });
  const summary = h(
    "p",
    { class: "rimg-summary" },
    "searching yandex, bing and tineye…",
  );
  const SEARCH_ICON = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10a7 7 0 1 0 14 0a7 7 0 1 0 -14 0"/><path d="M21 21l-6 -6"/></svg>`;
  const chips = h("nav", {
    class: "rimg-chips",
    hidden: true,
    "aria-label": "related searches",
  });
  const links = {
    "google lens": `https://lens.google.com/uploadbyurl?url=${enc}`,
    yandex: `https://yandex.com/images/search?rpt=imageview&url=${enc}`,
    bing: `https://www.bing.com/images/search?view=detailv2&iss=sbi&q=imgurl:${enc}`,
    tineye: `https://tineye.com/search?url=${enc}`,
  };
  const elsewhere = () =>
    h(
      "p",
      { class: "rimg-else" },
      "try it on ",
      Object.entries(links).flatMap(([name, href], i, all) => [
        h("a", { href, target: "_blank", rel: "noopener noreferrer" }, name),
        i < all.length - 2 ? ", " : i === all.length - 2 ? " or " : "",
      ]),
    );

  const tabs = h("div", {
    class: "rimg-tabs",
    role: "tablist",
    "aria-label": "results",
  });
  const SORT_ICON = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h9M4 12h7M4 18h5M17 4v16M14 17l3 3l3 -3"/></svg>`;
  const CHECK = `<svg class="pick-check" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5l10 -10"/></svg>`;
  const sortLabel = h("span");
  const sortBtn = h("button", {
    type: "button",
    class: "tab-filter-btn",
    "aria-haspopup": "listbox",
    "aria-expanded": "false",
  });
  sortBtn.innerHTML = SORT_ICON;
  sortBtn.append(sortLabel);
  const sortList = h("div", {
    class: "pick-list",
    role: "listbox",
    "aria-label": "sort",
  });
  const sorter = h(
    "div",
    { class: "tab-filter rimg-sorter" },
    sortBtn,
    h(
      "div",
      { class: "tab-filter-menu" },
      h("div", { class: "pick" }, sortList),
    ),
  );
  const panel = h("div", { class: "rimg-panel", "aria-live": "polite" });
  const foot = h("div", { class: "rimg-foot", hidden: true }, elsewhere());
  section.append(
    h(
      "div",
      { class: "rimg-head" },
      frame,
      h("div", { class: "rimg-head-text" }, title, meta, summary, fails, chips),
    ),
    h("div", { class: "tabs rimg-bar" }, tabs, sorter),
    panel,
    foot,
  );

  const state = new Map();
  let sort = sessionStorage.getItem("rimg-sort") || "best";
  let view = "";
  const depth = {};

  const norm = (u) => {
    try {
      const x = new URL(u);
      return `${x.hostname.replace(/^www\./, "")}${x.pathname.replace(/\/+$/, "")}${x.search}`.toLowerCase();
    } catch {
      return u;
    }
  };
  const area = (p) => (p.width || 0) * (p.height || 0);
  const shown = new Set();
  const lookalike = (p) =>
    ownAr > 0 &&
    p.width > 0 &&
    p.height > 0 &&
    Math.abs(p.width / p.height / ownAr - 1) > 0.03;
  const domainOf = (p) =>
    p.domain || new URL(p.url).hostname.replace(/^www\./, "");
  const fmtDate = (d) => {
    const date = d && new Date(d);
    return date && !Number.isNaN(date.getTime())
      ? date.toLocaleDateString(undefined, { year: "numeric", month: "short" })
      : "";
  };
  const proxied = (u) => safe(u) && `/rimg/t?u=${encodeURIComponent(u)}`;

  const merge = (key) => {
    const byKey = new Map();
    for (const engine of ENGINES) {
      const r = state.get(engine);
      if (!r?.ok) continue;
      const list = r[key] || [];
      list.forEach((p, i) => {
        const href = safe(p.url);
        if (!href) return;
        const k =
          key === "similar" ? norm(p.image || p.thumb || href) : norm(href);
        const rank = i / Math.max(list.length, 1);
        const hit = byKey.get(k);
        if (!hit) {
          byKey.set(k, { ...p, url: href, engines: [engine], rank });
          return;
        }
        hit.engines.push(engine);
        hit.rank = Math.min(hit.rank, rank);
        if (area(p) > area(hit)) {
          hit.width = p.width;
          hit.height = p.height;
          hit.image = p.image || hit.image;
        }
        hit.title ||= p.title;
        hit.thumb ||= p.thumb;
        if (p.date && (!hit.date || p.date < hit.date)) hit.date = p.date;
      });
    }
    return [...byKey.values()];
  };
  const score = (p) => p.rank - (p.engines.length - 1) * 0.25;
  const ordered = (items) =>
    items.toSorted((a, b) =>
      sort === "size"
        ? area(b) - area(a) || score(a) - score(b)
        : score(a) - score(b),
    );

  const favicon = (domain) =>
    h("img", {
      class: "favicon",
      src: `/rimg/fav?d=${encodeURIComponent(domain)}`,
      alt: "",
      loading: "lazy",
      onerror() {
        this.replaceWith(
          h("span", { class: "favicon rimg-nofav", "aria-hidden": "true" }),
        );
      },
    });

  const result = (p) => {
    const domain = domainOf(p);
    let path = "";
    try {
      path = decodeURIComponent(new URL(p.url).pathname).replace(/\/+$/, "");
    } catch {}
    if (path.length > 26) path = `${path.slice(0, 25).trimEnd()}…`;
    const bits = [
      p.width && p.height && `${p.width} × ${p.height}`,
      p.date && `crawled ${fmtDate(p.date)}`,
      lookalike(p) && "cropped or edited",
      `via ${p.engines.join(", ")}`,
    ].filter(Boolean);
    const thumb = proxied(p.thumb);
    return h(
      "article",
      {
        class: `result web-result rimg-result${shown.has(p.url) ? "" : " rimg-new"}`,
        "data-key": p.url,
      },
      h(
        "div",
        { class: "result-content" },
        h(
          "div",
          { class: "result-source" },
          favicon(domain),
          h("span", { class: "site-name" }, domain),
          path &&
            h(
              "span",
              { class: "url-path" },
              path.replaceAll("/", " › ").replace(" › home", "").trim(),
            ),
        ),
        h(
          "a",
          { class: "result-title", href: p.url, rel: "noopener noreferrer" },
          p.title || domain,
        ),
        bits.length > 0 &&
          h(
            "p",
            { class: "rimg-result-meta" },
            ...bits.map((b) => h("span", {}, b)),
          ),
      ),
      thumb &&
        h(
          "a",
          {
            class: "result-thumb-link",
            href: p.url,
            rel: "noopener noreferrer",
            tabindex: "-1",
            "aria-hidden": "true",
          },
          h("img", {
            class: "result-thumb",
            src: thumb,
            alt: "",
            loading: "lazy",
            onerror() {
              this.parentNode.remove();
            },
          }),
        ),
    );
  };

  const best = (p) => {
    const thumb = proxied(p.thumb);
    const target = safe(p.image) || p.url;
    return h(
      "a",
      { class: "rimg-best", href: target, rel: "noopener noreferrer" },
      thumb && h("img", { src: thumb, alt: "", loading: "lazy" }),
      h(
        "span",
        { class: "rimg-best-text" },
        h("span", { class: "rimg-best-label" }, "largest copy"),
        h("span", { class: "rimg-best-size" }, `${p.width} × ${p.height}`),
        h("span", { class: "rimg-best-from" }, domainOf(p)),
      ),
    );
  };

  const card = (p) => {
    const thumb = proxied(p.thumb);
    if (!thumb) return null;
    const domain = domainOf(p);
    const size = p.width && p.height ? `${p.width} × ${p.height}` : "";
    const again = [p.image, p.url].find((u) => safe(u) && isImageUrl(u));
    const style = `--ar:${p.width && p.height ? (p.width / p.height).toFixed(3) : 1}`;
    const item = h(
      "a",
      {
        class: "image-item",
        href: p.url,
        rel: "noopener noreferrer",
        title: p.title || "",
        style,
      },
      h(
        "div",
        { class: "image-wrapper" },
        h("img", {
          src: thumb,
          alt: p.title || "",
          loading: "lazy",
          onload() {
            item.classList.add("loaded");
          },
          onerror() {
            if (this.dataset.retried) return item.parentNode.remove();
            this.dataset.retried = "1";
            setTimeout(() => {
              this.src = `${thumb}&r=1`;
            }, 1500);
          },
        }),
      ),
      h(
        "div",
        { class: "image-info" },
        h("div", { class: "image-title" }, p.title || domain),
        h(
          "div",
          { class: "image-source" },
          favicon(domain),
          h("span", { class: "source-name" }, domain),
          size && h("span", { class: "rimg-size" }, size),
        ),
      ),
    );
    if (!again) return item;
    const btn = h("button", {
      type: "button",
      class: "rimg-again",
      "aria-label": "search with this image",
      title: "search with this image",
      onclick: () => go(again),
    });
    btn.innerHTML = CAMERA;
    return h("div", { class: "rimg-card", style }, item, btn);
  };

  const endless = (out, entries, add, key) => {
    const sentinel = h("div", {
      class: "rimg-sentinel",
      "aria-hidden": "true",
    });
    let at = 0;
    const step = () => {
      const upto = Math.max(at + PAGE_STEP, at ? 0 : depth[key] || 0);
      for (const e of entries.slice(at, upto)) add(e);
      at = Math.min(upto, entries.length);
      depth[key] = at;
      if (at >= entries.length) io.disconnect();
    };
    const io = new IntersectionObserver(
      (seen) => seen.some((e) => e.isIntersecting) && step(),
      { rootMargin: "600px 0px" },
    );
    step();
    if (at < entries.length) requestAnimationFrame(() => io.observe(sentinel));
    return [out, sentinel];
  };
  const list = (items, key) => {
    const groups = new Map();
    for (const p of items) {
      const d = domainOf(p);
      if (!groups.has(d)) groups.set(d, []);
      groups.get(d).push(p);
    }
    const out = h("div", { class: "rimg-list" });
    return endless(
      out,
      [...groups.values()].flat(),
      (p) => out.append(result(p)),
      key,
    );
  };
  const similarBlock = (items) => {
    const grid = h("div", { class: "images-grid rimg-cards" });
    return endless(
      grid,
      ordered(items),
      (p) => {
        const c = card(p);
        if (c) grid.append(c);
      },
      "similar",
    );
  };

  const skeleton = () =>
    h(
      "div",
      { class: "rimg-list", "aria-hidden": "true" },
      ...[0, 1, 2].map(() =>
        h(
          "div",
          { class: "result-skeleton" },
          h("span", { class: "sk sk-source" }),
          h("span", { class: "sk sk-title" }),
          h("span", { class: "sk sk-line" }),
          h("span", { class: "sk sk-line sk-short" }),
        ),
      ),
    );

  const describe = () => {
    const waiting = ENGINES.filter((e) => !state.has(e));
    const parts = [];
    if (waiting.length) parts.push(`still asking ${waiting.join(" and ")}`);
    summary.textContent = parts.join(", ");
    summary.hidden = !parts.length;
  };

  function render() {
    requestAnimationFrame(() => {
      for (const a of panel.querySelectorAll(".rimg-new"))
        shown.add(a.dataset.key);
    });
    const answered = ENGINES.filter((e) => state.has(e));
    panel.replaceChildren();
    const all = merge("pages");
    const allExact = all.filter((p) => !lookalike(p));
    const top = allExact.reduce(
      (m, p) => (area(p) > area(m || {}) ? p : m),
      null,
    );
    const biggest = top && area(top) > Math.max(own, 1) ? top : null;
    describe();

    const pages = merge("pages");
    const exact = ordered(pages.filter((p) => !lookalike(p)));
    const loose = ordered(pages.filter(lookalike));
    const similar = merge("similar");

    const views = [
      ["similar", "similar", similar.length],
      ["pages", "pages", exact.length],
      ["edited", "edited", loose.length],
    ].filter(([, , n]) => n);
    const current = views.find(([k]) => k === view)?.[0] || views[0]?.[0];
    tabs.replaceChildren(
      ...views.map(([k, label, n]) =>
        h(
          "button",
          {
            type: "button",
            role: "tab",
            class: `tab${k === current ? " active" : ""}`,
            "aria-selected": String(k === current),
            onclick: () => {
              if (k === current) return;
              view = k;
              const root = document.documentElement;
              if (
                !document.startViewTransition ||
                matchMedia("(prefers-reduced-motion: reduce)").matches
              )
                return render();
              root.classList.add("rimg-vt");
              document
                .startViewTransition(render)
                .finished.finally(() => root.classList.remove("rimg-vt"));
            },
          },
          label,
          h("span", { class: "rimg-tab-n" }, n.toLocaleString()),
        ),
      ),
    );
    sorter.hidden = !current || current === "similar";
    if (current === "similar") panel.append(...similarBlock(similar));
    if (current === "pages") {
      if (biggest) panel.append(best(biggest));
      panel.append(...list(exact, "pages"));
    }
    if (current === "edited") panel.append(...list(loose, "edited"));
    const any = pages.length || similar.length;
    foot.hidden = !any;
    if (any) {
      if (answered.length < ENGINES.length) panel.append(skeleton());
      return;
    }
    if (answered.length < ENGINES.length) return panel.append(skeleton());
    panel.append(
      h(
        "div",
        { class: "results-empty" },
        h("p", { class: "results-empty-title" }, "no matches found"),
        h(
          "p",
          { class: "results-empty-detail" },
          "it might still be online somewhere these engines haven't indexed.",
        ),
        elsewhere(),
      ),
    );
  }

  const counts = () => {
    const failed = ENGINES.filter((e) => state.get(e)?.ok === false);
    fails.hidden = !failed.length;
    fails.replaceChildren(
      ...failed.flatMap((e) => [
        h("span", {}, `${e} didn't answer, `),
        h(
          "button",
          {
            type: "button",
            class: "rimg-retry",
            title: state.get(e).error || "",
            onclick: () => run(e),
          },
          "retry",
        ),
      ]),
    );
  };

  const updateHead = () => {
    const answers = ["bing", "yandex", "tineye"]
      .map((e) => state.get(e))
      .filter((r) => r?.ok);
    const guess = answers.map((r) => r.guess || r.tags?.[0]).find(Boolean);
    title.textContent = guess || "search by image";
    const seen = new Set([title.textContent.toLowerCase()]);
    const tags = answers
      .flatMap((r) => r.tags || [])
      .filter((t) => !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()))
      .slice(0, 4);
    chips.hidden = !tags.length;
    chips.replaceChildren(
      ...tags.map((t) => {
        const row = h(
          "a",
          { class: "rimg-chip", href: `/?q=${encodeURIComponent(t)}` },
          h("span", {}, t),
        );
        row.insertAdjacentHTML("afterbegin", SEARCH_ICON);
        return row;
      }),
    );
  };

  function run(engine) {
    state.delete(engine);
    counts();
    fetch(`/rimg?engine=${engine}&${param}`)
      .then((r) => r.json())
      .catch(() => ({ engine, ok: false, error: "network error" }))
      .then((r) => {
        state.set(engine, r);
        if (r.ok && r.link) links[engine] = r.link;
        updateHead();
        counts();
        render();
      });
  }

  const sorts = [
    ["best", "best match"],
    ["size", "largest first"],
  ];
  const setOpen = (open) => {
    sorter.classList.toggle("open", open);
    sortBtn.setAttribute("aria-expanded", String(open));
    if (open)
      sortList
        .querySelector('[aria-selected="true"]')
        ?.focus({ preventScroll: true });
  };
  for (const [key, label] of sorts) {
    const item = h(
      "button",
      { type: "button", role: "option", "aria-selected": String(sort === key) },
      h("span", { class: "pick-text" }, label),
    );
    item.insertAdjacentHTML("beforeend", CHECK);
    item.onclick = () => {
      sort = key;
      sessionStorage.setItem("rimg-sort", key);
      sortLabel.textContent = label;
      sorter.classList.toggle("set", key !== "best");
      for (const o of sortList.children)
        o.setAttribute("aria-selected", String(o === item));
      setOpen(false);
      render();
    };
    sortList.append(item);
  }
  sortLabel.textContent = sorts.find(([k]) => k === sort)?.[1] || sorts[0][1];
  sorter.classList.toggle("set", sort !== "best");
  sortBtn.onclick = (e) => {
    e.stopPropagation();
    setOpen(!sorter.classList.contains("open"));
  };
  sorter.addEventListener("keydown", (e) => {
    const items = [...sortList.children];
    const i = items.indexOf(document.activeElement);
    if (e.key === "Escape") {
      setOpen(false);
      sortBtn.focus();
    } else if (i >= 0 && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      items[
        (i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length
      ].focus();
    }
  });
  document.addEventListener("click", (e) => {
    if (!sorter.contains(e.target)) setOpen(false);
  });
  counts();
  render();
  for (const engine of ENGINES) run(engine);
}
