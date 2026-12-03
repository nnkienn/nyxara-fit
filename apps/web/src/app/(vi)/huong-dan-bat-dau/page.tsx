import { GettingStarted, guideMetadata } from "@/modules/home/pages/getting-started";

export const metadata = guideMetadata("vi");

// nnkienn: giữ URL hiện có của hướng dẫn tiếng Việt
export default function GuidePage() {
  return <GettingStarted locale="vi" />;
}
