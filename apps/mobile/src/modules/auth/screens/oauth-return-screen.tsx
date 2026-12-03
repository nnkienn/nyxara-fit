import { useLanguage } from "@/components/localization/language";
import { Notice, Screen } from "@/components/ui/primitives";

// nnkienn: hiện trạng thái trong khi phiên OAuth đang trở về ứng dụng
export default function OAuthReturn() {
  const { t } = useLanguage();
  return <Screen><Notice text={t.security.providerWaiting} /></Screen>;
}
