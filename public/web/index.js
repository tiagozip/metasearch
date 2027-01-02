import {
  avatarUrl,
  ICONS,
  pickReply,
  redditPfp,
  threadStats,
} from "../assets/discussion.js";
import { menuPicker, regionPicker } from "../web/menu.js";
import { targetUrl } from "../web/target.js";

const msRun = () => {
  if (!self.__ms) return;
  let isLoading,
    hasHadWebResult,
    firstWebThumb,
    spotifyShown,
    videoShown,
    ipShown;
  let webCount = 0;
  const currentQuery = new URLSearchParams(window.location.search).get("q");

  const pref = (k) => {
    try {
      return localStorage.getItem(k) || "";
    } catch {
      return "";
    }
  };
  const domainRules = () => {
    let raw;
    try {
      raw = JSON.parse(pref("ms-domains") || "{}");
    } catch {
      raw = {};
    }
    const exact = {};
    const patterns = [];
    for (const [p, rule] of Object.entries(raw)) {
      if (/^\/.+\/$/s.test(p)) {
        try {
          patterns.push({ re: new RegExp(p.slice(1, -1), "i"), rule });
        } catch {}
      } else if (p.includes("*")) {
        const parts = p.replace(/\*+/g, "*").split("*");
        if (parts.length > 4) continue;
        const body = parts
          .map((x) => x.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
          .join(".*");
        patterns.push({
          re: new RegExp(`^(?:.+\\.)?${body}$`),
          host: true,
          rule,
        });
      } else exact[p] = rule;
    }
    return { exact, patterns };
  };
  const ruleFor = (url, { exact, patterns }) => {
    let host;
    try {
      host = new URL(url).hostname.replace(/^www\./, "");
    } catch {
      return;
    }
    for (let d = host; d.includes("."); d = d.slice(d.indexOf(".") + 1)) {
      if (Object.hasOwn(exact, d)) return exact[d];
    }
    return patterns.find((p) => p.re.test(p.host ? host : url))?.rule;
  };
  const arrange = (list = []) => {
    const rules = domainRules();
    const rank = { raise: 0, lower: 2 };
    return list
      .map((r) => ({ r, rule: ruleFor(targetUrl(r), rules) }))
      .filter(({ rule }) => rule !== "block")
      .sort((a, b) => (rank[a.rule] ?? 1) - (rank[b.rule] ?? 1))
      .map(({ r }) => r);
  };
  const dropBlocked = (list = []) => {
    const rules = domainRules();
    return list.filter((r) => ruleFor(targetUrl(r), rules) !== "block");
  };

  document.addEventListener(
    "click",
    (e) => {
      const a = e.target.closest?.("#results-all a[href], #sidebar a[href]");
      if (!a || pref("ms-newtab") !== "1") return;
      const url = new URL(a.href);
      if (
        !/^https?:$/.test(url.protocol) ||
        (url.origin === location.origin && !url.pathname.startsWith("/go/"))
      )
        return;
      a.target = "_blank";
      a.rel = "noopener";
    },
    true,
  );

  const captcha = () => import("/s/pow/captcha.js");
  const solveCaptcha = async (engine) => (await captcha()).solveCaptcha(engine);
  const refillPool = async (engine) =>
    (await captcha()).refill({ force: true, engine }).catch(() => false);
  const refillWhenLow = (results) => {
    if (results?.pow_low) captcha().then((m) => m.refillWhenIdle());
  };

  new MutationObserver(() => {
    for (const el of document.querySelectorAll(
      ".news-gallery:not([data-scroller]), .infobox-gallery:not([data-scroller])",
    )) {
      el.dataset.scroller = "";
      const wrap = document.createElement("div");
      wrap.className = "scroller";
      el.replaceWith(wrap);
      wrap.append(el);
      const arrow = (dir, label, d) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `scroller-btn ${dir}`;
        btn.tabIndex = -1;
        btn.setAttribute("aria-label", label);
        btn.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
        btn.onclick = () =>
          el.scrollBy({
            left: (dir === "prev" ? -1 : 1) * el.clientWidth * 0.8,
            behavior: "smooth",
          });
        wrap.append(btn);
      };
      arrow("prev", "scroll left", "M15 6l-6 6l6 6");
      arrow("next", "scroll right", "M9 6l6 6l-6 6");
      const update = () => {
        const max = el.scrollWidth - el.clientWidth;
        wrap.classList.toggle("can-prev", el.scrollLeft > 2);
        wrap.classList.toggle("can-next", el.scrollLeft < max - 2);
      };
      el.addEventListener("scroll", update, { passive: true });
      new ResizeObserver(update).observe(el);
    }
  }).observe(document.body, { childList: true, subtree: true });

  const safeUrl = (url) => {
    if (!url) return "#";
    if (/^\/go\/v1\/[\w-]+\.[\w-]{43}$/.test(url)) return url;
    try {
      const parsed = new URL(url);
      if (parsed.protocol === "http:" || parsed.protocol === "https:")
        return url;
    } catch {}
    return "#";
  };

  const thumbSources = (...thumbs) =>
    thumbs
      .flatMap((t) => [
        t?.original && safeUrl(t.original) !== "#"
          ? `https://external-content.duckduckgo.com/iu/?u=${encodeURIComponent(t.original)}&f=1`
          : "",
        t?.src ? safeUrl(t.src) : "",
      ])
      .filter((u, i, a) => u.startsWith("https://") && a.indexOf(u) === i);

  const shortAge = (age) =>
    (age || "")
      .replace(
        /^(\d+) (minute|hour|day|week|month|year)s? ago$/,
        (_, n, u) =>
          `${n}${{ minute: "m", hour: "h", day: "d", week: "w", month: "mo", year: "y" }[u]} ago`,
      )
      .replace(/^([A-Z][a-z]{2})[a-z]+ (\d+, \d{4})$/, "$1 $2");

  new MutationObserver((records) => {
    for (const { addedNodes } of records)
      for (const node of addedNodes) {
        if (node.nodeType !== 1) continue;
        const imgs =
          node.tagName === "IMG" ? [node] : node.querySelectorAll("img");
        for (const img of imgs) {
          if (img.complete) continue;
          img.classList.add("img-wait");
          const done = () => {
            img.classList.remove("img-wait");
            img.classList.add("img-fade");
          };
          img.addEventListener("load", done, { once: true });
          img.addEventListener(
            "error",
            () => img.classList.remove("img-wait"),
            {
              once: true,
            },
          );
        }
      }
  }).observe(document.documentElement, { childList: true, subtree: true });
  const favBox = (img) => {
    const box = document.createElement("span");
    box.className = "favicon-box";
    box.append(img);
    return box;
  };

  const loadThumb = (img, sources, fail) => {
    let i = 0;
    img.onerror = () => {
      i++;
      if (i < sources.length) img.src = sources[i];
      else fail();
    };
    img.onload = () => {
      const src = img.currentSrc;
      if (
        (src.startsWith("https://external-content.duckduckgo.com/") &&
          img.naturalWidth === 260 &&
          img.naturalHeight === 180) ||
        (src.startsWith("https://i.ytimg.com/") &&
          img.naturalWidth === 120 &&
          img.naturalHeight === 90)
      )
        img.onerror();
    };
    img.src = sources[0];
  };

  const safeHtml = (html) => {
    const allowed = new Set([
      "strong",
      "b",
      "em",
      "br",
      "span",
      "p",
      "ul",
      "ol",
      "li",
      "a",
    ]);
    const doc = new DOMParser().parseFromString(
      String(html || ""),
      "text/html",
    );
    const walk = (node, out) => {
      for (const child of node.childNodes) {
        if (child.nodeType === Node.TEXT_NODE) {
          out.append(child.textContent);
          continue;
        }
        if (child.nodeType !== Node.ELEMENT_NODE) continue;
        const tag = child.tagName.toLowerCase();
        if (!allowed.has(tag)) {
          walk(child, out);
          continue;
        }
        const el = document.createElement(tag);
        if (tag === "a") {
          const href = child.getAttribute("href") || "";
          if (!/^https?:\/\//i.test(href)) {
            walk(child, out);
            continue;
          }
          el.href = href;
          el.rel = "noopener";
        }
        walk(child, el);
        out.append(el);
      }
    };
    const frag = document.createElement("div");
    walk(doc.body, frag);
    return frag.innerHTML;
  };

  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const animateResize = (
    el,
    mutate,
    { duration = 200, deferCollapse = false } = {},
  ) => {
    const h0 = el.getBoundingClientRect().height;
    for (const a of el.getAnimations()) a.cancel();
    mutate();
    if (reducedMotion) return Promise.resolve();
    const h1 = el.getBoundingClientRect().height;
    const deferred = deferCollapse && h1 < h0;
    if (deferred) mutate();
    const easing = "cubic-bezier(0.23, 1, 0.32, 1)";
    const anims = [];
    if (h0 !== h1) {
      const prevOverflow = el.style.overflow;
      el.style.overflow = "hidden";
      el.dataset.resizing = h1 < h0 ? "shrink" : "grow";
      const a = el.animate(
        [
          { height: `${h0}px`, maxHeight: `${h0}px` },
          { height: `${h1}px`, maxHeight: `${h1}px` },
        ],
        { duration: h1 < h0 ? Math.min(duration, 150) : duration, easing },
      );
      anims.push(
        a.finished.finally(() => {
          if (deferred) mutate();
          el.style.overflow = prevOverflow;
          delete el.dataset.resizing;
        }),
      );
    }
    return Promise.all(anims).catch(() => {});
  };

  const analyzeImage = (pick) =>
    new Promise((resolve) => {
      const im = new Image();
      im.crossOrigin = "anonymous";
      im.onerror = () => resolve({ ...pick, broken: true });
      im.onload = () => {
        const nw = im.naturalWidth,
          nh = im.naturalHeight;
        if (!nw || !nh) return resolve({ ...pick, broken: true });
        pick = { ...pick, naturalW: nw, naturalH: nh };

        try {
          const SCAN = 200;
          const sx = Math.min(SCAN / nw, SCAN / nh, 1);
          const sw = Math.max(1, Math.round(nw * sx));
          const sh = Math.max(1, Math.round(nh * sx));
          const c = document.createElement("canvas");
          c.width = sw;
          c.height = sh;
          const ctx = c.getContext("2d");
          ctx.drawImage(im, 0, 0, sw, sh);
          const { data } = ctx.getImageData(0, 0, sw, sh);

          let oMinX = sw,
            oMaxX = -1,
            oMinY = sh,
            oMaxY = -1;
          let cMinX = sw,
            cMaxX = -1,
            cMinY = sh,
            cMaxY = -1;
          let opaque = 0,
            dark = 0;
          for (let y = 0; y < sh; y++) {
            for (let x = 0; x < sw; x++) {
              const i = (y * sw + x) * 4;
              const a = data[i + 3];
              if (a < 64) continue;
              opaque++;
              if (x < oMinX) oMinX = x;
              if (x > oMaxX) oMaxX = x;
              if (y < oMinY) oMinY = y;
              if (y > oMaxY) oMaxY = y;
              const r = data[i],
                g = data[i + 1],
                b = data[i + 2];
              const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
              if (lum < 70) dark++;
              if (r < 235 || g < 235 || b < 235) {
                if (x < cMinX) cMinX = x;
                if (x > cMaxX) cMaxX = x;
                if (y < cMinY) cMinY = y;
                if (y > cMaxY) cMaxY = y;
              }
            }
          }

          if (oMaxX < 0) return resolve({ ...pick, broken: true });

          const opaqueArea = (oMaxX - oMinX + 1) * (oMaxY - oMinY + 1);
          const opaqueFillsImage = opaqueArea > sw * sh * 0.85;
          const hasContent = cMaxX >= 0;
          const contentArea = hasContent
            ? (cMaxX - cMinX + 1) * (cMaxY - cMinY + 1)
            : opaqueArea;
          const hasWhiteBg =
            opaqueFillsImage && hasContent && contentArea < opaqueArea * 0.7;

          const cropBbox = hasWhiteBg
            ? { L: cMinX, R: cMaxX, T: cMinY, B: cMaxY }
            : { L: oMinX, R: oMaxX, T: oMinY, B: oMaxY };

          const transMarginX = oMinX + (sw - 1 - oMaxX);
          const transMarginY = oMinY + (sh - 1 - oMaxY);
          const hasTransMargin =
            transMarginX > sw * 0.05 || transMarginY > sh * 0.05;
          const shouldCrop = hasTransMargin || hasWhiteBg;

          const darkRatio = opaque ? dark / opaque : 0;
          const needsBackdrop = pick.contain && darkRatio > 0.6;

          resolve({
            ...pick,
            broken: false,
            hasWhiteBg,
            needsBackdrop,
            transparent: opaque < sw * sh * 0.97,
            crop: shouldCrop
              ? {
                  L: cropBbox.L,
                  T: cropBbox.T,
                  W: cropBbox.R - cropBbox.L + 1,
                  H: cropBbox.B - cropBbox.T + 1,
                  imgW: sw,
                  imgH: sh,
                }
              : null,
          });
        } catch {
          resolve({
            ...pick,
            broken: false,
            hasWhiteBg: false,
            needsBackdrop: false,
            crop: null,
          });
        }
      };
      im.src = pick.src;
    });

  const stackedCard = matchMedia("(max-width: 960px)");
  const renderInfoboxImagesAsync = async (
    rawImages,
    box,
    header,
    linkUrl,
    single,
    gallery,
    place,
  ) => {
    let picks = pickInfoboxImages(rawImages);

    const onlyLogos = picks.length > 0 && picks.every((p) => p.contain);
    if (!picks.length || onlyLogos) {
      const heroSrc = data.results?.web?.results?.[0]?.thumbnail?.src;
      const safe = heroSrc ? safeUrl(heroSrc) : "#";
      if (safe !== "#") {
        const hero = await analyzeImage({ src: safe, contain: false });
        if (!hero.broken && !hero.hasWhiteBg)
          picks = [{ src: safe, contain: false }];
      }
    }
    if (!picks.length) return;

    const usable = (a) => !a.broken && Math.min(a.naturalW, a.naturalH) >= 48;
    let analyzed = [];
    if (single) {
      for (const pick of picks) {
        const a = await analyzeImage(pick);
        analyzed.push(a);
        if (usable(a) && !a.hasWhiteBg) {
          analyzed = [a];
          break;
        }
      }
    } else analyzed = await Promise.all(picks.map(analyzeImage));
    const valid = analyzed.filter(usable);
    if (!valid.length) return;

    const noWhiteBg = valid.filter((a) => !a.hasWhiteBg);
    const final = noWhiteBg.length > (gallery ? 1 : 0) ? noWhiteBg : valid;
    if (!final.length) return;

    const allLogos = final.every((a) => a.contain);
    const useGallery =
      !single && !allLogos && final.length >= (gallery ? 2 : 3);
    const ranked = [...final].sort(
      (a, b) => b.naturalW * b.naturalH - a.naturalW * a.naturalH,
    );
    const display = useGallery ? ranked.slice(0, 5) : ranked.slice(0, 1);
    if (firstWebThumb && display.some((a) => a.src === firstWebThumb.src))
      firstWebThumb.link.remove();
    const wrapUrl = linkUrl ? safeUrl(linkUrl) : "#";
    const linkWrap = (cls) => {
      const w = document.createElement(wrapUrl !== "#" ? "a" : "div");
      if (wrapUrl !== "#") {
        w.href = wrapUrl;
        w.target = "_blank";
        w.rel = "noopener";
      }
      w.className = cls;
      return w;
    };

    if (!single && !useGallery && display.length === 1 && !display[0].contain) {
      const a = display[0];
      if (!stackedCard.matches && a.naturalW / a.naturalH >= 1.3) {
        const wide = linkWrap("infobox-hero-wide");
        const img = document.createElement("img");
        img.src = a.src;
        img.alt = "";
        img.width = a.naturalW;
        img.height = a.naturalH;
        img.onerror = () => wide.remove();
        wide.append(img);
        place(() => header.after(wide));
        return;
      }
    }

    const container = document.createElement("div");
    container.className = useGallery
      ? "infobox-gallery"
      : `infobox-header-right count-${display.length}`;

    for (const a of display) {
      const wrap = linkWrap(
        useGallery ? "infobox-gallery-item" : "infobox-img-wrap",
      );
      if (a.needsBackdrop) wrap.classList.add("needs-backdrop");
      if (a.transparent && !a.needsBackdrop) wrap.classList.add("transparent");

      const img = document.createElement("img");
      img.crossOrigin = "anonymous";
      img.src = a.src;
      img.className = `infobox-img${a.contain ? " contain" : ""}`;
      img.alt = "";
      img.loading = "lazy";
      img.onerror = () => wrap.remove();

      const isCount1 = !useGallery && display.length === 1;
      const visibleW = a.crop ? a.crop.W : a.naturalW;
      const visibleH = a.crop ? a.crop.H : a.naturalH;
      const visibleAspect = visibleW && visibleH ? visibleW / visibleH : 1;
      const useNarrow = isCount1 && visibleAspect < 0.85;

      if (useNarrow) {
        wrap.classList.add("narrow");
        wrap.style.setProperty("--aspect", visibleAspect.toFixed(4));
        if (a.transparent && !a.needsBackdrop) box.classList.add("img-inside");
        box.style.setProperty(
          "--img-col",
          `${Math.min(200, Math.max(120, Math.round(280 * visibleAspect)))}px`,
        );
      }

      if (a.crop) {
        wrap.classList.add("cropped");
        if (useNarrow) {
          const w = (a.crop.imgW / a.crop.W) * 100;
          const h = (a.crop.imgH / a.crop.H) * 100;
          const x = (-a.crop.L / a.crop.W) * 100;
          const y = (-a.crop.T / a.crop.H) * 100;
          img.style.setProperty("--w", `${w.toFixed(2)}%`);
          img.style.setProperty("--h", `${h.toFixed(2)}%`);
          img.style.setProperty("--x", `${x.toFixed(2)}%`);
          img.style.setProperty("--y", `${y.toFixed(2)}%`);
        } else {
          const ratio = Math.max(a.crop.W, a.crop.H);
          const w = (a.crop.imgW / ratio) * 100;
          const h = (a.crop.imgH / ratio) * 100;
          const x = (0.5 - (a.crop.L + a.crop.W / 2) / ratio) * 100;
          const y = (0.5 - (a.crop.T + a.crop.H / 2) / ratio) * 100;
          img.style.setProperty("--w", `${w.toFixed(2)}%`);
          img.style.setProperty("--h", `${h.toFixed(2)}%`);
          img.style.setProperty("--x", `${x.toFixed(2)}%`);
          img.style.setProperty("--y", `${y.toFixed(2)}%`);
        }
      }

      wrap.append(img);
      container.append(wrap);
    }

    place(() => {
      if (useGallery) box.prepend(container);
      else header.append(container);
    });
  };

  const pickInfoboxImages = (raw) => {
    if (!raw?.length) return [];

    const all = raw
      .map((img) => {
        let src =
          img?.src || img?.original || (typeof img === "string" ? img : "");
        if (src?.startsWith?.("//")) src = `https:${src}`;
        if (!src) return null;
        const safe = safeUrl(src);
        if (safe === "#") return null;
        return { src: safe, isLogo: !!img?.logo };
      })
      .filter(Boolean);

    const seen = new Set();
    const unique = all.filter((i) => {
      if (seen.has(i.src)) return false;
      seen.add(i.src);
      return true;
    });

    const photos = unique.filter((i) => !i.isLogo);
    const pool = photos.length ? photos : unique;
    const onlyLogos = !photos.length;

    return pool.slice(0, 5).map((i) => ({
      src: i.src,
      contain: onlyLogos && i.isLogo,
    }));
  };

  const renderWebResult = (r, engine = data.engine) => {
    const favicon = r.meta_url?.favicon || r.profile?.img || "";
    const siteName = r.profile?.name || r.meta_url?.hostname || "";
    const title = r.title || "";
    const age = r.age || "";
    const url = safeUrl(r.url);
    const thumbs = thumbSources(r.thumbnail);
    const thumb = thumbs[0] || "";

    let urlPath = "";
    let urlSource = "";
    try {
      const parsed = new URL(r.url);
      urlPath =
        parsed.hostname.replace("www.", "") + parsed.pathname + parsed.search;
      urlSource = parsed.hostname;

      if (urlPath.endsWith("/")) {
        urlPath = urlPath.slice(0, -1);
      }

      if (urlSource.includes("reddit.com")) {
        const parts = parsed.pathname.split("/").filter(Boolean);
        if (parts[0] === "r" && parts[1]) {
          urlPath = `r/${parts[1]}`;
        }
      } else if (
        ["x.com", "instagram.com"].some(
          (d) => urlSource.endsWith(`.${d}`) || urlSource === d,
        )
      ) {
        const parts = parsed.pathname.split("/").filter(Boolean);
        if (parts[0]) {
          urlPath = `@${parts[0]}`;
        }
      } else if (
        [
          "wikipedia.org",
          "amazon.com",
          "amazon.co.uk",
          "amazon.ca",
          "amazon.in",
          "youtube.com",
        ].some((d) => urlSource.endsWith(`.${d}`) || urlSource === d)
      ) {
        urlPath = "";
      }
    } catch {}
    const cloakedHost = r.display_url ? r.meta_url?.hostname || "" : "";
    if (cloakedHost) {
      urlSource = cloakedHost;
      urlPath = r.display_url;
    }

    const source = document.createElement("div");
    source.className = "result-source";

    if (favicon) {
      const faviconImg = document.createElement("img");
      faviconImg.src = safeUrl(favicon);
      faviconImg.className = "favicon";
      faviconImg.alt = "";
      faviconImg.loading = "lazy";
      faviconImg.onerror = () => {
        const base = urlSource.split(".").slice(-2).join(".");
        const ddg = `https://external-content.duckduckgo.com/ip3/${base}.ico`;
        if (base && faviconImg.src !== ddg) faviconImg.src = ddg;
        else faviconImg.parentElement.remove();
      };
      source.append(favBox(faviconImg));
    }

    const siteNameSpan = document.createElement("span");
    siteNameSpan.className = "site-name";
    siteNameSpan.textContent = siteName;
    source.append(siteNameSpan);

    if (urlPath.length > 26) urlPath = `${urlPath.slice(0, 25).trimEnd()}…`;
    if (urlPath) {
      const urlPathSpan = document.createElement("span");
      urlPathSpan.className = "url-path";
      urlPathSpan.textContent = urlPath.replace(" › home", "");
      source.append(urlPathSpan);
    }

    if (age) {
      const ageSpan = document.createElement("span");
      ageSpan.className = "age";
      ageSpan.textContent = age;
      source.append(ageSpan);
    }

    const titleEl = document.createElement("a");
    titleEl.href = url;
    titleEl.className = "result-title";
    titleEl.textContent = title;

    const desc = document.createElement("p");
    desc.className = "result-desc";
    if (
      ![
        "brave",
        "bing",
        "duckduckgo",
        "seznam",
        "startpage",
        "mojeek",
        "naver",
      ].includes(engine)
    )
      desc.textContent = r.description || "";
    else desc.innerHTML = safeHtml(r.description);
    const extract = data.results?.infobox?.results?.[0]?.extract;
    if (
      extract &&
      (r.meta_url?.hostname || urlSource).endsWith("wikipedia.org") &&
      /^[A-Z][\w ]{1,20}: |\(\d{4}-\d\d-\d\d\)/.test(desc.textContent)
    )
      desc.textContent =
        extract.match(/^.{80,280}?[.!?](?=\s|$)/)?.[0] || extract.slice(0, 280);
    const lowTitle = title.toLowerCase();
    const lowQuery = (currentQuery || "").trim().toLowerCase();
    for (const b of desc.querySelectorAll("strong, b")) {
      const text = b.textContent.trim().toLowerCase();
      if (
        lowTitle.includes(text) ||
        (lowQuery && lowTitle.includes(lowQuery) && text.includes(lowQuery))
      )
        b.replaceWith(b.textContent);
    }

    const content = document.createElement("div");
    content.className = "result-content";
    content.append(source, titleEl, desc);

    const entityInfo = data.results?.infobox?.results?.[0];
    let entityHost = "";
    try {
      if (isEntity(entityInfo)) entityHost = new URL(entityInfo.url).hostname;
    } catch {}
    const coveredByEntity = entityHost && r.meta_url?.hostname === entityHost;

    if (r.deep_results?.buttons?.length && !coveredByEntity) {
      const sitelinks = document.createElement("div");
      sitelinks.className = "sitelinks";
      for (const b of r.deep_results.buttons.slice(0, 4)) {
        const link = document.createElement("a");
        link.href = safeUrl(b.url);
        link.className = "sitelink";
        link.textContent = b.title;
        sitelinks.append(link);
      }
      content.append(sitelinks);
    }

    if (r.cluster?.length) {
      const cluster = document.createElement("div");
      cluster.className = "link-cluster";
      for (const c of r.cluster) {
        const item = document.createElement("div");
        item.className = "link-cluster-item";

        const link = document.createElement("a");
        link.href = safeUrl(c.url);
        link.className = "link-cluster-title";
        link.textContent = c.title || c.label;
        item.append(link);

        if (c.description) {
          const desc = document.createElement("div");
          desc.className = "link-cluster-desc";
          if (
            ![
              "brave",
              "bing",
              "duckduckgo",
              "seznam",
              "startpage",
              "mojeek",
              "naver",
            ].includes(engine)
          )
            desc.textContent = c.description;
          else desc.innerHTML = safeHtml(c.description);
          item.append(desc);
        }

        cluster.append(item);
      }
      content.append(cluster);
    }

    const article = document.createElement("article");
    article.className = "result web-result";
    article.dataset.url = targetUrl(r) || "";
    if (cloakedHost) article.dataset.display = r.display_url;
    article.append(content);

    const infoPicks =
      r === data.results?.web?.results?.[0] && data.results?.infobox
        ? pickInfoboxImages(data.results.infobox.results?.[0]?.images)
        : null;
    const infoboxTakesThumb =
      infoPicks &&
      (infoPicks.every((p) => p.contain) ||
        infoPicks.some((p) => p.src === safeUrl(thumb)));
    if (
      thumb &&
      !infoboxTakesThumb &&
      pref("ms-thumbs") !== "0" &&
      (!hasHadWebResult || urlSource.endsWith("wikipedia.org"))
    ) {
      const thumbLink = document.createElement("a");
      thumbLink.href = url;
      thumbLink.className = "result-thumb-link";
      const thumbImg = document.createElement("img");
      thumbImg.className = "result-thumb";
      thumbImg.alt = "";
      thumbImg.loading = "lazy";
      loadThumb(thumbImg, thumbs, () => {
        if (article.offsetHeight)
          article.style.minHeight = `${article.offsetHeight}px`;
        thumbLink.remove();
      });
      thumbLink.append(thumbImg);
      if (!hasHadWebResult) firstWebThumb = { link: thumbLink, src: thumb };
      article.append(thumbLink);
    }

    if (webCount < 2) {
      const real = targetUrl(r) || "";
      const source = URL.canParse(real) ? new URL(real) : null;
      const sourceHost = source?.hostname.replace(/^www\./, "") || "";
      const embed = (el) => {
        article.querySelector(".result-thumb-link")?.remove();
        article.prepend(el);
        article.classList.add("embedded-result");
      };

      if (
        !videoShown &&
        (sourceHost === "youtube.com" || sourceHost.endsWith(".youtube.com"))
      ) {
        const videoIdMatch = real.match(/[?&]v=([^&]+)/);

        if (videoIdMatch) {
          const videoId = videoIdMatch[1];
          videoShown = true;
          const iframe = document.createElement("iframe");
          iframe.style.cssText = `width:100%;aspect-ratio:16/9;border-radius:6px;border:1px solid rgb(49, 50, 68);background-color:black;`;
          iframe.src = `https://www.youtube-nocookie.com/embed/${videoId}?enablejsapi=1`;
          iframe.allow = "encrypted-media";
          iframe.loading = "lazy";
          iframe.referrerPolicy = "strict-origin-when-cross-origin";

          iframe.title = r.title || "video preview";
          iframe.allowFullscreen = true;
          article.prepend(iframe);

          article.classList.add("youtube-featured", "embedded-result");

          iframe.addEventListener("load", () => {
            const handshake = JSON.stringify({
              event: "listening",
              id: videoId,
              channel: "widget",
            });
            const subscribe = JSON.stringify({
              event: "command",
              func: "addEventListener",
              args: ["onError"],
              id: videoId,
              channel: "widget",
            });
            iframe.contentWindow?.postMessage(handshake, "*");
            iframe.contentWindow?.postMessage(subscribe, "*");
          });

          const onErrorMessage = (e) => {
            if (e.source !== iframe.contentWindow) return;
            let data;
            try {
              data = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
            } catch {
              return;
            }
            if (data?.event !== "onError") return;
            if (![100, 101, 150, 153].includes(data.info)) return;

            window.removeEventListener("message", onErrorMessage);

            const fallback = document.createElement("a");
            fallback.href = `https://www.youtube.com/watch?v=${videoId}`;
            fallback.target = "_blank";
            fallback.rel = "noopener";
            fallback.style.cssText = `position:relative;display:block;width:100%;aspect-ratio:16/9;border-radius:6px;border:1px solid rgb(49, 50, 68);background:#000 center/cover no-repeat;overflow:hidden;`;
            fallback.innerHTML = `<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;"><svg fill="#fff" height="80px" viewBox="0 0 24 24" width="80px"><path d="M21.58 7.19c-.23-.86-.91-1.54-1.77-1.77C18.25 5 12 5 12 5s-6.25 0-7.81.42c-.86.23-1.54.91-1.77 1.77C2 8.75 2 12 2 12s0 3.25.42 4.81c.23.86.91 1.54 1.77 1.77C5.75 19 12 19 12 19s6.25 0 7.81-.42c.86-.23 1.54-.91 1.77-1.77C22 15.25 22 12 22 12s0-3.25-.42-4.81zM10 15V9l5.2 3-5.2 3z"></path></svg></div>`;

            const probe = new Image();
            probe.onload = () => {
              fallback.style.backgroundImage =
                probe.naturalWidth > 120
                  ? `url(${probe.src})`
                  : `url(https://i.ytimg.com/vi/${videoId}/hqdefault.jpg)`;
            };
            probe.onerror = () => {
              fallback.style.backgroundImage = `url(https://i.ytimg.com/vi/${videoId}/hqdefault.jpg)`;
            };
            probe.src = `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`;

            iframe.replaceWith(fallback);
          };
          window.addEventListener("message", onErrorMessage);
        }
      }

      if (
        sourceHost === "polymarket.com" ||
        sourceHost.endsWith(".polymarket.com")
      ) {
        const eventMatch = real.match(/\/event\/([^/?]+)/);
        if (eventMatch) {
          const eventSlug = eventMatch[1];
          const iframe = document.createElement("iframe");
          iframe.style.cssText = `width:100%;aspect-ratio:730/300;border:0;`;
          iframe.title = "polymarket-market-iframe";
          iframe.src = `https://embed.polymarket.com/market?event=${eventSlug}&rotate=true&theme=dark&liveactivity=true&buttons=false&border=true&width=730&height=300`;
          iframe.width = "730";
          iframe.height = "300";
          iframe.frameBorder = "0";
          iframe.loading = "lazy";
          embed(iframe);
        }
      }

      if (
        !ipShown &&
        ["whatismyipaddress.com", "whatismyip.com", "showmyip.com"].includes(
          sourceHost,
        ) &&
        source.pathname === "/"
      ) {
        ipShown = true;
        const ipFrame = document.createElement("div");
        ipFrame.style.cssText = `border-bottom: 1px solid var(--surface0);padding: 14px 11px;`;
        ipFrame.innerHTML = `<p style="margin-top: 0px;color: var(--subtext);margin-bottom: 10px;">your ip is:</p><p class="ip" style="font-size: 21px;margin: 0px;font-variant-numeric: tabular-nums lining-nums;font-weight: 500;">...</p><p style="margin: 0px;margin-top: 6px;font-size: 15px;color: var(--subtext);display: flex;align-items: center;gap: 6px;min-height: ${innerWidth < 600 ? 2 : 1}lh;" class="ipdata">loading data...</p>`;

        (async () => {
          const ip = await (
            await fetch(
              "https://api.country.is/?fields=city,continent,subdivision,postal,location,asn",
            )
          ).json();

          ipFrame.querySelector(".ip").textContent = ip.ip;
          const place = [ip.city, ip.country].filter(Boolean).join(", ");
          const logo = Object.assign(new Image(20, 20), {
            alt: "",
            src: `https://tiagozip.github.io/asn-data/logos/${ip.asn?.number}.png`,
            onerror: () => logo.remove(),
          });
          logo.style.borderRadius = "4px";
          ipFrame
            .querySelector(".ipdata")
            .replaceChildren(
              ...(ip.asn
                ? [
                    logo,
                    `${ip.asn.organization} (as${ip.asn.number}) // ${place}`,
                  ]
                : [place]),
            );
        })().catch(() => {
          ipFrame.remove();
          article.classList.remove("embedded-result");
        });

        embed(ipFrame);
      }

      if (sourceHost === "codepen.io") {
        const codepenMatch = real.match(/codepen\.io\/([^/]+)\/pen\/([^/?]+)/);
        if (codepenMatch) {
          const [, username, penId] = codepenMatch;
          const iframe = document.createElement("iframe");
          iframe.style.cssText = `width:100%;aspect-ratio:560/300;border:0;`;
          iframe.src = `https://codepen.io/${username}/embed/preview/${penId}?default-tabs=result&height=520`;
          iframe.allow = "accelerometer; encrypted-media; gyroscope";
          iframe.loading = "lazy";
          iframe.title = "CodePen Embed";
          embed(iframe);
        }
      }

      if (
        sourceHost === "music.apple.com" ||
        sourceHost.endsWith(".music.apple.com")
      ) {
        const appleMatch = real.match(/\/(album|playlist|song)\/([^?]+)/);
        if (appleMatch) {
          const fullPath = real.split("music.apple.com")[1];
          const iframe = document.createElement("iframe");
          iframe.style.cssText = `width:100%;height:450px;border:0;`;
          const player = new URL(fullPath, "https://embed.music.apple.com");
          player.searchParams.set("theme", "dark");
          iframe.src = player.href;
          iframe.allow = "autoplay; encrypted-media";
          iframe.loading = "lazy";
          embed(iframe);
        }
      }
    }

    const spotifyMatch =
      !spotifyShown &&
      webCount < 2 &&
      targetUrl(r)?.match(
        /^https:\/\/open\.spotify\.com\/(?:intl-[\w-]+\/)?(track|album|artist|playlist|episode|show)\/([a-zA-Z0-9]{22})/,
      );
    if (spotifyMatch) {
      const [, type, id] = spotifyMatch;
      spotifyShown = true;
      const iframe = document.createElement("iframe");
      iframe.className = `spotify-embed ${type}`;
      iframe.src = `https://open.spotify.com/embed/${type}/${id}?utm_source=metasearch`;
      iframe.allow =
        "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture";
      iframe.loading = "lazy";
      iframe.title = r.title || "spotify player";
      article.querySelector(".result-thumb-link")?.remove();
      article.prepend(iframe);
      article.classList.add("spotify-featured", "embedded-result");
    }
    webCount++;
    hasHadWebResult = true;

    return article;
  };

  const renderNewsResult = (r) => {
    const favicon = r.meta_url?.favicon || r.profile?.img || "";
    const siteName =
      r.profile?.name || r.meta_url?.hostname?.replace(/^www\./, "") || "";
    const title = r.title || "";
    const age = shortAge(r.age);
    const url = safeUrl(r.url);
    const thumbs = thumbSources(r.thumbnail);

    const card = document.createElement("a");
    card.href = url;
    card.className = "news-card";

    const placeholder = () => {
      const box = document.createElement("div");
      box.className = "news-card-thumb-placeholder";
      const name = document.createElement("span");
      name.textContent = siteName;
      box.append(name);
      return box;
    };
    if (thumbs.length) {
      const img = document.createElement("img");
      img.className = "news-card-thumb";
      img.alt = "";
      img.loading = "lazy";
      loadThumb(img, thumbs, () => img.replaceWith(placeholder()));
      card.append(img);
    } else card.append(placeholder());

    const header = document.createElement("div");
    header.className = "news-card-header";

    const sourceEl = document.createElement("div");
    sourceEl.className = "news-card-source";

    if (favicon) {
      const faviconImg = document.createElement("img");
      faviconImg.src = safeUrl(favicon);
      faviconImg.className = "favicon";
      faviconImg.alt = "";
      faviconImg.loading = "lazy";
      faviconImg.onerror = () => faviconImg.parentElement.remove();
      sourceEl.append(favBox(faviconImg));
    }

    const siteNameSpan = document.createElement("span");
    siteNameSpan.className = "news-card-site";
    siteNameSpan.textContent = siteName;
    sourceEl.append(siteNameSpan);

    header.append(sourceEl);

    if (age) {
      const ageSpan = document.createElement("span");
      ageSpan.className = "news-card-age";
      ageSpan.textContent = age;
      header.append(ageSpan);
    }

    card.append(header);

    const titleEl = document.createElement("div");
    titleEl.className = "news-card-title";
    titleEl.textContent = title;
    card.append(titleEl);

    return card;
  };

  const renderVideoResult = (r, compact = false) => {
    const siteName = r.profile?.name || r.meta_url?.hostname || "";
    const url = safeUrl(r.url);
    const ytId = url.match(
      /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/,
    )?.[1];
    const thumbs = [
      ...(ytId
        ? [
            `https://i.ytimg.com/vi/${ytId}/hq720.jpg`,
            `https://i.ytimg.com/vi/${ytId}/mqdefault.jpg`,
          ]
        : []),
      ...thumbSources(r.thumbnail, r.video?.thumbnail),
      ...(!ytId && url.startsWith("https://")
        ? [`/vthumb?u=${encodeURIComponent(url)}`]
        : []),
    ];
    if (/is not (?:currently )?available on this device/i.test(r.title || ""))
      return null;
    const duration = (() => {
      const raw = String(r.video?.duration || "");
      const iso = raw.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
      const parts = iso
        ? [iso[1], iso[2], iso[3]].map((n) => Number(n) || 0)
        : raw.split(":").map(Number);
      if (!raw || parts.some(Number.isNaN) || parts.length > 3) return "";
      while (parts.length > 2 && !parts[0]) parts.shift();
      const [head, ...rest] = parts;
      if (!parts.some(Boolean)) return "";
      return [
        String(head),
        ...rest.map((n) => String(n).padStart(2, "0")),
      ].join(":");
    })();
    const creator = r.video?.creator || "";
    const age = shortAge(r.age);

    const thumbContainer = document.createElement("a");
    thumbContainer.className = "video-thumb-container";
    thumbContainer.href = url;
    thumbContainer.tabIndex = -1;
    thumbContainer.setAttribute("aria-hidden", "true");

    const placeholder = () => {
      const box = document.createElement("div");
      box.className = "video-thumb-placeholder";
      const icon = r.meta_url?.favicon || r.profile?.img;
      if (icon) {
        const fav = document.createElement("img");
        fav.src = safeUrl(icon);
        fav.alt = "";
        fav.onerror = () => fav.remove();
        box.append(fav);
      }
      return box;
    };
    if (thumbs.length) {
      const thumbImg = document.createElement("img");
      thumbImg.className = "video-thumb";
      thumbImg.alt = "";
      thumbImg.loading = "lazy";
      loadThumb(thumbImg, thumbs, () => thumbImg.replaceWith(placeholder()));
      thumbContainer.append(thumbImg);
    } else thumbContainer.append(placeholder());

    if (duration) {
      const durationSpan = document.createElement("span");
      durationSpan.className = "video-duration";
      durationSpan.textContent = duration;
      thumbContainer.append(durationSpan);
    }

    const titleEl = document.createElement("a");
    titleEl.href = url;
    titleEl.className = "result-title";
    const titleText = document.createElement("span");
    titleText.textContent = (r.title || "")
      .replace(
        /\s+[-|–]\s+(?:YouTube|TikTok|Vimeo|Dailymotion|Facebook|Instagram)$/i,
        "",
      )
      .replace(/\s*[([【「][^)\]】」]*$/, "");
    titleEl.append(titleText);

    const creatorSpan = document.createElement("span");
    creatorSpan.className = "creator";
    creatorSpan.textContent = creator || siteName;

    const videoMeta = document.createElement("div");
    videoMeta.className = "video-meta";
    videoMeta.append(creatorSpan);

    if (age) {
      const ageSpan = document.createElement("span");
      ageSpan.className = "age";
      ageSpan.textContent = age;
      videoMeta.append(ageSpan);
    }

    const content = document.createElement("div");
    content.className = "result-content";
    content.append(titleEl, videoMeta);

    const article = document.createElement("article");
    article.className = `result video-result ${compact ? "video-compact" : ""}`;
    article.append(thumbContainer, content);

    return article;
  };

  const plainText = (html) =>
    (
      new DOMParser().parseFromString(
        String(html || "").replace(/<\/p>|<br\s*\/?>|<\/li>/gi, " $&"),
        "text/html",
      ).body.textContent || ""
    )
      .replace(/\s+/g, " ")
      .trim();

  const renderDiscussionResult = (r) => {
    let host = "";
    try {
      host = new URL(r.url).hostname.replace(/^www\./, "");
    } catch {}
    const forumName = r.data?.forum_name || host || "";
    const title = r.title || "";
    const url = safeUrl(r.url);
    const age = r.age || "";

    const source = document.createElement("div");
    source.className = "message-source";
    const forumSpan = document.createElement("span");
    forumSpan.className = "forum-name";
    forumSpan.textContent = forumName;
    source.append(forumSpan);
    if (age) {
      const ageSpan = document.createElement("span");
      ageSpan.textContent = age;
      source.append(ageSpan);
    }

    const thread = document.createElement("div");
    thread.className = "discussion-thread";
    const addMessage = (kind, text, heading) => {
      const row = document.createElement("div");
      row.className = `message ${kind}`;
      const avatar = document.createElement("div");
      avatar.className = "message-avatar";
      const blank = document.createElement("span");
      avatar.append(blank);
      const useDefault = () => {
        const pfp = document.createElement("img");
        pfp.alt = "";
        pfp.width = 24;
        pfp.height = 24;
        pfp.loading = "lazy";
        pfp.onerror = () => pfp.replaceWith(blank);
        pfp.src = avatarUrl(url, kind);
        blank.replaceWith(pfp);
      };
      if (kind === "asker" && /reddit\.com\/r\//.test(url)) {
        const seen = new IntersectionObserver(
          ([entry]) => {
            if (!entry.isIntersecting) return;
            seen.disconnect();
            redditPfp(url)
              .catch(() => null)
              .then((real) => (real ? blank.replaceWith(real) : useDefault()));
          },
          { rootMargin: "300px" },
        );
        seen.observe(blank);
      } else useDefault();
      const main = document.createElement("div");
      main.className = "message-main";
      const body = document.createElement("div");
      body.className = "message-text";
      if (heading) body.append(source, heading);
      if (text) {
        const p = document.createElement("p");
        p.textContent = text;
        const more = document.createElement("button");
        more.className = "message-more";
        more.type = "button";
        more.hidden = true;
        more.textContent = "read more";
        more.setAttribute(
          "aria-label",
          `read more of the ${heading ? "post" : "top reply"}, ${title}`,
        );
        const observer = new ResizeObserver(() => {
          more.hidden = p.scrollHeight <= p.clientHeight + 1;
        });
        observer.observe(p);
        more.onclick = () => {
          observer.disconnect();
          p.classList.add("open");
          more.remove();
        };
        body.append(p, more);
      }
      main.append(body);
      row.append(avatar, main);
      thread.append(row);
      return main;
    };

    const titleEl = document.createElement("a");
    titleEl.href = url;
    titleEl.className = "result-title";
    titleEl.textContent = title;

    const post = plainText(r.data?.question);
    const reply = pickReply(post, plainText(r.data?.top_comment));
    const asked = addMessage("asker", post, titleEl);
    const stats = threadStats(r.data);
    if (stats.length) {
      const row = document.createElement("div");
      row.className = "message-stats";
      for (const { kind, text, label } of stats) {
        const stat = document.createElement("span");
        stat.title = label;
        stat.innerHTML = ICONS[kind];
        stat.append(text);
        row.append(stat);
      }
      asked.append(row);
    }
    if (reply) addMessage("answerer", reply);

    const content = document.createElement("div");
    content.className = "result-content";
    content.append(thread);

    const article = document.createElement("article");
    article.className = "result discussion-result";
    article.append(content);

    return article;
  };

  const undyne = (() => {
    let worker;
    let seq = 0;
    const pending = new Map();
    const fail = (err) => {
      for (const { reject } of pending.values()) reject(err);
      pending.clear();
      worker?.terminate();
      worker = null;
    };
    const allowed = () => {
      const c = navigator.connection;
      return (
        typeof Worker === "function" &&
        !c?.saveData &&
        c?.type !== "cellular" &&
        !["slow-2g", "2g", "3g"].includes(c?.effectiveType)
      );
    };
    const start = () => {
      if (worker || !allowed()) return worker;
      worker = new Worker("/s/undyne/index.js", { type: "module" });
      worker.onmessage = ({ data }) => {
        const p = pending.get(data.id);
        pending.delete(data.id);
        if (data.error) p?.reject(new Error(data.error));
        else p?.resolve(data.spans);
      };
      worker.onerror = (e) => fail(new Error(e.message || "undyne failed"));
      return worker;
    };
    const run = (answer, question) =>
      new Promise((resolve, reject) => {
        if (!start()) return resolve([]);
        const id = ++seq;
        pending.set(id, { resolve, reject });
        worker.postMessage({ id, answer, question });
      });
    return { start, run };
  })();

  const highlightFaqAnswer = async (el, question) => {
    if ("highlighted" in el.dataset) return;
    el.dataset.highlighted = "";
    const segs = [];
    let text = "";
    const walk = (node) => {
      for (const child of node.childNodes) {
        if (child.nodeType === Node.TEXT_NODE) {
          segs.push([child, text.length]);
          text += child.data;
          continue;
        }
        if (child.nodeName === "BR") {
          text += "\n";
          continue;
        }
        if (child.nodeName === "SPAN") continue;
        const block = /^(P|LI|UL|OL)$/.test(child.nodeName);
        if (block && text && !text.endsWith("\n")) text += "\n";
        walk(child);
        if (block && !text.endsWith("\n")) text += "\n";
      }
    };
    walk(el);
    const words = text.toLowerCase().match(/\p{L}+/gu) || [];
    const english = words.filter((w) =>
      /^(the|is|of|and|to|a|in|it|that|for|are|with|as|was|be|on|or|by|can|this)$/.test(
        w,
      ),
    ).length;
    if (words.length < 6 || english / words.length < 0.12) return;

    const spans = await undyne.run(text, question).catch(() => []);
    for (const [ri, [b, e]] of spans.toReversed().entries()) {
      const first = segs.find(([n, s]) => b >= s && b < s + n.data.length);
      const last = segs.findLast(([n, s]) => e > s && e <= s + n.data.length);
      if (!first || !last) continue;
      const range = document.createRange();
      if (b === first[1]) {
        let node = first[0];
        while (
          /^(STRONG|B|EM|A)$/.test(node.parentNode.nodeName) &&
          !node.previousSibling
        ) {
          node = node.parentNode;
        }
        range.setStartBefore(node);
      } else {
        range.setStart(first[0], b - first[1]);
      }
      if (e === last[1] + last[0].data.length) {
        let node = last[0];
        while (
          /^(STRONG|B|EM|A)$/.test(node.parentNode.nodeName) &&
          !node.nextSibling
        ) {
          node = node.parentNode;
        }
        range.setEndAfter(node);
      } else {
        range.setEnd(last[0], e - last[1]);
      }
      const mark = document.createElement("mark");
      mark.style.setProperty("--i", spans.length - 1 - ri);
      mark.append(range.extractContents());
      range.insertNode(mark);
    }
  };

  const renderFaqResult = (r, group) => {
    const item = document.createElement("div");
    item.className = "faq-item";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "faq-question";
    btn.setAttribute("aria-expanded", "false");
    const q = document.createElement("span");
    q.className = "faq-question-text";
    q.textContent = r.question || "";
    const icon = document.createElement("span");
    icon.className = "faq-icon";
    icon.setAttribute("aria-hidden", "true");
    btn.append(q, icon);

    const panel = document.createElement("div");
    panel.className = "faq-panel";
    panel.hidden = true;

    const inner = document.createElement("div");
    inner.className = "faq-panel-inner";

    const answerDiv = document.createElement("div");
    answerDiv.className = "faq-answer";
    answerDiv.innerHTML = safeHtml(r.answer || "");
    inner.append(answerDiv);

    const source = document.createElement("a");
    source.className = "faq-source";
    source.href = safeUrl(r.url);
    if (r.meta_url?.favicon) {
      const favicon = document.createElement("img");
      favicon.src = safeUrl(r.meta_url.favicon);
      favicon.className = "favicon";
      favicon.alt = "";
      favicon.loading = "lazy";
      favicon.onerror = () => favicon.parentElement.remove();
      source.append(favBox(favicon));
    }
    const host = document.createElement("span");
    host.className = "faq-source-host";
    host.textContent = r.meta_url?.hostname || r.title || "";
    const ttl = document.createElement("span");
    ttl.className = "faq-source-title";
    ttl.textContent = r.title && r.title !== host.textContent ? r.title : "";
    source.append(host, ttl);
    inner.append(source);
    panel.append(inner);

    const setOpen = (open) => {
      item.classList.toggle("open", open);
      btn.setAttribute("aria-expanded", String(open));
      const startH = panel.hidden ? 0 : panel.getBoundingClientRect().height;
      for (const a of panel.getAnimations()) a.cancel();
      panel.hidden = false;
      panel.style.height = "auto";
      panel.style.overflow = "hidden";
      const endH = open ? panel.getBoundingClientRect().height : 0;
      if (reducedMotion || startH === endH) {
        panel.hidden = !open;
        panel.style.height = "";
        panel.style.overflow = "";
        return;
      }
      const anim = panel.animate(
        [
          { height: `${startH}px`, opacity: open ? 0.4 : 1 },
          { height: `${endH}px`, opacity: open ? 1 : 0 },
        ],
        {
          duration: open ? 260 : 195,
          easing: "cubic-bezier(0.23, 1, 0.32, 1)",
          fill: "both",
        },
      );
      anim.finished
        .then(() => {
          panel.hidden = !open;
          panel.style.height = "";
          panel.style.overflow = "";
          anim.cancel();
        })
        .catch(() => {});
    };

    btn.addEventListener("click", () => {
      const open = !item.classList.contains("open");
      if (open && group.current && group.current !== item) {
        group.current.__setOpen(false);
      }
      group.current = open ? item : null;
      setOpen(open);
      if (open && pref("ms-highlight") !== "0")
        highlightFaqAnswer(answerDiv, r.question || "");
    });
    item.__setOpen = setOpen;

    item.append(btn, panel);
    return item;
  };

  const renderFaqSection = (faq) => {
    if (!faq?.results?.length) return null;

    const section = document.createElement("section");
    section.className = "faq-section";

    const heading = document.createElement("h3");
    heading.textContent = "people also ask";
    section.append(heading);

    const list = document.createElement("div");
    list.className = "faq-list";
    const group = { current: null };
    for (const type of ["pointerover", "focusin"]) {
      list.addEventListener(
        type,
        () => {
          if (pref("ms-highlight") !== "0") undyne.start();
        },
        { once: true },
      );
    }
    for (const item of faq.results.slice(0, 5)) {
      list.append(renderFaqResult(item, group));
    }
    section.append(list);

    return section;
  };

  const placeLike = (info) =>
    (info.attributes || []).some((a) =>
      /^(?:headquarters|industry|location|country|coordinates|highest point|elevation|area|population\b.*)$/i.test(
        String(a?.[0] || "")
          .replace(/<[^>]+>/g, "")
          .replace(/:$/, "")
          .trim(),
      ),
    );
  const tool = document.getElementById("tool");
  const isEntity = (info) =>
    !tool.firstChild &&
    !(info?.sidebar ?? placeLike(info)) &&
    info?.attributes?.length >= 3 &&
    info.images?.length > 0 &&
    !info.data?.answer &&
    !info.data?.suggestedAnswers?.length;

  const renderInfobox = (infobox) => {
    if (!infobox?.results?.length) return null;
    const info = infobox.results[0];
    const entity = isEntity(info);
    const attachScrollbar = (card, scroller, onDragStart) => {
      const track = document.createElement("div");
      track.className = "entity-osb";
      const thumb = document.createElement("div");
      thumb.className = "entity-osb-thumb";
      track.append(thumb);
      card.append(track);
      let hideTimer;
      let thumbH = 0;
      const sync = () => {
        const max = scroller.scrollHeight - scroller.clientHeight;
        card.classList.toggle("at-end", scroller.scrollTop >= max - 2);
        card.classList.toggle("scrolled", scroller.scrollTop > 2);
        track.hidden = max <= 0;
        if (max <= 0) return;
        track.style.top = `${scroller.offsetTop + 4}px`;
        track.style.height = `${scroller.clientHeight - 16}px`;
        const trackH = scroller.clientHeight - 16;
        thumbH = Math.max(
          24,
          (trackH * scroller.clientHeight) / scroller.scrollHeight,
        );
        thumb.style.height = `${thumbH}px`;
        thumb.style.translate = `0 ${((trackH - thumbH) * scroller.scrollTop) / max}px`;
      };
      const flash = () => {
        track.classList.add("on");
        clearTimeout(hideTimer);
        hideTimer = setTimeout(() => track.classList.remove("on"), 900);
      };
      scroller.addEventListener(
        "scroll",
        () => {
          sync();
          flash();
        },
        { passive: true },
      );
      card.addEventListener("pointerenter", () => {
        sync();
        flash();
      });
      thumb.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        thumb.setPointerCapture(e.pointerId);
        track.classList.add("drag");
        onDragStart?.();
        const startY = e.clientY;
        const startTop = scroller.scrollTop;
        const move = (ev) => {
          const max = scroller.scrollHeight - scroller.clientHeight;
          scroller.scrollTop =
            startTop +
            ((ev.clientY - startY) * max) /
              (scroller.clientHeight - 16 - thumbH || 1);
        };
        const up = () => {
          track.classList.remove("drag");
          thumb.removeEventListener("pointermove", move);
          thumb.removeEventListener("pointerup", up);
        };
        thumb.addEventListener("pointermove", move);
        thumb.addEventListener("pointerup", up);
      });
      new ResizeObserver(sync).observe(scroller);
      return track;
    };
    const desc = (info.description || "")
      .replace(/\s*\([^()]*\bQ\d+\b[^()]*\)/g, "")
      .trim();
    const longDesc = (entity && info.extract) || info.long_desc || "";
    const profiles = info.profiles || [];

    const box = document.createElement("div");
    box.className = entity ? "infobox entity" : "infobox";
    box.classList.toggle("facts-pending", !!info.pending);

    const header = document.createElement("div");
    header.className = "infobox-header";

    const headerLeft = document.createElement("div");
    headerLeft.className = "infobox-header-left";

    const titleEl = document.createElement("h2");
    titleEl.className = "infobox-title";
    const titleLink = document.createElement("a");
    titleLink.href = safeUrl(info.url);
    titleLink.target = "_blank";
    titleLink.rel = "noopener";
    titleLink.innerHTML = info.title
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
    titleEl.append(titleLink);
    headerLeft.append(titleEl);

    if (desc) {
      const descEl = document.createElement("p");
      descEl.className = "infobox-desc";
      descEl.textContent = desc;
      if (info.ratings?.length) {
        const rating = info.ratings[0];
        if (rating.ratingValue) {
          const ratingEl = document.createElement("span");
          ratingEl.className = "infobox-rating";
          ratingEl.innerHTML =
            '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M8.243 7.34l-6.38 .925l-.113 .023a1 1 0 0 0 -.44 1.684l4.622 4.499l-1.09 6.355l-.013 .11a1 1 0 0 0 1.464 .944l5.706 -3l5.693 3l.1 .046a1 1 0 0 0 1.352 -1.1l-1.091 -6.355l4.624 -4.5l.078 -.085a1 1 0 0 0 -.633 -1.62l-6.38 -.926l-2.852 -5.78a1 1 0 0 0 -1.794 0l-2.853 5.78z"/></svg>';
          ratingEl.append(
            `${rating.ratingValue}${rating.bestRating ? `/${rating.bestRating}` : ""}`,
          );
          descEl.append(" ", ratingEl);
        }
      }
      headerLeft.append(descEl);
    }

    if (longDesc && entity) {
      const sentences = longDesc.trim().split(/(?<=[.!?])\s+(?=[\p{Lu}"“(])/u);
      const kept = sentences;
      const esc = (t) =>
        t
          .replaceAll("&", "&amp;")
          .replaceAll("<", "&lt;")
          .replaceAll(">", "&gt;");
      const dimAsides = (t) =>
        esc(t).replace(
          /\([^()]{3,}\)/g,
          (m) => `<span class="entity-dim">${m}</span>`,
        );
      const lead = dimAsides(kept[0]).replace(
        /^([^,(]{2,80}?)(?=\s+(?:<span class="entity-dim">[^<]*<\/span>\s+)?(?:is|was|are|were)\b)/,
        "<strong>$1</strong>",
      );
      const longDescEl = document.createElement("div");
      longDescEl.className = "infobox-long-desc";
      const leadEl = document.createElement("p");
      leadEl.innerHTML = lead;
      longDescEl.append(leadEl);
      let lastEl = leadEl;
      if (kept.length > 1) {
        lastEl = document.createElement("p");
        lastEl.innerHTML = dimAsides(kept.slice(1).join(" "));
        longDescEl.append(lastEl);
      }
      if (safeUrl(info.url) !== "#") {
        let host = "";
        try {
          host = new URL(info.url).hostname.replace(/^(www|[a-z]{2,3})\./, "");
        } catch {}
        const more = document.createElement("a");
        more.className = "entity-read-more";
        more.href = safeUrl(info.url);
        more.target = "_blank";
        more.rel = "noopener";
        more.textContent = host;
        lastEl.append(" ", more);
      }
      longDescEl.tabIndex = 0;
      headerLeft.append(longDescEl);
      attachScrollbar(headerLeft, longDescEl);
      const fit = () => {
        headerLeft.classList.remove("fits");
        const over = longDescEl.scrollHeight - longDescEl.clientHeight;
        headerLeft.classList.toggle("fits", over <= 40);
      };
      headerLeft.fit = fit;
      let fitWidth = 0;
      new ResizeObserver(([e]) => {
        if (e.contentRect.width === fitWidth) return;
        fitWidth = e.contentRect.width;
        fit();
      }).observe(longDescEl);
      document.fonts?.ready.then(fit);
    } else if (longDesc) {
      let txt = longDesc.trim();
      const MAX = entity ? 560 : 280;
      if (txt.length > MAX) {
        const slice = txt.slice(0, MAX);
        const m = slice.match(/^[\s\S]*[.!?](?=\s|$)/);
        txt =
          m && m[0].length >= MAX * 0.5
            ? m[0].trim()
            : `${slice.slice(0, slice.lastIndexOf(" ")).trim()}…`;
      }
      const longDescEl = document.createElement("p");
      longDescEl.className = "infobox-long-desc";
      longDescEl.textContent = txt;
      headerLeft.append(longDescEl);
    }

    header.append(headerLeft);

    if (info.picture) {
      header.append(info.picture.el);
      if (info.picture.col)
        box.style.setProperty("--img-col", info.picture.col);
      box.classList.toggle("img-inside", info.picture.inside);
    } else {
      const picks = pickInfoboxImages(info.images);
      const gallery =
        !entity && picks.filter((pick) => !pick.contain).length >= 3;
      const thumb = picks.length || data.results?.web?.results?.[0]?.thumbnail;
      const logo = picks.length > 0 && picks.every((pick) => pick.contain);
      let hold;
      if (gallery || logo || (thumb && (entity || stackedCard.matches))) {
        hold = document.createElement("div");
        hold.className = `infobox-hold ${gallery ? "infobox-gallery" : "infobox-header-right count-1"}`;
        hold.setAttribute("aria-hidden", "true");
        hold.innerHTML = gallery
          ? '<span class="infobox-gallery-item sk"></span>'.repeat(2)
          : '<span class="infobox-img-wrap sk"></span>';
        if (gallery) box.append(hold);
        else header.append(hold);
      }
      const place = (mutate) => {
        const swap = () => {
          hold?.remove();
          hold = null;
          mutate?.();
        };
        if (box.isConnected) animateResize(box, swap, { duration: 260 });
        else swap();
      };
      const ready = renderInfoboxImagesAsync(
        info.images,
        box,
        header,
        info.url,
        entity,
        gallery,
        place,
      ).finally(() => {
        if (hold) place();
      });
      box.imagesReady = hold ? Promise.resolve() : ready;
    }

    box.append(header);

    if (entity) {
      const head = document.createElement("div");
      head.className = "entity-head";
      head.append(titleEl);
      const sub = headerLeft.querySelector(".infobox-desc");
      if (sub) head.append(sub);
      box.prepend(head);
    }

    if (info.data?.answer || info.data?.suggestedAnswers?.length) {
      const questionEl = document.createElement("div");
      questionEl.className = "infobox-question";

      if (info.data.answer) {
        const answerEl = document.createElement("div");
        answerEl.className = "infobox-answer";
        answerEl.classList.add("selected-answer");
        answerEl.innerHTML = safeHtml(info.data.answer.text);

        const upvoteEl = document.createElement("span");
        upvoteEl.className = "title";
        upvoteEl.innerHTML = `<b>selected answer</b> <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="icon icon-tabler icons-tabler-outline icon-tabler-chevron-up"><path stroke="none" d="M0 0h24v24H0z" fill="none"/><path d="M6 15l6 -6l6 6" /></svg> ${info.data.answer.upvoteCount || 0}`;
        answerEl.prepend(upvoteEl);
        questionEl.append(answerEl);
      }

      (info.data.suggestedAnswers || []).forEach((answer) => {
        if (answer.text === info.data.answer?.text) return;
        const answerEl = document.createElement("div");
        answerEl.className = "infobox-answer";
        answerEl.innerHTML = safeHtml(answer.text);

        const upvoteEl = document.createElement("span");
        upvoteEl.className = "title";
        upvoteEl.innerHTML = `<b>${safeHtml(String(answer.author ?? ""))}</b> <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="icon icon-tabler icons-tabler-outline icon-tabler-chevron-up"><path stroke="none" d="M0 0h24v24H0z" fill="none"/><path d="M6 15l6 -6l6 6" /></svg> ${answer.upvoteCount || 0}`;
        answerEl.prepend(upvoteEl);
        questionEl.append(answerEl);
      });

      questionEl.querySelectorAll("pre code").forEach((block) => {
        const copyBtn = document.createElement("button");
        copyBtn.className = "code-copy-btn";
        copyBtn.title = "Copy code";
        copyBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="icon icon-tabler icons-tabler-outline icon-tabler-copy"><path stroke="none" d="M0 0h24v24H0z" fill="none"/><path d="M7 9.667a2.667 2.667 0 0 1 2.667 -2.667h8.666a2.667 2.667 0 0 1 2.667 2.667v8.666a2.667 2.667 0 0 1 -2.667 2.667h-8.666a2.667 2.667 0 0 1 -2.667 -2.667l0 -8.666" /><path d="M4.012 16.737a2.005 2.005 0 0 1 -1.012 -1.737v-10c0 -1.1 .9 -2 2 -2h10c.75 0 1.158 .385 1.5 1" /></svg>`;
        copyBtn.onclick = () => {
          const or = copyBtn.innerHTML;

          navigator.clipboard.writeText(block.textContent || "");
          if (!reducedMotion)
            copyBtn.animate(
              [{ transform: "scale(0.85)" }, { transform: "scale(1)" }],
              {
                duration: 220,
                easing: "cubic-bezier(0.23, 1, 0.32, 1)",
              },
            );
          copyBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="icon icon-tabler icons-tabler-outline icon-tabler-check"><path stroke="none" d="M0 0h24v24H0z" fill="none"/><path d="M5 12l5 5l10 -10" /></svg>`;
          setTimeout(() => {
            copyBtn.innerHTML = or;
          }, 2000);
        };
        const pre = block.parentElement;
        pre.style.position = "relative";
        pre.append(copyBtn);
      });

      box.append(questionEl);

      const showMore = document.createElement("button");
      showMore.className = "infobox-toggle";
      showMore.classList.add("sticky");
      showMore.textContent = "show more";
      showMore.onclick = () => {
        animateResize(questionEl, () => {
          const expanded = questionEl.classList.toggle("expanded");
          showMore.textContent = expanded ? "show less" : "show more";
        });
      };
      box.append(showMore);

      setTimeout(async () => {
        if (questionEl.scrollHeight < 480) {
          showMore.remove();
          questionEl.classList.add("expanded");
        }
        if (!questionEl.querySelectorAll("pre code").length) return;

        const { highlight } = await import("/s/vendor/sugar-high.js");
        questionEl.querySelectorAll("pre code").forEach((block) => {
          const code = block.textContent || "";
          block.innerHTML = highlight(code);
        });
      }, 1);
    }

    const attrLink = (text) => {
      const a = document.createElement("a");
      a.className = "infobox-attr-link";
      a.href = safeUrl(/^https?:\/\//i.test(text) ? text : `https://${text}`);
      a.target = "_blank";
      a.rel = "noopener";
      const label = text
        .replace(/^https?:\/\/(www\.)?/i, "")
        .replace(/\/$/, "");
      for (const [n, part] of label.split("/").entries()) {
        if (n) a.append("/", document.createElement("wbr"));
        a.append(part);
      }
      a.insertAdjacentHTML(
        "beforeend",
        '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 15l6 -6"/><path d="M11 6l.463 -.536a5 5 0 0 1 7.071 7.072l-.534 .464"/><path d="M13 18l-.397 .534a5.068 5.068 0 0 1 -7.127 0a4.972 4.972 0 0 1 0 -7.071l.524 -.463"/></svg>',
      );
      return a;
    };

    let attrList = info.attributes || [];
    if (entity && info.facts?.length) {
      const isHead = (a) => a?.[0]?.includes("<strong>");
      const start = attrList.findIndex(
        (a) => isHead(a) && /personal/i.test(a[0]),
      );
      let end = attrList.findIndex((a, i) => i > start && isHead(a));
      if (end < 0) end = attrList.length;
      const rest =
        start > -1
          ? [...attrList.slice(0, start), ...attrList.slice(end)]
          : attrList;
      const personal = new Map(
        start > -1
          ? attrList
              .slice(start + 1, end)
              .filter((a) => a?.[1] != null)
              .map((a) => [String(a[0]).toLowerCase(), a[1]])
          : [],
      );
      const fromWikipedia = {
        "political party": "party",
        spouse: "spouse",
        education: ["education", "alma mater"],
        children: "children",
        occupation: "occupation",
      };
      attrList = [
        ...info.facts.map(([k, v]) => [
          k,
          [fromWikipedia[k.toLowerCase()]]
            .flat()
            .map((key) => personal.get(key))
            .find(Boolean) ?? v,
        ]),
        ...rest,
      ];
    } else if (entity) {
      const isHead = (a) => a?.[0]?.includes("<strong>");
      const start = attrList.findIndex(
        (a) => isHead(a) && /personal/i.test(a[0]),
      );
      if (start > -1) {
        let end = attrList.findIndex((a, i) => i > start && isHead(a));
        if (end < 0) end = attrList.length;
        attrList = [
          ...attrList.slice(start + 1, end),
          ...attrList.slice(0, start),
          ...attrList.slice(end),
        ];
      }
    }
    const hasAttrs = attrList.length;
    if (hasAttrs || profiles.length) {
      const attrsContainer = document.createElement("div");
      attrsContainer.className = "infobox-attrs-container";

      const dl = document.createElement("dl");
      dl.className = "infobox-attrs";

      const VISIBLE_COUNT = entity ? Number.POSITIVE_INFINITY : 6;
      const hasHidden = hasAttrs && attrList.length > VISIBLE_COUNT;

      if (hasAttrs) {
        for (let i = 0; i < attrList.length; i++) {
          const attr = attrList[i];
          if (Array.isArray(attr) && attr.length >= 2) {
            const isHeader = attr[0]?.includes("<strong>");
            if (isHeader) {
              const dt = document.createElement("dt");
              dt.className = "infobox-attr-header";
              dt.innerHTML = safeHtml(attr[0]);
              if (i >= VISIBLE_COUNT) dt.classList.add("hidden");
              dl.append(dt);
            } else if (attr[1] !== null) {
              const row = document.createElement("div");
              row.className = "infobox-attr-row";
              if (i >= VISIBLE_COUNT) row.classList.add("hidden");

              const dt = document.createElement("dt");
              dt.textContent = attr[0];
              const dd = document.createElement("dd");
              let val = String(attr[1]).trim();
              const inline = !attr[0] && /^([^:]{2,30}):\s+(.+)$/.exec(val);
              if (inline) {
                dt.textContent = inline[1];
                val = inline[2];
              }
              if (/^https?:\/\/\S+$/.test(val)) {
                const img = document.createElement("img");
                img.src = safeUrl(val);
                img.alt = attr[0] || "";
                img.className = "infobox-attr-img";
                img.loading = "lazy";
                img.onerror = () => {
                  dd.replaceChildren(attrLink(val));
                };
                dd.append(img);
              } else if (
                /^(?:https?:\/\/|www\.)\S+$|^(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/\S+|\.?$)/i.test(
                  val,
                ) &&
                (/^(?:https?:\/\/|www\.)|\//i.test(val) ||
                  /\.(?:com|org|net|io|dev|app|co|gov|edu|tv|me|ai|uk|de|fr|jp)$/.test(
                    val,
                  ))
              ) {
                dd.append(attrLink(val));
              } else {
                dd.innerHTML = safeHtml(attr[1]);
              }
              if (info.filled && i < (info.facts?.length || 0))
                row.classList.add("fact-in");
              row.append(dt, dd);
              dl.append(row);
            }
          }
        }
      }
      if (entity && info.pending)
        dl.prepend(
          ...[62, 48, 70, 40].map((w) => {
            const row = document.createElement("div");
            row.className = "infobox-attr-row infobox-attr-sk";
            row.setAttribute("aria-hidden", "true");
            row.innerHTML = `<dt><span class="sk" style="width:${w + 20}%"></span></dt><dd><span class="sk" style="width:${w}%"></span></dd>`;
            return row;
          }),
        );

      if (profiles.length) {
        const profilesSection = document.createElement("div");
        profilesSection.className = "infobox-profiles";
        if (hasHidden && !entity) profilesSection.classList.add("hidden");

        const icons = entity && info.brand_icons;
        const svg = (shape) =>
          `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shape}</svg>`;
        for (const profile of entity ? profiles.slice(0, 6) : profiles) {
          const link = document.createElement("a");
          link.className = "infobox-profile";
          link.href = safeUrl(profile.url);
          link.target = "_blank";
          link.rel = "noopener";

          const brand = (profile.name || profile.long_name || "")
            .toLowerCase()
            .replace(/^twitter$/, "x")
            .replace(/[^a-z0-9]/g, "");
          if (icons?.[brand]) link.innerHTML = svg(icons[brand]);
          else if (profile.img) {
            const img = document.createElement("img");
            img.src = safeUrl(profile.img);
            img.alt = profile.name || profile.long_name || "";
            img.className = "infobox-profile-icon";
            img.title = profile.name || profile.long_name || "";
            img.loading = "lazy";
            img.onerror = () => img.remove();
            link.append(img);
          }
          if (entity) {
            const name = profile.name || profile.long_name || "";
            link.setAttribute("aria-label", name);
            link.title = name;
            link.dataset.brand = brand;
            if (icons && !link.firstChild) link.innerHTML = svg(icons.world);
          }

          profilesSection.append(link);
        }
        if (entity) {
          headerLeft.append(profilesSection);
          if (!icons)
            import("/s/widgets/brand-icons.js")
              .then(({ default: all }) => {
                for (const link of profilesSection.querySelectorAll(
                  ".infobox-profile",
                )) {
                  const shape = all[link.dataset.brand];
                  if (!shape && link.querySelector("img")) continue;
                  link.innerHTML = svg(shape || all.world);
                }
              })
              .catch(() => {});
        } else dl.append(profilesSection);
      }

      let entityToggle;
      if (hasHidden || entity) {
        const toggleBtn = document.createElement("button");
        toggleBtn.className = "infobox-toggle";
        const moreLabel = entity ? "show all details" : "show more";
        const lessLabel = entity ? "show fewer details" : "show less";
        if (entity) {
          toggleBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6l6 -6"/></svg>`;
          toggleBtn.setAttribute("aria-label", moreLabel);
        } else toggleBtn.textContent = moreLabel;
        toggleBtn.setAttribute("aria-expanded", "false");
        let toggleSeq = 0;
        toggleBtn.onclick = () => {
          const expanded = !attrsContainer.classList.contains("expanded");
          if (entity)
            toggleBtn.setAttribute(
              "aria-label",
              expanded ? lessLabel : moreLabel,
            );
          else toggleBtn.textContent = expanded ? lessLabel : moreLabel;
          toggleBtn.setAttribute("aria-expanded", String(expanded));
          if (entity) {
            const from = attrsContainer.getBoundingClientRect().height;
            attrsContainer.style.height = "";
            attrsContainer.classList.remove("expanded", "floating");
            const rest = attrsContainer.getBoundingClientRect().height;
            const full = dl.scrollHeight + rest - dl.clientHeight;
            attrsContainer.classList.add("floating");
            attrsContainer.classList.toggle("expanded", expanded);
            const to = expanded
              ? Math.max(rest, Math.min(full, innerHeight * 0.7))
              : rest;
            if (expanded) attrsContainer.style.height = `${to}px`;
            else dl.scrollTo({ top: 0 });
            const seq = ++toggleSeq;
            const land = () => {
              if (
                seq === toggleSeq &&
                !attrsContainer.classList.contains("expanded")
              )
                attrsContainer.classList.remove("floating");
            };
            for (const a of attrsContainer.getAnimations()) a.cancel();
            if (reducedMotion) return land();
            attrsContainer
              .animate([{ height: `${from}px` }, { height: `${to}px` }], {
                duration: 260,
                easing: "cubic-bezier(0.23, 1, 0.32, 1)",
              })
              .finished.then(land, land);
            return;
          }
          animateResize(
            attrsContainer,
            () => attrsContainer.classList.toggle("expanded"),
            { deferCollapse: true, duration: 200 },
          );
        };
        const wrap = document.createElement("div");
        wrap.className = "infobox-toggle-wrap";
        wrap.append(toggleBtn);
        if (entity) entityToggle = wrap;
        else dl.append(wrap);
      }

      attrsContainer.append(dl);
      if (entity) {
        attrsContainer.append(entityToggle);
        dl.tabIndex = 0;
        const walker = document.createTreeWalker(dl, NodeFilter.SHOW_TEXT);
        const texts = [];
        while (walker.nextNode()) {
          if (walker.currentNode.parentElement.closest("dd"))
            texts.push(walker.currentNode);
        }
        for (const node of texts) {
          const parts = node.data.split(/(\([^()]+\)|\s?[–—]\s?)/);
          if (parts.length < 2) continue;
          node.replaceWith(
            ...parts.map((part, i) => {
              if (!(i % 2)) return part;
              const span = document.createElement("span");
              span.className = "entity-dim";
              span.textContent = part;
              return span;
            }),
          );
        }
        const track = attachScrollbar(attrsContainer, dl, () => {
          if (!attrsContainer.classList.contains("expanded"))
            entityToggle.firstChild.click();
        });
        let hoverTimer;
        attrsContainer.addEventListener("pointerenter", (e) => {
          if (
            e.pointerType !== "mouse" ||
            !matchMedia("(min-width: 961px)").matches ||
            dl.scrollHeight <= dl.clientHeight
          )
            return;
          hoverTimer = setTimeout(() => {
            if (!attrsContainer.classList.contains("expanded"))
              entityToggle.firstChild.click();
          }, 100);
        });
        attrsContainer.addEventListener("pointerleave", () => {
          clearTimeout(hoverTimer);
          if (
            attrsContainer.classList.contains("expanded") &&
            !track.classList.contains("drag")
          )
            entityToggle.firstChild.click();
        });
        attrsContainer.addEventListener("keydown", (e) => {
          if (
            e.key === "Escape" &&
            attrsContainer.classList.contains("expanded")
          )
            entityToggle.firstChild.click();
        });
      }
      box.append(attrsContainer);

      if (hasHidden) {
        const pinLabelColumn = () => {
          if (!dl.isConnected) return;
          dl.style.gridTemplateColumns = "";
          const expanded = attrsContainer.classList.contains("expanded");
          if (!expanded) attrsContainer.classList.add("expanded");
          const label = getComputedStyle(dl).gridTemplateColumns.split(" ")[0];
          if (!expanded) attrsContainer.classList.remove("expanded");
          if (label) dl.style.gridTemplateColumns = `${label} 1fr`;
        };
        requestAnimationFrame(pinLabelColumn);
        let resizeTimer;
        addEventListener("resize", () => {
          clearTimeout(resizeTimer);
          resizeTimer = setTimeout(pinLabelColumn, 150);
        });
      }
    }

    if (entity) {
      box.classList.add("collapsed");
      const more = document.createElement("button");
      more.type = "button";
      more.className = "entity-more";
      more.textContent = "show more";
      more.setAttribute("aria-expanded", "false");
      const label = (open) =>
        `<span><span class="entity-more-verb">show </span>${open ? "less" : "more"}</span><svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>`;
      more.innerHTML = label(false);
      more.onclick = () => {
        const parts = [
          box,
          header.querySelector(".infobox-header-left"),
        ].filter(Boolean);
        for (const el of parts)
          for (const anim of el.getAnimations()) anim.cancel();
        const top = box.getBoundingClientRect().top;
        const from = parts.map((el) => el.offsetHeight);
        const portrait = header.querySelector(".infobox-header-right");
        if (portrait && box.classList.contains("collapsed"))
          box.style.setProperty("--side-h", `${portrait.offsetHeight}px`);
        const open = box.classList.toggle("collapsed") === false;
        more.innerHTML = label(open);
        more.setAttribute("aria-expanded", String(open));
        if (!open && top < 0) scrollBy({ top, behavior: "instant" });
        if (reducedMotion) return;
        const timing = {
          duration: open ? 460 : 340,
          easing: "cubic-bezier(0.32, 0.72, 0, 1)",
        };
        const to = parts.map((el) => el.offsetHeight);
        parts.forEach((el, n) => {
          if (to[n] === from[n]) return;
          el.style.overflow = "clip";
          el.dataset.anim = "";
          el.animate(
            [{ height: `${from[n]}px` }, { height: `${to[n]}px` }],
            timing,
          ).finished.then(
            () => {
              el.style.overflow = "";
              delete el.dataset.anim;
            },
            () => {},
          );
        });
        if (!open) return;
        let i = 0;
        for (const el of box.querySelectorAll(
          ".infobox-long-desc > :not(:first-child), .infobox-attrs-container",
        ))
          el.animate(
            [
              { opacity: 0, translate: "0 -4px" },
              { opacity: 1, translate: "0 0" },
            ],
            {
              duration: 360,
              delay: 40 + i++ * 30,
              easing: "cubic-bezier(0.23, 1, 0.32, 1)",
              fill: "backwards",
            },
          );
      };
      const profiles = header.querySelector(".infobox-profiles");
      if (profiles) profiles.append(more);
      else header.querySelector(".infobox-header-left")?.append(more);
      const fitIcons = () => {
        if (!box.classList.contains("collapsed")) return;
        const desc = header.querySelector(".infobox-long-desc");
        const first = desc?.firstElementChild;
        const icons = [
          ...(profiles?.querySelectorAll(".infobox-profile") || []),
        ];
        for (const icon of icons) icon.classList.remove("spill");
        more.hidden = false;
        if (profiles) {
          const room = profiles.clientWidth - more.offsetWidth - 8;
          let used = 0;
          for (const icon of icons) {
            used += icon.offsetWidth + 2;
            icon.classList.toggle("spill", used > room);
          }
        }
        more.hidden =
          !!first &&
          first.scrollHeight <= first.clientHeight + 1 &&
          desc.children.length < 2 &&
          !box.querySelector(".infobox-attrs-container") &&
          !profiles?.querySelector(".spill");
      };
      new ResizeObserver(fitIcons).observe(box);
      box.fit = () => {
        headerLeft.fit?.();
        fitIcons();
      };
    }

    return box;
  };

  const hexToRgb = (hex) => {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return result
      ? {
          r: parseInt(result[1], 16),
          g: parseInt(result[2], 16),
          b: parseInt(result[3], 16),
        }
      : null;
  };

  const rgbToHsl = (r, g, b) => {
    r /= 255;
    g /= 255;
    b /= 255;
    const max = Math.max(r, g, b),
      min = Math.min(r, g, b);
    let h,
      s,
      l = (max + min) / 2;
    if (max === min) {
      h = s = 0;
    } else {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      switch (max) {
        case r:
          h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
          break;
        case g:
          h = ((b - r) / d + 2) / 6;
          break;
        case b:
          h = ((r - g) / d + 4) / 6;
          break;
      }
    }
    return {
      h: Math.round(h * 360),
      s: Math.round(s * 100),
      l: Math.round(l * 100),
    };
  };

  const COPY_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 9.667a2.667 2.667 0 0 1 2.667 -2.667h8.666a2.667 2.667 0 0 1 2.667 2.667v8.666a2.667 2.667 0 0 1 -2.667 2.667h-8.666a2.667 2.667 0 0 1 -2.667 -2.667z"/><path d="M4.012 16.737a2.005 2.005 0 0 1 -1.012 -1.737v-10c0 -1.1 .9 -2 2 -2h10c.75 0 1.158 .385 1.5 1"/></svg>`;
  const CHECK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5l10 -10"/></svg>`;

  const richCopyBtn = (getText, title = "copy") => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "rich-copy-btn";
    btn.title = title;
    btn.setAttribute("aria-label", title);
    btn.innerHTML = `<span class="rich-copy-icon">${COPY_SVG}</span><span class="rich-copy-icon check">${CHECK_SVG}</span>`;
    let timer;
    btn.onclick = () => {
      navigator.clipboard?.writeText(getText())?.catch(() => {});
      btn.classList.add("copied");
      clearTimeout(timer);
      timer = setTimeout(() => btn.classList.remove("copied"), 1400);
    };
    return btn;
  };

  const renderRichResults = (rich) => {
    if (!rich?.length) return null;
    const frag = document.createDocumentFragment();

    const covered = tool.querySelector("[data-widget]");
    for (const item of rich) {
      if (covered && item.subtype !== "news") continue;
      const section = document.createElement("section");
      section.className = "rich-result";
      section.dataset.rich = item.subtype;

      if (
        item.subtype === "calculator" &&
        item.calculator &&
        item.calculator.answer != null &&
        item.calculator.answer !== ""
      ) {
        section.classList.add("rich-calculator");
        const expr = document.createElement("div");
        expr.className = "rich-calc-expr";
        expr.textContent = item.calculator.expression;
        const answer = document.createElement("div");
        answer.className = "rich-calc-answer";
        const ans = item.calculator.answer;
        answer.textContent = `= ${
          typeof ans === "number" &&
          (ans === 0 || (Math.abs(ans) < 1e15 && Math.abs(ans) >= 1e-6))
            ? ans.toLocaleString("en", { maximumFractionDigits: 10 })
            : ans
        }`;
        section.append(
          expr,
          answer,
          richCopyBtn(() => String(item.calculator.answer), "copy answer"),
        );
        frag.append(section);
      } else if (item.subtype === "colorpicker" && item.colorpicker) {
        section.classList.add("rich-colorpicker");
        let currentColor = item.colorpicker.color;

        const pickerContainer = document.createElement("div");
        pickerContainer.className = "rich-color-picker-container";

        const preview = document.createElement("div");
        preview.className = "rich-color-preview";
        preview.style.backgroundColor = currentColor;

        const colorInput = document.createElement("input");
        colorInput.type = "color";
        colorInput.value = currentColor;
        colorInput.className = "rich-color-input";
        preview.append(colorInput);

        const info = document.createElement("div");
        info.className = "rich-color-info";

        const rows = ["hex", "rgb", "hsl"].map((name) => {
          const row = document.createElement("div");
          row.className = "rich-color-row";
          const label = document.createElement("span");
          label.className = "rich-color-label";
          label.textContent = name;
          const value = document.createElement("span");
          value.className = "rich-color-value";
          const copyBtn = richCopyBtn(() => value.textContent, `copy ${name}`);
          copyBtn.classList.add("rich-color-copy");
          row.append(label, value, copyBtn);
          info.append(row);
          return value;
        });

        const updateColorDisplay = (color) => {
          const rgb = hexToRgb(color);
          if (!rgb) return;
          const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
          const [hexEl, rgbEl, hslEl] = rows;
          hexEl.textContent = color.toUpperCase();
          rgbEl.textContent = `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
          hslEl.textContent = `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`;
        };

        colorInput.addEventListener("input", (e) => {
          currentColor = e.target.value;
          preview.style.backgroundColor = currentColor;
          updateColorDisplay(currentColor);
        });

        updateColorDisplay(currentColor);
        pickerContainer.append(preview);
        section.append(pickerContainer, info);
        frag.append(section);
      } else if (item.subtype === "weather" && item.weather) {
        section.classList.add("rich-weather");
        section.setAttribute("aria-busy", "true");
        import("/s/widgets/weather.js")
          .then((m) => m.fillWeather(section, item.weather))
          .catch(() => section.remove())
          .finally(() => section.removeAttribute("aria-busy"));
        frag.append(section);
      } else if (item.subtype === "unitConversion" && item.unitConversion) {
        section.classList.add("rich-conversion");
        const u = item.unitConversion;
        const formatUnit = (unit) => {
          const mapped = {
            poundmass: "pound",
            squaremeter: "square meter",
            squarefoot: "square foot",
            squareyard: "square yard",
            squarekilometer: "square kilometer",
            squaremile: "square mile",
            meterpersecond: "meter/second",
            kilometerperhour: "km/h",
            mileperhour: "mph",
            fluidounce: "fluid ounce",
          };
          const lower = unit.toLowerCase().replace(/[^a-z]/g, "");
          return (
            mapped[lower] ||
            unit
              .replace(/([a-z])([A-Z])/g, "$1 $2")
              .replace(/_/g, " ")
              .toLowerCase()
          );
        };
        const converted = convertUnit(
          u.amount,
          u.from_unit,
          u.to_unit,
          u.dimensionality,
        );
        const fromDisplay =
          u.amount === 1
            ? formatUnit(u.from_unit)
            : `${formatUnit(u.from_unit)}s`;
        const toNum = parseFloat(converted.toString().replace(/,/g, ""));
        const toDisplay =
          Math.abs(toNum) === 1
            ? formatUnit(u.to_unit)
            : `${formatUnit(u.to_unit)}s`;

        const result = document.createElement("div");
        result.className = "rich-conversion-result";
        result.innerHTML = `<span class="rich-conversion-from">${u.amount} ${fromDisplay}</span> = <span class="rich-conversion-to">${converted} ${toDisplay}</span>`;

        section.append(
          result,
          richCopyBtn(() => String(converted), "copy result"),
        );
        frag.append(section);
      } else if (
        item.subtype === "timezones" &&
        item.timezones?.timezones?.length
      ) {
        section.classList.add("rich-timezones");
        const tzList = document.createElement("div");
        tzList.className = "rich-tz-list";
        for (const tz of item.timezones.timezones.slice(0, 6)) {
          const tzEl = document.createElement("div");
          tzEl.className = "rich-tz-item";
          const tzTime = document.createElement("span");
          tzTime.className = "rich-tz-time";
          const raw = (tz.converted_time?.strftime || "").trim();
          const mer = raw.match(/\s+([AP]M)$/i);
          tzTime.textContent = mer ? raw.slice(0, mer.index) : raw;
          if (mer) {
            const m = document.createElement("span");
            m.className = "rich-tz-ampm";
            m.textContent = mer[1].toLowerCase();
            tzTime.append(m);
          }
          const tzLoc = document.createElement("span");
          tzLoc.className = "rich-tz-location";
          tzLoc.textContent =
            tz.converted_time?.city?.name ||
            tz.converted_time?.location ||
            tz.abbreviation;
          tzLoc.title = tzLoc.textContent;
          const tzOffset = document.createElement("span");
          tzOffset.className = "rich-tz-offset";
          tzOffset.textContent =
            tz.converted_time?.utc_diff || tz.utc_offset || "";
          tzEl.append(tzTime, tzLoc, tzOffset);
          tzList.append(tzEl);
        }
        section.append(tzList);
        frag.append(section);
      } else if (
        item.subtype === "cryptocurrency" &&
        item.cryptocurrency?.quote
      ) {
        section.classList.add("rich-crypto");
        const c = item.cryptocurrency;
        const q = c.quote;

        const header = document.createElement("div");
        header.className = "rich-crypto-header";
        if (q.image) {
          const img = document.createElement("img");
          img.src = q.image;
          img.alt = q.name;
          img.className = "rich-crypto-icon";
          header.append(img);
        }
        const name = document.createElement("span");
        name.className = "rich-crypto-name";
        name.textContent = `${q.name} (${q.symbol?.toUpperCase()})`;
        header.append(name);

        const priceSection = document.createElement("div");
        priceSection.className = "rich-crypto-price-section";

        const price = document.createElement("div");
        price.className = "rich-crypto-price";
        const currSymbol =
          c.vs_currency === "usd"
            ? "$"
            : c.vs_currency === "eur"
              ? "€"
              : c.vs_currency === "gbp"
                ? "£"
                : "";
        price.textContent =
          q.current_price != null
            ? `${currSymbol}${q.current_price.toLocaleString()}`
            : "Price unavailable";

        const stats = document.createElement("div");
        stats.className = "rich-crypto-stats";
        if (q.price_change_percentage_24h != null) {
          const change = document.createElement("span");
          change.className = `rich-crypto-change ${q.price_change_percentage_24h >= 0 ? "positive" : "negative"}`;
          change.textContent = `${q.price_change_percentage_24h >= 0 ? "+" : ""}${q.price_change_percentage_24h.toFixed(2)}% (24h)`;
          stats.append(change);
        }
        if (q.high_24h != null && q.low_24h != null) {
          const range = document.createElement("span");
          range.className = "rich-crypto-range";
          range.textContent = `24h: ${currSymbol}${q.low_24h.toLocaleString()} – ${currSymbol}${q.high_24h.toLocaleString()}`;
          stats.append(range);

          if (q.price_change_24h != null) {
            const priceChange = document.createElement("span");
            priceChange.className = `rich-crypto-price-change ${q.price_change_24h >= 0 ? "positive" : "negative"}`;
            const sign = q.price_change_24h >= 0 ? "+" : "";
            priceChange.textContent = `${sign}${currSymbol}${Math.abs(q.price_change_24h).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
            stats.append(priceChange);
          }
        }
        priceSection.append(price, stats);

        section.append(header, priceSection);

        if (c.timeseries?.ts_price?.length > 1) {
          const chartContainer = document.createElement("div");
          chartContainer.className = "rich-crypto-chart";
          const canvas = document.createElement("canvas");
          chartContainer.append(canvas);
          section.append(chartContainer);

          const prices = c.timeseries.ts_price;
          const isUp = prices[prices.length - 1][1] >= prices[0][1];
          const lineColor = isUp ? "#a6e3a1" : "#f38ba8";
          const fillColor = isUp
            ? "rgba(166, 227, 161, 0.15)"
            : "rgba(243, 139, 168, 0.15)";

          const renderChart = async () => {
            if (!window.Chart) {
              await new Promise((resolve, reject) => {
                const script = document.createElement("script");
                script.src = "/s/vendor/chart.js";
                script.onload = resolve;
                script.onerror = reject;
                document.head.append(script);
              });
            }

            new window.Chart(canvas, {
              type: "line",
              data: {
                labels: prices.map((p) => new Date(p[0])),
                datasets: [
                  {
                    data: prices.map((p) => p[1]),
                    borderColor: lineColor,
                    backgroundColor: fillColor,
                    fill: true,
                    tension: 0.3,
                    pointRadius: 0,
                    borderWidth: 2,
                  },
                ],
              },
              options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                  legend: { display: false },
                  tooltip: {
                    mode: "index",
                    intersect: false,
                    callbacks: {
                      label: (ctx) =>
                        `${currSymbol}${ctx.raw.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
                    },
                  },
                },
                scales: {
                  x: {
                    type: "category",
                    display: true,
                    grid: { display: false },
                    ticks: {
                      color: "#6c7086",
                      maxTicksLimit: 5,
                      callback: (_, idx) => {
                        const date = prices[idx]?.[0];
                        return date
                          ? new Date(date).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })
                          : "";
                      },
                    },
                  },
                  y: {
                    display: true,
                    grid: { color: "#31324433" },
                    ticks: {
                      color: "#6c7086",
                      callback: (val) =>
                        `${currSymbol}${val.toLocaleString(undefined, { maximumFractionDigits: 0 })}`,
                    },
                  },
                },
                interaction: {
                  mode: "nearest",
                  axis: "x",
                  intersect: false,
                },
              },
            });
          };
          renderChart();
        }

        frag.append(section);
      } else if (item.subtype === "unixtimestamp" && item.unixtimestamp) {
        section.classList.add("rich-timestamp");

        const display = document.createElement("div");
        display.className = "rich-timestamp-value";

        const readable = document.createElement("div");
        readable.className = "rich-timestamp-readable";

        const label = document.createElement("div");
        label.className = "rich-timestamp-label";
        label.textContent = "current unix timestamp";

        let current = Math.floor(Date.now() / 1000);
        const update = () => {
          current = Math.floor(Date.now() / 1000);
          display.textContent = current.toString();
          readable.textContent = new Date()
            .toLocaleString()
            .replace(/\s?([AP])M\b/, (_, x) => ` ${x.toLowerCase()}m`);
        };

        update();
        const tsInterval = setInterval(() => {
          if (!section.isConnected) return clearInterval(tsInterval);
          update();
        }, 1000);

        section.append(
          display,
          richCopyBtn(() => String(current), "copy timestamp"),
          label,
          readable,
        );
        frag.append(section);
      } else if (item.subtype === "news" && item.news?.articles?.length) {
        section.classList.add("rich-news");
        const h3 = document.createElement("h3");
        h3.textContent = "top stories";
        section.append(h3);
        const gallery = document.createElement("div");
        gallery.className = "news-gallery";
        for (const article of item.news.articles.slice(0, 6)) {
          gallery.append(
            renderNewsResult({
              title: article.title,
              url: article.url,
              age: article.page_age,
              meta_url: article.meta_url,
              profile: { name: article.publisher_name },
              thumbnail: article.img ? { src: article.img } : null,
            }),
          );
        }
        section.append(gallery);
        frag.append(section);
      }
    }

    return frag.childNodes.length ? frag : null;
  };

  const convertUnit = (amount, from, to, dim) => {
    const conversions = {
      mass: {
        gram: 1,
        kilogram: 1000,
        pound: 453.592,
        poundmass: 453.592,
        ounce: 28.3495,
        milligram: 0.001,
        ton: 907185,
        tonne: 1000000,
        stone: 6350.29,
      },
      length: {
        meter: 1,
        metre: 1,
        kilometer: 1000,
        kilometre: 1000,
        mile: 1609.34,
        foot: 0.3048,
        feet: 0.3048,
        inch: 0.0254,
        centimeter: 0.01,
        centimetre: 0.01,
        yard: 0.9144,
        millimeter: 0.001,
        millimetre: 0.001,
      },
      volume: {
        liter: 1,
        litre: 1,
        milliliter: 0.001,
        millilitre: 0.001,
        gallon: 3.78541,
        quart: 0.946353,
        pint: 0.473176,
        cup: 0.24,
        fluidounce: 0.0295735,
        tablespoon: 0.0147868,
        teaspoon: 0.00492892,
      },
      area: {
        squaremeter: 1,
        squarefoot: 0.092903,
        squareyard: 0.836127,
        acre: 4046.86,
        hectare: 10000,
        squarekilometer: 1000000,
        squaremile: 2590000,
      },
      time: {
        second: 1,
        minute: 60,
        hour: 3600,
        day: 86400,
        week: 604800,
        month: 2628000,
        year: 31536000,
      },
      speed: {
        meterpersecond: 1,
        kilometerperhour: 0.277778,
        mileperhour: 0.44704,
        knot: 0.514444,
      },
      digital: {
        byte: 1,
        kilobyte: 1024,
        megabyte: 1048576,
        gigabyte: 1073741824,
        terabyte: 1099511627776,
        bit: 0.125,
      },
    };

    if (dim === "temperature") {
      const fromLower = from.toLowerCase();
      const toLower = to.toLowerCase();
      if (fromLower === "celsius" && toLower === "fahrenheit")
        return ((amount * 9) / 5 + 32).toFixed(2);
      if (fromLower === "fahrenheit" && toLower === "celsius")
        return (((amount - 32) * 5) / 9).toFixed(2);
      if (fromLower === "celsius" && toLower === "kelvin")
        return (amount + 273.15).toFixed(2);
      if (fromLower === "kelvin" && toLower === "celsius")
        return (amount - 273.15).toFixed(2);
      if (fromLower === "fahrenheit" && toLower === "kelvin")
        return (((amount - 32) * 5) / 9 + 273.15).toFixed(2);
      if (fromLower === "kelvin" && toLower === "fahrenheit")
        return (((amount - 273.15) * 9) / 5 + 32).toFixed(2);
      return amount;
    }

    const table = conversions[dim];
    if (!table) return amount;

    const fromKey = from.toLowerCase().replace(/[^a-z]/g, "");
    const toKey = to.toLowerCase().replace(/[^a-z]/g, "");
    const fromFactor = table[fromKey] || 1;
    const toFactor = table[toKey] || 1;
    const result = (amount * fromFactor) / toFactor;

    if (Math.abs(result) >= 1000)
      return result.toLocaleString(undefined, { maximumFractionDigits: 2 });
    if (Math.abs(result) >= 1) return result.toFixed(4).replace(/\.?0+$/, "");
    return result.toPrecision(4);
  };

  const buildGallery = (title, results, renderCard) => {
    const section = document.createElement("section");
    section.className = `discussions-section ${title}`;
    const h3 = document.createElement("h3");
    h3.textContent = title;
    const list = document.createElement("div");
    list.className = "news-gallery";
    list.append(...results.map(renderCard));
    section.append(h3, list);
    return section;
  };

  const galleryCard = (r, href, lines) => {
    const card = document.createElement("article");
    card.className = "news-card photo-card";
    const placeholder = () => {
      const box = document.createElement("div");
      box.className = "news-card-thumb-placeholder";
      return box;
    };
    const thumbs = thumbSources(r.thumbnail);
    if (thumbs.length) {
      const img = document.createElement("img");
      img.className = "news-card-thumb";
      img.alt = "";
      img.loading = "lazy";
      loadThumb(img, thumbs, () => img.replaceWith(placeholder()));
      card.append(img);
    } else card.append(placeholder());

    const body = document.createElement("div");
    body.className = "photo-card-body";
    const title = document.createElement("a");
    title.className = "photo-card-title";
    title.href = href;
    title.textContent = r.title;
    body.append(title);
    if (r.rating) {
      const row = document.createElement("p");
      row.className = "photo-card-rating";
      const score = Number(r.rating.value).toFixed(1);
      row.innerHTML = `<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="m12 2.6 2.9 5.9 6.5.95-4.7 4.58 1.1 6.47L12 17.45 6.2 20.5l1.1-6.47L2.6 9.45l6.5-.95z"/></svg>`;
      const value = document.createElement("strong");
      value.textContent = score;
      const count = document.createElement("span");
      count.textContent = r.rating.count
        ? `${r.rating.count.toLocaleString("en")} reviews`
        : "";
      row.setAttribute("aria-label", `${score} out of ${r.rating.best}`);
      row.append(value, count);
      body.append(row);
    }
    for (const line of lines.filter(Boolean)) {
      const p = document.createElement("p");
      p.className = "photo-card-line";
      p.textContent = line;
      body.append(p);
    }
    card.append(body);
    return { card, body };
  };

  const renderPlace = (r) => {
    const mapUrl = `/?q=${encodeURIComponent([r.title, r.address].filter(Boolean).join(", "))}&type=maps`;
    const site = safeUrl(r.url);
    const { card, body } = galleryCard(r, site === "#" ? mapUrl : site, [
      r.kind,
      r.address,
      r.hours.length
        ? `today ${r.hours.map(([from, to]) => `${from} to ${to}`).join(", ")}`
        : "",
    ]);
    const actions = document.createElement("div");
    actions.className = "photo-card-actions";
    const link = (href, label) => {
      const a = document.createElement("a");
      a.href = href;
      a.textContent = label;
      a.setAttribute("aria-label", `${label}, ${r.title}`);
      actions.append(a);
    };
    link(mapUrl, "map");
    const phone = r.phone.replace(/[^\d+]/g, "");
    if (phone) link(`tel:${phone}`, "call");
    body.append(actions);
    return card;
  };

  const recipeTime = (value) => {
    const parts = value.split(":").map(Number);
    if (parts.length < 2 || parts.some(Number.isNaN)) return "";
    const [hours, minutes] = parts.length === 3 ? parts : [0, parts[0]];
    const total = hours * 60 + minutes;
    const h = Math.floor(total / 60);
    const m = total % 60;
    return [h && `${h} h`, m && `${m} min`].filter(Boolean).join(" ");
  };

  const renderRecipe = (r) => {
    const { card } = galleryCard(r, safeUrl(r.url), [
      r.domain,
      recipeTime(r.time),
    ]);
    card.classList.add("whole");
    return card;
  };

  const renderGenius = (el, d, url) => {
    el.classList.remove("rich-genius-loading");
    el.replaceChildren();

    const header = document.createElement("div");
    header.className = "rich-genius-header";

    if (d.image) {
      const img = document.createElement("img");
      img.src = d.image;
      img.className = "rich-genius-art";
      img.alt = "";
      img.loading = "lazy";
      img.referrerPolicy = "no-referrer";
      img.onerror = () => img.remove();
      header.append(img);
    }

    const meta = document.createElement("div");
    meta.className = "rich-genius-meta";

    const eyebrow = document.createElement("div");
    eyebrow.className = "rich-genius-eyebrow";
    eyebrow.textContent = "lyrics · genius";
    meta.append(eyebrow);

    const titleEl = document.createElement("a");
    titleEl.className = "rich-genius-title";
    titleEl.textContent = d.title || "lyrics";
    titleEl.href = url;
    meta.append(titleEl);

    if (d.artist) {
      const a = document.createElement("div");
      a.className = "rich-genius-artist";
      a.textContent = d.artist;
      meta.append(a);
    }

    header.append(meta);
    el.append(header);

    const wrap = document.createElement("div");
    wrap.className = "rich-genius-lyrics-wrap rich-genius-collapsed";

    const lyricsEl = document.createElement("div");
    lyricsEl.className = "rich-genius-lyrics";

    let buffer = [];
    const flushStanza = () => {
      if (!buffer.length) return;
      const p = document.createElement("p");
      p.className = "rich-genius-stanza";
      p.textContent = buffer.join("\n");
      lyricsEl.append(p);
      buffer = [];
    };

    for (const line of d.lyrics.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) {
        flushStanza();
      } else if (/^\[.+\]$/.test(trimmed)) {
        flushStanza();
        const h = document.createElement("div");
        h.className = "rich-genius-section";
        h.textContent = trimmed.slice(1, -1);
        lyricsEl.append(h);
      } else {
        buffer.push(line);
      }
    }
    flushStanza();

    wrap.append(lyricsEl);
    el.append(wrap);

    if (lyricsEl.scrollHeight <= wrap.clientHeight + 5) {
      wrap.classList.remove("rich-genius-collapsed");
      return;
    }
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "rich-genius-toggle";
    toggle.textContent = "show full lyrics";
    toggle.onclick = () => {
      animateResize(
        wrap,
        () => {
          const collapsed = wrap.classList.toggle("rich-genius-collapsed");
          toggle.textContent = collapsed ? "show full lyrics" : "show less";
          toggle.setAttribute("aria-expanded", String(!collapsed));
        },
        { duration: 200 },
      );
    };
    toggle.setAttribute("aria-expanded", "false");
    el.append(toggle);
  };

  const showGeniusInstantAnswer = () => {
    const firstResult = data.results?.web?.results?.[0];
    if (!firstResult?.url) return;
    const lyricsUrl = targetUrl(firstResult);

    let host, path;
    try {
      const u = new URL(lyricsUrl);
      host = u.hostname.replace(/^www\./, "");
      path = u.pathname.replace(/\/$/, "");
    } catch {
      return;
    }

    if (host !== "genius.com") return;
    if (!/^\/[A-Za-z0-9_%-]+-lyrics$/.test(path)) return;

    const placeholder = document.createElement("section");
    placeholder.className = "rich-result rich-genius rich-genius-loading";
    placeholder.setAttribute("aria-busy", "true");
    placeholder.setAttribute("aria-label", "loading lyrics from genius");
    placeholder.innerHTML = `<div class="rich-genius-header"><span class="sk rich-genius-art"></span><div class="rich-genius-meta"><span class="sk sk-eyebrow"></span><span class="sk sk-title"></span><span class="sk sk-artist"></span></div></div><div class="rich-genius-sk-lines">${'<span class="sk sk-line"></span><span class="sk sk-line sk-short"></span><span class="sk sk-line"></span><span class="sk sk-line sk-mid"></span>'.repeat(4)}</div>`;

    document.getElementById("results-all").prepend(placeholder);

    const dismiss = () => {
      if (reducedMotion) return placeholder.remove();
      placeholder.style.overflow = "hidden";
      placeholder
        .animate(
          [
            { opacity: 1, height: `${placeholder.offsetHeight}px` },
            {
              opacity: 0,
              height: "0px",
              paddingTop: "0px",
              paddingBottom: "0px",
              marginBottom: "0px",
            },
          ],
          { duration: 220, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
        )
        .finished.finally(() => placeholder.remove());
    };

    fetch(`/g?u=${encodeURIComponent(lyricsUrl)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => {
        if (!d?.lyrics) return dismiss();
        placeholder.removeAttribute("aria-busy");
        placeholder.removeAttribute("aria-label");
        animateResize(
          placeholder,
          () => renderGenius(placeholder, d, firstResult.url),
          { duration: 200 },
        );
      })
      .catch(dismiss);
  };

  const quoteTarget = (raw) => {
    let u;
    try {
      u = new URL(raw);
    } catch {
      return null;
    }
    const host = u.hostname.replace(/^www\./, "");
    const parts = u.pathname
      .split("/")
      .filter(Boolean)
      .map((p) => {
        try {
          return decodeURIComponent(p);
        } catch {
          return p;
        }
      });
    const fiat =
      /^(USD|EUR|GBP|JPY|CHF|CAD|AUD|NZD|CNY|HKD|SEK|NOK|DKK|INR|BRL|MXN|KRW|SGD|ZAR|TRY|PLN)$/;
    const suffix = {
      NASDAQ: "",
      NYSE: "",
      NYSEARCA: "",
      NYSEAMERICAN: "",
      AMEX: "",
      BATS: "",
      LON: ".L",
      ETR: ".DE",
      FRA: ".F",
      EPA: ".PA",
      AMS: ".AS",
      BIT: ".MI",
      BME: ".MC",
      SWX: ".SW",
      TSE: ".TO",
      TYO: ".T",
      HKG: ".HK",
      ASX: ".AX",
      NSE: ".NS",
      BOM: ".BO",
      KRX: ".KS",
      STO: ".ST",
      CPH: ".CO",
      OSL: ".OL",
      HEL: ".HE",
      SGX: ".SI",
      TPE: ".TW",
    };
    const at = (i) => parts[i] || "";
    const sym = (s) =>
      /^\^?[A-Z0-9.=-]{1,20}$/i.test(s) ? { s: s.toUpperCase() } : null;
    const site = (label, target) => (target ? { ...target, label } : null);

    if (host.endsWith("finance.yahoo.com") && at(0) === "quote")
      return site("Yahoo Finance", sym(at(1)));
    if (host === "robinhood.com") {
      const i = parts.indexOf("stocks");
      if (i >= 0) return site("Robinhood", sym(at(i + 1)));
      const c = parts.indexOf("crypto");
      if (c >= 0 && at(c + 1))
        return site("Robinhood", sym(`${at(c + 1)}-USD`));
      return null;
    }
    if (host === "google.com" && at(0) === "finance" && at(1) === "quote") {
      const [code, exch] = at(2).split(":");
      if (exch)
        return exch in suffix
          ? site("Google Finance", sym(`${code}${suffix[exch]}`))
          : null;
      const [a, b] = code.split("-");
      if (!b) return null;
      return site(
        "Google Finance",
        sym(fiat.test(a) && fiat.test(b) ? `${a}${b}=X` : code),
      );
    }
    if (host === "cnbc.com" && at(0) === "quotes" && !at(1).startsWith("."))
      return site("CNBC", sym(at(1)));
    if (host === "marketwatch.com" && at(0) === "investing") {
      const kind = at(1);
      const code = at(2).toUpperCase();
      if (kind === "stock" || kind === "fund")
        return site("MarketWatch", sym(code));
      if (kind === "cryptocurrency" && /^[A-Z]+USD$/.test(code))
        return site("MarketWatch", sym(`${code.slice(0, -3)}-USD`));
      if (kind === "currency" && /^[A-Z]{6}$/.test(code))
        return site("MarketWatch", sym(`${code}=X`));
      return null;
    }
    if (
      host === "nasdaq.com" &&
      at(0) === "market-activity" &&
      ["stocks", "etf"].includes(at(1))
    )
      return site("Nasdaq", sym(at(2)));
    if (host === "stockanalysis.com" && ["stocks", "etf"].includes(at(0)))
      return site("Stock Analysis", sym(at(1)));
    if (host === "tradingview.com" && at(0) === "symbols") {
      const [exch, code] = at(1).split("-");
      return code && exch in suffix
        ? site("TradingView", sym(`${code}${suffix[exch]}`))
        : null;
    }
    const coin = (slug, label) =>
      /^[a-z0-9-]{2,40}$/.test(slug) ? { n: slug, label } : null;
    if (host === "kraken.com" && at(0) === "prices")
      return coin(at(1), "Kraken");
    if (host === "binance.com" && parts.includes("price"))
      return coin(at(parts.indexOf("price") + 1), "Binance");
    if (host === "coinbase.com" && at(0) === "price")
      return coin(at(1), "Coinbase");
    if (
      host === "coinmarketcap.com" &&
      ["currencies", "cryptocurrency"].includes(at(0))
    )
      return coin(at(1), "CoinMarketCap");
    if (host === "coingecko.com" && parts.includes("coins"))
      return coin(at(parts.indexOf("coins") + 1), "CoinGecko");
    return null;
  };

  const showQuoteInstantAnswer = () => {
    const web = data.results?.web?.results || [];
    let hit = null;
    for (const r of web.slice(0, 3)) {
      const t = r?.url && quoteTarget(targetUrl(r));
      if (t) {
        hit = { ...t, url: r.url };
        break;
      }
    }
    const tag = currentQuery?.trim().match(/^\$([A-Za-z][A-Za-z.]{0,6})$/)?.[1];
    if (!hit && tag) hit = { s: tag.toUpperCase() };
    if (!hit || tool.firstChild) return;

    const section = document.createElement("section");
    section.className = "rich-result rich-quote qt-loading";
    section.setAttribute("aria-busy", "true");
    section.setAttribute("aria-label", "loading price");
    section.innerHTML = `<div class="qt-head"><span class="sk qt-sk-logo"></span><div class="qt-id"><span class="sk sk-title"></span><span class="sk sk-eyebrow"></span></div></div><span class="sk qt-sk-price"></span><span class="sk qt-sk-chart"></span><div class="qt-sk-stats">${'<span class="sk"></span>'.repeat(6)}</div>`;
    tool.replaceChildren(section);
    self.__msTool?.();

    const dismiss = () => {
      if (reducedMotion) return section.remove();
      section.style.overflow = "hidden";
      section
        .animate(
          [
            { opacity: 1, height: `${section.offsetHeight}px` },
            {
              opacity: 0,
              height: "0px",
              paddingTop: "0px",
              paddingBottom: "0px",
              marginBottom: "0px",
            },
          ],
          { duration: 220, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
        )
        .finished.finally(() => section.remove());
    };

    const qs = hit.s
      ? `s=${encodeURIComponent(hit.s)}`
      : `n=${encodeURIComponent(hit.n)}`;
    Promise.all([
      fetch(`/q?${qs}&r=1d`).then((r) => (r.ok ? r.json() : Promise.reject())),
      import("/s/widgets/quote.js"),
    ])
      .then(([q, m]) => {
        if (!q?.points?.length) return dismiss();
        section.removeAttribute("aria-busy");
        section.setAttribute("aria-label", `${q.name} price`);
        document.querySelector(".rich-crypto")?.remove();
        animateResize(
          section,
          () => {
            section.classList.remove("qt-loading");
            m.fillQuote(section, q, {
              source: hit.url,
              sourceLabel: hit.label,
            });
          },
          { duration: 240 },
        );
      })
      .catch(dismiss);
  };

  let ccSeq = 0;
  const copyCheck = () => {
    const id = `cc${ccSeq++}`;
    return `<svg class="cc" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><mask id="${id}" maskUnits="userSpaceOnUse"><rect class="cc-mask-bg" fill="#fff" stroke="none"/><rect fill="#000" stroke="#000" stroke-width="4.2"/></mask><rect class="cc-back" mask="url(#${id})"/><rect/><path class="cc-tick" d="M8.5 12.3L11.1 14.9L15.5 9.7" pathLength="1"/></svg>`;
  };
  const DOWNLOAD_SVG = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2 -2v-2"/><path d="M7 11l5 5l5 -5"/><path d="M12 4l0 12"/></svg>`;

  const copyButton = (label, copy) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "w-btn media-btn";
    btn.innerHTML = `${copyCheck()}<span class="swap-label"><span></span><span>copied</span></span>`;
    btn.querySelector(".swap-label > span").textContent = label;
    const alt = btn.querySelector(".swap-label > span:last-child");
    let timer;
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(() => btn.classList.remove("copied", "swapped"), 1500);
    };
    btn.onclick = () =>
      Promise.resolve(copy())
        .then(() => {
          alt.textContent = "copied";
          btn.classList.add("copied", "swapped");
          reset();
        })
        .catch(() => {
          alt.textContent = "failed";
          btn.classList.add("swapped");
          reset();
        });
    return btn;
  };

  const renderFileCard = (file) => {
    const proxied = (u) => `/wf?u=${encodeURIComponent(u)}`;
    const svg = file.mime === "image/svg+xml";
    const section = document.createElement("section");
    section.className = "rich-result media-card";
    const stage = document.createElement("div");
    stage.className = "media-stage";
    const img = document.createElement("img");
    img.className = "media-img";
    img.alt = file.name.replace(/\.\w+$/, "");
    img.decoding = "async";
    if (file.width && file.height) {
      img.width = file.width;
      img.height = file.height;
      img.style.setProperty("--ar", file.width / file.height);
      if (!svg) img.style.setProperty("--nw", `${file.width}px`);
    }
    img.src = proxied(svg ? file.url : file.thumb);
    stage.append(img);

    const meta = document.createElement("div");
    meta.className = "media-meta";
    const name = document.createElement("div");
    name.className = "w-title media-name";
    const [, base, ext] = /^(.*?)(\.\w+)?$/.exec(file.name);
    const extEl = document.createElement("span");
    extEl.className = "media-ext";
    extEl.textContent = ext || "";
    name.append(base, extEl);
    name.title = file.name;
    const sub = document.createElement("div");
    sub.className = "media-sub";
    const kb = file.size / 1024;
    sub.textContent = [
      file.width &&
        `${file.width.toLocaleString()} × ${file.height.toLocaleString()}`,
      file.size &&
        (kb < 1024
          ? `${Math.max(1, Math.round(kb))} KB`
          : `${(kb / 1024).toFixed(1)} MB`),
    ]
      .filter(Boolean)
      .join(" · ");
    meta.append(name, sub);

    const actions = document.createElement("div");
    actions.className = "w-btn-row media-actions";
    const grab = () =>
      fetch(proxied(file.url)).then((r) =>
        r.ok ? r : Promise.reject(r.status),
      );
    const dl = document.createElement("a");
    dl.className = "w-btn media-btn";
    dl.href = proxied(file.url);
    dl.download = file.name.replaceAll(" ", "_");
    dl.innerHTML = `${DOWNLOAD_SVG}<span>download</span>`;
    if (svg)
      actions.append(
        copyButton("copy svg", () =>
          navigator.clipboard.write([
            new ClipboardItem({
              "text/plain": grab()
                .then((r) => r.text())
                .then((t) => new Blob([t], { type: "text/plain" })),
            }),
          ]),
        ),
      );
    actions.append(
      copyButton("copy url", () => navigator.clipboard.writeText(file.url)),
      dl,
    );
    actions.firstChild.classList.add("primary");

    const bar = document.createElement("div");
    bar.className = "media-bar";
    bar.append(meta, actions);
    section.append(stage, bar);

    img.onerror = () => section.remove();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = c.height = 32;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      try {
        ctx.drawImage(img, 0, 0, 32, 32);
        const px = ctx.getImageData(0, 0, 32, 32).data;
        let ink = 0;
        let weight = 0;
        let clear = 0;
        for (let i = 0; i < px.length; i += 4) {
          const a = px[i + 3] / 255;
          if (a < 0.5) clear++;
          ink += a * (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]);
          weight += a;
        }
        if (clear < 64 || !weight) {
          section.classList.add("opaque");
          return;
        }
        const lum = ink / weight / 255;
        const bg = getComputedStyle(stage).backgroundColor.match(/\d+/g) || [];
        const bgLum = (0.2126 * bg[0] + 0.7152 * bg[1] + 0.0722 * bg[2]) / 255;
        if (Math.abs(lum - bgLum) < 0.3)
          section.classList.add(lum < 0.5 ? "ink-dark" : "ink-light");
      } catch {}
    };
    return section;
  };

  const renderAllTab = () => {
    const results = data.results;
    const mixed = results.mixed || [];
    const frag = document.createDocumentFragment();
    const web = results.web?.results || [];
    let webSlot = 0;
    let discussionsRendered = false;
    let faqRendered = false;
    let pendingFaq = null;
    const MIN_WEB_BEFORE_FAQ = 5;
    let webRendered = 0;
    let pendingDiscussions = null;
    const MIN_WEB_BEFORE_DISCUSSIONS = 4;

    const buildDiscussions = () => {
      const section = document.createElement("section");
      section.className = "discussions-section";
      const h3 = document.createElement("h3");
      h3.textContent = "discussions";
      section.append(h3);

      const items = results.discussions.results.slice(0, 8);
      const list = document.createElement("div");
      list.className = "discussions-list";
      for (const d of items) list.append(renderDiscussionResult(d));
      section.append(list);

      if (items.length > 3) {
        list.classList.add("collapsed");
        const toggle = document.createElement("button");
        toggle.className = "discussions-toggle";
        toggle.textContent = `show ${items.length - 3} more`;
        toggle.onclick = () => {
          toggle.disabled = true;
          toggle.classList.add("leaving");
          animateResize(list, () => list.classList.remove("collapsed")).then(
            () => toggle.remove(),
          );
        };
        section.append(toggle);
      }
      return section;
    };

    const once = (build) => {
      let done = false;
      return () => {
        if (done) return;
        done = true;
        const el = build();
        if (el) frag.append(el);
      };
    };
    const flushPlaces = once(
      () =>
        results.locations?.results?.length &&
        buildGallery("places", results.locations.results, renderPlace),
    );
    const flushRecipes = once(
      () =>
        results.recepies?.results?.length &&
        buildGallery("recipes", results.recepies.results, renderRecipe),
    );

    if (results.file?.url) frag.append(renderFileCard(results.file));
    const richSection = renderRichResults(results.rich);
    if (richSection) frag.append(richSection);

    if (mixed.length) {
      for (const item of mixed) {
        const type = item.type;

        if (type === "web" && web[webSlot]) {
          frag.append(renderWebResult(web[webSlot++]));
          webRendered++;
          if (pendingFaq && webRendered >= MIN_WEB_BEFORE_FAQ) {
            frag.append(pendingFaq);
            pendingFaq = null;
          }
          if (pendingDiscussions && webRendered >= MIN_WEB_BEFORE_DISCUSSIONS) {
            frag.append(pendingDiscussions);
            pendingDiscussions = null;
            discussionsRendered = true;
          }
        } else if (type === "locations") {
          flushPlaces();
        } else if (type === "recipes") {
          flushRecipes();
        } else if (type === "news" && results.news?.results) {
          const section = document.createElement("section");
          section.className = "news-section";
          const h3 = document.createElement("h3");
          h3.textContent = "news";
          section.append(h3);
          const gallery = document.createElement("div");
          gallery.className = "news-gallery";
          results.news.results.slice(0, 6).forEach((n) => {
            gallery.append(renderNewsResult(n));
          });
          section.append(gallery);
          frag.append(section);
        } else if (
          type === "faq" &&
          results.faq?.results?.length &&
          !faqRendered
        ) {
          faqRendered = true;
          const faqSection = renderFaqSection(results.faq);
          if (faqSection && webRendered >= MIN_WEB_BEFORE_FAQ)
            frag.append(faqSection);
          else pendingFaq = faqSection;
        } else if (
          type === "discussions" &&
          results.discussions?.results?.length &&
          !discussionsRendered &&
          !pendingDiscussions
        ) {
          const section = buildDiscussions();
          if (webRendered >= MIN_WEB_BEFORE_DISCUSSIONS) {
            frag.append(section);
            discussionsRendered = true;
          } else {
            pendingDiscussions = section;
          }
        }
      }
      if (pendingDiscussions && !discussionsRendered) {
        frag.append(pendingDiscussions);
        discussionsRendered = true;
        pendingDiscussions = null;
      }
    } else {
      for (const r of web) frag.append(renderWebResult(r));
      if (results.news?.results?.length) {
        const section = document.createElement("section");
        section.className = "news-section";
        const h3 = document.createElement("h3");
        h3.textContent = "News";
        section.append(h3);
        const gallery = document.createElement("div");
        gallery.className = "news-gallery";
        results.news.results.slice(0, 6).forEach((n) => {
          gallery.append(renderNewsResult(n));
        });
        section.append(gallery);
        frag.append(section);
      }
    }

    if (pendingFaq) frag.append(pendingFaq);

    if (!faqRendered && results.faq?.results?.length) {
      const faqSection = renderFaqSection(results.faq);
      if (faqSection) frag.append(faqSection);
    }

    if (!discussionsRendered && results.discussions?.results?.length) {
      frag.append(buildDiscussions());
      discussionsRendered = true;
    }

    flushPlaces();
    flushRecipes();

    return frag;
  };

  const renderSidebar = () => {
    const results = data.results;
    const frag = document.createDocumentFragment();

    const pending = results.infobox?.results?.[0];
    if (pending?.pending && self.__msLate)
      Object.assign(pending, self.__msLate, { pending: false });
    let infobox = renderInfobox(results.infobox);
    if (infobox?.classList.contains("entity")) {
      const wrap = document.createElement("section");
      wrap.className = "entity-wrap";
      wrap.append(infobox);
      document.querySelector(".body").before(wrap);
      infobox.fit();
    } else if (infobox) {
      frag.append(infobox);
      const side = document.getElementById("sidebar");
      side.classList.add("sidebar-wait");
      const held = performance.now();
      Promise.race([
        infobox.imagesReady,
        new Promise((r) => setTimeout(r, 800)),
      ]).finally(() => {
        if (performance.now() - held < 100) {
          side.style.transition = "none";
          side.classList.remove("sidebar-wait");
          requestAnimationFrame(() => side.style.removeProperty("transition"));
        } else side.classList.remove("sidebar-wait");
      });
    }
    const lead = results.infobox?.results?.[0];
    if (lead?.pending)
      self.__msFill = (patch) => {
        Object.assign(lead, patch, { pending: false, filled: true });
        if (!infobox?.classList.contains("entity") || !infobox.isConnected)
          return;
        lead.sidebar = false;
        const el = infobox.querySelector(
          ".infobox-header-right:not(.infobox-hold)",
        );
        if (el)
          lead.picture = {
            el,
            col: infobox.style.getPropertyValue("--img-col"),
            inside: infobox.classList.contains("img-inside"),
          };
        const fresh = renderInfobox(results.infobox);
        animateResize(
          infobox.parentElement,
          () => {
            infobox.replaceWith(fresh);
            fresh.fit?.();
          },
          {
            duration: 260,
          },
        );
        infobox = fresh;
      };

    self.__msTool = () => {
      for (const el of document.querySelectorAll(
        "[data-rich]:not([data-rich='news'], [data-widget])",
      ))
        el.remove();
      if (!infobox?.classList.contains("entity")) return;
      const fresh = renderInfobox(results.infobox);
      infobox.closest(".entity-wrap")?.remove();
      document.getElementById("sidebar").prepend(fresh);
      infobox = fresh;
    };

    if (results.videos?.results?.length) {
      const list = document.createElement("div");
      list.className = "sidebar-videos-list";
      list.append(
        ...results.videos.results
          .map((v) => renderVideoResult(v, true))
          .filter(Boolean)
          .slice(0, 4),
      );

      const section = document.createElement("section");
      section.className = "sidebar-videos";
      const h3 = document.createElement("h3");
      h3.textContent = "videos";
      section.append(h3, list);
      frag.append(section);
    }

    return frag;
  };

  const data = self.__ms.data;
  let blockedCount = 0;
  for (const key of ["web", "discussions", "news", "videos"]) {
    const list = data.results?.[key]?.results;
    if (!Array.isArray(list)) continue;
    data.results[key].results =
      key === "web" ? arrange(list) : dropBlocked(list);
    blockedCount += list.length - data.results[key].results.length;
  }
  let hasMoreResults = data.more_results_available !== false;
  refillWhenLow(data);

  const optionsBtn = document.querySelector("#options-btn");
  const optionsPopup = document.querySelector("#options-popup");
  const setOptionsOpen = (open) => {
    if (!open && optionsPopup.contains(document.activeElement))
      optionsBtn.focus({ preventScroll: true });
    if (open) {
      optionsPopup.classList.remove("sub");
      document.querySelector("#time-filter")?.classList.remove("open");
    }
    optionsPopup.inert = !open;
    optionsPopup.classList.toggle("visible", open);
    optionsBtn.setAttribute("aria-expanded", String(open));
  };
  setOptionsOpen(false);
  optionsBtn.setAttribute("aria-controls", "options-popup");
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !optionsPopup.classList.contains("visible"))
      return;
    event.preventDefault();
    setOptionsOpen(false);
  });
  const linksOnly = document.querySelector("#links-only");

  const syncPrefs = () => {
    linksOnly.checked = /(?:^|;\s*)links_only=1\b/.test(document.cookie);
    document.body.classList.toggle("links-only", linksOnly.checked);
    document.body.classList.toggle("no-bold", pref("ms-bold") === "0");
    document.body.classList.toggle("no-thumbs", pref("ms-thumbs") === "0");
    const rules = domainRules();
    for (const el of document.querySelectorAll(".web-result[data-url]")) {
      el.style.display =
        ruleFor(el.dataset.url, rules) === "block" ? "none" : "";
    }
  };
  syncPrefs();
  addEventListener("ms-prefs", syncPrefs);
  linksOnly.addEventListener("change", () => {
    document.cookie = `links_only=${linksOnly.checked ? 1 : 0}; path=/; max-age=31536000; samesite=lax`;
    syncPrefs();
  });

  const search = new URLSearchParams(location.search);
  const keepParam = (name, value) => {
    const hidden = document.createElement("input");
    hidden.type = "hidden";
    hidden.name = name;
    hidden.value = value;
    document.querySelector("header form").append(hidden);
  };
  const navigateWith = (changes) => {
    const u = new URL(location.href);
    for (const [k, v] of Object.entries(changes)) {
      if (v) u.searchParams.set(k, v);
      else u.searchParams.delete(k);
    }
    location.assign(u);
  };

  const { buildPicker, addSub } = menuPicker(optionsPopup, reducedMotion);

  const timeEl = document.querySelector("#time-filter");
  const timeOptions = [
    { value: "", text: "any time" },
    { value: "pd", text: "past day" },
    { value: "pw", text: "past week" },
    { value: "pm", text: "past month" },
    { value: "py", text: "past year" },
  ];
  const timeValue = search.get("tf") || "";
  const timeBtn = timeEl.querySelector(".tab-filter-btn");
  const timeMenu = document.createElement("div");
  timeMenu.className = "tab-filter-menu";
  const timePicker = buildPicker({
    options: timeOptions,
    value: timeValue,
    label: "time",
    onPick: (v) =>
      v === timeValue ? setTimeOpen(false) : navigateWith({ tf: v }),
  });
  timeMenu.append(timePicker.el);
  const setTimeOpen = (open) => {
    timeEl.classList.toggle("open", open);
    timeBtn.setAttribute("aria-expanded", String(open));
    if (open) timePicker.show();
  };
  timeBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    setOptionsOpen(false);
    setTimeOpen(!timeEl.classList.contains("open"));
  });
  timeMenu.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    setTimeOpen(false);
    timeBtn.focus();
  });
  document.addEventListener("click", (e) => {
    if (!timeEl.contains(e.target)) setTimeOpen(false);
  });
  timeEl.append(timeMenu);
  if (search.get("tf")) keepParam("tf", search.get("tf"));

  regionPicker(addSub, document.querySelector("#region-row"));

  const lensValue = search.get("cl")
    ? `cl:${search.get("cl")}`
    : search.get("lens") || "";
  const encodeLens = (l) =>
    btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(l))))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replace(/=+$/, "");
  const lensOptions = () => {
    let lenses = [];
    try {
      lenses = JSON.parse(pref("ms-lenses") || "[]");
    } catch {}
    const filter = `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16v2.172a2 2 0 0 1 -.586 1.414l-4.414 4.414v7l-6 2v-8.5l-4.48 -4.928a2 2 0 0 1 -.52 -1.345v-2.227z"/></svg>`;
    const custom = lenses.map((l) => ({
      value: `cl:${encodeLens(l)}`,
      text: l.n,
      icon: filter,
    }));
    if (
      lensValue.startsWith("cl:") &&
      !custom.some((o) => o.value === lensValue)
    )
      custom.push({ value: lensValue, text: "shared lens", icon: filter });
    return [
      {
        value: "",
        text: "none",
        icon: `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10a7 7 0 1 0 14 0a7 7 0 1 0 -14 0"/><path d="M21 21l-6 -6"/></svg>`,
      },
      {
        value: "forums",
        text: "forums",
        icon: `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 14l-3 -3h-7a1 1 0 0 1 -1 -1v-6a1 1 0 0 1 1 -1h9a1 1 0 0 1 1 1v10"/><path d="M14 15v2a1 1 0 0 1 -1 1h-7l-3 3v-10a1 1 0 0 1 1 -1h2"/></svg>`,
      },
      {
        value: "academic",
        text: "academic",
        icon: `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M22 9l-10 -4l-10 4l10 4l10 -4v6"/><path d="M6 10.6v5.4a6 3 0 0 0 12 0v-5.4"/></svg>`,
      },
      {
        value: "programming",
        text: "programming",
        icon: `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M7 8l-4 4l4 4"/><path d="M17 8l4 4l-4 4"/><path d="M14 4l-4 16"/></svg>`,
      },
      {
        value: "pdfs",
        text: "pdfs",
        icon: `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3v4a1 1 0 0 0 1 1h4"/><path d="M17 21h-10a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2z"/><path d="M9 13h6"/><path d="M9 17h6"/></svg>`,
      },
      ...custom,
      {
        value: "new",
        text: "new lens",
        icon: `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14"/><path d="M5 12h14"/></svg>`,
      },
    ];
  };
  const refreshLenses = addSub("lens", document.querySelector("#lens-row"), {
    value: lensValue,
    options: lensOptions(),
    onPick: (v) => {
      if (v === "new") {
        setOptionsOpen(false);
        import("/s/settings.js").then((m) => m.openSettings("new-lens"));
        return;
      }
      navigateWith(
        v.startsWith("cl:")
          ? { cl: v.slice(3), lens: "" }
          : { lens: v, cl: "" },
      );
    },
  });
  addEventListener("ms-prefs", () => refreshLenses(lensOptions()));
  if (search.get("lens")) keepParam("lens", search.get("lens"));
  if (search.get("cl")) keepParam("cl", search.get("cl"));

  document.querySelector("#open-settings").addEventListener("click", () => {
    setOptionsOpen(false);
    import("/s/settings.js").then((m) => m.openSettings());
  });

  const fillIcon = (d) =>
    `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="${d}"/></svg>`;
  const strokeIcon = (inner) =>
    `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
  const ENGINE_ICONS = {
    brave: fillIcon(
      "M15.68 0l2.096 2.38s1.84-.512 2.709.358c.868.87 1.584 1.638 1.584 1.638l-.562 1.381.715 2.047s-2.104 7.98-2.35 8.955c-.486 1.919-.818 2.66-2.198 3.633-1.38.972-3.884 2.66-4.293 2.916-.409.256-.92.692-1.38.692-.46 0-.97-.436-1.38-.692a185.796 185.796 0 01-4.293-2.916c-1.38-.973-1.712-1.714-2.197-3.633-.247-.975-2.351-8.955-2.351-8.955l.715-2.047-.562-1.381s.716-.768 1.585-1.638c.868-.87 2.708-.358 2.708-.358L8.321 0h7.36zm-3.679 14.936c-.14 0-1.038.317-1.758.69-.72.373-1.242.637-1.409.742-.167.104-.065.301.087.409.152.107 2.194 1.69 2.393 1.866.198.175.489.464.687.464.198 0 .49-.29.688-.464.198-.175 2.24-1.759 2.392-1.866.152-.108.254-.305.087-.41-.167-.104-.689-.368-1.41-.741-.72-.373-1.617-.69-1.757-.69zm0-11.278s-.409.001-1.022.206-1.278.46-1.584.46c-.307 0-2.581-.434-2.581-.434S4.119 7.152 4.119 7.849c0 .697.339.881.68 1.243l2.02 2.149c.192.203.59.511.356 1.066-.235.555-.58 1.26-.196 1.977.384.716 1.042 1.194 1.464 1.115.421-.08 1.412-.598 1.776-.834.364-.237 1.518-1.19 1.518-1.554 0-.365-1.193-1.02-1.413-1.168-.22-.15-1.226-.725-1.247-.95-.02-.227-.012-.293.284-.851.297-.559.831-1.304.742-1.8-.089-.495-.95-.753-1.565-.986-.615-.232-1.799-.671-1.947-.74-.148-.068-.11-.133.339-.175.448-.043 1.719-.212 2.292-.052.573.16 1.552.403 1.632.532.079.13.149.134.067.579-.081.445-.5 2.581-.541 2.96-.04.38-.12.63.288.724.409.094 1.097.256 1.333.256s.924-.162 1.333-.256c.408-.093.329-.344.288-.723-.04-.38-.46-2.516-.541-2.961-.082-.445-.012-.45.067-.579.08-.129 1.059-.372 1.632-.532.573-.16 1.845.009 2.292.052.449.042.487.107.339.175-.148.069-1.332.508-1.947.74-.615.233-1.476.49-1.565.986-.09.496.445 1.241.742 1.8.297.558.304.624.284.85-.02.226-1.026.802-1.247.95-.22.15-1.413.804-1.413 1.169 0 .364 1.154 1.317 1.518 1.554.364.236 1.355.755 1.776.834.422.079 1.08-.4 1.464-1.115.384-.716.039-1.422-.195-1.977-.235-.555.163-.863.355-1.066l2.02-2.149c.341-.362.68-.546.68-1.243 0-.697-2.695-3.96-2.695-3.96s-2.274.436-2.58.436c-.307 0-.972-.256-1.585-.461-.613-.205-1.022-.206-1.022-.206z",
    ),
    bing: fillIcon(
      "M5.71 3v14.82l3.84 2.18 8.74-5.04v-4.24l-6.18-2.2 1.38 3.38 2.16.92-5.94 3.4V5.1L5.71 3z",
    ),
    duckduckgo: fillIcon(
      "M12 0C5.37 0 0 5.37 0 12s5.37 12 12 12 12-5.37 12-12S18.63 0 12 0zm0 .984C18.083.984 23.016 5.916 23.016 12S18.084 23.016 12 23.016.984 18.084.984 12C.984 5.917 5.916.984 12 .984zm0 .938C6.434 1.922 1.922 6.434 1.922 12c0 4.437 2.867 8.205 6.85 9.55-.237-.82-.776-2.753-1.6-6.052-1.184-4.741-2.064-8.606 2.379-9.813.047-.011.064-.064.03-.093-.514-.467-1.382-.548-2.233-.38a.06.06 0 0 1-.07-.058c0-.011 0-.023.011-.035.205-.286.572-.507.822-.64a1.843 1.843 0 0 0-.607-.335c-.059-.022-.059-.12-.006-.144.006-.006.012-.012.024-.012 1.749-.233 3.586.292 4.49 1.448.011.011.023.017.035.023 2.968.635 3.509 4.837 3.328 5.998a9.607 9.607 0 0 0 2.346-.576c.746-.286 1.008-.222 1.101-.053.1.193-.018.513-.28.81-.496.567-1.393 1.01-2.974 1.137-.546.044-1.029.024-1.445.006-.789-.035-1.339-.059-1.633.39-.192.298-.041.998 1.487 1.22 1.09.157 2.078.047 2.798-.034.643-.07 1.073-.118 1.172.069.21.402-.996 1.207-3.066 1.224-.158 0-.315-.006-.467-.011-1.283-.065-2.227-.414-2.816-.735a.094.094 0 0 1-.035-.017c-.105-.059-.31.045-.188.267.07.134.444.478 1.004.776-.058.466.087 1.184.338 2l.088-.016c.041-.009.087-.019.134-.025.507-.082.775.012.926.175.717-.536 1.913-1.294 2.03-1.154.583.694.66 2.332.53 2.99-.004.012-.017.024-.04.035-.274.117-1.783-.296-1.783-.511-.059-1.075-.26-1.173-.493-1.225h-.156c.006.006.012.018.018.03l.052.12c.093.257.24 1.063.13 1.26-.112.199-.835.297-1.284.303-.443.006-.543-.158-.637-.408-.07-.204-.103-.675-.103-.95a.857.857 0 0 1 .012-.216c-.134.058-.333.193-.397.281-.017.262-.017.682.123 1.149.07.221-1.518 1.164-1.74.99-.227-.181-.634-1.952-.459-2.67-.187.017-.338.075-.42.191-.367.508.093 2.933.582 3.248.257.169 1.54-.553 2.176-1.095.105.145.305.158.553.158.326-.012.782-.06 1.103-.158.192.45.423.972.613 1.388 4.47-1.032 7.803-5.037 7.803-9.82 0-5.566-4.512-10.078-10.078-10.078z",
    ),
    startpage: fillIcon(
      "m16.885 14.254.04-.06a8.723 8.723 0 0 0 1.851-4.309c-1.334 0-2.648 0-3.982.04a4.901 4.901 0 0 1-4.758 3.696 4.948 4.948 0 0 1-4.56-3.044 89.632 89.632 0 0 0-3.941.514c1.035 3.697 4.46 6.405 8.501 6.405a8.76 8.76 0 0 0 3.743-.83l.06-.02.04.04 5.455 6.603c.378.454.916.711 1.513.711.458 0 .896-.158 1.234-.435.399-.336.657-.79.697-1.304.04-.514-.1-1.009-.438-1.424zM5.118 8.56c.1-2.59 2.27-4.685 4.918-4.685a4.911 4.911 0 0 1 4.898 4.389c1.314.02 2.608.04 3.922.099C18.616 3.717 14.754 0 10.036 0c-4.858 0-8.82 3.934-8.82 8.758v.178a86.7 86.7 0 0 1 3.902-.376z",
    ),
    mojeek: fillIcon(
      "M22.141 16.488c-.53 0-.824-.353-.824-1.147 0-.795.49-4.182.68-5.736.35-2.885-1.313-4.976-3.725-4.976-1.912 0-3.37.756-4.514 1.973-.776-1.173-1.648-1.973-3.343-1.973-1.652 0-2.676.605-3.684 1.574C6.189 5.138 5.222 4.63 3.777 4.63 2.578 4.629.967 5.23 0 5.825l1.077 2.44c.734-.409 1.336-.718 1.853-.718.566 0 .902.408.808 1.262-.09.824-1.09 10.268-1.09 10.268H5.9s.638-6.061.863-7.885c.264-2.137 1.299-3.49 2.774-3.49 1.294 0 1.735 1.018 1.642 2.21-.08 1.037-1.025 9.165-1.025 9.165h3.27s.72-6.738.946-8.408c.293-2.17 1.692-2.967 2.57-2.967 1.443 0 1.882 1.18 1.747 2.299-.11.91-.5 4.118-.62 5.782-.147 2.058.824 3.589 2.663 3.589 1.206 0 2.412-.344 3.27-.835l-.703-2.413c-.41.177-.797.364-1.155.364",
    ),
    naver: fillIcon(
      "M16.273 12.845 7.376 0H0v24h7.726V11.156L16.624 24H24V0h-7.727v12.845Z",
    ),
    kagi: fillIcon(
      "M14.4829 18.392h-5.109c-1.3827 0-1.6231-1.5076-1.3827-2.1106.1203-.3015.4208-.7236.6612-1.0251.9618.5427 2.1039.8442 3.306.8442 3.847 0 6.9126-3.1357 6.9126-6.9347 0-2.0502-.9016-3.8593-2.2843-5.186l.1805-.1808c.3605-.3618.9016-.603 1.4426-.5427l.8414.0603V0h-1.4425c-1.683 0-3.0656 1.0251-3.6667 2.4724-.6011-.181-1.2622-.3016-1.9234-.3016-3.847 0-6.9126 3.1357-6.9126 6.9347 0 1.5076.481 2.9548 1.3225 4.1005-.1203.1206-.3005.2412-.4208.3015l-.1803.181c-1.3826 1.3266-2.0436 3.015-1.6832 4.9448.1805 1.025 1.0821 2.1105 1.9838 2.7134.601.4222 1.3824.6031 2.1637.6031l5.7706-.2413c.6612 0 1.2623.3015 1.6228.9046L16.4065 24l3.5464-1.206-.6011-1.3268c-.9016-1.8692-2.765-3.0752-4.869-3.0752M12.0186 5.8493c1.8033 0 3.306 1.5075 3.306 3.3165s-1.5027 3.3166-3.306 3.3166-3.306-1.5075-3.306-3.3166c0-1.8693 1.4426-3.3166 3.306-3.3166",
    ),
    seznam: fillIcon(
      "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm3.4 13.7c-.8.9-2 1.4-3.5 1.4-1.7 0-3.1-.6-4-1.6l1.6-1.5c.6.7 1.5 1.1 2.5 1.1 1 0 1.6-.4 1.6-1 0-.6-.4-.9-1.8-1.2-2.2-.5-3.6-1.2-3.6-3 0-1.8 1.4-3 3.5-3 1.5 0 2.7.5 3.6 1.3l-1.5 1.5c-.6-.5-1.3-.8-2.1-.8-.9 0-1.4.4-1.4.9 0 .6.4.9 1.9 1.2 2.2.5 3.5 1.2 3.5 3.1 0 .6-.1 1.2-.3 1.6z",
    ),
    wiby: strokeIcon(
      `<circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8"/><path d="M3.6 15h16.8"/><path d="M12 3a13 13 0 0 0 0 18"/><path d="M12 3a13 13 0 0 1 0 18"/>`,
    ),
    exa: strokeIcon(
      `<path d="M6 5h12"/><path d="M6 12h10"/><path d="M6 19h12"/><path d="M6 5v14"/>`,
    ),
    browserbase: strokeIcon(
      `<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/><path d="M7 6.5h.01"/><path d="M10 6.5h.01"/>`,
    ),
  };
  const engineIcon = (e) =>
    ENGINE_ICONS[e] ||
    strokeIcon(`<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>`);

  const engines = self.__ms.engines;
  const engineRow = document.querySelector("#engine-row");
  if (engines.length > 1)
    addSub("engine", engineRow, {
      searchable: true,
      lead: true,
      value:
        document.cookie.match(
          /(?:^|;\s*)engine=(brave|kagi|exa|bing|duckduckgo|seznam|startpage|mojeek|naver|wiby|browserbase)\b/,
        )?.[1] ||
        data.fallback_from ||
        data.engine ||
        "brave",
      options: engines.map((e) => ({ value: e, text: e, icon: engineIcon(e) })),
      onPick: (v) => {
        document.cookie = `engine=${v}; path=/; max-age=31536000; samesite=lax`;
        location.reload();
      },
    });
  else engineRow.remove();

  optionsBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    setOptionsOpen(!optionsPopup.classList.contains("visible"));
  });

  document.addEventListener("mousedown", (e) => {
    if (!optionsPopup.contains(e.target) && !optionsBtn.contains(e.target)) {
      setOptionsOpen(false);
    }
  });

  if (data.pow_required) {
    solveCaptcha(data.pow_required).then(() => {
      setTimeout(() => {
        location.reload();
      }, 1000);
    });
  } else {
    const mainFrag = renderAllTab();
    const sideFrag = renderSidebar();
    document.getElementById("results-all").append(mainFrag);
    document.getElementById("sidebar").append(sideFrag);
    showGeniusInstantAnswer();
    try {
      showQuoteInstantAnswer();
    } catch {}

    const r = data.results;
    const isEmpty =
      !r.web?.results?.length &&
      !r.news?.results?.length &&
      !r.discussions?.results?.length &&
      !r.infobox?.results?.length &&
      !r.videos?.results?.length &&
      !r.rich?.length;
    const resultsAll = document.getElementById("results-all");
    if (
      isEmpty &&
      currentQuery &&
      !/^(?:img:(?:[0-9a-f]{24}|https?:\/\/\S+)|https?:\/\/\S+\.(?:jpe?g|png|webp|gif|avif|bmp)(?:[?#]\S*)?)$/i.test(
        currentQuery,
      )
    ) {
      const box = document.createElement("div");
      box.className = "results-empty";
      const failed = Boolean(data.search_error);
      const title = document.createElement("p");
      title.className = "results-empty-title";
      title.textContent = failed
        ? "search failed"
        : blockedCount
          ? `your domain rules blocked all ${blockedCount} results`
          : `no results for "${currentQuery}"`;
      const detail = document.createElement("p");
      detail.className = "results-empty-detail";
      detail.textContent = failed
        ? "the search engines didn't answer. try again in a moment."
        : blockedCount
          ? "change them in settings, or try different words"
          : "try fewer or different words";
      box.append(title, detail);
      if (failed) {
        const retry = document.createElement("button");
        retry.className = "results-retry";
        retry.type = "button";
        retry.textContent = "try again";
        retry.onclick = () => {
          retry.disabled = true;
          retry.textContent = "retrying…";
          const u = new URL(location.href);
          u.searchParams.set("_r", String(Date.now() % 100000));
          location.replace(u.toString());
        };
        box.append(retry);
      }
      resultsAll.append(box);
    } else if (data.fallback_from && data.engine !== data.fallback_from) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "engine-chip";
      chip.setAttribute("aria-expanded", "false");
      chip.innerHTML = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0"/><path d="M12 8v4"/><path d="M12 16h.01"/></svg><span></span>`;
      chip.lastChild.textContent = data.engine;
      chip.setAttribute(
        "aria-label",
        `${data.fallback_from} failed, using ${data.engine}`,
      );
      const tip = document.createElement("span");
      tip.className = "engine-chip-tip";
      tip.setAttribute("role", "status");
      tip.textContent = `${data.fallback_from} ${data.fallback_reason || "didn't answer"}, so these results are from ${data.engine}.`;
      chip.append(tip);
      chip.addEventListener("click", (e) => {
        e.stopPropagation();
        chip.setAttribute(
          "aria-expanded",
          String(chip.getAttribute("aria-expanded") !== "true"),
        );
      });
      document.addEventListener("click", () =>
        chip.setAttribute("aria-expanded", "false"),
      );
      timeEl.before(chip);
    }
  }

  let pk = self.__ms.pk;
  const loadMoreResults = async () => {
    if (isLoading || !hasMoreResults || !currentQuery) return;

    isLoading = true;
    const loadingEl = document.getElementById("loading-indicator");
    loadingEl.classList.add("visible");

    try {
      const res = await fetch("/p", {
        method: "POST",
        headers: {
          "X-Galileo-Hash": [...`${currentQuery}${pk}`]
            .reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 0)
            .toString(16),
          "X-Galileo-JWT": self.__ms.cl,
        },
        body: pk,
      });

      pk = res.headers.get("x-galileo-upk") || pk;
      const newData = await res.json();

      if (newData.pow_required) {
        if (await refillPool(newData.pow_required)) setTimeout(loadMoreResults);
        else hasMoreResults = false;
        return;
      }
      refillWhenLow(newData);

      if (newData.error || !newData.results?.web?.results?.length) {
        hasMoreResults = false;
        loadingEl.classList.remove("visible");
        if (!newData.results?.web?.results?.length) {
          const endEl = document.createElement("div");
          endEl.className = "end-of-results";
          endEl.textContent =
            newData.error || newData.search_error
              ? "couldn't load more results"
              : "no more results";
          document.getElementById("results-all").append(endEl);
        }
        return;
      }

      const webResults = newData.results.web.results;
      const batch = document.createDocumentFragment();
      for (const r of arrange(webResults))
        batch.append(renderWebResult(r, newData.engine || data.engine));
      loadingEl.classList.remove("visible");
      document.getElementById("results-all").append(batch);

      hasMoreResults =
        newData.more_results_available !== false && webResults.length > 0;
      observer.unobserve(sentinel);
      if (hasMoreResults) observer.observe(sentinel);
    } catch (err) {
      console.error("Failed to load more results:", err);
    } finally {
      isLoading = false;

      loadingEl.classList.remove("visible");
    }
  };

  const sentinel = document.getElementById("load-more-sentinel");
  const observer = new IntersectionObserver(
    (entries) => {
      if (entries[0].isIntersecting) {
        loadMoreResults();
      }
    },
    {
      rootMargin: "200px",
    },
  );

  if (currentQuery && hasMoreResults && !data.pow_required) {
    observer.observe(sentinel);
  }

  const keyState = { key: "", at: 0 };
  document.addEventListener("keydown", (event) => {
    const input = document.querySelector(".search-bar input");
    const ae = document.activeElement;
    if (
      ae &&
      (ae.tagName === "INPUT" ||
        ae.tagName === "TEXTAREA" ||
        ae.tagName === "SELECT" ||
        ae.isContentEditable)
    )
      return;

    if (event.metaKey || event.ctrlKey || event.altKey) return;

    const lastKey = keyState.key;
    const quick = Date.now() - keyState.at < 600;
    keyState.key = event.key;
    keyState.at = Date.now();

    if (
      ["/", "i", "a", "S"].includes(event.key) ||
      (event.key === "c" && lastKey === "c" && quick)
    ) {
      if (event.key === "S" || event.key === "c") input.value = "";
      input.focus();
      const at = event.key === "i" ? 0 : input.value.length;
      input.setSelectionRange(at, at);
      keyState.key = "";
      event.preventDefault();
      return;
    }

    if (event.key === "w") {
      document.querySelectorAll(".tabs .tab")[0].click();
    }

    if (event.key === "p") {
      document.querySelectorAll(".tabs .tab")[1].click();
    }

    if (event.key === "n") {
      document.querySelectorAll(".tabs .tab")[2].click();
    }

    const visibleResults = () =>
      [...document.querySelectorAll(".result-title")].filter((r) =>
        r.checkVisibility(),
      );

    if (event.key === "y" && lastKey === "y" && quick) {
      const results = visibleResults();
      const target = results.includes(document.activeElement)
        ? document.activeElement
        : results.find((r) => r.getBoundingClientRect().top >= 0);
      keyState.key = "";
      if (!target?.href) return;
      (navigator.clipboard?.writeText(target.href) ?? Promise.reject())
        .then(
          () => "link copied",
          () => "couldn't copy the link",
        )
        .then((text) => {
          document.querySelector(".ms-toast")?.remove();
          const toast = Object.assign(document.createElement("div"), {
            className: "ms-toast",
            role: "status",
            textContent: text,
          });
          document.body.append(toast);
          setTimeout(() => toast.remove(), 1600);
        });
      return;
    }

    if (["j", "k", "ArrowUp", "ArrowDown"].includes(event.key)) {
      const results = visibleResults();
      if (!results.length) return;

      const down = event.key === "j" || event.key === "ArrowDown";
      let index = results.indexOf(document.activeElement);
      if (index === -1) {
        index = down
          ? results.findIndex((r) => r.getBoundingClientRect().top >= 0)
          : results.findLastIndex(
              (r) => r.getBoundingClientRect().bottom <= innerHeight,
            );
        if (index === -1) index = down ? 0 : results.length - 1;
      } else {
        index = (index + (down ? 1 : -1) + results.length) % results.length;
      }

      results[index].focus();
      event.preventDefault();
    }
  });
};
const begin = () => {
  const local = self.__msLocal;
  if (!local || "retro" in document.documentElement.dataset) return msRun();
  self.__msFill = (patch) => {
    self.__msLate = patch;
  };
  let ran = false;
  const run = () => {
    if (ran) return;
    ran = true;
    msRun();
  };
  local.then(run);
  setTimeout(run, 400);
};
if (self.__ms) begin();
else self.__msRun = begin;
