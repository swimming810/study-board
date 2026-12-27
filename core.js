/*
 * 课间 · 学习任务看板 — 核心逻辑
 * -----------------------------------------------------------------------------
 * 这一层完全不依赖 DOM 或 localStorage，因此可以在浏览器和 Node.js 中直接运行，
 * 也可以被单元测试覆盖。浏览器中暴露为 window.StudyBoardCore，Node 中通过
 * require("./js/core.js") 使用。
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.StudyBoardCore = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const APP_ID = "study-board";
  const SCHEMA_VERSION = 3;
  const STORAGE_KEY = "study-board-v3";
  const LEGACY_STORAGE_KEY = "study-board-v2";
  const LEGACY_V1_STORAGE_KEY = "study-board-v1";

  const TITLE_MAX = 120;
  const NOTES_MAX = 500;
  const SUBJECT_MAX = 24;
  const TASK_LIMIT = 2000;

  const PRIORITY_VALUES = Object.freeze(["high", "medium", "low"]);
  const PRIORITY_LABELS = Object.freeze({
    high: "重要",
    medium: "普通",
    low: "稍后",
  });
  const PRIORITY_RANK = Object.freeze({ high: 0, medium: 1, low: 2 });
  const THEME_VALUES = Object.freeze(["system", "light", "dark"]);
  const DEFAULT_THEME = "system";

  const DAY_MS = 86400000;

  /* -------------------------------------------------------------------------
   * 基础工具
   * ---------------------------------------------------------------------- */

  function isObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  function toDate(value) {
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? new Date() : date;
  }

  function toIsoString(value) {
    return toDate(value).toISOString();
  }

  function codePointLength(value) {
    return Array.from(value).length;
  }

  function clipText(value, max) {
    const chars = Array.from(value);
    return chars.length > max ? chars.slice(0, max).join("") : value;
  }

  function normalizeTitle(value) {
    if (typeof value !== "string") return "";
    return value.replace(/\s+/g, " ").trim();
  }

  function normalizeNotes(value) {
    if (typeof value !== "string") return "";
    return value.replace(/\r\n?/g, "\n").trim();
  }

  /* -------------------------------------------------------------------------
   * 日期（全部使用本地“日历日期”字符串 YYYY-MM-DD，避免 UTC 偏移问题）
   * ---------------------------------------------------------------------- */

  function isValidIsoDate(value) {
    if (typeof value !== "string") return false;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) return false;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return false;
    const date = new Date(0);
    date.setUTCHours(0, 0, 0, 0);
    date.setUTCFullYear(year, month - 1, day);
    return (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    );
  }

  function localDateFromDate(value) {
    const date = toDate(value || new Date());
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function dayNumber(isoDate) {
    const [year, month, day] = isoDate.split("-").map(Number);
    const date = new Date(0);
    date.setUTCHours(0, 0, 0, 0);
    date.setUTCFullYear(year, month - 1, day);
    return Math.round(date.getTime() / DAY_MS);
  }

  function addDaysISO(isoDate, amount) {
    if (!isValidIsoDate(isoDate)) return "";
    const date = new Date(0);
    date.setUTCHours(0, 0, 0, 0);
    date.setUTCFullYear(
      Number(isoDate.slice(0, 4)),
      Number(isoDate.slice(5, 7)) - 1,
      Number(isoDate.slice(8, 10))
    );
    date.setUTCDate(date.getUTCDate() + Number(amount || 0));
    const year = String(date.getUTCFullYear()).padStart(4, "0");
    const month = String(date.getUTCMonth() + 1).padStart(2, "0");
    const day = String(date.getUTCDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function getWeekDates(isoDate) {
    if (!isValidIsoDate(isoDate)) return [];
    const weekday = new Date(dayNumber(isoDate) * DAY_MS).getUTCDay();
    const offsetToMonday = weekday === 0 ? -6 : 1 - weekday;
    const monday = addDaysISO(isoDate, offsetToMonday);
    return Array.from({ length: 7 }, (_, index) => addDaysISO(monday, index));
  }

  function formatDateCN(isoDate, referenceIsoDate) {
    if (!isValidIsoDate(isoDate)) return "";
    const year = Number(isoDate.slice(0, 4));
    const month = Number(isoDate.slice(5, 7));
    const day = Number(isoDate.slice(8, 10));
    const includeYear = !isValidIsoDate(referenceIsoDate) || referenceIsoDate.slice(0, 4) !== isoDate.slice(0, 4);
    return `${includeYear ? `${year}年` : ""}${month}月${day}日`;
  }

  /**
   * 返回截止日期的展示信息。
   * @param {string|null|undefined} dueDate
   * @param {boolean} completed
   * @param {string} today
   */
  function getDueMeta(dueDate, completed, today) {
    const reference = isValidIsoDate(today) ? today : localDateFromDate();
    if (!dueDate) {
      return {
        state: "none",
        dateLabel: "",
        relativeLabel: "无日期",
        label: "未设置截止日期",
        tone: "neutral",
        overdueDays: 0,
      };
    }

    const dateLabel = formatDateCN(dueDate, reference);
    if (completed) {
      return {
        state: "completed",
        dateLabel,
        relativeLabel: "已完成",
        label: dateLabel,
        tone: "muted",
        overdueDays: 0,
      };
    }

    const diff = dayNumber(reference) - dayNumber(dueDate);
    if (diff > 0) {
      return {
        state: "overdue",
        dateLabel,
        relativeLabel: `已逾期 ${diff} 天`,
        label: `${dateLabel} · 已逾期 ${diff} 天`,
        tone: "danger",
        overdueDays: diff,
      };
    }
    if (diff === 0) {
      return {
        state: "today",
        dateLabel,
        relativeLabel: "今天截止",
        label: `${dateLabel} · 今天截止`,
        tone: "warning",
        overdueDays: 0,
      };
    }
    if (diff === -1) {
      return {
        state: "tomorrow",
        dateLabel,
        relativeLabel: "明天截止",
        label: `${dateLabel} · 明天截止`,
        tone: "soon",
        overdueDays: 0,
      };
    }
    if (diff >= -7) {
      const days = Math.abs(diff);
      return {
        state: "upcoming",
        dateLabel,
        relativeLabel: `${days} 天后`,
        label: `${dateLabel} · ${days} 天后`,
        tone: "neutral",
        overdueDays: 0,
      };
    }
    return {
      state: "future",
      dateLabel,
      relativeLabel: "",
      label: dateLabel,
      tone: "neutral",
      overdueDays: 0,
    };
  }

  /* -------------------------------------------------------------------------
   * 任务校验与变换
   * ---------------------------------------------------------------------- */

  function validateTaskInput(input) {
    const source = isObject(input) ? input : {};
    const title = normalizeTitle(source.title);
    const notes = normalizeNotes(source.notes);
    const subject = normalizeTitle(source.subject);
    const rawDueDate = source.dueDate;
    const dueDate = rawDueDate === undefined || rawDueDate === null || rawDueDate === "" ? null : String(rawDueDate);
    const priority = typeof source.priority === "string" ? source.priority : "medium";

    const errors = {};
    if (!title) {
      errors.title = "请填写任务名称。";
    } else if (codePointLength(title) > TITLE_MAX) {
      errors.title = `任务名称不能超过 ${TITLE_MAX} 个字符。`;
    }
    if (codePointLength(notes) > NOTES_MAX) {
      errors.notes = `备注不能超过 ${NOTES_MAX} 个字符。`;
    }
    if (codePointLength(subject) > SUBJECT_MAX) {
      errors.subject = `科目 / 分类不能超过 ${SUBJECT_MAX} 个字符。`;
    }
    if (dueDate !== null && !isValidIsoDate(dueDate)) {
      errors.dueDate = "请选择有效的截止日期。";
    }
    if (!PRIORITY_VALUES.includes(priority)) {
      errors.priority = "请选择有效的优先级。";
    }

    return {
      ok: Object.keys(errors).length === 0,
      errors,
      value: {
        title,
        notes,
        subject,
        dueDate,
        priority,
      },
    };
  }

  function makeId() {
    try {
      if (root.crypto && typeof root.crypto.randomUUID === "function") {
        return root.crypto.randomUUID();
      }
    } catch {
      /* 某些受限环境会禁止访问 crypto，此时使用下面的降级方案。 */
    }
    return `task-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function createTask(input, options) {
    const settings = isObject(options) ? options : {};
    const validation = validateTaskInput(input);
    if (!validation.ok) {
      return { ok: false, task: null, errors: validation.errors };
    }

    const nowIso = toIsoString(settings.now || new Date());
    const suppliedId = typeof settings.id === "string" && settings.id.trim() ? settings.id.trim() : "";
    const id = clipText(
      suppliedId || (typeof settings.generateId === "function" ? settings.generateId() : makeId()),
      160
    );

    return {
      ok: true,
      errors: {},
      task: {
        id: id || makeId(),
        title: validation.value.title,
        notes: validation.value.notes,
        subject: validation.value.subject,
        dueDate: validation.value.dueDate,
        priority: validation.value.priority,
        completed: false,
        createdAt: nowIso,
        updatedAt: nowIso,
        completedAt: null,
      },
    };
  }

  function updateTask(existing, input, options) {
    const settings = isObject(options) ? options : {};
    const validation = validateTaskInput(input);
    if (!validation.ok) {
      return { ok: false, task: null, errors: validation.errors };
    }
    const base = isObject(existing) ? existing : {};
    const nowIso = toIsoString(settings.now || new Date());
    const completed = base.completed === true;
    const completedAt =
      completed && typeof base.completedAt === "string" && isValidTimestamp(base.completedAt)
        ? base.completedAt
        : completed
          ? nowIso
          : null;

    return {
      ok: true,
      errors: {},
      task: {
        id: typeof base.id === "string" && base.id ? base.id : makeId(),
        title: validation.value.title,
        notes: validation.value.notes,
        subject: validation.value.subject,
        dueDate: validation.value.dueDate,
        priority: validation.value.priority,
        completed,
        createdAt: isValidTimestamp(base.createdAt) ? base.createdAt : nowIso,
        updatedAt: nowIso,
        completedAt,
      },
    };
  }

  function setTaskCompleted(task, completed, options) {
    if (!isObject(task)) return task;
    const settings = isObject(options) ? options : {};
    const nowIso = toIsoString(settings.now || new Date());
    const nextCompleted = completed === true;
    return {
      ...task,
      completed: nextCompleted,
      completedAt: nextCompleted ? (task.completed === true && isValidTimestamp(task.completedAt) ? task.completedAt : nowIso) : null,
      updatedAt: nowIso,
    };
  }

  /* -------------------------------------------------------------------------
   * 存储与导入
   * ---------------------------------------------------------------------- */

  function isValidTimestamp(value) {
    return typeof value === "string" && value.trim() !== "" && !Number.isNaN(Date.parse(value));
  }

  function normalizeStoredTask(raw, options) {
    const settings = isObject(options) ? options : {};
    const mode = settings.mode === "import" ? "import" : "storage";
    const nowIso = toIsoString(settings.now || new Date());
    if (!isObject(raw)) return null;

    const title = normalizeTitle(raw.title);
    if (!title) return null;

    const notes = clipText(normalizeNotes(raw.notes), NOTES_MAX);
    const subject = clipText(normalizeTitle(raw.subject), SUBJECT_MAX);
    const legacyDue = raw.dueDate === undefined || raw.dueDate === null || raw.dueDate === "";
    const rawDue = legacyDue ? raw.due : raw.dueDate;
    let dueDate = null;
    if (rawDue !== undefined && rawDue !== null && rawDue !== "") {
      const candidate = String(rawDue);
      if (!isValidIsoDate(candidate)) {
        if (mode === "import") return null;
      } else {
        dueDate = candidate;
      }
    }

    let priority = raw.priority === undefined || raw.priority === null ? "medium" : raw.priority;
    if (!PRIORITY_VALUES.includes(priority)) {
      if (mode === "import") return null;
      priority = "medium";
    }

    if (mode === "import" && raw.completed !== undefined && typeof raw.completed !== "boolean") {
      return null;
    }

    const completed = raw.completed === true;
    const idSource = typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : "";
    const id = clipText(
      idSource || (typeof settings.generateId === "function" ? settings.generateId() : makeId()),
      160
    );
    const createdAt = isValidTimestamp(raw.createdAt) ? raw.createdAt : nowIso;
    const updatedAt = isValidTimestamp(raw.updatedAt) ? raw.updatedAt : createdAt;
    const completedAt = completed
      ? isValidTimestamp(raw.completedAt)
        ? raw.completedAt
        : updatedAt
      : null;

    return {
      id: id || makeId(),
      title: clipText(title, TITLE_MAX),
      notes,
      subject,
      dueDate,
      priority,
      completed,
      createdAt,
      updatedAt,
      completedAt,
    };
  }

  function normalizePreferences(raw) {
    const theme =
      isObject(raw) && THEME_VALUES.includes(raw.theme) ? raw.theme : DEFAULT_THEME;
    return { theme };
  }

  function normalizeState(raw, options) {
    const settings = isObject(options) ? options : {};
    const now = settings.now || new Date();
    const nowIso = toIsoString(now);
    const list = Array.isArray(raw) ? raw : isObject(raw) && Array.isArray(raw.tasks) ? raw.tasks : [];
    const tasks = [];
    const seenIds = new Set();
    let dropped = 0;

    list.slice(0, TASK_LIMIT).forEach((rawTask) => {
      const normalized = normalizeStoredTask(rawTask, {
        now,
        mode: settings.mode,
        generateId: settings.generateId,
      });
      if (!normalized) {
        dropped += 1;
        return;
      }
      if (seenIds.has(normalized.id)) {
        normalized.id = makeId();
      }
      seenIds.add(normalized.id);
      tasks.push(normalized);
    });

    return {
      state: {
        schemaVersion: SCHEMA_VERSION,
        tasks,
        preferences: normalizePreferences(isObject(raw) ? raw.preferences : null),
      },
      dropped,
      truncated: list.length > TASK_LIMIT,
      nowIso,
    };
  }

  function emptyState() {
    return {
      schemaVersion: SCHEMA_VERSION,
      tasks: [],
      preferences: { theme: DEFAULT_THEME },
    };
  }

  /**
   * 解析本地存储。优先读取 v3 状态，失败时回退到 v2 对象或 v1 数组。
   * 返回结构与 UI 需要的提示信息一起返回，方便展示迁移/修复提示。
   */
  function parseStoredState(raw, legacyRaw, options) {
    const settings = isObject(options) ? options : {};
    const now = settings.now || new Date();
    const nowIso = toIsoString(now);

    if (raw !== null && raw !== undefined && raw !== "") {
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        return {
          state: emptyState(),
          source: "invalid",
          corrupted: true,
          migrated: false,
          repaired: false,
          dropped: 0,
          warning: "本地记录无法解析，已保留原始数据并启动一个空看板。",
        };
      }

      if (parsed === null) {
        return {
          state: emptyState(),
          source: "empty",
          corrupted: false,
          migrated: false,
          repaired: false,
          dropped: 0,
          warning: null,
        };
      }

      const isArray = Array.isArray(parsed);
      const looksLikeState = isObject(parsed) && Array.isArray(parsed.tasks);
      if (!isArray && !looksLikeState) {
        return {
          state: emptyState(),
          source: "invalid",
          corrupted: true,
          migrated: false,
          repaired: false,
          dropped: 0,
          warning: "本地记录结构不完整，已保留原始数据并启动一个空看板。",
        };
      }

      const normalized = normalizeState(parsed, { now, generateId: settings.generateId });
      const newerVersion =
        isObject(parsed) && Number(parsed.schemaVersion) > SCHEMA_VERSION;
      const olderVersion =
        isObject(parsed) &&
        typeof parsed.schemaVersion === "number" &&
        parsed.schemaVersion < SCHEMA_VERSION;
      return {
        state: normalized.state,
        source: isArray ? "legacy" : "current",
        corrupted: false,
        migrated: isArray || olderVersion,
        repaired: normalized.dropped > 0 || normalized.truncated,
        dropped: normalized.dropped,
        warning: newerVersion
          ? "这份数据由更新版本的课间创建，部分内容可能无法显示。"
          : normalized.dropped > 0
            ? `已跳过 ${normalized.dropped} 条无效记录。`
            : normalized.truncated
              ? `任务数量超过上限，仅保留前 ${TASK_LIMIT} 项。`
              : null,
      };
    }

    if (legacyRaw !== null && legacyRaw !== undefined && legacyRaw !== "") {
      let parsed;
      try {
        parsed = JSON.parse(legacyRaw);
      } catch {
        return {
          state: emptyState(),
          source: "invalid",
          corrupted: true,
          migrated: false,
          repaired: false,
          dropped: 0,
          warning: "旧版本的任务记录无法解析，已保留原始数据并启动一个空看板。",
        };
      }
      if (!Array.isArray(parsed) && !isObject(parsed)) {
        return {
          state: emptyState(),
          source: "invalid",
          corrupted: true,
          migrated: false,
          repaired: false,
          dropped: 0,
          warning: "旧版本的任务记录结构不完整，已保留原始数据并启动一个空看板。",
        };
      }
      const normalized = normalizeState(parsed, { now, generateId: settings.generateId });
      return {
        state: normalized.state,
        source: "legacy",
        corrupted: false,
        migrated: true,
        repaired: normalized.dropped > 0 || normalized.truncated,
        dropped: normalized.dropped,
        warning:
          normalized.dropped > 0
            ? `已跳过 ${normalized.dropped} 条无效的旧记录。`
            : normalized.truncated
              ? `任务数量超过上限，仅保留前 ${TASK_LIMIT} 项。`
              : null,
      };
    }

    return {
      state: emptyState(),
      source: "empty",
      corrupted: false,
      migrated: false,
      repaired: false,
      dropped: 0,
      warning: null,
    };
  }

  function serializeState(state) {
    const source = isObject(state) ? state : {};
    return JSON.stringify({
      schemaVersion: SCHEMA_VERSION,
      tasks: Array.isArray(source.tasks) ? source.tasks : [],
      preferences: normalizePreferences(source.preferences),
    });
  }

  function buildExport(state, options) {
    const settings = isObject(options) ? options : {};
    const source = isObject(state) ? state : {};
    const nowIso = toIsoString(settings.now || new Date());
    const tasks = (Array.isArray(source.tasks) ? source.tasks : []).map((task) => ({
      id: task.id,
      title: task.title,
      notes: task.notes,
      subject: task.subject || "",
      dueDate: task.dueDate,
      priority: task.priority,
      completed: task.completed,
      createdAt: task.createdAt,
      updatedAt: task.updatedAt,
      completedAt: task.completedAt,
    }));
    return {
      app: APP_ID,
      schemaVersion: SCHEMA_VERSION,
      exportedAt: nowIso,
      tasks,
    };
  }

  function parseImport(text, options) {
    const settings = isObject(options) ? options : {};
    if (typeof text !== "string" || !text.trim()) {
      return { ok: false, tasks: [], dropped: 0, total: 0, error: "文件是空的，无法导入。" };
    }

    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      return { ok: false, tasks: [], dropped: 0, total: 0, error: "文件不是有效的 JSON。" };
    }

    let list = null;
    if (Array.isArray(parsed)) {
      list = parsed;
    } else if (isObject(parsed) && Array.isArray(parsed.tasks)) {
      list = parsed.tasks;
    }
    if (!list) {
      return {
        ok: false,
        tasks: [],
        dropped: 0,
        total: 0,
        error: "没有找到任务列表，请选择由课间导出的备份文件。",
      };
    }
    if (list.length === 0) {
      return { ok: false, tasks: [], dropped: 0, total: 0, error: "备份文件中没有任务。" };
    }
    if (list.length > TASK_LIMIT) {
      return {
        ok: false,
        tasks: [],
        dropped: 0,
        total: list.length,
        error: `备份包含 ${list.length} 个任务，超过了 ${TASK_LIMIT} 个的上限。`,
      };
    }

    const tasks = [];
    const seenIds = new Set();
    let dropped = 0;
    list.forEach((rawTask) => {
      const normalized = normalizeStoredTask(rawTask, {
        now: settings.now || new Date(),
        mode: "import",
        generateId: settings.generateId,
      });
      if (!normalized) {
        dropped += 1;
        return;
      }
      if (seenIds.has(normalized.id)) {
        normalized.id = makeId();
      }
      seenIds.add(normalized.id);
      tasks.push(normalized);
    });

    if (tasks.length === 0) {
      return {
        ok: false,
        tasks: [],
        dropped,
        total: list.length,
        error: "没有找到可以导入的有效任务。",
      };
    }

    return {
      ok: true,
      tasks,
      dropped,
      total: list.length,
      error: null,
    };
  }

  /* -------------------------------------------------------------------------
   * 统计、筛选与排序
   * ---------------------------------------------------------------------- */

  function getStats(tasks, today) {
    const list = Array.isArray(tasks) ? tasks : [];
    const reference = isValidIsoDate(today) ? today : localDateFromDate();
    const stats = {
      total: list.length,
      pending: 0,
      completed: 0,
      overdue: 0,
      dueToday: 0,
      next7: 0,
      noDate: 0,
      rate: 0,
    };

    list.forEach((task) => {
      if (task.completed === true) {
        stats.completed += 1;
        return;
      }
      stats.pending += 1;
      if (!task.dueDate) {
        stats.noDate += 1;
        return;
      }
      const diff = dayNumber(reference) - dayNumber(task.dueDate);
      if (diff > 0) stats.overdue += 1;
      else if (diff === 0) stats.dueToday += 1;
      else if (diff >= -7) stats.next7 += 1;
    });

    stats.rate = stats.total ? Math.round((stats.completed / stats.total) * 100) : 0;
    return stats;
  }

  function matchesDueFilter(task, dueFilter, today) {
    if (dueFilter === "all") return true;
    if (dueFilter === "none") return !task.dueDate;
    if (task.completed || !task.dueDate) return false;
    const diff = dayNumber(today) - dayNumber(task.dueDate);
    if (dueFilter === "overdue") return diff > 0;
    if (dueFilter === "today") return diff === 0;
    if (dueFilter === "next7") return diff >= -7 && diff <= -1;
    return true;
  }

  function filterTasks(tasks, criteria) {
    const options = isObject(criteria) ? criteria : {};
    const list = Array.isArray(tasks) ? tasks : [];
    const today = isValidIsoDate(options.today) ? options.today : localDateFromDate();
    const status = ["all", "pending", "completed"].includes(options.status) ? options.status : "all";
    const priority = ["all", ...PRIORITY_VALUES].includes(options.priority) ? options.priority : "all";
    const due = ["all", "overdue", "today", "next7", "none"].includes(options.due) ? options.due : "all";
    const subject = typeof options.subject === "string" ? options.subject.trim() : "all";
    const day = isValidIsoDate(options.day) ? options.day : "";
    const query = typeof options.query === "string" ? options.query.trim().toLocaleLowerCase() : "";

    return list.filter((task) => {
      if (status === "pending" && task.completed === true) return false;
      if (status === "completed" && task.completed !== true) return false;
      if (priority !== "all" && task.priority !== priority) return false;
      if (subject !== "all" && (task.subject || "") !== subject) return false;
      if (day && task.dueDate !== day) return false;
      if (!matchesDueFilter(task, due, today)) return false;
      if (query) {
        const haystack =
          `${task.title} ${task.notes || ""} ${task.subject || ""} ${PRIORITY_LABELS[task.priority] || ""}`.toLocaleLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }

  function compareDue(a, b) {
    if (!a.dueDate && !b.dueDate) return 0;
    if (!a.dueDate) return 1;
    if (!b.dueDate) return -1;
    return a.dueDate.localeCompare(b.dueDate);
  }

  function sortTasks(tasks, sortBy, options) {
    const list = Array.isArray(tasks) ? tasks : [];
    const mode = ["due", "priority", "created"].includes(sortBy) ? sortBy : "due";
    void options;

    return list.slice().sort((a, b) => {
      const completionDiff = Number(a.completed === true) - Number(b.completed === true);
      if (completionDiff !== 0) return completionDiff;

      if (mode === "priority") {
        const priorityDiff = (PRIORITY_RANK[a.priority] ?? 3) - (PRIORITY_RANK[b.priority] ?? 3);
        if (priorityDiff !== 0) return priorityDiff;
        const dueDiff = compareDue(a, b);
        if (dueDiff !== 0) return dueDiff;
      } else if (mode === "created") {
        const createdDiff = String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
        if (createdDiff !== 0) return createdDiff;
        const dueDiff = compareDue(a, b);
        if (dueDiff !== 0) return dueDiff;
      } else {
        const dueDiff = compareDue(a, b);
        if (dueDiff !== 0) return dueDiff;
        const priorityDiff = (PRIORITY_RANK[a.priority] ?? 3) - (PRIORITY_RANK[b.priority] ?? 3);
        if (priorityDiff !== 0) return priorityDiff;
      }

      const createdDiff = String(a.createdAt || "").localeCompare(String(b.createdAt || ""));
      if (createdDiff !== 0) return createdDiff;
      return String(a.id || "").localeCompare(String(b.id || ""));
    });
  }

  function getVisibleTasks(tasks, options) {
    const settings = isObject(options) ? options : {};
    const today = isValidIsoDate(settings.today) ? settings.today : localDateFromDate();
    return sortTasks(
      filterTasks(tasks, { ...settings, today }),
      settings.sort || "due",
      { today }
    );
  }

  /* -------------------------------------------------------------------------
   * 首次体验用示例数据
   * ---------------------------------------------------------------------- */

  function createSampleTasks(today, options) {
    const settings = isObject(options) ? options : {};
    const reference = isValidIsoDate(today) ? today : localDateFromDate();
    const now = settings.now || new Date();
    const specs = [
      {
        title: "完成《机器学习》第三章习题",
        notes: "重点复习梯度下降与正则化，整理错题到笔记。",
        subject: "机器学习",
        dueDate: reference,
        priority: "high",
      },
      {
        title: "复习线性代数 · 特征值与特征向量",
        notes: "把课堂例题重新推导一遍，标记仍然卡住的步骤。",
        subject: "线性代数",
        dueDate: addDaysISO(reference, 1),
        priority: "medium",
      },
      {
        title: "整理实验报告初稿",
        notes: "补齐结果分析部分，检查图表编号与引用。",
        subject: "实验课",
        dueDate: addDaysISO(reference, -2),
        priority: "high",
      },
      {
        title: "阅读《深度工作》第 3 章",
        notes: "",
        subject: "阅读",
        dueDate: addDaysISO(reference, 5),
        priority: "low",
      },
      {
        title: "订正英语听力错题",
        notes: "把没听出来的连读和弱读整理成清单。",
        subject: "英语",
        dueDate: addDaysISO(reference, -1),
        priority: "medium",
        completed: true,
      },
      {
        title: "准备小组汇报提纲",
        notes: "先列出三个核心观点，再分配讲稿。",
        subject: "小组作业",
        dueDate: null,
        priority: "medium",
      },
    ];

    return specs.reduce((result, spec, index) => {
      const created = createTask(
        {
          title: spec.title,
          notes: spec.notes,
          subject: spec.subject,
          dueDate: spec.dueDate,
          priority: spec.priority,
        },
        { id: `sample-${index + 1}`, now }
      );
      if (!created.ok) return result;
      const task = spec.completed
        ? setTaskCompleted(created.task, true, { now })
        : created.task;
      result.push(task);
      return result;
    }, []);
  }

  return Object.freeze({
    APP_ID,
    SCHEMA_VERSION,
    STORAGE_KEY,
    LEGACY_STORAGE_KEY,
    LEGACY_V1_STORAGE_KEY,
    TITLE_MAX,
    NOTES_MAX,
    SUBJECT_MAX,
    TASK_LIMIT,
    PRIORITY_VALUES,
    PRIORITY_LABELS,
    THEME_VALUES,
    DEFAULT_THEME,
    isValidIsoDate,
    localDateFromDate,
    dayNumber,
    addDaysISO,
    getWeekDates,
    formatDateCN,
    getDueMeta,
    validateTaskInput,
    createTask,
    updateTask,
    setTaskCompleted,
    normalizeStoredTask,
    parseStoredState,
    normalizePreferences,
    emptyState,
    serializeState,
    buildExport,
    parseImport,
    getStats,
    filterTasks,
    sortTasks,
    getVisibleTasks,
    createSampleTasks,
  });
});
