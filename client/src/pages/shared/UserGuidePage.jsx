import { BookOpenCheck, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Card, CardBody, PageHeader } from '../../components/common/Card.jsx';
import { useAuth } from '../../context/AuthContext.jsx';

const COPY = {
  public: {
    en: {
      eyebrow: 'Public portal',
      title: 'Public User Guide',
      intro: 'Use this guide to browse projects and send an anonymous problem report. No account is needed.',
      sections: [
        ['Browse projects', ['Open Dashboard or Projects.', 'Search by project name or municipality, or use the status and municipality filters.', 'Open a card or a map pin to view the project drawer.']],
        ['Read project information', ['The drawer shows project location, office, contractor, contract cost, progress, dates, 360-degree photos, accepted-receipt liquidation information, and any public PACC case status.', 'The project flag (Green, Yellow or Red) is shown as soon as DPWH Personnel upload or update the project. An Auditor still reviews flags; once reviewed, the Auditor’s decision is shown. A new project that has not been checked yet shows “Not yet evaluated.”']],
        ['Report a problem', ['Open Magsumbong / Report a problem in the project drawer.', 'Choose a category, describe what you saw, and attach 1 to 3 JPEG, PNG or WebP photos. Each photo can be up to 10 MB.', 'Save the tracking code shown after submission. It is shown once and is not stored in the browser.']],
        ['Check a report', ['Open Check a report.', 'Enter the tracking code shown after submission: 10 letters or numbers in the format XXXXX-XXXXX. Report statuses are Received, Under review and Closed.', 'Closed outcomes are Valid, Invalid or Duplicate.']],
      ],
    },
    tl: {
      eyebrow: 'Public portal',
      title: 'Gabay ng Publiko',
      intro: 'Gamitin ang gabay na ito sa pag-browse ng mga proyekto at pagpapadala ng anonymous na report. Hindi kailangan ng account.',
      sections: [
        ['Pag-browse ng mga proyekto', ['Buksan ang Dashboard o Projects.', 'Maghanap gamit ang pangalan ng proyekto o municipality, o gamitin ang status at municipality na filter.', 'Buksan ang project card o map pin para makita ang project drawer.']],
        ['Pagbasa ng impormasyon', ['Ipinapakita sa drawer ang lokasyon, implementing office, contractor, contract cost, progreso, petsa, 360-degree na litrato, liquidation mula sa tinanggap na resibo, at public PACC case status kung pinahintulutan ito.', 'Lalabas agad ang flag ng proyekto (Green, Yellow o Red) kapag nag-upload o nag-update ang DPWH Personnel. Nirerepaso pa rin ito ng Auditor; kapag narepaso na, ang desisyon ng Auditor ang makikita. Ang bagong proyekto na hindi pa nasusuri ay may “Not yet evaluated.”']],
        ['Pag-sumbong', ['Buksan ang Magsumbong / Report a problem sa project drawer.', 'Pumili ng kategorya, ilarawan ang nakita, at maglakip ng 1 hanggang 3 JPEG, PNG o WebP na litrato. Hanggang 10 MB ang bawat litrato.', 'I-save ang tracking code pagkatapos ipadala. Isang beses lamang ito ipinapakita at hindi iniimbak sa browser.']],
        ['Pag-check ng report', ['Buksan ang Check a report.', 'Ilagay ang tracking code na ipinakita pagkatapos ng pagpapadala: 10 letra o numero sa format na XXXXX-XXXXX. Ang status ay Received, Under review o Closed.', 'Ang Closed outcome ay Valid, Invalid o Duplicate.']],
      ],
    },
  },
  dpwh_personnel: {
    en: {
      eyebrow: 'DPWH Personnel',
      title: 'DPWH Personnel User Guide',
      intro: 'DPWH Personnel create and edit project records, submit progress, upload project evidence, and manage project finance and documents.',
      sections: [
        ['Register and edit projects', ['Open Project Management and select Register project.', 'Enter project details and save. The database generates the Project ID; it is not user-editable.', 'Projects cannot be deleted. Open All projects to find and edit an existing record.']],
        ['Set phases and progress', ['Open a project, then Phases & progress.', 'Set the construction phases so their weights total 100 whole points.', 'Submit reports from Liquidation or the progress control. For each changed phase, enter the points, explain what was finished, and attach 1 to 3 proof photos.']],
        ['Upload 360-degree photos', ['Open the project 360° images tab.', 'Upload JPEG, PNG or supported panorama images. The system checks size, GPS, capture date and repeated files.', 'Uploaded 360-degree photos become public immediately; no public approval step is performed.']],
        ['Manage liquidation and documents', ['Open Liquidation to record obligations, disbursements, variation orders, expenses and receipts.', 'Material receipts must identify a planned material. Only receipts accepted by an Auditor count as liquidated.', 'Open Documents to upload project support files up to 25 MB.']],
        ['Reports and completion', ['Open Reports for flagged-project, financial and project-audit PDFs.', 'DPWH Personnel can download an original for signing, have it signed by hand, then upload the signed copy under Signed copies: choose Upload file (a scanned PDF or image) or Take photos (one photo per signed page; they are combined into one PDF).', 'A completed project stays at 99% (“Completed – awaiting verification”) and reaches 100% only after both the Auditor and PACC verify completion; then it is locked.', 'Every upload or update rechecks the project flag, and the public portal shows the new flag right away. The Auditor still reviews it.']],
        ['Memorandum of Agreement (MOA)', ['Open the project, then Documents. The project needs a contractor.', 'Press Generate MOA. The PDF is filled from the project and has a MOA- reference number and blank lines for the DPWH representative, the Contractor’s representative and two witnesses.', 'Print it and have it signed by hand. Then press Upload signed copy: choose Upload file (a scan) or Take photos (one photo per signed page).', 'The Auditor accepts or returns it. After a return, upload a corrected copy. A new MOA can be generated only while none is waiting for review or accepted.']],
        ['Supporting documents', ['In Documents, press Upload document. Choose Upload file, or Take photo to photograph a paper document with the camera.']],
      ],
    },
    tl: {
      eyebrow: 'DPWH Personnel',
      title: 'Gabay ng DPWH Personnel',
      intro: 'Ang DPWH Personnel ang gumagawa at nag-e-edit ng rekord ng proyekto, nagsusumite ng progreso, nag-a-upload ng ebidensya, at namamahala ng finance at dokumento.',
      sections: [
        ['Pag-register at pag-edit ng proyekto', ['Buksan ang Project Management at piliin ang Register project.', 'Ilagay ang detalye at i-save. Ang database ang gumagawa ng Project ID at hindi ito maaaring baguhin ng user.', 'Hindi maaaring i-delete ang proyekto. Gamitin ang All projects para hanapin at i-edit ang umiiral na rekord.']],
        ['Pag-set ng phases at progreso', ['Buksan ang proyekto, pagkatapos ay Phases & progress.', 'I-set ang construction phases at siguraduhing 100 whole points ang kabuuang weight.', 'Mag-submite ng report mula sa Liquidation o progress control. Sa bawat phase na nagbago, ilagay ang points, ilarawan ang natapos, at maglakip ng 1 hanggang 3 proof photo.']],
        ['Pag-upload ng 360-degree na litrato', ['Buksan ang 360° images tab ng proyekto.', 'Mag-upload ng JPEG, PNG o suportadong panorama image. Sinusuri ang laki, GPS, capture date at duplicate na file.', 'Agad na maging public ang uploaded 360-degree na litrato; walang public approval step.']],
        ['Pagpapatakbo ng liquidation at dokumento', ['Buksan ang Liquidation para mag-record ng obligations, disbursements, variation orders, expenses at resibo.', 'Sa resibo para sa materyales, tukuyin ang planned material. Resibong tinanggap lang ng Auditor ang bibilang sa liquidated amount.', 'Buksan ang Documents para mag-upload ng suporta hanggang 25 MB.']],
        ['Reports at completion', ['Buksan ang Reports para sa flagged-project, financial at project-audit PDF.', 'Maaaring i-download ng DPWH Personnel ang orihinal para lagdaan, papirmahan ito nang kamay, at i-upload ang pirmadong kopya sa Signed copies: piliin ang Upload file (scan na PDF o image) o Take photos (isang litrato bawat pirmadong pahina; pagsasamahin sa isang PDF).', 'Ang completed na proyekto ay nananatiling 99% (“Completed – awaiting verification”) at magiging 100% lang kapag naberipika na ng Auditor at PACC; saka ito na-lock.', 'Bawat upload o update ay muling nagsusuri ng flag, at agad itong makikita sa public portal. Nirerepaso pa rin ito ng Auditor.']],
        ['Memorandum of Agreement (MOA)', ['Buksan ang proyekto, pagkatapos ay Documents. Kailangan may contractor ang proyekto.', 'Pindutin ang Generate MOA. Puno na ang PDF mula sa proyekto, may MOA- na reference number, at may blangkong linya para sa kinatawan ng DPWH, kinatawan ng Contractor at dalawang saksi.', 'I-print at papirmahan nang kamay. Pagkatapos, pindutin ang Upload signed copy: piliin ang Upload file (scan) o Take photos (isang litrato bawat pirmadong pahina).', 'Ia-accept o ibabalik ito ng Auditor. Kapag ibinalik, mag-upload ng naitamang kopya. Makakagawa lang ng bagong MOA kapag walang naghihintay ng review o accepted na.']],
        ['Supporting documents', ['Sa Documents, pindutin ang Upload document. Piliin ang Upload file, o Take photo para kunan ng litrato ang papel na dokumento.']],
      ],
    },
  },
  auditor: {
    en: {
      eyebrow: 'Auditor',
      title: 'Auditor User Guide',
      intro: 'Auditors review automatic flags, record findings, follow corrective actions, verify receipts and completion, and generate reports.',
      sections: [
        ['Review flags', ['Open Flags & Audit → Flag review queue.', 'Filter by flag, review status or municipality.', 'Confirm or override a flag. An override requires a reason and evidence.', 'The public portal already shows the automatic flag before your review; after you confirm or override, it shows your decision. A later automatic change never drops the flag below your last decision.']],
        ['Record and assign findings', ['Open a project’s Flag & audit tab and select Record finding.', 'Enter the finding, severity, recommendation, due date and optional evidence.', 'A finding can be assigned to DPWH Personnel and marked staff-only or public according to the system control.']],
        ['Review receipt decisions', ['Open Liquidation on the project.', 'Check the receipt, amount, material items and evidence.', 'Accept or return the receipt. Only accepted receipts increase liquidated funds.']],
        ['Verify completion', ['A completed project is at 99% until both the Auditor and PACC verify it; it never shows 100% with only one verification.', 'Verify completion or mark it Not yet from the completion card.', 'PACC verification cannot proceed while an open PACC case blocks that verification.']],
        ['Reports and activity', ['Download the flagged-project, project-audit and financial PDFs.', 'View the findings and staff activity logs. Auditor roles do not create or edit project records or upload progress photos.']],
        ['Review signed copies and MOAs', ['Open Reports → Signed copies (filter by Type, e.g. Memorandum of Agreement), or a project’s Documents tab for its MOA.', 'Open the original PDF and the signed copy side by side. For a MOA, check that DPWH, the Contractor and both witnesses signed; for a report, Prepared by, Checked by and Approved by.', 'Accept (final) or Return with a reason so DPWH Personnel can upload a corrected copy.']],
      ],
    },
    tl: {
      eyebrow: 'Auditor',
      title: 'Gabay ng Auditor',
      intro: 'Ang Auditor ang nagrerepaso ng automatic flags, gumagawa ng findings, sumusubaybay ng corrective action, nagberipika ng resibo at completion, at gumagawa ng reports.',
      sections: [
        ['Pagrepaso ng flags', ['Buksan ang Flags & Audit → Flag review queue.', 'Mag-filter ayon sa flag, review status o municipality.', 'Kumpirmahin o i-override ang flag. Kailangan ng dahilan at ebidensya para sa override.', 'Nakikita na ng publiko ang automatic flag bago ang iyong review; pagkatapos mong kumpirmahin o i-override, ang iyong desisyon ang makikita. Hindi bababa ang flag sa iyong huling desisyon kahit magbago ang automatic flag.']],
        ['Pag-record at pagtatalaga ng finding', ['Buksan ang Flag & audit tab ng proyekto at piliin ang Record finding.', 'Ilagay ang finding, severity, rekomendasyon, due date at opsyonal na ebidensya.', 'Maaaring italaga ang finding sa DPWH Personnel at markahan bilang staff-only o public ayon sa kontrol ng system.']],
        ['Pagrepaso ng desisyon sa resibo', ['Buksan ang Liquidation ng proyekto.', 'Suriin ang resibo, halaga, material item at ebidensya.', 'Tanggapin o ibalik ang resibo. Ang tinanggap lamang na resibo ang magdadagdag sa liquidated funds.']],
        ['Pagberipika ng completion', ['Ang completed na proyekto ay 99% hanggang maberipika ng Auditor at ng PACC; hindi ito magiging 100% kung isa lang ang nag-verify.', 'I-verify ang completion o markahan itong Not yet mula sa completion card.', 'Hindi maaaring beripikado ng PACC habang may bukas na PACC case na humaharang.']],
        ['Reports at activity', ['I-download ang flagged-project, project-audit at financial PDF.', 'Tingnan ang findings at staff activity log. Hindi gumagawa o nag-e-edit ng project record at hindi nag-a-upload ng progress photo ang Auditor.']],
        ['Pagrepaso ng signed copies at MOA', ['Buksan ang Reports → Signed copies (i-filter ang Type, hal. Memorandum of Agreement), o ang Documents tab ng proyekto para sa MOA nito.', 'Buksan ang original PDF at ang pirmadong kopya. Sa MOA, tiyaking pumirma ang DPWH, ang Contractor at ang dalawang saksi; sa report, ang Prepared by, Checked by at Approved by.', 'I-accept (final) o i-Return na may dahilan para makapag-upload ang DPWH Personnel ng naitamang kopya.']],
      ],
    },
  },
  admin: {
    en: {
      eyebrow: 'System Administrator',
      title: 'Administrator User Guide',
      intro: 'System Administrators manage accounts and system settings. They can review project data and delete wrong records, but they do not create or edit projects.',
      sections: [
        ['Review access requests', ['Open User Management → Access requests.', 'Press Approve or Reject to see the government-ID image and the requested role.', 'Approve or reject the request. PACC, DPWH Personnel and Auditor requests require an uploaded ID.', 'Rejecting deletes the account, its sign-in and its uploaded ID. The reason is saved in the activity log, and the person can register again.']],
        ['Check an ID with Gemini', ['In the Approve or Reject window, press Check ID with Gemini. The server sends only the ID image to Google’s Gemini API (free tier, where Google may use it to improve its products).', 'The result is a name match, a name mismatch, or needs review. It compares the name only and does not prove the ID is authentic. The text read from the ID is not shown or saved.', 'Without a name match, or when Gemini is unavailable or out of free quota, you can still approve after checking the ID yourself: type an override reason. It is saved in the activity log.']],
        ['Create and manage accounts', ['Use Create account or the role tabs: Personnel, Admin, PACC and Auditor.', 'Edit details or role, suspend or reactivate an account, and delete it when permitted.', 'Administrators cannot deactivate themselves or remove their own Administrator role. PACC has a final-active-member protection.']],
        ['PACC accounts', ['PACC accounts can be created or changed in User Management.', 'PACC Investigators can also register. Their requests appear in Access requests, need an uploaded ID, and can only be approved as PACC or rejected.', 'PACC members can also add, suspend or reactivate other PACC members from PACC Members.', 'The PACC activity log is private to PACC. Administrators cannot open it.']],
        ['Configure flag rules', ['Open System Settings.', 'Review and save schedule, photo, GPS and financial thresholds.', 'Saving rechecks every project immediately and may change its flag.']],
        ['Signatures on reports', ['Signatures are handwritten (wet signatures). There is no setting for typed names.', 'Every PDF report prints Prepared by (the person who downloads it) and blank Checked by and Approved by lines that are signed and named by hand.']],
      ],
    },
    tl: {
      eyebrow: 'System Administrator',
      title: 'Gabay ng Administrator',
      intro: 'Pinamamahalaan ng System Administrator ang account at system settings. Maaari nitong tingnan ang project data at mag-delete ng maling record, pero hindi ito gumagawa o nag-e-edit ng proyekto.',
      sections: [
        ['Pagrepaso ng access requests', ['Buksan ang User Management → Access requests.', 'Pindutin ang Approve o Reject para makita ang government-ID image at requested role.', 'I-apruba o tanggihan ang request. Kailangan ng uploaded ID para sa PACC, DPWH Personnel at Auditor.', 'Kapag tinanggihan, buburahin ang account, ang sign-in nito at ang na-upload na ID. Naitatala ang dahilan sa activity log, at maaaring mag-register ulit ang tao.']],
        ['Pag-check ng ID gamit ang Gemini', ['Sa Approve o Reject window, pindutin ang Check ID with Gemini. Ang ID image lang ang ipinapadala ng server sa Gemini API ng Google (free tier, kung saan maaaring gamitin ito ng Google para pagbutihin ang produkto nito).', 'Ang resulta ay name match, name mismatch o needs review. Pangalan lang ang kinukumpara at hindi nito napapatunayan na tunay ang ID. Hindi ipinapakita o sine-save ang text na nabasa sa ID.', 'Kapag walang name match, o kapag hindi available o ubos na ang free quota ng Gemini, maaari pa ring i-apruba matapos mong suriin ang ID: maglagay ng override reason. Naitatala ito sa activity log.']],
        ['Pag-create at pamamahala ng account', ['Gamitin ang Create account o ang role tabs: Personnel, Admin, PACC at Auditor.', 'I-edit ang detalye o role, i-suspend o i-reactivate ang account, at i-delete kung pinahihintulutan.', 'Hindi maaaring i-deactivate ng Administrator ang sarili o alisin ang sariling Administrator role. May protection para sa huling active PACC member.']],
        ['Mga PACC account', ['Maaaring gawin o baguhin ang PACC account sa User Management.', 'Maaari ring mag-register ang PACC Investigator. Lalabas ang request sa Access requests, kailangan ng uploaded ID, at maaari lang itong i-apruba bilang PACC o tanggihan.', 'Maaaring magdagdag, mag-suspend o mag-reactivate ng ibang PACC member ang PACC Members page.', 'Pribado sa PACC ang PACC activity log. Hindi ito mabubuksan ng Administrator.']],
        ['Pag-configure ng flag rules', ['Buksan ang System Settings.', 'Repasuhin at i-save ang schedule, photo, GPS at financial thresholds.', 'Kapag nag-save, muli itong magsusuri sa lahat ng proyekto at maaaring magbago ang flag.']],
        ['Pirma sa mga report', ['Sulat-kamay ang lahat ng pirma (wet signature). Walang setting para sa naka-type na pangalan.', 'Bawat PDF report ay may Prepared by (ang taong nag-download) at blangkong Checked by at Approved by na pinipirmahan at sinusulatan ng pangalan nang kamay.']],
      ],
    },
  },
  pacc: {
    en: {
      eyebrow: 'PACC portal',
      title: 'PACC Investigator User Guide',
      intro: 'PACC receives citizen reports, refers projects for review, manages cases and PACC member accounts, and records PACC completion decisions.',
      sections: [
        ['Use Inbox and alerts', ['Red automatic system flags go to PACC Inbox even before Auditor confirmation.', 'Projects also enter the Inbox for Auditor-confirmed Red, 10 or more open citizen reports, or an open PACC case. The Reviewed flag column shows the Auditor’s decision; the public already sees the flag before that review.', 'Open the project to review its records and reports.']],
        ['Review citizen reports', ['Open Citizen reports and review Received or Under review reports.', 'Close a report as Valid, Invalid or Duplicate. Closing is recorded in PACC activity.']],
        ['Open and manage cases', ['Open a project and select Open a case; enter respondents and charges.', 'Change the case to Case filed, Resolved or Dismissed according to the available status.', 'Closed cases cannot be reopened; append-only notes and documents can still be added.']],
        ['Public case visibility', ['Use Show status on the public portal on an open case.', 'The public can see only Under PACC investigation or Case filed; respondents and notes remain private.', 'A closed case never shows a public status.']],
        ['Manage members and completion', ['Add, suspend, reactivate or remove PACC members. PACC users cannot act on their own account or remove the last active member.', 'PACC can verify completion or mark it Not yet, unless an open PACC case blocks verification. A project reaches 100% only after both PACC and the Auditor verify it.', 'PACC actions are written to PACC activity, not staff activity logs.']],
      ],
    },
    tl: {
      eyebrow: 'PACC portal',
      title: 'Gabay ng PACC Investigator',
      intro: 'Tumatanggap ang PACC ng citizen reports, nagre-refer ng proyekto, namamahala ng cases at PACC member account, at nagtatala ng completion decision.',
      sections: [
        ['Gamit ng Inbox at alerts', ['Ang Red na automatic system flag ay direktang napupunta sa PACC Inbox kahit bago ang Auditor confirmation.', 'Pumapasok din ang proyekto sa Inbox dahil sa Auditor-confirmed Red, 10 o higit pang open citizen reports, o open PACC case. Ang Reviewed flag column ay ang desisyon ng Auditor; nakikita na ng publiko ang flag kahit bago ang review.', 'Buksan ang proyekto para repasuhin ang rekord at report.']],
        ['Pagrepaso ng citizen reports', ['Buksan ang Citizen reports at repasuhin ang Received o Under review na report.', 'I-close ang report bilang Valid, Invalid o Duplicate. Naitatala ito sa PACC activity.']],
        ['Pagbukas at pamamahala ng case', ['Buksan ang proyekto at piliin ang Open a case; ilagay ang respondents at charges.', 'Baguhin ang case sa Case filed, Resolved o Dismissed ayon sa available status.', 'Hindi maaaring muling buksan ang closed case; maaari pa ring magdagdag ng append-only na note at dokumento.']],
        ['Public case visibility', ['Gamitin ang Show status on the public portal sa open case.', 'Makikita lang ng publiko ang Under PACC investigation o Case filed; pribado ang respondents at notes.', 'Hindi kailanman may public status ang closed case.']],
        ['Pamamahala ng member at completion', ['Magdagdag, mag-suspend, mag-reactivate o mag-remove ng PACC member. Hindi maaaring kumilos ang PACC user sa sariling account o tanggalin ang huling active member.', 'Maaaring i-verify ng PACC ang completion o markahan itong Not yet, maliban kung may open PACC case na humaharang. Magiging 100% lang ang proyekto kapag naberipika na ng PACC at ng Auditor.', 'Ang PACC action ay nasa PACC activity, hindi sa staff activity log.']],
      ],
    },
  },
};

/** Anchor of a guide section; the "On this page" links are built from the same section list. */
const guideSectionId = (index) => `guide-section-${index + 1}`;

export default function UserGuidePage({ role = 'public' }) {
  const { role: activeRole } = useAuth();
  const effectiveRole = role === 'active' ? activeRole : role;
  const [language, setLanguage] = useState(() => {
    try {
      return window.localStorage.getItem('ipmats-guide-language') === 'tl' ? 'tl' : 'en';
    } catch {
      return 'en';
    }
  });
  const copy = COPY[effectiveRole]?.[language] || COPY.public[language];

  const setLang = (next) => {
    setLanguage(next);
    try {
      window.localStorage.setItem('ipmats-guide-language', next);
    } catch {
      // The guide remains usable when browser storage is unavailable.
    }
  };

  return (
    <article className="mx-auto max-w-5xl">
      <PageHeader
        eyebrow={copy.eyebrow}
        title={copy.title}
        description={copy.intro}
        actions={
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1" role="group" aria-label="Guide language">
            <button type="button" onClick={() => setLang('en')} aria-pressed={language === 'en'} className={`rounded-md px-3 py-1.5 text-sm font-semibold ${language === 'en' ? 'bg-white text-brand-800 shadow-sm' : 'text-slate-600'}`}>English</button>
            <button type="button" onClick={() => setLang('tl')} aria-pressed={language === 'tl'} className={`rounded-md px-3 py-1.5 text-sm font-semibold ${language === 'tl' ? 'bg-white text-brand-800 shadow-sm' : 'text-slate-600'}`}>Tagalog</button>
          </div>
        }
      />
      <nav aria-label={language === 'tl' ? 'Mga bahagi ng gabay' : 'Guide sections'} className="mb-4 rounded-lg border border-slate-200 bg-white p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{language === 'tl' ? 'Nasa pahinang ito' : 'On this page'}</p>
        <ol className="mt-2 flex flex-wrap gap-2">
          {copy.sections.map(([title], index) => (
            <li key={title}>
              <a href={`#${guideSectionId(index)}`} className="inline-block rounded-md bg-slate-100 px-2.5 py-1 text-sm font-medium text-brand-800 hover:bg-brand-50 hover:underline">{title}</a>
            </li>
          ))}
        </ol>
      </nav>
      <div className="grid gap-4">
        {copy.sections.map(([title, steps], index) => (
          <Card key={title} id={guideSectionId(index)} className="scroll-mt-20">
            <CardBody>
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <BookOpenCheck className="h-5 w-5 text-brand-700" aria-hidden />
                {title}
              </h2>
              <ol className="mt-3 space-y-2">
                {steps.map((step) => (
                  <li key={step} className="flex gap-2 text-sm leading-relaxed text-slate-600">
                    <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden />
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </CardBody>
          </Card>
        ))}
      </div>
    </article>
  );
}
