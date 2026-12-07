import Image from "next/image";
import Link from "next/link";
import { interfaceCopy, type Locale } from "@nyxara-fit/shared";
import { localizedAlternates, localizedPaths } from "@/app/localized-paths";
import { PublicEntryLink, PublicShell } from "@/components/layout/public-shell";
import { LandingMotion } from "../landing-motion";
import { LandingFitDemo } from "../landing-fit-demo";
import fitMascot from "../../../../../../packages/shared/assets/fit-mascot.png";

// nnkienn: trang công khai trình bày cách tập và trải nghiệm đổi chế độ hiển thị
export default function LandingPage({ locale }: { locale: Locale }) {
  const { t, easy } = interfaceCopy(locale);
  const copy = t.entry;
  const nutrition = copy.nutrition;
  const coachGuide = copy.coachGuide;
  const url = localizedAlternates("home", locale)?.canonical;
  const schema = url && JSON.stringify({
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: t.brand,
    url,
    inLanguage: locale,
  }).replace(/</g, "\\u003c");

  return <PublicShell locale={locale}>
    <LandingMotion />
    {schema && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: schema }} />}
    <section className="landing-hero" aria-labelledby="landing-title">
      <div className="landing-wrap hero-layout">
        <div className="hero-copy">
          <h1 id="landing-title"><span>{copy.heroTitle}</span> <span>{copy.heroAccent}</span></h1>
          <p className="hero-description">{copy.description}</p>
          <div className="hero-actions">
            <PublicEntryLink locale={locale} label={copy.startPlan} />
            <Link href="#fit-demo" className="landing-text-link">{copy.fitDemo.play}<span aria-hidden="true">↘</span></Link>
          </div>
          <p className="hero-age">{copy.age}</p>
        </div>
        <figure className="hero-stage" data-fit-orbit>
          <div className="hero-composition">
            <Image className="hero-mascot" src={fitMascot} alt="" preload sizes="(max-width: 760px) 39vw, 310px" />
            <div className="hero-preview">
              <h2>{t.dashboard.today}</h2>
              <div className="hero-energy">
                <span>{nutrition.daily}</span>
                <strong>{nutrition.energy} <small>{t.plan.calorieUnit}</small></strong>
              </div>
              <div className="hero-preview-row">
                <Image src="/images/dashboard-nutrition.webp" alt="" width={58} height={58} />
                <div><strong>{copy.nutritionNav}</strong><span>{nutrition.oneServing} · {nutrition.oneCalories} {t.plan.calorieUnit}</span></div>
              </div>
              <div className="hero-preview-row">
                <div><strong>{copy.planPreview}</strong><span>{copy.guideExample}</span></div>
              </div>
            </div>
          </div>
          <figcaption>{nutrition.example}</figcaption>
        </figure>
      </div>
    </section>

    <section id="features" className="landing-wrap product-tour" aria-labelledby="feature-title">
      <div className="tour-copy" data-fit-reveal>
        <h2 id="feature-title">{copy.fit}</h2>
        <p>{copy.fitBody}</p>
        <div className="workout-image">
          <Image src="/images/nyxara-fit-gym-workout.webp" alt={copy.image}
            width={1440} height={1080} quality={90} sizes="(max-width: 760px) 94vw, 520px" />
        </div>
        <Link href={localizedPaths.guide[locale]} className="landing-text-link">{copy.guide}</Link>
      </div>

      <fieldset id="display" className="mode-preview" data-fit-reveal>
        <legend className="sr-only">{copy.preview}</legend>
        <div className="mode-preview-heading">
          <h2>{copy.modesTitle}</h2>
          <p>{copy.modesBody}</p>
        </div>
        <div className="mode-switch">
          <label><input className="sr-only" name="preview-mode" type="radio" value="standard" defaultChecked aria-controls="standard-preview" />{copy.standard}</label>
          <label><input className="sr-only" name="preview-mode" type="radio" value="simple" aria-controls="simple-preview" />{copy.simple}</label>
        </div>
        <div className="mode-samples">
          <div className="mode-sample mode-standard" id="standard-preview">
            <p className="mode-sample-label">{copy.sampleSchedule}</p>
            <h3>{copy.planPreview}</h3>
            <ul className="mode-calendar" aria-hidden="true">
              {copy.sampleWeek.map((day, index) => <li key={day} data-day={index === 0 ? "today" : undefined}>{day}</li>)}
            </ul>
            <div className="mode-workout">
              <p>{copy.todayPreview}</p>
              <strong>{copy.guideExample}</strong>
              <span>{copy.homeSetting}</span>
            </div>
          </div>
          <div className="mode-sample mode-simple" id="simple-preview">
            <p className="mode-sample-label">{copy.sampleSchedule}</p>
            <h3>{easy.home}</h3>
            <p className="mode-sample-exercise">{copy.guideExample}</p>
            <span className="mode-sample-action">{easy.start}</span>
          </div>
        </div>
      </fieldset>
      <ol className="tour-steps">
        {copy.workflow.map(({ title, text }) => <li key={title} data-fit-reveal><h3>{title}</h3><p>{text}</p></li>)}
      </ol>
    </section>

    <section id="nutrition" className="landing-wrap nutrition-section" aria-labelledby="nutrition-title">
      <div className="nutrition-image" data-fit-reveal>
        <Image src="/images/nyxara-fit-meal-prep.webp" alt={nutrition.photo}
          width={1440} height={1080} quality={90} sizes="(max-width: 760px) 94vw, 620px" />
      </div>
      <div className="nutrition-copy" data-fit-reveal>
        <h2 id="nutrition-title">{nutrition.title}</h2>
        <p>{nutrition.body}</p>
        <div className="portion-example">
          <p>{nutrition.portionSample}</p>
          <dl>
            <div><dt>{nutrition.oneServing}</dt><dd>{nutrition.oneCalories} <span>{t.plan.calorieUnit}</span></dd></div>
            <div><dt>{nutrition.twoServings}</dt><dd>{nutrition.twoCalories} <span>{t.plan.calorieUnit}</span></dd></div>
          </dl>
        </div>
        <Link href={localizedPaths.guide[locale] + "#calo-va-khau-phan"} className="landing-text-link">{nutrition.readGuide}</Link>
      </div>
    </section>

    <LandingFitDemo copy={copy.fitDemo} />

    <section className="coach-guide-section" aria-labelledby="coach-guide-title">
      <div className="landing-wrap coach-guide-layout">
        <div className="coach-guide-image" data-fit-reveal>
          <Image src="/images/nyxara-fit-together.webp" alt={coachGuide.image} width={1080} height={1350}
            quality={90} sizes="(max-width: 450px) 94vw, 420px" />
        </div>
        <div className="coach-guide-copy" data-fit-reveal>
          <h2 id="coach-guide-title">{coachGuide.title}</h2>
          <p>{coachGuide.body}</p>
          <Link href={localizedPaths.guide[locale]} className="secondary">{coachGuide.action}</Link>
        </div>
      </div>
    </section>

    <section id="questions" className="landing-wrap faq-section">
      <h2>{copy.faq}</h2>
      <div>{copy.faqs.map(({ question, answer }) =>
        <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}</div>
    </section>

    <section className="landing-close">
      <div className="landing-wrap landing-close-inner" data-fit-reveal>
        <Image src={fitMascot} alt="" width={112} height={102} />
        <h2>{copy.close}</h2>
        <PublicEntryLink locale={locale} label={copy.startPlan} />
      </div>
    </section>
  </PublicShell>;
}
