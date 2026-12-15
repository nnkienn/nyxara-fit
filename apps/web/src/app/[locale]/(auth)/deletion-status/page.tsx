import { Suspense } from "react";
import DeletionStatusPage from "@/modules/account/pages/deletion-status";

// nnkienn: route công khai cho URL tra cứu trạng thái xóa dữ liệu từ Meta
export default function DeletionStatusRoute() {
  return <Suspense><DeletionStatusPage /></Suspense>;
}
