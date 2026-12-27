(function () {
  "use strict";

  const C = window.StudyBoardCore;
  if (!C) {
    console.error("StudyBoardCore 未加载，课间无法启动。");
    return;
  }

  const APP_VERSION = "3.1.0";
  const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
  const DAILY_TIPS = [
    "先完成最重要的一件事，再开始下一件。",
    "把大任务拆成能在 25 分钟内开始的小步骤。",
    "记下下一步行动，比记下宏大的目标更有用。",
    "复习不是重读，而是合上书试着回忆。",
    "开始之前，先花一分钟想清楚“做到什么程度算完成”。",
    "一次只做一件事，专注会比较轻。",
    "完成比完美更重要，先让进度发生。",
    "给今天留一点空白，让大脑有时间整理。",
  ];

  const $ = (selector, scope) => (scope || document).querySelector(selector);
  const $$ = (selector, scope) => Array.from((scope || document).querySelectorAll(selector));

  const elements = {
    root: document.documentElement,
    headerDate: $("#header-date"),
    themeToggle: $("#theme-toggle"),
    themeMeta: $("#theme-color-meta"),
    themeIconUse: $("#theme-icon-use"),
    themeLabel: $("#theme-label"),
    openData: $("#open-data"),
    newTask: $("#new-task"),
    appNotice: $("#app-notice"),
    appNoticeText: $("#app-notice-text"),
    noticeClose: $("#notice-close"),
    heroOverdue: $("#hero-overdue"),
    heroToday: $("#hero-today"),
    weekRange: $("#week-range"),
    weekDays: $("#week-days"),
    progressRing: $("#progress-ring"),
    heroRate: $("#hero-rate"),
    heroProgressSummary: $("#hero-progress-summary"),
    statTotal: $("#stat-total"),
    statPending: $("#stat-pending"),
    statCompleted: $("#stat-completed"),
    statOverdue: $("#stat-overdue"),
    resultSummary: $("#result-summary"),
    search: $("#search"),
    clearSearch: $("#clear-search"),
    countAll: $("#count-all"),
    countPending: $("#count-pending"),
    countCompleted: $("#count-completed"),
    filterToggle: $("#filter-toggle"),
    filterBadge: $("#filter-badge"),
    filterFields: $("#filter-fields"),
    filterSubject: $("#filter-subject"),
    filterPriority: $("#filter-priority"),
    filterDue: $("#filter-due"),
    sortBy: $("#sort-by"),
    activeFilters: $("#active-filters"),
    activeFilterSummary: $("#active-filter-summary"),
    resetFilters: $("#reset-filters"),
    taskList: $("#task-list"),
    emptyState: $("#empty-state"),
    emptyTitle: $("#empty-title"),
    emptyDescription: $("#empty-description"),
    emptyPrimary: $("#empty-primary"),
    emptyPrimaryLabel: $("#empty-primary-label"),
    emptySecondary: $("#empty-secondary"),
    upcomingList: $("#upcoming-list"),
    upcomingEmpty: $("#upcoming-empty"),
    dailyTip: $("#daily-tip"),
    taskTemplate: $("#task-template"),
    taskDialog: $("#task-dialog"),
    taskDialogEyebrow: $("#task-dialog-eyebrow"),
    taskDialogTitle: $("#task-dialog-title"),
    taskDialogDesc: $("#task-dialog-desc"),
    taskForm: $("#task-form"),
    taskId: $("#task-id"),
    taskTitle: $("#task-title"),
    taskTitleCount: $("#task-title-count"),
    taskTitleError: $("#task-title-error"),
    taskNotes: $("#task-notes"),
    taskNotesCount: $("#task-notes-count"),
    taskNotesError: $("#task-notes-error"),
    taskDue: $("#task-due"),
    taskDueError: $("#task-due-error"),
    taskSubject: $("#task-subject"),
    taskSubjectError: $("#task-subject-error"),
    subjectSuggestions: $("#subject-suggestions"),
    taskPriorityError: $("#task-priority-error"),
    taskSubmit: $("#task-submit"),
    dataDialog: $("#data-dialog"),
    dataDialogDesc: $("#data-dialog-desc"),
    exportData: $("#export-data"),
    importData: $("#import-data"),
    importFile: $("#import-file"),
    importStatus: $("#import-status"),
    clearCompleted: $("#clear-completed"),
    clearCompletedLabel: $("#clear-completed-label"),
    clearAll: $("#clear-all"),
    confirmDialog: $("#confirm-dialog"),
    confirmEyebrow: $("#confirm-eyebrow"),
    confirmTitle: $("#confirm-title"),
    confirmDescription: $("#confirm-description"),
    confirmSubmit: $("#confirm-submit"),
    toastRegion: $("#toast-region"),
    appVersion: $("#app-version"),
  };

  const statusButtons = $$(".filter-tab, .tab");
  const quickDateButtons = $$(".quick-date");
  const themeRadios = $$('input[name="theme"]');
  const priorityRadios = $$('input[name="priority"]', elements.taskForm);

  const ui = {
    status: "all",
    query: "",
    subject: "all",
    priority: "all",
    due: "all",
    day: "",
    sort: "due",
  };

  const state = {
    tasks: [],
    preferences: { theme: "system" },
  };

  let editingId = null;
  let animateTaskId = null;
  let lastVisibleIds = [];
  let lastRenderedToday = "";
  let currentNoticeKind = "";
  let startupToast = "";
  let composeQuery = false;
  let confirmResolver = null;
  let refreshTimer = 0;
  let lastBadgeCount = -1;
  let filtersOpen = false;

  const weekdayFormatter = new Intl.DateTimeFormat("zh-CN", { weekday: "long" });
  const dateFormatter = new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric" });
  const WEEKDAY_LABELS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const darkScheme = window.matchMedia("(prefers-color-scheme: dark)");

  /* -------------------------------------------------------------------------
   * 启动
   * ---------------------------------------------------------------------- */

  function init() {
    if (elements.appVersion) elements.appVersion.textContent = `v${APP_VERSION}`;
    if (confirmResolver) confirmResolver = null;

    bindEvents();
    loadState();
    applyTheme();
    syncControls();
    render();
    maybeLoadDemo();
    maybeHandleLaunchAction();
    showStartupMessage();
    registerServiceWorker();
    scheduleMidnightRefresh();
  }

  function bindEvents() {
    elements.newTask.addEventListener("click", () => openTaskDialog());
    elements.themeToggle.addEventListener("click", toggleResolvedTheme);
    elements.openData.addEventListener("click", openDataDialog);
    elements.noticeClose.addEventListener("click", hideNotice);

    $$("[data-quick-filter]").forEach((button) => {
      button.addEventListener("click", () => {
        const filter = button.dataset.quickFilter;
        resetUiFilters();
        ui.due = filter === "today" ? "today" : "overdue";
        syncControls();
        render();
        scrollToBoard();
      });
    });

    elements.search.addEventListener("compositionstart", () => {
      composeQuery = true;
    });
    elements.search.addEventListener("compositionend", () => {
      composeQuery = false;
      ui.query = elements.search.value;
      render();
    });
    elements.search.addEventListener("input", (event) => {
      if (composeQuery || event.isComposing) return;
      ui.query = elements.search.value;
      render();
    });
    elements.clearSearch.addEventListener("click", () => {
      ui.query = "";
      elements.search.value = "";
      render();
      elements.search.focus();
    });

    statusButtons.forEach((button) => {
      button.addEventListener("click", () => {
        ui.status = button.dataset.status;
        render();
      });
    });
    elements.filterToggle.addEventListener("click", () => {
      filtersOpen = !filtersOpen;
      elements.filterToggle.setAttribute("aria-expanded", String(filtersOpen));
      elements.filterFields.classList.toggle("is-open", filtersOpen);
    });
    elements.filterSubject.addEventListener("change", (event) => {
      ui.subject = event.target.value;
      render();
    });
    elements.filterPriority.addEventListener("change", (event) => {
      ui.priority = event.target.value;
      render();
    });
    elements.filterDue.addEventListener("change", (event) => {
      ui.due = event.target.value;
      render();
    });
    elements.sortBy.addEventListener("change", (event) => {
      ui.sort = event.target.value;
      render();
    });
    elements.resetFilters.addEventListener("click", () => {
      resetUiFilters();
      syncControls();
      render();
      elements.search.focus();
    });

    elements.taskList.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-action]");
      if (!button) return;
      const taskNode = button.closest(".task");
      if (!taskNode) return;
      const id = taskNode.dataset.id;
      if (!id) return;
      if (button.dataset.action === "edit") openTaskDialog(id);
      if (button.dataset.action === "delete") deleteTask(id);
    });
    elements.taskList.addEventListener("change", (event) => {
      const checkbox = event.target.closest(".task__checkbox");
      if (!checkbox) return;
      toggleTask(checkbox.dataset.taskId, checkbox.checked);
    });

    elements.upcomingList.addEventListener("click", (event) => {
      const button = event.target.closest("[data-edit-id]");
      if (!button) return;
      openTaskDialog(button.dataset.editId);
    });

    elements.weekDays.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-day]");
      if (!button) return;
      const selectedDay = button.dataset.day;
      if (ui.day === selectedDay) {
        ui.day = "";
        syncControls();
        render();
        return;
      }
      resetUiFilters();
      ui.day = selectedDay;
      syncControls();
      render();
      scrollToBoard();
    });

    elements.emptyPrimary.addEventListener("click", () => {
      if (elements.emptyPrimary.dataset.action === "reset") {
        resetUiFilters();
        syncControls();
        render();
        elements.search.focus();
      } else {
        openTaskDialog();
      }
    });
    elements.emptySecondary.addEventListener("click", () => {
      if (state.tasks.length === 0) loadSampleTasks();
    });

    elements.taskDialog.addEventListener("close", onTaskDialogClosed);
    elements.taskDialog.addEventListener("click", (event) => {
      if (event.target === elements.taskDialog) return;
    });
    elements.taskForm.addEventListener("submit", handleTaskSubmit);
    elements.taskForm.addEventListener("keydown", (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault();
        elements.taskForm.requestSubmit();
      }
    });
    elements.taskTitle.addEventListener("input", () => {
      updateCharCounts();
      clearFormError("title");
    });
    elements.taskNotes.addEventListener("input", () => {
      updateCharCounts();
      clearFormError("notes");
    });
    elements.taskDue.addEventListener("change", () => {
      clearFormError("dueDate");
      updateQuickDateButtons();
    });
    elements.taskDue.addEventListener("input", () => {
      clearFormError("dueDate");
      updateQuickDateButtons();
    });
    elements.taskSubject.addEventListener("input", () => {
      clearFormError("subject");
    });
    priorityRadios.forEach((radio) => {
      radio.addEventListener("change", () => clearFormError("priority"));
    });
    quickDateButtons.forEach((button) => {
      button.addEventListener("click", () => {
        if (button.dataset.dateClear === "true") {
          elements.taskDue.value = "";
        } else {
          const today = C.localDateFromDate(new Date());
          elements.taskDue.value = C.addDaysISO(today, Number(button.dataset.dateOffset));
        }
        clearFormError("dueDate");
        updateQuickDateButtons();
      });
    });

    elements.exportData.addEventListener("click", exportData);
    elements.importData.addEventListener("click", () => {
      elements.importFile.value = "";
      elements.importFile.click();
    });
    elements.importFile.addEventListener("change", handleImportFile);
    elements.clearCompleted.addEventListener("click", clearCompleted);
    elements.clearAll.addEventListener("click", clearAll);
    themeRadios.forEach((radio) => {
      radio.addEventListener("change", () => {
        if (radio.checked) setThemePreference(radio.value);
      });
    });

    elements.confirmDialog.addEventListener("close", resolveConfirm);
    elements.dataDialog.addEventListener("close", () => setImportStatus(""));

    $$("[data-close-dialog]").forEach((button) => {
      button.addEventListener("click", () => {
        const dialog = button.closest("dialog");
        if (dialog) dialog.close();
      });
    });

    [elements.dataDialog, elements.confirmDialog].forEach((dialog) => {
      dialog.addEventListener("click", (event) => {
        if (event.target !== dialog) return;
        dialog.close(dialog === elements.confirmDialog ? "cancel" : "");
      });
    });

    document.addEventListener("keydown", handleGlobalShortcut);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) return;
      const today = C.localDateFromDate(new Date());
      if (today !== lastRenderedToday) render();
    });
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) render();
    });
    window.addEventListener("storage", handleStorageSync);
    window.addEventListener("offline", () => {
      showToast("当前处于离线状态，数据仍保存在这台设备上。", { duration: 5000 });
    });
    window.addEventListener("online", () => {
      showToast("网络已恢复。", { duration: 3500 });
    });

    if (typeof darkScheme.addEventListener === "function") {
      darkScheme.addEventListener("change", () => {
        if (state.preferences.theme === "system") applyTheme();
      });
    } else if (typeof darkScheme.addListener === "function") {
      darkScheme.addListener(() => {
        if (state.preferences.theme === "system") applyTheme();
      });
    }
  }

  /* -------------------------------------------------------------------------
   * 本地数据
   * ---------------------------------------------------------------------- */

  function loadState() {
    let rawCurrent = null;
    let rawV2 = null;
    let rawV1 = null;
    try {
      rawCurrent = window.localStorage.getItem(C.STORAGE_KEY);
      rawV2 = window.localStorage.getItem(C.LEGACY_STORAGE_KEY);
      rawV1 = window.localStorage.getItem(C.LEGACY_V1_STORAGE_KEY);
    } catch {
      showNotice("浏览器阻止了本地存储。当前页面仍可使用，但关闭后任务不会保留。", {
        kind: "storage",
        tone: "danger",
        dismissible: false,
      });
      return;
    }

    const parsed = C.parseStoredState(rawCurrent, rawV2 || rawV1, { now: new Date() });
    state.tasks = parsed.state.tasks;
    state.preferences = parsed.state.preferences;

    if (parsed.corrupted) {
      const backedUp = rawCurrent ? backupCorruptedData(rawCurrent) : false;
      showNotice(
        `${parsed.warning || "无法读取本地记录。"}${backedUp ? " 原始数据已另存为浏览器内的备份。" : ""}`,
        { kind: "recovered", tone: "warning", dismissible: true }
      );
      return;
    }

    if (parsed.migrated) {
      const saved = persist({ silent: true });
      if (saved) {
        try {
          window.localStorage.removeItem(C.LEGACY_STORAGE_KEY);
          window.localStorage.removeItem(C.LEGACY_V1_STORAGE_KEY);
        } catch {
          /* 旧键清理失败不影响 v3 数据已经写入。 */
        }
        if (state.tasks.length > 0) {
          startupToast = `已从旧版本导入 ${state.tasks.length} 项任务。`;
        }
      }
    }

    if (parsed.warning) {
      showNotice(parsed.warning, { kind: "data", tone: "warning", dismissible: true });
    }
  }

  function backupCorruptedData(raw) {
    try {
      window.localStorage.setItem(`${C.STORAGE_KEY}.corrupt.${Date.now()}`, raw);
      return true;
    } catch {
      return false;
    }
  }

  function persist(options) {
    const settings = options || {};
    try {
      window.localStorage.setItem(
        C.STORAGE_KEY,
        C.serializeState({
          tasks: state.tasks,
          preferences: state.preferences,
        })
      );
      if (currentNoticeKind === "storage") hideNotice();
      return true;
    } catch {
      showNotice("浏览器无法保存本地数据。当前更改只在本次页面中有效，请先导出备份。", {
        kind: "storage",
        tone: "danger",
        dismissible: false,
      });
      return false;
    }
  }

  function handleStorageSync(event) {
    if (event.key !== C.STORAGE_KEY) return;
    const parsed = C.parseStoredState(event.newValue, null, { now: new Date() });
    if (parsed.corrupted || parsed.source === "invalid") {
      showToast("检测到其他标签页写入了无法读取的数据，本页未同步。", { tone: "warning" });
      return;
    }
    state.tasks = parsed.state.tasks;
    state.preferences = parsed.state.preferences;
    applyTheme();
    render();
    showToast("已同步其他标签页的更改。", { duration: 4000 });
  }

  function maybeLoadDemo() {
    let url;
    try {
      url = new URL(window.location.href);
    } catch {
      return;
    }
    if (url.searchParams.get("demo") !== "1") return;
    if (state.tasks.length === 0) {
      loadSampleTasks();
    }
    url.searchParams.delete("demo");
    try {
      window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    } catch {
      /* file:// 下部分浏览器不允许 replaceState，忽略即可。 */
    }
  }

  function showStartupMessage() {
    if (startupToast) {
      showToast(startupToast, { duration: 5500, tone: "info" });
      startupToast = "";
    }
  }

  function maybeHandleLaunchAction() {
    let url;
    try {
      url = new URL(window.location.href);
    } catch {
      return;
    }
    if (url.searchParams.get("action") !== "new") return;
    url.searchParams.delete("action");
    try {
      window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    } catch {
      /* 忽略 file:// 下的历史记录限制。 */
    }
    window.requestAnimationFrame(() => openTaskDialog());
  }

  function loadSampleTasks() {
    if (state.tasks.length > 0) {
      showToast("示例任务只会载入到空看板中。", { tone: "warning" });
      return;
    }
    state.tasks = C.createSampleTasks(C.localDateFromDate(new Date()), { now: new Date() });
    resetUiFilters();
    syncControls();
    persist();
    render();
    showToast("已载入一组示例任务，可以随意编辑或删除。", { tone: "info", duration: 5500 });
  }

  /* -------------------------------------------------------------------------
   * 主题
   * ---------------------------------------------------------------------- */

  function resolveTheme(preference) {
    if (preference === "dark") return "dark";
    if (preference === "light") return "light";
    return darkScheme.matches ? "dark" : "light";
  }

  function applyTheme() {
    const preference = C.THEME_VALUES.includes(state.preferences.theme)
      ? state.preferences.theme
      : C.DEFAULT_THEME;
    const resolved = resolveTheme(preference);
    elements.root.dataset.theme = resolved;
    elements.root.dataset.themePreference = preference;
    elements.root.style.colorScheme = resolved;
    if (elements.themeMeta) {
      elements.themeMeta.setAttribute("content", resolved === "dark" ? "#0f1612" : "#f4f0e7");
    }
    elements.themeIconUse.setAttribute("href", resolved === "dark" ? "#icon-moon" : "#icon-sun");
    elements.themeLabel.textContent = resolved === "dark" ? "深色" : "浅色";
    const next = resolved === "dark" ? "浅色" : "深色";
    elements.themeToggle.setAttribute(
      "aria-label",
      `当前为${resolved === "dark" ? "深色" : "浅色"}主题${preference === "system" ? "（跟随系统）" : ""}，点击切换到${next}主题`
    );
    elements.themeToggle.title = `切换到${next}主题`;
    themeRadios.forEach((radio) => {
      radio.checked = radio.value === preference;
    });
  }

  function toggleResolvedTheme() {
    state.preferences.theme = resolveTheme(state.preferences.theme) === "dark" ? "light" : "dark";
    applyTheme();
    persist();
  }

  function setThemePreference(value) {
    if (!C.THEME_VALUES.includes(value)) return;
    state.preferences.theme = value;
    applyTheme();
    persist();
  }

  /* -------------------------------------------------------------------------
   * 渲染
   * ---------------------------------------------------------------------- */

  function render() {
    const now = new Date();
    const today = C.localDateFromDate(now);
    lastRenderedToday = today;
    syncSubjectOptions();
    const stats = C.getStats(state.tasks, today);
    const visible = C.getVisibleTasks(state.tasks, {
      ...ui,
      today,
    });
    lastVisibleIds = visible.map((task) => task.id);

    renderDate(now, today);
    renderWeek(today);
    renderHero(stats);
    renderStats(stats);
    renderTaskList(visible, today);
    renderUpcoming(today);
    renderFilterState();
    renderDataActions(stats);
    renderDocumentTitle(stats);
  }

  function renderDate(now, today) {
    elements.headerDate.textContent = `${dateFormatter.format(now)} · ${weekdayFormatter.format(now)}`;

    const tip = DAILY_TIPS[C.dayNumber(today) % DAILY_TIPS.length];
    elements.dailyTip.textContent = tip;
  }

  function renderWeek(today) {
    const weekDates = C.getWeekDates(today);
    if (weekDates.length !== 7) return;
    elements.weekRange.textContent = `${C.formatDateCN(weekDates[0], today)} — ${C.formatDateCN(weekDates[6], today)}`;

    const fragment = document.createDocumentFragment();
    weekDates.forEach((date, index) => {
      const count = state.tasks.filter((task) => !task.completed && task.dueDate === date).length;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "week-day";
      button.dataset.day = date;
      button.setAttribute("aria-pressed", String(ui.day === date));
      button.setAttribute(
        "aria-label",
        `${C.formatDateCN(date, today)} ${WEEKDAY_LABELS[index]}${count > 0 ? `，${count} 项待完成` : ""}`
      );
      if (date === today) button.classList.add("week-day--today");
      if (ui.day === date) button.classList.add("week-day--selected");
      if (count > 0) button.classList.add("week-day--has-tasks");

      const name = document.createElement("span");
      name.className = "week-day__name";
      name.textContent = WEEKDAY_LABELS[index];

      const number = document.createElement("strong");
      number.className = "week-day__number";
      number.textContent = String(Number(date.slice(8, 10)));

      const countBadge = document.createElement("span");
      countBadge.className = "week-day__count";
      countBadge.textContent = count > 0 ? String(count) : "";

      button.append(name, number, countBadge);
      fragment.append(button);
    });

    elements.weekDays.replaceChildren(fragment);
  }

  function syncSubjectOptions() {
    const subjects = Array.from(
      new Set(state.tasks.map((task) => task.subject).filter((subject) => typeof subject === "string" && subject))
    ).sort((a, b) => a.localeCompare(b, "zh-CN"));

    if (ui.subject !== "all" && !subjects.includes(ui.subject)) {
      ui.subject = "all";
    }

    const optionSignature = subjects.join("\u001f");
    if (elements.filterSubject.dataset.signature !== optionSignature) {
      const optionsFragment = document.createDocumentFragment();
      const allOption = document.createElement("option");
      allOption.value = "all";
      allOption.textContent = "全部科目";
      optionsFragment.append(allOption);
      subjects.forEach((subject) => {
        const option = document.createElement("option");
        option.value = subject;
        option.textContent = subject;
        optionsFragment.append(option);
      });
      elements.filterSubject.replaceChildren(optionsFragment);
      elements.filterSubject.dataset.signature = optionSignature;
    }
    elements.filterSubject.value = ui.subject;

    if (elements.subjectSuggestions.dataset.signature !== optionSignature) {
      const suggestionsFragment = document.createDocumentFragment();
      subjects.forEach((subject) => {
        const option = document.createElement("option");
        option.value = subject;
        suggestionsFragment.append(option);
      });
      elements.subjectSuggestions.replaceChildren(suggestionsFragment);
      elements.subjectSuggestions.dataset.signature = optionSignature;
    }
  }

  function renderHero(stats) {
    elements.heroOverdue.textContent = String(stats.overdue);
    elements.heroToday.textContent = String(stats.dueToday);
    elements.heroRate.textContent = `${stats.rate}%`;
    elements.progressRing.style.setProperty("--progress", `${stats.rate}%`);
    elements.progressRing.setAttribute("aria-label", `总体完成率 ${stats.rate}%`);
    if (stats.total === 0) {
      elements.heroProgressSummary.textContent = "还没有任务，从第一件小事开始。";
    } else if (stats.pending === 0) {
      elements.heroProgressSummary.textContent = `共 ${stats.total} 项，全部完成。`;
    } else {
      elements.heroProgressSummary.textContent = `共 ${stats.total} 项 · 还剩 ${stats.pending} 项`;
    }
  }

  function renderStats(stats) {
    elements.statTotal.textContent = String(stats.total);
    elements.statPending.textContent = String(stats.pending);
    elements.statCompleted.textContent = String(stats.completed);
    elements.statOverdue.textContent = String(stats.overdue);
    elements.countAll.textContent = String(stats.total);
    elements.countPending.textContent = String(stats.pending);
    elements.countCompleted.textContent = String(stats.completed);
  }

  function renderFilterState() {
    const active = hasActiveFilters();
    if (elements.search.value !== ui.query) {
      elements.search.value = ui.query;
    }
    elements.clearSearch.hidden = !ui.query;
    elements.activeFilters.hidden = !active;
    const advancedFilterCount = [ui.subject !== "all", ui.priority !== "all", ui.due !== "all", ui.day !== ""].filter(
      Boolean
    ).length;
    elements.filterBadge.hidden = advancedFilterCount === 0;
    elements.filterBadge.textContent = String(advancedFilterCount);
    elements.activeFilterSummary.textContent = ui.day
      ? `正在查看 ${C.formatDateCN(ui.day, lastRenderedToday)} 的任务`
      : ui.query.trim()
        ? `搜索“${ui.query.trim()}”`
        : "当前结果已按条件筛选";
    statusButtons.forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.status === ui.status));
    });
  }

  function fillTextWithHighlights(element, text) {
    const query = ui.query.trim().toLowerCase();
    if (!query) {
      element.textContent = text;
      return;
    }

    const lowerText = text.toLowerCase();
    const lowerQuery = query.toLowerCase();
    if (
      lowerText.length !== text.length ||
      lowerQuery.length !== query.length ||
      !lowerText.includes(lowerQuery)
    ) {
      element.textContent = text;
      return;
    }

    const fragment = document.createDocumentFragment();
    let start = 0;
    let index = lowerText.indexOf(lowerQuery);
    while (index !== -1) {
      if (index > start) fragment.append(text.slice(start, index));
      const mark = document.createElement("mark");
      mark.className = "search-hit";
      mark.textContent = text.slice(index, index + lowerQuery.length);
      fragment.append(mark);
      start = index + lowerQuery.length;
      index = lowerText.indexOf(lowerQuery, start);
    }
    if (start < text.length) fragment.append(text.slice(start));
    element.replaceChildren(fragment);
  }

  function renderTaskList(visible, today) {
    const hasVisibleTasks = visible.length > 0;
    elements.taskList.hidden = !hasVisibleTasks;
    elements.emptyState.hidden = hasVisibleTasks;
    elements.resultSummary.textContent = hasVisibleTasks
      ? hasActiveFilters()
        ? `显示 ${visible.length} / ${state.tasks.length} 项任务`
        : `共 ${state.tasks.length} 项任务`
      : state.tasks.length === 0
        ? "还没有任务"
        : "没有匹配的任务";

    if (!hasVisibleTasks) {
      updateEmptyState();
    }

    const fragment = document.createDocumentFragment();
    visible.forEach((task) => {
      fragment.appendChild(createTaskNode(task, today));
    });
    elements.taskList.replaceChildren(fragment);
    if (animateTaskId) {
      animateTaskId = null;
    }
  }

  function updateEmptyState() {
    const isEmptyBoard = state.tasks.length === 0;
    elements.emptyTitle.textContent = isEmptyBoard ? "还没有任务" : "没有找到匹配的任务";
    elements.emptyDescription.textContent = isEmptyBoard
      ? "从一个小目标开始，写下你接下来想完成的事。"
      : "试试换个关键词，或重置筛选条件。";
    elements.emptyPrimaryLabel.textContent = isEmptyBoard ? "新建第一个任务" : "重置筛选";
    elements.emptyPrimary.dataset.action = isEmptyBoard ? "new" : "reset";
    elements.emptySecondary.hidden = !isEmptyBoard;
  }

  function createTaskNode(task, today) {
    const node = elements.taskTemplate.content.firstElementChild.cloneNode(true);
    node.dataset.id = task.id;
    node.classList.toggle("task--completed", task.completed);
    if (animateTaskId === task.id) node.classList.add("task--enter");

    const checkbox = $(".task__checkbox", node);
    checkbox.checked = task.completed;
    checkbox.dataset.taskId = task.id;
    checkbox.setAttribute(
      "aria-label",
      task.completed
        ? `将任务标记为进行中：${task.title}`
        : `将任务标记为已完成：${task.title}`
    );

    fillTextWithHighlights($(".task__title", node), task.title);

    const notes = $(".task__notes", node);
    if (task.notes) {
      notes.hidden = false;
      fillTextWithHighlights(notes, task.notes);
    }

    const priorityChip = $(".priority-chip", node);
    priorityChip.classList.add(`priority-chip--${task.priority}`);
    $(".priority-chip__label", node).textContent = C.PRIORITY_LABELS[task.priority] || "普通";

    const subjectChip = $(".task__subject", node);
    if (task.subject) {
      subjectChip.hidden = false;
      fillTextWithHighlights($(".task__subject-text", node), task.subject);
    }

    const due = C.getDueMeta(task.dueDate, task.completed, today);
    const dueChip = $(".task__due", node);
    dueChip.dataset.state = due.state;
    $(".task__due-text", node).textContent = task.dueDate
      ? due.label
      : due.state === "none"
        ? "无日期"
        : due.relativeLabel;
    if (!task.dueDate) dueChip.classList.add("task__due--empty");

    if (task.completed) {
      $(".task__done", node).hidden = false;
    }

    const editButton = $('[data-action="edit"]', node);
    const deleteButton = $('[data-action="delete"]', node);
    editButton.setAttribute("aria-label", `编辑任务：${task.title}`);
    editButton.title = "编辑";
    deleteButton.setAttribute("aria-label", `删除任务：${task.title}`);
    deleteButton.title = "删除";

    return node;
  }

  function renderUpcoming(today) {
    const pending = state.tasks.filter((task) => !task.completed);
    const withDue = C.sortTasks(
      pending.filter((task) => task.dueDate),
      "due",
      { today }
    ).slice(0, 4);
    const fragment = document.createDocumentFragment();

    withDue.forEach((task) => {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "upcoming-item";
      button.dataset.editId = task.id;
      button.setAttribute("aria-label", `编辑任务：${task.title}`);

      const icon = document.createElement("span");
      icon.className = "upcoming-item__icon";
      icon.setAttribute("aria-hidden", "true");
      const iconSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      iconSvg.setAttribute("class", "icon");
      const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
      use.setAttribute("href", "#icon-calendar");
      iconSvg.appendChild(use);
      icon.appendChild(iconSvg);

      const main = document.createElement("span");
      main.className = "upcoming-item__main";
      const title = document.createElement("span");
      title.className = "upcoming-item__title";
      title.textContent = task.title;
      const due = document.createElement("span");
      due.className = "upcoming-item__date";
      const meta = C.getDueMeta(task.dueDate, false, today);
      due.dataset.state = meta.state;
      due.textContent = meta.label;
      main.append(title, due);

      const chevron = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      chevron.setAttribute("class", "icon upcoming-item__chevron");
      chevron.setAttribute("aria-hidden", "true");
      const chevronUse = document.createElementNS("http://www.w3.org/2000/svg", "use");
      chevronUse.setAttribute("href", "#icon-chevron-right");
      chevron.appendChild(chevronUse);

      button.append(icon, main, chevron);
      item.appendChild(button);
      fragment.appendChild(item);
    });

    elements.upcomingList.replaceChildren(fragment);
    elements.upcomingEmpty.hidden = withDue.length > 0;
    if (withDue.length === 0) {
      elements.upcomingEmpty.textContent =
        pending.length === 0
          ? "所有任务都完成了，休息一下。"
          : `还有 ${pending.length} 个任务没有设置截止日期。`;
    }
  }

  function renderDataActions(stats) {
    const completedCount = stats.completed;
    elements.clearCompleted.disabled = completedCount === 0;
    elements.clearCompletedLabel.textContent =
      completedCount > 0 ? `清除已完成（${completedCount}）` : "清除已完成";
    if (elements.dataDialogDesc) {
      elements.dataDialogDesc.textContent =
        state.tasks.length === 0
          ? "当前浏览器中还没有任务。管理外观、备份与本地数据。"
          : `当前浏览器中有 ${state.tasks.length} 项任务。管理外观、备份与本地数据。`;
    }
  }

  function renderDocumentTitle(stats) {
    document.title = stats.pending > 0 ? `(${stats.pending}) 课间 · 学习任务看板` : "课间 · 学习任务看板";
    updateAppBadge(stats.pending);
  }

  function updateAppBadge(pending) {
    if (lastBadgeCount === pending) return;
    lastBadgeCount = pending;
    try {
      if (pending > 0) {
        const result = navigator.setAppBadge?.(pending);
        if (result && typeof result.catch === "function") result.catch(() => {});
      } else {
        const result = navigator.clearAppBadge?.();
        if (result && typeof result.catch === "function") result.catch(() => {});
      }
    } catch {
      /* Badging API 只在已安装的 PWA 或部分浏览器中生效，失败不影响页面。 */
    }
  }

  function syncControls() {
    elements.search.value = ui.query;
    elements.filterSubject.value = ui.subject;
    elements.filterPriority.value = ui.priority;
    elements.filterDue.value = ui.due;
    elements.sortBy.value = ui.sort;
    statusButtons.forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.status === ui.status));
    });
  }

  function hasActiveFilters() {
    return (
      ui.status !== "all" ||
      ui.query.trim() !== "" ||
      ui.subject !== "all" ||
      ui.priority !== "all" ||
      ui.due !== "all" ||
      ui.day !== ""
    );
  }

  function resetUiFilters() {
    ui.status = "all";
    ui.query = "";
    ui.subject = "all";
    ui.priority = "all";
    ui.due = "all";
    ui.day = "";
  }

  /* -------------------------------------------------------------------------
   * 任务操作
   * ---------------------------------------------------------------------- */

  function toggleTask(id, completed) {
    const task = state.tasks.find((item) => item.id === id);
    if (!task) return;
    const indexBefore = lastVisibleIds.indexOf(id);
    state.tasks = state.tasks.map((item) =>
      item.id === id ? C.setTaskCompleted(item, completed, { now: new Date() }) : item
    );
    persist();
    render();
    focusAfterTaskMutation(id, "checkbox", indexBefore);

    if (ui.status === "pending" && completed) {
      showToast("已标记完成，任务已从“进行中”列表中隐藏。", {
        actionLabel: "查看已完成",
        onAction: () => {
          ui.status = "completed";
          syncControls();
          render();
        },
      });
    } else if (ui.status === "completed" && !completed) {
      showToast("已恢复为进行中，任务已从“已完成”列表中隐藏。", {
        actionLabel: "查看进行中",
        onAction: () => {
          ui.status = "pending";
          syncControls();
          render();
        },
      });
    }
  }

  function deleteTask(id) {
    const index = state.tasks.findIndex((task) => task.id === id);
    if (index < 0) return;
    const removed = state.tasks[index];
    const indexBefore = lastVisibleIds.indexOf(id);
    state.tasks = state.tasks.filter((task) => task.id !== id);
    persist();
    render();
    focusAfterTaskMutation(id, "checkbox", indexBefore);

    showToast(`已删除「${truncate(removed.title, 24)}」`, {
      actionLabel: "撤销",
      duration: 9000,
      onAction: () => {
        if (state.tasks.some((task) => task.id === removed.id)) return;
        state.tasks.splice(Math.min(index, state.tasks.length), 0, removed);
        persist();
        render();
        showToast("任务已恢复。", { duration: 3000, tone: "success" });
        focusTaskControl(removed.id, ".task__checkbox");
      },
    });
  }

  function clearCompleted() {
    const removed = [];
    const remaining = [];
    state.tasks.forEach((task, index) => {
      if (task.completed) removed.push({ task, index });
      else remaining.push(task);
    });
    if (removed.length === 0) return;

    state.tasks = remaining;
    if (ui.status === "completed") {
      ui.status = "all";
      syncControls();
    }
    persist();
    render();
    closeDataDialog();
    showToast(`已清除 ${removed.length} 个已完成任务。`, {
      actionLabel: "撤销",
      duration: 10000,
      onAction: () => {
        removed
          .slice()
          .sort((a, b) => a.index - b.index)
          .forEach(({ task, index }) => {
            if (!state.tasks.some((item) => item.id === task.id)) {
              state.tasks.splice(Math.min(index, state.tasks.length), 0, task);
            }
          });
        persist();
        render();
        showToast("已完成任务已恢复。", { duration: 3000, tone: "success" });
      },
    });
  }

  async function clearAll() {
    if (state.tasks.length === 0) return;
    const snapshot = state.tasks.slice();
    const confirmed = await confirmAction({
      eyebrow: "DANGER ZONE",
      title: "清空所有任务？",
      description: `这会移除当前浏览器中的 ${snapshot.length} 项任务。操作完成后会保留一次撤销机会，但仍建议先导出备份。`,
      confirmLabel: "确认清空",
      tone: "danger",
    });
    if (!confirmed) return;

    state.tasks = [];
    resetUiFilters();
    syncControls();
    persist();
    render();
    closeDataDialog();
    showToast(`已清空 ${snapshot.length} 个任务。`, {
      actionLabel: "撤销",
      duration: 12000,
      onAction: () => {
        if (state.tasks.length > 0) {
          showToast("看板中已有新任务，无法恢复之前的快照。", { tone: "warning" });
          return;
        }
        state.tasks = snapshot;
        persist();
        render();
        showToast("所有任务已恢复。", { duration: 3000, tone: "success" });
      },
    });
  }

  function findTaskNode(id) {
    return lastVisibleIds.includes(id)
      ? Array.from(elements.taskList.children).find((node) => node.dataset.id === id) || null
      : null;
  }

  function focusTaskControl(id, selector) {
    const node = findTaskNode(id);
    if (!node) return false;
    const target = $(selector, node);
    if (!target) return false;
    target.focus();
    return true;
  }

  function focusAfterTaskMutation(id, selector, indexBefore) {
    if (focusTaskControl(id, selector)) return;
    const fallbackIndex = Math.min(Math.max(indexBefore, 0), lastVisibleIds.length - 1);
    const fallbackId = lastVisibleIds[fallbackIndex];
    if (fallbackId && focusTaskControl(fallbackId, ".task__checkbox")) return;
    if (!elements.emptyState.hidden) {
      elements.emptyPrimary.focus();
      return;
    }
    elements.search.focus();
  }

  /* -------------------------------------------------------------------------
   * 任务编辑器
   * ---------------------------------------------------------------------- */

  function openTaskDialog(taskId) {
    const task = taskId ? state.tasks.find((item) => item.id === taskId) : null;
    if (taskId && !task) return;

    editingId = task ? task.id : null;
    elements.taskForm.reset();
    clearFormErrors();
    elements.taskId.value = task ? task.id : "";
    elements.taskTitle.value = task ? task.title : "";
    elements.taskNotes.value = task ? task.notes || "" : "";
    elements.taskSubject.value = task ? task.subject || "" : "";
    elements.taskDue.value = task && task.dueDate ? task.dueDate : "";
    const priority = task ? task.priority : "medium";
    const priorityInput = $(`input[name="priority"][value="${priority}"]`, elements.taskForm);
    if (priorityInput) priorityInput.checked = true;

    elements.taskDialogEyebrow.textContent = task ? "EDIT TASK" : "NEW TASK";
    elements.taskDialogTitle.textContent = task ? "编辑任务" : "新建任务";
    elements.taskDialogDesc.textContent = task
      ? "调整任务信息，已有的完成进度会被保留。"
      : "写下一个清晰、可执行的小目标。";
    elements.taskSubmit.textContent = task ? "保存修改" : "添加任务";

    updateCharCounts();
    updateQuickDateButtons();
    if (!elements.taskDialog.open) elements.taskDialog.showModal();
    window.requestAnimationFrame(() => {
      if (!elements.taskDialog.open) return;
      elements.taskTitle.focus();
      if (task) elements.taskTitle.select();
    });
  }

  function onTaskDialogClosed() {
    editingId = null;
    elements.taskForm.reset();
    clearFormErrors();
    updateCharCounts();
    updateQuickDateButtons();
  }

  function handleTaskSubmit(event) {
    event.preventDefault();
    const priorityInput = $('input[name="priority"]:checked', elements.taskForm);
    const input = {
      title: elements.taskTitle.value,
      notes: elements.taskNotes.value,
      subject: elements.taskSubject.value,
      dueDate: elements.taskDue.value,
      priority: priorityInput ? priorityInput.value : "medium",
    };
    const existing = editingId ? state.tasks.find((task) => task.id === editingId) : null;
    const wasEdit = Boolean(existing);
    const now = new Date();
    const result = existing
      ? C.updateTask(existing, input, { now })
      : C.createTask(input, { now });

    if (!result.ok) {
      showFormErrors(result.errors);
      return;
    }

    if (!existing && state.tasks.length >= C.TASK_LIMIT) {
      showFormErrors({
        title: `任务数量已达上限（${C.TASK_LIMIT} 项）。请先删除一些任务，或导出备份后再整理。`,
      });
      return;
    }

    const saved = result.task;
    if (wasEdit) {
      state.tasks = state.tasks.map((task) => (task.id === saved.id ? saved : task));
    } else {
      state.tasks = [...state.tasks, saved];
      animateTaskId = saved.id;
      const today = C.localDateFromDate(now);
      if (
        C.getVisibleTasks([saved], {
          ...ui,
          today,
        }).length === 0
      ) {
        resetUiFilters();
        syncControls();
      }
    }

    const indexBefore = lastVisibleIds.indexOf(saved.id);
    editingId = null;
    elements.taskDialog.close();
    persist();
    render();
    focusAfterTaskMutation(saved.id, wasEdit ? '[data-action="edit"]' : ".task__checkbox", indexBefore);
    showToast(wasEdit ? "修改已保存。" : "任务已添加。", { tone: "success", duration: 3000 });
  }

  function showFormErrors(errors) {
    clearFormErrors();
    const order = ["title", "notes", "subject", "dueDate", "priority"];
    let firstFocus = null;

    order.forEach((field) => {
      const message = errors[field];
      if (!message) return;
      const errorElement = getFormErrorElement(field);
      if (errorElement) errorElement.textContent = message;

      if (field === "priority") {
        priorityRadios.forEach((radio) => radio.setAttribute("aria-invalid", "true"));
        if (!firstFocus) firstFocus = $("input[name='priority']:checked", elements.taskForm) || priorityRadios[0];
      } else {
        const input = getFormInput(field);
        if (input) {
          input.setAttribute("aria-invalid", "true");
          if (!firstFocus) firstFocus = input;
        }
      }
    });

    if (firstFocus) {
      firstFocus.focus();
      if (typeof firstFocus.select === "function" && firstFocus === elements.taskTitle) {
        firstFocus.select();
      }
    }
  }

  function getFormInput(field) {
    if (field === "title") return elements.taskTitle;
    if (field === "notes") return elements.taskNotes;
    if (field === "subject") return elements.taskSubject;
    if (field === "dueDate") return elements.taskDue;
    return null;
  }

  function getFormErrorElement(field) {
    if (field === "title") return elements.taskTitleError;
    if (field === "notes") return elements.taskNotesError;
    if (field === "subject") return elements.taskSubjectError;
    if (field === "dueDate") return elements.taskDueError;
    if (field === "priority") return elements.taskPriorityError;
    return null;
  }

  function clearFormError(field) {
    const errorElement = getFormErrorElement(field);
    if (errorElement) errorElement.textContent = "";
    if (field === "priority") {
      priorityRadios.forEach((radio) => radio.removeAttribute("aria-invalid"));
    } else {
      const input = getFormInput(field);
      if (input) input.removeAttribute("aria-invalid");
    }
  }

  function clearFormErrors() {
    ["title", "notes", "subject", "dueDate", "priority"].forEach(clearFormError);
  }

  function updateCharCounts() {
    const titleLength = Array.from(elements.taskTitle.value).length;
    const notesLength = Array.from(elements.taskNotes.value).length;
    elements.taskTitleCount.textContent = `${titleLength} / ${C.TITLE_MAX}`;
    elements.taskNotesCount.textContent = `${notesLength} / ${C.NOTES_MAX}`;
  }

  function updateQuickDateButtons() {
    const today = C.localDateFromDate(new Date());
    quickDateButtons.forEach((button) => {
      if (button.dataset.dateClear === "true") {
        button.setAttribute("aria-pressed", String(elements.taskDue.value === ""));
      } else {
        const expected = C.addDaysISO(today, Number(button.dataset.dateOffset));
        button.setAttribute("aria-pressed", String(elements.taskDue.value === expected));
      }
    });
  }

  /* -------------------------------------------------------------------------
   * 数据工具
   * ---------------------------------------------------------------------- */

  function openDataDialog() {
    setImportStatus("");
    applyTheme();
    if (!elements.dataDialog.open) elements.dataDialog.showModal();
  }

  function closeDataDialog() {
    if (elements.dataDialog.open) elements.dataDialog.close();
  }

  function exportData() {
    const payload = C.buildExport(
      { tasks: state.tasks, preferences: state.preferences },
      { now: new Date() }
    );
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `study-board-backup-${C.localDateFromDate(new Date())}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    closeDataDialog();
    showToast(
      state.tasks.length > 0
        ? `已导出 ${state.tasks.length} 项任务的备份。`
        : "已导出空备份。",
      { tone: "success", duration: 4000 }
    );
  }

  async function handleImportFile(event) {
    const file = event.target.files && event.target.files[0];
    event.target.value = "";
    if (!file) return;

    if (file.size > MAX_IMPORT_BYTES) {
      setImportStatus("文件过大，请选择小于 2 MB 的 JSON 备份。", "danger");
      return;
    }

    let text;
    try {
      setImportStatus("正在读取备份文件…", "info");
      text = await file.text();
    } catch {
      setImportStatus("无法读取这个文件，请检查文件权限后重试。", "danger");
      return;
    }

    const parsed = C.parseImport(text, { now: new Date() });
    if (!parsed.ok) {
      setImportStatus(parsed.error || "导入失败，请检查文件内容。", "danger");
      return;
    }

    setImportStatus("", "info");
    const droppedText =
      parsed.dropped > 0 ? ` 已跳过 ${parsed.dropped} 条无效记录。` : "";
    const confirmed = await confirmAction({
      eyebrow: "IMPORT BACKUP",
      title: "导入备份并替换当前任务？",
      description: `“${file.name}”中有 ${parsed.tasks.length} 个有效任务。当前看板有 ${state.tasks.length} 个任务，导入后会全部替换。${droppedText}`,
      confirmLabel: "导入并替换",
      tone: "primary",
    });
    if (!confirmed) {
      setImportStatus("已取消导入。", "info");
      return;
    }

    state.tasks = parsed.tasks;
    resetUiFilters();
    syncControls();
    persist();
    render();
    closeDataDialog();
    showToast(
      `已导入 ${parsed.tasks.length} 项任务${parsed.dropped > 0 ? `，跳过 ${parsed.dropped} 条无效记录` : ""}。`,
      { tone: parsed.dropped > 0 ? "warning" : "success", duration: 5500 }
    );
  }

  function setImportStatus(message, tone) {
    elements.importStatus.hidden = !message;
    elements.importStatus.textContent = message || "";
    if (message) elements.importStatus.dataset.tone = tone || "info";
  }

  /* -------------------------------------------------------------------------
   * 确认对话框
   * ---------------------------------------------------------------------- */

  function confirmAction(options) {
    const settings = options || {};
    if (elements.confirmDialog.open) return Promise.resolve(false);
    elements.confirmEyebrow.textContent = settings.eyebrow || "PLEASE CONFIRM";
    elements.confirmTitle.textContent = settings.title || "确认操作";
    elements.confirmDescription.textContent = settings.description || "";
    elements.confirmSubmit.textContent = settings.confirmLabel || "确认";
    elements.confirmSubmit.classList.toggle("button--danger", settings.tone === "danger");
    elements.confirmSubmit.classList.toggle("button--primary", settings.tone !== "danger");
    elements.confirmDialog.returnValue = "";

    return new Promise((resolve) => {
      confirmResolver = resolve;
      elements.confirmDialog.showModal();
    });
  }

  function resolveConfirm() {
    const confirmed = elements.confirmDialog.returnValue === "confirm";
    const resolver = confirmResolver;
    confirmResolver = null;
    if (resolver) resolver(confirmed);
  }

  /* -------------------------------------------------------------------------
   * 提示与通知
   * ---------------------------------------------------------------------- */

  function showNotice(message, options) {
    const settings = options || {};
    currentNoticeKind = settings.kind || "info";
    elements.appNotice.hidden = false;
    elements.appNotice.dataset.tone = settings.tone || "info";
    elements.appNoticeText.textContent = message;
    elements.noticeClose.hidden = settings.dismissible === false;
    elements.appNotice.setAttribute("role", settings.tone === "danger" ? "alert" : "status");
  }

  function hideNotice() {
    elements.appNotice.hidden = true;
    currentNoticeKind = "";
  }

  function showToast(message, options) {
    const settings = options || {};
    const toast = document.createElement("div");
    toast.className = "toast";
    toast.dataset.tone = settings.tone || "default";
    toast.setAttribute("role", settings.tone === "error" || settings.tone === "warning" ? "alert" : "status");

    const text = document.createElement("p");
    text.className = "toast__text";
    text.textContent = message;
    toast.appendChild(text);

    const duration = Number.isFinite(settings.duration) ? settings.duration : 6000;
    let timer = null;
    let startedAt = 0;
    let remaining = duration;
    let dismissed = false;

    function dismiss() {
      if (dismissed) return;
      dismissed = true;
      if (timer) {
        window.clearTimeout(timer);
        timer = null;
      }
      toast.classList.add("toast--leaving");
      window.setTimeout(() => toast.remove(), 180);
    }

    function startTimer() {
      if (remaining <= 0 || dismissed) return;
      startedAt = Date.now();
      timer = window.setTimeout(dismiss, remaining);
    }

    function pauseTimer() {
      if (!timer) return;
      window.clearTimeout(timer);
      timer = null;
      remaining -= Date.now() - startedAt;
    }

    if (settings.actionLabel && typeof settings.onAction === "function") {
      const action = document.createElement("button");
      action.className = "toast__action";
      action.type = "button";
      action.textContent = settings.actionLabel;
      action.addEventListener("click", () => {
        dismiss();
        settings.onAction();
      });
      toast.appendChild(action);
    }

    const close = document.createElement("button");
    close.className = "toast__close";
    close.type = "button";
    close.setAttribute("aria-label", "关闭通知");
    const closeIcon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    closeIcon.setAttribute("class", "icon");
    closeIcon.setAttribute("aria-hidden", "true");
    const closeUse = document.createElementNS("http://www.w3.org/2000/svg", "use");
    closeUse.setAttribute("href", "#icon-x");
    closeIcon.appendChild(closeUse);
    close.appendChild(closeIcon);
    close.addEventListener("click", dismiss);
    toast.appendChild(close);

    toast.addEventListener("mouseenter", pauseTimer);
    toast.addEventListener("mouseleave", startTimer);
    toast.addEventListener("focusin", pauseTimer);
    toast.addEventListener("focusout", () => {
      if (!toast.contains(document.activeElement)) startTimer();
    });

    while (elements.toastRegion.children.length >= 3) {
      elements.toastRegion.firstElementChild.remove();
    }
    elements.toastRegion.appendChild(toast);
    if (duration > 0) startTimer();
  }

  /* -------------------------------------------------------------------------
   * 键盘、服务与日期刷新
   * ---------------------------------------------------------------------- */

  function isTypingTarget(target) {
    if (!(target instanceof HTMLElement)) return false;
    return (
      target.matches("input, textarea, select") ||
      target.isContentEditable ||
      target.getAttribute("role") === "textbox"
    );
  }

  function handleGlobalShortcut(event) {
    const anyDialogOpen = Boolean(document.querySelector("dialog[open]"));
    const modifier = event.ctrlKey || event.metaKey || event.altKey;

    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      if (anyDialogOpen) return;
      event.preventDefault();
      elements.search.focus();
      elements.search.select();
      return;
    }

    if (anyDialogOpen || modifier) return;
    if (event.key === "/" && !isTypingTarget(event.target)) {
      event.preventDefault();
      elements.search.focus();
      elements.search.select();
      return;
    }
    if (event.key.toLowerCase() === "n" && !isTypingTarget(event.target)) {
      event.preventDefault();
      openTaskDialog();
    }
  }

  function scrollToBoard() {
    const board = $(".board");
    if (!board) return;
    const behavior = reducedMotion.matches ? "auto" : "smooth";
    try {
      board.scrollIntoView({ behavior, block: "start" });
    } catch {
      board.scrollIntoView();
    }
  }

  function scheduleMidnightRefresh() {
    window.clearTimeout(refreshTimer);
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 2, 0);
    refreshTimer = window.setTimeout(() => {
      render();
      scheduleMidnightRefresh();
    }, Math.max(1000, next.getTime() - now.getTime()));
  }

  function registerServiceWorker() {
    if (elements.root.dataset.standalone === "true") return;
    if (!("serviceWorker" in navigator)) return;
    if (window.location.protocol !== "http:" && window.location.protocol !== "https:") return;

    const hadController = Boolean(navigator.serviceWorker.controller);
    let prompted = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController || prompted) return;
      prompted = true;
      showToast("新版本已准备就绪。", {
        actionLabel: "刷新",
        duration: 15000,
        onAction: () => window.location.reload(),
      });
    });

    navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).catch((error) => {
      console.warn("Service worker 注册失败：", error);
    });
  }

  function truncate(value, max) {
    const chars = Array.from(String(value));
    return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : String(value);
  }

  init();
})();
