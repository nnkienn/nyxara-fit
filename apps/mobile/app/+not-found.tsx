import { RouteUnavailable } from "@/components/navigation/route-unavailable";

// nnkienn: dùng màn báo lỗi chung cho đường dẫn Expo không khớp
export default function NotFound() {
  return <RouteUnavailable safeTop />;
}
