// Header search button and the date order buttons in the filter window.
(() => {
  const $ = id => document.getElementById(id);
  const toggle = $("searchToggle"), input = $("searchInput"), wrap = input.parentElement;
  const select = $("sortSelect"), buttons = [...document.querySelectorAll(".order-btn")];

  function setSearch(open) {
    wrap.hidden = !open;
    toggle.classList.toggle("active", open);
    toggle.setAttribute("aria-expanded", String(open));
    if (open) input.focus();
    else if (input.value) {
      input.value = "";
      input.dispatchEvent(new Event("input"));
    }
  }
  toggle.addEventListener("click", () => setSearch(wrap.hidden));
  document.addEventListener("open-search", () => setSearch(true));

  function sync() {
    buttons.forEach(b => {
      const on = b.dataset.sort === select.value;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", String(on));
    });
  }
  buttons.forEach(b => b.addEventListener("click", () => {
    select.value = b.dataset.sort;
    select.dispatchEvent(new Event("change"));
    sync();
  }));
  sync();
  // Play an animation once, then remove the class so later redraws stay still.
  function play(el, name) {
    el.classList.remove(name);
    void el.offsetWidth;
    el.classList.add(name);
    setTimeout(() => el.classList.remove(name), 600);
  }
  const grid = $("buildsGrid");
  play(grid, "entering");
  buttons.forEach(b => b.addEventListener("click", () => play(grid, "entering")));
  $("favFilterBtn").addEventListener("click", () => play(grid, "entering"));
  $("randomBtn").addEventListener("click", () => play($("randomBtn"), "rolling"));
})();
