"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { apiData, habitTreeStripLine, habitTreeView, weeklyGardenView, treeApple, treeArt, treeBurst, treeCan, treeDone, treeDrops, treeViewBox,
  type components, type TreeShape } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { useFitCopy } from "@/i18n/copy";
import { Link } from "@/i18n/navigation";
import { NavIcon, Notice, openFitCoach } from "@/components/layout/shell";
import fitMascot from "../../../../../../packages/shared/assets/fit-mascot.png";
import "./habit-tree.css";

type HabitTree = components["schemas"]["HabitTree"];
export type HabitTreeState = { tree?: HabitTree; setTree: (next: HabitTree) => void; error: string; retry: () => void };
export type QuickWater = { amount: number; busy: boolean; error: string; onAdd: () => void };

// nnkienn: vườn nhỏ — vẽ một hình trong bộ hình dùng chung với Expo
function Shape({ shape }: { shape: TreeShape }) {
  return shape.kind === "circle" ? <circle cx={shape.cx} cy={shape.cy} r={shape.r} fill={shape.fill} />
    : <path d={shape.d} fill={shape.fill} stroke={shape.stroke} strokeWidth={shape.width} strokeLinecap="round" />;
}

const shapes = (list: TreeShape[]) => list.map((shape, i) => <Shape key={i} shape={shape} />);

// nnkienn: vườn nhỏ — chậu có mặt; bình tưới khi đang tưới, lá bung khi vừa lên mốc; không có nhãn thì chỉ để trang trí
function TreeArt({ tree, label, quiet, watering = false, grew = false, className = "habit-tree-art" }: {
  tree: HabitTree | components["schemas"]["GardenProgress"]; label?: string; quiet: boolean; watering?: boolean; grew?: boolean; className?: string;
}) {
  const { background, plant, pot } = treeArt(tree.stage_index, "mood" in tree ? tree.mood : "happy",
    tree.mature_tree_count, tree.scene, quiet ? undefined : tree.props);
  return <svg className={className} viewBox={`0 0 ${treeViewBox.width} ${treeViewBox.height}`}
    role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    <g>{shapes(background)}</g>
    <g key={tree.stage_index} className="habit-tree-plant">{shapes(plant)}</g>
    <g>{shapes(pot)}</g>
    {watering && <g className="habit-tree-can">{shapes(treeCan)}<g className="habit-tree-drops">{shapes(treeDrops)}</g></g>}
    {grew && <g className="habit-tree-burst">{treeBurst.map(({ angle, shapes: leaf }) =>
      <g key={angle} style={{ "--dx": `${Math.cos(angle * Math.PI / 180) * 46}px`, "--dy": `${Math.sin(angle * Math.PI / 180) * 46}px` } as CSSProperties}>
        {shapes(leaf)}
      </g>)}</g>}
  </svg>;
}

// nnkienn: vườn nhỏ — vòng tiến độ của một việc; xong thì vòng kín màu lá và hiện dấu tích
function TaskRing({ progress, done, icon }: { progress: number; done: boolean; icon: "water" | "bowl" | "workout" }) {
  return <span className="habit-tree-ring" data-done={done || undefined} aria-hidden="true">
    <svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="19" pathLength={1} />
      {progress > 0 && <circle className="habit-tree-arc" cx="22" cy="22" r="19" pathLength={1} strokeDasharray="1" strokeDashoffset={1 - progress} />}</svg>
    <NavIcon key={String(done)} name={done ? "check" : icon} />
  </span>;
}

// nnkienn: vườn nhỏ — đọc cây do backend tính; version đổi thì tải lại
export function useHabitTree(version: unknown) {
  const { t } = useFitCopy();
  const [tree, setTree] = useState<HabitTree>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    void browserApi.GET("/habit-tree", { signal: controller.signal }).then(apiData).then(next => {
      if (!controller.signal.aborted) setTree(next);
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted) setError(errorText(failure, t.habitTree.loadError, t.offline));
    });
    return () => controller.abort();
  }, [version, attempt, t.habitTree.loadError, t.offline]);
  const retry = useCallback(() => setAttempt(current => current + 1), []);
  return { tree, setTree, error, retry };
}

// nnkienn: vườn nhỏ — cảnh cây ở trên, hành trình 6 mốc và ba việc làm ngay tại chỗ; Đơn giản chỉ giữ truyện và một nút
export function HabitTreeCard({ state, simple = false, active = false, caution = false, quickWater }: {
  state: HabitTreeState; simple?: boolean; active?: boolean; caution?: boolean; quickWater?: QuickWater;
}) {
  const { t, locale } = useFitCopy();
  const copy = t.habitTree;
  const { tree, setTree, error, retry } = state;
  const [watering, setWatering] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [grew, setGrew] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [focusStatus, setFocusStatus] = useState(false);
  const [showPath, setShowPath] = useState(false);
  const status = useRef<HTMLParagraphElement>(null);
  const busy = saving || watering;
  const number = new Intl.NumberFormat(locale);

  // nnkienn: nút Tưới biến mất sau khi tưới, đưa focus sang dòng trạng thái thay vì để rơi về body
  useEffect(() => {
    if (!focusStatus || !status.current) return;
    status.current.focus();
    setFocusStatus(false);
  }, [focusStatus, tree]);

  const view = tree && habitTreeView(t, locale, tree);
  const quiet = caution || !!view?.quiet;

  // nnkienn: cập nhật chương ngay khi tưới, bỏ chuyển động khi có cảnh báo
  async function water() {
    if (!view || busy) return;
    setSaving(true);
    setSaveError("");
    setAnnouncement("");
    try {
      const next = apiData(await browserApi.POST("/habit-tree/water"));
      const still = quiet || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const grown = view.grew(next);
      setWatering(!still);
      window.setTimeout(() => {
        setWatering(false);
        setTree(next);
        setGrew(grown);
        setAnnouncement(grown || copy.thanks);
        setFocusStatus(true);
      }, still ? 0 : 1200);
    } catch (failure) {
      setSaveError(errorText(failure, copy.waterError, t.offline));
      retry();
    } finally {
      setSaving(false);
    }
  }

  const icons = { water: "water", meals: "bowl", workout: "workout" } as const;
  // nnkienn: giữ nút ghi nước cả khi đủ mốc hoặc vườn chưa tải được
  const action = (key: string) => key === "water" ? quickWater && <button type="button" className="habit-tree-quick"
      aria-disabled={quickWater.busy || undefined} aria-busy={quickWater.busy || undefined}
      aria-label={t.dashboard.waterQuickAdd.replace("{amount}", number.format(quickWater.amount))}
      onClick={() => { if (!quickWater.busy) quickWater.onAdd(); }}>
      <NavIcon name="plus" />{t.dashboard.waterQuickAmount.replace("{amount}", number.format(quickWater.amount))}
    </button>
    : <Link className="habit-tree-quick" href={key === "meals" ? "/app/journal" : "/app/workout"}>
      {key === "meals" ? copy.logMeal : copy.train}</Link>;

  if (!tree || !view) return <section id="habit-tree" className="habit-tree habit-tree-loading" data-simple={simple || undefined} aria-labelledby="habit-tree-title">
    <h2 id="habit-tree-title" className="habit-tree-title">{copy.title}</h2>
    {action("water")}
    {quickWater?.error && <Notice status="alert">{quickWater.error}</Notice>}
    {error ? <><Notice status="alert">{error}</Notice><button className="secondary" onClick={retry}>{t.retry}</button></>
      : <div className="fit-skeleton habit-tree-skeleton" role="status"><span className="sr-only">{t.loading}</span></div>}
  </section>;

  const singleSpeaker = view.lines.every(line => line.speaker === view.lines[0]?.speaker) ? view.lines[0]?.speaker : undefined;

  return <section id="habit-tree" className="habit-tree" data-quiet={quiet || undefined} data-simple={simple || undefined}
    aria-labelledby="habit-tree-title" style={{ "--tree-done": treeDone } as CSSProperties}>
    <div className="habit-tree-scene" data-grew={!!grew && !quiet || undefined}>
      <h2 id="habit-tree-title" className="habit-tree-title">{copy.title}</h2>
      <div className="habit-tree-stage-art">
        <TreeArt tree={tree} quiet={quiet} watering={watering && !quiet} grew={!!grew && !quiet} label={view.artLabel} />
        <Image data-active={active || undefined} className="habit-tree-fit" src={fitMascot} alt="" sizes="60px" />
      </div>
      <div className="habit-tree-bubble" key={tree.story_key}>
        <div className="habit-tree-bubble-head">
          <strong>{view.chapter}</strong>
          {singleSpeaker && !simple && <span className="habit-tree-speaker">{singleSpeaker}</span>}
        </div>
        <div className="habit-tree-lines">
          {view.lines.map((line, index) => {
            const returningLine = tree.returning && index === 0 && view.lines.length > 1;
            const showSpeaker = simple || (!singleSpeaker && (index === 0 || view.lines[index - 1]?.speaker !== line.speaker));
            return <p key={line.text} className={returningLine ? "habit-tree-returning" : "habit-tree-line"}>
              {showSpeaker && <span className="habit-tree-speaker-inline">{line.speaker}</span>}
              <span>{line.text}</span>
            </p>;
          })}
        </div>
      </div>
    </div>
    <div className="habit-tree-body">
      <div className="habit-tree-head">
        <p className="habit-tree-stage">{view.stageLabel}</p>
        <p className="habit-tree-headline">{view.headline}</p>
      </div>
      {!simple && <>
        <div className="habit-tree-tasks-wrap">
          <h3 className="habit-tree-tasks-title">{copy.goalsTitle} <span>· {view.tasksLeft}</span></h3>
          <ul className="habit-tree-tasks">
            {view.items.map(item => <li key={item.key} data-task={item.key} data-done={item.done || undefined}>
              <TaskRing progress={item.done ? 1 : item.progress} done={item.done} icon={icons[item.key]} />
              <span className="habit-tree-task-text"><strong>{item.label}</strong><small>{item.value}</small>
                <span className="sr-only">{item.done ? copy.done : copy.notDone}</span></span>
              {(!item.done || item.key === "water") && action(item.key)}
            </li>)}
          </ul>
          {quickWater?.error && <Notice status="alert">{quickWater.error}</Notice>}
        </div>
      </>}
      {tree.can_water ? <button className="button habit-tree-water" aria-disabled={busy || undefined} aria-busy={busy || undefined} onClick={water}>
        <NavIcon name="water" />{busy ? copy.watering : copy.action}</button>
        // nnkienn: vườn nhỏ — Tiêu chuẩn đã có câu hướng dẫn ở trên, chỉ hiện dòng trạng thái khi đã tưới hoặc cây ra táo
        : (simple || tree.watered_today || view.fruit) && <p ref={status} tabIndex={-1} className="habit-tree-status" data-watered={tree.watered_today || undefined}>
          {tree.watered_today && <NavIcon name="check" />}{simple && view.nextTask ? view.nextTask : view.status}</p>}
      {view.fruit && !simple && <button type="button" className="secondary" aria-haspopup="dialog" onClick={openFitCoach}>{copy.talkToFit}</button>}
      {/* nnkienn: hành trình 6 mốc mở theo state với đường tiến độ màu lá nối các mốc đã qua */}
      {!simple && <div className="habit-tree-journey" data-open={showPath || undefined}>
        <button type="button" className="habit-tree-journey-toggle" aria-expanded={showPath}
          onClick={() => setShowPath(open => !open)}>
          <span className="habit-tree-journey-label">{copy.pathLabel}</span>
          <span className="habit-tree-journey-meta">
            <span className="habit-tree-journey-stage">{view.stage}</span>
            <NavIcon name="chevronDown" />
          </span>
        </button>
        {showPath && <div className="habit-tree-journey-body">
          <ol className="habit-tree-path" aria-label={copy.pathLabel}
            style={{ "--path-fill": view.stageProgress } as CSSProperties}>
            {view.path.map(step => <li key={step.key} data-state={step.state} aria-current={step.state === "now" ? "step" : undefined}>
              <span className="habit-tree-dot" aria-hidden="true">
                {step.state === "past" ? <NavIcon name="check" />
                  : step.state === "now" ? <i className="habit-tree-now-core" />
                    : step.key === "fruit" ? <svg viewBox="0 0 24 24">{shapes(treeApple)}</svg> : null}
              </span>
              <span className="habit-tree-step-label">{step.label}</span>
              {step.state === "past" && <span className="sr-only">{copy.done}</span>}
            </li>)}
          </ol>
          <div className="habit-tree-journey-notes">
            <p className="habit-tree-history">{view.history}</p>
            <p className="habit-tree-how">{copy.howTo}</p>
          </div>
        </div>}
      </div>}
      {saveError && <Notice status="alert">{saveError}</Notice>}
      <p className="sr-only" role="status">{announcement}</p>
    </div>
  </section>;
}

// nnkienn: vườn nhỏ — dải cây ở đầu trang Dinh dưỡng: ghi bữa hay nước xong thấy ngay cây phản hồi; tưới vẫn ở thẻ Hôm nay
export function HabitTreeStrip({ version }: { version: unknown }) {
  const { t, locale } = useFitCopy();
  const copy = t.habitTree;
  const { tree } = useHabitTree(version);
  // nnkienn: nhớ cây của lần tải trước để biết việc nào vừa xong; chỉ báo cho trình đọc màn hình khi có thay đổi sau một lần ghi
  const [seen, setSeen] = useState<{ before?: HabitTree; now?: HabitTree }>({});
  if (tree !== seen.now) setSeen({ before: seen.now, now: tree });
  if (!tree) return null;
  const view = habitTreeView(t, locale, tree);
  const line = habitTreeStripLine(t, locale, tree, seen.before);
  return <section className="habit-strip" data-ready={tree.can_water || undefined} aria-labelledby="habit-strip-title"
    style={{ "--tree-done": treeDone } as CSSProperties}>
    <TreeArt tree={tree} quiet={view.quiet} className="habit-strip-art" />
    <div className="habit-strip-text">
      <h2 id="habit-strip-title">{copy.title} <span>· {view.tasksLeft}</span></h2>
      <p key={line}>{line}</p>
      <p className="sr-only" role="status">{seen.before && line}</p>
    </div>
    <Link className={tree.can_water ? "button habit-strip-link" : "habit-tree-quick habit-strip-link"} href="/app#habit-tree">
      {tree.can_water && <NavIcon name="water" />}{tree.can_water ? copy.waterNow : copy.seeGarden}
    </Link>
  </section>;
}

// nnkienn: chương truyện của tuần đã chọn, không có thao tác tưới cây trong quá khứ
export function WeeklyGarden({ summary }: { summary: components["schemas"]["WeeklySummary"] }) {
  const { t, locale } = useFitCopy();
  const view = weeklyGardenView(t, locale, summary);
  if (!view) return null;
  return <section className="panel fit-week-story">
    <div className="fit-week-scene">
      <div>
        <span>{t.habitTree.title}</span>
        <h2>{view.story.title}</h2>
        <p><strong>{view.speaker}</strong> · {view.story.line}</p>
      </div>
      <TreeArt className="fit-week-tree" tree={view.garden} quiet />
    </div>
    <div className="fit-week-recap">
      <Image src={fitMascot} alt={t.habitTree.speakers.fit} width={48} height={48} />
      <p>{view.message}</p>
    </div>
  </section>;
}
