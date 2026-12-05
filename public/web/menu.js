export const menuPicker = (optionsPopup, reducedMotion) => {
  const check = `<svg class="pick-check" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5l10 -10"/></svg>`;
  const buildPicker = ({ options, value, label, searchable, onPick }) => {
    const wrap = document.createElement("div");
    wrap.className = "pick";
    const list = document.createElement("div");
    list.className = "pick-list";
    list.setAttribute("role", "listbox");
    list.setAttribute("aria-label", label);
    for (const o of options) {
      const item = document.createElement("button");
      item.type = "button";
      item.setAttribute("role", "option");
      item.setAttribute("aria-selected", String(o.value === value));
      item.dataset.match = o.text.toLowerCase();
      if (o.flag || o.icon) {
        const lead = document.createElement("span");
        lead.className = "pick-lead";
        if (o.flag) lead.dataset.flag = o.flag;
        else lead.innerHTML = o.icon;
        item.append(lead);
      }
      const t = document.createElement("span");
      t.className = "pick-text";
      t.textContent = o.text;
      item.append(t);
      item.insertAdjacentHTML("beforeend", check);
      item.addEventListener("click", () => onPick(o.value));
      list.append(item);
    }
    const visible = () => [...list.children].filter((item) => !item.hidden);
    let input;
    if (searchable) {
      input = document.createElement("input");
      input.type = "search";
      input.className = "pick-search";
      input.placeholder = `search ${label}s`;
      input.setAttribute("aria-label", `search ${label}s`);
      input.autocomplete = "off";
      input.spellcheck = false;
      input.addEventListener("input", () => {
        const q = input.value.trim().toLowerCase();
        for (const item of list.children)
          item.hidden = !!q && !item.dataset.match.includes(q);
        list.classList.toggle("empty", !visible().length);
      });
      input.addEventListener("keydown", (e) => {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          visible()[0]?.focus();
        } else if (e.key === "Enter") {
          e.preventDefault();
          visible()[0]?.click();
        }
      });
      wrap.append(input);
    }
    wrap.append(list);
    wrap.addEventListener("keydown", (e) => {
      const items = visible();
      const i = items.indexOf(document.activeElement);
      if (i < 0) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (e.key === "ArrowUp" && i === 0 && input) input.focus();
        else
          items[
            Math.min(
              items.length - 1,
              Math.max(0, i + (e.key === "ArrowDown" ? 1 : -1)),
            )
          ].focus();
      } else if (input && e.key.length === 1 && !e.metaKey && !e.ctrlKey)
        input.focus();
    });
    const show = () => {
      for (const lead of list.querySelectorAll("[data-flag]")) {
        lead.innerHTML = `<img src="/s/flags/${lead.dataset.flag}.svg" alt="" width="18" height="18">`;
        delete lead.dataset.flag;
      }
      if (input) {
        input.value = "";
        input.dispatchEvent(new Event("input"));
      }
      const pick = list.querySelector('[aria-selected="true"]');
      list.scrollTop = pick
        ? pick.offsetTop - list.clientHeight / 2 + pick.offsetHeight / 2
        : 0;
      (input || pick || list.firstChild)?.focus({ preventScroll: true });
    };
    return { el: wrap, show };
  };
  const optionsMain = document.createElement("div");
  optionsMain.className = "menu-main";
  optionsMain.append(...optionsPopup.childNodes);
  const subPanel = document.createElement("div");
  subPanel.className = "menu-sub";
  const back = document.createElement("button");
  back.type = "button";
  back.className = "menu-back";
  back.innerHTML = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6l6 6"/></svg><span></span>`;
  optionsPopup.append(optionsMain, subPanel);
  const subs = {};
  let openSub = "";
  const showSub = (name) => {
    const panes = [optionsMain, subPanel];
    for (const el of panes) {
      for (const anim of el.getAnimations()) anim.cancel();
      el.removeAttribute("style");
    }
    for (const anim of optionsPopup.getAnimations()) anim.cancel();
    const from = optionsPopup.offsetHeight;
    const leaving = name ? optionsMain : subPanel;
    const entering = name ? subPanel : optionsMain;
    const spot = {
      top: `${leaving.offsetTop}px`,
      left: `${leaving.offsetLeft}px`,
      width: `${leaving.offsetWidth}px`,
    };
    if (name) {
      back.lastChild.textContent = name;
      subPanel.replaceChildren(back, subs[name].picker.el);
    }
    optionsPopup.classList.toggle("sub", !!name);
    const to = optionsPopup.offsetHeight;
    if (name) subs[name].picker.show();
    else subs[openSub]?.row.focus({ preventScroll: true });
    openSub = name;
    if (reducedMotion) return;
    const dir = name ? 1 : -1;
    const timing = {
      duration: 340,
      easing: "cubic-bezier(0.32, 0.72, 0, 1)",
    };
    if (from !== to)
      optionsPopup.animate(
        [{ height: `${from}px` }, { height: `${to}px` }],
        timing,
      );
    Object.assign(leaving.style, spot, {
      display: "block",
      position: "absolute",
      pointerEvents: "none",
    });
    leaving
      .animate(
        [
          { translate: "0 0", opacity: 1 },
          { translate: `${-dir * 40}% 0`, opacity: 0 },
        ],
        timing,
      )
      .finished.then(
        () => leaving.removeAttribute("style"),
        () => {},
      );
    entering.animate(
      [
        { translate: `${dir * 60}% 0`, opacity: 0 },
        { translate: "0 0", opacity: 1 },
      ],
      timing,
    );
  };
  const addSub = (name, row, opts) => {
    const value = row.querySelector(".menu-value");
    const set = () => {
      const current =
        opts.options.find((o) => o.value === opts.value) || opts.options[0];
      value.querySelector(".menu-value-lead")?.remove();
      if (opts.lead) {
        const lead = document.createElement("span");
        lead.className = "menu-value-lead";
        lead.innerHTML = current.flag
          ? `<img src="/s/flags/${current.flag}.svg" alt="" width="16" height="16">`
          : current.icon;
        value.prepend(lead);
      }
      value.querySelector(".menu-value-text").textContent = current.text;
    };
    const build = () => {
      subs[name] = {
        row,
        picker: buildPicker({
          ...opts,
          label: name,
          onPick: (v) => (v === opts.value ? showSub("") : opts.onPick(v)),
        }),
      };
      if (openSub === name)
        subPanel.replaceChildren(back, subs[name].picker.el);
      set();
    };
    build();
    row.addEventListener("click", (e) => {
      e.stopPropagation();
      showSub(name);
    });
    return (options) => {
      opts.options = options;
      build();
    };
  };
  back.addEventListener("click", (e) => {
    e.stopPropagation();
    showSub("");
  });
  subPanel.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    showSub("");
  });
  return { buildPicker, addSub };
};
