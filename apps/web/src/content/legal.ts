/** Draft legal texts written for PHOTOASMS. They are starting points only and must be reviewed by a Tanzanian lawyer before launch. */
type Doc = { title: string; updated: string; sections: [string, string][] };

export const TERMS: Record<'en' | 'sw', Doc> = {
  en: {
    title: 'Terms of Service (draft)',
    updated: 'Draft for legal review — not yet in force',
    sections: [
      ['Who we are', 'PHOTOASMS provides a platform for sending SMS messages to mobile numbers in Tanzania. These terms apply between PHOTOASMS and the business or person that opens an account ("you").'],
      ['Your account', 'You must give correct business details, keep your login details secret and tell us at once if you think someone else used your account. You are responsible for everything sent from your account, including by your team members and API keys.'],
      ['Permission to message', 'You may only send messages to people who agreed to receive them from you, and you must stop when they ask. Promotional messages must include a way to opt out. We may add opt-out text and block numbers that opted out.'],
      ['Content you may not send', 'You may not send messages that are unlawful, fraudulent, misleading, hateful, sexual, about gambling without a licence, that pretend to be another organisation, or that ask people for PINs or passwords. We may review, delay, block or cancel messages and suspend accounts that break these rules.'],
      ['Sender IDs', 'A sender ID must belong to your business. Each mobile network approves sender IDs separately and may refuse or withdraw approval. Until a sender ID is approved on a network, we use our default sender on that network.'],
      ['Prices and payment', 'You pay in advance by topping up your wallet in TZS or USD. The price of each send is shown before you confirm it. Prices may change; changes apply to sends made after the change. VAT is charged as required by law. Wallet balances are not interest-bearing and are not converted between currencies.'],
      ['Refunds for failed messages', 'Messages rejected by a network or not delivered because of a provider fault are refunded to your wallet. Messages that fail because the number is switched off, full or does not exist are charged. Unused wallet balance may be refunded on request after account closure, less any amounts owed.'],
      ['Service availability', 'We work to keep the service available, but delivery depends on mobile networks outside our control. We do not guarantee that every message is delivered or delivered within a given time.'],
      ['Liability', 'To the extent the law allows, our total liability to you in any 12-month period is limited to the amount you paid us in that period. We are not liable for indirect losses such as lost profits.'],
      ['Suspension and closing', 'We may suspend or close an account that breaks these terms, puts the platform at risk, or when the law or a regulator requires it. You may close your account at any time from Settings.'],
      ['Changes and law', 'We will tell you about material changes to these terms before they apply. These terms are governed by the laws of the United Republic of Tanzania.'],
    ],
  },
  sw: {
    title: 'Masharti ya Huduma (rasimu)',
    updated: 'Rasimu kwa ukaguzi wa kisheria — bado hayajaanza kutumika',
    sections: [
      ['Sisi ni nani', 'PHOTOASMS inatoa jukwaa la kutuma jumbe za SMS kwa namba za simu nchini Tanzania. Masharti haya yanahusu PHOTOASMS na biashara au mtu anayefungua akaunti ("wewe").'],
      ['Akaunti yako', 'Lazima utoe taarifa sahihi za biashara, utunze siri za kuingia, na utujulishe mara moja ukidhani mtu mwingine ametumia akaunti yako. Unawajibika kwa kila kinachotumwa kutoka akaunti yako, ikiwemo na wanatimu wako na funguo za API.'],
      ['Ruhusa ya kutuma ujumbe', 'Tuma jumbe kwa watu waliokubali kupokea jumbe kutoka kwako tu, na uache wanapoomba. Jumbe za matangazo lazima ziwe na njia ya kujiondoa. Tunaweza kuongeza maandishi ya kujiondoa na kuzuia namba zilizojiondoa.'],
      ['Maudhui yasiyoruhusiwa', 'Hairuhusiwi kutuma jumbe zinazovunja sheria, za udanganyifu, za kupotosha, za chuki, za ngono, za kamari bila leseni, zinazojifanya taasisi nyingine, au zinazoomba PIN au nenosiri. Tunaweza kukagua, kuchelewesha, kuzuia au kufuta jumbe na kusimamisha akaunti zinazovunja masharti haya.'],
      ['Majina ya mtumaji', 'Jina la mtumaji lazima liwe la biashara yako. Kila mtandao huidhinisha majina ya mtumaji peke yake na unaweza kukataa au kuondoa idhini. Hadi jina litakapoidhinishwa kwenye mtandao, tunatumia jina letu la kawaida kwenye mtandao huo.'],
      ['Bei na malipo', 'Unalipa kabla kwa kuongeza salio kwenye pochi yako kwa TZS au USD. Bei ya kila utumaji huonyeshwa kabla hujathibitisha. Bei zinaweza kubadilika; mabadiliko yanahusu utumaji baada ya mabadiliko. VAT hutozwa kwa mujibu wa sheria. Salio halizai riba na halibadilishwi kati ya sarafu.'],
      ['Marejesho kwa jumbe zilizoshindwa', 'Jumbe zilizokataliwa na mtandao au zisizofika kwa hitilafu ya mtoa huduma hurejeshwa kwenye pochi yako. Jumbe zinazoshindwa kwa sababu simu imezimwa, imejaa au namba haipo hutozwa. Salio lisilotumika linaweza kurejeshwa kwa ombi baada ya kufunga akaunti, baada ya kutoa madeni yoyote.'],
      ['Upatikanaji wa huduma', 'Tunajitahidi huduma ipatikane wakati wote, lakini ufikishaji unategemea mitandao ya simu ambayo hatuidhibiti. Hatuhakikishi kila ujumbe utafika au utafika ndani ya muda fulani.'],
      ['Dhima', 'Kwa kiwango sheria inavyoruhusu, dhima yetu yote kwako katika kipindi cha miezi 12 ni kiasi ulichotulipa katika kipindi hicho. Hatuwajibiki kwa hasara zisizo za moja kwa moja kama faida iliyopotea.'],
      ['Kusimamisha na kufunga', 'Tunaweza kusimamisha au kufunga akaunti inayovunja masharti haya, inayohatarisha jukwaa, au sheria au mamlaka inapotaka. Unaweza kufunga akaunti yako wakati wowote kupitia Mipangilio.'],
      ['Mabadiliko na sheria', 'Tutakujulisha mabadiliko makubwa ya masharti haya kabla hayajaanza. Masharti haya yanaongozwa na sheria za Jamhuri ya Muungano wa Tanzania.'],
    ],
  },
};

export const PRIVACY: Record<'en' | 'sw', Doc> = {
  en: {
    title: 'Privacy Policy (draft)',
    updated: 'Draft for review against the Personal Data Protection Act, 2022 — not yet in force',
    sections: [
      ['What we collect', 'Account data (name, phone, email, business details, TIN), payment records, the contacts and messages you upload or send, delivery reports, and technical data such as IP address and device type for security.'],
      ['Why we use it', 'To provide the service, bill you, prevent fraud and spam, meet legal duties (for example tax and regulator requests), and improve the platform. We do not sell personal data or use your contacts for our own marketing.'],
      ['Your contacts', 'For the contacts you upload, you are the data controller and we process them on your behalf only to deliver your messages. You must have a lawful basis to message them.'],
      ['Sharing', 'We share data only as needed with mobile networks and SMS aggregators (to deliver messages), payment providers (to process top-ups), hosting providers, and authorities when the law requires it.'],
      ['Where data is kept', 'Data is stored on secure servers. If any data is transferred outside Tanzania, we do so only as the law allows and with suitable safeguards.'],
      ['How long we keep it', 'Message texts are kept for the retention period set on the platform (default 365 days) and then removed. Billing records are kept as long as tax law requires.'],
      ['Security', 'Passwords are hashed, sensitive fields and documents are encrypted, staff use two-factor authentication, and every admin action is logged.'],
      ['Your rights', 'You can ask to see, correct, export or delete your personal data. Account owners can export data and delete a person’s data from Settings. Contact us through the support page for other requests.'],
      ['Contact', 'Write to us through the support page. We will answer within the time the law requires.'],
    ],
  },
  sw: {
    title: 'Sera ya Faragha (rasimu)',
    updated: 'Rasimu kwa ukaguzi dhidi ya Sheria ya Ulinzi wa Taarifa Binafsi, 2022 — bado haijaanza kutumika',
    sections: [
      ['Tunachokusanya', 'Taarifa za akaunti (jina, simu, barua pepe, taarifa za biashara, TIN), kumbukumbu za malipo, anwani na jumbe unazopakia au kutuma, ripoti za ufikishaji, na taarifa za kiufundi kama anwani ya IP na aina ya kifaa kwa ajili ya usalama.'],
      ['Kwa nini tunazitumia', 'Kutoa huduma, kukutoza, kuzuia udanganyifu na jumbe taka, kutimiza wajibu wa kisheria (kwa mfano kodi na maombi ya mamlaka), na kuboresha jukwaa. Hatuuzi taarifa binafsi wala kutumia anwani zako kwa matangazo yetu.'],
      ['Anwani zako', 'Kwa anwani unazopakia, wewe ndiye mdhibiti wa taarifa na sisi tunazichakata kwa niaba yako ili kufikisha jumbe zako tu. Lazima uwe na msingi halali wa kuwatumia jumbe.'],
      ['Kushirikisha', 'Tunashirikisha taarifa kwa kiwango kinachohitajika tu na mitandao ya simu na wasambazaji wa SMS (kufikisha jumbe), watoa huduma za malipo (kuchakata malipo), watoa huduma za seva, na mamlaka sheria inapotaka.'],
      ['Mahali taarifa zinapohifadhiwa', 'Taarifa huhifadhiwa kwenye seva salama. Taarifa zikihamishwa nje ya Tanzania, tunafanya hivyo kwa kadiri sheria inavyoruhusu na kwa kinga zinazofaa.'],
      ['Muda wa kuhifadhi', 'Maandishi ya jumbe huhifadhiwa kwa muda uliowekwa kwenye jukwaa (siku 365 kwa kawaida) kisha huondolewa. Kumbukumbu za malipo huhifadhiwa kwa muda unaotakiwa na sheria za kodi.'],
      ['Usalama', 'Manenosiri huhifadhiwa kwa usimbaji wa njia moja, taarifa nyeti na nyaraka husimbwa, wafanyakazi hutumia uthibitisho wa hatua mbili, na kila kitendo cha utawala hurekodiwa.'],
      ['Haki zako', 'Unaweza kuomba kuona, kusahihisha, kupakua au kufuta taarifa zako binafsi. Wamiliki wa akaunti wanaweza kupakua taarifa na kufuta taarifa za mtu kupitia Mipangilio. Wasiliana nasi kupitia ukurasa wa msaada kwa maombi mengine.'],
      ['Mawasiliano', 'Tuandikie kupitia ukurasa wa msaada. Tutajibu ndani ya muda unaotakiwa na sheria.'],
    ],
  },
};

export const FAQ: Record<'en' | 'sw', [string, string][]> = {
  en: [
    ['How is the price calculated?', 'Each message is split into segments: 160 standard characters per segment, or 70 when it contains emoji or special symbols (longer messages use 153 or 67 per segment). The price is the number of segments times the rate for the recipient’s network. You see the exact total before you confirm.'],
    ['Which networks can I reach?', 'Vodacom, Airtel, Yas (formerly Tigo), Halotel and TTCL subscribers in Tanzania.'],
    ['How do I top up?', 'Go to Wallet and choose mobile money (M-Pesa, Airtel Money, Mixx by Yas or HaloPesa) or bank transfer. Mobile money top-ups appear as soon as the payment is confirmed. Bank transfers are confirmed by our finance team.'],
    ['Why does my message show PHOTOASMS as the sender?', 'Your own sender ID must be approved by each network. Until then we use our default sender on that network. Apply under Sender IDs.'],
    ['What happens if a message fails?', 'If the network rejects it or a provider fault stops it, the money goes back to your wallet. If the phone is off or the number does not exist, the message is charged.'],
    ['Can people stop my messages?', 'Yes. Promotional messages include an opt-out link or STOP instructions. Numbers that opt out are never messaged again from your account.'],
    ['Why are promotional messages delayed at night?', 'To respect people’s rest, promotional messages are not sent between 20:00 and 08:00 Tanzania time. They start automatically in the morning.'],
    ['Do you have an API?', 'Yes. Create an API key under Developers and see the API reference for examples in cURL, Python, PHP and JavaScript.'],
  ],
  sw: [
    ['Bei inakokotolewaje?', 'Kila ujumbe hugawanywa katika sehemu: herufi 160 za kawaida kwa sehemu, au 70 ukiwa na emoji au alama maalum (jumbe ndefu hutumia 153 au 67 kwa sehemu). Bei ni idadi ya sehemu mara bei ya mtandao wa mpokeaji. Unaona jumla kamili kabla ya kuthibitisha.'],
    ['Ninaweza kufikia mitandao gani?', 'Wateja wa Vodacom, Airtel, Yas (zamani Tigo), Halotel na TTCL nchini Tanzania.'],
    ['Ninaongezaje salio?', 'Nenda Pochi uchague pesa za simu (M-Pesa, Airtel Money, Mixx by Yas au HaloPesa) au uhamisho wa benki. Salio la pesa za simu huonekana malipo yakithibitishwa. Uhamisho wa benki huthibitishwa na timu yetu ya fedha.'],
    ['Kwa nini ujumbe wangu unaonyesha PHOTOASMS kama mtumaji?', 'Jina lako la mtumaji lazima liidhinishwe na kila mtandao. Hadi hapo tunatumia jina letu la kawaida kwenye mtandao huo. Omba kupitia Majina ya Mtumaji.'],
    ['Ujumbe ukishindwa inakuwaje?', 'Mtandao ukiukataa au hitilafu ya mtoa huduma ikiuzuia, pesa hurudi kwenye pochi yako. Simu ikiwa imezimwa au namba haipo, ujumbe hutozwa.'],
    ['Watu wanaweza kuzuia jumbe zangu?', 'Ndiyo. Jumbe za matangazo zina kiungo cha kujiondoa au maelekezo ya SIMAMA. Namba zilizojiondoa hazitumiwi jumbe tena kutoka akaunti yako.'],
    ['Kwa nini jumbe za matangazo huchelewa usiku?', 'Kuheshimu mapumziko ya watu, jumbe za matangazo hazitumwi kati ya saa 2:00 usiku na saa 2:00 asubuhi kwa saa za Tanzania. Huanza zenyewe asubuhi.'],
    ['Mna API?', 'Ndiyo. Tengeneza ufunguo wa API kupitia Wasanidi na uangalie maelekezo ya API kwa mifano ya cURL, Python, PHP na JavaScript.'],
  ],
};
