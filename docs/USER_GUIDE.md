# PHOTOASMS user guide · Mwongozo wa mtumiaji

[English](#english) · [Kiswahili](#kiswahili)

> The Kiswahili text should be reviewed by a native speaker before launch.
> Maandishi ya Kiswahili yakaguliwe na mzawa wa lugha kabla ya kuzinduliwa.

---

## English

PHOTOASMS lets your business send SMS to customers on every Tanzanian network. It works on a phone browser. You can add it to your home screen from the browser menu (**Add to Home screen**).

### 1. Create your account

1. Open the site and tap **Create account**.
2. Enter your mobile number (07…, 06… or +255…) or email, and choose a password of at least 8 characters.
3. Enter the 6-digit code we send you. It is valid for 10 minutes.
4. Fill in your business details: name, type and TIN if you have one. Choose your wallet currency, **TZS** or **USD**. You cannot change the currency later, so choose the one you will pay in.
5. You get a small test credit. It can only send to your own verified number until your first top-up.

### 2. Top up your wallet (Wallet)

- **Mobile money:**
  1. Enter the amount and the number to pay from (M-Pesa, Airtel Money, Mixx by Yas or HaloPesa).
  2. Confirm with your PIN on the prompt that appears on that phone.
  3. The balance updates when the payment is confirmed, usually within a minute.
- **Bank transfer:**
  1. Transfer to the bank details shown.
  2. Enter the amount and the bank reference, and upload the slip.
  3. Finance staff approve it and your balance updates. You get an SMS or email.
- Every top-up has a receipt you can download (PDF). Monthly invoices appear on the 1st of each month.
- **Held** money is reserved for messages that are still being sent. Unused holds come back automatically.

### 3. Add contacts (Contacts)

- **Add one:** number, name and optional extra fields, such as `{shop}` or `{amount}`.
- **Import:**
  1. Upload an Excel (.xlsx) or CSV file.
  2. Match the columns (phone, first name and so on).
  3. Choose a group and say how the people agreed to receive messages.
  4. The import report shows valid, invalid and duplicate numbers, and the split by network.
- **Birthdays:** add a birthday as day/month, for example `25/12`, when you add a contact, or import a birthday column. We keep only the day and month, never the year.
- **Groups** let you send to a set of contacts at once.
- **Opt-outs:** numbers that replied STOP or SIMAMA, or used the opt-out link. You will never message them again from this account.

### 4. Sender ID (Sender IDs)

The sender ID is the name people see, such as `MYSHOP` (up to 11 letters or digits).

1. Request your name and upload the letter or documents asked for.
2. Approval is per network and can take several weeks, because the networks must register it.
3. Until it is approved on a network, messages to that network use the default sender ID.

### 5. Send SMS (Send SMS)

1. Choose recipients: paste numbers, pick groups, or both. Duplicates and invalid numbers are removed and shown.
2. Write the message, or pick a **ready-made text** for schools, shops, churches, SACCOs, clinics or greetings, in English or Kiswahili. Replace every part in `[BRACKETS]` with your own details. Use `{first_name}` and other fields to personalise it.
   - The counter shows characters and SMS parts. Plain text gives 160 characters per SMS.
   - Emoji and some symbols switch to a shorter limit (70 per SMS) and can double the cost.
3. Choose the type:
   - **Transactional:** receipts, reminders and codes the person expects. Sent at any time.
   - **Promotional:** offers and marketing. Promotional messages sent at night (20:00–08:00) wait until morning, and an opt-out line is added automatically.
4. Optional: choose your sender ID and schedule a time. Times are Tanzania time (EAT).
5. Tap **Preview**. You see the exact cost by network, the number of recipients and any warnings. Tap **Send test** to send it to your own phone first.
6. Tap **Send**. Large sends ask you to confirm. The cost is held from your wallet. Each message is charged when it is delivered. Messages that are rejected or fail on the network's side are refunded automatically.

Your first two campaigns are checked by our team before sending, usually within working hours. New accounts also have a daily limit for the first 14 days.

### 6. Follow your messages (Campaigns, Messages)

- **Campaigns** shows progress, delivery rate per network and cost. You can **pause**, **resume** or **cancel** a campaign while it is sending. Unsent messages are released back to your wallet.
- **Messages** lets you search by number, status, network or date. The statuses are:
  - **Queued:** waiting to send
  - **Sent:** the network accepted it
  - **Delivered:** reached the phone
  - **Failed** or **Rejected:** not delivered
  - **Expired:** no report within 72 hours
  - **Cancelled**
- Download any list as Excel or CSV.

### 7. Reports

Spending over time, messages by network and status, and exports of messages and wallet transactions.

### 8. Team and settings (Settings)

- **Team:** the owner can invite people by phone or email.
  - **Manager:** can do everything except billing ownership.
  - **Agent:** can send and see only their own sends.
- **Security:** change your password, turn on 2FA (an authenticator app), see your logins and log out everywhere.
- **Notifications:** low-balance alerts by SMS and email, and the balance level that triggers them.
- **Language:** English or Kiswahili. You can also switch at the top of every page.
- **Your data:** download all your data, or ask us to delete your account.

### 9. Automatic messages (Automatic)

- **Birthday messages** go to each contact on their birthday, at the time you choose. People born on 29 February get theirs on 28 February in other years.
- **Repeating reminders** go to the groups you choose every day, every week or every month, for example school fees or a loan payment. In a month that is too short, day 31 means the last day.

How it works:

1. Open **Automatic** and choose birthday or repeating reminder.
2. Pick a ready-made text or write your own, then choose the time and save.
3. Each time it runs, it appears in **Campaigns** and is charged like any other send. Keep enough balance in your wallet. If a run fails, the account owner gets an email.
4. You can **pause**, **resume**, edit or delete it at any time. Dates that pass while it is paused are not sent later.

### 10. Developers

Connect your own system with an API key and webhooks. Your developer can start with a free **test key**, which sends nothing and costs nothing. The API can also send and check **verification codes** (OTP). See the [developer guide](DEVELOPER_GUIDE.md).

### Help

Use **Support** on the site. Include the campaign name or message ID if you have one.

---

## Kiswahili

PHOTOASMS inaiwezesha biashara yako kutuma SMS kwa wateja kwenye mitandao yote ya Tanzania. Inafanya kazi kwenye kivinjari cha simu. Unaweza kuiweka kwenye skrini ya mwanzo kupitia menyu ya kivinjari (**Ongeza kwenye skrini ya mwanzo**).

### 1. Fungua akaunti

1. Fungua tovuti na ubonyeze **Fungua akaunti**.
2. Weka namba yako ya simu (07…, 06… au +255…) au barua pepe, na uchague nenosiri la herufi 8 au zaidi.
3. Weka msimbo wa tarakimu 6 tunaokutumia. Unafanya kazi kwa dakika 10.
4. Jaza taarifa za biashara: jina, aina na TIN kama unayo. Chagua sarafu ya pochi, **TZS** au **USD**. Sarafu haiwezi kubadilishwa baadaye, kwa hiyo chagua ile utakayolipia.
5. Utapata salio dogo la majaribio. Linaweza kutuma kwenye namba yako iliyothibitishwa tu, hadi utakapoongeza salio kwa mara ya kwanza.

### 2. Ongeza salio (Pochi)

- **Pesa kwa simu:**
  1. Weka kiasi na namba utakayolipia (M-Pesa, Airtel Money, Mixx by Yas au HaloPesa).
  2. Thibitisha kwa PIN yako kwenye ujumbe utakaotokea kwenye simu hiyo.
  3. Salio linaongezeka malipo yakithibitishwa, kwa kawaida ndani ya dakika moja.
- **Uhamisho wa benki:**
  1. Hamisha pesa kwenda kwenye taarifa za benki zilizoonyeshwa.
  2. Weka kiasi na kumbukumbu ya benki, na pakia risiti ya benki.
  3. Wafanyakazi wa fedha wanaidhinisha, na salio linaongezeka. Utapata SMS au barua pepe.
- Kila malipo yana risiti ya kupakua (PDF). Ankara za mwezi zinatoka tarehe 1 ya kila mwezi.
- Pesa **iliyozuiliwa** imehifadhiwa kwa ajili ya jumbe zinazoendelea kutumwa. Kiasi kisichotumika kinarudi chenyewe.

### 3. Ongeza anwani (Anwani)

- **Ongeza mmoja:** namba, jina na sehemu nyingine ukipenda, kama `{duka}` au `{kiasi}`.
- **Pakia faili:**
  1. Pakia faili la Excel (.xlsx) au CSV.
  2. Linganisha safu (simu, jina la kwanza n.k.).
  3. Chagua kundi na ueleze jinsi watu walivyokubali kupokea jumbe.
  4. Ripoti ya upakiaji inaonyesha namba sahihi, zisizo sahihi, zilizojirudia na mgawanyo kwa mitandao.
- **Siku za kuzaliwa:** weka siku ya kuzaliwa kama siku/mwezi, kwa mfano `25/12`, unapoongeza anwani, au pakia safu ya siku za kuzaliwa. Tunahifadhi siku na mwezi tu, si mwaka.
- **Makundi** yanakusaidia kutuma kwa anwani nyingi kwa mara moja.
- **Waliojiondoa:** namba zilizojibu STOP au SIMAMA, au zilizotumia kiungo cha kujiondoa. Hutazitumia ujumbe tena kutoka akaunti hii.

### 4. Jina la mtumaji (Majina ya Mtumaji)

Jina la mtumaji ndilo watu wanaloliona, kama `DUKALANGU` (hadi herufi au tarakimu 11).

1. Omba jina lako na upakie barua au nyaraka zinazohitajika.
2. Idhini inatolewa kwa kila mtandao na inaweza kuchukua wiki kadhaa, kwa sababu mitandao lazima ilisajili.
3. Hadi litakapoidhinishwa kwenye mtandao fulani, jumbe kwenda mtandao huo zinatumia jina la mtumaji la kawaida.

### 5. Tuma SMS (Tuma SMS)

1. Chagua wapokeaji: bandika namba, chagua makundi, au vyote viwili. Namba zilizojirudia na zisizo sahihi zinaondolewa na kuonyeshwa.
2. Andika ujumbe, au chagua **ujumbe ulioandaliwa** kwa shule, maduka, makanisa, SACCOS, kliniki au salamu, kwa Kiswahili au Kiingereza. Badilisha kila sehemu iliyo kwenye `[MABANO]` kwa taarifa zako. Tumia `{first_name}` na sehemu nyingine kuufanya uwe wa mtu binafsi.
   - Kihesabu kinaonyesha herufi na idadi ya sehemu za SMS. Maandishi ya kawaida ni herufi 160 kwa SMS moja.
   - Emoji na baadhi ya alama zinapunguza kikomo (70 kwa SMS) na zinaweza kuongeza gharama mara mbili.
3. Chagua aina:
   - **Ya huduma:** risiti, vikumbusho na misimbo ambayo mtu anaitarajia. Inatumwa wakati wowote.
   - **Ya matangazo:** ofa na masoko. Jumbe za matangazo zinazotumwa usiku (20:00–08:00) zinasubiri hadi asubuhi, na mstari wa kujiondoa unaongezwa wenyewe.
4. Ukipenda, chagua jina lako la mtumaji na upange muda. Muda ni saa za Tanzania (EAT).
5. Bonyeza **Hakiki**. Utaona gharama kamili kwa kila mtandao, idadi ya wapokeaji na tahadhari zozote. Bonyeza **Tuma jaribio** ili ujitumie kwanza kwenye simu yako.
6. Bonyeza **Tuma**. Utumaji mkubwa unakuomba uthibitishe. Gharama inazuiliwa kwenye pochi yako. Kila ujumbe unalipiwa ukifika. Jumbe zinazokataliwa au kushindwa kwa upande wa mtandao zinarudishiwa pesa zenyewe.

Kampeni zako mbili za kwanza zinakaguliwa na timu yetu kabla ya kutumwa, kwa kawaida ndani ya saa za kazi. Akaunti mpya pia zina kikomo cha kila siku kwa siku 14 za kwanza.

### 6. Fuatilia jumbe zako (Kampeni, Jumbe)

- **Kampeni** inaonyesha maendeleo, kiwango cha kufika kwa kila mtandao na gharama. Unaweza **kusitisha**, **kuendelea** au **kughairi** kampeni ikiwa inatumwa. Jumbe ambazo hazijatumwa zinarudisha pesa kwenye pochi yako.
- **Jumbe** inakuruhusu kutafuta kwa namba, hali, mtandao au tarehe. Hali za jumbe ni:
  - **Kwenye foleni:** inasubiri kutumwa
  - **Imetumwa:** mtandao umeipokea
  - **Imefika:** imefika kwenye simu
  - **Imeshindwa** au **Imekataliwa:** haikufika
  - **Imepitwa na muda:** hakuna ripoti ndani ya saa 72
  - **Imeghairiwa**
- Pakua orodha yoyote kama Excel au CSV.

### 7. Ripoti

Matumizi kwa muda, jumbe kwa mtandao na hali, na kupakua jumbe na miamala ya pochi.

### 8. Timu na mipangilio (Mipangilio)

- **Timu:** mmiliki anaweza kualika watu kwa simu au barua pepe.
  - **Meneja:** anaweza kufanya kila kitu isipokuwa umiliki wa malipo.
  - **Wakala:** anaweza kutuma na kuona jumbe zake tu.
- **Usalama:** badilisha nenosiri, washa uthibitishaji wa hatua mbili (programu ya authenticator), ona ulipoingia na utoke kila mahali.
- **Arifa:** tahadhari za salio kupungua kwa SMS na barua pepe, na kiwango cha salio kinachozianzisha.
- **Lugha:** Kiingereza au Kiswahili. Unaweza pia kubadili juu ya kila ukurasa.
- **Taarifa zako:** pakua taarifa zako zote, au tuombe tufute akaunti yako.

### 9. Jumbe za kujirudia (Za kujirudia)

- **Salamu za siku ya kuzaliwa** zinatumwa kwa kila mtu siku yake ya kuzaliwa, saa unayochagua. Waliozaliwa tarehe 29 Februari wanazipata tarehe 28 Februari katika miaka mingine.
- **Vikumbusho vya kujirudia** vinatumwa kwa makundi unayochagua kila siku, kila wiki au kila mwezi, kwa mfano ada ya shule au marejesho ya mkopo. Mwezi ukiwa mfupi, tarehe 31 inamaanisha siku ya mwisho ya mwezi.

Jinsi inavyofanya kazi:

1. Fungua **Za kujirudia** na uchague salamu za kuzaliwa au kikumbusho.
2. Chagua ujumbe ulioandaliwa au andika wako, kisha chagua saa na uhifadhi.
3. Kila inapotumwa, inaonekana kwenye **Kampeni** na inalipiwa kama utumaji mwingine. Hakikisha pochi ina salio la kutosha. Ikishindwa kutumwa, mmiliki wa akaunti anapata barua pepe.
4. Unaweza **kusitisha**, **kuendelea**, kuhariri au kufuta wakati wowote. Tarehe zilizopita ikiwa imesitishwa hazitumwi baadaye.

### 10. Wasanidi

Unganisha mfumo wako kwa ufunguo wa API na webhooks. Msanidi wako anaweza kuanza na **ufunguo wa majaribio** wa bure, ambao hautumi SMS wala kutoza. API inaweza pia kutuma na kukagua **namba za uthibitisho** (OTP). Angalia [mwongozo wa wasanidi](DEVELOPER_GUIDE.md) (kwa Kiingereza).

### Msaada

Tumia **Wasiliana nasi** kwenye tovuti. Weka jina la kampeni au namba ya ujumbe kama unayo.
