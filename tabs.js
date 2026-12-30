// Segmented sort tabs. The hidden #sortSelect stays the source of truth for app.js.
(() => {
  const select = document.getElementById("sortSelect");
  const more = document.getElementById("moreSort");
  const tabs = [...document.querySelectorAll("button.feed-tab")];
  const grid = document.getElementById("buildsGrid");

  function sync() {
    tabs.forEach(t => {
      const on = t.dataset.sort === select.value;
      t.classList.toggle("active", on);
      t.setAttribute("aria-pressed", String(on));
    });
    const inMore = [...more.options].some(o => o.value && o.value === select.value);
    more.value = inMore ? select.value : "";
    more.classList.toggle("active", inMore);
  }

  function choose(value) {
    select.value = value;
    select.dispatchEvent(new Event("change"));
    sync();
    grid.classList.remove("switching");
    void grid.offsetWidth; // restart the animation
    grid.classList.add("switching");
  }

  tabs.forEach(t => t.addEventListener("click", () => choose(t.dataset.sort)));
  more.addEventListener("change", () => choose(more.value));
  document.getElementById("randomBtn").addEventListener("click", () => document.getElementById("menuRandom").click());
  sync();
})();
