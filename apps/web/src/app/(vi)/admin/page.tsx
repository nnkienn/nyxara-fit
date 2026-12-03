import type { Metadata } from "next";
import { standard as t } from "@nyxara-fit/shared";
import AdminPage from "@/modules/admin/pages/admin-page";

export const metadata: Metadata = { title: t.admin.title, robots: { index: false } };
export default AdminPage;
