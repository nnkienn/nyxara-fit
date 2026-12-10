import { CameraView } from "expo-camera";
import { randomUUID } from "expo-crypto";
import { File } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { useRef, useState } from "react";
import { View } from "react-native";
import { useLanguage } from "@/components/localization/language";
import { Button, Notice, useFitStyles } from "@/components/ui/primitives";
import { deletePhoto, journalPhoto } from "../services/offline-store";

// nnkienn: nén ảnh trong app, giữ tệp một lần gửi và khóa nút tới khi đã xử lý xong
export function JournalCamera({ onCapture, onClose, disabled, large }: {
  onCapture: (file: File) => Promise<void>; onClose: () => void; disabled?: boolean; large?: boolean;
}) {
  const styles = useFitStyles();
  const { t } = useLanguage();
  const camera = useRef<CameraView>(null);
  const capturing = useRef(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // nnkienn: nhận ảnh trong bộ nhớ, mã hóa WebP bỏ EXIF và chặn tệp vượt 1 MB
  async function takePhoto() {
    if (!camera.current || !ready || capturing.current || disabled) return;
    capturing.current = true;
    setBusy(true);
    setError("");
    let file: File | undefined;
    try {
      const photo = await camera.current.takePictureAsync({ pictureRef: true, exif: false });
      const context = ImageManipulator.manipulate(photo);
      if (Math.max(photo.width, photo.height) > 768) context.resize(photo.width >= photo.height ? { width: 768 } : { height: 768 });
      const rendered = await context.renderAsync();
      const saved = await rendered.saveAsync({ format: SaveFormat.WEBP, compress: .7 });
      file = new File(saved.uri);
      if (file.size > 1_000_000) throw new Error(t.journal.photoInvalid);
      file = journalPhoto(`${randomUUID()}.webp`, file);
      await onCapture(file);
      file = undefined;
    } catch {
      setError(t.journal.photoInvalid);
    } finally {
      if (file) deletePhoto(file);
      setBusy(false);
      capturing.current = false;
    }
  }

  return <View style={styles.row}>
    <CameraView ref={camera} style={{ height: 250, borderRadius: 12, overflow: "hidden" }}
      onCameraReady={() => setReady(true)} onMountError={() => setError(t.journal.photoInvalid)} />
    {!!error && <Notice text={error} alert large={large} />}
    <Button title={t.journal.takePhoto} onPress={takePhoto} large={large} disabled={!ready || busy || disabled} />
    <Button title={t.journal.cancel} onPress={onClose} large={large} disabled={busy} variant="secondary" />
  </View>;
}
