import { useEffect, useState } from "react";
import { View } from "react-native";
import { apiData, type components } from "@nyxara-fit/shared";
import { nativeApi, nativeError } from "@/client/api";
import { useLanguage } from "@/components/localization/language";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button, ButtonSurface, Notice, Screen, useFitStyles } from "@/components/ui/primitives";
import { Text } from "@/components/ui/typography";

type MemoryField = components["schemas"]["MemoryField"];

// nnkienn: xem và xác nhận một lựa chọn sở thích trong Cài đặt Expo
export function UserMemorySettings({ simple }: { simple: boolean }) {
  const { t, easy } = useLanguage();
  const copy = t.memory;
  const styles = useFitStyles();
  const [confirm, dialog] = useConfirmDialog();
  const [fields, setFields] = useState<MemoryField[]>();
  const [kind, setKind] = useState<MemoryField["kind"]>();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const field = fields?.find(item => item.kind === kind);
  const body = simple ? styles.simpleBody : styles.body;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setError("");
    void nativeApi.GET("/profiles/me/user-memory", { signal }).then(apiData).then(result => {
      if (!signal.aborted) setFields(result);
    }).catch(failure => { if (!signal.aborted) setError(nativeError(failure, t)); });
    return () => controller.abort();
  }, [attempt, t]);

  // nnkienn: tên miền chọn lấy từ chữ giao diện hoặc danh mục backend
  function label(item: MemoryField, key: string | null) {
    if (!key) return copy.empty;
    const languageLabel = item.kind === "usual_dish" ? undefined : copy.values[key as keyof typeof copy.values];
    return languageLabel ?? item.options.find(option => option.value === key)?.name ?? copy.unavailable;
  }

  // nnkienn: áp lựa chọn trên app sau xác nhận của người dùng và phản hồi từ API
  async function save(item: MemoryField) {
    const action = value ? copy.save : copy.remove;
    const result = await confirm({
      title: value ? copy.confirm : copy.confirmRemove,
      detail: label(item, value || item.value || null),
      cancelLabel: t.journal.cancel, actionLabel: action, large: simple, destructive: !value && !simple,
    });
    if (result !== "confirmed") return;
    setBusy(true);
    setError("");
    try {
      const updated = apiData(await nativeApi.PUT("/profiles/me/user-memory/{kind}", {
        params: { path: { kind: item.kind } }, body: { value: value || null },
      }));
      setFields(updated);
      setEditing(false);
      setSaved(true);
    } catch (failure) {
      setError(nativeError(failure, t));
    } finally {
      setBusy(false);
    }
  }

  const choices = editing && field
    ? [{ key: "", label: field.value ? copy.remove : copy.empty },
        ...field.options.map(option => ({ key: option.value, label: label(field, option.value) }))]
    : fields?.map(item => ({
      key: item.kind, label: copy.fields[item.kind], detail: label(item, item.value ?? null),
    }));
  const title = editing && field ? copy.fields[field.kind] : simple ? easy.memory.title : copy.title;

  return <Screen>
    {dialog}
    <Text accessibilityRole="header" style={styles.title}>{title}</Text>
    {error ? <Notice text={error} alert large={simple} /> : null}
    {saved && <Notice text={copy.saved} large={simple} />}
    {!fields ? (error ? <Button title={t.retry} large={simple} onPress={() => setAttempt(current => current + 1)} />
      : <Notice text={t.loading} large={simple} />) : <>
      {!editing && <Text style={body}>{simple ? easy.memory.choose : copy.choose}</Text>}
      <View accessibilityRole="radiogroup" accessibilityLabel={title} style={styles.row}>
        {choices?.map(choice => {
          const selected = (editing ? value : kind) === choice.key;
          return <ButtonSurface key={choice.key} accessibilityRole="radio"
            accessibilityState={{ checked: selected, disabled: busy }} disabled={busy}
            onPress={() => editing ? setValue(choice.key) : setKind(choice.key as MemoryField["kind"])}
            style={[styles.button, styles.secondary, simple && styles.large, selected && styles.controlSelected]}>
            <Text style={body}>{choice.label}</Text>
            {"detail" in choice && <Text style={body}>{choice.detail}</Text>}
          </ButtonSurface>;
        })}
      </View>
      {editing && field ? <Button title={value ? copy.save : copy.remove} large={simple} busy={busy}
        disabled={busy || value === (field.value ?? "")} onPress={() => void save(field)} />
        : <Button title={t.coach.continue} large={simple} disabled={!field} onPress={() => {
          setValue(field?.value ?? "");
          setSaved(false);
          setEditing(true);
        }} />}
    </>}
  </Screen>;
}
