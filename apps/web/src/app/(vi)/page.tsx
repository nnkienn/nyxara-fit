import { landingMetadata } from "@/modules/home/landing-metadata";
import LandingPage from "@/modules/home/pages/landing-page";

export const metadata = landingMetadata("vi");

// nnkienn: điểm vào trang chủ tiếng Việt
export default function HomePage() {
  return <LandingPage locale="vi" />;
}
