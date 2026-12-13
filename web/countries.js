// Ściągawki krajów: najważniejsze praktyczne informacje dla podróżujących z Polski (stan na koniec 2026 r.).
// Gniazdka w Polsce: typ E (pasuje też płaska wtyczka C). „Jak w Polsce” = bez przejściówki.
const EU_ROAM = 'Jak w Polsce: roaming UE/EOG, rozmowy, SMS-y i internet w ramach Twojego abonamentu.';
const NO_EU_ROAM = 'Poza roamingiem UE: sprawdź ofertę operatora albo kup lokalną kartę eSIM, inaczej może być drogo.';
const PLUG_OK = 'Jak w Polsce (typ C/E/F), przejściówka niepotrzebna.';
const PLUG_G = 'Typ G (brytyjski, trzy płaskie bolce). Potrzebna przejściówka.';
const SAME_TIME = 'Ta sama godzina co w Polsce.';
const H1 = '1 godzina więcej niż w Polsce.';
const M1 = '1 godzina mniej niż w Polsce.';
const EKUZ = 'Weź kartę EKUZ (leczenie na zasadach jak u miejscowych) i ubezpieczenie turystyczne.';

export const COUNTRIES = {
  GR: { name: 'Grecja', flag: '🇬🇷', sos: '112', cur: 'Euro (EUR)', plug: PLUG_OK, roam: EU_ROAM, time: H1,
    road: 'Ruch prawostronny. Autostrady płatne na bramkach (gotówka lub karta). Promy na wyspy warto rezerwować wcześniej.',
    tip: 'W restauracjach zwykle 5–10% albo zaokrąglenie rachunku.', tipExtra: `${EKUZ} Papieru toaletowego zwykle nie wrzuca się do muszli, tylko do kosza obok.`,
    ph: [['Dzień dobry', 'Kaliméra', 'Καλημέρα'], ['Dziękuję', 'Efcharistó', 'Ευχαριστώ'], ['Proszę', 'Parakaló', 'Παρακαλώ'], ['Przepraszam', 'Signómi', 'Συγγνώμη'],
      ['Ile kosztuje?', 'Póso káni?', 'Πόσο κάνει;'], ['Rachunek proszę', 'To logariasmó, parakaló', 'Τον λογαριασμό, παρακαλώ'], ['Tak / Nie', 'Ne / Óchi', 'Ναι / Όχι'], ['Na zdrowie!', 'Jámas!', 'Γεια μας!']] },
  HR: { name: 'Chorwacja', flag: '🇭🇷', sos: '112', cur: 'Euro (EUR)', plug: PLUG_OK, roam: EU_ROAM, time: SAME_TIME,
    road: 'Ruch prawostronny. Autostrady płatne na bramkach. Światła mijania w dzień obowiązkowe zimą.', tip: 'Około 10% w restauracjach.', tipExtra: EKUZ,
    ph: [['Dzień dobry', 'Dobar dan'], ['Dziękuję', 'Hvala'], ['Proszę', 'Molim'], ['Przepraszam', 'Oprostite'], ['Ile kosztuje?', 'Koliko košta?'], ['Na zdrowie!', 'Živjeli!']] },
  IT: { name: 'Włochy', flag: '🇮🇹', sos: '112', cur: 'Euro (EUR)', plug: 'Zwykle jak w Polsce (typ F); bywa też typ L, do którego pasuje płaska wtyczka C.', roam: EU_ROAM, time: SAME_TIME,
    road: 'Ruch prawostronny. Autostrady płatne na bramkach. Uwaga na strefy ZTL w centrach miast: wjazd bez zezwolenia to mandat.',
    tip: 'Często w rachunku jest „coperto” (opłata za nakrycie); napiwek dobrowolny.', tipExtra: EKUZ,
    ph: [['Dzień dobry', 'Buongiorno'], ['Dziękuję', 'Grazie'], ['Proszę', 'Per favore'], ['Przepraszam', 'Scusi'], ['Ile kosztuje?', 'Quanto costa?'], ['Na zdrowie!', 'Salute!']] },
  ES: { name: 'Hiszpania', flag: '🇪🇸', sos: '112', cur: 'Euro (EUR)', plug: PLUG_OK, roam: EU_ROAM, time: SAME_TIME,
    road: 'Ruch prawostronny. Większość autostrad (autovía) bezpłatna, część (autopista, AP) płatna.', tip: 'Dobrowolny, zwykle drobne albo do 10%.', tipExtra: EKUZ,
    ph: [['Dzień dobry', 'Buenos días'], ['Dziękuję', 'Gracias'], ['Proszę', 'Por favor'], ['Przepraszam', 'Perdón'], ['Ile kosztuje?', '¿Cuánto cuesta?'], ['Na zdrowie!', '¡Salud!']] },
  PT: { name: 'Portugalia', flag: '🇵🇹', sos: '112', cur: 'Euro (EUR)', plug: PLUG_OK, roam: EU_ROAM, time: M1,
    road: 'Ruch prawostronny. Część autostrad ma tylko elektroniczne bramki: wypożyczalnie zwykle dają urządzenie do opłat, własnym autem trzeba się zarejestrować.',
    tip: '5–10% w restauracjach.', tipExtra: EKUZ,
    ph: [['Dzień dobry', 'Bom dia'], ['Dziękuję', 'Obrigado / Obrigada'], ['Proszę', 'Por favor'], ['Przepraszam', 'Desculpe'], ['Ile kosztuje?', 'Quanto custa?'], ['Na zdrowie!', 'Saúde!']] },
  FR: { name: 'Francja', flag: '🇫🇷', sos: '112', cur: 'Euro (EUR)', plug: PLUG_OK, roam: EU_ROAM, time: SAME_TIME,
    road: 'Ruch prawostronny. Autostrady płatne na bramkach (péage). W wielu miastach naklejka ekologiczna Crit’Air.', tip: 'Obsługa wliczona w cenę; zostawia się drobne.', tipExtra: EKUZ,
    ph: [['Dzień dobry', 'Bonjour'], ['Dziękuję', 'Merci'], ['Proszę', 'S’il vous plaît'], ['Przepraszam', 'Pardon'], ['Ile kosztuje?', 'C’est combien ?'], ['Na zdrowie!', 'Santé !']] },
  CZ: { name: 'Czechy', flag: '🇨🇿', sos: '112', cur: 'Korona czeska (CZK)', plug: PLUG_OK, roam: EU_ROAM, time: SAME_TIME,
    road: 'Ruch prawostronny. Na autostrady potrzebna elektroniczna winieta (edalnice.cz).', tip: 'Około 10% albo zaokrąglenie.', tipExtra: EKUZ,
    ph: [['Dzień dobry', 'Dobrý den'], ['Dziękuję', 'Děkuji'], ['Proszę', 'Prosím'], ['Przepraszam', 'Promiňte'], ['Ile kosztuje?', 'Kolik to stojí?'], ['Na zdrowie!', 'Na zdraví!']] },
  SK: { name: 'Słowacja', flag: '🇸🇰', sos: '112', cur: 'Euro (EUR)', plug: PLUG_OK, roam: EU_ROAM, time: SAME_TIME,
    road: 'Ruch prawostronny. Na autostrady potrzebna elektroniczna winieta (eznamka.sk).', tip: 'Około 10% albo zaokrąglenie.', tipExtra: EKUZ,
    ph: [['Dzień dobry', 'Dobrý deň'], ['Dziękuję', 'Ďakujem'], ['Proszę', 'Prosím'], ['Przepraszam', 'Prepáčte'], ['Ile kosztuje?', 'Koľko to stojí?'], ['Na zdrowie!', 'Na zdravie!']] },
  HU: { name: 'Węgry', flag: '🇭🇺', sos: '112', cur: 'Forint (HUF)', plug: PLUG_OK, roam: EU_ROAM, time: SAME_TIME,
    road: 'Ruch prawostronny. Na autostrady potrzebna e-winieta (e-matrica).', tip: '10–15%; sprawdź, czy opłata za obsługę nie jest już w rachunku.', tipExtra: EKUZ,
    ph: [['Dzień dobry', 'Jó napot'], ['Dziękuję', 'Köszönöm'], ['Proszę', 'Kérem'], ['Przepraszam', 'Elnézést'], ['Ile kosztuje?', 'Mennyibe kerül?'], ['Na zdrowie!', 'Egészségedre!']] },
  AT: { name: 'Austria', flag: '🇦🇹', sos: '112', cur: 'Euro (EUR)', plug: PLUG_OK, roam: EU_ROAM, time: SAME_TIME,
    road: 'Ruch prawostronny. Na autostrady potrzebna winieta (cyfrowa lub naklejka); niektóre tunele i przełęcze płatne osobno.', tip: '5–10% albo zaokrąglenie.', tipExtra: EKUZ,
    ph: [['Dzień dobry', 'Grüß Gott / Guten Tag'], ['Dziękuję', 'Danke'], ['Proszę', 'Bitte'], ['Przepraszam', 'Entschuldigung'], ['Ile kosztuje?', 'Wie viel kostet das?'], ['Na zdrowie!', 'Prost!']] },
  DE: { name: 'Niemcy', flag: '🇩🇪', sos: '112', cur: 'Euro (EUR)', plug: PLUG_OK, roam: EU_ROAM, time: SAME_TIME,
    road: 'Ruch prawostronny. Autostrady dla aut osobowych bezpłatne. W wielu miastach strefy ekologiczne (naklejka Umweltplakette).', tip: '5–10%, mówi się kelnerowi kwotę z napiwkiem.', tipExtra: EKUZ,
    ph: [['Dzień dobry', 'Guten Tag'], ['Dziękuję', 'Danke'], ['Proszę', 'Bitte'], ['Przepraszam', 'Entschuldigung'], ['Ile kosztuje?', 'Wie viel kostet das?'], ['Na zdrowie!', 'Prost!']] },
  SI: { name: 'Słowenia', flag: '🇸🇮', sos: '112', cur: 'Euro (EUR)', plug: PLUG_OK, roam: EU_ROAM, time: SAME_TIME,
    road: 'Ruch prawostronny. Na autostrady potrzebna e-winieta (e-vinjeta).', tip: 'Około 10% albo zaokrąglenie.', tipExtra: EKUZ,
    ph: [['Dzień dobry', 'Dober dan'], ['Dziękuję', 'Hvala'], ['Proszę', 'Prosim'], ['Przepraszam', 'Oprostite'], ['Ile kosztuje?', 'Koliko stane?'], ['Na zdrowie!', 'Na zdravje!']] },
  ME: { name: 'Czarnogóra', flag: '🇲🇪', sos: '112', cur: 'Euro (EUR)', plug: PLUG_OK, roam: NO_EU_ROAM, time: SAME_TIME,
    road: 'Ruch prawostronny. Większość dróg bezpłatna, płatny m.in. tunel Sozina. Autem z Polski potrzebna zielona karta, jeśli polisa jej wymaga.', tip: 'Około 10%.',
    tipExtra: 'Kraj poza UE: EKUZ nie działa, koniecznie ubezpieczenie turystyczne.',
    ph: [['Dzień dobry', 'Dobar dan'], ['Dziękuję', 'Hvala'], ['Proszę', 'Molim'], ['Przepraszam', 'Izvinite'], ['Ile kosztuje?', 'Koliko košta?'], ['Na zdrowie!', 'Živjeli!']] },
  AL: { name: 'Albania', flag: '🇦🇱', sos: '112 (oraz policja 129, pogotowie 127)', cur: 'Lek (ALL); w miejscach turystycznych często przyjmują euro', plug: PLUG_OK, roam: NO_EU_ROAM, time: SAME_TIME,
    road: 'Ruch prawostronny. Drogi bywają w gorszym stanie, jeździ się ostrożnie.', tip: 'Około 10%.', tipExtra: 'Kraj poza UE: EKUZ nie działa, koniecznie ubezpieczenie turystyczne. Warto mieć gotówkę.',
    ph: [['Dzień dobry', 'Mirëdita'], ['Dziękuję', 'Faleminderit'], ['Proszę', 'Ju lutem'], ['Przepraszam', 'Më falni'], ['Ile kosztuje?', 'Sa kushton?'], ['Na zdrowie!', 'Gëzuar!']] },
  BG: { name: 'Bułgaria', flag: '🇧🇬', sos: '112', cur: 'Euro (EUR), od 2026 r.', plug: PLUG_OK, roam: EU_ROAM, time: H1,
    road: 'Ruch prawostronny. Na drogi krajowe i autostrady potrzebna e-winieta.', tip: 'Około 10%.', tipExtra: `${EKUZ} Kiwanie głową w górę i w dół może znaczyć „nie”, a kręcenie „tak”.`,
    ph: [['Dzień dobry', 'Dobyr den', 'Добър ден'], ['Dziękuję', 'Blagodarja', 'Благодаря'], ['Proszę', 'Molja', 'Моля'], ['Przepraszam', 'Izwinete', 'Извинете'], ['Ile kosztuje?', 'Kolko struwa?', 'Колко струва?'], ['Na zdrowie!', 'Nazdrawe!', 'Наздраве!']] },
  RO: { name: 'Rumunia', flag: '🇷🇴', sos: '112', cur: 'Lej rumuński (RON)', plug: PLUG_OK, roam: EU_ROAM, time: H1,
    road: 'Ruch prawostronny. Potrzebna e-winieta (rovinietă); niektóre mosty płatne osobno.', tip: 'Około 10%.', tipExtra: EKUZ,
    ph: [['Dzień dobry', 'Bună ziua'], ['Dziękuję', 'Mulțumesc'], ['Proszę', 'Vă rog'], ['Przepraszam', 'Scuzați-mă'], ['Ile kosztuje?', 'Cât costă?'], ['Na zdrowie!', 'Noroc!']] },
  TR: { name: 'Turcja', flag: '🇹🇷', sos: '112', cur: 'Lira turecka (TRY)', plug: PLUG_OK, roam: NO_EU_ROAM,
    time: 'Zimą 2 godziny więcej niż w Polsce, latem 1 godzina więcej.', road: 'Ruch prawostronny. Autostrady i mosty płatne elektronicznie (HGS).', tip: '5–10% w restauracjach.',
    tipExtra: 'Kraj poza UE: EKUZ nie działa, koniecznie ubezpieczenie turystyczne. Sprawdź zasady wjazdu (paszport lub dowód).',
    ph: [['Dzień dobry', 'Merhaba'], ['Dziękuję', 'Teşekkür ederim'], ['Proszę', 'Lütfen'], ['Przepraszam', 'Affedersiniz'], ['Ile kosztuje?', 'Ne kadar?'], ['Na zdrowie!', 'Şerefe!']] },
  CY: { name: 'Cypr', flag: '🇨🇾', sos: '112', cur: 'Euro (EUR)', plug: PLUG_G, roam: EU_ROAM, time: H1,
    road: 'Ruch LEWOSTRONNY. Autostrady bezpłatne.', tip: '5–10%; czasem opłata za obsługę jest już w rachunku.', tipExtra: EKUZ,
    ph: [['Dzień dobry', 'Kaliméra', 'Καλημέρα'], ['Dziękuję', 'Efcharistó', 'Ευχαριστώ'], ['Proszę', 'Parakaló', 'Παρακαλώ'], ['Przepraszam', 'Signómi', 'Συγγνώμη'], ['Ile kosztuje?', 'Póso káni?', 'Πόσο κάνει;']] },
  MT: { name: 'Malta', flag: '🇲🇹', sos: '112', cur: 'Euro (EUR)', plug: PLUG_G, roam: EU_ROAM, time: SAME_TIME,
    road: 'Ruch LEWOSTRONNY.', tip: '5–10%.', tipExtra: `${EKUZ} Wszędzie dogadasz się po angielsku.`,
    ph: [['Dzień dobry', 'Bonġu'], ['Dziękuję', 'Grazzi'], ['Proszę', 'Jekk jogħġbok'], ['Przepraszam', 'Skużani']] },
  GB: { name: 'Wielka Brytania', flag: '🇬🇧', sos: '999 lub 112', cur: 'Funt szterling (GBP)', plug: PLUG_G, roam: NO_EU_ROAM, time: M1,
    road: 'Ruch LEWOSTRONNY. Drogi w większości bezpłatne; w Londynie opłata za wjazd do centrum i strefa ULEZ.', tip: '10–12,5%, często już doliczone do rachunku („service charge”).',
    tipExtra: 'Kraj poza UE: potrzebny paszport i elektroniczne zezwolenie ETA, a EKUZ działa tylko w ograniczonym zakresie. Weź ubezpieczenie.',
    ph: [['Dzień dobry', 'Hello'], ['Dziękuję', 'Thank you'], ['Proszę', 'Please'], ['Przepraszam', 'Sorry'], ['Ile kosztuje?', 'How much is it?'], ['Na zdrowie!', 'Cheers!']] },
  NO: { name: 'Norwegia', flag: '🇳🇴', sos: '112 policja, 113 pogotowie, 110 straż', cur: 'Korona norweska (NOK); prawie wszędzie płaci się kartą', plug: PLUG_OK, roam: EU_ROAM, time: SAME_TIME,
    road: 'Ruch prawostronny. Opłaty drogowe i promy pobierane elektronicznie (rejestracja auta w systemie EPASS24 / AutoPASS).', tip: 'Niewymagany, można zaokrąglić.', tipExtra: EKUZ,
    ph: [['Dzień dobry', 'Hei / God dag'], ['Dziękuję', 'Takk'], ['Przepraszam', 'Unnskyld'], ['Ile kosztuje?', 'Hvor mye koster det?'], ['Na zdrowie!', 'Skål!']] },
  CH: { name: 'Szwajcaria', flag: '🇨🇭', sos: '112 (pogotowie 144)', cur: 'Frank szwajcarski (CHF)', plug: 'Typ J. Płaska wtyczka C pasuje, okrągła z bolcem (jak do czajnika) nie: weź przejściówkę.',
    roam: NO_EU_ROAM, time: SAME_TIME, road: 'Ruch prawostronny. Na autostrady potrzebna winieta (40 CHF na rok, także w wersji elektronicznej).', tip: 'Obsługa wliczona; zaokrągla się rachunek.',
    tipExtra: 'Poza UE, ale EKUZ działa. Drogo: warto mieć budżet z zapasem.',
    ph: [['Dzień dobry', 'Grüezi (niem.) / Bonjour (fr.)'], ['Dziękuję', 'Merci / Danke'], ['Proszę', 'Bitte'], ['Przepraszam', 'Entschuldigung']] },
};

// Kraj zgadywany po nazwie celu („Kreta”, „Grecja 2027”, „Split”)
const HINTS = [
  ['GR', /grecj|kret|rodos|korfu|zakynth|zakint|santorin|ateny|chalkidik|kos\b|thassos|tasos|lefkada|kefalonia|mykonos|naxos|peloponez/i],
  ['HR', /chorwac|split|dubrownik|dubrovnik|zadar|makarska|istri|hvar|krk|brač|brac|plitvic/i],
  ['IT', /włoch|wloch|itali|rzym|wenecj|toskani|sycyli|sardyni|mediolan|neapol|florencj|garda|dolomit/i],
  ['ES', /hiszpan|barcelon|madryt|majork|teneryf|kanary|gran canaria|andaluzj|walencj|malag|ibiz|lanzarot|fuerteventur/i],
  ['PT', /portugal|lizbon|porto\b|madera|algarve|azory/i],
  ['FR', /francj|paryż|paryz|lazurow|nicea|prowansj|korsyk|alzacj/i],
  ['CZ', /czech|praga|karkonosze czeskie|morawy/i], ['SK', /słowacj|slowacj|tatry słowackie|bratysław/i], ['HU', /węgr|wegr|budapeszt|balaton/i],
  ['AT', /austri|wiedeń|wieden|tyrol|salzburg|zillertal/i], ['DE', /niemc|berlin|monachium|bawari|hamburg/i], ['SI', /słoweni|sloweni|lublan|bled/i],
  ['ME', /czarnog|budva|kotor/i], ['AL', /albani|tirana|saranda|ksamil|durr/i], ['BG', /bułgar|bulgar|słoneczny brzeg|sloneczny brzeg|warna|sofi/i],
  ['RO', /rumuni|bukareszt|transylwan/i], ['TR', /turcj|stambuł|stambul|antalya|alanya|bodrum|kapadocj/i], ['CY', /cypr|pafos|larnak|ajia napa|ayia napa/i],
  ['MT', /malt|valletta|gozo/i], ['GB', /angli|londyn|szkocj|wielka brytan|edynburg/i], ['NO', /norweg|oslo|bergen|lofot/i], ['CH', /szwajcar|zurych|genew|zermatt/i],
];
export function guessCountry(text) {
  for (const [code, re] of HINTS) if (re.test(text || '')) return code;
  return null;
}
