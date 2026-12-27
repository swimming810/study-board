/*
 * 在样式加载之前确定主题，避免刷新页面时出现浅色闪烁。
 * 这是唯一需要在 <head> 中同步加载的小脚本。
 */
(function () {
  "use strict";

  var preference = "system";
  try {
    var raw =
      window.localStorage.getItem("study-board-v3") ||
      window.localStorage.getItem("study-board-v2");
    if (raw) {
      var state = JSON.parse(raw);
      if (state && state.preferences && typeof state.preferences.theme === "string") {
        preference = state.preferences.theme;
      }
    }
  } catch {
    /* 不可用的存储不影响页面继续渲染。 */
  }

  if (preference !== "light" && preference !== "dark") {
    preference = "system";
  }

  var prefersDark =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;
  var resolved = preference === "dark" || (preference === "system" && prefersDark) ? "dark" : "light";
  var root = document.documentElement;

  root.dataset.theme = resolved;
  root.dataset.themePreference = preference;
  root.style.colorScheme = resolved;
})();
