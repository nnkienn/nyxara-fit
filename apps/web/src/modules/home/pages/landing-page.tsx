import Image from "next/image";
import Link from "next/link";
import { interfaceCopy, type Locale } from "@nyxara-fit/shared";
import { localizedAlternates, localizedPaths } from "@/app/localized-paths";
import { PublicShell } from "@/components/layout/public-shell";
import { LandingMotion } from "../landing-motion";

// nnkienn: trang công khai trình bày cách tập và trải nghiệm đổi chế độ hiển thị
export default function LandingPage({ locale }: { locale: Locale }) {
  const { t, easy } = interfaceCopy(locale);
  const copy = t.entry;
  const nutrition = copy.nutrition;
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
            <Link href={localizedPaths.register[locale]} className="button">{t.start}</Link>
            <Link href="#nutrition" className="landing-text-link">{copy.nutritionNav}</Link>
          </div>
          <p className="hero-age">{copy.age}</p>
        </div>
        <figure className="energy-figure" data-fit-orbit>
          <div className="energy-portrait" aria-hidden="true">
            <Image src="/images/nyxara-fit-gym-portrait.webp" alt="" fill
              loading="eager" quality={90} sizes="(max-width: 760px) 43vw, 310px" />
          </div>
          <div className="energy-art">
            <div className="energy-plate">
              <Image src="/images/nyxara-fit-nutrition-bowl.webp" alt={nutrition.bowl}
                fill preload quality={90} sizes="(max-width: 760px) 78vw, 580px" />
            </div>
            <div className="energy-device">
              <p className="energy-brand"><span className="energy-brand-mark" aria-hidden="true" />{t.brand}</p>
              <div className="energy-meter">
                <p>{nutrition.daily}</p>
                <strong>{nutrition.energy}</strong>
                <span>{t.plan.calorieUnit}</span>
              </div>
              <ul className="energy-nutrients">
                <li>{t.plan.protein}</li><li>{t.plan.carbs}</li><li>{t.plan.fat}</li>
              </ul>
              <p className="energy-example">{nutrition.example}</p>
            </div>
          </div>
        </figure>
      </div>
    </section>

    <section id="nutrition" className="landing-wrap nutrition-section" aria-labelledby="nutrition-title">
      <div className="nutrition-image">
        <Image src="/images/nyxara-fit-meal-prep.webp" alt={nutrition.photo}
          fill quality={90} sizes="(max-width: 760px) 94vw, 620px" />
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

    <section id="features" className="landing-wrap product-tour" aria-labelledby="feature-title">
      <div className="tour-copy" data-fit-reveal>
        <h2 id="feature-title">{copy.fit}</h2>
        <p>{copy.fitBody}</p>
        <div className="workout-image">
          <Image src="/images/nyxara-fit-gym-workout.webp" alt={copy.image}
            fill quality={90} sizes="(max-width: 760px) 94vw, 520px" />
        </div>
        <ol className="tour-steps">
          {copy.workflow.map(({ title, text }) => <li key={title}><h3>{title}</h3><p>{text}</p></li>)}
        </ol>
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
    </section>

    <section className="family-section">
      <div className="landing-wrap family-layout">
        <div className="family-image">
          <Image src="/images/nyxara-fit-together.webp" alt={copy.familyImage} fill quality={90} sizes="(max-width: 760px) 94vw, 44vw" />
        </div>
        <div className="family-copy" data-fit-reveal>
          <h2>{copy.familyTitle}</h2>
          <p>{copy.family}</p>
          <Link href={localizedPaths.managed[locale]} className="secondary">{t.security.managedLogin}</Link>
        </div>
      </div>
    </section>

    <section id="questions" className="landing-wrap faq-section">
      <h2>{copy.faq}</h2>
      <div>{copy.faqs.map(({ question, answer }) =>
        <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}</div>
    </section>

    <section className="landing-close">
      <div className="landing-wrap landing-close-inner">
        <h2>{copy.close}</h2>
        <Link href={localizedPaths.register[locale]} className="button">{t.register}</Link>
      </div>
    </section>
  </PublicShell>;
}
