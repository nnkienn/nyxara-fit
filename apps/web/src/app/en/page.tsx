import { landingMetadata } from "@/modules/home/landing-metadata";
import LandingPage from "@/modules/home/pages/landing-page";

export const metadata = landingMetadata("en");

// nnkienn: trang chủ tiếng Anh có thể mở trực tiếp
export default function HomePage() {
  return <LandingPage locale="en" />;
}
