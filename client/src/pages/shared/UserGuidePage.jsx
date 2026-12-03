import { BookOpenCheck, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Card, CardBody, PageHeader } from '../../components/common/Card.jsx';
import { useAuth } from '../../context/AuthContext.jsx';

/**
 * The user guide of each portal, in English and Tagalog. Each section is [title, steps]. The steps follow what the
 * screens and the API actually allow (checked against the code on 3 December 2026, migrations up to 058).
 */
const COPY = {
  public: {
    en: {
      eyebrow: 'Public portal',
      title: 'Public User Guide',
      intro: 'Use this guide to browse projects and send an anonymous problem report. No account is needed.',
      sections: [
        ['Browse projects', [
          'Open Dashboard to see the project counts, a search box and the map, or open Projects for the full list.',
          'Search by project name or municipality, or use the status and municipality filters.',
          'Open a project card or a map pin to open the project drawer. Project Map shows every project as a pin.',
        ]],
        ['Read project information', [
          'The drawer shows the 360-degree site photo (or “No 360° photo published yet”), the status and physical progress, contract cost, location, office, and the contractor with its standing: Good standing, Under watch, Red record or No record yet.',
          'It also shows the liquidation: how much of the money released is backed by receipts the Auditor accepted.',
          'The project flag (Green, Yellow or Red) is shown as soon as DPWH Personnel upload or update the project. An Auditor still reviews flags; once reviewed, the Auditor’s decision is shown. A new project that has not been checked yet shows “Not yet evaluated.”',
          'A PACC case status appears only when PACC chooses to show it: “Under PACC investigation” or “Case filed.”',
        ]],
        ['Report a problem', [
          'Open Magsumbong / Report a problem in the project drawer.',
          'Choose what the problem is: Site doesn’t match the photos, Substandard materials, Overpricing or ghost project, Work not being done, or Other.',
          'Describe what you saw in at least 20 characters. Do not write your name or contact details.',
          'Attach 1 to 3 JPEG, PNG or WebP photos, up to 10 MB each. Upload an existing photo or take one with your camera.',
          'The report is anonymous: no name, account or location is saved, and photo metadata is removed. It goes only to PACC and is never shown on the public portal.',
          'Save the tracking code shown after submission. It is shown once and is not stored in the browser.',
        ]],
        ['Check a report', [
          'Open Check a report.',
          'Enter the tracking code: 10 letters and numbers in the format XXXXX-XXXXX (for example K7Q4M-2XDPA). Upper or lower case both work.',
          'Report statuses are Received, Under review and Closed. After PACC closes the report, its outcome is shown: Valid, Invalid or Duplicate.',
        ]],
      ],
    },
    tl: {
      eyebrow: 'Public portal',
      title: 'Gabay ng Publiko',
      intro: 'Gamitin ang gabay na ito sa pag-browse ng mga proyekto at pagpapadala ng anonymous na report. Hindi kailangan ng account.',
      sections: [
        ['Pag-browse ng mga proyekto', [
          'Buksan ang Dashboard para makita ang bilang ng mga proyekto, ang search box at ang mapa, o buksan ang Projects para sa buong listahan.',
          'Maghanap gamit ang pangalan ng proyekto o municipality, o gamitin ang status at municipality na filter.',
          'Buksan ang project card o map pin para makita ang project drawer. Sa Project Map, bawat proyekto ay may pin.',
        ]],
        ['Pagbasa ng impormasyon', [
          'Ipinapakita sa drawer ang 360-degree na litrato ng site (o “No 360° photo published yet”), ang status at pisikal na progreso, contract cost, lokasyon, office, at ang contractor at ang standing nito: Good standing, Under watch, Red record o No record yet.',
          'Makikita rin ang liquidation: kung magkano sa inilabas na pera ang may resibong tinanggap ng Auditor.',
          'Lalabas agad ang flag ng proyekto (Green, Yellow o Red) kapag nag-upload o nag-update ang DPWH Personnel. Nirerepaso pa rin ito ng Auditor; kapag narepaso na, ang desisyon ng Auditor ang makikita. Ang bagong proyekto na hindi pa nasusuri ay may “Not yet evaluated.”',
          'Lalabas lang ang status ng PACC case kapag pinili ng PACC na ipakita ito: “Under PACC investigation” o “Case filed.”',
        ]],
        ['Pag-sumbong', [
          'Buksan ang Magsumbong / Report a problem sa project drawer.',
          'Piliin ang problema: Site doesn’t match the photos, Substandard materials, Overpricing or ghost project, Work not being done, o Other.',
          'Ilarawan ang nakita sa hindi bababa sa 20 character. Huwag isulat ang iyong pangalan o contact details.',
          'Maglakip ng 1 hanggang 3 JPEG, PNG o WebP na litrato, hanggang 10 MB bawat isa. Mag-upload ng litrato o kumuha gamit ang camera.',
          'Anonymous ang report: walang pangalan, account o lokasyong sine-save, at inaalis ang metadata ng litrato. Sa PACC lang ito napupunta at hindi kailanman ipinapakita sa public portal.',
          'I-save ang tracking code pagkatapos ipadala. Isang beses lamang ito ipinapakita at hindi iniimbak sa browser.',
        ]],
        ['Pag-check ng report', [
          'Buksan ang Check a report.',
          'Ilagay ang tracking code: 10 letra at numero sa format na XXXXX-XXXXX (halimbawa K7Q4M-2XDPA). Puwede ang malaki o maliit na titik.',
          'Ang status ay Received, Under review o Closed. Kapag isinara na ng PACC ang report, makikita ang outcome: Valid, Invalid o Duplicate.',
        ]],
      ],
    },
  },
  dpwh_personnel: {
    en: {
      eyebrow: 'DPWH Personnel',
      title: 'DPWH Personnel User Guide',
      intro: 'DPWH Personnel register and edit projects, set the phases and checklists, report progress with photos, upload 360-degree photos, record finances and receipts, and handle the MOA, documents and signed reports.',
      sections: [
        ['Get an account and sign in', [
          'Open Sign in → Request an account. Choose DPWH Personnel, select your DPWH office, and upload a photo of your government ID (JPEG, PNG or WebP, up to 10 MB).',
          'Your access starts only after the System Administrator approves the request. Until then, signing in shows Awaiting approval, where you can upload the ID again if it did not arrive.',
          'After approval, signing in opens the staff workspace. Change your name, position, photo and password in My account (your user menu).',
        ]],
        ['Register and edit projects', [
          'Open Project Management and press Register project.',
          'Enter the project type, name, implementing office, contractor (or Not yet awarded), contract reference no., fund source, location (the pin must be inside Occidental Mindoro), approved budget, contract amount, Notice to Proceed and duration. The contract amount cannot be higher than the approved budget.',
          'If the contractor is not listed, add it first in Contractors → Add contractor.',
          'The system assigns the Project ID; it cannot be changed. At registration choose the status Automatic, Not started or On-going; after that the status is calculated from progress and schedule.',
          'Projects cannot be deleted. To change one, find it in Project Management, open it and press Edit.',
        ]],
        ['Set up phases and checklists', [
          'Open the project → Phases & progress → Set up phases. Give each phase a weight in whole points; the weights must total 100. Planned dates must fall between the Notice to Proceed and the target completion.',
          'Open Liquidation. In each phase card press Edit checklist and list the activities of that phase. The items’ points must add up to the phase weight.',
          'A phase that already has points done cannot be removed or given a weight below its points. A ticked item cannot be edited.',
        ]],
        ['Report progress', [
          'Progress is reported in the Liquidation tab: in the phase card, press Mark done on a checklist item.',
          'Enter the date the work was finished, attach 1 to 3 photos that prove it, and add an optional note. The item’s points are added to the phase and to the overall completion.',
          'To undo a wrong tick, press Undo and give a reason of at least 10 characters. It is recorded as a correction report.',
          'Ticking the last item completes the phase and locks it. Every report is listed in Phases & progress → Progress report history.',
        ]],
        ['Upload 360-degree photos', [
          'Open the project → 360° images → Upload 360° image. Use an equirectangular (2:1) JPEG, PNG or WebP panorama, up to 30 MB.',
          'Enter the inspection date, phase and caption. GPS and capture time are read from the photo; type the latitude and longitude (or use your current location) only when the photo has no GPS.',
          'The server checks the distance from the site, the capture date and whether the same photo was used before, then updates the flag. Uploaded photos are public right away.',
          'Without a connection the photo is saved on this device and uploads by itself when you are back online.',
        ]],
        ['Record finances, materials and receipts', [
          'Open Liquidation → Add record: obligation, disbursement, variation order or expense. Every obligation, disbursement and expense must belong to a construction phase.',
          'The obligated amount can never be more than the revised contract amount (contract + variation orders).',
          'To correct a record, press the pencil (Edit this record) and change the amount, date, reference no., description or phase. The type cannot change, the edit must stay within the contract ceilings, and a record with an accepted receipt can no longer be edited.',
          'In each phase card, plan the phase materials (Plan a phase material) and log the installed or used quantities. An adjustment needs a reason.',
          'On a disbursement or expense, press Upload receipt (PDF, JPEG, PNG or WebP, up to 15 MB). If the receipt includes phase materials, list each item against a planned material.',
          'Only receipts the Auditor accepts count as liquidated. A returned receipt shows the reason; upload a corrected one. You can delete your own receipt until it is accepted.',
        ]],
        ['Supporting documents and the MOA', [
          'Open Documents → Upload document. Choose Upload file (PDF, image, Word or Excel, up to 25 MB) or Take photo to photograph a paper document. You can delete the documents you uploaded.',
          'For the Memorandum of Agreement the project needs a contractor. Press Generate MOA: the PDF is filled from the project and has a MOA- reference number and blank lines for the DPWH representative, the Contractor’s representative and two witnesses.',
          'Print it and have it signed by hand. Then press Upload signed copy: choose Upload file (a scan) or Take photos (one photo per signed page; they are combined into one PDF).',
          'The Auditor accepts or returns it. After a return, upload a corrected copy. A new MOA can be generated only while none is waiting for review or accepted.',
        ]],
        ['Reports and signed copies', [
          'Open Reports to download the flagged-projects, project audit and financial PDFs.',
          'Press Download for signing to get an original with an RPT- reference number. Print it; Prepared by, Checked by and Approved by sign by hand.',
          'Under Signed copies, upload the signed copy: choose Upload file (a scanned PDF or image, up to 15 MB) or Take photos (one photo per signed page; they are combined into one PDF). You can withdraw it while it waits for the Auditor.',
        ]],
        ['Findings assigned to you', [
          'Audit findings that an Auditor assigns to you appear on your Dashboard under Findings assigned to you.',
          'Press Update action, describe what was done on site, and set the status to In progress or Resolved.',
          'Once you mark it Resolved, it leaves your list and you can no longer change it. The Auditor checks the work and closes it.',
        ]],
        ['Completion', [
          'A project counts as Completed when every phase is 100%, the actual completion date is set (the last checklist tick sets it automatically) and a 360-degree photo is marked Final as-built (press Mark as final, or tick Final as-built 360° image when uploading).',
          'It then shows 99% (“Completed – awaiting verification”) and reaches 100% only after both the Auditor and PACC verify completion. Then its progress, phase plan and 360-degree photos are locked; finance records and documents stay open.',
          'Every upload or update rechecks the project flag, and the public portal shows the new flag right away. The Auditor still reviews it.',
        ]],
      ],
    },
    tl: {
      eyebrow: 'DPWH Personnel',
      title: 'Gabay ng DPWH Personnel',
      intro: 'Ang DPWH Personnel ang nagre-register at nag-e-edit ng proyekto, nagse-set ng phases at checklist, nag-uulat ng progreso na may litrato, nag-a-upload ng 360-degree na litrato, nagtatala ng finance at resibo, at humahawak ng MOA, dokumento at pirmadong report.',
      sections: [
        ['Pagkuha ng account at pag-sign in', [
          'Buksan ang Sign in → Request an account. Piliin ang DPWH Personnel, piliin ang iyong DPWH office, at mag-upload ng litrato ng government ID (JPEG, PNG o WebP, hanggang 10 MB).',
          'Magsisimula lang ang access kapag inaprubahan ng System Administrator. Habang hinihintay, Awaiting approval ang makikita pag nag-sign in; doon puwedeng i-upload muli ang ID kung hindi ito dumating.',
          'Pagkatapos maaprubahan, bubukas ang staff workspace. Palitan ang pangalan, posisyon, litrato at password sa My account (sa iyong user menu).',
        ]],
        ['Pag-register at pag-edit ng proyekto', [
          'Buksan ang Project Management at pindutin ang Register project.',
          'Ilagay ang uri ng proyekto, pangalan, implementing office, contractor (o Not yet awarded), contract reference no., fund source, lokasyon (dapat nasa loob ng Occidental Mindoro ang pin), approved budget, contract amount, Notice to Proceed at duration. Hindi puwedeng mas mataas ang contract amount sa approved budget.',
          'Kung wala pa ang contractor sa listahan, idagdag muna ito sa Contractors → Add contractor.',
          'Ang system ang nagbibigay ng Project ID at hindi ito mababago. Sa pag-register, piliin ang status na Automatic, Not started o On-going; pagkatapos, kinakalkula na ang status mula sa progreso at iskedyul.',
          'Hindi maaaring i-delete ang proyekto. Para baguhin, hanapin ito sa Project Management, buksan, at pindutin ang Edit.',
        ]],
        ['Pag-set ng phases at checklist', [
          'Buksan ang proyekto → Phases & progress → Set up phases. Bigyan ng weight (buong points) ang bawat phase; dapat 100 ang kabuuan. Dapat nasa pagitan ng Notice to Proceed at target completion ang planned dates.',
          'Buksan ang Liquidation. Sa bawat phase card, pindutin ang Edit checklist at ilista ang mga gawain ng phase. Dapat katumbas ng weight ng phase ang kabuuang points ng mga item.',
          'Ang phase na may points done na ay hindi maaaring alisin o bigyan ng weight na mas mababa sa points nito. Hindi na mae-edit ang item na naka-tick na.',
        ]],
        ['Pag-uulat ng progreso', [
          'Sa Liquidation tab iniuulat ang progreso: sa phase card, pindutin ang Mark done sa isang checklist item.',
          'Ilagay ang petsa kung kailan natapos ang gawain, maglakip ng 1 hanggang 3 litratong patunay, at opsyonal na note. Madadagdag ang points ng item sa phase at sa kabuuang completion.',
          'Para bawiin ang maling tick, pindutin ang Undo at magbigay ng dahilan na hindi bababa sa 10 character. Itatala ito bilang correction report.',
          'Kapag na-tick ang huling item, kumpleto na ang phase at naka-lock na ito. Nakalista ang bawat report sa Phases & progress → Progress report history.',
        ]],
        ['Pag-upload ng 360-degree na litrato', [
          'Buksan ang proyekto → 360° images → Upload 360° image. Gumamit ng equirectangular (2:1) na JPEG, PNG o WebP panorama, hanggang 30 MB.',
          'Ilagay ang inspection date, phase at caption. Binabasa ang GPS at capture time mula sa litrato; i-type lang ang latitude at longitude (o gamitin ang kasalukuyang lokasyon) kapag walang GPS ang litrato.',
          'Sinusuri ng server ang layo mula sa site, ang capture date at kung nagamit na ang parehong litrato, saka ina-update ang flag. Agad na public ang uploaded na litrato.',
          'Kapag walang internet, sine-save ang litrato sa device na ito at kusa itong mag-a-upload pagbalik ng koneksyon.',
        ]],
        ['Pagtatala ng finance, materyales at resibo', [
          'Buksan ang Liquidation → Add record: obligation, disbursement, variation order o expense. Bawat obligation, disbursement at expense ay dapat may construction phase.',
          'Hindi kailanman puwedeng lumampas ang obligated amount sa revised contract amount (contract + variation orders).',
          'Para itama ang record, pindutin ang lapis (Edit this record) at palitan ang halaga, petsa, reference no., description o phase. Hindi mababago ang type, dapat nasa loob pa rin ng contract ceiling ang edit, at hindi na mae-edit ang record na may accepted na resibo.',
          'Sa bawat phase card, i-plano ang materyales ng phase (Plan a phase material) at itala ang installed o used na dami. Kailangan ng dahilan ang adjustment.',
          'Sa disbursement o expense, pindutin ang Upload receipt (PDF, JPEG, PNG o WebP, hanggang 15 MB). Kung may phase materials ang resibo, ilista ang bawat item at itugma sa planned material.',
          'Resibong tinanggap lang ng Auditor ang bibilang na liquidated. Makikita ang dahilan ng ibinalik na resibo; mag-upload ng naitamang kopya. Maaari mong i-delete ang sarili mong resibo habang hindi pa ito tinatanggap.',
        ]],
        ['Supporting documents at MOA', [
          'Buksan ang Documents → Upload document. Piliin ang Upload file (PDF, image, Word o Excel, hanggang 25 MB) o Take photo para kunan ng litrato ang papel na dokumento. Maaari mong i-delete ang mga dokumentong ikaw ang nag-upload.',
          'Para sa Memorandum of Agreement, kailangan may contractor ang proyekto. Pindutin ang Generate MOA: puno na ang PDF mula sa proyekto, may MOA- na reference number, at may blangkong linya para sa kinatawan ng DPWH, kinatawan ng Contractor at dalawang saksi.',
          'I-print at papirmahan nang kamay. Pagkatapos, pindutin ang Upload signed copy: piliin ang Upload file (scan) o Take photos (isang litrato bawat pirmadong pahina; pagsasamahin sa isang PDF).',
          'Ia-accept o ibabalik ito ng Auditor. Kapag ibinalik, mag-upload ng naitamang kopya. Makakagawa lang ng bagong MOA kapag walang naghihintay ng review o accepted na.',
        ]],
        ['Reports at signed copies', [
          'Buksan ang Reports para i-download ang flagged-projects, project audit at financial PDF.',
          'Pindutin ang Download for signing para makuha ang orihinal na may RPT- na reference number. I-print ito; pipirma nang kamay ang Prepared by, Checked by at Approved by.',
          'Sa Signed copies, i-upload ang pirmadong kopya: piliin ang Upload file (scan na PDF o image, hanggang 15 MB) o Take photos (isang litrato bawat pirmadong pahina; pagsasamahin sa isang PDF). Maaari mo itong bawiin (withdraw) habang hinihintay pa ang Auditor.',
        ]],
        ['Findings na itinalaga sa iyo', [
          'Lalabas sa iyong Dashboard, sa Findings assigned to you, ang audit findings na itinalaga sa iyo ng Auditor.',
          'Pindutin ang Update action, ilarawan ang ginawa sa site, at itakda ang status sa In progress o Resolved.',
          'Kapag minarkahan mong Resolved, aalis ito sa iyong listahan at hindi mo na ito mababago. Susuriin ng Auditor ang gawain at isasara ito.',
        ]],
        ['Completion', [
          'Itinuturing na Completed ang proyekto kapag 100% na ang bawat phase, may actual completion date (kusang inilalagay ito ng huling checklist tick), at may 360-degree na litratong naka-mark na Final as-built (pindutin ang Mark as final, o i-tick ang Final as-built 360° image sa pag-upload).',
          'Saka ito magpapakita ng 99% (“Completed – awaiting verification”) at magiging 100% lang kapag naberipika na ng Auditor at ng PACC. Pagkatapos, naka-lock na ang progreso, phase plan at 360-degree na litrato; bukas pa rin ang finance records at dokumento.',
          'Bawat upload o update ay muling nagsusuri ng flag, at agad itong makikita sa public portal. Nirerepaso pa rin ito ng Auditor.',
        ]],
      ],
    },
  },
  auditor: {
    en: {
      eyebrow: 'Auditor',
      title: 'Auditor User Guide',
      intro: 'Auditors review the automatic flags, record findings and follow the corrective actions, accept or return receipts and signed copies, verify completion, and download reports. Only the Auditor does these reviews.',
      sections: [
        ['Get an account and sign in', [
          'Open Sign in → Request an account, choose Auditor and upload a photo of your government ID. Your access starts after the System Administrator approves it.',
          'Change your name, position, photo and password in My account (your user menu).',
        ]],
        ['Review flags', [
          'Open Flags & Audit → Flag review queue. Filter by flag, review status or municipality. Awaiting review counts the Yellow and Red projects not yet reviewed.',
          'Press Review (or Review flag on a project’s Flag & audit tab). Confirm keeps the automatic flag; Override applies another flag and needs supporting evidence (PDF or image, up to 20 MB). Both need a reason of at least 10 characters, kept permanently.',
          'Choose the audit status, or leave Default: Verified, or For investigation when the flag is Red.',
          'The public portal already shows the automatic flag before your review; after you confirm or override, it shows your decision. A later automatic change never drops the flag below your last decision.',
          '“Referred to PACC · awaiting PACC” means a Red flag sent the project to the PACC inbox. PACC decides what happens next.',
        ]],
        ['Record and follow findings', [
          'Open a project’s Flag & audit tab and press Record finding. Enter the title, what was found, severity, phase (or Whole project), recommendation, corrective action, due date and optional evidence (PDF or image, up to 20 MB).',
          'A new finding always starts Open. Assign the corrective action to an active DPWH Personnel account; they see it on their Dashboard and report In progress or Resolved.',
          'When they mark it Resolved, check the work and press Edit to set the action status to Closed. A closed finding can no longer be changed.',
          'Show to public or Hide from public marks a finding as public or staff-only. Flags & Audit → Audit findings lists every finding, filtered by action status and severity.',
        ]],
        ['Review receipts', [
          'Open the project’s Liquidation tab.',
          'Check each submitted receipt: the file, amount, date and the material items.',
          'Accept it, or Return it with a reason (5 to 500 characters) so the uploader can send a new one. Only accepted receipts count as liquidated; an accepted receipt is final and is shown to the public.',
        ]],
        ['Review signed copies and MOAs', [
          'Open Reports → Signed copies (filter by Type, e.g. Memorandum of Agreement, and by Status), or a project’s Documents tab for its MOA.',
          'Open the original PDF and the signed copy side by side. For a MOA, check that DPWH, the Contractor and both witnesses signed; for a report, Prepared by, Checked by and Approved by.',
          'Accept (final) or Return with a reason so DPWH Personnel can upload a corrected copy.',
        ]],
        ['Verify completion', [
          'A completed project shows 99% until both the Auditor and PACC verify it; it never shows 100% with only one verification.',
          'On the project’s Flag & audit tab, use the Completion verification card: press Verify completion, or Not yet with a reason (the project stays at 99%).',
          'Your verification also sets the audit status to Verified when it was Not audited or Under review. When both have verified, the project shows 100% and is locked.',
        ]],
        ['Reports and activity', [
          'Open Reports to download the flagged-projects, project audit and financial PDFs. Only DPWH Personnel download originals for signing.',
          'Open Activity Logs to see every staff action. Entries cannot be edited or deleted.',
          'Auditors do not create or edit project records, upload photos or record finances.',
        ]],
      ],
    },
    tl: {
      eyebrow: 'Auditor',
      title: 'Gabay ng Auditor',
      intro: 'Ang Auditor ang nagrerepaso ng automatic flags, gumagawa ng findings at sumusubaybay sa corrective action, tumatanggap o nagbabalik ng resibo at signed copy, nagbeberipika ng completion, at nagda-download ng reports. Auditor lang ang gumagawa ng mga review na ito.',
      sections: [
        ['Pagkuha ng account at pag-sign in', [
          'Buksan ang Sign in → Request an account, piliin ang Auditor at mag-upload ng litrato ng government ID. Magsisimula ang access kapag inaprubahan ng System Administrator.',
          'Palitan ang pangalan, posisyon, litrato at password sa My account (sa iyong user menu).',
        ]],
        ['Pagrepaso ng flags', [
          'Buksan ang Flags & Audit → Flag review queue. Mag-filter ayon sa flag, review status o municipality. Ang Awaiting review ay ang bilang ng Yellow at Red na hindi pa narerepaso.',
          'Pindutin ang Review (o Review flag sa Flag & audit tab ng proyekto). Ang Confirm ay nagpapanatili ng automatic flag; ang Override ay naglalagay ng ibang flag at kailangan ng supporting evidence (PDF o image, hanggang 20 MB). Parehong kailangan ng dahilan na hindi bababa sa 10 character, at permanente itong itinatago.',
          'Piliin ang audit status, o iwanang Default: Verified, o For investigation kapag Red ang flag.',
          'Nakikita na ng publiko ang automatic flag bago ang iyong review; pagkatapos mong kumpirmahin o i-override, ang iyong desisyon ang makikita. Hindi bababa ang flag sa iyong huling desisyon kahit magbago ang automatic flag.',
          'Ang “Referred to PACC · awaiting PACC” ay nangangahulugang naipadala sa PACC inbox ang proyekto dahil Red ang flag. Ang PACC ang magpapasya sa susunod na hakbang.',
        ]],
        ['Pag-record at pagsubaybay ng findings', [
          'Buksan ang Flag & audit tab ng proyekto at pindutin ang Record finding. Ilagay ang title, ang nakita, severity, phase (o Whole project), rekomendasyon, corrective action, due date at opsyonal na ebidensya (PDF o image, hanggang 20 MB).',
          'Laging Open ang bagong finding. Italaga ang corrective action sa active na DPWH Personnel account; makikita nila ito sa kanilang Dashboard at mag-uulat sila ng In progress o Resolved.',
          'Kapag minarkahan nilang Resolved, suriin ang gawain at pindutin ang Edit para gawing Closed ang action status. Hindi na mababago ang closed na finding.',
          'Ang Show to public o Hide from public ay nagmamarka sa finding bilang public o staff-only. Nakalista sa Flags & Audit → Audit findings ang lahat ng finding, may filter ayon sa action status at severity.',
        ]],
        ['Pagrepaso ng resibo', [
          'Buksan ang Liquidation tab ng proyekto.',
          'Suriin ang bawat submitted na resibo: ang file, halaga, petsa at ang material items.',
          'I-accept ito, o i-Return na may dahilan (5 hanggang 500 character) para makapagpadala ng bago ang nag-upload. Ang tinanggap lamang na resibo ang bibilang na liquidated; final na ang accepted na resibo at makikita ito ng publiko.',
        ]],
        ['Pagrepaso ng signed copies at MOA', [
          'Buksan ang Reports → Signed copies (i-filter ang Type, hal. Memorandum of Agreement, at ang Status), o ang Documents tab ng proyekto para sa MOA nito.',
          'Buksan ang original PDF at ang pirmadong kopya. Sa MOA, tiyaking pumirma ang DPWH, ang Contractor at ang dalawang saksi; sa report, ang Prepared by, Checked by at Approved by.',
          'I-accept (final) o i-Return na may dahilan para makapag-upload ang DPWH Personnel ng naitamang kopya.',
        ]],
        ['Pagberipika ng completion', [
          'Ang completed na proyekto ay 99% hanggang maberipika ng Auditor at ng PACC; hindi ito magiging 100% kung isa lang ang nag-verify.',
          'Sa Flag & audit tab ng proyekto, gamitin ang Completion verification card: pindutin ang Verify completion, o Not yet na may dahilan (mananatili sa 99% ang proyekto).',
          'Ang iyong verification ay ginagawa ring Verified ang audit status kapag Not audited o Under review ito. Kapag parehong nag-verify, magiging 100% at naka-lock ang proyekto.',
        ]],
        ['Reports at activity', [
          'Buksan ang Reports para i-download ang flagged-projects, project audit at financial PDF. DPWH Personnel lang ang nagda-download ng orihinal para pirmahan.',
          'Buksan ang Activity Logs para makita ang bawat aksyon ng staff. Hindi maaaring i-edit o i-delete ang mga entry.',
          'Hindi gumagawa o nag-e-edit ng project record, hindi nag-a-upload ng litrato at hindi nagtatala ng finance ang Auditor.',
        ]],
      ],
    },
  },
  admin: {
    en: {
      eyebrow: 'System Administrator',
      title: 'Administrator User Guide',
      intro: 'System Administrators manage accounts, offices and the automatic flag rules, and can delete wrong records. They do not create or edit projects, and flag reviews and audit findings belong to the Auditor.',
      sections: [
        ['Review access requests', [
          'Open User Management. Pending requests are listed under Access requests with the requested role, office, position and ID.',
          'Press Approve to see the government-ID image and choose the role to grant, the office (DPWH Personnel only) and the position. PACC, DPWH Personnel and Auditor requests require an uploaded ID.',
          'Press Reject to decline with a reason of at least 5 characters. Declining deletes the account, its sign-in and its uploaded ID. The reason is saved in the activity log, and the person can register again.',
        ]],
        ['Check an ID with Gemini', [
          'In the Approve or Reject window, press Check ID with Gemini. The server sends only the ID image to Google’s Gemini API (free tier, where Google may use it to improve its products).',
          'The result is a name match, a name mismatch, or needs review. It compares the name only and does not prove the ID is authentic. The text read from the ID is not shown or saved.',
          'Without a name match, or when Gemini is unavailable or out of free quota, you can still approve after checking the ID yourself: type an override reason. It is saved in the activity log.',
        ]],
        ['Create and manage accounts', [
          'Use Create account (with a temporary password of at least 8 characters; share it privately) or browse the role tabs: All, Personnel, Admin, PACC and Auditor.',
          'Edit details or role, suspend an account with a reason, reactivate it, or delete it (type the email to confirm). Accounts with linked records cannot be deleted; suspend them instead.',
          'Administrators cannot suspend, delete or change the role of their own account. PACC has a final-active-member protection.',
        ]],
        ['PACC accounts', [
          'PACC accounts can be created or changed in User Management.',
          'PACC Investigators can also register. Their requests appear in Access requests, need an uploaded ID, and can only be approved as PACC or rejected.',
          'PACC members can also add, suspend or reactivate other PACC members from PACC Members.',
          'The PACC activity log is private to PACC. Administrators cannot open it.',
        ]],
        ['Configure flag rules', [
          'Open System Settings → Automatic flag rules.',
          'Set how far behind plan a project may be before Yellow and Red, the days it may finish late, the photo age, the GPS distances, the photo date tolerance, and how far payments may run ahead of the work.',
          'Press Save and check all projects: every flag is worked out again at once and may change. On Flags & Audit, Re-check all now runs the same check without changing the rules.',
        ]],
        ['Offices, contractors and wrong records', [
          'Only the Administrator adds, edits or deletes offices in Offices & Agencies. An office used by projects or accounts cannot be deleted.',
          'In Contractors you can add, edit and delete contractors. A contractor still assigned to projects cannot be deleted; untick Active instead.',
          'You can delete wrong records: 360-degree photos, financial records, receipts not yet accepted, and documents. Projects are never deleted.',
          'In Liquidation you can mark an unticked checklist item Remove from scope with a reason (for example the variation order number). Its points count, with no work done, and it is labelled in the reports.',
          'Flags & Audit is read-only for you: only the Auditor reviews flags and records findings.',
        ]],
        ['Activity log', [
          'Open Activity Logs to see every staff action and automatic change: who did it, what and when. Filter by area, role and date. Entries cannot be edited or deleted.',
        ]],
        ['Signatures on reports', [
          'Signatures are handwritten (wet signatures). There is no setting for typed names.',
          'Every PDF report prints Prepared by (the person who downloads it) and blank Checked by and Approved by lines that are signed and named by hand.',
        ]],
      ],
    },
    tl: {
      eyebrow: 'System Administrator',
      title: 'Gabay ng Administrator',
      intro: 'Pinamamahalaan ng System Administrator ang mga account, office at automatic flag rules, at maaari itong mag-delete ng maling record. Hindi ito gumagawa o nag-e-edit ng proyekto, at sa Auditor ang flag review at audit findings.',
      sections: [
        ['Pagrepaso ng access requests', [
          'Buksan ang User Management. Nakalista sa Access requests ang mga pending na request kasama ang requested role, office, posisyon at ID.',
          'Pindutin ang Approve para makita ang government-ID image at piliin ang role na ibibigay, ang office (para sa DPWH Personnel lang) at ang posisyon. Kailangan ng uploaded ID para sa PACC, DPWH Personnel at Auditor.',
          'Pindutin ang Reject para tanggihan na may dahilan na hindi bababa sa 5 character. Kapag tinanggihan, buburahin ang account, ang sign-in nito at ang na-upload na ID. Naitatala ang dahilan sa activity log, at maaaring mag-register ulit ang tao.',
        ]],
        ['Pag-check ng ID gamit ang Gemini', [
          'Sa Approve o Reject window, pindutin ang Check ID with Gemini. Ang ID image lang ang ipinapadala ng server sa Gemini API ng Google (free tier, kung saan maaaring gamitin ito ng Google para pagbutihin ang produkto nito).',
          'Ang resulta ay name match, name mismatch o needs review. Pangalan lang ang kinukumpara at hindi nito napapatunayan na tunay ang ID. Hindi ipinapakita o sine-save ang text na nabasa sa ID.',
          'Kapag walang name match, o kapag hindi available o ubos na ang free quota ng Gemini, maaari pa ring i-apruba matapos mong suriin ang ID: maglagay ng override reason. Naitatala ito sa activity log.',
        ]],
        ['Pag-create at pamamahala ng account', [
          'Gamitin ang Create account (may temporary password na hindi bababa sa 8 character; ibigay ito nang pribado) o tingnan ang role tabs: All, Personnel, Admin, PACC at Auditor.',
          'I-edit ang detalye o role, i-suspend ang account na may dahilan, i-reactivate, o i-delete (i-type ang email para kumpirmahin). Hindi maide-delete ang account na may kaugnay na record; i-suspend na lang ito.',
          'Hindi maaaring i-suspend, i-delete o palitan ng Administrator ang role ng sarili niyang account. May protection para sa huling active PACC member.',
        ]],
        ['Mga PACC account', [
          'Maaaring gawin o baguhin ang PACC account sa User Management.',
          'Maaari ring mag-register ang PACC Investigator. Lalabas ang request sa Access requests, kailangan ng uploaded ID, at maaari lang itong i-apruba bilang PACC o tanggihan.',
          'Maaari ring magdagdag, mag-suspend o mag-reactivate ng ibang PACC member ang mga PACC member mula sa PACC Members.',
          'Pribado sa PACC ang PACC activity log. Hindi ito mabubuksan ng Administrator.',
        ]],
        ['Pag-configure ng flag rules', [
          'Buksan ang System Settings → Automatic flag rules.',
          'Itakda kung gaano kalayo sa plano bago maging Yellow at Red, ilang araw puwedeng ma-late ang pagtatapos, ang edad ng litrato, ang layo ng GPS, ang palugit sa petsa ng litrato, at kung gaano kalayo puwedeng mauna ang bayad sa gawain.',
          'Pindutin ang Save and check all projects: muling kinakalkula agad ang bawat flag at maaari itong magbago. Sa Flags & Audit, ang Re-check all now ay gumagawa ng parehong check nang hindi binabago ang rules.',
        ]],
        ['Office, contractor at maling record', [
          'Administrator lang ang nagdadagdag, nag-e-edit o nagde-delete ng office sa Offices & Agencies. Hindi maide-delete ang office na ginagamit ng proyekto o account.',
          'Sa Contractors, maaari kang magdagdag, mag-edit at mag-delete ng contractor. Hindi maide-delete ang contractor na may proyekto pa; i-untick na lang ang Active.',
          'Maaari kang mag-delete ng maling record: 360-degree na litrato, financial records, resibong hindi pa tinatanggap, at dokumento. Hindi kailanman nade-delete ang proyekto.',
          'Sa Liquidation, maaari mong markahan ang hindi pa naka-tick na checklist item bilang Remove from scope na may dahilan (hal. numero ng variation order). Bibilang ang points nito kahit walang ginawang trabaho, at may label ito sa reports.',
          'Read-only sa iyo ang Flags & Audit: Auditor lang ang nagrerepaso ng flag at nagtatala ng finding.',
        ]],
        ['Activity log', [
          'Buksan ang Activity Logs para makita ang bawat aksyon ng staff at awtomatikong pagbabago: sino, ano at kailan. Mag-filter ayon sa area, role at petsa. Hindi maaaring i-edit o i-delete ang mga entry.',
        ]],
        ['Pirma sa mga report', [
          'Sulat-kamay ang lahat ng pirma (wet signature). Walang setting para sa naka-type na pangalan.',
          'Bawat PDF report ay may Prepared by (ang taong nag-download) at blangkong Checked by at Approved by na pinipirmahan at sinusulatan ng pangalan nang kamay.',
        ]],
      ],
    },
  },
  pacc: {
    en: {
      eyebrow: 'PACC portal',
      title: 'PACC Investigator User Guide',
      intro: 'PACC watches the system flags, reviews citizen reports, turns draft cases into cases, manages cases and PACC member accounts, and records PACC completion decisions.',
      sections: [
        ['Get an account and sign in', [
          'Open Sign in → Request an account, choose PACC Investigator and upload a photo of your government ID; the System Administrator approves it. Another PACC member can also add you from Members.',
          'Signing in opens the PACC portal. Change your name, position, photo and password in My account. Your email cannot be changed.',
        ]],
        ['Dashboard and flag alerts', [
          'Dashboard shows the projects by system flag (the flag the system computed, before any Auditor review), the inbox, open cases and open citizen reports.',
          'Flag alerts lists the projects whose system flag became Yellow or Red, newest first, with the reasons. Filter by Red or Yellow.',
        ]],
        ['Inbox and draft cases', [
          'A project enters the Inbox for a system Red (at once, before the Auditor reviews it), an Auditor-confirmed Red, 10 or more open citizen reports, or an open PACC case. Filter by reason. The Reviewed flag column shows the Auditor’s decision; the public already sees the flag before that review.',
          'When a project’s flag turns Red, the system makes a draft case with the Red reasons under Draft cases. No case exists until you act on it.',
          'Open case: write what the case is about (at least 10 characters). Dismiss: write a note (at least 5 characters). Both are recorded in PACC activity. A dismissed draft is not made again while the project stays Red.',
        ]],
        ['Review projects and citizen reports', [
          'Open a project from the Inbox, Projects, Project map or Citizen reports. Its records (phases, progress reports, finance, receipts, 360-degree photos, documents, Auditor decisions and findings) are read-only.',
          'Citizen reports lists the reports from the public. Reports not yet opened are counted at the top. Open the project to see the proof photos.',
          'Close a report, or Close all open reports, as Valid, Invalid or Duplicate. Closing is recorded in PACC activity. A closed report no longer counts toward the 10 that refer a project.',
        ]],
        ['Open and manage cases', [
          'On the project press Open a case: choose the contractor and/or name other respondents, write the charges (at least 10 characters), and attach open citizen reports.',
          'From Under investigation choose Mark as case filed or Dismiss. A filed case can be closed as resolved or dismissed.',
          'Closing is final and cannot be reopened. It closes the attached open reports (resolved as Valid, dismissed as Invalid). Append-only notes can still be added to a closed case; documents (PDF or images, up to 25 MB) only while it is open.',
        ]],
        ['Public case visibility', [
          'Use Show status on the public portal on an open case.',
          'The public can see only Under PACC investigation or Case filed; respondents and notes remain private.',
          'A closed case never shows a public status.',
        ]],
        ['Verify completion', [
          'On a completed project, press Verify completion or Not yet (with a reason). An open PACC case blocks verification.',
          'A project reaches 100% only after both PACC and the Auditor verify it.',
        ]],
        ['Members and activity', [
          'In Members, add a member with a temporary password (share it privately), suspend a member with a reason, reactivate or remove. PACC users cannot act on their own account or remove the last active member. Members with case history can only be suspended.',
          'Activity log lists every PACC action. It is private to PACC, not part of the staff activity logs, and cannot be edited.',
        ]],
      ],
    },
    tl: {
      eyebrow: 'PACC portal',
      title: 'Gabay ng PACC Investigator',
      intro: 'Binabantayan ng PACC ang system flags, nirerepaso ang citizen reports, ginagawang case ang draft cases, namamahala ng cases at PACC member account, at nagtatala ng completion decision.',
      sections: [
        ['Pagkuha ng account at pag-sign in', [
          'Buksan ang Sign in → Request an account, piliin ang PACC Investigator at mag-upload ng litrato ng government ID; aaprubahan ito ng System Administrator. Maaari ka ring idagdag ng ibang PACC member mula sa Members.',
          'Pag nag-sign in, bubukas ang PACC portal. Palitan ang pangalan, posisyon, litrato at password sa My account. Hindi mababago ang iyong email.',
        ]],
        ['Dashboard at flag alerts', [
          'Ipinapakita ng Dashboard ang mga proyekto ayon sa system flag (ang flag na kinalkula ng system, bago ang review ng Auditor), ang inbox, open cases at open citizen reports.',
          'Nakalista sa Flag alerts ang mga proyektong naging Yellow o Red ang system flag, pinakabago muna, kasama ang mga dahilan. Mag-filter ayon sa Red o Yellow.',
        ]],
        ['Inbox at draft cases', [
          'Pumapasok ang proyekto sa Inbox dahil sa system Red (agad, bago pa ang review ng Auditor), Auditor-confirmed Red, 10 o higit pang open citizen reports, o open PACC case. Mag-filter ayon sa dahilan. Ang Reviewed flag column ay ang desisyon ng Auditor; nakikita na ng publiko ang flag kahit bago ang review.',
          'Kapag naging Red ang flag ng proyekto, gumagawa ang system ng draft case kasama ang mga dahilan ng Red sa Draft cases. Walang case hangga’t hindi mo ito inaaksyunan.',
          'Open case: isulat kung tungkol saan ang case (hindi bababa sa 10 character). Dismiss: magsulat ng note (hindi bababa sa 5 character). Parehong naitatala sa PACC activity. Hindi na muling gagawa ng draft na na-dismiss habang Red pa ang proyekto.',
        ]],
        ['Pagrepaso ng proyekto at citizen reports', [
          'Buksan ang proyekto mula sa Inbox, Projects, Project map o Citizen reports. Read-only ang mga rekord nito (phases, progress reports, finance, resibo, 360-degree na litrato, dokumento, desisyon ng Auditor at findings).',
          'Nakalista sa Citizen reports ang mga report mula sa publiko. Binibilang sa itaas ang mga report na hindi pa nabubuksan. Buksan ang proyekto para makita ang proof photos.',
          'I-close ang report, o Close all open reports, bilang Valid, Invalid o Duplicate. Naitatala ito sa PACC activity. Hindi na binibilang ang closed na report sa 10 na nagre-refer ng proyekto.',
        ]],
        ['Pagbukas at pamamahala ng case', [
          'Sa proyekto, pindutin ang Open a case: piliin ang contractor at/o isulat ang ibang respondents, isulat ang charges (hindi bababa sa 10 character), at ilakip ang open citizen reports.',
          'Mula sa Under investigation, piliin ang Mark as case filed o Dismiss. Ang filed na case ay maaaring isara bilang resolved o dismissed.',
          'Final ang pagsasara at hindi na ito mabubuksan muli. Isinasara rin nito ang nakalakip na open reports (resolved bilang Valid, dismissed bilang Invalid). Maaari pa ring magdagdag ng append-only na note sa closed na case; ang dokumento (PDF o image, hanggang 25 MB) ay habang bukas pa lang ito.',
        ]],
        ['Public case visibility', [
          'Gamitin ang Show status on the public portal sa open case.',
          'Makikita lang ng publiko ang Under PACC investigation o Case filed; pribado ang respondents at notes.',
          'Hindi kailanman may public status ang closed case.',
        ]],
        ['Pagberipika ng completion', [
          'Sa completed na proyekto, pindutin ang Verify completion o Not yet (na may dahilan). Hindi makakapag-verify habang may open PACC case.',
          'Magiging 100% lang ang proyekto kapag naberipika na ng PACC at ng Auditor.',
        ]],
        ['Members at activity', [
          'Sa Members, magdagdag ng member na may temporary password (ibigay nang pribado), i-suspend na may dahilan, i-reactivate o tanggalin. Hindi maaaring kumilos ang PACC user sa sariling account o tanggalin ang huling active member. Ang member na may case history ay maaari lang i-suspend.',
          'Nakalista sa Activity log ang bawat aksyon ng PACC. Pribado ito sa PACC, hiwalay sa staff activity log, at hindi mae-edit.',
        ]],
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
