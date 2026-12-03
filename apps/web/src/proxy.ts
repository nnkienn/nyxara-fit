import createMiddleware from "next-intl/middleware";
import { guidePathnames } from "./app/localized-paths";
import { routing } from "./i18n/routing";

export default createMiddleware({
  ...routing,
  alternateLinks: false,
  pathnames: { "/getting-started": guidePathnames },
});

export const config = {
  matcher: ["/((?!api(?:/|$)|_next(?:/|$)|.*\\..*).*)"],
};
