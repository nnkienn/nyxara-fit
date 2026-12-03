import { GettingStarted, guideMetadata } from "@/modules/home/pages/getting-started";

export const metadata = guideMetadata("en");

// nnkienn: hướng dẫn tiếng Anh dùng chung bố cục công khai
export default function GuidePage() {
  return <GettingStarted locale="en" />;
}
