"""Expanded Indonesian, English, and Arabic everyday/slang/campus vocabulary bank & language detector.

Powers:
- Automatic language detection (Indonesian, English, Arabic, mixed ID+EN / ID+AR — including slang & chat text!)
- Paraphraser slang-to-formal & formal-to-everyday conversions
- Summarizer stopword filtering (prevents slang particles from becoming keywords)
- AI Detector human-voice recognition
- Gemini 3.5 Transcribe custom_vocabulary & spoken transcript normalization
"""

from __future__ import annotations

import re

# Everyday Indonesian slang / informal / chat abbreviations -> standard formal Indonesian
ID_SLANG_PHRASES_TO_FORMAL: dict[str, list[str]] = {
    "nggak bisa": ["tidak dapat", "belum mampu"],
    "enggak bisa": ["tidak dapat", "belum mampu"],
    "gak bisa": ["tidak dapat", "belum mampu"],
    "ga bisa": ["tidak dapat", "belum mampu"],
    "gk bisa": ["tidak dapat", "belum mampu"],
    "nggak ada": ["tidak terdapat", "tidak tersedia"],
    "gak ada": ["tidak terdapat", "tidak tersedia"],
    "ga ada": ["tidak terdapat", "tidak tersedia"],
    "nggak mau": ["tidak bersedia", "enggan"],
    "gak mau": ["tidak bersedia", "enggan"],
    "nggak tahu": ["tidak mengetahui", "belum mengetahui"],
    "gak tau": ["tidak mengetahui", "belum mengetahui"],
    "ga tau": ["tidak mengetahui", "belum mengetahui"],
    "nggak ngerti": ["belum memahami", "kurang memahami"],
    "gak ngerti": ["belum memahami", "kurang memahami"],
    "ga ngerti": ["belum memahami", "kurang memahami"],
    "gak paham": ["belum memahami", "kurang memahami"],
    "udah lama": ["telah cukup lama", "sudah berlangsung lama"],
    "udah bisa": ["telah mampu", "sudah dapat"],
    "udh bisa": ["telah mampu", "sudah dapat"],
    "lama banget": ["cukup lama", "memerlukan waktu yang lama"],
    "lama bgt": ["cukup lama", "memerlukan waktu yang lama"],
    "susah banget": ["sangat sulit", "cukup kompleks"],
    "susah bgt": ["sangat sulit", "cukup kompleks"],
    "ribet banget": ["sangat rumit", "cukup kompleks"],
    "ribet bgt": ["sangat rumit", "cukup kompleks"],
    "gampang banget": ["sangat mudah", "cukup sederhana"],
    "gampang bgt": ["sangat mudah", "cukup sederhana"],
    "bagus banget": ["sangat baik", "berkualitas tinggi"],
    "bagus bgt": ["sangat baik", "berkualitas tinggi"],
    "jelek banget": ["kurang baik", "sangat rendah mutunya"],
    "jelek bgt": ["kurang baik", "sangat rendah mutunya"],
    "penting banget": ["sangat penting", "bersifat krusial"],
    "penting bgt": ["sangat penting", "bersifat krusial"],
    "banyak banget": ["sangat banyak", "berjumlah besar"],
    "banyak bgt": ["sangat banyak", "berjumlah besar"],
    "sering banget": ["sangat sering", "kerap kali"],
    "sering bgt": ["sangat sering", "kerap kali"],
    "cepet banget": ["sangat cepat", "berlangsung pesat"],
    "bikin pusing": ["membingungkan", "menimbulkan kebingungan"],
    "bikin ribet": ["mempersulit", "menjadikan rumit"],
    "bikin capek": ["melelahkan", "menguras tenaga"],
    "kayak gitu": ["seperti itu", "demikian"],
    "kyk gtu": ["seperti itu", "demikian"],
    "kek gtu": ["seperti itu", "demikian"],
    "kayak gini": ["seperti ini", "sebagai berikut"],
    "kyk gini": ["seperti ini", "sebagai berikut"],
    "sama aja": ["tidak berbeda", "serupa saja"],
    "bodo amat": ["tidak memedulikan", "mengabaikan"],
    "gak papa": ["tidak masalah", "dapat dimaklumi"],
    "ga papa": ["tidak masalah", "dapat dimaklumi"],
    "gapapa": ["tidak masalah", "tidak mengapa"],
    "worth it": ["sepadan", "layak dipertimbangkan"],
    "red flag": ["tanda peringatan", "indikasi negatif"],
    "green flag": ["tanda positif", "indikasi baik"],
    "deep talk": ["diskusi mendalam", "percakapan substantif"],
    "self healing": ["pemulihan diri", "relaksasi mental"],
    "time management": ["manajemen waktu", "pengelolaan waktu"],
    "public speaking": ["kemampuan berbicara di depan umum", "presentasi lisan"],
    "problem solving": ["pemecahan masalah", "penyelesaian kendala"],
    "critical thinking": ["berpikir kritis", "analisis kritis"],
    "deadliner": ["pengerjaan mendekati tenggat waktu"],
    "ngomong cepet": ["berbicara dengan tempo cepat", "menyampaikan materi secara cepat"],
    "suaranya pelan": ["volume suara rendah", "intonasi suara lirih"],
    "suara kecil": ["volume suara rendah", "suara yang pelan"],
    "dengerin penjelasan": ["menyimak pemaparan", "mendengarkan penjelasan"],
    "nulis tugas": ["menyusun tugas", "menulis makalah"],
    "bikin tugas": ["mengerjakan tugas", "menyusun tugas"],
    "nyari referensi": ["mencari sumber pustaka", "menelusuri referensi"],
}

ID_SLANG_TO_STANDARD: dict[str, list[str]] = {
    # Pronouns & common chat shorthand
    "aku": ["saya"],
    "ak": ["saya"],
    "gue": ["saya"],
    "gw": ["saya"],
    "gua": ["saya"],
    "kamu": ["Anda"],
    "km": ["Anda"],
    "lu": ["Anda"],
    "lo": ["Anda"],
    "elu": ["Anda"],
    "yg": ["yang"],
    "dgn": ["dengan"],
    "utk": ["untuk"],
    "bwt": ["untuk"],
    "krn": ["karena"],
    "karna": ["karena"],
    "soalnya": ["dikarenakan", "sebab"],
    "jd": ["menjadi", "sehingga"],
    "jdi": ["menjadi", "sehingga"],
    "tp": ["namun", "tetapi"],
    "tpi": ["namun", "tetapi"],
    "klo": ["apabila", "jika"],
    "kalo": ["apabila", "jika"],
    "kl": ["apabila", "jika"],
    "dr": ["dari"],
    "pd": ["pada"],
    "sm": ["dengan", "bersama"],
    "ama": ["dengan", "bersama"],
    "ato": ["atau"],
    "atau": ["maupun", "atau"],
    "biar": ["agar", "supaya"],
    "aja": ["saja"],
    "aj": ["saja"],
    "doang": ["saja", "semata"],
    "nggak": ["tidak"],
    "enggak": ["tidak"],
    "gak": ["tidak"],
    "ga": ["tidak"],
    "gk": ["tidak"],
    "tdk": ["tidak"],
    "udah": ["sudah", "telah"],
    "udh": ["sudah", "telah"],
    "sdh": ["sudah", "telah"],
    "blom": ["belum"],
    "blum": ["belum"],
    "blm": ["belum"],
    "bgt": ["sangat", "amat"],
    "banget": ["sangat", "secara signifikan"],
    "kyk": ["seperti", "serupa"],
    "kek": ["seperti", "serupa"],
    "kayak": ["seperti", "ibarat"],
    "kayaknya": ["tampaknya", "kemungkinan besar"],
    "gtu": ["demikian", "tersebut"],
    "gitu": ["demikian", "seperti itu"],
    "gini": ["begini", "sebagai berikut"],
    "emang": ["memang"],
    "emg": ["memang"],
    "mmg": ["memang"],
    "skrng": ["saat ini", "sekarang"],
    "skrg": ["saat ini", "sekarang"],
    "ntar": ["nanti", "kemudian"],
    "kemaren": ["kemarin"],
    "barusan": ["baru saja"],
    "tiap": ["setiap"],
    "smua": ["seluruh", "semua"],
    "bnyk": ["banyak", "beragam"],
    "dikit": ["sedikit", "terbatas"],
    "gede": ["besar", "luas"],
    "cepet": ["cepat", "pesat"],
    "susah": ["sulit", "kompleks"],
    "gampang": ["mudah", "sederhana"],
    "jelek": ["buruk", "kurang memadai"],
    "bener": ["benar", "tepat"],
    "beneran": ["sungguh-sungguh", "secara nyata"],
    "capek": ["lelah"],
    "males": ["malas", "enggan"],
    "pinter": ["cerdas", "pintar"],
    "gpp": ["tidak masalah"],
    "yaudah": ["baiklah", "dengan demikian"],
    "jujurly": ["secara jujur", "sejujurnya"],
    "literally": ["secara harfiah", "benar-benar"],
    "basically": ["pada dasarnya"],
    "actually": ["sebenarnya", "faktanya"],
    # Everyday & campus verbs/nouns/adjectives
    "bikin": ["membuat", "menghasilkan"],
    "ngerasa": ["merasa", "menilai"],
    "ngerjain": ["mengerjakan", "menyelesaikan"],
    "nulis": ["menulis", "menyusun"],
    "pake": ["menggunakan", "memanfaatkan"],
    "pakai": ["menggunakan", "memanfaatkan"],
    "ngasih": ["memberikan", "menyampaikan"],
    "ngasi": ["memberikan", "menyampaikan"],
    "bilang": ["menyatakan", "mengungkapkan"],
    "ngomong": ["berbicara", "menyampaikan"],
    "ngomongin": ["membahas", "membicarakan"],
    "denger": ["mendengar", "menyimak"],
    "dengerin": ["mendengarkan", "menyimak"],
    "ngeliat": ["melihat", "mengamati"],
    "liat": ["melihat", "meninjau"],
    "nyari": ["mencari", "menelusuri"],
    "cari": ["menelusuri", "menggali"],
    "pengen": ["ingin", "berkeinginan"],
    "pingin": ["ingin", "berkeinginan"],
    "kudu": ["harus", "wajib"],
    "mending": ["lebih baik", "sebaiknya"],
    "mulu": ["terus-menerus", "berulang kali"],
    "ribet": ["rumit", "kompleks"],
    "rempong": ["rumit", "merepotkan"],
    "mager": ["enggan beraktivitas", "kurang termotivasi"],
    "gabut": ["tidak memiliki kegiatan", "senggang"],
    "kepo": ["ingin tahu secara mendalam", "penasaran"],
    "baper": ["terbawa perasaan", "sensitif secara emosional"],
    "santuy": ["santai", "tenang"],
    "gercep": ["cepat tanggap", "sigap"],
    "satset": ["cekatan", "efisien"],
    "kudet": ["kurang mengikuti perkembangan terbaru"],
    "gokil": ["luar biasa", "mengagumkan"],
    "keren": ["mengesankan", "unggul"],
    "mantap": ["sangat baik", "optimal"],
    "mantul": ["sangat baik", "memuaskan"],
    "parah": ["sangat intens", "serius"],
    "kocak": ["lucu", "menghibur"],
    "bokek": ["mengalami keterbatasan dana"],
    "cuan": ["keuntungan finansial", "profit"],
    "nugas": ["mengerjakan tugas"],
    "ngampus": ["mengikuti kegiatan perkuliahan di kampus"],
    "skripsian": ["menyusun skripsi"],
    "dosbing": ["dosen pembimbing"],
    "matkul": ["mata kuliah"],
    "asdos": ["asisten dosen"],
    "kating": ["kakak tingkat"],
    "maba": ["mahasiswa baru"],
    "keteteran": ["kewalahan", "kesulitan mengejar"],
    "kepepet": ["mendesak", "terbatas waktunya"],
    "mepet": ["sangat dekat dengan tenggat"],
    "ngeluh": ["mengeluhkan", "menyampaikan keluhan"],
    "ngerti": ["memahami", "mengerti"],
    "nyambung": ["relevan", "berkesinambungan"],
    "overthinking": ["berpikir berlebihan"],
    "burnout": ["kelelahan fisik dan mental"],
    "healing": ["pemulihan kondisi mental"],
    "toxic": ["tidak sehat secara sosial"],
    "relate": ["relevan dengan pengalaman"],
    "valid": ["sahih", "dapat diterima"],
    "fomo": ["kekhawatiran tertinggal tren"],
    "flexing": ["memamerkan pencapaian"],
    "spill": ["mengungkapkan informasi"],
    "lemot": ["berjalan lambat", "kurang responsif"],
    "eror": ["mengalami galat", "terganggu"],
    "ngehang": ["berhenti merespons", "macet"],
    "otw": ["sedang dalam perjalanan"],
    "bosen": ["jenuh", "bosan"],
    "temen": ["rekan", "teman"],
    "ortu": ["orang tua"],
    "duit": ["uang", "dana"],
    "kerjaan": ["pekerjaan", "tugas"],
    "hp": ["ponsel pintar", "perangkat seluler"],
    "ngobrol": ["berdiskusi", "berbincang"],
    "nongkrong": ["berkumpul secara santai"],
    "begadang": ["terjaga hingga larut malam"],
    "nyontek": ["menyalin pekerjaan pihak lain"],
    "remed": ["ujian perbaikan"],
    "bolosan": ["sering tidak menghadiri kelas"],
    "garap": ["mengerjakan", "menyusun"],
    "kelar": ["selesai", "rampung"],
    "beres": ["selesai", "terselesaikan"],
    "nyoba": ["mencoba", "menguji"],
    "coba": ["menguji", "mencoba"],
    "ubah": ["mengonversi", "mengubah"],
    "masukin": ["memasukkan", "mengunggah"],
    "keluarin": ["mengeluarkan", "menghasilkan"],
    "ambil": ["mengambil", "mengekstrak"],
    "simpen": ["menyimpan"],
    "hapus": ["menghilangkan", "menghapus"],
    "cekin": ["memeriksa", "mengecek"],
    "benerin": ["memperbaiki", "menyempurnakan"],
    "rapihin": ["merapikan", "menata ulang"],
    "kumpulin": ["mengumpulkan", "menghimpun"],
    "gabungin": ["menggabungkan", "menyatukan"],
    "pisahin": ["memisahkan"],
    "kecilin": ["memperkecil", "mengompresi"],
}

# Formal -> Friendly Everyday Indonesian (for 'casual' mode!)
ID_FORMAL_TO_CASUAL: dict[str, list[str]] = {
    "tidak dapat": ["nggak bisa", "belum bisa"],
    "tidak tersedia": ["belum ada", "nggak ada"],
    "sangat sulit": ["susah banget", "cukup ribet"],
    "sangat mudah": ["gampang banget", "simpel banget"],
    "sangat penting": ["penting banget", "wajib diperhatikan"],
    "sangat banyak": ["banyak banget", "melimpah"],
    "oleh sebab itu": ["makanya", "jadi karena itu"],
    "dengan demikian": ["jadi intinya", "alhasil"],
    "di samping itu": ["selain itu juga", "terus juga"],
    "lebih lanjut": ["lanjut lagi", "bukan cuma itu"],
    "pada masa kini": ["sekarang ini", "zaman sekarang"],
    "dewasa ini": ["sekarang ini", "belakangan ini"],
    "peserta didik": ["siswa", "pelajar"],
    "dosen pembimbing": ["dosbing", "dosen pembimbing"],
    "mata kuliah": ["matkul", "mata kuliah"],
    "memperoleh": ["dapat", "mendapat"],
    "melaksanakan": ["menjalankan", "ngerjain"],
    "menyelesaikan": ["beresin", "menyelesaikan"],
    "mengalami kesulitan": ["kesusahan", "agak keteteran"],
    "memerlukan waktu": ["butuh waktu"],
    "secara efisien": ["dengan cepat dan praktis", "lebih satset"],
    "kompleks": ["ribet", "rumit"],
    "fundamental": ["mendasar", "inti banget"],
    "substansial": ["cukup besar", "kerasa banget"],
    "mengidentifikasi": ["nemunin", "ngecek"],
    "mengoptimalkan": ["memaksimalkan", "bikin makin lancar"],
}

# Everyday English slang / casual -> standard academic English
EN_SLANG_PHRASES_TO_FORMAL: dict[str, list[str]] = {
    "a bunch of": ["numerous", "several"],
    "tons of": ["a substantial amount of", "numerous"],
    "figure out": ["determine", "identify", "resolve"],
    "mess up": ["make an error in", "compromise"],
    "burn out": ["experience exhaustion", "become overwhelmed"],
    "pull an all-nighter": ["stay awake overnight to study"],
    "ace the exam": ["excel on the examination", "achieve a high score"],
    "hang out": ["spend time socially", "gather"],
    "wrap up": ["conclude", "finalize"],
    "freak out": ["become anxious", "react with alarm"],
    "check out": ["examine", "review"],
    "come up with": ["devise", "formulate", "propose"],
    "end up": ["ultimately result in", "eventually become"],
    "go through": ["experience", "undergo", "examine"],
    "keep up with": ["maintain pace with", "stay updated on"],
    "look into": ["investigate", "examine"],
    "put off": ["postpone", "defer"],
    "run into": ["encounter", "face"],
    "set up": ["establish", "configure"],
    "show up": ["attend", "appear"],
    "turn out": ["prove to be", "result in"],
    "work out": ["resolve", "succeed"],
    "pretty much": ["largely", "essentially"],
    "kind of": ["somewhat", "moderately"],
    "sort of": ["somewhat", "partially"],
    "at the end of the day": ["ultimately", "in the final analysis"],
    "to be honest": ["candidly", "objectively"],
    "in my opinion": ["from this perspective", "arguably"],
}

EN_SLANG_TO_STANDARD: dict[str, list[str]] = {
    "gonna": ["going to", "intending to"],
    "wanna": ["want to", "wish to"],
    "gotta": ["must", "need to"],
    "kinda": ["somewhat", "moderately"],
    "sorta": ["somewhat", "partially"],
    "dunno": ["do not know"],
    "ain't": ["is not", "are not"],
    "tbh": ["honestly", "candidly"],
    "imo": ["in this view", "arguably"],
    "imho": ["in this view"],
    "btw": ["incidentally", "additionally"],
    "idk": ["it is uncertain"],
    "ngl": ["candidly"],
    "asap": ["as soon as possible", "promptly"],
    "fyi": ["for reference", "notably"],
    "lowkey": ["subtly", "quietly"],
    "highkey": ["openly", "strongly"],
    "legit": ["genuinely", "legitimate"],
    "awesome": ["remarkable", "impressive"],
    "cool": ["notable", "appealing"],
    "super": ["highly", "exceptionally"],
    "totally": ["completely", "entirely"],
    "huge": ["substantial", "extensive"],
    "tiny": ["minimal", "negligible"],
    "crazy": ["extraordinary", "unusual"],
    "weird": ["unusual", "atypical"],
    "stuff": ["material", "elements"],
    "things": ["aspects", "factors"],
    "kids": ["children", "young learners"],
    "guys": ["individuals", "participants"],
    "vibe": ["atmosphere", "tone"],
    "chill": ["relaxed", "calm"],
    "cram": ["study intensively at the last minute"],
    "procrastinate": ["delay tasks"],
    "buggy": ["unstable", "error-prone"],
    "laggy": ["slow to respond"],
}

# Stopwords to exclude from summarizer keyword chips (includes everyday slang & chat particles!)
SLANG_STOPWORDS_ID = {
    "aku", "ak", "gue", "gw", "gua", "kamu", "km", "lu", "lo", "elu", "yg", "dgn", "utk",
    "bwt", "krn", "karna", "jd", "jdi", "tp", "tpi", "klo", "kalo", "kl", "dr", "pd", "sm",
    "ama", "ato", "biar", "aja", "aj", "doang", "nggak", "enggak", "gak", "ga", "gk", "tdk",
    "udah", "udh", "sdh", "blom", "blum", "blm", "bgt", "banget", "kyk", "kek", "kayak",
    "gtu", "gitu", "gini", "nih", "sih", "dong", "deh", "kan", "kok", "tuh", "emang", "emg",
    "mmg", "skrng", "skrg", "ntar", "yaudah", "gpp", "gapapa", "wkwk", "wkwkwk", "haha",
    "hehe", "hmm", "eh", "loh", "lho", "wah", "nah", "yah", "ya", "yuk", "kuy", "soalnya",
    "padahal", "malah", "bikin", "pake", "pakai", "mulu", "dikit", "smua", "bnyk",
}

SLANG_STOPWORDS_EN = {
    "gonna", "wanna", "gotta", "kinda", "sorta", "dunno", "tbh", "imo", "imho", "btw",
    "idk", "ngl", "fyi", "asap", "yeah", "yep", "nope", "okay", "ok", "stuff", "things",
    "really", "actually", "basically", "literally", "pretty", "totally", "super", "like",
    "lol", "lmao", "omg", "bruh", "bro",
}

# Rich custom vocabulary for `gemini-3.5-transcribe` so spoken Indonesian slang,
# campus jargon, English loanwords, and Islamic/Arabic terms are transcribed accurately!
TRANSCRIBE_CUSTOM_VOCABULARY: list[str] = [
    # Campus & academic Indonesian
    "matkul", "dosbing", "skripsi", "skripsian", "UTS", "UAS", "SKS", "IPK", "IPS",
    "praktikum", "asdos", "kating", "maba", "BEM", "UKM", "SIAKAD", "LMS", "Google Classroom",
    "Google Form", "SPSS", "kuesioner", "responden", "jurnal", "makalah", "daftar pustaka",
    "sitasi", "parafrase", "abstrak", "bab pendahuluan", "metodologi", "tinjauan pustaka",
    "presentasi", "PowerPoint", "PPT", "PDF", "deadline", "revisi", "acc", "sidang",
    "sempro", "semhas", "KKN", "magang", "beasiswa", "transkrip",
    # Everyday Indonesian & slang spoken in lectures/discussions
    "nggak", "enggak", "udah", "belum", "banget", "kayak", "gitu", "gini", "soalnya",
    "padahal", "ternyata", "sebenarnya", "mager", "gabut", "kepo", "baper", "santuy",
    "gercep", "satset", "overthinking", "burnout", "healing", "relate", "valid",
    "worth it", "red flag", "green flag", "toxic", "vibes", "FOMO", "flexing", "spill",
    "nugas", "ngampus", "begadang", "keteteran", "kepepet", "mepet", "ribet", "gokil",
    "mantul", "cuan", "lemot", "nge-lag", "eror", "jujurly", "literally", "basically",
    # Tech & general study terms
    "algoritma", "pemrograman", "basis data", "database", "framework", "API", "Python",
    "JavaScript", "AI", "ChatGPT", "Gemini", "machine learning", "server", "hosting",
    "Vercel", "Render", "GitHub", "cloud", "startup", "manajemen", "ekonomi", "akuntansi",
    # Common Arabic & Islamic academic expressions spoken in Indonesian campuses
    "Assalamualaikum", "Waalaikumsalam", "Bismillah", "Bismillahirrahmanirrahim",
    "Alhamdulillah", "Insyaallah", "Masyaallah", "Subhanallah", "Astaghfirullah",
    "Wallahu a'lam", "Jazakallah", "Syukron", "Afwan", "Barakallah", "Allahu Akbar",
    "Al-Quran", "Hadits", "Tafsir", "Fiqih", "Ushul Fiqih", "Aqidah", "Akhlak", "Syariah",
    "Sunnah", "Ijma", "Qiyas", "Muamalah", "Tajwid", "Nahwu", "Shorof",
]

# Spoken transcript cleanup for common STT spacing/casing quirks (never alters meaning!)
_SPOKEN_NORMALIZE_RULES: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\bassalamu\s*'?\s*alaikum\b", re.IGNORECASE), "Assalamualaikum"),
    (re.compile(r"\bwa\s*'?\s*alaikum\s*salam\b", re.IGNORECASE), "Waalaikumsalam"),
    (re.compile(r"\binsya\s*allah\b", re.IGNORECASE), "Insyaallah"),
    (re.compile(r"\bmasya\s*allah\b", re.IGNORECASE), "Masyaallah"),
    (re.compile(r"\bsubhana\s*llah\b", re.IGNORECASE), "Subhanallah"),
    (re.compile(r"\balhamdulil+ah\b", re.IGNORECASE), "Alhamdulillah"),
    (re.compile(r"\bbismil+ah\b", re.IGNORECASE), "Bismillah"),
    (re.compile(r"\bu\s*t\s*s\b", re.IGNORECASE), "UTS"),
    (re.compile(r"\bu\s*a\s*s\b", re.IGNORECASE), "UAS"),
    (re.compile(r"\bs\s*k\s*s\b", re.IGNORECASE), "SKS"),
    (re.compile(r"\bi\s*p\s*k\b", re.IGNORECASE), "IPK"),
    (re.compile(r"\bp\s*d\s*f\b", re.IGNORECASE), "PDF"),
    (re.compile(r"\bp\s*p\s*t\b", re.IGNORECASE), "PPT"),
    (re.compile(r"\bs\s*p\s*s\s*s\b", re.IGNORECASE), "SPSS"),
    (re.compile(r"\bmat\s+kul\b", re.IGNORECASE), "matkul"),
    (re.compile(r"\bdos\s+bing\b", re.IGNORECASE), "dosbing"),
    (re.compile(r"\bas\s+dos\b", re.IGNORECASE), "asdos"),
    (re.compile(r"\bover\s+thinking\b", re.IGNORECASE), "overthinking"),
    (re.compile(r"\bburn\s+out\b", re.IGNORECASE), "burnout"),
    (re.compile(r"\bdead\s+line\b", re.IGNORECASE), "deadline"),
]


def normalize_spoken_transcript(text: str) -> str:
    """Tidy common campus/Islamic/slang spacing quirks in transcribed speech without losing natural voice."""
    if not text or not text.strip():
        return text
    out = text
    for pat, repl in _SPOKEN_NORMALIZE_RULES:
        out = pat.sub(repl, out)
    return out


# Language detection signatures (including everyday slang!)
_ID_DETECT_WORDS = {
    "yang", "dan", "di", "ke", "dari", "ini", "itu", "untuk", "dengan", "pada", "adalah",
    "dalam", "tidak", "akan", "oleh", "sebagai", "juga", "atau", "karena", "dapat", "telah",
    "bisa", "sudah", "belum", "saya", "aku", "kamu", "kita", "mereka", "kalo", "klo",
    "nggak", "enggak", "gak", "ga", "udah", "udh", "yg", "bgt", "banget", "kayak", "kyk",
    "gitu", "gtu", "aja", "soalnya", "padahal", "biar", "buat", "gue", "gw", "nih", "sih",
    "dong", "deh", "kok", "emang", "mager", "ribet", "bikin", "pake", "matkul", "dosen",
}

_EN_DETECT_WORDS = {
    "the", "and", "of", "to", "in", "is", "that", "for", "with", "was", "are", "this",
    "from", "have", "has", "not", "but", "they", "you", "their", "our", "will", "would",
    "could", "should", "which", "about", "because", "while", "also", "been", "were",
    "gonna", "wanna", "gotta", "kinda", "honestly", "don't", "can't", "it's", "i'm",
    "tbh", "imo", "btw", "idk", "ngl", "awesome", "basically", "literally",
}


def detect_language_info(text: str) -> dict[str, object]:
    """Automatically detect Indonesian, English, Arabic, or Mixed languages (even in slang/chat text!)."""
    if not text or not text.strip():
        return {"code": "id", "label": "Indonesia", "is_mixed": False}

    ar_chars = len(re.findall(r"[\u0600-\u06FF]", text))
    latin_chars = len(re.findall(r"[A-Za-z]", text))
    total_alpha = ar_chars + latin_chars

    if total_alpha > 0 and (ar_chars / total_alpha) >= 0.45:
        is_mixed = latin_chars >= 18 and (latin_chars / total_alpha) >= 0.15
        return {
            "code": "ar",
            "label": "Campuran (Arab + Latin)" if is_mixed else "Bahasa Arab",
            "is_mixed": is_mixed,
        }

    tokens = re.findall(r"[A-Za-z]+(?:'[A-Za-z]+)?", text.lower())
    if not tokens:
        return {"code": "ar" if ar_chars > 0 else "id", "label": "Bahasa Arab" if ar_chars > 0 else "Indonesia", "is_mixed": False}

    id_hits = sum(1 for t in tokens if t in _ID_DETECT_WORDS)
    en_hits = sum(1 for t in tokens if t in _EN_DETECT_WORDS)
    has_ar = ar_chars >= 8

    if en_hits > id_hits * 1.2 and en_hits >= 2:
        is_mixed = (id_hits >= 3 and (id_hits / max(en_hits, 1)) >= 0.35) or has_ar
        lbl = "Campuran (EN + Arab)" if has_ar else ("Campuran (EN + ID)" if is_mixed else "English")
        return {"code": "en", "label": lbl, "is_mixed": is_mixed}

    if has_ar:
        return {"code": "id", "label": "Campuran (ID + Arab)", "is_mixed": True}

    is_mixed_en = en_hits >= 4 and id_hits >= 2 and (en_hits / max(id_hits, 1)) >= 0.4
    return {
        "code": "id",
        "label": "Campuran (ID + EN)" if is_mixed_en else "Indonesia",
        "is_mixed": is_mixed_en,
    }
