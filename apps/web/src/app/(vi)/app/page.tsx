import type { Metadata } from "next";
import { standard as t } from "@nyxara-fit/shared";
import FitPage from "@/modules/home/pages/home-page";

export const metadata: Metadata = { title: t.home, robots: { index: false } };
export default FitPage;
