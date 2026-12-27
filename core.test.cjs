"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../js/core.js");

const NOW = new Date(2026, 11, 27, 12, 0, 0);
const TODAY = "2026-12-27";

function makeTask(overrides = {}) {
  const result = C.createTask(
    {
      title: overrides.title || "测试任务",
      notes: overrides.notes || "",
      subject: overrides.subject || "",
      dueDate: overrides.dueDate === undefined ? TODAY : overrides.dueDate,
      priority: overrides.priority || "medium",
    },
    {
      id: overrides.id || `task-${Math.random().toString(36).slice(2, 10)}`,
      now: overrides.createdAt || NOW,
    }
  );
  assert.equal(result.ok, true);
  const task = { ...result.task, ...overrides };
  if (overrides.completed === true) {
    task.completed = true;
    task.completedAt = overrides.completedAt || NOW.toISOString();
  }
  if (overrides.completed === false) {
    task.completed = false;
    task.completedAt = null;
  }
  return task;
}

test("日期工具只接受真实的 YYYY-MM-DD 日期", () => {
  assert.equal(C.isValidIsoDate("2024-02-29"), true);
  assert.equal(C.isValidIsoDate("2026-02-29"), false);
  assert.equal(C.isValidIsoDate("2026-13-01"), false);
  assert.equal(C.isValidIsoDate("2026-2-3"), false);
  assert.equal(C.isValidIsoDate(""), false);
  assert.equal(C.isValidIsoDate(null), false);
});

test("本地日期、加减天数和中文日期格式化", () => {
  assert.equal(C.localDateFromDate(NOW), TODAY);
  assert.equal(C.addDaysISO(TODAY, 1), "2026-12-28");
  assert.equal(C.addDaysISO(TODAY, -27), "2026-11-30");
  assert.equal(C.addDaysISO("2026-12-31", 1), "2027-01-01");
  assert.equal(C.addDaysISO("invalid", 1), "");
  assert.equal(C.formatDateCN("2026-12-28", TODAY), "12月28日");
  assert.equal(C.formatDateCN("2027-01-02", TODAY), "2027年1月2日");
});

test("截止日期展示信息覆盖逾期、今天、明天、未来和已完成", () => {
  assert.deepEqual(
    pickDue(C.getDueMeta("2026-12-26", false, TODAY)),
    { state: "overdue", relativeLabel: "已逾期 1 天", tone: "danger" }
  );
  assert.deepEqual(
    pickDue(C.getDueMeta("2026-12-27", false, TODAY)),
    { state: "today", relativeLabel: "今天截止", tone: "warning" }
  );
  assert.deepEqual(
    pickDue(C.getDueMeta("2026-12-28", false, TODAY)),
    { state: "tomorrow", relativeLabel: "明天截止", tone: "soon" }
  );
  assert.deepEqual(
    pickDue(C.getDueMeta("2027-01-03", false, TODAY)),
    { state: "upcoming", relativeLabel: "7 天后", tone: "neutral" }
  );
  assert.deepEqual(
    pickDue(C.getDueMeta("2026-12-26", true, TODAY)),
    { state: "completed", relativeLabel: "已完成", tone: "muted" }
  );
  assert.deepEqual(
    pickDue(C.getDueMeta(null, false, TODAY)),
    { state: "none", relativeLabel: "无日期", tone: "neutral" }
  );
});

function pickDue(meta) {
  return {
    state: meta.state,
    relativeLabel: meta.relativeLabel,
    tone: meta.tone,
  };
}

test("创建任务时清理空白、支持可选日期并使用默认优先级", () => {
  const result = C.createTask(
    {
      title: "  完成   第三章  ",
      notes: "  第一行\r\n第二行  ",
      subject: "  机器学习  ",
      dueDate: "",
      priority: "medium",
    },
    { id: "task-1", now: NOW }
  );
  assert.equal(result.ok, true);
  assert.equal(result.task.id, "task-1");
  assert.equal(result.task.title, "完成 第三章");
  assert.equal(result.task.notes, "第一行\n第二行");
  assert.equal(result.task.subject, "机器学习");
  assert.equal(result.task.dueDate, null);
  assert.equal(result.task.completed, false);
  assert.equal(result.task.completedAt, null);
  assert.equal(result.task.createdAt, NOW.toISOString());
});

test("创建任务拒绝空标题、超长内容、无效日期和无效优先级", () => {
  const empty = C.createTask({ title: "   " }, { now: NOW });
  assert.equal(empty.ok, false);
  assert.ok(empty.errors.title);

  const tooLong = C.createTask({ title: "学".repeat(C.TITLE_MAX + 1) }, { now: NOW });
  assert.equal(tooLong.ok, false);
  assert.ok(tooLong.errors.title);

  const badDate = C.createTask({ title: "任务", dueDate: "2026-02-30" }, { now: NOW });
  assert.equal(badDate.ok, false);
  assert.ok(badDate.errors.dueDate);

  const badPriority = C.createTask({ title: "任务", priority: "urgent" }, { now: NOW });
  assert.equal(badPriority.ok, false);
  assert.ok(badPriority.errors.priority);

  const notesTooLong = C.createTask({ title: "任务", notes: "记".repeat(C.NOTES_MAX + 1) }, { now: NOW });
  assert.equal(notesTooLong.ok, false);
  assert.ok(notesTooLong.errors.notes);

  const subjectTooLong = C.createTask({ title: "任务", subject: "科".repeat(C.SUBJECT_MAX + 1) }, { now: NOW });
  assert.equal(subjectTooLong.ok, false);
  assert.ok(subjectTooLong.errors.subject);
});

test("编辑任务会保留 ID、创建时间和完成状态", () => {
  const original = makeTask({
    id: "task-edit",
    completed: true,
    createdAt: "2026-12-01T08:00:00.000Z",
  });
  const result = C.updateTask(
    original,
    { title: "新的标题", notes: "新的备注", subject: "线性代数", dueDate: "2026-12-30", priority: "high" },
    { now: NOW }
  );
  assert.equal(result.ok, true);
  assert.equal(result.task.id, "task-edit");
  assert.equal(result.task.title, "新的标题");
  assert.equal(result.task.subject, "线性代数");
  assert.equal(result.task.priority, "high");
  assert.equal(result.task.completed, true);
  assert.equal(result.task.createdAt, "2026-12-01T08:00:00.000Z");
  assert.equal(result.task.completedAt, original.completedAt);
  assert.equal(result.task.updatedAt, NOW.toISOString());
});

test("切换完成状态会维护 completedAt", () => {
  const task = makeTask({ completed: false });
  const done = C.setTaskCompleted(task, true, { now: NOW });
  assert.equal(done.completed, true);
  assert.equal(done.completedAt, NOW.toISOString());
  assert.equal(done.updatedAt, NOW.toISOString());

  const again = C.setTaskCompleted(done, false, { now: new Date(2026, 11, 28, 12) });
  assert.equal(again.completed, false);
  assert.equal(again.completedAt, null);
  assert.equal(again.updatedAt, new Date(2026, 11, 28, 12).toISOString());
});

test("统计任务总数、状态、逾期、今日、未来 7 天和不带日期的数量", () => {
  const tasks = [
    makeTask({ id: "a", dueDate: "2026-12-20", completed: true }),
    makeTask({ id: "b", dueDate: "2026-12-25" }),
    makeTask({ id: "c", dueDate: TODAY }),
    makeTask({ id: "d", dueDate: "2026-12-28" }),
    makeTask({ id: "e", dueDate: "2027-01-10" }),
    makeTask({ id: "f", dueDate: null }),
  ];
  const stats = C.getStats(tasks, TODAY);
  assert.deepEqual(stats, {
    total: 6,
    pending: 5,
    completed: 1,
    overdue: 1,
    dueToday: 1,
    next7: 1,
    noDate: 1,
    rate: 17,
  });
});

test("筛选支持状态、关键词、科目、优先级、具体日期和截止时间", () => {
  const tasks = [
    makeTask({
      id: "a",
      title: "机器学习习题",
      notes: "梯度下降与正则化",
      subject: "机器学习",
      priority: "high",
      dueDate: TODAY,
    }),
    makeTask({
      id: "b",
      title: "英语听力",
      notes: "订正错题",
      subject: "英语",
      priority: "low",
      dueDate: "2026-12-25",
    }),
    makeTask({
      id: "c",
      title: "实验报告",
      notes: "",
      subject: "实验课",
      priority: "medium",
      dueDate: null,
      completed: true,
    }),
  ];

  assert.deepEqual(
    C.filterTasks(tasks, { status: "pending", today: TODAY }).map((task) => task.id),
    ["a", "b"]
  );
  assert.deepEqual(
    C.filterTasks(tasks, { status: "completed", today: TODAY }).map((task) => task.id),
    ["c"]
  );
  assert.deepEqual(
    C.filterTasks(tasks, { query: "梯度", today: TODAY }).map((task) => task.id),
    ["a"]
  );
  assert.deepEqual(
    C.filterTasks(tasks, { query: "重要", today: TODAY }).map((task) => task.id),
    ["a"]
  );
  assert.deepEqual(
    C.filterTasks(tasks, { query: "实验课", today: TODAY }).map((task) => task.id),
    ["c"]
  );
  assert.deepEqual(
    C.filterTasks(tasks, { subject: "英语", today: TODAY }).map((task) => task.id),
    ["b"]
  );
  assert.deepEqual(
    C.filterTasks(tasks, { day: "2026-12-25", today: TODAY }).map((task) => task.id),
    ["b"]
  );
  assert.deepEqual(
    C.filterTasks(tasks, { day: TODAY, today: TODAY }).map((task) => task.id),
    ["a"]
  );
  assert.deepEqual(
    C.filterTasks(tasks, { priority: "high", today: TODAY }).map((task) => task.id),
    ["a"]
  );
  assert.deepEqual(
    C.filterTasks(tasks, { due: "overdue", today: TODAY }).map((task) => task.id),
    ["b"]
  );
  assert.deepEqual(
    C.filterTasks(tasks, { due: "today", today: TODAY }).map((task) => task.id),
    ["a"]
  );
  assert.deepEqual(
    C.filterTasks(tasks, { due: "none", today: TODAY }).map((task) => task.id),
    ["c"]
  );
  assert.deepEqual(C.filterTasks(tasks, { query: "不存在", today: TODAY }), []);
});

test("完成的任务不会被当作逾期或今日任务", () => {
  const task = makeTask({ id: "done", dueDate: "2026-12-01", completed: true });
  assert.deepEqual(C.filterTasks([task], { due: "overdue", today: TODAY }), []);
  assert.equal(C.getStats([task], TODAY).overdue, 0);
});

test("排序：待完成优先，按截止日期升序，无日期排最后", () => {
  const tasks = [
    makeTask({ id: "done", dueDate: "2026-12-01", completed: true }),
    makeTask({ id: "none", dueDate: null }),
    makeTask({ id: "late", dueDate: "2026-12-29" }),
    makeTask({ id: "today", dueDate: TODAY }),
  ];
  assert.deepEqual(
    C.sortTasks(tasks, "due", { today: TODAY }).map((task) => task.id),
    ["today", "late", "none", "done"]
  );
});

test("排序：按优先级和最近创建", () => {
  const tasks = [
    makeTask({ id: "low", priority: "low", createdAt: "2026-12-01T00:00:00.000Z" }),
    makeTask({ id: "high-old", priority: "high", createdAt: "2026-12-02T00:00:00.000Z" }),
    makeTask({ id: "high-new", priority: "high", createdAt: "2026-12-03T00:00:00.000Z" }),
  ];
  assert.deepEqual(
    C.sortTasks(tasks, "priority", { today: TODAY }).map((task) => task.id),
    ["high-old", "high-new", "low"]
  );
  assert.deepEqual(
    C.sortTasks(tasks, "created", { today: TODAY }).map((task) => task.id),
    ["high-new", "high-old", "low"]
  );
});

test("getVisibleTasks 组合筛选和排序", () => {
  const tasks = [
    makeTask({ id: "a", title: "A", priority: "high", dueDate: "2026-12-29" }),
    makeTask({ id: "b", title: "B", priority: "high", dueDate: "2026-12-28" }),
    makeTask({ id: "c", title: "C", priority: "low", dueDate: "2026-12-27" }),
  ];
  assert.deepEqual(
    C.getVisibleTasks(tasks, {
      status: "pending",
      priority: "high",
      sort: "due",
      today: TODAY,
    }).map((task) => task.id),
    ["b", "a"]
  );
});

test("日期所在周的周一到周日会被完整返回", () => {
  assert.deepEqual(C.getWeekDates("2026-12-27"), [
    "2026-12-21",
    "2026-12-22",
    "2026-12-23",
    "2026-12-24",
    "2026-12-25",
    "2026-12-26",
    "2026-12-27",
  ]);
  assert.deepEqual(C.getWeekDates("2026-12-28"), [
    "2026-12-28",
    "2026-12-29",
    "2026-12-30",
    "2026-12-31",
    "2027-01-01",
    "2027-01-02",
    "2027-01-03",
  ]);
  assert.deepEqual(C.getWeekDates("invalid"), []);
});

test("旧版本数组数据会迁移为 v3 结构", () => {
  const legacy = JSON.stringify([
    {
      id: "legacy-1",
      title: "旧任务",
      due: "2026-12-30",
      priority: "high",
      completed: false,
    },
    {
      id: "legacy-2",
      title: "已完成的旧任务",
      due: "2026-12-20",
      priority: "medium",
      completed: true,
    },
  ]);
  const parsed = C.parseStoredState(null, legacy, { now: NOW });
  assert.equal(parsed.source, "legacy");
  assert.equal(parsed.migrated, true);
  assert.equal(parsed.state.tasks.length, 2);
  assert.equal(parsed.state.tasks[0].dueDate, "2026-12-30");
  assert.equal(parsed.state.tasks[0].notes, "");
  assert.equal(parsed.state.tasks[0].subject, "");
  assert.equal(parsed.state.tasks[1].completed, true);
  assert.equal(parsed.state.preferences.theme, "system");
});

test("v2 对象数据会迁移为 v3 结构并保留主题偏好", () => {
  const legacyV2 = JSON.stringify({
    schemaVersion: 2,
    tasks: [
      {
        id: "v2-task",
        title: "v2 任务",
        notes: "旧备注",
        dueDate: "2026-12-30",
        priority: "high",
        completed: false,
        createdAt: "2026-12-01T08:00:00.000Z",
        updatedAt: "2026-12-01T08:00:00.000Z",
        completedAt: null,
      },
    ],
    preferences: { theme: "dark" },
  });
  const parsed = C.parseStoredState(null, legacyV2, { now: NOW });
  assert.equal(parsed.source, "legacy");
  assert.equal(parsed.migrated, true);
  assert.equal(parsed.state.tasks.length, 1);
  assert.equal(parsed.state.tasks[0].subject, "");
  assert.equal(parsed.state.preferences.theme, "dark");
});

test("v3 状态可以序列化并原样读回", () => {
  const state = {
    tasks: [makeTask({ id: "roundtrip" })],
    preferences: { theme: "dark" },
  };
  const parsed = C.parseStoredState(C.serializeState(state), null, { now: NOW });
  assert.equal(parsed.source, "current");
  assert.equal(parsed.corrupted, false);
  assert.equal(parsed.state.tasks.length, 1);
  assert.equal(parsed.state.tasks[0].id, "roundtrip");
  assert.equal(parsed.state.tasks[0].subject, "");
  assert.equal(parsed.state.preferences.theme, "dark");
});

test("缺少 tasks 数组的 v3 结构会被视为损坏数据", () => {
  const parsed = C.parseStoredState(JSON.stringify({ schemaVersion: 2, preferences: { theme: "dark" } }), null, {
    now: NOW,
  });
  assert.equal(parsed.corrupted, true);
  assert.equal(parsed.source, "invalid");
  assert.match(parsed.warning, /结构不完整/);
});

test("损坏的 JSON 会报告 corrupted 而不是抛异常", () => {
  const parsed = C.parseStoredState("{not json", null, { now: NOW });
  assert.equal(parsed.source, "invalid");
  assert.equal(parsed.corrupted, true);
  assert.equal(parsed.state.tasks.length, 0);
  assert.match(parsed.warning, /无法解析/);
});

test("结构不完整的记录会被安全忽略，并报告数量", () => {
  const raw = JSON.stringify({
    schemaVersion: 2,
    tasks: [
      { id: "ok", title: "有效任务", priority: "high", dueDate: TODAY, completed: false },
      { id: "missing-title", priority: "high" },
      null,
      "not-an-object",
    ],
    preferences: { theme: "neon" },
  });
  const parsed = C.parseStoredState(raw, null, { now: NOW });
  assert.equal(parsed.corrupted, false);
  assert.equal(parsed.repaired, true);
  assert.equal(parsed.dropped, 3);
  assert.equal(parsed.state.tasks.length, 1);
  assert.equal(parsed.state.tasks[0].id, "ok");
  assert.equal(parsed.state.preferences.theme, "system");
});

test("重复的任务 ID 会被重新分配，避免同时操作同一条记录", () => {
  const raw = JSON.stringify({
    schemaVersion: 2,
    tasks: [
      { id: "same", title: "任务一", priority: "medium", dueDate: null, completed: false },
      { id: "same", title: "任务二", priority: "medium", dueDate: null, completed: false },
    ],
  });
  const parsed = C.parseStoredState(raw, null, { now: NOW });
  assert.equal(parsed.state.tasks.length, 2);
  assert.notEqual(parsed.state.tasks[0].id, parsed.state.tasks[1].id);
});

test("本地任务数量超过上限时会截断并提示", () => {
  const tasks = Array.from({ length: C.TASK_LIMIT + 1 }, (_, index) => ({
    id: `stored-${index}`,
    title: `任务 ${index}`,
    priority: "low",
    dueDate: null,
    completed: false,
  }));
  const parsed = C.parseStoredState(JSON.stringify({ schemaVersion: 2, tasks }), null, { now: NOW });
  assert.equal(parsed.state.tasks.length, C.TASK_LIMIT);
  assert.equal(parsed.repaired, true);
  assert.match(parsed.warning, /超过上限/);
});

test("更新版本的数据仍可读取，但会给出提示", () => {
  const raw = JSON.stringify({ schemaVersion: 99, tasks: [], preferences: { theme: "light" } });
  const parsed = C.parseStoredState(raw, null, { now: NOW });
  assert.equal(parsed.corrupted, false);
  assert.equal(parsed.source, "current");
  assert.match(parsed.warning, /更新版本/);
});

test("导出文件包含应用标识、版本、时间和任务", () => {
  const tasks = [
    makeTask({ id: "export-1", subject: "机器学习" }),
    makeTask({ id: "export-2" }),
  ];
  const payload = C.buildExport({ tasks, preferences: { theme: "dark" } }, { now: NOW });
  assert.equal(payload.app, "study-board");
  assert.equal(payload.schemaVersion, C.SCHEMA_VERSION);
  assert.equal(payload.exportedAt, NOW.toISOString());
  assert.equal(payload.tasks.length, 2);
  assert.equal(payload.tasks[0].id, "export-1");
  assert.equal(payload.tasks[0].subject, "机器学习");
  assert.equal("preferences" in payload, false);
});

test("导入支持导出文件、旧版数组和任务列表", () => {
  const exported = JSON.stringify(
    C.buildExport(
      {
        tasks: [
          makeTask({ id: "i1", title: "导入一" }),
          makeTask({ id: "i2", title: "导入二", completed: true }),
        ],
      },
      { now: NOW }
    )
  );
  const fromExport = C.parseImport(exported, { now: NOW });
  assert.equal(fromExport.ok, true);
  assert.equal(fromExport.tasks.length, 2);
  assert.equal(fromExport.dropped, 0);

  const legacy = JSON.stringify([
    { id: "l1", title: "旧任务", due: "2026-12-30", priority: "low", completed: false },
  ]);
  const fromLegacy = C.parseImport(legacy, { now: NOW });
  assert.equal(fromLegacy.ok, true);
  assert.equal(fromLegacy.tasks[0].dueDate, "2026-12-30");

  const list = JSON.stringify({
    tasks: [
      {
        title: "无 ID 任务",
        subject: "高等数学",
        priority: "medium",
        dueDate: null,
        completed: false,
      },
    ],
  });
  const fromList = C.parseImport(list, { now: NOW });
  assert.equal(fromList.ok, true);
  assert.equal(fromList.tasks.length, 1);
  assert.equal(fromList.tasks[0].subject, "高等数学");
  assert.ok(fromList.tasks[0].id);
});

test("导入会跳过无效行，并拒绝空文件和空任务列表", () => {
  const mixed = JSON.stringify({
    tasks: [
      { id: "ok", title: "有效", priority: "high", dueDate: TODAY, completed: false },
      { id: "bad-date", title: "日期无效", priority: "high", dueDate: "2026-02-30", completed: false },
      { id: "bad-priority", title: "优先级无效", priority: "urgent", dueDate: null, completed: false },
      { id: "bad-completed", title: "状态无效", priority: "low", dueDate: null, completed: "yes" },
    ],
  });
  const parsed = C.parseImport(mixed, { now: NOW });
  assert.equal(parsed.ok, true);
  assert.equal(parsed.tasks.length, 1);
  assert.equal(parsed.dropped, 3);
  assert.equal(parsed.total, 4);

  assert.equal(C.parseImport("", { now: NOW }).ok, false);
  assert.equal(C.parseImport("not json", { now: NOW }).ok, false);
  assert.equal(C.parseImport(JSON.stringify([]), { now: NOW }).ok, false);
  assert.equal(C.parseImport(JSON.stringify({ tasks: [] }), { now: NOW }).ok, false);
});

test("导入会重新分配重复 ID", () => {
  const payload = JSON.stringify({
    tasks: [
      { id: "dup", title: "一", priority: "medium", dueDate: null, completed: false },
      { id: "dup", title: "二", priority: "medium", dueDate: null, completed: false },
    ],
  });
  const parsed = C.parseImport(payload, { now: NOW });
  assert.equal(parsed.ok, true);
  assert.equal(parsed.tasks.length, 2);
  assert.notEqual(parsed.tasks[0].id, parsed.tasks[1].id);
});

test("超过任务上限的导入会被拒绝", () => {
  const tasks = Array.from({ length: C.TASK_LIMIT + 1 }, (_, index) => ({
    id: `limit-${index}`,
    title: `任务 ${index}`,
    priority: "low",
    dueDate: null,
    completed: false,
  }));
  const parsed = C.parseImport(JSON.stringify({ tasks }), { now: NOW });
  assert.equal(parsed.ok, false);
  assert.match(parsed.error, /上限/);
});

test("示例任务包含不同截止状态、优先级和科目", () => {
  const samples = C.createSampleTasks(TODAY, { now: NOW });
  assert.equal(samples.length, 6);
  assert.ok(samples.some((task) => task.completed));
  assert.ok(samples.some((task) => task.dueDate === null));
  assert.ok(samples.some((task) => task.dueDate < TODAY));
  assert.ok(samples.every((task) => task.subject));
  const stats = C.getStats(samples, TODAY);
  assert.equal(stats.total, 6);
  assert.equal(stats.completed, 1);
  assert.equal(stats.overdue, 1);
  assert.equal(stats.dueToday, 1);
});
