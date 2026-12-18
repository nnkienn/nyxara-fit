import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import { createFitApi, interfaceCopy, theme, treeArt, treeViewBox } from "@nyxara-fit/shared";

const api = createFitApi(process.env.FIT_API_URL ?? "http://127.0.0.1:8000");
const headers = { "Cache-Control": "private, no-store", "Cross-Origin-Resource-Policy": "same-origin" };

// nnkienn: chỉ nhận lựa chọn hiển thị qua thân yêu cầu, đọc số liệu bằng cookie chính chủ
export async function POST(request: NextRequest) {
  const access = request.cookies.get("__Host-fit_access");
  if (!access) return new Response(null, { status: 401, headers });

  const options = new URLSearchParams(await request.text());
  const day = options.get("day");
  const name = options.get("name")?.trim().normalize() ?? "";
  // Giới hạn trong bộ chữ có sẵn để next/og không tìm phông bên ngoài cho tên riêng.
  if (name.length > 24 || /[^a-zA-ZÀ-ÖØ-öø-ÿĂăĐđĨĩŨũƠơƯưẠ-ỹ .'-]/u.test(name)) {
    return new Response(null, { status: 400, headers });
  }
  const { data: card, response } = await api.GET("/profiles/me/weekly-card", {
    params: { query: { day } }, cache: "no-store", redirect: "error",
    headers: { cookie: `${access.name}=${access.value}` }, signal: request.signal,
  });
  if (!card) return new Response(null, { status: response.status, headers });

  const tree = treeArt(card.tree_stage_index, "happy", card.mature_tree_count, card.scene ?? "window", card.props);
  const locale = options.get("locale") === "en" ? "en" : "vi";
  const { t } = interfaceCopy(locale);
  const copy = t.shareWeek;
  const date = new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
  const story = options.get("format") === "story";
  const rows = [
    { key: "workouts", label: t.journal.workouts, value: card.completed_workouts, color: theme.mascotArmShade },
    { key: "streak", label: copy.streak, value: card.workout_streak_weeks, color: theme.water },
    { key: "meals", label: t.nutrition.inTarget, value: card.days_in_target, color: theme.primary },
  ].filter(row => options.has(row.key));

  return new ImageResponse(
    <div style={{
      display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "space-between",
      width: "100%", height: "100%", padding: story ? "170px 80px" : "58px 72px",
      backgroundImage: `linear-gradient(155deg, ${theme.mascotGlow}, ${theme.background} 53%, ${theme.waterSoft})`,
      color: theme.ink, fontSize: 40,
    }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
        <div style={{ color: theme.mascotInk, fontSize: story ? 94 : 76, letterSpacing: -3 }}>{copy.title}</div>
        {name && <div style={{ fontSize: name.length > 16 ? 34 : 46, color: theme.mascotArmShade }}>{name}</div>}
        {options.has("dates") && <div style={{ color: theme.muted, fontSize: 36 }}>
          {`${date.format(new Date(card.start_day))} – ${date.format(new Date(card.end_day))}`}
        </div>}
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 18 }}>
        <svg width={story ? 520 : 250} height={story ? 560 : 268} viewBox={`0 0 ${treeViewBox.width} ${treeViewBox.height}`}>
          {[...tree.background, ...tree.plant, ...tree.pot].map((shape, index) => shape.kind === "circle"
            ? <circle key={index} cx={shape.cx} cy={shape.cy} r={shape.r} fill={shape.fill} />
            : <path key={index} d={shape.d} fill={shape.fill} stroke={shape.stroke} strokeWidth={shape.width} strokeLinecap="round" />)}
        </svg>
        <div style={{ color: theme.waterStrong, fontSize: story ? 50 : 38 }}>{t.habitTree.stories[card.story_key].title}</div>
      </div>
      {rows.length > 0 && <div style={{ display: "flex", width: "100%", flexDirection: "column", gap: 14 }}>
        {rows.map(row => <div key={row.key} style={{
          display: "flex", alignItems: "center", justifyContent: "space-between", backgroundColor: theme.surface,
          borderRadius: 36, height: story ? 144 : 94, padding: "0 44px", fontSize: story ? 48 : 40,
        }}>
          <span>{row.label}</span>
          <span style={{ color: row.color, fontSize: story ? 84 : 64 }}>{row.value}</span>
        </div>)}
      </div>}
      <div style={{ display: "flex", width: "100%", alignItems: "center", justifyContent: "space-between" }}>
        <span style={{ color: theme.mascotInk, fontSize: 44 }}>{t.brand}</span>
        <span style={{ color: theme.waterStrong, fontSize: 32 }}>{card.homepage_url}</span>
      </div>
    </div>,
    { width: 1080, height: story ? 1920 : 1080, headers },
  );
}
