import { CameraView } from "expo-camera";
import { useRef, useState } from "react";
import { View } from "react-native";
import { useLanguage } from "@/components/localization/language";
import { Button, Notice, useFitStyles } from "@/components/ui/primitives";

// nnkienn: chụp một ảnh đã nén, tắt tùy chọn EXIF và chỉ gửi sau khi chủ động bấm chụp
export function JournalCamera({ onCapture, onClose }: { onCapture: (base64: string) => void; onClose: () => void }) {
  const styles = useFitStyles();
  const { t } = useLanguage();
  const camera = useRef<CameraView>(null);
  const capturing = useRef(false);
  const [ready, setReady] = useState(false);
  const [pictureSize, setPictureSize] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // nnkienn: chọn cỡ chụp nhỏ nhất có cạnh ngắn ≥ 720 px để ảnh tải lên nhẹ; máy chủ còn thu về 768 px
  async function cameraReady() {
    try {
      const sizes = await camera.current?.getAvailablePictureSizesAsync() ?? [];
      const small = sizes.map(size => ({ size, match: /(\d+)x(\d+)/.exec(size) }))
        .filter(item => item.match && Math.min(Number(item.match[1]), Number(item.match[2])) >= 720)
        .sort((a, b) => Number(a.match![1]) * Number(a.match![2]) - Number(b.match![1]) * Number(b.match![2]));
      setPictureSize(small[0]?.size);
    } catch {
      setPictureSize(undefined);
    }
    setReady(true);
  }

  // nnkienn: kiểm tra ảnh theo giới hạn API trước khi gửi
  async function takePhoto() {
    if (!camera.current || !ready || capturing.current) return;
    capturing.current = true;
    setBusy(true);
    setError("");
    try {
      const photo = await camera.current.takePictureAsync({ base64: true, exif: false, quality: .55 });
      if (!photo?.base64 || (photo.width * photo.height) > 16_000_000 || photo.base64.length > Math.floor(5 * 1024 * 1024 / 3) * 4) {
        setError(t.journal.photoInvalid);
        return;
      }
      onCapture(photo.base64);
    } catch {
      setError(t.journal.photoInvalid);
    } finally {
      setBusy(false);
      capturing.current = false;
    }
  }

  return <View style={styles.row}>
    <CameraView ref={camera} style={{ height: 250, borderRadius: 12, overflow: "hidden" }}
      pictureSize={pictureSize} onCameraReady={() => { void cameraReady(); }} onMountError={() => setError(t.journal.photoInvalid)} />
    {!!error && <Notice text={error} alert />}
    <Button title={t.journal.takePhoto} onPress={takePhoto} disabled={!ready || busy} />
    <Button title={t.journal.cancel} onPress={onClose} disabled={busy} variant="secondary" />
  </View>;
}
