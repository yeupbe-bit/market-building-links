// Preview only: sample builds so the layout isn't empty.
try {
  if (!localStorage.getItem("ssr_builds_v2")) {
    localStorage.setItem("ssr_builds_v2", JSON.stringify([
      { id: "s1", url: "https://www.staticshiftracing.com/b/sample1/", author: "Sample drift", tags: ["Drift"], addedAt: 2 },
      { id: "s2", url: "https://www.staticshiftracing.com/b/sample2/", author: "Sample street", tags: [], addedAt: 1 }
    ]));
  }
} catch {}
