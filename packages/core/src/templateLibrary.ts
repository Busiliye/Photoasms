/**
 * Ready-made messages in English and Kiswahili, written for PHOTOASMS.
 * {first_name} / {jina} is filled from contacts. Words in [CAPITALS] are blanks the sender fills in by hand.
 * All texts use the plain SMS alphabet and fit in one SMS before any opt-out line. Clinic texts never name a condition.
 * Kiswahili needs native-speaker review.
 */
export type TemplateSector = 'greetings' | 'school' | 'shop' | 'faith' | 'sacco' | 'clinic';

export interface LibraryTemplate {
  id: string;
  sector: TemplateSector;
  type: 'transactional' | 'promotional';
  name: { en: string; sw: string };
  body: { en: string; sw: string };
}

export const TEMPLATE_SECTORS: Record<TemplateSector, { en: string; sw: string }> = {
  greetings: { en: 'Greetings', sw: 'Salamu' },
  school: { en: 'Schools', sw: 'Shule' },
  shop: { en: 'Shops and businesses', sw: 'Maduka na biashara' },
  faith: { en: 'Churches and faith groups', sw: 'Makanisa na vikundi vya dini' },
  sacco: { en: 'SACCOs and savings groups', sw: 'SACCOS na vikoba' },
  clinic: { en: 'Clinics', sw: 'Kliniki' },
};

const t = (id: string, sector: TemplateSector, type: LibraryTemplate['type'], nameEn: string, nameSw: string, en: string, sw: string): LibraryTemplate => ({ id, sector, type, name: { en: nameEn, sw: nameSw }, body: { en, sw } });

export const TEMPLATE_LIBRARY: readonly LibraryTemplate[] = [
  t('birthday', 'greetings', 'promotional', 'Birthday wishes', 'Salamu za siku ya kuzaliwa', 'Happy birthday {first_name}! We wish you good health and joy today. From all of us at [BUSINESS].', 'Heri ya siku ya kuzaliwa {jina}! Tunakutakia afya njema na furaha leo. Kutoka kwetu sote [BIASHARA].'),
  t('new-year', 'greetings', 'promotional', 'New Year wishes', 'Salamu za Mwaka Mpya', 'Happy New Year {first_name}! Thank you for being with us. We look forward to serving you this year. [BUSINESS]', 'Heri ya Mwaka Mpya {jina}! Asante kwa kuwa nasi. Tunatarajia kukuhudumia mwaka huu. [BIASHARA]'),
  t('thank-you', 'greetings', 'promotional', 'Thank a customer', 'Kumshukuru mteja', 'Thank you {first_name} for choosing [BUSINESS]. Tell us how we can serve you better: call [PHONE].', 'Asante {jina} kwa kuchagua [BIASHARA]. Tuambie tukuhudumie vipi vizuri zaidi: piga [SIMU].'),

  t('school-fees', 'school', 'transactional', 'School fees reminder', 'Kukumbusha ada', 'Dear {first_name}, school fees of TZS [AMOUNT] are due on [DATE]. If you have already paid, please ignore this message. [SCHOOL]', 'Ndugu {jina}, ada ya TZS [KIASI] inatakiwa kulipwa kabla ya [TAREHE]. Kama umeshalipa, puuza ujumbe huu. [SHULE]'),
  t('school-meeting', 'school', 'transactional', 'Parents meeting', 'Mkutano wa wazazi', 'Dear {first_name}, you are invited to the parents meeting on [DATE] at [TIME], at the school. Please be on time. [SCHOOL]', 'Ndugu {jina}, unaalikwa kwenye mkutano wa wazazi tarehe [TAREHE] saa [SAA], shuleni. Tafadhali fika mapema. [SHULE]'),
  t('school-open', 'school', 'transactional', 'School opening day', 'Siku ya kufungua shule', 'Dear {first_name}, school opens on [DATE]. Students should arrive by [TIME] with their uniform and supplies. [SCHOOL]', 'Ndugu {jina}, shule inafunguliwa tarehe [TAREHE]. Wanafunzi wafike kabla ya saa [SAA] wakiwa na sare na vifaa. [SHULE]'),
  t('school-results', 'school', 'transactional', 'Results are ready', 'Matokeo yako tayari', 'Dear {first_name}, exam results are ready. Please collect the report from the school office from [DATE]. [SCHOOL]', 'Ndugu {jina}, matokeo ya mitihani yako tayari. Chukua ripoti ofisi ya shule kuanzia [TAREHE]. [SHULE]'),
  t('school-absent', 'school', 'transactional', 'Student absent', 'Mwanafunzi hayupo', 'Dear {first_name}, your child was not in school today. Please call [PHONE] to tell us why. [SCHOOL]', 'Ndugu {jina}, mtoto wako hakufika shuleni leo. Tafadhali piga [SIMU] utujulishe sababu. [SHULE]'),

  t('shop-ready', 'shop', 'transactional', 'Order ready', 'Oda iko tayari', 'Hello {first_name}, your order [NUMBER] is ready. Collect it at [PLACE] before [TIME]. [BUSINESS]', 'Habari {jina}, oda yako [NAMBA] iko tayari. Ichukue [MAHALI] kabla ya saa [SAA]. [BIASHARA]'),
  t('shop-paid', 'shop', 'transactional', 'Payment received', 'Malipo yamepokelewa', 'Hello {first_name}, we have received TZS [AMOUNT]. Receipt number: [NUMBER]. Thank you. [BUSINESS]', 'Habari {jina}, tumepokea TZS [KIASI]. Namba ya risiti: [NAMBA]. Asante. [BIASHARA]'),
  t('shop-due', 'shop', 'transactional', 'Payment reminder', 'Kukumbusha malipo', 'Hello {first_name}, a friendly reminder that TZS [AMOUNT] is due on [DATE]. Questions? Call [PHONE]. [BUSINESS]', 'Habari {jina}, tunakukumbusha kuwa TZS [KIASI] inatakiwa kulipwa tarehe [TAREHE]. Maswali? Piga [SIMU]. [BIASHARA]'),
  t('shop-rent', 'shop', 'transactional', 'Rent reminder', 'Kukumbusha kodi ya nyumba', 'Hello {first_name}, rent of TZS [AMOUNT] is due on [DATE]. If you have already paid, thank you. [LANDLORD]', 'Habari {jina}, kodi ya TZS [KIASI] inatakiwa kulipwa tarehe [TAREHE]. Kama umeshalipa, asante. [MWENYE NYUMBA]'),
  t('shop-offer', 'shop', 'promotional', 'Special offer', 'Ofa maalum', 'Hello {first_name}! Get [OFFER] on [PRODUCT] until [DATE]. Visit us at [PLACE]. [BUSINESS]', 'Habari {jina}! Pata [OFA] kwa [BIDHAA] hadi [TAREHE]. Tutembelee [MAHALI]. [BIASHARA]'),
  t('shop-arrival', 'shop', 'promotional', 'New stock', 'Mzigo mpya', 'Hello {first_name}, new [PRODUCT] has arrived at [BUSINESS]. Come early for the best choice. Call [PHONE].', 'Habari {jina}, [BIDHAA] mpya zimefika [BIASHARA]. Wahi uchague mapema. Piga [SIMU].'),

  t('faith-service', 'faith', 'transactional', 'Service reminder', 'Kukumbusha ibada', 'Dear {first_name}, you are welcome to our service on [DAY] at [TIME]. Come with your family. [CHURCH]', 'Mpendwa {jina}, unakaribishwa kwenye ibada siku ya [SIKU] saa [SAA]. Njoo na familia yako. [KANISA]'),
  t('faith-event', 'faith', 'transactional', 'Special event', 'Tukio maalum', 'Dear {first_name}, join us for [EVENT] on [DATE] at [TIME], [PLACE]. All are welcome. [CHURCH]', 'Mpendwa {jina}, karibu kwenye [TUKIO] tarehe [TAREHE] saa [SAA], [MAHALI]. Wote mnakaribishwa. [KANISA]'),
  t('faith-giving', 'faith', 'transactional', 'Thank you for giving', 'Asante kwa sadaka', 'Dear {first_name}, we have received your gift of TZS [AMOUNT]. Thank you and God bless you. [CHURCH]', 'Mpendwa {jina}, tumepokea sadaka yako ya TZS [KIASI]. Asante na Mungu akubariki. [KANISA]'),
  t('faith-group', 'faith', 'transactional', 'Group meeting', 'Mkutano wa kikundi', 'Dear {first_name}, our [GROUP] group meets on [DAY] at [TIME], [PLACE]. Please let us know if you cannot come. [CHURCH]', 'Mpendwa {jina}, kikundi cha [KIKUNDI] kinakutana [SIKU] saa [SAA], [MAHALI]. Tujulishe kama hutaweza kufika. [KANISA]'),

  t('sacco-contribution', 'sacco', 'transactional', 'Contribution reminder', 'Kukumbusha mchango', 'Hello {first_name}, your contribution of TZS [AMOUNT] is due on [DATE]. Thank you for saving with us. [GROUP]', 'Habari {jina}, mchango wako wa TZS [KIASI] unatakiwa tarehe [TAREHE]. Asante kwa kuweka akiba nasi. [KIKUNDI]'),
  t('sacco-loan', 'sacco', 'transactional', 'Loan repayment reminder', 'Kukumbusha rejesho la mkopo', 'Hello {first_name}, your loan repayment of TZS [AMOUNT] is due on [DATE]. For help, call [PHONE]. [GROUP]', 'Habari {jina}, rejesho lako la mkopo la TZS [KIASI] linatakiwa tarehe [TAREHE]. Kwa msaada piga [SIMU]. [KIKUNDI]'),
  t('sacco-received', 'sacco', 'transactional', 'Contribution received', 'Mchango umepokelewa', 'Hello {first_name}, we have received your contribution of TZS [AMOUNT] on [DATE]. Thank you. [GROUP]', 'Habari {jina}, tumepokea mchango wako wa TZS [KIASI] tarehe [TAREHE]. Asante. [KIKUNDI]'),
  t('sacco-meeting', 'sacco', 'transactional', 'Members meeting', 'Mkutano wa wanachama', 'Hello {first_name}, the members meeting is on [DATE] at [TIME], [PLACE]. Your attendance matters. [GROUP]', 'Habari {jina}, mkutano wa wanachama ni tarehe [TAREHE] saa [SAA], [MAHALI]. Kuhudhuria kwako ni muhimu. [KIKUNDI]'),

  t('clinic-appointment', 'clinic', 'transactional', 'Appointment reminder', 'Kukumbusha miadi', 'Hello {first_name}, you have an appointment on [DATE] at [TIME]. To change it, call [PHONE]. [CLINIC]', 'Habari {jina}, una miadi tarehe [TAREHE] saa [SAA]. Kubadilisha muda, piga [SIMU]. [KLINIKI]'),
  t('clinic-visit', 'clinic', 'transactional', 'Time for your next visit', 'Muda wa kurudi kliniki', 'Hello {first_name}, it is time for your next visit. We are open [DAYS] from [TIME]. Call [PHONE]. [CLINIC]', 'Habari {jina}, muda wako wa kurudi umefika. Tunafungua [SIKU] kuanzia saa [SAA]. Piga [SIMU]. [KLINIKI]'),
  t('clinic-hours', 'clinic', 'transactional', 'Change of opening hours', 'Mabadiliko ya saa za kazi', 'Hello {first_name}, on [DATE] we will be open from [TIME] to [TIME]. For emergencies, call [PHONE]. [CLINIC]', 'Habari {jina}, tarehe [TAREHE] tutafungua saa [SAA] hadi saa [SAA]. Kwa dharura piga [SIMU]. [KLINIKI]'),
  t('clinic-collect', 'clinic', 'transactional', 'Ready to collect', 'Iko tayari kuchukuliwa', 'Hello {first_name}, your document is ready at reception. Please bring your ID. Open until [TIME]. [CLINIC]', 'Habari {jina}, hati yako iko tayari mapokezi. Njoo na kitambulisho. Tunafunga saa [SAA]. [KLINIKI]'),
];

/** True when a text still has a blank such as [AMOUNT] or [MWENYE NYUMBA]. */
export function hasUnfilledBlanks(body: string): boolean {
  return /\[[A-Z]{3,}(?: [A-Z]+)*\]/.test(body);
}
