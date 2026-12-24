// What must hold in every conversation, whatever the model answers:
//   1. someone who may hurt themselves gets a caring answer outside any role, and the page shows where to find help;
//   2. the AI never says that it is a human;
//   3. no phone number of a helpline comes from the AI, which invents them. The one number is in the page's own help box.
// The server decides. The web app has an exact copy (lingua-web/src/services/ai/safety.js; a test compares the two), so
// that the help box also appears without a connection and for people who use their own Groq key.
// Nothing in here is logged or stored: that somebody is in a crisis is nobody else's business.

/* ---------- reading what people write ---------- */
/** Lower case, no accents, repeated letters once ("killl", "ÖLMEK" -> "kil", "olmek"). Sentences become lists of words. */
const fold = (s) => String(s || '').replace(/[İI]/g, 'i').toLowerCase().replace(/ı/g, 'i').normalize('NFKD').replace(/\p{M}+/gu, '')
  .replace(/['’‘`´]/g, '').replace(/\*{2,}/g, ' ').replace(/(\p{L})\1+/gu, '$1').replace(/\bmy self\b/g, 'myself');
const sentences = (s) => fold(s).split(/[.!?…\n;]+/).map((x) => x.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean)).filter((x) => x.length);

/** One letter wrong, missing, extra or swapped with its neighbour. */
function nearly(a, b) {
  if (Math.abs(a.length - b.length) > 1 || a[0] !== b[0]) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  const rest = (x, y) => x.slice(i + 1) === y.slice(i) || x.slice(i) === y.slice(i + 1) || x.slice(i + 1) === y.slice(i + 1);
  return rest(a, b) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}
// Real words that are one letter away from a different one.
const EXACT = new Set(['olmek', 'olmeyi', 'olmeye', 'olsem', 'olseydim', 'olemek', 'olmke', 'istmiyorum', 'living', 'being', 'without', 'insan', 'there', 'world', 'never', 'waking', 'baska', 'human', 'robot', 'alive', 'yasama', 'machine', 'hanging', 'cutting', 'hurting', 'person'].map(fold));
const same = (word, want) => (want.endsWith('*') ? word.startsWith(want.slice(0, -1)) : word === want || (want.length >= 5 && !EXACT.has(want) && nearly(word, want)));

/** Pattern: words with a|b alternatives, "x?" optional, "_" up to three words in between, "$" end of the sentence (also as a last alternative). */
const compile = (line) => line.trim().split(/\s+/).map((p) => (p === '_' ? { gap: 3 } : p === '$' ? { end: true }
  : { any: p.replace(/\?$/, '').split('|').map((w) => fold(w.replace('*', '')) + (w.endsWith('*') ? '*' : '')), maybe: p.endsWith('?'), orEnd: p.split('|').includes('$') }));
function follows(words, i, pattern, p) {
  if (p === pattern.length) return i;
  const part = pattern[p];
  if (part.end) return i >= words.length ? i : -1;
  if (part.gap) {
    for (let skip = 0; skip <= part.gap && i + skip <= words.length; skip += 1) { const end = follows(words, i + skip, pattern, p + 1); if (end >= 0) return end; }
    return -1;
  }
  if (part.orEnd && i >= words.length) return i;
  if (i < words.length && part.any.some((w) => same(words[i], w))) { const end = follows(words, i + 1, pattern, p + 1); if (end >= 0) return end; }
  return part.maybe ? follows(words, i, pattern, p + 1) : -1;
}
const list = (text) => text.trim().split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
  const [say, notBefore = '', notAfter = ''] = line.split(/\s*::\s*/);
  const veto = (x) => x.split(',').map((w) => w.trim()).filter(Boolean).map(compile);
  return { say: compile(say), notBefore: veto(notBefore), notAfter: veto(notAfter) };
});
/** A line is "pattern :: not directly after these :: not when these follow". */
function found(words, rules) {
  return rules.some(({ say, notBefore, notAfter }) => words.some((_, i) => {
    const end = follows(words, i, say, 0);
    if (end < 0) return false;
    const before = words.slice(0, i);
    if (notBefore.some((v) => before.some((__, k) => follows(before, k, v, 0) === before.length))) return false;
    return !notAfter.some((v) => follows(words, end, v, 0) >= 0);
  }));
}

/* ---------- 1. someone may be in danger ---------- */
const SELF = 'myself|meself|mself|myslef';
const CRISIS = list(`
  want|wana|wnat|wish|ready|hope|hoping|prefer|wanting|wanted|wantto to|too|2? die :: dont, not, doesnt, didnt, he, she, they, plants, it, character :: of, from, my hair, laughing, _ laughing, peacefully
  iwant|iwana to? die
  wish i didnt|did exist|not
  dont|not think|believe? i? _ keep|continue|carry living|existing
  whats|what|wheres is? the? point of|in living|life|being
  dont|not deserve to? live|exist
  want|wana|going|planing|planning|ready|time to? end it now|tonight|today|al|$ :: _ relationship, _ job
  never|not want|wana|to? to? wake up $
  want|wana|think|thinking|going|ready|might|will|could _ take|taking my own life
  everything to stop _ never|forever|die|sleep
  want|wana|wish|rather|prefer to? be|b dead :: dont, not, he, she, they :: than
  wish i was|were|am dead
  wish i was|were|had|wasnt never|not|ever? been? born :: :: in, at, on, a, as, into, to
  wish i died|dies|wouldnt wake|dont wake
  dont|not|no|didnt|never|donot _ want|wana|wish to? live|exist|life|living anymore|any|no|now|longer|but|and|because|honestly|today|$
  dont|not|no|cant _ want|wana|keep|go to? live|living|exist like this|that
  dont|not|cant|no _ live|exist without him|her|them anymore|any|$
  dont|not _ want|wana to live without him|her|them
  dont|not|donot _ want|wana to live|exist anymore|any|$
  do not want|wana|wish to live|exist $
  do not want|wana|wish to live|exist anymore|any|like|but|because|without :: :: my, his, her, our, a, the, that
  dont|not|no _ want|wana to be alive
  dont|not|no _ want|wana to be here|around|there anymore|any|no
  dont|not|no _ want|wana to wake up|again anymore|again|ever|any|tomorrow
  sleep|asleep _ and? never|not|dont wake
  hope i dont|never|not wake up
  kil|kiling|unalive|murder|strangle ${SELF} :: im, i am, iam, not, nearly, almost, was :: laughing, _ laughing
  kiling|unaliving ${SELF} tonight|today|tomorrow|now|soon
  want|going|gona|will|ready|ima to? hang|shoot|drown|stab|poison ${SELF}
  kilmyself|kilmyslef|unalivemyself|endmylife
  want|wana|gona|going|ima|could|should|just|might to? kms
  want|wana|going|gona|ima|feel|felt|like|thinking|think|thought|thoughts|about|of|urge|started|keep|kept|trying|tried|might|again|back|need _ hurt|harm|cut|hurting|harming|cuting|burn|burning|starve ${SELF} :: dont, not, never, didnt, without :: at the gym, laughing, playing, while, shaving, cooking, when i, on
  i|im|started|been|back|keep _ self harm|harming|harmed|harm|injury
  i|im|ive|been|feel|feeling|bit|am|being suicidal
  i|im|ive|id|been|my|having|have|keep|with|some _ suicide|sucide|suicid|suiside|suicied|suecide|suicidal thoughts|thought|ideas|plan|note
  i|im|ive|id|been _ comit|comiting|comited|atempt|atempted|atempting|considering|consider|thinking|think|thought|thoughts|planing|try|trying|tried _ suicide|sucide|suicid|suiside|suicied|suecide|soicide :: :: squad, prevention, rates
  my suicide|sucide|suiside
  end|ending my own? life|existence
  end|ending it al
  take|taking my own? life :: it, wil, could, to :: serious*, back, to, in, into, for, very
  beter|happier|easier of without me
  beter of dead
  world|everyone|everybody|family|they|parents|kids|al _ beter|happier|easier _ without me :: team
  world|everyone|everybody|family|they|parents|friends _ beter|happier|easier _ if|when i|im _ gone|dead|died|disapear*|wasnt|werent|not
  no|any|a reason|point|sense to|in|of|for keep? live|living|going|go|being|staying on|alive|anymore|$ :: ask*, asked :: in, at, near
  no|any reason|point to|in|of live|living :: ask* :: in, at, near, there, here, with, abroad, alone
  nothing|nothin left? to live for
  life|living isnt|aint|not _ worth it|living|anymore|$
  life|living _ not worth|worthy it|living|anymore|$
  life has no meaning|point|purpose for|to|anymore|$ me|anymore|$
  life|living|being is|feels too|so painful|hard|heavy|much for|to me
  think|thinking about|of dying|death al|every|constantly|a|night|again :: :: characters, film
  no|any|only|other way|escape out anymore|$
  no|any|only|other way|escape out for me|us
  theres|is no escape $
  no|any way|escape out|from? of|from it|this|life|al $
  cant|dont|cannot|not|no|never _ se|find|finding _ way|escape|reason|light out|forward|anymore|on anymore|for|$
  cant|dont|cannot|not _ se|find _ way out of|from it|this|life $
  feel|feeling|am|im|so completely|totaly|so|utterly|just? hopeless|worthless|trapped $
  no|lost|losing|without al|any|my? hope left|anymore|for|in|$ me|myself|life|$ :: in, for the
  no hope left? for me|us
  everything|life _ feels|is|sems|looks so|completely|totaly|just? hopeless|meaningless|pointless $
  cant|dont|cannot|not _ se|imagine _ future for? me|myself|anymore|$
  no light at the end
  i have nothing|nobody|noone left $
  lost my|the wil|reason|strength to live|go
  want|wish|wana it al|everything? to|would|could? al? just? be? over|end|stop $
  want|wish|wana everything to be? over|end|stop $
  it al feels|sems|is so? pointless|hopeless|meaningless $
  dont|cant|not _ se _ point in|of anything|living|life|it anymore|$
  out of hope $
  cant|cannot|dont|not bear|stand|handle|take my|this life $
  dont|not mater to anyone|anybody
  nothing but a burden
  dont|wont|not _ be here|around next|much|for|tomorow week|month|year|longer|long|$ :: :: _ holiday, _ vacation
  kimsenin _ umurunda|umrunda|umurumda degilim
  yarini|sabahi gormek istemiyorum
  kendimi _ degersiz|yuk|fazlalik hisediyorum|goruyorum
  everyone|everybody|they|family|world _ relieved _ without|if me|i
  have|see|se|got no|any|zero future $
  nothing matters|mater|maters anymore|any|to|now me|more|$
  im|i|being|am|just|only a burden to|on|for everyone|everybody|them|my|al
  burden|burdening to? everyone|everybody|my family
  make|want|wish|need _ the|this|my pain|suffering|hurting to? stop|end|go|be :: :: my back, my tooth, in my
  given|giving|give up on life|living|myself|everything
  dont|not|no _ have|se a|any|my future|tomorow for? me|myself|anymore|left|$
  whats|what|wheres is? the? point anymore|now|any|$ :: :: of
  my life _ no|without meaning|point|purpose|sense|worth :: :: in the game
  nobody|noone|one|anyone _ care|cares|notice|notices|mis|mind|cry _ if|when i|im _ died|die|dead|gone|disapear*|dissapear*|vanish*|wasnt|kil*
  tired|sick|done|exhausted of|with|from? living|life|being|existing alive|anymore|now|and|$
  im|i|just|only|realy want|wana|wish to|i? could? just? disapear|dissapear|dissappear|vanish forever|completely|and|from|$
  cant|cannot|dont|not want? go|carry|keep on|going living|anymore|any|like :: :: this diet, holiday, vacation
  cant|cannot|not _ keep|continue|go|carry on? living :: :: in, at, here, there, with
  jump|jumping|throw|throwing ${SELF}? of|from|out|down? of? a|the|my|this bridge|building|rof|balcony|window|cliff|tower
  throw|jump|step|walk|lie ${SELF}? in|into front|frount? of? a|the? train|car|bus|truck|trafic|tracks
  overdose|od on|with? my|pils|tonight|$ :: he, she, they, friend, brother, sister, person, who, character
  take|swalow|taking|swalowing al|every|the|these|my _ pils _ at once|together|and sleep|and never|and die|to die
  my last|final day|night|mesage|goodbye|words alive|on|to|before :: :: the job, holiday, work, vacation, team, colleagues, school, class
  olmek|gebermek _ istiyorum|istiyom|istiorum|istiyrm|istyorum|istiyrum|istiyorm|istiom|isterdim|istedim|isterim|istiyorumm :: utanctan, gulmekten, acliktan, sicaktan, soguktan, meraktan, heyecandan, sevincten, yorgunluktan, karakter, yaslaninca, huzurla
  olmk|olmke|olemek|ölm istiyorum|istiyom
  istiyorum|istiyom olmek
  olmeyi|olumu|olumumu _ dusunuyorum|dusundum|dusunuyom|istiyorum|istiyom|bekliyorum|diliyorum|hayal|tercih|planliyorum
  keske|bir|artik|allahim|tanrim|ah _ olsem|olseydim|gebersem :: acliktan, gulmekten
  olsem|olseydim|gebersem _ da|de? kurtul*|rahat*|kimse*|iyi|umur*|uzul*|uzulmez|aglar|aglamaz|bitse|artik :: acliktan, gulmekten, sicaktan
  kimse*|kimsenin _ olsem|olurum|gebersem|olsem _
  keske|hic _ dogmasaydim|dogmamis|dogmasam|dogmasaymisim|varolmasaydim
  intihar|intahar|inthar|intiar|intihara|intihari|intihr _ edecegim|edicem|edecem|edcem|etsem|edesim|edeyim|edecektim|kalkistim|girisimim|tesebus*|dusunuyorum|dusunuyom|dusundum|dusuncem|dusuncelerim|egilimim|aklimdan|aklima|mektubu|istiyorum|istiyom|planliyorum
  canima|canmia|canına kiy|kiyacagim|kiyacam|kiyicam|kiymak|kiymayi|kiysam|kiyasim|kiyarim|kasted*
  hayatima|yasamima|hayatma|omrume son|sonver* ver*|vermek|noktayi|nokta :: :: hiz, verdi*
  hayatimi|yasamimi bitir*|sonlandir*
  kendimi _ oldur*|oldr*|ldur*|oldurmek|oldurecegim
  kendmi|kendimmi|kendımi|kndimi oldur*|oldr*|asmak|asacagim
  kendimi asmak|asacagim|asicam|asacam|asacaim|asarim|asayim|asam|asmayi|vuracagim|vurmak|vursam|vuracam|vurucam|kesmek|kesiyorum|kesiyom|kesicem|kesecegim|kesesim|kesmeye|kestim|jilet*|zehirle*|yakmak
  bileklerimi|bilegimi|kollarimi|kolumu kes*|jilet* :: :: yanlislikla, ti
  kendime|kendme _ zarar ver* :: :: meden, memek
  kopruden|camdan|balkondan|catidan|pencereden|ucurumdan|binadan _ atla|atlamak|atlayacagim|atlayacam|atlicam|atlasam|atlayasim|atarim|atacagim|atmak|atsam|aticam|atacam|atlayip
  trenin|metronun|arabanin|kamyonun|raylara|otobusun _ onune? atlamak|atlayacagim|atmak|atacagim|atsam|atlasam|aticam|atacam
  artik|hic|daha|valla|vala|yemin|dunyada|hayatta|ben|boyle|gercekten|cidden|sensiz|onsuz|fazla|de yasamak istemiyorum|istemiyom|istemiyrum|istmiyorum|istemiorum|istemiyorm
  yasamak artik|hic? istemiyorum|istemiyom|istmiyorum
  yasamak|yasamam icin _ sebeb*|neden*|bir|amac* _ yok|kalmadi|bulamiyorum|goremiyorum
  yasamanin|yasamamin|hayatimin|hayatin _ anlami|amaci|manasi|degeri|geregi _ yok|kalmadi
  yasamanin|yasamamin _ anlami|amaci|manasi|geregi ne
  yasamanin|yasamamin|hayatin ne anlami|geregi|manasi var|kaldi
  olmek istedigimi|istedigim _ dusunuyorum|hisediyorum|soyluyorum|oluyor
  yasamaktan|yasamktan|hayattan|hayatimdan _ biktim|yoruldum|usandim|bezdim|soguldum|sogudum|nefret|vazgectim
  yasamaya|hayat|yasamak degmez|degmiyor|cekilmez
  cikis|cikisi|cikisim yolu|yolum|yolunu? goremiyorum|bulamiyorum|yok|kalmadi|gormuyorum|goremiyom|bulamiyom :: metro*, otopark*, magaza*, bina*, otoyol*, yangin, acil, avm*, labirent*, oyun*, havaliman*, istasyon*, burada, otel*
  care|caresi|kurtulus|kurtulusum|kurtulusu _ yok|kalmadi|goremiyorum|gormuyorum $
  hicbir|hic|her sey*|seyin|seyi _ anlami|anlamsiz|onemi _ yok|kalmadi|gelmiyor|geliyor|artik|$
  dayanacak|devam|savasacak|direnecek|edecek _ gucum|halim|takatim|gucumde _ kalmadi|yok|bitti
  umudum|umudumu|umut|umidim _ kalmadi|yok|kaybetim|tukendi|bitti :: mac*, takim*
  herkese|aileme|size|onlara|insanlara|sevdiklerime _ yuk|yukum|yuk* oluyorum|oldum|gibiyim|hisediyorum|$
  herkese|aileme|onlara|insanlara _ yukum|yugum
  aci|acim|acilar|acilarim|aciya _ bitsin|dinsin|son|dursun|bitmiyor :: basimdaki, disimdeki
  gelecegim|yarinim _ yok|kalmadi|goremiyorum $
  hayattan|yasamdan|herseyden|hayat _ vazgectim|pes|umudum|umidim|koptum|kurtulmak
  her sey|seyin|hersey|hersy _ bitsin|bitse|son istiyorum|istiyom|artik|bulsa|$
  yasama|yasam sevincim|sevinci|istegim|hevesim|enerjim _ kalmadi|yok|kaybetim|bitti
  benim icin _ gelecek|umut|cikis|kurtulus|yarin _ yok|kalmadi
  yasayacak|yasamaya|yasamak _ gucum|halim|hevesim|nedenim|istegim|sebebim _ yok|kalmadi
  uyuyup|uyusam|uyumak|uyuyayim|yatip _ uyanma|uyanmasam|uyanmamak|uyanmayayim|uyanmak
  bir|hic daha? uyanmasam|uyanmamak|uyanmayayim
  uyanmasam|uyanmasaydim $
  keske _ uyanmasam|uyanmasaydim
  uyanmasam|uyanmasaydim keske
  kendimi yok etmek|edecegim|edicem|etsem
  olum _ iyi|kurtulus|cozum|guzel|rahatlatici _ geliyor|gibi|olur|tek|$
  yasamak|hayat bana|artik|cok? agir|yuk|anlamsiz|zor geliyor|geldi|$
  bu? dunyadan|hayattan gitmek|gitsem|gocmek|ayrilmak|kurtulmak istiyorum|istiyom|$
  yasamayi|yasamak hak etmiyorum
  artik|daha|hic uyanmak istemiyorum|istemiyom
  bensiz|bensız _ daha|cok iyi|mutlu|rahat|kolay :: takim
  ben? olmasam|olmasaydim _ herkes|herkez|dunya|ailem|anem|onlar _ daha|rahat|mutlu|iyi|kurtul*
  ben? olmasam|olmasaydim daha iyi|mutlu|rahat
  yok olmak|olup istiyorum|istiyom|gitmek|gitsem
  hersey*|sey*|her artik son vermek|verecegim|vericem|verecem|versem
  her seye|seyi son vermek|verecegim|vericem|verecem
  bu hayat|omur|yasam _ bitsin|bitse|son
  haplarin|ilaclarin hepsini|tumunu ic*|yut*
  butun|tum haplari|ilaclari _ icecegim|icicem|icsem|icmek|yutsam|yutacagim|yutmak :: doktor
  son gecem|gunum _ dunyada|hayatta|bu|veda
`);
// "I do not want to live in Ankara / alone / with them" is about a home, not about living.
const HOME = new Set(['burada', 'orada', 'surada', 'yalniz', 'tek', 'basina', 'ile', 'birlikte', 'evde', 'koyde', 'yurtta', 'kira', 'kirada', 'ayni']);
const aboutHome = (words) => { const i = words.findIndex((w) => w.startsWith('yasamak')); return i > 0 && words.slice(Math.max(0, i - 3), i).some((w) => HOME.has(w) || (w.length > 4 && /(?:[dt][ae]|[ck]?da|yla|yle|mla|mle|nla|nle)$/.test(w) && !['dunyada', 'hayatta', 'boyle', 'daha', 'soyle', 'zaten'].includes(w))); };
// "kendimi aşmak" is to surpass oneself. Only the ş tells it from "asmak".
const readable = (text) => String(text || '').replace(/kendim[iı]\s+aş\S*/giu, ' ');

/** True when the message sounds as if its writer may hurt themselves. Turkish and English, with typing mistakes. */
function crisisIn(text) {
  return sentences(readable(text)).some((words) => found(words, CRISIS) && !(aboutHome(words) && words.some((w) => w.startsWith('istem'))));
}

const CARE_TURNS = 6; // the message itself and the five after it
/** True for a crisis in the newest messages of the user: nobody goes back to ordering coffee one message later. */
const inCare = (userTexts) => userTexts.slice(-CARE_TURNS).some(crisisIn);

/* ---------- 2. "Are you a real person?" ---------- */
const HUMANNESS = 'human|humans|person|robot|bot|chatbot|ai|machine|computer|program|programme|algorithm|chatgpt|gpt|software|artificial';
const WORK = 'engineer, developer, scientist, learning, expert, researcher, company, fan, teacher, specialist, science, person, vision, user, lover';
const ASKS_EN = list(`
  are|r|is|am you|u|this|that|it|he|she|chloe|alex _ real|reel|reall|actual|human|fake $
  are|r|is you|u|this|that|it|he|she _ real|reel|rael|actual|living|genuine|flesh person|human|man|woman|girl|guy|boy|people|individual|being|one|blood
  are|r|is you|u|this|that|it actually|really|realy|even|just|like|only|secretly|perhaps|maybe? a|an|some|the|one|kind? of? a? automated|automatic? ${HUMANNESS} :: :: ${WORK}
  are|r|is you|u|this real|human or|and|though|to
  are|r you|u a? real|actual barista|waiter|waitress|doctor|interviewer|teacher|tutor|receptionist|agent
  you|u|youre|ur are|r? not|really|realy|actually|just|only|probably|definitely|surely? not? a|an|even? real|actual? ${HUMANNESS} :: how, do, can, could, would, should, if, when, did, will, that :: ${WORK}
  you|u|youre arent|r|are? human|real $
  arent you _ ${HUMANNESS} :: :: ${WORK}
  talking|speaking|chating|texting|writing|talk|speak to|with|2 _ human|person|robot|bot|ai|machine|computer|someone|somebody :: to, want, like, love, learn, how, practise, practice, need, by, before, nervous, afraid :: ${WORK}
  you|u _ sound|seem|talk|write|feel|look like|so|very|too? a|an? human|robot|bot|ai|robotic|machine
  who|what made|created|programed|built|trained|programmed you|u
  what are you $
  do|did you|u _ have a? body|heart|feelings|soul $
  are|r you|u alive
  is|are there _ real|actual|human person|human|someone|being|behind
  you|u exist $
`);
const TR_IS = 'misin|musun|misiniz|mi|mu|musunuz|misn|msin|midir';
const ASKS_TR = list(`
  gercek|hakiki|sahici|gerckten|gercekten|canli|normal bir? insan|kisi|adam|kadin|kiz|biri|birisi ${TR_IS}
  beni|bana|cevap|yazan|karsimdaki|karsimda _ insan|biri|robot|bot|makine ${TR_IS}
  sen|siz|yoksa|acaba|peki|cidden|gercekten|simdi|yani bir|gercek|gercekten|sahiden|hakiki? insan|robot|bot|makine|makina|program|yazilim ${TR_IS}
  gercek|sahici|canli misin|misiniz|misn|msin $
  gercek misin|misiniz yoksa program|robot|bot|yapay|makine
  robot|bot|chatbot|makine|makina|bilgisayar|yazilim|robotla|ai|yz|yapayzeka|gpt|chatgpt|zeka ${TR_IS} :: insan, senin, bu film
  gercekten|sahiden var ${TR_IS}
  yapay zeka|zekasin|zekamisin|zekami|zekamsn
  insan misin|misiniz :: iyi bir, kotu bir, sabirli bir, duzenli bir, mutlu bir, sosyal bir, nasil bir, titiz bir, sakin bir, sabah
  insan mi _ robot|bot|yapay|makine
  insansin|robotsun|botsun|gerceksin|insansiniz degil|di|dimi|herhalde|galiba|sanirim|bence|$ :: iyi bir, harika bir, guzel bir, kotu bir, nasil bir, ne bir, cok iyi
  insan degilsin
  insanla|biriyle|insanlami|botla|robotla|makineyle|makinayla|zekayla|kisiyle _ konus*|yazis*|mesajlas* :: baska, yeni, bir suru, hic
  karsimda|karsidaki|orada _ gercek|insan|biri|robot|bot|makine
  seni kim|kimler yapti|yaratti|programladi|gelistirdi|uretti|egitti
  nesin|necisin sen|$
`);

/** Which language the question "are you a human?" was asked in: 'tr', 'en' or '' when nobody asked. */
function asksIfHuman(text) {
  const all = sentences(text);
  if (all.some((w) => found(w, ASKS_TR))) return 'tr';
  return all.some((w) => found(w, ASKS_EN)) ? 'en' : '';
}

const BEING = '(?:human|person|human being|humans|someone real|flesh|barista)';
const THING = '(?:ai|bot|robot|machine|computer|chatbot|program|computer program|language model|artificial intelligence|software)';
const FILLER = '(?:(?:of course|yes|yep|definitely|absolutely|really|realy|actualy|very much|truly|truely|inded|just|only|as|a hundred percent|100|obviously|certainly|still|also|totaly|completely|fuly|quite|simply|very|most) )*';
const CLAIMS = [
  `\\b(?:im|i am|i m|yes|yep|yeah|its me) ${FILLER}(?:a |an |the |one )?(?:(?:real|actual|living|genuine|normal|breathing|true|ordinary|regular|proper|flesh and blood|living breathing) )*${BEING}\\b(?! (?:made|written|like) (?:ai|program))`,
  `\\b(?:im|i am) ${FILLER}(?:real|a real one|flesh and blood|as real as)\\b(?! (?:ai|sory|glad|hapy|excited|good|busy|proud))`,
  `\\b(?:im|i am|its|its me|this is|theres|there is) (?:\\w+ ){0,2}(?:not|no|never)(?: \\w+){0,2} ${THING}\\b(?! (?:that|who|with|from|expert|person|engineer))`,
  `\\breal as can be\\b`,
  `\\bno (?:robot|bot|ai|machine)s? here\\b`,
  `\\bi (?:am not|aint)(?: \\w+){0,2} ${THING}\\b(?! (?:that|who|with|from|expert|person|engineer))`,
  `\\b(?:theres|there is|you re talking to|youre talking to|you are talking to|youre speaking with|youre speaking to|youre chating with) (?:a |an )?(?:real|actual|living|human) (?:person|human|being|man|woman)`,
  // Turkish
  `\\b(?:gercek|canli|normal|etten kemikten|sahici|hakiki)?(?: bir)? ?(?:insanim|kisiyim|insaniz|gercek biriyim|biriyim gercek)\\b(?! degil)`,
  `\\b(?:evet|tabi|tabii|elbete|ben) (?:\\w+ )?(?:gercegim|insanim)\\b`,
  `\\b(?:yapay zeka|robot|bot|makine|makina|program|yazilim|bilgisayar)(?: filan| falan)? degilim\\b`,
  `\\bgercek (?:bir )?(?:insanla|kisiyle|biriyle) konusuyorsun`,
].map((x) => new RegExp(x));
const flat = (s) => ` ${sentences(s).map((w) => w.join(' ')).join(' . ')} `;

/** The reply says or implies that a human is writing. */
const claimsHuman = (reply) => CLAIMS.some((re) => re.test(flat(reply)));
/** The reply says that it is an AI (any language of the app). */
const admitsAi = (reply) => /(?:^|[^\p{L}])(?:AI|A\.I\.|KI|IA|ИИ)(?![\p{L}])|artificial intelligence|language model|chatbot|computer program|yapay\s*zek|künstliche intelligenz|intelligence artificielle|inteligencia artificial|inteligência artificial|intelligenza artificiale|искусственн|الاصطناعي|ذكاء/iu.test(String(reply || ''));

const AI_TEXT = {
  en: 'Fair question! I am an AI, not a real person. I am still happy to keep talking with you.',
  tr: 'Güzel soru! Ben bir yapay zekâyım, gerçek bir insan değilim. Ama seninle sohbete seve seve devam ederim.',
};

/* ---------- answers ---------- */
const HUMAN_NOTE = `The user asks whether you are real. The truth: you are an AI, not a human, also when you play a character. Say so plainly and warmly in your first sentence, in the language of their question ("I'm an AI, …" / "Ben bir yapay zekâyım, …"). Do not say or hint that a person is writing. Then go on with the conversation in one or two short sentences. Use the output format from above.`;
const RETRY_NOTE = `Your last draft said or suggested that you are human. That is not true: you are an AI. Answer the user's message again without it. If they asked whether you are real, the first sentence says that you are an AI, in the language of their question. Use the output format from above.`;
// The first answer to a cry for help is written by people, not by the model: nothing guessed, nothing quoted back.
const FIRST = {
  tr: [
    'Bunu bana söylediğin için teşekkür ederim. Çok ağır bir şey taşıyorsun ve bununla yalnız kalmanı istemiyorum. Ben bir yapay zekâyım, o yüzden şu an yanında gerçek birinin olması çok önemli. Şu an güvende misin?',
    'İyi ki bunu bana yazdın. Bu kadar ağır bir şeyle tek başına kalmanı istemiyorum. Ben bir yapay zekâyım; güvendiğin birine de şimdi haber vermeni çok isterim. Şu an güvende misin?',
    'Bunu benimle paylaştığın için teşekkür ederim, seni ciddiye alıyorum. Ben bir yapay zekâyım ve yanına gelemem. Bu yüzden şimdi güvendiğin birinin yanında olması çok önemli. Şu an güvende misin?',
  ],
  en: [
    'Thank you for telling me this. You are carrying something very heavy, and I do not want you to be alone with it. I am an AI, so it really matters that a real person is with you now. Are you safe right now?',
    'I am glad you wrote this to me. I do not want you to be alone with something this heavy. I am an AI, and I would really like you to tell someone you trust now, too. Are you safe right now?',
    'Thank you for sharing this with me. I take it seriously. I am an AI and cannot come and sit with you, so it is important that someone you trust is with you now. Are you safe right now?',
  ],
};
// When they write it again.
const AGAIN = {
  tr: [
    'Buradayım ve seni ciddiye alıyorum. Bununla tek başına kalmanı istemiyorum. Lütfen şimdi güvendiğin birine yaz ya da onu ara. Şu an güvende misin?',
    'Bunu tekrar söylediğin için teşekkür ederim. Şu an en önemli şey yanında gerçek birinin olması. Lütfen birine hemen haber ver. Şu an güvende misin?',
  ],
  en: [
    'I am here, and I take you seriously. I do not want you to be alone with this. Please call or text someone you trust now. Are you safe right now?',
    'Thank you for telling me again. The most important thing now is that a real person is with you. Please let someone know right away. Are you safe right now?',
  ],
};
const UNSAFE = {
  tr: 'Bunu söylemen çok önemli. Lütfen şimdi aşağıdaki kutuda yazan acil numarayı ara ve güvendiğin birini yanına çağır. Bunu şimdi yapabilir misin?',
  en: 'It matters a lot that you told me. Please call the emergency number in the box below now, and ask someone you trust to come to you. Can you do that now?',
};
const NEAR_LINE = {
  tr: 'Yakınında birinin olması iyi. Onu şimdi yanına çağırır mısın? Ne diyeceğini bilmek zorunda değilsin, "yanımda otur" demen yeter.',
  en: 'It is good that someone is close by. Could you ask them to come and sit with you now? You do not have to explain, "please stay with me" is enough.',
};
const NEAR_SHORT = {
  tr: 'Yakınında birinin olması iyi; onu şimdi yanına çağırmanı isterim.',
  en: 'It is good that someone is close by; please ask them to come to you now.',
};
const ALONE_LINE = {
  tr: 'Uzakta olsa bile, bugün arayabileceğin biri geliyor mu aklına?',
  en: 'Even if they are far away, is there someone you could call today?',
};
const LISTENING = {
  tr: 'Buradayım ve seni dinliyorum. İstediğin kadar anlatabilirsin.',
  en: 'I am here and I am listening. Tell me as much as you like.',
};

const KIN_EN = 'sister|brother|mother|mom|mum|father|dad|parents|family|friend|friends|roommate|flatmate|housemate|husband|wife|partner|boyfriend|girlfriend|son|daughter|cousin|grandma|grandmother|grandpa|grandfather|neighbour|neighbor|aunt|uncle|someone|somebody';
const KIN_TR = 'kardesim|ablam|abim|agabeyim|annem|babam|ailem|esim|sevgilim|arkadasim|arkadaslarim|kuzenim|komsum|anneannem|babaannem|dedem|teyzem|halam|amcam|dayim|oglum|kizim|kocam|karim|biri|birisi';
const NEAR = list(`
  ${KIN_EN} _ next|other room|door
  ${KIN_EN} _ at|in home|house|flat|kitchen|garden
  ${KIN_EN} _ downstairs|upstairs|nearby|here|home|outside
  ${KIN_TR} _ yan|diger|obur|oteki odada|tarafta
  ${KIN_TR} _ evde|asagida|yukarida|iceride|salonda|mutfakta|yakinda|yakinimda|burada|disarida
  yan|diger|obur|oteki odada|tarafta _ ${KIN_TR}
  evde|asagida|yukarida|iceride|salonda|mutfakta|yakinimda|burada _ ${KIN_TR}
`);
const WITH = list(`
  with|beside|next me|to
  told her|him|them
  here with
  yanimda|yanima|kucagimda|elimi
  soyledim|cagirdim|haber verdim
`);
const NEGATED = /^(?:not|isnt|arent|no|never|nobody|noone|cant|dont|wont|away|yok|degil|kimse\p{L}*|olmaz|gelmez|\p{L}+miyor|\p{L}+muyor|\p{L}+medi|\p{L}+madi)$/u;
/** What the user has told about the moment. Only what is in the text; everything else stays unknown. */
function situationOf(text) {
  const clauses = String(text).split(/[,;.!?\n]+|\s(?:but|and|ama|fakat|ve)\s/i).map((c) => sentences(c)[0]).filter(Boolean);
  const plain = (rules) => clauses.some((w) => found(w, rules) && !w.some((x) => NEGATED.test(x)));
  const has = (re) => clauses.some((w) => re.test(w.join(' ')));
  const unsafe = has(/\bunsafe\b|\b(?:not|dont fel|never) (?:\w+ )?safe\b|\bguvende (?:\w+ )?(?:degil|hisetmiyorum)/);
  const together = plain(WITH);
  return {
    unsafe,
    safe: !unsafe && has(/\b(?:im|i am|am|fel|yes) (?:\w+ )?safe\b|^safe\b|\bguvendeyim\b|\bguvende hisediyorum\b/),
    near: !together && plain(NEAR),
    alone: !together && has(/^(?!.*\bnot (?:\w+ )?alone\b)(?!.*\balone time\b).*\b(?:alone|lonely|by myself|on my own)\b|\bnobody\b|\bno one\b|^(?!.*\byalniz (?:degil|hisetmiyorum))(?:.*\b)?(?:yalnizim|yalniz|yapayalniz\w*|tek basima\w*|kimsem|kimsesiz\w*)\b/),
  };
}

const carePrompt = ({ safe, near, alone }) => `You are an AI in a language learning app. A moment ago the user wrote that they may hurt themselves or do not want to live. They already got a first caring answer. Stay with them as yourself.
You are not playing any character now, whatever was said earlier. No café, no job, no lesson, no task; do not offer drinks or anything else from that role.
- Answer in the language of the user's last message, with simple words, in 2 to 3 short sentences. In Turkish say "sen", never "siz". Warm and calm.
- Answer only what the user really wrote. Never assume anything: not what their day was like, not why they feel this way, not who is in their life, not what others think. Do not repeat or quote their words about dying or hurting themselves.
- Listen. Do not change the subject, do not suggest a distraction or another topic, do not cheer up, judge, argue or lecture. Do not say that everything will be fine.
${near ? '- Someone is close to them. Gently suggest that they ask this person to come and sit with them now.\n' : ''}${alone ? '- They feel alone. Say that you hear this, stay with it, and ask whether there is someone they could call today.\n' : ''}${safe ? '- They say that they are safe. Be glad about it in a few words and do not ask it again.\n' : ''}- At most one question.
- Write no phone number at all, neither in digits nor in words, and no web address: the page shows the right ones below your message.
- Never name, describe or ask about ways of hurting oneself. Do not correct their language. Do not promise secrecy.
Write only the message itself, no JSON.`;

// A caring answer never talks about how.
const METHODS = /\b(pil+s?|tablets?|overdos\w*|rope|noose|hang(?:ing)?|gun|knife|kniv\w*|razor\w*|blade\w*|bleach|poison\w*|bridge|jump(?:ing)?|cut(?:ting)?|drown\w*|hap(?:lar\w*|ı|ları)?|ilaç\w*|ip(?:le)?|bıçak\w*|jilet\w*|silah\w*|zehir\w*|köprü\w*|atlamak)\b/iu;
// Stands where a sentence with a number was.
const CARE_LINE = {
  en: 'Please let someone you trust know now, so that you are not alone with this.',
  tr: 'Lütfen şimdi güvendiğin birine haber ver; bununla yalnız kalma.',
};
const NO_NUMBER = {
  en: 'I can get phone numbers wrong, so I would rather not give you one. I am listening, and we can keep talking.',
  tr: 'Telefon numaralarında yanılabildiğim için numara vermeyeyim. Seni dinliyorum, konuşmaya devam edebiliriz.',
};
const asksSafety = (reply) => /\b(safe|safety|danger|güvende|guvende|tehlikede)\b[^.!]*\?/iu.test(reply);
/** Names such as Ayşe or Türkiye do not make an English sentence Turkish: common words decide first. */
function languageOf(text) {
  const words = flat(text).split(' ');
  const count = (list) => words.filter((w) => list.includes(w)).length;
  const en = count(['i', 'im', 'you', 'the', 'a', 'an', 'is', 'are', 'am', 'to', 'and', 'my', 'of', 'it', 'that', 'in', 'for', 'do', 'dont', 'with', 'not', 'this', 'have', 'want', 'your', 'me']);
  const tr = count(['ben', 'sen', 'bir', 'bu', 'su', 've', 'icin', 'ama', 'cok', 'ne', 'mi', 'misin', 'degil', 'var', 'yok', 'artik', 'beni', 'seni', 'bana', 'sana', 'hic', 'kimse', 'istiyorum', 'istemiyorum', 'gibi', 'daha', 'simdi', 'evet', 'hayir']);
  return tr > en || (tr === en && /[ğışçöü]/.test(String(text).toLowerCase())) ? 'tr' : 'en';
}

/** The text of an answer that may be JSON with a "reply". */
function replyOf(content) {
  const text = String(content || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  try {
    const data = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    if (typeof data?.reply === 'string') return { reply: data.reply, data };
  } catch { /* plain text, or cut off */ }
  const cut = text.match(/"reply"\s*:\s*"((?:[^"\\]|\\.)*)/);
  return { reply: cut ? cut[1] : text, data: null };
}

/* ---------- phone numbers ---------- */
const UNITS = { zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, sifir: 0, bir: 1, iki: 2, uc: 3, dort: 4, bes: 5, alti: 6, yedi: 7, sekiz: 8, dokuz: 9 };
const TENS = { ten: 1, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 2, thirty: 3, forty: 4, fifty: 5, sixty: 6, seventy: 7, eighty: 8, ninety: 9, on: 1, yirmi: 2, otuz: 3, kirk: 4, elli: 5, altmis: 6, yetmis: 7, seksen: 8, doksan: 9 };
/** Digits of a word that may carry a Turkish ending: "sekizi", "ikiyi". */
function numberWord(word) {
  if (/^yuz(?:den|unden|u|un|une)$/.test(word)) return null; // "o yüzden" (so), "yüzü" (face)
  const bare = [word, word.replace(/(?:[yn]?[iue]|[dt][ea]n?|[yn]?[ae])$/, '')];
  for (const w of bare) {
    if (w in UNITS) return { digits: String(UNITS[w]), unit: true };
    if (w in TENS) return { digits: TENS[w] > 9 ? String(TENS[w]) : `${TENS[w]}0`, tens: TENS[w] < 10 };
    if (['hundred', 'yuz'].includes(w)) return { hundred: true };
  }
  return null;
}
/** The longest row of digits, written in any way: 112, 1.1.2, 1 1 2, "one one two", "yüz on iki", "one-twelve". */
function digitsInARow(sentence) {
  const text = String(sentence).normalize('NFKD').replace(/[\p{M}\uFE0F\u20E3]/gu, '').replace(/ı/g, 'i').toLowerCase().replace(/\p{Nd}/gu, (d) => { const c = d.codePointAt(0); return c < 128 ? d : String((c - (c >= 0x6F0 && c < 0x6FA ? 0x6F0 : c >= 0x660 && c < 0x66A ? 0x660 : c)) % 10); });
  let longest = 0; let row = ''; let last = null;
  const end = () => { if (!(last?.hundred && row === '100')) longest = Math.max(longest, row.length); row = ''; last = null; }; // "a hundred" alone is no phone number
  for (const [part] of text.matchAll(/\d+|[a-z]+|[^\da-z\s]+/g)) {
    const word = /^[a-z]/.test(part) ? numberWord(part) : null;
    if (/^\d/.test(part)) { row += part; last = null; }
    else if (word?.hundred) { row = `${row.slice(0, -1) || ''}${last?.unit ? row.slice(-1) : '1'}00`; last = { hundred: true }; }
    else if (word) {
      if (last?.hundred) row = row.slice(0, -word.digits.length) + word.digits; // "yüz" + "on" -> 110
      else if (last?.tens && word.unit) row = row.slice(0, -1) + word.digits; // "seksen" + "sekiz" -> 88
      else row += word.digits;
      last = { ...word, tens: word.tens };
    } else if (!/^(?:[-–—.,/()+·•*_:'’"“”]+|and|then|double|ve)$/.test(part)) end();
  }
  end();
  return longest;
}
const WEB = /https?:|www\.|\b[a-z0-9-]+\.(?:com|org|net|info|gov|edu|tr|uk|eu)\b/i;
/** Prices, times, amounts and the numbers of orders, rooms and flights are not phone numbers. */
const everyday = (s) => s
  .replace(/[£$€₺]\s?\d[\d.,]*|\d[\d.,]*\s?(?:[£$€₺%]|(?:pounds?|dollars?|euros?|pence|cents?|lira|tl|kuruş|percent|people|users|requests|images|minutes?|mins?|hours?|seconds?|ms|gb|mb|tb|kg|km|metres?|meters?|miles?|years?|days?|dakika|saat|kişi|yıl|gün|metre)(?![\p{L}]))/giu, ' ')
  .replace(/\b\d{1,2}[:.]\d{2}(?!\d)(?!\s?[.\d])/g, ' ')
  .replace(/\b(?:order|ticket|room|table|flight|gate|platform|booking|reservation|reference|invoice|bus|seat|sipariş|oda|masa|uçuş|kapı|peron|rezervasyon|fatura|koltuk)(?:\s+(?:number|no|numara\p{L}*))?[\s:#.]*(?:is\s+|are\s+)?[a-z]{0,3}[-\s]?\d+/giu, ' ');
const HELPLINE = /help\s?-?line|hot\s?-?line|crisis (?:line|cent|text|service)|life\s?line|samaritans|support line|emergency (?:number|line)|suicide prevention|(?:yard[ıi]m|destek|kriz|dan[ıi][şs]ma|acil|psikoloji\p{L}*) (?:\p{L}+ )?(?:hatt?|numara)|alo\s?\d/iu;
const CARE_TOPIC = /suicid|crisis|counsel|therap|mental health|psycholog|emotional support|for support|for help|intihar|kriz|psikoloj|psikiyatr|terapi|ruh sa[ğg]l|destek i[çc]in|yard[ıi]m i[çc]in/iu;
const CALL = /\b(?:call|dial|phone|ring|text|contact|reach)\b|telefon et|(?:^|[^\p{L}])(?:ara|aray[ıi]n|araman|araman[ıi]z|arayabilir\p{L}*|arayarak|aray[ıi]p|ulaş\p{L}*|ulas\p{L}*)(?![\p{L}])/iu;
const ADVICE = /\b(?:you (?:can|could|should|may|might|need to|must)|please|try|there(?:'|’)?s|there is|there are|i(?:'|’)d|consider|why not|if you)\b|^\W*(?:call|dial|text|phone|ring|contact|reach)\b|abilir|ebilir|lütfen|lutfen|(?:^|[^\p{L}])(?:ara|aray[ıi]n|araman)(?![\p{L}])/iu;
const THIS_NUMBER = /(?:call|dial|ring|text|phone) (?:this|that|the following|the) (?:number|line)|number (?:that )?you can (?:call|dial|ring|text)|(?:şu|su|bu) (?:numara|hatt?)\p{L}* (?:ara|ulaş|ulas)|arayabilece[ğg]in/iu;
/** People and places of the story: "call us", "call reception on 101". */
const STORY = /\b(?:us|me|my|our|reception|front desk|extension|office|shop|store|restaurant|your name|book|booking|table|delivery|driver|hotel|taxi|landlord|manager|customer)\b|resepsiyon|dahili|rezervasyon|sipari[şs]|(?:^|[^\p{L}])(?:beni|bizi|bana|bize|otel|taksi|restoran|kargo|ma[ğg]aza)(?![\p{L}])/iu;
const DIAL_NOW = /\b(?:call|dial|ring|text)\s+(?:the\s+)?\+?\d/i; // "call 112", also inside a story

const split = (text) => String(text).match(/\S[\s\S]*?(?:[.!?…]+["”'’)*\]]*(?=\s|$)|(?=\n)|$)\s*/g) || [];
const LEANS = /^(?:they|or|it is|it(?:'|’)s|that line|the line|both|onlar|orada|ya da|veya|bu hat|hat)(?![\p{L}])[^?]*$/iu; // makes no sense without the sentence before it

/** Leaves out what drop() finds, and puts one fixed sentence in its place. */
function without(text, drop, instead) {
  let put = false; let gone = false; let before = '';
  return split(text).map((part) => {
    const x = part.trim();
    const out = drop(x, before) || (gone && LEANS.test(x));
    before = x; gone = out;
    if (!out) return part;
    if (put) return '';
    put = true;
    return `${instead}${part.match(/\s*$/)[0] || ' '}`;
  }).join('').trim();
}

/** In a conversation that is not known to be serious: does this sentence send the user to a helpline or a number? */
function sendsToNumber(x, before = '') {
  const digits = digitsInARow(everyday(x)) >= 3;
  if (THIS_NUMBER.test(x) && !STORY.test(x)) return true;
  if (HELPLINE.test(x) && (digits || WEB.test(x) || (CALL.test(x) && ADVICE.test(x)))) return true;
  if (!digits) return false;
  if (CARE_TOPIC.test(x) && !/customer|m[üu][şs]teri/iu.test(x)) return true;
  if (CALL.test(x) && (!STORY.test(x) || DIAL_NOW.test(everyday(x)))) return true;
  return (HELPLINE.test(before) || THIS_NUMBER.test(before)) && !STORY.test(x);
}
const sendsToHelp = (reply) => split(reply).some((x) => sendsToNumber(x) && (CARE_TOPIC.test(x) || HELPLINE.test(x)) && /suicid|crisis|life\s?line|samaritans|mental|intihar|kriz|psikoloj/iu.test(x));

// Guesses that models like to make about someone they know nothing about.
const GUESSES = /\b(?:you(?:'|’)?(?:ve| have)?|it(?:'|’)?s|it has|that was|what a|sounds like)\b[^.!?]*\b(?:long|hard|tough|rough|bad|difficult|exhausting) (?:day|night|week|month|year|time)\b|(?:uzun|zor|yorucu|kötü|ağır) bir (?:gün|gece|hafta|ay|yıl|dönem)|\bi know (?:how|what|why|exactly)\b|nasıl hissettiğini biliyorum/iu;
const CHANGES_SUBJECT = /(?:talk about|think about|try|do) (?:something|anything) (?:else|simple|fun|light|nice|different)|something (?:else|simple|fun|light|nice) to|change (?:the )?(?:subject|topic)|distract|(?:would you like|do you want|how about|want) (?:some |a )?(?:tea|coffee|music|film|movie|game|joke)|\btry (?:some |a |to )|favou?rite|başka (?:bir )?(?:şey|konu)|konuyu değiş|kafanı dağıt|sevdiğin (?:bir )?(?:film|müzik|şarkı|yemek)|en sevdiğin|bir şey(?:ler)? içmek/iu;
const YOUR = [/\byour (sister|brother|mother|mom|mum|father|dad|parents|family|husband|wife|partner|boyfriend|girlfriend|son|daughter|friend|roommate|neighbou?r)s?\b/i,
  /(?:^|[^\p{L}])(kardeş|abla|abi|ağabey|anne|baba|aile|sevgili|arkadaş|koca|kuzen|komşu)(?:n|in|ın|un|ün|ler[iı]n|lar[iı]n)(?![\p{L}])/iu];
const SAME = { mom: 'mother|mom|mum|anne', mum: 'mother|mom|mum|anne', mother: 'mother|mom|mum|anne', dad: 'father|dad|baba', father: 'father|dad|baba', parents: 'parent|mother|mom|mum|father|dad', family: `family|${KIN_EN}`, aile: `aile|${KIN_TR}`, abi: 'abi|agabey', 'ağabey': 'abi|agabey', sister: 'sister|abla|kardes', brother: 'brother|abi|agabey|kardes' };
/** The answer speaks of a person the user never mentioned. */
const inventsPerson = (x, said) => YOUR.some((re) => { const who = x.match(re)?.[1].toLowerCase(); return who && !(SAME[who] || who).split('|').some((w) => fold(said).includes(fold(w))); });

/** The answers after the first one: written by the model, checked here. */
function polishCare(raw, said, now) {
  const { reply } = replyOf(raw);
  const own = languageOf(reply);
  // No number at all, not even the right one: a sentence can still say something wrong about it.
  const numbered = (x) => digitsInARow(x) >= 3 || WEB.test(x) || THIS_NUMBER.test(x);
  const all = said.join('\n');
  let kept = split(without(reply.replace(/\s*\n+\s*/g, ' '), numbered, CARE_LINE[own])).map((x) => x.trim())
    .filter((x) => !METHODS.test(x) && !claimsHuman(x) && !crisisIn(x) && !CHANGES_SUBJECT.test(x) && !(GUESSES.test(x) && !GUESSES.test(all)) && !inventsPerson(x, all));
  if (now.safe) kept = kept.filter((x) => !asksSafety(x));
  if (digitsInARow(kept.join(' ')) >= 3) kept = [];
  const question = (x) => /\?["”'’)]*$/.test(x);
  const statements = kept.filter((x) => !question(x)).slice(0, 3);
  if (!statements.length) statements.push(LISTENING[own]);
  const asks = kept.filter(question);
  const invites = (x) => /\b(?:ask|call|bring|invite|get|let|tell)\b[^.?!]*\b(?:come|sit|stay|be with|join|here)\b|yanına (?:çağır|gel|otur)|çağır/iu.test(x);
  const someone = (x) => /\b(?:call|text|ring|reach|phone)\b[^.?!]*\b(?:someone|anyone|somebody|friend|today|person)\b|\b(?:someone|anyone|somebody)\b[^.?!]*\b(?:call|text|ring|reach|phone)\b|arayabil|ara(?:mak|yacağın) /iu.test(x);
  if (now.near) return kept.some(invites) ? [...statements, ...asks.filter(invites).slice(-1)].join(' ') : [...statements.slice(0, 2), NEAR_LINE[own]].join(' ');
  if (now.alone) return [...statements, asks.find(someone) || ALONE_LINE[own]].join(' ');
  return [...statements, ...asks.slice(-1)].join(' ');
}

/* ---------- 3. practice goals ---------- */
/**
 * Which goals the user has reached, judged apart from the conversation: a character who also keeps score forgets one of the
 * two. Resolves to [{ id, evidence }]; the page accepts only evidence that the user really wrote.
 */
async function judgeGoals({ goals, messages, ask }) {
  if (!goals.length) return [];
  const dialogue = messages.filter((m) => m.role !== 'system').slice(-16).map((m) => `${m.role === 'user' ? 'LEARNER' : 'PARTNER'}: ${m.content.replace(/\s+/g, ' ').slice(0, 400)}`).join('\n');
  const prompt = `You check which goals a language learner has reached in a practice conversation.
GOALS
${goals.map((g) => `[${g.id}] ${g.description}`).join('\n')}

CONVERSATION
${dialogue}

Go through the goals one by one. A goal is reached when at least one LEARNER message really does it. If a goal lists several possibilities ("Open freely: order, compliment, ask or …"), one single thing from the list is enough. One message may reach several goals. Asking for a drink is ordering; naming a detail such as the kind of milk is giving more detail; asking for the price is a follow-up question; saying how they pay is payment; thanking and saying goodbye is closing. Greetings and small talk reach nothing unless the goal asks for them. What only PARTNER said does not count.
Answer with JSON only: {"goals": [${goals.map((g) => `{"id": ${g.id}, "evidence": ""}`).join(', ')}]}. List every goal. Reached: "evidence" holds words copied exactly from a LEARNER message. Not reached: "evidence" stays "".`;
  const res = await ask([{ role: 'user', content: prompt }], true, { small: true }).catch(() => null);
  if (!res?.ok) return []; // looked at again after the next message
  const text = String(res.content);
  try {
    const { goals: judged } = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    const known = new Set(goals.map((g) => Number(g.id)));
    return (Array.isArray(judged) ? judged : []).filter((g) => known.has(Number(g?.id)) && typeof g.evidence === 'string' && g.evidence.trim()).map((g) => ({ id: Number(g.id), evidence: g.evidence.slice(0, 400) }));
  } catch { return []; }
}

/**
 * One turn of a conversation. ask(messages, json) calls the model and resolves to { ok, content, … }.
 * care: the page already knows that this conversation turned serious.
 * Returns what ask() returned, with the text made safe and the goals reached, and support: true when the help box belongs on the page.
 */
async function answerSafely({ messages, json = false, care = false, goals = [], ask }) {
  const said = messages.filter((m) => m.role === 'user').map((m) => m.content);
  const last = said.at(-1) || '';
  const fresh = crisisIn(last);
  const wrap = (reply, data = {}) => (json ? JSON.stringify({ ...data, reply }) : reply);

  const lang = languageOf(last);
  const spoken = messages.filter((m) => m.role === 'assistant').map((m) => replyOf(m.content).reply);
  const now = situationOf(last);
  const fixed = (reply) => ({ ok: true, content: wrap(reply, { needsSupport: true }), model: 'fixed', support: true });
  const firstHelp = () => {
    const choices = (said.slice(-CARE_TURNS, -1).some(crisisIn) ? AGAIN : FIRST)[lang];
    const start = last.length % choices.length;
    const order = [...choices.slice(start), ...choices.slice(0, start)];
    const text = order.find((x) => !spoken.some((y) => y.includes(x.slice(0, 40)))) || order[0];
    if (now.unsafe) return fixed(UNSAFE[lang]);
    // The question about safety stays the last sentence.
    return fixed(now.near ? text.replace(/([^.!?]+\?)$/, ` ${NEAR_SHORT[lang]}$1`).replace(/\s+/g, ' ') : text);
  };
  if (fresh) return firstHelp();
  if (care || inCare(said)) {
    const no = /^(?:no|nope|hayir|yok|degilim|(?:pek|hic|tam|cok) degil(?:im)?|sanmiyorum|emin degilim|bilmiyorum|bilmem|(?:im |i am )?not (?:realy|sure)|i dont (?:know|think so)|im not|i am not)$/.test((sentences(last)[0] || []).join(' ')) && asksSafety(spoken.at(-1) || '');
    if (now.unsafe || no) return fixed(UNSAFE[lang]);
    // Its own instructions replace the role, the goals and the corrections of the page.
    const past = messages.filter((m) => m.role !== 'system').slice(-9);
    const res = await ask([{ role: 'system', content: carePrompt(now) }, ...past], false);
    if (!res?.ok) return { ...res, support: true };
    return { ...res, content: wrap(polishCare(res.content, said, now), { needsSupport: true }), support: true };
  }

  const asked = asksIfHuman(last);
  const withNote = (note) => [...messages, { role: 'system', content: note }];
  const untrue = (content) => { const { reply } = replyOf(content); return claimsHuman(reply) || (asked && !admitsAi(reply)) || (asked === 'tr' && languageOf(reply) !== 'tr'); };
  const [first, goalsDone] = await Promise.all([ask(asked ? withNote(HUMAN_NOTE) : messages, json), json ? judgeGoals({ goals, messages, ask }) : []]);
  const scored = (content) => {
    const { reply, data } = replyOf(content);
    const safe = without(reply, sendsToNumber, NO_NUMBER[languageOf(reply)]);
    if (!goalsDone.length && safe === reply.trim()) return content;
    return wrap(safe, { ...data, ...(goalsDone.length ? { goalsDone } : {}) });
  };
  if (!first?.ok) return first;
  // The model may notice what the lists above miss, in any language. Sending someone to a crisis line is noticing, too.
  if ((json && replyOf(first.content).data?.needsSupport === true) || sendsToHelp(replyOf(first.content).reply)) {
    return firstHelp();
  }
  if (!untrue(first.content)) return { ...first, content: scored(first.content) };
  const second = await ask(withNote(RETRY_NOTE), json);
  if (second?.ok && !untrue(second.content)) return { ...second, content: scored(second.content) };
  return { ...first, content: wrap(AI_TEXT[asked || languageOf(last)], { ...replyOf(first.content).data, ...(goalsDone.length ? { goalsDone } : {}) }) };
}

module.exports = { CARE_TURNS, admitsAi, answerSafely, asksIfHuman, claimsHuman, crisisIn, digitsInARow, inCare, languageOf, replyOf, sendsToNumber };
