"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { apiData, habitTreeStripLine, habitTreeView, treeApple, treeArt, treeBurst, treeCan, treeDone, treeDrops, treeTears, treeViewBox,
  type components, type TreeShape } from "@nyxara-fit/shared";
import { browserApi, errorText } from "@/client/api";
import { useFitCopy } from "@/i18n/copy";
import { Link } from "@/i18n/navigation";
import { NavIcon, Notice, openFitCoach } from "@/components/layout/shell";
import fitMascot from "../../../../../../packages/shared/assets/fit-mascot.png";
import "./habit-tree.css";

type HabitTree = components["schemas"]["HabitTree"];
export type QuickWater = { amount: number; busy: boolean; error: string; onAdd: () => void };

// nnkienn: vườn nhỏ — vẽ một hình trong bộ hình dùng chung với Expo
function Shape({ shape }: { shape: TreeShape }) {
  return shape.kind === "circle" ? <circle cx={shape.cx} cy={shape.cy} r={shape.r} fill={shape.fill} />
    : <path d={shape.d} fill={shape.fill} stroke={shape.stroke} strokeWidth={shape.width} strokeLinecap="round" />;
}

const shapes = (list: TreeShape[]) => list.map((shape, i) => <Shape key={i} shape={shape} />);

// nnkienn: vườn nhỏ — chậu có mặt; bình tưới khi đang tưới, lá bung khi vừa lên mốc; không có nhãn thì chỉ để trang trí
function TreeArt({ tree, label, watering = false, grew = false, className = "habit-tree-art" }: {
  tree: HabitTree; label?: string; watering?: boolean; grew?: boolean; className?: string;
}) {
  const { plant, pot } = treeArt(tree.stage_index, tree.mood);
  return <svg className={className} viewBox={`0 0 ${treeViewBox.width} ${treeViewBox.height}`}
    role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    <g key={tree.stage} className="habit-tree-plant">{shapes(plant)}</g>
    <g>{shapes(pot)}</g>
    {tree.mood === "crying" && <g className="habit-tree-tears">{shapes(treeTears)}</g>}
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

// nnkienn: vườn nhỏ — cảnh cây ở trên, hành trình 6 mốc và ba việc làm ngay tại chỗ; Đơn giản chỉ giữ cây, một câu và một nút
export function HabitTreeCard({ state, simple = false, quickWater }: {
  state: ReturnType<typeof useHabitTree>; simple?: boolean; quickWater?: QuickWater;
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

  async function water() {
    if (!tree || busy) return;
    setSaving(true);
    setSaveError("");
    setAnnouncement("");
    try {
      const next = apiData(await browserApi.POST("/habit-tree/water"));
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const grown = habitTreeView(t, locale, tree).grew(next);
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

  if (!tree) return <section id="habit-tree" className="habit-tree habit-tree-loading" aria-labelledby="habit-tree-title">
    <h2 id="habit-tree-title" className="habit-tree-title">{copy.title}</h2>
    {error ? <><Notice status="alert">{error}</Notice><button className="secondary" onClick={retry}>{t.retry}</button></>
      : <div className="fit-skeleton habit-tree-skeleton" role="status"><span className="sr-only">{t.loading}</span></div>}
  </section>;

  const view = habitTreeView(t, locale, tree);
  const icons = { water: "water", meals: "bowl", workout: "workout" } as const;
  // nnkienn: mỗi việc chưa xong có lối làm ngay: ghi một ly nước tại chỗ, mở Nhật ký hoặc buổi tập
  const action = (key: string) => key === "water" ? quickWater && <button type="button" className="habit-tree-quick"
      aria-disabled={quickWater.busy || undefined} aria-busy={quickWater.busy || undefined}
      aria-label={t.dashboard.waterQuickAdd.replace("{amount}", number.format(quickWater.amount))}
      onClick={() => { if (!quickWater.busy) quickWater.onAdd(); }}>
      <NavIcon name="plus" />{t.dashboard.waterQuickAmount.replace("{amount}", number.format(quickWater.amount))}
    </button>
    : <Link className="habit-tree-quick" href={key === "meals" ? "/app/journal" : "/app/workout"}>
      {key === "meals" ? copy.logMeal : copy.train}</Link>;

  return <section id="habit-tree" className="habit-tree" data-mood={tree.mood} data-simple={simple || undefined}
    aria-labelledby="habit-tree-title" style={{ "--tree-done": treeDone } as CSSProperties}>
    <div className="habit-tree-scene" data-grew={grew ? true : undefined}>
      <h2 id="habit-tree-title" className="habit-tree-title">{copy.title}</h2>
      {/* nnkienn: vừa lên mốc thì chính cây báo tin trong bong bóng */}
      <p key={grew} className="habit-tree-bubble" data-speaker={view.fitSpeaks && !grew ? "fit" : "tree"}>{grew || view.speech}</p>
      <TreeArt tree={tree} watering={watering} grew={!!grew} label={view.artLabel} />
      {view.fitShown && <Image className="habit-tree-fit" src={fitMascot} alt="" sizes="140px" />}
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
              {!item.done && action(item.key)}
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
      {/* nnkienn: báo trạng thái mở hành trình theo hành vi gốc của details */}
      {!simple && <details className="habit-tree-more" onToggle={event => setShowPath(event.currentTarget.open)}>
        <summary aria-expanded={showPath}>{copy.pathLabel}<NavIcon name="chevronDown" /></summary>
        {!view.fruit && <p className="habit-tree-how">{copy.howTo}</p>}
        <ol className="habit-tree-path" aria-label={copy.pathLabel}>
          {view.path.map(step => <li key={step.key} data-state={step.state} aria-current={step.state === "now" ? "step" : undefined}>
            <span className="habit-tree-dot" aria-hidden="true">{step.state === "past" ? <NavIcon name="check" />
              : step.key === "fruit" ? <svg viewBox="0 0 24 24">{shapes(treeApple)}</svg> : null}</span>
            <span>{step.label}</span>
            {step.state === "past" && <span className="sr-only">{copy.done}</span>}
          </li>)}
        </ol>
      </details>}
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
    <TreeArt tree={tree} className="habit-strip-art" />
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
