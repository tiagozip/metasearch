const GROUPS = [
  [
    "results",
    [
      [["j", "↓"], "next result"],
      [["k", "↑"], "previous result"],
      [["enter"], "open the selected result"],
      [["y y"], "copy its link"],
    ],
  ],
  [
    "search bar",
    [
      [["/", "a"], "edit your search"],
      [["i"], "edit from the start"],
      [["S", "c c"], "clear and start over"],
    ],
  ],
  [
    "tabs",
    [
      [["w"], "web"],
      [["p"], "images"],
      [["n"], "news"],
    ],
  ],
];

const make = (tag, className, text) => {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
};

export const openShortcuts = () => {
  if (document.querySelector(".keys-dialog")) return;
  const dialog = make("dialog", "keys-dialog");
  dialog.setAttribute("aria-labelledby", "keys-title");
  const head = make("div", "keys-head");
  const title = make("h2", "", "keyboard shortcuts");
  title.id = "keys-title";
  const close = make("button", "keys-close", "close");
  close.type = "button";
  close.onclick = () => dialog.close();
  head.append(title, close);
  dialog.append(head);

  for (const [name, rows] of GROUPS) {
    const list = make("dl", "keys-list");
    for (const [keys, text] of rows) {
      const term = make("dt");
      term.append(...keys.map((key) => make("kbd", "", key)));
      list.append(term, make("dd", "", text));
    }
    dialog.append(make("h3", "", name), list);
  }

  dialog.addEventListener("click", (e) => {
    if (e.target === dialog) dialog.close();
  });
  dialog.addEventListener("keydown", (e) => e.stopPropagation());
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
};
