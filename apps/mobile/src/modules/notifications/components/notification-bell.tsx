import { useCallback, useEffect, useState } from "react";
import { router } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { AppState, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { apiData, type FitTheme, type InboxItem, type ReminderView } from "@nyxara-fit/shared";
import { nativeApi } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { useFitAppearance, useThemeStyle } from "@/components/ui/appearance";
import { Button, ButtonSurface, Icon, useFitStyles } from "@/components/ui/primitives";
import { fitDisplayFont, Text } from "@/components/ui/typography";
import { subscribeReminderView } from "../services/sync";

const readKey = "fit.notifications.inbox-read";

async function loadSeen(): Promise<Set<string>> {
  try {
    const raw = await SecureStore.getItemAsync(readKey);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : []);
  } catch {
    return new Set();
  }
}

async function saveSeen(ids: Set<string>) {
  try {
    await SecureStore.setItemAsync(readKey, JSON.stringify([...ids].slice(-40)));
  } catch {
    // Bỏ qua khi không ghi được bộ nhớ cục bộ.
  }
}

function formatClock(iso: string, locale: string, timeZone: string): string {
  return new Intl.DateTimeFormat(locale, {
    hour: "2-digit", minute: "2-digit", timeZone,
  }).format(new Date(iso));
}

const createBellStyles = (theme: FitTheme) => StyleSheet.create({
  badge: {
    position: "absolute", top: 4, right: 4, minWidth: 16, height: 16, paddingHorizontal: 4,
    borderRadius: 999, backgroundColor: theme.danger, alignItems: "center", justifyContent: "center",
    borderWidth: 2, borderColor: theme.surface,
  },
  badgeText: { color: "#FFFFFF", fontSize: 10, fontWeight: "800", lineHeight: 12 },
  backdrop: {
    flex: 1, backgroundColor: "rgba(17, 24, 39, 0.45)", justifyContent: "flex-end",
  },
  sheet: {
    maxHeight: "78%", borderTopLeftRadius: 24, borderTopRightRadius: 24,
    backgroundColor: theme.surface, borderTopWidth: 1, borderColor: theme.surfaceBorder,
    paddingTop: 14, paddingBottom: 24,
  },
  head: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 18, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: theme.surfaceBorder,
    gap: 10,
  },
  headTitle: { fontFamily: fitDisplayFont, fontSize: 18, fontWeight: "700", color: theme.text },
  headActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  markRead: { paddingHorizontal: 8, paddingVertical: 6 },
  markReadText: { fontSize: 13, fontWeight: "700", color: theme.primaryStrong },
  pushBar: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10,
    paddingHorizontal: 18, paddingVertical: 10, backgroundColor: theme.waterSurface,
    borderBottomWidth: 1, borderBottomColor: theme.surfaceBorder,
  },
  pushBarText: { flex: 1, fontSize: 13, color: theme.text },
  pushBarLink: { fontSize: 13, fontWeight: "700", color: theme.waterStrong },
  list: { maxHeight: 360 },
  item: {
    flexDirection: "row", alignItems: "flex-start", gap: 12, paddingHorizontal: 18, paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: theme.surfaceBorder,
  },
  itemUnread: { backgroundColor: theme.accent },
  itemIcon: {
    width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center",
    backgroundColor: theme.background,
  },
  itemIconWater: { backgroundColor: theme.waterSurface },
  itemIconMeal: { backgroundColor: theme.accent },
  itemBody: { flex: 1, gap: 4 },
  itemTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  itemTitle: { flex: 1, fontSize: 15, fontWeight: "700", color: theme.text },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.primary },
  itemCopy: { fontSize: 13, lineHeight: 19, color: theme.muted },
  itemMeta: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 2 },
  chip: { fontSize: 12, fontWeight: "700", color: theme.muted },
  chipDue: { color: theme.danger },
  cta: { fontSize: 12, fontWeight: "700", color: theme.primaryStrong },
  empty: { alignItems: "center", paddingHorizontal: 24, paddingVertical: 28, gap: 6 },
  emptyIcon: {
    width: 44, height: 44, borderRadius: 16, alignItems: "center", justifyContent: "center",
    backgroundColor: theme.accent, marginBottom: 4,
  },
  emptyTitle: { fontSize: 15, fontWeight: "700", color: theme.text, textAlign: "center" },
  emptyHint: { fontSize: 13, color: theme.muted, textAlign: "center" },
  footer: { paddingHorizontal: 18, paddingTop: 12 },
});

// nnkienn: nút chuông trên thanh đầu Expo mở hộp thông báo nhanh hôm nay
export function NotificationBell() {
  const { t, locale } = useLanguage();
  const copy = t.settings.reminders;
  const { theme } = useFitAppearance();
  const styles = useFitStyles();
  const bell = useThemeStyle(createBellStyles);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<ReminderView>();
  const [seen, setSeen] = useState<Set<string>>(() => new Set());

  const load = useCallback(async () => {
    try {
      const next = apiData(await nativeApi.GET("/me/notification-preferences"));
      setView(next);
    } catch {
      // Giữ trạng thái hiện tại khi ngoại tuyến hoặc chưa hoàn tất hồ sơ.
    }
  }, []);

  useEffect(() => {
    void loadSeen().then(setSeen);
    void load();
    const unsub = subscribeReminderView(next => { if (next) setView(next); });
    const appSub = AppState.addEventListener("change", state => {
      if (state === "active") void load();
    });
    return () => { unsub(); appSub.remove(); };
  }, [load]);

  const items = view?.inbox ?? [];
  const unreadCount = items.filter(item => !seen.has(item.id)).length;

  function markRead(id?: string) {
    const next = new Set(seen);
    if (id) next.add(id);
    else items.forEach(item => next.add(item.id));
    setSeen(next);
    void saveSeen(next);
  }

  function openDestination(item: InboxItem) {
    markRead(item.id);
    setOpen(false);
    if (item.destination === "workout") router.navigate("/workout");
    else if (item.destination === "journal_water") router.navigate({ pathname: "/journal", params: { entry: "water" } });
    else if (item.destination === "journal_meal") router.navigate({ pathname: "/journal", params: { entry: "meal" } });
    else router.navigate("/");
  }

  const label = unreadCount > 0
    ? `${copy.bellLabel} · ${copy.bellUnread.replace("{count}", String(unreadCount))}`
    : copy.bellLabel;

  return <>
    <ButtonSurface accessibilityLabel={label} onPress={() => { setOpen(true); void load(); }} style={styles.iconButton}>
      <Icon name="bell" color={theme.text} />
      {unreadCount > 0 && <View style={bell.badge} accessibilityElementsHidden>
        <Text style={bell.badgeText}>{unreadCount > 9 ? "9+" : unreadCount}</Text>
      </View>}
    </ButtonSurface>

    <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
      <Pressable style={bell.backdrop} onPress={() => setOpen(false)}>
        <Pressable style={bell.sheet} onPress={event => event.stopPropagation()}>
          <View style={bell.head}>
            <Text accessibilityRole="header" style={bell.headTitle}>{copy.inboxTitle}</Text>
            <View style={bell.headActions}>
              {unreadCount > 0 && <ButtonSurface style={bell.markRead} onPress={() => markRead()}>
                <Text style={bell.markReadText}>{copy.inboxMarkRead}</Text>
              </ButtonSurface>}
              <ButtonSurface accessibilityLabel={t.journal.cancel} onPress={() => setOpen(false)} style={styles.iconButton}>
                <Icon name="close" size={18} color={theme.text} />
              </ButtonSurface>
            </View>
          </View>

          {view && (!view.enabled || !view.this_device) && <View style={bell.pushBar}>
            <Text style={bell.pushBarText}>{copy.inboxPushOff}</Text>
            <ButtonSurface onPress={() => { setOpen(false); router.push("/notifications"); }}>
              <Text style={bell.pushBarLink}>{copy.inboxPushEnable}</Text>
            </ButtonSurface>
          </View>}

          {items.length > 0 ? <ScrollView style={bell.list}>
            {items.map(item => {
              const unread = !seen.has(item.id);
              const isWater = item.missing === "water";
              const iconName = item.kind === "workout" ? "workout" : isWater ? "water" : "meal";
              const iconColor = item.kind === "workout" ? theme.primaryStrong : isWater ? theme.waterStrong : theme.carbs;
              const cta = item.destination === "workout" ? copy.inboxActionWorkout
                : item.destination === "journal_water" ? copy.inboxActionWater : copy.inboxActionMeal;
              const timeText = item.at && view
                ? copy.inboxScheduled.replace("{time}", formatClock(item.at, locale, view.timezone))
                : "";
              return <ButtonSurface key={item.id} onPress={() => openDestination(item)}
                style={[bell.item, unread && bell.itemUnread]}>
                <View style={[bell.itemIcon, isWater && bell.itemIconWater, !isWater && item.kind === "daily_checkin" && bell.itemIconMeal]}>
                  <Icon name={iconName} size={20} color={iconColor} />
                </View>
                <View style={bell.itemBody}>
                  <View style={bell.itemTop}>
                    <Text style={bell.itemTitle}>{item.title}</Text>
                    {unread && <View style={bell.unreadDot} />}
                  </View>
                  <Text style={bell.itemCopy}>{item.body}</Text>
                  <View style={bell.itemMeta}>
                    <Text style={[bell.chip, item.due && bell.chipDue]}>
                      {item.due ? copy.inboxDue : timeText}
                    </Text>
                    <Text style={bell.cta}>{cta} ›</Text>
                  </View>
                </View>
              </ButtonSurface>;
            })}
          </ScrollView> : <View style={bell.empty}>
            <View style={bell.emptyIcon}>
              <Icon name="check" size={22} color={theme.primaryStrong} />
            </View>
            <Text style={bell.emptyTitle}>{copy.inboxEmpty}</Text>
            <Text style={bell.emptyHint}>{copy.inboxEmptyHint}</Text>
          </View>}

          <View style={bell.footer}>
            <Button title={copy.inboxSettings} variant="secondary"
              onPress={() => { setOpen(false); router.push("/notifications"); }} />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  </>;
}
