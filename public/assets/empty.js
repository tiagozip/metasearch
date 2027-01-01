export const emptyState = (noun, query, failed) => {
  const box = document.createElement("div");
  box.className = "results-empty";
  const title = document.createElement("p");
  title.className = "results-empty-title";
  title.textContent = failed
    ? `couldn't load ${noun}`
    : `no ${noun} for "${query}"`;
  const detail = document.createElement("p");
  detail.className = "results-empty-detail";
  detail.textContent = failed
    ? "the search engines didn't answer. try again in a moment."
    : "try fewer or different words";
  box.append(title, detail);
  if (!failed) return box;

  const retry = document.createElement("button");
  retry.className = "results-retry";
  retry.type = "button";
  retry.textContent = "try again";
  retry.onclick = () => {
    retry.disabled = true;
    retry.textContent = "retrying…";
    const url = new URL(location.href);
    url.searchParams.set("_r", String(Date.now() % 100000));
    location.replace(url.href);
  };
  box.append(retry);
  return box;
};
