import Image from "next/image";
import Link from "next/link";
import { interfaceCopy,type Locale } from "@nyxara-fit/shared";
import { localizedAlternates,localizedPaths } from "@/app/localized-paths";
import { NavIcon } from "@/components/layout/nav-icon";
import { PublicEntryLink,PublicShell } from "@/components/layout/public-shell";
import { InviteCapture } from "@/modules/auth/components/invite-capture";
import { LandingFitDemo } from "../landing-fit-demo";
import { LandingMascot } from "../landing-mascot";

// nnkienn: giới thiệu lộ trình và hai cách dùng Fit bằng ảnh chụp ứng dụng
export default function LandingPage({ locale }: { locale: Locale }) {
  const { t } = interfaceCopy(locale);
  const copy = t.entry;
  const { nutrition, getApp } = copy;
  const guide = localizedPaths.guide[locale];
  const url = localizedAlternates("home", locale)?.canonical;
  const schema = url && JSON.stringify({
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: t.brand,
    url,
    inLanguage: locale,
  }).replace(/</g, "\\u003c");

  return <PublicShell locale={locale}>
    <InviteCapture />
    {schema && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: schema }} />}
    <section className="landing-hero" aria-labelledby="landing-title">
      <div className="landing-wrap hero-layout">
        <div className="hero-copy">
          <h1 id="landing-title">{copy.heroTitle} <span>{copy.heroTitleEnd}</span></h1>
          <p className="hero-description">{copy.description}</p>
          <div className="hero-actions">
            <PublicEntryLink locale={locale} label={copy.startPlan} />
            <a href="#features" className="secondary">{copy.previewPlan}</a>
          </div>
        </div>
        <Image className="hero-photo" src="/images/nyxara-fit-gym-workout.webp" alt={copy.image}
          width={1440} height={1080} preload sizes="(max-width: 760px) 94vw, (max-width: 1240px) 51vw, 620px" />
      </div>
    </section>

    <section id="features" className="landing-wrap landing-split product-tour" aria-labelledby="feature-title">
      <div className="landing-section-copy">
        <h2 id="feature-title" className="landing-section-title">{copy.fit}</h2>
        <p>{copy.fitBody}</p>
        <ol className="tour-steps">
          {copy.workflow.map(({ title, text }) => <li key={title}><h3>{title}</h3><p>{text}</p></li>)}
        </ol>
        <Link href={guide} className="landing-text-link">{copy.guide}</Link>
      </div>
      {/* nnkienn: dùng ảnh minh họa lộ trình đúng ngôn ngữ đang xem */}
      <div className="workout-preview">
        <Image className="landing-screenshot"
          src={locale === "en" ? "/images/product-week-en.webp" : "/images/product-week.webp"}
          alt={copy.screenshots.week}
          width={780} height={locale === "en" ? 1387 : 1688} sizes="(max-width: 400px) 76vw, 300px" />
      </div>
    </section>

    <section id="nutrition" className="landing-wrap landing-split nutrition-section" aria-labelledby="nutrition-title">
      <div className="nutrition-media">
        <Image className="nutrition-bowl" src="/images/nyxara-fit-nutrition-bowl.webp" alt={nutrition.bowlPhoto}
          width={1200} height={1200} sizes="(max-width: 520px) 48vw, (max-width: 900px) 310px, (max-width: 1234px) 27vw, 320px" />
        {/* nnkienn: dùng ảnh nhật ký dinh dưỡng đúng ngôn ngữ đang xem */}
        <Image className="landing-screenshot"
          src={locale === "en" ? "/images/product-journal-en.webp" : "/images/product-journal.webp"}
          alt={copy.screenshots.journal}
          width={780} height={locale === "en" ? 1387 : 1688} sizes="(max-width: 520px) 44vw, (max-width: 900px) 220px, (max-width: 1234px) 18vw, 220px" />
      </div>
      <div className="landing-section-copy">
        <h2 id="nutrition-title" className="landing-section-title">{nutrition.title}</h2>
        <p>{nutrition.body}</p>
        <ul className="nutrition-macros" role="list">
          <li>{t.plan.protein}</li>
          <li>{t.plan.carbs}</li>
          <li>{t.plan.fat}</li>
        </ul>
        <div className="portion-example">
          <p>{nutrition.portionSample}</p>
          <dl>
            <div><dt>{nutrition.oneServing}</dt><dd>{nutrition.oneCalories} <small>{t.plan.calorieUnit}</small></dd></div>
            <div><dt>{nutrition.twoServings}</dt><dd>{nutrition.twoCalories} <small>{t.plan.calorieUnit}</small></dd></div>
          </dl>
        </div>
        <Link href={guide + "#calo-va-khau-phan"} className="landing-text-link">{nutrition.readGuide}</Link>
      </div>
    </section>

    <div className="landing-demo">
      <LandingFitDemo copy={copy.fitDemo} />
    </div>

    <section id="app" className="landing-wrap app-download" aria-labelledby="app-title">
      <div className="app-download-copy">
        <h2 id="app-title" className="landing-section-title">{getApp.title}</h2>
        <p>{getApp.body}</p>
        <p className="app-download-note">{getApp.webNote}</p>
      </div>
      {/* nnkienn: mỗi cửa hàng một khung cỡ mã QR; khi app lên Google Play và App Store thì đặt mã QR và link thật vào đúng khung này */}
      <ul className="store-slots" role="list">
        {[getApp.stores.play, getApp.stores.apple].map(store => <li key={store}>
          <span className="store-qr" aria-hidden="true"><NavIcon name="qr" /></span>
          <strong>{store}</strong>
          <small>{getApp.soon}</small>
        </li>)}
      </ul>
    </section>

    <section id="questions" className="landing-wrap faq-section" aria-labelledby="faq-title">
      <div className="landing-section-copy">
        <h2 id="faq-title" className="landing-section-title">{copy.faq}</h2>
        <Link href={localizedPaths.faq[locale]} className="landing-text-link">{copy.faqHub.viewAll}</Link>
      </div>
      <div>{copy.faqs.map(({ question, answer }) =>
        <details key={question}>
          <summary>{question}<NavIcon name="chevronDown" /></summary>
          <p>{answer}</p>
        </details>)}</div>
    </section>

    <section className="landing-close">
      <div className="landing-wrap landing-close-inner">
        <LandingMascot className="landing-close-mascot" sizes="(max-width: 430px) 54px, 112px" />
        <h2 className="landing-section-title">{copy.close}</h2>
        <PublicEntryLink locale={locale} label={copy.startPlan} />
      </div>
    </section>
  </PublicShell>;
}
