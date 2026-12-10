import Image from "next/image";
import Link from "next/link";
import { interfaceCopy, type Locale } from "@nyxara-fit/shared";
import { localizedAlternates, localizedPaths } from "@/app/localized-paths";
import { NavIcon } from "@/components/layout/nav-icon";
import { PublicEntryLink, PublicShell } from "@/components/layout/public-shell";
import { LandingFitDemo } from "../landing-fit-demo";
import fitMascot from "../../../../../../packages/shared/assets/fit-mascot.png";

// nnkienn: giới thiệu lộ trình và hai cách dùng Fit bằng ảnh chụp ứng dụng
export default function LandingPage({ locale }: { locale: Locale }) {
  const { t } = interfaceCopy(locale);
  const copy = t.entry;
  const { nutrition } = copy;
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
      <div className="workout-preview">
        <Image className="landing-screenshot" src="/images/product-week.webp" alt={copy.screenshots.week}
          width={780} height={1688} sizes="(max-width: 360px) 72vw, 270px" />
      </div>
    </section>

    <section id="nutrition" className="landing-wrap landing-split nutrition-section" aria-labelledby="nutrition-title">
      <div className="nutrition-media">
        <Image className="nutrition-bowl" src="/images/nyxara-fit-nutrition-bowl.webp" alt={nutrition.bowlPhoto}
          width={1200} height={1200} sizes="(max-width: 520px) 48vw, (max-width: 900px) 310px, (max-width: 1234px) 27vw, 320px" />
        <Image className="landing-screenshot" src="/images/product-journal.webp" alt={copy.screenshots.journal}
          width={780} height={1688} sizes="(max-width: 520px) 44vw, (max-width: 900px) 220px, (max-width: 1234px) 18vw, 220px" />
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

    <section id="display" className="landing-wrap mode-preview" aria-labelledby="mode-title">
      <div className="mode-preview-heading">
        <h2 id="mode-title" className="landing-section-title">{copy.modesTitle}</h2>
        <p>{copy.modesBody}</p>
      </div>
      <div className="mode-samples">
        <figure id="standard-preview">
          <figcaption><h3>{copy.standard}</h3><p>{copy.standardBody}</p></figcaption>
          <Image className="landing-screenshot" src="/images/product-today.webp" alt={copy.screenshots.today}
            width={780} height={1688} sizes="(max-width: 352px) 90vw, 272px" />
        </figure>
        <figure id="simple-preview">
          <figcaption><h3>{copy.simple}</h3><p>{copy.simpleBody}</p></figcaption>
          <Image className="landing-screenshot" src="/images/product-simple.webp" alt={copy.screenshots.simple}
            width={780} height={1688} sizes="(max-width: 352px) 90vw, 272px" />
        </figure>
      </div>
    </section>

    <section id="questions" className="landing-wrap faq-section" aria-labelledby="faq-title">
      <h2 id="faq-title" className="landing-section-title">{copy.faq}</h2>
      <div>{copy.faqs.map(({ question, answer }) =>
        <details key={question}>
          <summary>{question}<NavIcon name="chevronDown" /></summary>
          <p>{answer}</p>
        </details>)}</div>
    </section>

    <section className="landing-close">
      <div className="landing-wrap landing-close-inner">
        <Image src={fitMascot} alt="" sizes="(max-width: 430px) 54px, 112px" />
        <h2 className="landing-section-title">{copy.close}</h2>
        <PublicEntryLink locale={locale} label={copy.startPlan} />
      </div>
    </section>
  </PublicShell>;
}
