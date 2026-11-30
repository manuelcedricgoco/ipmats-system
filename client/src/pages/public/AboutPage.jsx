import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardBody } from '../../components/common/Card.jsx';
import { FLAG_META } from '../../lib/constants.js';
import { REPORT_DESCRIPTION_MAX, REPORT_DESCRIPTION_MIN, REPORT_PROOF_MAX_FILES } from '../../lib/pacc.js';
import { PUBLIC_FLAG_LEGEND } from '../../lib/publicFlag.js';

const COPY = {
  en: {
    title: 'About this system',
    intro: 'InfraWatch PH helps the public view infrastructure projects in Occidental Mindoro, including their locations, reported progress, contract information, and auditor-reviewed flags. You can browse without an account.',
    language: 'Language',
    flagsTitle: 'What do the flags mean?',
    flagLabels: { green: 'Green · On track / completed', yellow: 'Yellow · Needs attention', red: 'Red · For investigation', under_review: 'Under review' },
    flagNotes: {
      green: 'No current concern is shown in the reviewed flag. This does not replace a complete audit.',
      yellow: 'Something needs attention or monitoring.',
      red: 'The project needs investigation. A red flag is not, by itself, proof of corruption or wrongdoing.',
      under_review: 'There is no current auditor-reviewed flag available to show the public.',
    },
    flagReview: 'The flag shown here comes from an Auditor review. If a project changes and its flag has not yet been reviewed, the portal shows “Under review.” The internal automatic flag is not shown publicly.',
    progressTitle: 'Project status and progress',
    statuses: [
      ['Not started', 'The recorded work has not started yet.'],
      ['On-going', 'Work on the project is in progress.'],
      ['Delayed', 'The recorded schedule indicates the project is behind its target.'],
      ['Completed', 'The project is reported as finished; the Auditor may still need to verify completion.'],
    ],
    progressNote: 'Progress percentages and project details come from project records and updates. Check the dates and other details on a project card or map drawer.',
    reportTitle: 'How to report a project problem',
    steps: [
      <>Open a project from <Link to="/projects" className="font-semibold text-brand-700 hover:underline">Projects</Link> or the <Link to="/map" className="font-semibold text-brand-700 hover:underline">Project Map</Link>.</>,
      <>Choose <strong className="text-slate-900">Magsumbong / Report a problem</strong> in the project details.</>,
      <>Choose a category, describe what you observed in {REPORT_DESCRIPTION_MIN}–{REPORT_DESCRIPTION_MAX} characters, and attach 1 to {REPORT_PROOF_MAX_FILES} proof photos. JPEG, PNG, or WebP images up to 10 MB each are accepted.</>,
      <>Keep the tracking code shown after sending. Use it on <Link to="/report-status" className="font-semibold text-brand-700 hover:underline">Check a report</Link> to see the status.</>,
    ],
    categoriesTitle: 'Report categories',
    categories: ['Site does not match the photos', 'Substandard materials', 'Overpricing or ghost project', 'Work not being done', 'Other'],
    privacy: 'Reports are anonymous: your name and account are not collected. If you allow location access when opening the camera, your device coordinates are attached to the report for PACC; otherwise no location is included. Photo GPS metadata is removed. Reports go to PACC and are not published on the public portal. Describe what you actually observed and do not include names or contact details.',
    reportStatusTitle: 'Report status',
    reportStatuses: [
      ['Received', 'PACC received the report but has not reviewed it yet.'],
      ['Under review', 'PACC is reviewing the report.'],
      ['Closed', 'PACC has finished processing the report.'],
    ],
    informationTitle: 'Who handles the information?',
    information: 'DPWH personnel report the project figures. The Auditor reviews the public flag. PACC receives citizen reports for assessment. The portal only displays information approved for public viewing; it does not replace an official audit or investigation.',
    help: <>Browse <Link to="/projects" className="font-semibold text-brand-700 hover:underline">project records</Link>, view locations on the <Link to="/map" className="font-semibold text-brand-700 hover:underline">map</Link>, or <Link to="/report-status" className="font-semibold text-brand-700 hover:underline">check a submitted report</Link>.</>,
  },
  tl: {
    title: 'Tungkol sa sistemang ito',
    intro: 'Tinutulungan ng InfraWatch PH ang publiko na makita ang mga proyektong pang-imprastraktura sa Occidental Mindoro, kabilang ang lokasyon, iniulat na progreso, impormasyon ng kontrata, at flag na nirepaso ng Auditor. Maaari kang tumingin kahit walang account.',
    language: 'Wika',
    flagsTitle: 'Ano ang ibig sabihin ng mga flag?',
    flagLabels: { green: 'Green · Nasa tamang takbo / tapos na', yellow: 'Yellow · Kailangan ng pansin', red: 'Red · Para sa imbestigasyon', under_review: 'Under review · Hindi pa narepaso' },
    flagNotes: {
      green: 'Walang kasalukuyang concern na ipinapakita sa reviewed flag. Hindi ito kapalit ng kumpletong audit.',
      yellow: 'May bagay na kailangang bigyang-pansin o subaybayan.',
      red: 'Kailangang imbestigahan ang proyekto. Hindi awtomatikong patunay ng katiwalian o maling gawain ang red flag.',
      under_review: 'Wala pang auditor-reviewed flag na maaaring ipakita sa publiko.',
    },
    flagReview: 'Ang flag na nakikita rito ay mula sa pagsusuri ng Auditor. Kung may pagbabago sa proyekto at hindi pa ito narerepaso, “Under review” ang ipapakita. Hindi ipinapakita sa publiko ang internal na automatic flag.',
    progressTitle: 'Status at progreso ng proyekto',
    statuses: [
      ['Not started · Hindi pa nagsisimula', 'Hindi pa nagsisimula ang naitalang trabaho.'],
      ['On-going · Kasalukuyang ginagawa', 'Isinasagawa pa ang proyekto.'],
      ['Delayed · Nahuhuli sa iskedyul', 'Batay sa nakatalang iskedyul, lampas na sa target ang proyekto.'],
      ['Completed · Naiulat na tapos', 'Iniulat nang tapos ang proyekto; maaaring kailanganin pa itong beripikahin ng Auditor.'],
    ],
    progressNote: 'Mula sa mga rekord at update ng proyekto ang porsiyento ng progreso at iba pang detalye. Tingnan ang mga petsa at detalye sa project card o sa panel ng mapa.',
    reportTitle: 'Paano magsumbong tungkol sa proyekto',
    steps: [
      <>Magbukas ng proyekto mula sa <Link to="/projects" className="font-semibold text-brand-700 hover:underline">Projects</Link> o sa <Link to="/map" className="font-semibold text-brand-700 hover:underline">Project Map</Link>.</>,
      <>Piliin ang <strong className="text-slate-900">Magsumbong / Report a problem</strong> sa detalye ng proyekto.</>,
      <>Pumili ng kategorya, ilarawan ang aktuwal na nakita sa {REPORT_DESCRIPTION_MIN}–{REPORT_DESCRIPTION_MAX} na character, at maglakip ng 1 hanggang {REPORT_PROOF_MAX_FILES} litrato bilang ebidensya. Tinatanggap ang JPEG, PNG, o WebP na hanggang 10 MB bawat isa.</>,
      <>Itago ang tracking code na lalabas pagkatapos ipadala. Gamitin ito sa <Link to="/report-status" className="font-semibold text-brand-700 hover:underline">Check a report</Link> para makita ang status.</>,
    ],
    categoriesTitle: 'Mga kategorya ng report',
    categories: ['Hindi tugma ang lugar sa mga litrato', 'Substandard na materyales', 'Sobrang presyo o ghost project', 'Hindi ginagawa ang trabaho', 'Iba pa'],
    privacy: 'Anonymous ang report: hindi kinokolekta ang pangalan o account mo. Kapag pinayagan mo ang location access sa pagbukas ng camera, isasama sa report ang coordinates ng device mo para sa PACC; kung hindi, walang location na isasama. Inaalis ang GPS metadata ng mga litrato. Sa PACC ipinapadala ang report at hindi ito inilalathala sa public portal. Ilarawan ang aktuwal mong nakita at huwag magsama ng pangalan o contact details.',
    reportStatusTitle: 'Status ng report',
    reportStatuses: [
      ['Received · Natanggap', 'Natanggap na ng PACC ang report pero hindi pa ito nasusuri.'],
      ['Under review · Sinusuri', 'Sinusuri na ng PACC ang report.'],
      ['Closed · Tapos na', 'Tapos na ang pagproseso ng PACC sa report.'],
    ],
    informationTitle: 'Sino ang naghahawak ng impormasyon?',
    information: 'Ang mga project figure ay iniuulat ng DPWH personnel. Ang Auditor ang nagrerepaso ng public flag. Tumatanggap ang PACC ng mga report mula sa mamamayan para suriin. Impormasyong pinahihintulutang makita ng publiko lamang ang ipinapakita rito; hindi nito pinapalitan ang opisyal na audit o imbestigasyon.',
    help: <>Tingnan ang <Link to="/projects" className="font-semibold text-brand-700 hover:underline">mga rekord ng proyekto</Link>, ang mga lokasyon sa <Link to="/map" className="font-semibold text-brand-700 hover:underline">mapa</Link>, o <Link to="/report-status" className="font-semibold text-brand-700 hover:underline">alamin ang status ng report</Link>.</>,
  },
};

function Section({ title, children }) {
  return (
    <section className="mt-8">
      <h2 className="text-lg font-bold text-slate-900">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

export default function AboutPage() {
  const [language, setLanguage] = useState('en');
  const t = COPY[language];

  return (
    <article className="mx-auto max-w-4xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">InfraWatch PH · IPMATS</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{t.title}</h1>
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1" role="group" aria-label={t.language}>
          {['en', 'tl'].map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => setLanguage(code)}
              aria-pressed={language === code}
              className={`rounded-md px-3 py-1.5 text-sm font-semibold transition-colors ${language === code ? 'bg-white text-brand-800 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
            >
              {code === 'en' ? 'English' : 'Tagalog'}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-600 sm:text-base">{t.intro}</p>

      <Section title={t.flagsTitle}>
        <div className="grid gap-3 sm:grid-cols-2">
          {PUBLIC_FLAG_LEGEND.map((item) => (
            <Card key={item.key} className="p-4">
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 shrink-0 rounded-full ring-2 ring-white" style={{ background: item.color }} aria-hidden />
                <h3 className="font-semibold text-slate-900">{t.flagLabels[item.key] || FLAG_META[item.key]?.label || 'Under review'}</h3>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{t.flagNotes[item.key]}</p>
            </Card>
          ))}
        </div>
        <p className="mt-3 text-sm leading-relaxed text-slate-600">{t.flagReview}</p>
      </Section>

      <Section title={t.progressTitle}>
        <Card><CardBody className="space-y-2 text-sm leading-relaxed text-slate-600">
          {t.statuses.map(([label, description]) => <p key={label}><strong className="text-slate-900">{label}</strong> — {description}</p>)}
          <p>{t.progressNote}</p>
        </CardBody></Card>
      </Section>

      <Section title={t.reportTitle}>
        <Card><CardBody>
          <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-slate-600">
            {t.steps.map((step, index) => <li key={index}>{step}</li>)}
          </ol>
          <p className="mt-3 text-sm leading-relaxed text-slate-600"><strong>{t.categoriesTitle}:</strong> {t.categories.join('; ')}.</p>
          <p className="mt-4 rounded-lg bg-brand-50 p-3 text-sm leading-relaxed text-brand-900">{t.privacy}</p>
        </CardBody></Card>
      </Section>

      <Section title={t.reportStatusTitle}>
        <Card><CardBody className="space-y-2 text-sm leading-relaxed text-slate-600">
          {t.reportStatuses.map(([label, description]) => <p key={label}><strong className="text-slate-900">{label}</strong> — {description}</p>)}
        </CardBody></Card>
      </Section>

      <Section title={t.informationTitle}>
        <p className="text-sm leading-relaxed text-slate-600">{t.information}</p>
      </Section>

      <p className="mt-8 rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-600">{t.help}</p>
    </article>
  );
}
