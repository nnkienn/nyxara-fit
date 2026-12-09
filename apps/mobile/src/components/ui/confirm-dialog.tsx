import { useEffect, useRef, useState } from "react";
import { Modal, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, useFitStyles } from "./primitives";
import { useReduceMotion } from "@/components/a11y/system";
import { useFitAppearance } from "./appearance";
import { Text } from "./typography";

type ConfirmResult = "confirmed" | "cancelled" | "dismissed";
type Confirmation = {
  title: string;
  detail?: string;
  cancelLabel: string;
  actionLabel: string;
  destructive?: boolean;
  large?: boolean;
};

// nnkienn: đặt Hủy trước hành động và giữ vùng đọc trong hộp thoại native
export function ConfirmDialog({ request, onResult, onDismiss }: {
  request: Confirmation | undefined;
  onResult: (result: ConfirmResult) => void;
  onDismiss: () => void;
}) {
  const styles = useFitStyles();
  const { theme } = useFitAppearance();
  const reduce = useReduceMotion();
  const { top, bottom } = useSafeAreaInsets();
  return <Modal transparent animationType={reduce ? "none" : "fade"} visible={!!request} onRequestClose={() => onResult("dismissed")} onDismiss={onDismiss}>
    {request && <View accessibilityViewIsModal onAccessibilityEscape={() => onResult("dismissed")}
      style={{ flex: 1, backgroundColor: theme.ink + "8c" }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 16,
        paddingTop: top + 16, paddingBottom: bottom + 16 }}>
        <View style={[styles.panel, { width: "100%", maxWidth: 480, alignSelf: "center" }]}>
          <Text accessibilityRole="header" style={request.large ? styles.title : styles.header}>{request.title}</Text>
          {request.detail && <Text style={request.large ? styles.simpleBody : styles.body}>{request.detail}</Text>}
          <Button title={request.cancelLabel} variant="secondary" large={request.large}
            onPress={() => onResult("cancelled")} />
          <Button title={request.actionLabel} variant={request.destructive ? "destructive" : "primary"}
            large={request.large} onPress={() => onResult("confirmed")} />
        </View>
      </ScrollView>
    </View>}
  </Modal>;
}

// nnkienn: trả đúng một kết quả sau khi đóng, cả khi màn hình bị gỡ
export function useConfirmDialog() {
  const [request, setRequest] = useState<Confirmation>();
  const pending = useRef<{ resolve: (result: ConfirmResult) => void; result?: ConfirmResult }>(undefined);

  useEffect(() => () => {
    pending.current?.resolve("dismissed");
    pending.current = undefined;
  }, []);

  // nnkienn: chặn hai yêu cầu xác nhận chồng lên nhau trong cùng luồng
  function confirm(next: Confirmation): Promise<ConfirmResult> {
    if (pending.current) return Promise.resolve("dismissed");
    return new Promise(resolve => {
      pending.current = { resolve };
      setRequest(next);
    });
  }

  // nnkienn: tránh mở camera hoặc màn hình khác khi iOS còn đang đóng hộp thoại
  function finish() {
    const current = pending.current;
    if (!current?.result) return;
    pending.current = undefined;
    current.resolve(current.result);
  }

  // nnkienn: phân biệt chọn Hủy với đóng bằng nút Back
  function close(result: ConfirmResult) {
    if (!pending.current || pending.current.result) return;
    pending.current.result = result;
    setRequest(undefined);
    if (Platform.OS !== "ios") finish();
  }

  return [confirm, <ConfirmDialog request={request} onResult={close} onDismiss={finish} />] as const;
}
