import { useState } from "react";
import { Share, Switch, TextInput, View } from "react-native";
import { apiData, type components } from "@nyxara-fit/shared";
import { nativeApiForProfile, nativeError } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { Button, Notice, useFitStyles } from "@/components/ui/primitives";
import { Text } from "@/components/ui/typography";

type Card = components["schemas"]["WeeklyCard"];

// nnkienn: chỉ tải thẻ chính chủ sau khi mở chia sẻ ở báo cáo tiêu chuẩn
export function WeeklyShare({ profileId, day }: { profileId: string; day: string }) {
  const { t } = useLanguage();
  const [card, setCard] = useState<Card>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // nnkienn: lấy đúng kỳ báo cáo đang xem bằng phiên gắn với hồ sơ
  async function open() {
    setBusy(true);
    setError("");
    try {
      const result = await nativeApiForProfile(profileId).GET("/profiles/me/weekly-card", { params: { query: { day } } });
      setCard(apiData(result));
    } catch (failure) {
      setError(nativeError(failure, t));
    } finally {
      setBusy(false);
    }
  }

  return card ? <ShareOptions profileId={profileId} card={card} close={() => setCard(undefined)} /> : <>
    {error && <Notice text={error} alert />}
    <Button title={t.shareWeek.open} variant="water" busy={busy} onPress={open} />
  </>;
}

// nnkienn: chỉ chia sẻ đúng những dòng đã xem trước, không lưu tên vào hồ sơ
function ShareOptions({ profileId, card, close }: { profileId: string; card: Card; close: () => void }) {
  const { t, locale } = useLanguage();
  const copy = t.shareWeek;
  const styles = useFitStyles();
  const [show, setShow] = useState({ dates: true, workouts: true, streak: true, meals: false, name: false });
  const [name, setName] = useState("");
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const date = new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
  const message = [
    copy.title,
    show.name && name.trim(),
    show.dates && `${date.format(new Date(card.start_day))} – ${date.format(new Date(card.end_day))}`,
    show.workouts && `${t.journal.workouts} · ${card.completed_workouts}`,
    show.streak && `${copy.streak} · ${card.workout_streak_weeks}`,
    show.meals && `${t.nutrition.inTarget} · ${card.days_in_target}`,
    `${t.habitTree.title} · ${t.habitTree.stories[card.story_key].title}`,
    `${t.brand} · ${card.homepage_url}`,
  ].filter(Boolean).join("\n");

  // nnkienn: giữ lựa chọn khi người dùng hủy hoặc hệ thống báo lỗi
  async function share() {
    setBusy(true);
    setFailed(false);
    try {
      const result = await Share.share({ message });
      if (result.action === Share.sharedAction) {
        void nativeApiForProfile(profileId).POST("/profiles/{profile_id}/events", {
          params: { path: { profile_id: profileId } }, body: { kind: "card_shared" },
        }).catch(() => undefined);
        close();
      }
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <Text accessibilityRole="header" style={styles.header}>{copy.preview}</Text>
    {(Object.keys(show) as (keyof typeof show)[]).map(key => <View key={key}
      style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 }}>
      <Text style={[styles.body, { flex: 1 }]}>{copy.fields[key]}</Text>
      <Switch accessibilityLabel={copy.fields[key]} value={show[key]} disabled={busy}
        onValueChange={value => setShow({ ...show, [key]: value })} />
    </View>)}
    {show.name && <TextInput style={styles.input} accessibilityLabel={copy.name} placeholder={copy.name}
      value={name} maxLength={24} editable={!busy} onChangeText={setName} />}
    <View style={styles.welcome}><Text style={styles.body}>{message}</Text></View>
    {failed && <Notice text={copy.failed} alert />}
    <Button title={copy.share} onPress={share} busy={busy} disabled={show.name && !name.trim()} />
    <Button title={t.journal.cancel} variant="secondary" disabled={busy} onPress={close} />
  </>;
}
