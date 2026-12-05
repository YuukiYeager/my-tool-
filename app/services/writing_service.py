"""Student Writing Studio service: Text Summarizer, Paraphraser, and AI Content Detector.

Works 100% locally & offline (zero API key required) for Indonesian, English, and Arabic,
with optional Gemini API enhancement when a user provides a Gemini API key or configures GEMINI_API_KEY.
"""

from __future__ import annotations

import difflib
import math
import re
from collections import Counter
from typing import Any

from app.services.gemini_service import (
    gemini_generate_text,
    gemini_review_ai_style,
    resolve_gemini_key,
)
from app.services.slang_bank import (
    EN_SLANG_PHRASES_TO_FORMAL,
    EN_SLANG_TO_STANDARD,
    ID_FORMAL_TO_CASUAL,
    ID_SLANG_PHRASES_TO_FORMAL,
    ID_SLANG_TO_STANDARD,
    SLANG_STOPWORDS_EN,
    SLANG_STOPWORDS_ID,
    detect_language_info,
)

MAX_INPUT_CHARS = 200_000

# ==================== STOPWORDS & LEXICONS ====================

ID_STOPWORDS = {
    "yang", "dan", "di", "ke", "dari", "ini", "itu", "untuk", "dengan", "pada", "adalah",
    "dalam", "tidak", "akan", "oleh", "sebagai", "juga", "atau", "karena", "dapat", "telah",
    "lebih", "bisa", "serta", "maka", "namun", "tetapi", "tapi", "agar", "sehingga", "bahwa",
    "seperti", "hal", "tersebut", "antara", "saat", "sudah", "masih", "hanya", "sangat",
    "semua", "setiap", "ada", "secara", "bagi", "hingga", "sampai", "ketika", "jika", "bila",
    "kalau", "apabila", "sedangkan", "sementara", "melalui", "terhadap", "tentang", "atas",
    "bawah", "lain", "lainnya", "suatu", "sebuah", "para", "mereka", "kita", "kami", "anda",
    "saya", "aku", "dia", "ia", "beliau", "nya", "pun", "lah", "kah", "jadi", "merupakan",
    "yaitu", "yakni", "ialah", "dimana", "ketika", "selama", "sebelum", "sesudah", "setelah",
    "sejak", "tanpa", "belum", "pernah", "selalu", "sering", "harus", "perlu", "boleh", "mau",
    "ingin", "punya", "memiliki", "menjadi", "membuat", "dilakukan", "banyak", "sedikit",
    "beberapa", "satu", "dua", "tiga", "pertama", "kedua", "ketiga", "baru", "lama", "besar",
    "kecil", "tinggi", "rendah", "baik", "buruk", "benar", "salah", "saja", "pula", "lagi",
    "begitu", "demikian", "sini", "situ", "sana", "mana", "siapa", "apa", "kapan", "mengapa",
    "bagaimana", "berapa", "olehnya", "padahal", "walaupun", "meskipun", "kendati", "sebab",
    "akibat", "supaya", "guna", "demi", "kecuali", "selain", "bahkan", "malah", "justru",
}

EN_STOPWORDS = {
    "the", "and", "of", "to", "in", "is", "it", "that", "for", "with", "as", "was", "on",
    "are", "be", "by", "this", "from", "or", "at", "an", "have", "has", "had", "not", "but",
    "they", "we", "you", "he", "she", "his", "her", "their", "our", "its", "can", "will",
    "would", "could", "should", "may", "might", "must", "which", "who", "whom", "what",
    "when", "where", "why", "how", "all", "any", "both", "each", "few", "more", "most",
    "other", "some", "such", "no", "nor", "only", "own", "same", "so", "than", "too", "very",
    "just", "into", "over", "after", "before", "between", "through", "during", "about",
    "against", "above", "below", "under", "again", "further", "then", "once", "here", "there",
    "if", "because", "while", "although", "though", "since", "until", "unless", "also",
    "been", "being", "do", "does", "did", "doing", "am", "were", "these", "those", "there",
    "out", "up", "down", "off", "them", "him", "me", "my", "your", "one", "two", "three",
}

AR_STOPWORDS = {
    "في", "من", "على", "إلى", "عن", "مع", "هذا", "هذه", "ذلك", "تلك", "التي", "الذي",
    "الذين", "ما", "لا", "نعم", "إن", "أن", "كان", "كانت", "يكون", "هو", "هي", "هم",
    "هن", "نحن", "أنا", "أنت", "و", "أو", "ثم", "بل", "لكن", "حتى", "إذا", "إذ", "كما",
    "قد", "لقد", "لم", "لن", "كل", "بعض", "غير", "بين", "بعد", "قبل", "عند", "منذ", "حيث",
    "أيضا", "فقط", "جدا", "لذلك", "بسبب", "خلال", "ضد", "نحو", "حول", "دون", "فوق", "تحت",
}

SUMMARY_CUE_PHRASES = (
    # Indonesian
    "kesimpulannya", "dapat disimpulkan", "intinya", "ringkasnya", "oleh karena itu",
    "dengan demikian", "hasil penelitian", "temuan utama", "menunjukkan bahwa",
    "membuktikan bahwa", "bertujuan untuk", "tujuan utama", "penting untuk",
    "merupakan", "definisi", "faktor utama", "berdampak pada", "berpengaruh terhadap",
    "solusi", "rekomendasi", "secara keseluruhan",
    # English
    "in conclusion", "to summarize", "in summary", "therefore", "consequently",
    "results show", "findings indicate", "key finding", "demonstrates that",
    "aims to", "the main purpose", "importantly", "crucial", "significant",
    "defined as", "primary factor", "overall", "recommend",
)

# Abbreviations that must NOT end a sentence
_ABBREV_PATTERN = re.compile(
    r"\b(?:Dr|Prof|Ir|Mr|Mrs|Ms|St|Jr|Sr|vs|etc|al|No|Rp|dkk|hlm|hal|dtk|mnt|tgl|bln|thn|"
    r"S\.Kom|S\.Pd|S\.T|S\.E|S\.H|M\.Si|M\.Kom|M\.Pd|Ph\.D|e\.g|i\.e|Fig|Ch|Vol|Ed)\.$",
    re.IGNORECASE,
)

# ==================== PARAPHRASER TABLES ====================
# Ordered longest-first at runtime. Every entry preserves grammar cleanly.

ID_PHRASE_MAP: dict[str, dict[str, list[str]]] = {
    "academic": {
        "oleh karena itu": ["dengan demikian", "oleh sebab itu", "sebagai konsekuensinya", "atas dasar tersebut"],
        "selain itu": ["di samping itu", "lebih lanjut", "tambahan pula", "selanjutnya"],
        "di sisi lain": ["pada aspek berbeda", "sebaliknya", "dari sudut pandang lain"],
        "dapat disimpulkan bahwa": ["dapat ditarik simpulan bahwa", "menunjukkan simpulan bahwa", "bermuara pada kesimpulan bahwa"],
        "berdasarkan hasil": ["merujuk pada temuan", "mengacu pada hasil", "berlandaskan data"],
        "sangat penting untuk": ["menjadi hal krusial untuk", "amat penting guna", "sangat diperlukan untuk"],
        "sangat penting": ["bersifat krusial", "bernilai esensial", "memiliki urgensi tinggi"],
        "hal ini disebabkan oleh": ["kondisi tersebut dipicu oleh", "fenomena ini berakar dari", "situasi ini dilatarbelakangi oleh"],
        "hal ini menunjukkan bahwa": ["temuan ini mengindikasikan bahwa", "fakta tersebut memperlihatkan bahwa", "kondisi ini mencerminkan bahwa"],
        "dapat dilihat bahwa": ["tampak jelas bahwa", "terlihat secara nyata bahwa", "mengindikasikan bahwa"],
        "memiliki pengaruh yang besar": ["memberikan implikasi signifikan", "membawa dampak substansial", "berdampak signifikan"],
        "memiliki pengaruh": ["memberikan dampak", "membawa implikasi", "turut memengaruhi"],
        "mempunyai dampak": ["menimbulkan implikasi", "membawa konsekuensi", "memberikan pengaruh"],
        "memberikan dampak": ["menimbulkan implikasi", "menghasilkan efek", "membawa pengaruh"],
        "bertujuan untuk": ["dimaksudkan guna", "dirancang untuk", "diarahkan guna"],
        "pada zaman sekarang": ["pada era kontemporer", "dewasa ini", "pada masa kini"],
        "saat ini": ["dewasa ini", "pada masa kini", "di era sekarang"],
        "sebagai contoh": ["sebagai ilustrasi", "misalnya", "contoh konkretnya"],
        "dengan kata lain": ["secara ringkas", "dalam pengertian lain", "artinya"],
        "pada dasarnya": ["secara fundamental", "pada hakikatnya", "secara prinsipil"],
        "secara umum": ["pada umumnya", "secara garis besar", "secara menyeluruh"],
        "tidak hanya": ["bukan semata-mata", "tidak terbatas pada"],
        "tetapi juga": ["melainkan juga", "namun turut pula"],
        "mengalami peningkatan": ["menunjukkan pertumbuhan", "mengalami eskalasi", "mencatatkan kenaikan"],
        "mengalami penurunan": ["menunjukkan penyusutan", "mengalami pelemahan", "mencatatkan penurunan"],
        "dalam rangka": ["guna mendukung", "untuk merealisasikan", "demi kepentingan"],
        "banyak sekali": ["sangat beragam", "cukup melimpah", "beraneka ragam"],
        "sangat besar": ["cukup substansial", "signifikan", "berukuran masif"],
        "sangat banyak": ["sangat melimpah", "cukup dominan", "berjumlah besar"],
        "masalah yang dihadapi": ["kendala yang muncul", "tantangan yang dialami", "hambatan yang timbul"],
        "cara untuk": ["metode guna", "pendekatan untuk", "strategi dalam"],
        "bisa membantu": ["mampu menunjang", "dapat berkontribusi", "berperan membantu"],
        "bisa digunakan": ["dapat dimanfaatkan", "layak diaplikasikan", "dapat dioperasikan"],
        "bisa membuat": ["mampu menghasilkan", "dapat mendorong", "berpotensi menciptakan"],
        "agar bisa": ["guna mampu", "supaya dapat", "demi memungkinkan"],
        "karena itu": ["oleh sebab itu", "dengan demikian", "maka dari itu"],
        "misalnya": ["sebagai contoh", "sebagai ilustrasi", "umpamanya"],
        "terutama": ["khususnya", "secara spesifik", "utamanya"],
        "sehingga": ["yang mengakibatkan", "alhasil", "sampai akhirnya"],
        "walaupun": ["kendati", "meskipun", "sekalipun"],
        "meskipun": ["kendati demikian", "walaupun", "biarpun"],
        "sedangkan": ["sementara itu", "adapun", "di lain pihak"],
        "berbagai macam": ["beraneka ragam", "beragam jenis", "aneka"],
        "adalah merupakan": ["merupakan", "ialah"],
        "agar supaya": ["agar", "supaya", "guna"],
    },
    "standard": {
        "oleh karena itu": ["maka dari itu", "karena hal tersebut", "sebab itu"],
        "selain itu": ["di samping itu", "tidak hanya itu", "tambahan lagi"],
        "di sisi lain": ["sebaliknya", "sementara itu", "dari sisi berbeda"],
        "dapat disimpulkan bahwa": ["intinya dapat dikatakan bahwa", "ringkasnya", "bisa disimpulkan bahwa"],
        "berdasarkan hasil": ["mengacu pada hasil", "melihat temuan", "dari hasil"],
        "sangat penting untuk": ["amat diperlukan untuk", "menjadi kunci untuk", "sangat berguna untuk"],
        "sangat penting": ["sangat diperlukan", "bernilai vital", "amat berarti"],
        "hal ini disebabkan oleh": ["ini terjadi karena", "penyebabnya adalah", "hal tersebut dipicu oleh"],
        "hal ini menunjukkan bahwa": ["ini memperlihatkan bahwa", "fakta ini menandakan bahwa", "hal tersebut membuktikan bahwa"],
        "dapat dilihat bahwa": ["terlihat bahwa", "bisa diamati bahwa", "tampak bahwa"],
        "memiliki pengaruh yang besar": ["membawa pengaruh luas", "berdampak besar", "memberikan efek kuat"],
        "memiliki pengaruh": ["membawa efek", "memberi dampak", "ikut memengaruhi"],
        "sangat banyak": ["cukup melimpah", "sangat beragam", "berjumlah besar"],
        "bertujuan untuk": ["ditujukan agar", "dimaksudkan untuk", "berfokus untuk"],
        "pada zaman sekarang": ["di masa sekarang", "saat ini", "belakangan ini"],
        "saat ini": ["sekarang ini", "pada masa sekarang", "kini"],
        "sebagai contoh": ["misalnya", "contohnya", "seperti halnya"],
        "dengan kata lain": ["artinya", "sederhananya", "maksudnya"],
        "pada dasarnya": ["sebenarnya", "intinya", "pada prinsipnya"],
        "secara umum": ["biasanya", "pada umumnya", "secara garis besar"],
        "mengalami peningkatan": ["terus naik", "semakin bertambah", "meningkat"],
        "mengalami penurunan": ["semakin turun", "berkurang", "menurun"],
        "dalam rangka": ["untuk mendukung", "demi", "guna"],
        "berbagai macam": ["beragam", "bermacam-macam", "aneka"],
        "adalah merupakan": ["merupakan", "adalah"],
        "agar supaya": ["agar", "supaya"],
    },
    "concise": {
        "oleh karena itu": ["maka", "sehingga", "karenanya"],
        "selain itu": ["selanjutnya", "di samping itu"],
        "di sisi lain": ["sebaliknya", "namun"],
        "dapat disimpulkan bahwa": ["kesimpulannya,", "ringkasnya,"],
        "hal ini disebabkan oleh": ["ini dipicu", "penyebabnya"],
        "hal ini menunjukkan bahwa": ["ini menunjukkan", "artinya"],
        "dapat dilihat bahwa": ["tampak bahwa", "terlihat"],
        "dalam rangka untuk": ["untuk", "guna"],
        "dalam rangka": ["untuk", "guna"],
        "pada zaman sekarang ini": ["kini", "saat ini"],
        "pada zaman sekarang": ["kini", "saat ini"],
        "pada saat ini": ["kini", "sekarang"],
        "sangat penting untuk": ["penting untuk", "krusial untuk"],
        "bertujuan untuk": ["untuk", "guna"],
        "dengan kata lain": ["artinya", "yakni"],
        "sebagai contoh": ["misalnya", "contohnya"],
        "mengalami peningkatan": ["meningkat", "naik"],
        "mengalami penurunan": ["menurun", "turun"],
        "banyak sekali": ["banyak", "beragam"],
        "sangat banyak": ["melimpah", "tinggi"],
        "berbagai macam": ["beragam", "aneka"],
        "adalah merupakan": ["merupakan", "adalah"],
        "agar supaya": ["agar", "supaya"],
        "hal tersebut di atas": ["hal itu"],
        "memiliki pengaruh yang besar": ["berdampak besar", "sangat memengaruhi"],
        "memiliki pengaruh": ["memengaruhi", "berdampak"],
    },
    "casual": {
        "oleh karena itu": ["jadi", "karena itu", "makanya"],
        "selain itu": ["bukan cuma itu", "terus juga", "di samping itu"],
        "di sisi lain": ["tapi di sisi lain", "sementara itu", "kalau dilihat dari sisi lain"],
        "dapat disimpulkan bahwa": ["intinya", "jadi singkatnya", "bisa dibilang"],
        "berdasarkan hasil": ["kalau melihat hasil", "dari hasil", "melihat data"],
        "hal ini disebabkan oleh": ["ini terjadi gara-gara", "penyebabnya karena", "ini dipicu oleh"],
        "hal ini menunjukkan bahwa": ["ini tandanya", "artinya kelihatan bahwa", "ini nunjukin kalau"],
        "memiliki pengaruh yang besar": ["punya pengaruh besar", "efeknya terasa banget", "sangat berpengaruh"],
        "memiliki pengaruh": ["punya efek", "berpengaruh", "berdampak"],
        "sangat banyak": ["banyak banget", "melimpah", "cukup tinggi"],
        "bertujuan untuk": ["tujuannya biar", "dibuat supaya", "gunanya untuk"],
        "pada zaman sekarang": ["di zaman sekarang", "sekarang ini", "hari gini"],
        "sebagai contoh": ["contohnya", "misalnya aja", "kayak misalnya"],
        "dengan kata lain": ["simpelnya", "gampangnya", "artinya"],
        "pada dasarnya": ["sebenarnya", "intinya sih", "pada intinya"],
        "secara signifikan": ["cukup besar", "terasa banget", "cukup drastis"],
        "secara komprehensif": ["secara lengkap", "menyeluruh", "sampai tuntas"],
        "mengalami peningkatan": ["makin naik", "terus bertambah", "meningkat"],
        "mengalami penurunan": ["makin turun", "berkurang", "menurun"],
        "adalah merupakan": ["adalah", "yaitu"],
        "agar supaya": ["biar", "supaya"],
    },
}

EN_PHRASE_MAP: dict[str, dict[str, list[str]]] = {
    "academic": {
        "in order to": ["to effectively", "with the aim of", "so as to"],
        "due to the fact that": ["because", "owing to the fact that", "given that"],
        "a lot of": ["numerous", "a substantial number of", "considerable"],
        "lots of": ["numerous", "a wide array of", "ample"],
        "very important": ["paramount", "essential", "highly significant"],
        "very big": ["substantial", "considerable", "extensive"],
        "in conclusion": ["to summarize", "in summary", "ultimately"],
        "on the other hand": ["conversely", "alternatively", "in contrast"],
        "in addition": ["furthermore", "moreover", "additionally"],
        "for example": ["for instance", "as an illustration", "namely"],
        "this shows that": ["this demonstrates that", "this indicates that", "this suggests that"],
        "at the same time": ["simultaneously", "concurrently", "meanwhile"],
        "as a result": ["consequently", "accordingly", "therefore"],
        "in today's world": ["in contemporary society", "currently", "at present"],
        "get better": ["improve", "enhance", "advance"],
        "find out": ["determine", "ascertain", "identify"],
        "look at": ["examine", "analyze", "investigate"],
        "talk about": ["discuss", "address", "elaborate on"],
        "deal with": ["address", "manage", "resolve"],
        "make sure": ["ensure", "verify", "guarantee"],
        "plays an important role": ["serves a vital function", "contributes significantly", "holds a central position"],
    },
    "standard": {
        "in order to": ["to", "so we can", "aiming to"],
        "due to the fact that": ["because", "since", "as"],
        "in conclusion": ["to wrap up", "overall", "in short"],
        "on the other hand": ["then again", "by contrast", "alternatively"],
        "in addition": ["also", "besides that", "plus"],
        "for example": ["for instance", "such as", "like"],
        "this shows that": ["this reveals that", "this proves that", "this highlights that"],
        "as a result": ["therefore", "because of this", "so"],
        "at the same time": ["meanwhile", "concurrently", "together with this"],
        "very important": ["crucial", "vital", "essential"],
        "a lot of": ["many", "plenty of", "numerous"],
        "plays an important role": ["is key to", "matters greatly in", "heavily shapes"],
    },
    "concise": {
        "in order to": ["to"],
        "due to the fact that": ["because", "since"],
        "at this point in time": ["now", "currently"],
        "in the event that": ["if"],
        "a large number of": ["many"],
        "a majority of": ["most"],
        "in spite of the fact that": ["although"],
        "it is important to note that": ["notably,"],
        "on the other hand": ["however,"],
        "in addition to this": ["also,"],
        "as a result of this": ["consequently,"],
        "for the purpose of": ["for"],
        "in conclusion": ["overall,"],
        "very important": ["key", "vital"],
    },
    "casual": {
        "furthermore": ["plus", "on top of that", "also"],
        "moreover": ["besides", "also", "what's more"],
        "consequently": ["so", "because of that", "as a result"],
        "therefore": ["so", "that's why", "which means"],
        "nevertheless": ["still", "even so", "yet"],
        "approximately": ["about", "around", "roughly"],
        "utilize": ["use", "rely on"],
        "demonstrate": ["show", "prove"],
        "in conclusion": ["to wrap up", "all in all", "bottom line"],
        "on the other hand": ["then again", "at the same time"],
        "subsequently": ["after that", "later", "next"],
        "significant": ["big", "major", "noticeable"],
    },
}

# Curated POS-safe single-word synonyms per mode (Indonesian)
ID_WORD_SYNONYMS: dict[str, dict[str, list[str]]] = {
    "academic": {
        "menggunakan": ["memanfaatkan", "menerapkan", "mengaplikasikan"],
        "pakai": ["menggunakan", "memanfaatkan", "menerapkan"],
        "memakai": ["menggunakan", "memanfaatkan", "menerapkan"],
        "membantu": ["menunjang", "mendukung", "memfasilitasi"],
        "menunjukkan": ["memperlihatkan", "mengindikasikan", "menggambarkan"],
        "membuat": ["menghasilkan", "menciptakan", "membentuk"],
        "bikin": ["menghasilkan", "menciptakan", "membentuk"],
        "meningkatkan": ["mengoptimalkan", "mendorong peningkatan", "memperkuat"],
        "mengurangi": ["menekan", "meminimalkan", "menurunkan"],
        "penting": ["krusial", "esensial", "fundamental"],
        "besar": ["signifikan", "substansial", "luas"],
        "kecil": ["minim", "terbatas", "minor"],
        "banyak": ["beragam", "sejumlah besar", "berbagai"],
        "masalah": ["permasalahan", "kendala", "tantangan"],
        "solusi": ["penyelesaian", "jalan keluar", "alternatif pemecahan"],
        "cara": ["metode", "pendekatan", "mekanisme"],
        "hasil": ["temuan", "luaran", "capaian"],
        "tujuan": ["sasaran", "orientasi", "maksud"],
        "manfaat": ["keunggulan", "kontribusi", "nilai guna"],
        "dampak": ["implikasi", "konsekuensi", "pengaruh"],
        "pengaruh": ["dampak", "implikasi", "kontribusi"],
        "perkembangan": ["kemajuan", "evolusi", "pertumbuhan"],
        "perubahan": ["transformasi", "pergeseran", "dinamika"],
        "proses": ["tahapan", "mekanisme", "rangkaian"],
        "kegiatan": ["aktivitas", "pelaksanaan", "agenda"],
        "siswa": ["peserta didik", "pelajar"],
        "guru": ["pendidik", "tenaga pengajar"],
        "cepat": ["pesat", "efisien", "akseleratif"],
        "mudah": ["praktis", "efektif", "sederhana"],
        "sulit": ["kompleks", "menantang", "tidak sederhana"],
        "bagus": ["optimal", "unggul", "berkualitas"],
        "baik": ["optimal", "efektif", "memadai"],
        "baru": ["mutakhir", "inovatif", "terkini"],
        "utama": ["primer", "sentral", "pokok"],
        "jelas": ["eksplisit", "nyata", "terukur"],
        "sekarang": ["dewasa ini", "saat ini", "kini"],
        "karena": ["sebab", "dikarenakan", "lantaran"],
        "tetapi": ["namun", "akan tetapi"],
        "tapi": ["namun", "akan tetapi"],
        "sangat": ["amat", "begitu", "cukup"],
        "banget": ["sangat", "secara signifikan"],
        "bisa": ["dapat", "mampu"],
        "harus": ["wajib", "perlu", "dituntut"],
        "sering": ["kerap", "acapkali", "lazim"],
        "memahami": ["menguasai", "mendalami", "menelaah"],
        "menjelaskan": ["memaparkan", "menguraikan", "menjabarkan"],
        "menemukan": ["mengidentifikasi", "memperoleh", "menyingkap"],
        "mencari": ["menelusuri", "menggali", "mengeksplorasi"],
        "melihat": ["mengamati", "meninjau", "mencermati"],
        "memberikan": ["menghadirkan", "menghasilkan", "membawa"],
        "mendapatkan": ["memperoleh", "meraih", "mencapai"],
        "menyebabkan": ["memicu", "menimbulkan", "mengakibatkan"],
        "membutuhkan": ["memerlukan", "menuntut"],
        "terjadi": ["berlangsung", "timbul", "muncul"],
        "berbeda": ["beragam", "berlainan", "bervariasi"],
    },
    "standard": {
        "menggunakan": ["memakai", "memanfaatkan", "menerapkan"],
        "membantu": ["mendukung", "memudahkan", "menolong"],
        "menunjukkan": ["memperlihatkan", "menggambarkan", "menandakan"],
        "membuat": ["menciptakan", "menghasilkan", "menyusun"],
        "meningkatkan": ["menaikkan", "memperbaiki", "memperkuat"],
        "mengurangi": ["menurunkan", "memperkecil", "menekan"],
        "penting": ["utama", "berarti", "krusial"],
        "besar": ["luas", "kuat", "signifikan"],
        "banyak": ["beragam", "melimpah", "bermacam"],
        "masalah": ["persoalan", "kendala", "hambatan"],
        "solusi": ["jalan keluar", "jawaban", "pemecahan"],
        "cara": ["langkah", "metode", "teknik"],
        "hasil": ["capaian", "luaran", "buah"],
        "tujuan": ["target", "sasaran", "maksud"],
        "manfaat": ["kegunaan", "keuntungan", "faedah"],
        "dampak": ["efek", "akibat", "pengaruh"],
        "pengaruh": ["dampak", "efek", "peran"],
        "perkembangan": ["kemajuan", "pertumbuhan"],
        "perubahan": ["pergeseran", "pembaruan"],
        "cepat": ["kilat", "gesit", "singkat"],
        "mudah": ["praktis", "gampang", "ringan"],
        "sulit": ["rumit", "berat", "menantang"],
        "baik": ["bagus", "tepat", "optimal"],
        "baru": ["terbaru", "segar", "modern"],
        "utama": ["pokok", "inti", "primer"],
        "jelas": ["terang", "nyata", "gamblang"],
        "karena": ["sebab", "lantaran"],
        "tetapi": ["namun", "hanya saja"],
        "sering": ["kerap", "berulang kali"],
        "memahami": ["mengerti", "mengetahui", "mendalami"],
        "menjelaskan": ["menerangkan", "menguraikan", "memaparkan"],
        "menemukan": ["mendapati", "menjumpai", "mengidentifikasi"],
        "melihat": ["mengamati", "memandang", "menyaksikan"],
        "memberikan": ["menyediakan", "menghadirkan", "menyerahkan"],
        "mendapatkan": ["memperoleh", "meraih", "menerima"],
        "menyebabkan": ["memicu", "mengakibatkan", "menimbulkan"],
        "membutuhkan": ["memerlukan", "butuh"],
        "terjadi": ["berlangsung", "muncul", "timbul"],
        "berbeda": ["berlainan", "tidak sama", "beragam"],
    },
    "concise": {
        "menggunakan": ["memakai"],
        "memanfaatkan": ["memakai"],
        "mengaplikasikan": ["menerapkan"],
        "menjelaskan": ["mengurai"],
        "memaparkan": ["menjelaskan"],
        "mengakibatkan": ["memicu"],
        "menyebabkan": ["memicu"],
        "membutuhkan": ["perlu"],
        "memerlukan": ["perlu"],
        "permasalahan": ["masalah"],
        "signifikan": ["besar"],
        "komprehensif": ["lengkap"],
        "implementasi": ["penerapan"],
        "optimalisasi": ["penguatan"],
        "mendapatkan": ["meraih"],
        "memperoleh": ["meraih"],
        "menunjukkan": ["menampakkan"],
        "berkontribusi": ["berperan"],
    },
    "casual": {
        "memanfaatkan": ["memakai", "pakai"],
        "menggunakan": ["memakai", "pakai"],
        "implementasi": ["penerapan", "praktik"],
        "signifikan": ["besar", "terasa"],
        "esensial": ["penting", "utama"],
        "krusial": ["penting banget", "kunci"],
        "komprehensif": ["lengkap", "menyeluruh"],
        "optimal": ["maksimal", "terbaik"],
        "memaparkan": ["menjelaskan", "menceritakan"],
        "mengindikasikan": ["menandakan", "menunjukkan"],
        "memperoleh": ["dapat", "mendapat"],
        "kendala": ["hambatan", "masalah"],
        "namun": ["tapi", "cuma"],
        "sebab": ["karena", "soalnya"],
        "kerap": ["sering"],
        "dewasa ini": ["sekarang ini", "hari ini"],
        "peserta didik": ["siswa", "pelajar"],
    },
}

EN_WORD_SYNONYMS: dict[str, dict[str, list[str]]] = {
    "academic": {
        "use": ["utilize", "employ", "apply"],
        "used": ["utilized", "employed", "applied"],
        "using": ["utilizing", "employing", "applying"],
        "show": ["demonstrate", "illustrate", "indicate"],
        "shows": ["demonstrates", "illustrates", "indicates"],
        "showed": ["demonstrated", "illustrated", "revealed"],
        "help": ["assist", "facilitate", "support"],
        "helps": ["assists", "facilitates", "supports"],
        "make": ["produce", "generate", "establish"],
        "makes": ["produces", "generates", "renders"],
        "get": ["obtain", "acquire", "attain"],
        "big": ["substantial", "considerable", "extensive"],
        "small": ["minimal", "modest", "limited"],
        "good": ["effective", "favorable", "beneficial"],
        "bad": ["adverse", "detrimental", "unfavorable"],
        "important": ["crucial", "essential", "significant"],
        "many": ["numerous", "multiple", "various"],
        "problem": ["issue", "challenge", "obstacle"],
        "problems": ["issues", "challenges", "obstacles"],
        "change": ["alter", "modify", "transform"],
        "changes": ["shifts", "modifications", "transformations"],
        "increase": ["enhance", "elevate", "expand"],
        "reduce": ["diminish", "mitigate", "minimize"],
        "fast": ["rapid", "accelerated", "swift"],
        "hard": ["challenging", "complex", "demanding"],
        "easy": ["straightforward", "accessible", "uncomplicated"],
        "clear": ["evident", "explicit", "apparent"],
        "main": ["primary", "central", "principal"],
        "new": ["novel", "contemporary", "emerging"],
        "different": ["distinct", "diverse", "varied"],
        "result": ["outcome", "finding", "consequence"],
        "results": ["outcomes", "findings", "consequences"],
        "need": ["require", "necessitate"],
        "needs": ["requires", "necessitates"],
        "study": ["research", "investigation", "analysis"],
        "way": ["method", "approach", "strategy"],
        "often": ["frequently", "commonly", "regularly"],
        "because": ["since", "as", "given that"],
        "but": ["however", "yet", "whereas"],
        "also": ["additionally", "likewise", "furthermore"],
    },
    "standard": {
        "use": ["apply", "rely on", "employ"],
        "using": ["applying", "relying on", "working with"],
        "show": ["reveal", "display", "highlight"],
        "shows": ["reveals", "displays", "highlights"],
        "help": ["support", "aid", "assist"],
        "helps": ["supports", "aids", "assists"],
        "make": ["create", "build", "produce"],
        "important": ["vital", "essential", "key"],
        "big": ["large", "major", "considerable"],
        "small": ["minor", "compact", "modest"],
        "good": ["strong", "positive", "solid"],
        "bad": ["poor", "negative", "harmful"],
        "many": ["several", "numerous", "various"],
        "problem": ["challenge", "difficulty", "issue"],
        "problems": ["challenges", "difficulties", "issues"],
        "change": ["shift", "adjust", "modify"],
        "increase": ["boost", "raise", "grow"],
        "reduce": ["lower", "cut", "decrease"],
        "fast": ["quick", "rapid", "speedy"],
        "easy": ["simple", "effortless", "straightforward"],
        "hard": ["tough", "difficult", "tricky"],
        "clear": ["obvious", "plain", "distinct"],
        "main": ["key", "chief", "core"],
        "new": ["fresh", "recent", "modern"],
        "different": ["varied", "distinct", "diverse"],
        "result": ["outcome", "effect", "product"],
        "results": ["outcomes", "effects", "findings"],
        "way": ["approach", "method", "path"],
        "often": ["frequently", "regularly", "commonly"],
        "because": ["since", "as"],
        "also": ["too", "as well", "likewise"],
    },
    "concise": {
        "utilize": ["use"],
        "utilized": ["used"],
        "utilizing": ["using"],
        "demonstrate": ["show"],
        "demonstrates": ["shows"],
        "facilitate": ["help"],
        "approximately": ["about"],
        "subsequently": ["then"],
        "numerous": ["many"],
        "substantial": ["large"],
        "sufficient": ["enough"],
        "commence": ["start"],
        "terminate": ["end"],
        "endeavor": ["try"],
        "furthermore": ["also"],
        "consequently": ["so"],
    },
    "casual": {
        "utilize": ["use"],
        "demonstrate": ["show"],
        "demonstrates": ["shows"],
        "assist": ["help"],
        "obtain": ["get"],
        "require": ["need"],
        "requires": ["needs"],
        "numerous": ["lots of", "many"],
        "substantial": ["big", "huge"],
        "essential": ["must-have", "key"],
        "significant": ["major", "big"],
        "challenging": ["tough", "tricky"],
        "straightforward": ["easy", "simple"],
        "individuals": ["people"],
        "commence": ["start"],
        "however": ["but", "though"],
        "therefore": ["so"],
    },
}

# ==================== AI DETECTOR SIGNALS ====================

# (phrase_regex_or_literal, weight_points, display_label)
ID_AI_PHRASES: list[tuple[str, float, str]] = [
    ("tidak dapat dipungkiri", 18.0, "tidak dapat dipungkiri"),
    ("tak dapat dipungkiri", 18.0, "tak dapat dipungkiri"),
    ("dalam era digital saat ini", 20.0, "dalam era digital saat ini"),
    ("di era digital saat ini", 20.0, "di era digital saat ini"),
    ("dalam era modern saat ini", 18.0, "dalam era modern saat ini"),
    ("di tengah pesatnya perkembangan", 18.0, "di tengah pesatnya perkembangan"),
    ("penting untuk dicatat bahwa", 18.0, "penting untuk dicatat bahwa"),
    ("penting untuk diingat bahwa", 16.0, "penting untuk diingat bahwa"),
    ("perlu dicatat bahwa", 14.0, "perlu dicatat bahwa"),
    ("secara keseluruhan,", 13.0, "secara keseluruhan,"),
    ("secara keseluruhan ", 11.0, "secara keseluruhan"),
    ("memiliki peran yang sangat penting", 16.0, "memiliki peran yang sangat penting"),
    ("memainkan peran penting", 15.0, "memainkan peran penting"),
    ("memainkan peran krusial", 17.0, "memainkan peran krusial"),
    ("memberikan dampak yang signifikan", 15.0, "memberikan dampak yang signifikan"),
    ("dampak yang signifikan", 11.0, "dampak yang signifikan"),
    ("secara komprehensif", 14.0, "secara komprehensif"),
    ("pendekatan yang holistik", 17.0, "pendekatan yang holistik"),
    ("berbagai aspek kehidupan", 14.0, "berbagai aspek kehidupan"),
    ("tantangan dan peluang", 15.0, "tantangan dan peluang"),
    ("peluang dan tantangan", 15.0, "peluang dan tantangan"),
    ("langkah strategis", 11.0, "langkah strategis"),
    ("secara optimal", 10.0, "secara optimal"),
    ("secara efektif dan efisien", 14.0, "secara efektif dan efisien"),
    ("oleh karena itu, penting bagi", 16.0, "oleh karena itu, penting bagi"),
    ("dengan demikian, dapat disimpulkan", 15.0, "dengan demikian, dapat disimpulkan"),
    ("sebagai penutup,", 14.0, "sebagai penutup,"),
    ("kesimpulannya,", 13.0, "kesimpulannya,"),
    ("pada akhirnya,", 10.0, "pada akhirnya,"),
    ("dalam konteks ini,", 12.0, "dalam konteks ini,"),
    ("di satu sisi,", 10.0, "di satu sisi,"),
    ("di sisi lain,", 9.0, "di sisi lain,"),
    ("tidak hanya itu,", 11.0, "tidak hanya itu,"),
    ("lebih lanjut,", 10.0, "lebih lanjut,"),
    ("namun demikian,", 10.0, "namun demikian,"),
    ("transformasi digital", 9.0, "transformasi digital"),
    ("memungkinkan kita untuk", 10.0, "memungkinkan kita untuk"),
    ("menavigasi kompleksitas", 20.0, "menavigasi kompleksitas"),
    ("menjadi kunci utama", 10.0, "menjadi kunci utama"),
    ("berperan krusial", 12.0, "berperan krusial"),
    ("secara berkelanjutan", 10.0, "secara berkelanjutan"),
    ("ekosistem digital", 10.0, "ekosistem digital"),
    ("sinergi antara", 11.0, "sinergi antara"),
    ("menghadirkan berbagai", 9.0, "menghadirkan berbagai"),
    ("menjadi bukti nyata", 12.0, "menjadi bukti nyata"),
]

EN_AI_PHRASES: list[tuple[str, float, str]] = [
    ("delve into", 22.0, "delve into"),
    ("delving into", 22.0, "delving into"),
    ("tapestry of", 22.0, "tapestry of"),
    ("a testament to", 20.0, "a testament to"),
    ("in today's fast-paced", 22.0, "in today's fast-paced"),
    ("in today's digital age", 20.0, "in today's digital age"),
    ("in an ever-evolving", 20.0, "in an ever-evolving"),
    ("ever-evolving landscape", 22.0, "ever-evolving landscape"),
    ("it is important to note that", 18.0, "it is important to note that"),
    ("it is worth noting that", 17.0, "it is worth noting that"),
    ("it's important to note", 16.0, "it's important to note"),
    ("navigate the complexities", 22.0, "navigate the complexities"),
    ("plays a pivotal role", 20.0, "plays a pivotal role"),
    ("pivotal role", 15.0, "pivotal role"),
    ("foster a sense of", 18.0, "foster a sense of"),
    ("underscore the importance", 18.0, "underscore the importance"),
    ("multifaceted", 15.0, "multifaceted"),
    ("paramount importance", 18.0, "paramount importance"),
    ("comprehensive overview", 16.0, "comprehensive overview"),
    ("holistic approach", 16.0, "holistic approach"),
    ("in the realm of", 18.0, "in the realm of"),
    ("landscape of", 12.0, "landscape of"),
    ("in conclusion,", 14.0, "in conclusion,"),
    ("to summarize,", 13.0, "to summarize,"),
    ("furthermore,", 11.0, "furthermore,"),
    ("moreover,", 11.0, "moreover,"),
    ("additionally,", 10.0, "additionally,"),
    ("consequently,", 10.0, "consequently,"),
    ("on the other hand,", 9.0, "on the other hand,"),
    ("not only", 7.0, "not only ..."),
    ("seamless integration", 15.0, "seamless integration"),
    ("cutting-edge", 12.0, "cutting-edge"),
    ("game-changer", 14.0, "game-changer"),
    ("nuanced understanding", 16.0, "nuanced understanding"),
    ("leveraging", 10.0, "leveraging"),
    ("ultimately,", 9.0, "ultimately,"),
    ("serves as a reminder", 15.0, "serves as a reminder"),
    ("pave the way for", 15.0, "pave the way for"),
    ("shed light on", 12.0, "shed light on"),
    ("robust framework", 14.0, "robust framework"),
]

TRANSITION_STARTERS_RE = re.compile(
    r"^(?:selain itu|oleh karena itu|di sisi lain|dengan demikian|lebih lanjut|namun demikian|"
    r"kesimpulannya|pada akhirnya|sebagai penutup|tidak hanya itu|pertama|kedua|ketiga|keempat|"
    r"selanjutnya|sebagai tambahan|di satu sisi|secara keseluruhan|"
    r"furthermore|moreover|additionally|however|nevertheless|consequently|therefore|"
    r"in addition|in conclusion|to summarize|on the other hand|firstly|secondly|thirdly|"
    r"ultimately|overall|notably|importantly)\b",
    re.IGNORECASE,
)

ID_HUMAN_MARKERS_RE = re.compile(
    r"\b(?:aku|ak|menurutku|menurut saya pribadi|jujur|jujurly|nggak|enggak|gak|ga|gk|banget|bgt|"
    r"kayak|kyk|kek|kayaknya|soalnya|padahal|ternyata|sebenernya|sebenarnya sih|waktu itu|kemarin|"
    r"kemaren|tadi|gue|gw|gua|nih|sih|dong|deh|kan|kok|yaudah|emang|emg|bikin|pake|mager|gabut|"
    r"kepo|baper|santuy|gercep|satset|ribet|gokil|mantul|nugas|ngampus|dosbing|matkul|kating|maba|"
    r"keteteran|kepepet|gpp|gapapa|yaudah|wkwk|pengalaman saya|rasa-rasanya|pas lagi|kalo|klo|gtu|"
    r"gitu|gini|doang|mulu|capek|males|susah|gampang|nyoba|benerin|dengerin|ngomong)\b",
    re.IGNORECASE,
)

EN_HUMAN_MARKERS_RE = re.compile(
    r"\b(?:honestly|personally|i think|i feel|in my experience|i noticed|i remember|last week|"
    r"yesterday|kinda|sorta|gonna|wanna|gotta|dunno|tbh|imo|btw|idk|ngl|lowkey|highkey|legit|"
    r"pretty much|weirdly|actually,|don't|can't|won't|didn't|isn't|aren't|wasn't|weren't|"
    r"i'm|i've|we're|they're|that's|it's|you'll|awesome|super|totally|cram|chill|vibe|stuff)\b",
    re.IGNORECASE,
)

MARKDOWN_AI_LIST_RE = re.compile(r"(?:^|\n)\s*(?:[-*]|\d+\.)\s+\*\*[^*\n]{2,60}\*\*\s*[:—-]")

# Merge expanded everyday & slang banks cleanly into stopwords and paraphraser dictionaries
ID_STOPWORDS = ID_STOPWORDS | SLANG_STOPWORDS_ID
EN_STOPWORDS = EN_STOPWORDS | SLANG_STOPWORDS_EN

for _k, _v in ID_SLANG_PHRASES_TO_FORMAL.items():
    ID_PHRASE_MAP["academic"].setdefault(_k, _v)
    ID_PHRASE_MAP["standard"].setdefault(_k, _v)
    ID_PHRASE_MAP["concise"].setdefault(_k, _v[:1])

for _k, _v in ID_FORMAL_TO_CASUAL.items():
    ID_PHRASE_MAP["casual"].setdefault(_k, _v)

for _k, _v in ID_SLANG_TO_STANDARD.items():
    ID_WORD_SYNONYMS["academic"].setdefault(_k, _v)
    ID_WORD_SYNONYMS["standard"].setdefault(_k, _v)
    ID_WORD_SYNONYMS["concise"].setdefault(_k, _v[:1])

for _k, _v in EN_SLANG_PHRASES_TO_FORMAL.items():
    EN_PHRASE_MAP["academic"].setdefault(_k, _v)
    EN_PHRASE_MAP["standard"].setdefault(_k, _v)

for _k, _v in EN_SLANG_TO_STANDARD.items():
    EN_WORD_SYNONYMS["academic"].setdefault(_k, _v)
    EN_WORD_SYNONYMS["standard"].setdefault(_k, _v)


# ==================== CORE TEXT UTILITIES ====================


def detect_language(text: str) -> str:
    """Detect whether text is primarily Indonesian ('id'), English ('en'), or Arabic ('ar')."""
    return str(detect_language_info(text)["code"])


def split_sentences(text: str) -> list[str]:
    """Split text into clean sentences while protecting abbreviations, decimals, and bullets."""
    cleaned = text.replace("\r\n", "\n").replace("\r", "\n").strip()
    if not cleaned:
        return []

    sentences: list[str] = []
    paragraphs = [p.strip() for p in re.split(r"\n+", cleaned) if p.strip()]

    for para in paragraphs:
        # Strip leading markdown bullet marker for clean sentence analysis
        line = re.sub(r"^\s*(?:[-*•]+|\d+[.)])\s+", "", para).strip()
        if not line:
            continue

        # Walk candidate punctuation boundaries
        buf: list[str] = []
        i = 0
        n = len(line)
        while i < n:
            ch = line[i]
            buf.append(ch)
            if ch in ".!?؟۔":
                # Keep consecutive punctuation like "..." or "?!"
                while i + 1 < n and line[i + 1] in ".!?؟۔\"'”’)]":
                    i += 1
                    buf.append(line[i])
                candidate = "".join(buf).strip()
                next_is_space_or_end = (i + 1 >= n) or line[i + 1].isspace()
                is_decimal = (
                    ch == "."
                    and i > 0
                    and i + 1 < n
                    and line[i - 1].isdigit()
                    and line[i + 1].isdigit()
                )
                is_abbrev = bool(_ABBREV_PATTERN.search(candidate))
                if next_is_space_or_end and not is_decimal and not is_abbrev and len(candidate) >= 3:
                    sentences.append(candidate)
                    buf = []
            i += 1

        tail = "".join(buf).strip()
        if tail:
            sentences.append(tail)

    return sentences


def _tokenize_content(text: str, lang: str) -> list[str]:
    stop = AR_STOPWORDS if lang == "ar" else (EN_STOPWORDS if lang == "en" else ID_STOPWORDS)
    raw = re.findall(r"[A-Za-z\u0600-\u06FF]{2,}", text.lower())
    return [w for w in raw if w not in stop and len(w) >= 3]


def _word_count(text: str) -> int:
    return len(re.findall(r"[A-Za-z0-9\u0600-\u06FF]+(?:['’-][A-Za-z0-9\u0600-\u06FF]+)*", text))


def _extract_keywords(text: str, lang: str, top_n: int = 8) -> list[str]:
    """Extract informative domain keywords & two-word keyphrases using TF + bigrams."""
    tokens = _tokenize_content(text, lang)
    if not tokens:
        return []
    uni_counts = Counter(tokens)
    bi_counts: Counter[str] = Counter()
    for a, b in zip(tokens, tokens[1:]):
        if a != b and len(a) >= 4 and len(b) >= 4:
            bi_counts[f"{a} {b}"] += 1

    scored: dict[str, float] = {}
    for phrase, cnt in bi_counts.items():
        if cnt >= 2:
            scored[phrase] = cnt * 2.4
    for word, cnt in uni_counts.items():
        if len(word) >= 4:
            scored[word] = float(cnt) * (1.15 if len(word) >= 7 else 1.0)

    ranked = sorted(scored.items(), key=lambda kv: (-kv[1], -len(kv[0]), kv[0]))
    selected: list[str] = []
    for term, _ in ranked:
        if any(term in existing or existing in term for existing in selected):
            continue
        selected.append(term)
        if len(selected) >= top_n:
            break
    return selected


# ==================== 1. TEXT SUMMARIZER ====================


def summarize_text(
    text: str,
    length: str = "medium",
    style: str = "bullets",
    language: str = "auto",
    use_gemini: bool = False,
    gemini_api_key: str | None = None,
    gemini_tier: str = "fast",
) -> dict[str, Any]:
    """Summarize text using Gemini AI (when enabled) or built-in TextRank + TF-IDF + MMR engine."""
    raw = (text or "").strip()
    if len(raw) > MAX_INPUT_CHARS:
        raise ValueError("Teks terlalu panjang (maksimal 200.000 karakter).")

    orig_words = _word_count(raw)
    if orig_words < 10:
        raise ValueError("Masukkan minimal 10 kata agar teks dapat diringkas dengan baik.")

    lang_info = detect_language_info(raw)
    lang = str(lang_info["code"]) if language == "auto" else language
    if lang not in {"id", "en", "ar"}:
        lang = str(lang_info["code"])
    lang_label_display = str(lang_info["label"]) if language == "auto" else {"id": "Indonesia", "en": "English", "ar": "Bahasa Arab"}[lang]

    length_mode = length if length in {"short", "medium", "detailed"} else "medium"
    style_mode = style if style in {"bullets", "paragraph", "key_takeaways", "study_qa"} else "bullets"

    sentences = split_sentences(raw)
    if not sentences:
        raise ValueError("Tidak ada kalimat yang dapat diproses.")

    keywords = _extract_keywords(raw, lang, top_n=8)
    ratio_map = {"short": 0.24, "medium": 0.38, "detailed": 0.56}
    min_map = {"short": 1, "medium": 2, "detailed": 3}
    max_map = {"short": 5, "medium": 8, "detailed": 12}

    # Optional Gemini AI abstractive path
    api_key = resolve_gemini_key(gemini_api_key) if use_gemini else None
    if api_key:
        lang_label = {"id": "Bahasa Indonesia", "en": "English", "ar": "Bahasa Arab"}[lang]
        len_desc = {
            "short": "sangat ringkas (2–4 poin inti)",
            "medium": "seimbang dan padat (4–6 poin inti)",
            "detailed": "lengkap dan terstruktur (6–9 poin penting)",
        }[length_mode]
        style_desc = {
            "bullets": "daftar poin bullet (diawali tanda •)",
            "paragraph": "1–2 paragraf ringkas yang mengalir natural tanpa bullet",
            "key_takeaways": "1 kalimat 'Inti Utama:' diikuti daftar poin bernomor 1, 2, 3",
            "study_qa": "ringkasan poin kunci diikuti 3–4 pertanyaan & jawaban singkat (Q&A) untuk persiapan ujian",
        }[style_mode]
        prompt = (
            f"Deteksi otomatis bahasa asli teks (termasuk bahasa sehari-hari, slang/gaul, singkatan chat, "
            f"istilah kuliah, maupun campuran Indonesia/Inggris/Arab) lalu ringkas dalam {lang_label} yang jelas dan rapi "
            f"tanpa menambah fakta baru. Panjang ringkasan: {len_desc}. Format output: {style_desc}. "
            f"Langsung berikan hasil ringkasannya saja tanpa kalimat pembuka/penutup.\n\n"
            f"TEKS:\n{raw[:36000]}"
        )
        ai_summary, model_used = gemini_generate_text(prompt, tier=gemini_tier, api_key=api_key)
        if ai_summary:
            sum_words = _word_count(ai_summary)
            sum_sents = split_sentences(ai_summary)
            bullets = [
                re.sub(r"^\s*(?:[-*•]+|\d+[.)])\s*", "", ln).strip()
                for ln in ai_summary.splitlines()
                if ln.strip()
            ]
            reduction = round(max(0.0, (1.0 - sum_words / max(orig_words, 1)) * 100.0), 1)
            return {
                "summary": ai_summary,
                "bullets": bullets,
                "keywords": keywords,
                "language": lang,
                "language_label": lang_label_display,
                "style": style_mode,
                "length": length_mode,
                "engine": "gemini",
                "model": model_used,
                "stats": {
                    "original_words": orig_words,
                    "summary_words": sum_words,
                    "original_sentences": len(sentences),
                    "summary_sentences": len(sum_sents),
                    "reduction_percent": reduction,
                    "read_time_before_sec": max(5, round(orig_words / 3.3)),
                    "read_time_after_sec": max(3, round(sum_words / 3.3)),
                },
            }

    # ---- Built-in Extractive TextRank + TF-IDF + MMR Engine ----
    n = len(sentences)
    if n == 1:
        selected_indices = [0]
    else:
        target_k = max(min_map[length_mode], min(max_map[length_mode], round(n * ratio_map[length_mode])))
        target_k = min(target_k, max(1, n - 1) if n >= 3 else n)

        sent_tokens = [_tokenize_content(s, lang) for s in sentences]
        doc_freq: Counter[str] = Counter()
        for toks in sent_tokens:
            for tok in set(toks):
                doc_freq[tok] += 1

        # Build TF-IDF vectors per sentence
        vectors: list[dict[str, float]] = []
        norms: list[float] = []
        for toks in sent_tokens:
            tf = Counter(toks)
            vec: dict[str, float] = {}
            for tok, cnt in tf.items():
                idf = math.log((n + 1.0) / (doc_freq[tok] + 1.0)) + 1.0
                vec[tok] = (1.0 + math.log(cnt)) * idf
            norm = math.sqrt(sum(v * v for v in vec.values())) or 1.0
            vectors.append(vec)
            norms.append(norm)

        def _cos(i: int, j: int) -> float:
            vi, vj = vectors[i], vectors[j]
            if not vi or not vj:
                return 0.0
            if len(vi) > len(vj):
                vi, vj = vj, vi
            dot = sum(val * vj[k] for k, val in vi.items() if k in vj)
            return dot / (norms[i] * norms[j])

        # Pairwise similarity matrix + TextRank (PageRank over sentence graph)
        sim = [[0.0] * n for _ in range(n)]
        out_sum = [0.0] * n
        for i in range(n):
            for j in range(i + 1, n):
                w = _cos(i, j)
                if w > 0.04:
                    sim[i][j] = w
                    sim[j][i] = w
                    out_sum[i] += w
                    out_sum[j] += w

        tr = [1.0 / n] * n
        damping = 0.85
        for _ in range(20):
            new_tr = [0.0] * n
            for i in range(n):
                acc = 0.0
                for j in range(n):
                    if i != j and sim[j][i] > 0 and out_sum[j] > 0:
                        acc += (sim[j][i] / out_sum[j]) * tr[j]
                new_tr[i] = (1.0 - damping) / n + damping * acc
            tr = new_tr

        # Normalize TextRank & TF-IDF salience
        max_tr = max(tr) or 1.0
        salience: list[float] = []
        for i, s in enumerate(sentences):
            wc = _word_count(s)
            tfidf_sum = sum(vectors[i].values())
            # Sweet spot length penalty: tiny fragments (<5w) and huge run-ons (>55w) damped gently
            len_factor = 0.55 if wc < 5 else (0.88 if wc > 55 else 1.0)
            salience.append((tfidf_sum / math.sqrt(max(wc, 4))) * len_factor)
        max_sal = max(salience) or 1.0

        base_scores: list[float] = []
        for i, s in enumerate(sentences):
            tr_norm = tr[i] / max_tr
            sal_norm = salience[i] / max_sal
            # Opening thesis & closing conclusion carry extra summary value
            if i == 0:
                pos_bonus = 1.0
            elif i == n - 1:
                pos_bonus = 0.75
            elif i < max(2, int(n * 0.2)):
                pos_bonus = 0.45
            else:
                pos_bonus = 0.15

            s_low = s.lower()
            cue_bonus = 1.0 if any(cue in s_low for cue in SUMMARY_CUE_PHRASES) else 0.0
            if re.search(r"\b\d+(?:[.,]\d+)?%|\b(?:19|20)\d{2}\b", s):
                cue_bonus = min(1.0, cue_bonus + 0.35)

            score = 0.44 * tr_norm + 0.34 * sal_norm + 0.13 * pos_bonus + 0.09 * cue_bonus
            base_scores.append(score)

        # Maximal Marginal Relevance (MMR) selection to avoid redundant sentences
        selected_indices = []
        candidates = set(range(n))
        mmr_lambda = 0.74
        while len(selected_indices) < target_k and candidates:
            best_idx = -1
            best_val = -1e9
            for idx in candidates:
                redundancy = max((sim[idx][sel] for sel in selected_indices), default=0.0)
                mmr_score = mmr_lambda * base_scores[idx] - (1.0 - mmr_lambda) * redundancy
                if mmr_score > best_val:
                    best_val = mmr_score
                    best_idx = idx
            if best_idx < 0:
                break
            selected_indices.append(best_idx)
            candidates.remove(best_idx)

        selected_indices.sort()

    picked = [sentences[i] for i in selected_indices]
    if style_mode == "paragraph":
        summary_out = " ".join(picked)
    elif style_mode == "key_takeaways":
        lead = picked[0]
        header = "Inti Utama" if lang != "en" else "Main Takeaway"
        if len(picked) > 1:
            rest = "\n".join(f"{idx}. {s}" for idx, s in enumerate(picked[1:], start=1))
            summary_out = f"{header}: {lead}\n\n{rest}"
        else:
            summary_out = f"{header}: {lead}"
    else:
        summary_out = "\n".join(f"• {s}" for s in picked)

    sum_words = _word_count(summary_out)
    reduction = round(max(0.0, (1.0 - sum_words / max(orig_words, 1)) * 100.0), 1)
    return {
        "summary": summary_out,
        "bullets": picked,
        "keywords": keywords,
        "language": lang,
        "language_label": lang_label_display,
        "style": style_mode,
        "length": length_mode,
        "engine": "builtin",
        "model": "builtin-textrank",
        "stats": {
            "original_words": orig_words,
            "summary_words": sum_words,
            "original_sentences": n,
            "summary_sentences": len(picked),
            "reduction_percent": reduction,
            "read_time_before_sec": max(5, round(orig_words / 3.3)),
            "read_time_after_sec": max(3, round(sum_words / 3.3)),
        },
    }


# ==================== 2. TEXT PARAPHRASER ====================


def _match_case(original: str, replacement: str) -> str:
    if not original or not replacement:
        return replacement
    if original.isupper() and len(original) > 1:
        return replacement.upper()
    if original[0].isupper():
        return replacement[0].upper() + replacement[1:]
    return replacement


def _mask_protected_spans(text: str) -> tuple[str, list[str]]:
    """Temporarily protect direct quotes, academic citations, URLs, and emails from modification."""
    masks: list[str] = []

    def _repl(match: re.Match[str]) -> str:
        idx = len(masks)
        masks.append(match.group(0))
        return f"__MTLOCK{idx}__"

    protected = re.sub(
        r"https?://\S+|www\.\S+|[\w.+-]+@[\w-]+\.[\w.-]+|"
        r"\"[^\"\n]{2,220}\"|“[^”\n]{2,220}”|"
        r"\([A-Z][A-Za-z.\s&,-]{1,40},?\s*(?:19|20)\d{2}[a-z]?(?::\s*\d+(?:-\d+)?)?\)|"
        r"\[\d+(?:[,\s-]+\d+)*\]",
        _repl,
        text,
    )
    return protected, masks


def _restore_protected_spans(text: str, masks: list[str]) -> str:
    for idx, original in enumerate(masks):
        text = text.replace(f"__MTLOCK{idx}__", original)
    return text


def _reorder_clause(sentence: str, lang: str, variation: int) -> str:
    """Safely reorder single-comma adverbial clauses (Karena/Meskipun/Because/Although) for structural freshness."""
    # Only rewrite clean single-comma declarative sentences ending in '.'
    if not sentence.endswith(".") or sentence.count(",") != 1 or "__MTLOCK" in sentence:
        return sentence

    body = sentence[:-1].strip()
    if lang == "id":
        patterns = [
            (r"^Karena\s+([^,]{8,140}),\s+(.{10,160})$", ["{b} karena {a}.", "{b}, sebab {a}."]),
            (r"^Meskipun\s+([^,]{8,140}),\s+(.{10,160})$", ["{b}, walaupun {a}.", "Kendati {a}, {b}."]),
            (r"^Walaupun\s+([^,]{8,140}),\s+(.{10,160})$", ["{b}, meskipun {a}.", "Kendati {a}, {b}."]),
            (r"^Apabila\s+([^,]{8,140}),\s+maka\s+(.{10,160})$", ["Jika {a}, {b}.", "{b} apabila {a}."]),
            (r"^Jika\s+([^,]{8,140}),\s+maka\s+(.{10,160})$", ["Apabila {a}, {b}.", "{b} jika {a}."]),
        ]
    else:
        patterns = [
            (r"^Because\s+([^,]{8,140}),\s+(.{10,160})$", ["{b} since {a}.", "{b} because {a}."]),
            (r"^Although\s+([^,]{8,140}),\s+(.{10,160})$", ["{b}, even though {a}.", "Even though {a}, {b}."]),
            (r"^While\s+([^,]{8,140}),\s+(.{10,160})$", ["{b}, whereas {a}."]),
            (r"^If\s+([^,]{8,140}),\s+then\s+(.{10,160})$", ["When {a}, {b}.", "{b} if {a}."]),
        ]

    for pat, templates in patterns:
        m = re.match(pat, body)
        if m:
            a_part = m.group(1).strip()
            b_part = m.group(2).strip()
            if not a_part or not b_part:
                continue
            tpl = templates[variation % len(templates)]
            # Adjust casing safely
            if tpl.startswith("{b}"):
                b_cap = b_part[0].upper() + b_part[1:]
                a_low = a_part[0].lower() + a_part[1:] if not a_part[:2].isupper() else a_part
                return tpl.format(a=a_low, b=b_cap)
            return tpl.format(a=a_part, b=b_part)
    return sentence


def _paraphrase_paragraph_builtin(
    paragraph: str,
    lang: str,
    mode: str,
    strength: str,
    variation: int,
) -> str:
    protected, masks = _mask_protected_spans(paragraph)
    phrase_table = (EN_PHRASE_MAP if lang == "en" else ID_PHRASE_MAP).get(mode, {})
    word_table = (EN_WORD_SYNONYMS if lang == "en" else ID_WORD_SYNONYMS).get(mode, {})

    # 1. Clause reordering on medium/strong modes
    if strength in {"medium", "strong"}:
        sents = split_sentences(protected)
        if sents:
            reordered = [
                _reorder_clause(s, lang, variation + idx) if (idx + variation) % 2 == 0 or strength == "strong" else s
                for idx, s in enumerate(sents)
            ]
            protected = " ".join(reordered)

    # 2. Multi-word phrase replacement (longest phrases first)
    ordered_phrases = sorted(phrase_table.items(), key=lambda kv: -len(kv[0]))
    phrase_hits = 0
    for src_phrase, options in ordered_phrases:
        if not options:
            continue
        pat = re.compile(rf"(?<!\w){re.escape(src_phrase)}(?!\w)", re.IGNORECASE)

        def _phrase_sub(m: re.Match[str], opts: list[str] = options) -> str:
            nonlocal phrase_hits
            chosen = opts[(variation + phrase_hits) % len(opts)]
            phrase_hits += 1
            return _match_case(m.group(0), chosen)

        protected = pat.sub(_phrase_sub, protected)

    # 3. Clean Indonesian pleonasms on concise/academic modes
    if lang == "id" and mode in {"concise", "academic"}:
        protected = re.sub(r"\bsangat\s+([a-z]+)\s+sekali\b", r"sangat \1", protected, flags=re.IGNORECASE)
        protected = re.sub(r"\bpara\s+([a-z]+)-\1\b", r"para \1", protected, flags=re.IGNORECASE)

    # 4. Curated single-word synonym substitution respecting intensity & skipping mid-sentence Proper Nouns
    rate_threshold = {"light": 40, "medium": 72, "strong": 95}.get(strength, 72)
    word_idx = 0
    tokens = re.split(r"(\W+)", protected)
    out_tokens: list[str] = []
    prev_was_sentence_end = True

    for tok in tokens:
        if not tok or not tok.isalpha() or tok.startswith("__MTLOCK"):
            out_tokens.append(tok)
            if any(ch in tok for ch in ".!?؟\n"):
                prev_was_sentence_end = True
            elif tok.strip():
                prev_was_sentence_end = False
            continue

        lower = tok.lower()
        # Skip likely Proper Nouns (capitalized mid-sentence)
        is_proper_noun = tok[0].isupper() and not prev_was_sentence_end
        if not is_proper_noun and lower in word_table:
            # Deterministic hash bucket so light/medium/strong are predictable & variation rotates choices
            bucket = ((word_idx * 37 + len(tok) * 13 + variation * 19) % 100)
            if bucket < rate_threshold:
                opts = word_table[lower]
                chosen = opts[(variation + word_idx) % len(opts)]
                tok = _match_case(tok, chosen)
            word_idx += 1

        out_tokens.append(tok)
        prev_was_sentence_end = False

    rebuilt = "".join(out_tokens)
    rebuilt = re.sub(r"[ \t]{2,}", " ", rebuilt)
    rebuilt = re.sub(r"\s+([,.;:!?])", r"\1", rebuilt)
    return _restore_protected_spans(rebuilt, masks).strip()


def _build_word_diff(original: str, rewritten: str) -> tuple[list[dict[str, Any]], float]:
    """Build word-level diff spans and compute percentage of changed words."""
    orig_tokens = re.findall(r"\S+|\s+", original)
    new_tokens = re.findall(r"\S+|\s+", rewritten)
    orig_words = [t for t in orig_tokens if not t.isspace()]
    new_words = [t for t in new_tokens if not t.isspace()]

    matcher = difflib.SequenceMatcher(
        None,
        [w.lower() for w in orig_words],
        [w.lower() for w in new_words],
    )
    changed_mask = [True] * len(new_words)
    equal_count = 0
    for tag, _i1, _i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            for j in range(j1, j2):
                changed_mask[j] = False
            equal_count += j2 - j1

    segments: list[dict[str, Any]] = []
    w_cursor = 0
    for tok in new_tokens:
        if tok.isspace():
            if segments:
                segments[-1]["text"] += tok
            else:
                segments.append({"text": tok, "changed": False})
        else:
            is_changed = changed_mask[w_cursor] if w_cursor < len(changed_mask) else False
            w_cursor += 1
            if segments and segments[-1]["changed"] == is_changed:
                segments[-1]["text"] += tok
            else:
                segments.append({"text": tok, "changed": is_changed})

    total_ref = max(len(new_words), len(orig_words), 1)
    change_pct = round(max(0.0, min(100.0, (1.0 - equal_count / total_ref) * 100.0)), 1)
    return segments, change_pct


def paraphrase_text(
    text: str,
    mode: str = "academic",
    strength: str = "medium",
    language: str = "auto",
    variation: int = 0,
    use_gemini: bool = False,
    gemini_api_key: str | None = None,
    gemini_tier: str = "fast",
) -> dict[str, Any]:
    """Paraphrase Indonesian or English text with Gemini AI (when enabled) or built-in engine."""
    raw = (text or "").strip()
    if len(raw) > MAX_INPUT_CHARS:
        raise ValueError("Teks terlalu panjang (maksimal 200.000 karakter).")

    orig_words = _word_count(raw)
    if orig_words < 4:
        raise ValueError("Masukkan minimal 4 kata agar teks dapat diparafrase.")

    lang_info = detect_language_info(raw)
    lang = str(lang_info["code"]) if language == "auto" else language
    if lang not in {"id", "en", "ar"}:
        lang = str(lang_info["code"])
    lang_label_display = str(lang_info["label"]) if language == "auto" else {"id": "Indonesia", "en": "English", "ar": "Bahasa Arab"}[lang]

    mode_key = mode if mode in {"academic", "standard", "concise", "casual"} else "academic"
    strength_key = strength if strength in {"light", "medium", "strong"} else "medium"
    var_seed = max(0, int(variation))

    api_key = resolve_gemini_key(gemini_api_key) if use_gemini else None
    if api_key:
        lang_label = {"id": "Bahasa Indonesia", "en": "English", "ar": "Bahasa Arab"}[lang]
        mode_desc = {
            "academic": "akademik formal (baku, objektif, rapi, ubah bahasa gaul/slang/singkatan menjadi bahasa ilmiah yang cocok untuk skripsi/jurnal)",
            "standard": "standar yang natural, mengalir alami seperti tulisan manusia tanpa frasa klise AI",
            "concise": "ringkas, padat, langsung ke inti tanpa kata bertele-tele",
            "casual": "santai, bahasa sehari-hari yang luwes, akrab, dan mudah dipahami untuk presentasi atau catatan belajar",
        }[mode_key]
        prompt = (
            f"Pahami konteks teks asli (termasuk bahasa sehari-hari, slang/gaul, singkatan chat, atau bahasa campuran) "
            f"lalu parafrase dalam {lang_label} dengan gaya {mode_desc} "
            f"(tingkat perubahan: {strength_key}, variasi ke-{var_seed + 1}). "
            f"Pertahankan 100% makna asli, angka, kutipan langsung (\"...\"), dan sitasi seperti (Nama, Tahun). "
            f"Hindari frasa klise AI seperti 'tidak dapat dipungkiri' atau 'dalam era digital saat ini'. "
            f"Langsung tulis hasil parafrasenya saja tanpa penjelasan pembuka/penutup.\n\n"
            f"TEKS ASLI:\n{raw[:32000]}"
        )
        ai_out, model_used = gemini_generate_text(prompt, tier=gemini_tier, api_key=api_key)
        if ai_out:
            diff_segments, change_pct = _build_word_diff(raw, ai_out)
            return {
                "paraphrased": ai_out,
                "diff_segments": diff_segments,
                "language": lang,
                "language_label": lang_label_display,
                "mode": mode_key,
                "strength": strength_key,
                "variation": var_seed,
                "engine": "gemini",
                "model": model_used,
                "stats": {
                    "original_words": orig_words,
                    "paraphrased_words": _word_count(ai_out),
                    "change_percent": change_pct,
                },
            }

    builtin_lang = "en" if lang == "en" else "id"
    paragraphs = raw.replace("\r\n", "\n").split("\n")
    rewritten_paras = [
        _paraphrase_paragraph_builtin(p, builtin_lang, mode_key, strength_key, var_seed + i) if p.strip() else ""
        for i, p in enumerate(paragraphs)
    ]
    paraphrased = "\n".join(rewritten_paras).strip()
    diff_segments, change_pct = _build_word_diff(raw, paraphrased)

    return {
        "paraphrased": paraphrased,
        "diff_segments": diff_segments,
        "language": lang,
        "language_label": lang_label_display,
        "mode": mode_key,
        "strength": strength_key,
        "variation": var_seed,
        "engine": "builtin",
        "model": "builtin-nlp",
        "stats": {
            "original_words": orig_words,
            "paraphrased_words": _word_count(paraphrased),
            "change_percent": change_pct,
        },
    }


# ==================== 3. AI CONTENT DETECTOR ====================


def _moving_average_ttr(words: list[str], window: int = 40) -> float:
    if not words:
        return 0.0
    if len(words) <= window:
        return len(set(words)) / len(words)
    scores: list[float] = []
    for i in range(0, len(words) - window + 1, max(1, window // 4)):
        chunk = words[i : i + window]
        scores.append(len(set(chunk)) / window)
    return sum(scores) / len(scores)


def detect_ai_text(
    text: str,
    language: str = "auto",
    use_gemini: bool = False,
    gemini_api_key: str | None = None,
    gemini_tier: str = "fast",
) -> dict[str, Any]:
    """Analyze text across 5 stylometric signals, optionally enhanced with Gemini Hybrid semantic critique."""
    raw = (text or "").strip()
    if len(raw) > MAX_INPUT_CHARS:
        raise ValueError("Teks terlalu panjang (maksimal 200.000 karakter).")

    words = re.findall(r"[A-Za-z\u0600-\u06FF]+(?:['’-][A-Za-z\u0600-\u06FF]+)*", raw)
    total_words = len(words)
    if total_words < 15:
        raise ValueError("Masukkan minimal 15 kata (idealnya 60+ kata) agar analisis Cek AI cukup akurat.")

    lang_info = detect_language_info(raw)
    detected_code = str(lang_info["code"])
    lang = detected_code if language == "auto" else language
    if lang not in {"id", "en", "ar"}:
        lang = detected_code
    lang_label_display = str(lang_info["label"]) if language == "auto" else {"id": "Indonesia", "en": "English", "ar": "Bahasa Arab"}[lang]

    sentences = split_sentences(raw)
    if not sentences:
        raise ValueError("Tidak ada kalimat yang dapat dianalisis.")

    lower_full = raw.lower()
    phrase_lexicon = EN_AI_PHRASES if lang == "en" else ID_AI_PHRASES
    human_re = EN_HUMAN_MARKERS_RE if lang == "en" else ID_HUMAN_MARKERS_RE

    # ---- Signal 1: AI Cliché & Signature Phrase Density ----
    matched_phrases: list[dict[str, Any]] = []
    phrase_weight_sum = 0.0
    for phrase, weight, label in phrase_lexicon:
        count = len(re.findall(re.escape(phrase), lower_full))
        if count > 0:
            matched_phrases.append({"phrase": label, "count": count, "weight": weight})
            phrase_weight_sum += weight * (1.0 + 0.45 * (count - 1))

    # Normalize per 150 words so longer essays aren't unfairly penalized vs short paragraphs
    phrase_density = phrase_weight_sum * (130.0 / max(total_words, 60))
    ai_phrase_score = min(100.0, round(phrase_density * 1.45, 1))

    # ---- Signal 2: Burstiness (Sentence Length Uniformity) ----
    sent_lengths = [_word_count(s) for s in sentences if _word_count(s) >= 2]
    if len(sent_lengths) >= 3:
        mean_len = sum(sent_lengths) / len(sent_lengths)
        variance = sum((x - mean_len) ** 2 for x in sent_lengths) / len(sent_lengths)
        std_len = math.sqrt(variance)
        cv = std_len / max(mean_len, 1.0)
        # Adjacent jump variability
        jumps = [abs(sent_lengths[i + 1] - sent_lengths[i]) for i in range(len(sent_lengths) - 1)]
        jump_ratio = (sum(jumps) / len(jumps)) / max(mean_len, 1.0)

        # Low CV (<0.28) + LLM sweet-spot sentence length (13..26w) -> high AI uniformity score
        if cv <= 0.20:
            cv_score = 92.0
        elif cv <= 0.30:
            cv_score = 76.0 - (cv - 0.20) * 180.0
        elif cv <= 0.45:
            cv_score = 58.0 - (cv - 0.30) * 200.0
        elif cv <= 0.65:
            cv_score = 28.0 - (cv - 0.45) * 90.0
        else:
            cv_score = 8.0

        if 13.0 <= mean_len <= 26.0:
            cv_score = min(100.0, cv_score + 8.0)
        if jump_ratio < 0.28:
            cv_score = min(100.0, cv_score + 8.0)
        elif jump_ratio > 0.55:
            cv_score = max(0.0, cv_score - 12.0)

        burstiness_score = round(max(0.0, min(100.0, cv_score)), 1)
    else:
        mean_len = sum(sent_lengths) / max(len(sent_lengths), 1)
        cv = 0.38
        burstiness_score = 42.0  # Neutral when too few sentences

    # ---- Signal 3: Formulaic Transitions, Symmetry & Markdown List Habits ----
    transition_starts = sum(1 for s in sentences if TRANSITION_STARTERS_RE.search(s.strip()))
    transition_ratio = transition_starts / max(len(sentences), 1)
    md_bold_bullets = len(MARKDOWN_AI_LIST_RE.findall(raw))
    symmetry_hits = 0
    if ("di satu sisi" in lower_full and "di sisi lain" in lower_full) or (
        "on one hand" in lower_full and "on the other hand" in lower_full
    ):
        symmetry_hits += 1
    if ("tidak hanya" in lower_full and ("tetapi juga" in lower_full or "melainkan juga" in lower_full)) or (
        "not only" in lower_full and "but also" in lower_full
    ):
        symmetry_hits += 1
    if re.search(r"\b(?:pertama|firstly)\b.*\b(?:kedua|secondly)\b", lower_full, re.DOTALL):
        symmetry_hits += 1

    structure_raw = transition_ratio * 135.0 + md_bold_bullets * 18.0 + symmetry_hits * 16.0
    structure_score = round(min(100.0, structure_raw), 1)

    # ---- Signal 4: Lexical Smoothness & Abstract-Word Polish ----
    lower_words = [w.lower() for w in words]
    mattr = _moving_average_ttr(lower_words, window=40)
    avg_word_len = sum(len(w) for w in lower_words) / max(total_words, 1)
    abstract_suffix_re = (
        re.compile(r"(?:tion|ment|ity|ance|ence|ive|ism)$")
        if lang == "en"
        else re.compile(r"(?:itas|isasi|ansi|ensi|isme|tif|sif)$")
    )
    abstract_ratio = sum(1 for w in lower_words if len(w) >= 7 and abstract_suffix_re.search(w)) / max(total_words, 1)

    lexical_score = 32.0
    if 0.68 <= mattr <= 0.86:
        lexical_score += 22.0
    elif mattr < 0.55:
        lexical_score -= 15.0  # Repetitive organic speech/human drafting
    if avg_word_len >= (5.6 if lang == "en" else 6.1):
        lexical_score += 18.0
    lexical_score += min(28.0, abstract_ratio * 240.0)
    lexical_score = round(max(0.0, min(100.0, lexical_score)), 1)

    # ---- Signal 5: Human Naturalness Markers (High human score -> lowers AI probability) ----
    human_marker_hits = len(human_re.findall(raw))
    expressive_punct = len(re.findall(r"[?!]|\.{3}|—|\([^)]{3,40}\)", raw))
    concrete_specifics = len(re.findall(r"\b(?:19|20)\d{2}\b|\b\d+[.,]\d+\b|Rp\s?\d+", raw))
    # First-person voice & informal quirks strongly signal human writing
    human_density = (human_marker_hits * 16.0 + expressive_punct * 7.0 + concrete_specifics * 4.5) * (
        120.0 / max(total_words, 60)
    )
    human_naturalness = round(min(100.0, human_density), 1)
    lack_of_human_score = round(max(0.0, 100.0 - human_naturalness), 1)

    # ---- Weighted Composite AI Probability ----
    # When few sentences, give less weight to burstiness and more to phrase/human signals
    if len(sent_lengths) < 3:
        composite = (
            0.40 * ai_phrase_score
            + 0.22 * structure_score
            + 0.16 * lexical_score
            + 0.12 * lack_of_human_score
            + 0.10 * burstiness_score
        )
    else:
        composite = (
            0.34 * ai_phrase_score
            + 0.22 * burstiness_score
            + 0.20 * structure_score
            + 0.12 * lexical_score
            + 0.12 * lack_of_human_score
        )

    # Strong human markers pull down false positives; multiple clear AI clichés lift high-AI essays
    if human_naturalness >= 45.0 and ai_phrase_score < 35.0:
        composite *= 0.62
    elif human_naturalness >= 25.0 and ai_phrase_score < 20.0:
        composite *= 0.78

    if len(matched_phrases) >= 4 and burstiness_score >= 55.0:
        composite = min(98.0, composite + 14.0)
    elif len(matched_phrases) >= 3 and structure_score >= 45.0:
        composite = min(96.0, composite + 10.0)
    elif md_bold_bullets >= 2 and len(matched_phrases) >= 2:
        composite = min(97.0, composite + 12.0)

    ai_probability = int(round(max(2.0, min(98.0, composite))))
    human_probability = 100 - ai_probability

    if ai_probability >= 68:
        verdict = "Indikasi Kuat Dihasilkan AI"
        verdict_level = "ai"
    elif ai_probability >= 40:
        verdict = "Campuran / Kemungkinan Diedit AI"
        verdict_level = "mixed"
    else:
        verdict = "Kemungkinan Besar Tulisan Manusia"
        verdict_level = "human"

    confidence = "tinggi" if total_words >= 120 else ("sedang" if total_words >= 50 else "rendah")

    # ---- Per-Sentence Risk Analysis ----
    sentence_analysis: list[dict[str, Any]] = []
    for sent in sentences:
        s_low = sent.lower()
        s_wc = _word_count(sent)
        s_score = 18.0
        reasons: list[str] = []

        # Check AI cliché hits inside this exact sentence
        for phrase, weight, label in phrase_lexicon:
            if phrase in s_low:
                s_score += min(45.0, weight * 2.1)
                reasons.append(f"Frasa khas AI: \"{label}\"")

        if TRANSITION_STARTERS_RE.search(sent.strip()):
            s_score += 18.0
            reasons.append("Awalan transisi formal khas AI")

        if re.search(r"\*\*[^*]{2,50}\*\*\s*[:—-]", sent):
            s_score += 24.0
            reasons.append("Pola poin bold-colon khas output chatbot")

        if 14 <= s_wc <= 25 and burstiness_score >= 60.0:
            s_score += 12.0

        # Human markers in this sentence lower its AI risk
        if human_re.search(sent):
            s_score -= 26.0
        if "?" in sent or "!" in sent:
            s_score -= 10.0

        # Blend lightly with document context so isolated plain sentences don't swing wildly
        blended = 0.78 * max(0.0, min(100.0, s_score)) + 0.22 * ai_probability
        final_s = int(round(max(2.0, min(98.0, blended))))
        lvl = "high" if final_s >= 62 else ("medium" if final_s >= 38 else "low")
        sentence_analysis.append(
            {
                "text": sent,
                "ai_score": final_s,
                "level": lvl,
                "reasons": reasons[:3],
            }
        )

    # ---- Actionable Suggestions ----
    suggestions: list[str] = []
    if matched_phrases:
        top_p = ", ".join(f'"{m["phrase"]}"' for m in matched_phrases[:3])
        suggestions.append(f"Ganti frasa klise khas AI seperti {top_p} dengan kalimat yang lebih spesifik ke topikmu.")
    if burstiness_score >= 60.0 and len(sent_lengths) >= 3:
        suggestions.append("Variasikan panjang kalimat — selingi kalimat panjang dengan kalimat pendek 6–10 kata agar ritme baca lebih alami.")
    if structure_score >= 45.0:
        suggestions.append("Kurangi awalan transisi berulang ('Selain itu', 'Oleh karena itu', 'Di sisi lain') dan format daftar bold-titik dua.")
    if human_naturalness < 20.0:
        suggestions.append("Tambahkan contoh konkret, data lapangan, sudut pandang pribadi, atau analisis kritis dari sumber kuliah.")
    if total_words < 50:
        suggestions.append("Teks masih cukup pendek (< 50 kata). Tempel minimal 1–2 paragraf penuh untuk hasil deteksi yang lebih akurat.")
    if not suggestions:
        suggestions.append("Gaya tulisan sudah terlihat natural dengan variasi kalimat dan diksi yang baik.")

    indicators = [
        {
            "key": "phrases",
            "label": "Pola Frasa Khas AI",
            "score": round(ai_phrase_score),
            "detail": (
                f"Ditemukan {len(matched_phrases)} pola frasa khas AI"
                if matched_phrases
                else "Tidak ditemukan frasa klise khas chatbot"
            ),
        },
        {
            "key": "burstiness",
            "label": "Keseragaman Kalimat",
            "score": round(burstiness_score),
            "detail": f"Rata-rata {mean_len:.1f} kata/kalimat (variasi CV={cv:.2f})",
        },
        {
            "key": "structure",
            "label": "Transisi & Struktur Kaku",
            "score": round(structure_score),
            "detail": f"{transition_starts}/{len(sentences)} kalimat memakai transisi formulaik",
        },
        {
            "key": "lexical",
            "label": "Kehalusan Kosakata",
            "score": round(lexical_score),
            "detail": f"Keragaman kata MATTR={mattr:.2f}, rerata {avg_word_len:.1f} huruf/kata",
        },
        {
            "key": "human",
            "label": "Sinyal Gaya Manusia",
            "score": round(human_naturalness),
            "is_positive_human": True,
            "detail": (
                f"Terdeteksi {human_marker_hits + expressive_punct} penanda gaya natural/ekspresif"
                if (human_marker_hits + expressive_punct) > 0
                else "Minim gaya personal / ekspresif (sangat netral)"
            ),
        },
    ]

    # Optional Gemini Hybrid Semantic Critique (blends 55% stylometry + 45% Gemini review)
    engine_used = "builtin"
    model_used = "builtin-stylometry"
    gemini_note: str | None = None
    if use_gemini and resolve_gemini_key(gemini_api_key):
        g_review, g_model = gemini_review_ai_style(
            raw,
            ai_probability,
            language=lang,
            api_key=gemini_api_key,
            tier=gemini_tier,
        )
        if g_review:
            engine_used = "gemini-hybrid"
            model_used = g_model or "gemini"
            ai_probability = int(round(max(2.0, min(98.0, 0.55 * ai_probability + 0.45 * g_review["ai_score"]))))
            human_probability = 100 - ai_probability
            if ai_probability >= 68:
                verdict = "Indikasi Kuat Dihasilkan AI"
                verdict_level = "ai"
            elif ai_probability >= 40:
                verdict = "Campuran / Kemungkinan Diedit AI"
                verdict_level = "mixed"
            else:
                verdict = "Kemungkinan Besar Tulisan Manusia"
                verdict_level = "human"
            if g_review.get("verdict_note"):
                gemini_note = g_review["verdict_note"]
            if g_review.get("tips"):
                suggestions = g_review["tips"] + [s for s in suggestions if s not in g_review["tips"]][:2]

    return {
        "ai_probability": ai_probability,
        "human_probability": human_probability,
        "verdict": verdict,
        "verdict_level": verdict_level,
        "confidence": confidence,
        "language": lang,
        "language_label": lang_label_display,
        "engine": engine_used,
        "model": model_used,
        "gemini_note": gemini_note,
        "stats": {
            "word_count": total_words,
            "sentence_count": len(sentences),
            "avg_sentence_length": round(mean_len, 1),
            "burstiness_cv": round(cv, 2),
            "matched_ai_phrases": len(matched_phrases),
        },
        "indicators": indicators,
        "matched_phrases": matched_phrases[:10],
        "sentences": sentence_analysis,
        "suggestions": suggestions,
        "disclaimer": (
            "Hasil Cek AI merupakan estimasi probabilistik berbasis pola gaya bahasa (stylometry"
            + (" + evaluasi semantik Gemini AI" if engine_used == "gemini-hybrid" else "")
            + "), bukan bukti mutlak. Gunakan sebagai panduan untuk meninjau & menyempurnakan tulisan."
        ),
    }


# ==================== 4. PROOFREADER (EYD V / KBBI / TYPO / GRAMMAR) ====================

_ID_EYD_CORRECTIONS: dict[str, tuple[str, str]] = {
    "analisa": ("analisis", "Kata baku KBBI adalah 'analisis'."),
    "aktifitas": ("aktivitas", "Kata baku KBBI memakai 'v': 'aktivitas'."),
    "praktek": ("praktik", "Kata baku KBBI adalah 'praktik'."),
    "ijin": ("izin", "Kata baku KBBI adalah 'izin'."),
    "sekedar": ("sekadar", "Kata baku KBBI adalah 'sekadar'."),
    "resiko": ("risiko", "Kata baku KBBI adalah 'risiko'."),
    "sistim": ("sistem", "Kata baku KBBI adalah 'sistem'."),
    "karir": ("karier", "Kata baku KBBI adalah 'karier'."),
    "jadual": ("jadwal", "Kata baku KBBI adalah 'jadwal'."),
    "kwalitas": ("kualitas", "Kata baku KBBI adalah 'kualitas'."),
    "kwantitas": ("kuantitas", "Kata baku KBBI adalah 'kuantitas'."),
    "hakekat": ("hakikat", "Kata baku KBBI adalah 'hakikat'."),
    "nasehat": ("nasihat", "Kata baku KBBI adalah 'nasihat'."),
    "antri": ("antre", "Kata baku KBBI adalah 'antre'."),
    "atlit": ("atlet", "Kata baku KBBI adalah 'atlet'."),
    "apotik": ("apotek", "Kata baku KBBI adalah 'apotek'."),
    "obyek": ("objek", "Kata baku KBBI adalah 'objek'."),
    "subyek": ("subjek", "Kata baku KBBI adalah 'subjek'."),
    "metoda": ("metode", "Kata baku KBBI adalah 'metode'."),
    "hipotesa": ("hipotesis", "Kata baku KBBI adalah 'hipotesis'."),
    "sintesa": ("sintesis", "Kata baku KBBI adalah 'sintesis'."),
    "tehnik": ("teknik", "Kata baku KBBI adalah 'teknik'."),
    "tekhnik": ("teknik", "Kata baku KBBI adalah 'teknik'."),
    "konkrit": ("konkret", "Kata baku KBBI adalah 'konkret'."),
    "komplit": ("komplet", "Kata baku KBBI adalah 'komplet'."),
    "efektip": ("efektif", "Kata baku KBBI berakhiran 'f': 'efektif'."),
    "kreatip": ("kreatif", "Kata baku KBBI berakhiran 'f': 'kreatif'."),
    "produktip": ("produktif", "Kata baku KBBI berakhiran 'f': 'produktif'."),
    "propinsi": ("provinsi", "Kata baku KBBI adalah 'provinsi'."),
    "standart": ("standar", "Kata baku KBBI adalah 'standar'."),
    "merubah": ("mengubah", "Bentuk baku dari 'ubah' + 'me-' adalah 'mengubah'."),
    "dimana": ("di mana", "Kata depan 'di' pada kata tanya ditulis terpisah: 'di mana'."),
    "disini": ("di sini", "Kata depan penunjuk tempat ditulis terpisah: 'di sini'."),
    "disana": ("di sana", "Kata depan penunjuk tempat ditulis terpisah: 'di sana'."),
    "diatas": ("di atas", "Kata depan penunjuk tempat ditulis terpisah: 'di atas'."),
    "dibawah": ("di bawah", "Kata depan penunjuk tempat ditulis terpisah: 'di bawah'."),
    "didalam": ("di dalam", "Kata depan penunjuk tempat ditulis terpisah: 'di dalam'."),
    "terimakasih": ("terima kasih", "Ditulis terpisah: 'terima kasih'."),
    "kerjasama": ("kerja sama", "Ditulis terpisah: 'kerja sama'."),
    "tanggungjawab": ("tanggung jawab", "Ditulis terpisah: 'tanggung jawab'."),
    "silahkan": ("silakan", "Kata baku KBBI tanpa 'h': 'silakan'."),
    "ahir": ("akhir", "Typo: ejaan baku adalah 'akhir'."),
    "karna": ("karena", "Kata baku KBBI adalah 'karena'."),
    "yg": ("yang", "Singkatan tidak baku dalam tulisan resmi; gunakan 'yang'."),
    "dgn": ("dengan", "Singkatan tidak baku dalam tulisan resmi; gunakan 'dengan'."),
    "utk": ("untuk", "Singkatan tidak baku dalam tulisan resmi; gunakan 'untuk'."),
    "tdk": ("tidak", "Singkatan tidak baku dalam tulisan resmi; gunakan 'tidak'."),
    "dlm": ("dalam", "Singkatan tidak baku dalam tulisan resmi; gunakan 'dalam'."),
    "krn": ("karena", "Singkatan tidak baku dalam tulisan resmi; gunakan 'karena'."),
}

_EN_TYPO_CORRECTIONS: dict[str, tuple[str, str]] = {
    "teh": ("the", "Common spelling typo."),
    "recieve": ("receive", "Spelling: 'i' before 'e' except after 'c'."),
    "seperate": ("separate", "Spelling correction."),
    "occured": ("occurred", "Double 'r' in past tense."),
    "definately": ("definitely", "Spelling correction."),
    "untill": ("until", "Single 'l' in 'until'."),
    "beleive": ("believe", "Spelling correction."),
    "goverment": ("government", "Missing 'n' in 'government'."),
    "enviroment": ("environment", "Missing 'n' in 'environment'."),
    "wich": ("which", "Missing 'h' in 'which'."),
    "accomodate": ("accommodate", "Double 'c' and double 'm'."),
    "acheive": ("achieve", "Spelling correction."),
    "realy": ("really", "Double 'l' in 'really'."),
    "thier": ("their", "Spelling correction."),
}


def _match_case(original: str, replacement: str) -> str:
    if original.isupper():
        return replacement.upper()
    if original[:1].isupper():
        return replacement[:1].upper() + replacement[1:]
    return replacement


def proofread_text(
    text: str,
    language: str = "auto",
    use_gemini: bool = False,
    gemini_api_key: str | None = None,
    gemini_tier: str = "fast",
) -> dict[str, Any]:
    """Check spelling, Indonesian KBBI/EYD V, punctuation, and English grammar with 1-click fixes."""
    import json as _json

    raw = (text or "").strip()
    if len(raw) < 5:
        raise ValueError("Masukkan teks minimal 5 karakter untuk diperiksa.")
    if len(raw) > MAX_INPUT_CHARS:
        raise ValueError("Teks terlalu panjang (maksimal 200.000 karakter).")

    lang_info = detect_language_info(raw)
    lang_code = str(lang_info["code"]) if language == "auto" else language
    lang_label = str(lang_info["label"])

    if use_gemini and resolve_gemini_key(gemini_api_key):
        prompt = (
            "Kamu adalah editor bahasa akademik Indonesia (EYD V / KBBI) dan English academic proofreader.\n"
            "Periksa teks berikut untuk typo, kata tidak baku (KBBI/EYD V), tanda baca, spasi, dan grammar.\n"
            "JANGAN mengubah gaya atau memarafrase kalimat yang sudah benar — fokus HANYA memperbaiki kesalahan.\n"
            "Kembalikan HANYA JSON valid dengan struktur persis:\n"
            '{"corrected_text":"...","summary":"ringkasan singkat 1 kalimat","issues":[{"original":"kata/frasa salah","suggestion":"perbaikan","type":"EYD V|Typo|Tanda Baca|Grammar","reason":"alasan singkat"}]}\n\n'
            f"TEKS:\n{raw[:14000]}"
        )
        ans, model = gemini_generate_text(
            prompt=prompt,
            system_instruction="Balas hanya JSON valid tanpa markdown fence.",
            tier=gemini_tier,
            api_key=gemini_api_key,
        )
        if ans:
            cleaned_json = re.sub(r"^```(?:json)?\s*|\s*```$", "", ans.strip(), flags=re.IGNORECASE)
            try:
                parsed = _json.loads(cleaned_json)
                corrected = str(parsed.get("corrected_text") or raw).strip()
                raw_issues = parsed.get("issues") if isinstance(parsed.get("issues"), list) else []
                issues = [
                    {
                        "original": str(it.get("original") or ""),
                        "suggestion": str(it.get("suggestion") or ""),
                        "type": str(it.get("type") or "Koreksi"),
                        "reason": str(it.get("reason") or ""),
                    }
                    for it in raw_issues[:40]
                    if isinstance(it, dict) and it.get("original") and it.get("suggestion")
                ]
                wc = max(1, len(raw.split()))
                score = max(40, min(100, round(100 - (len(issues) / wc) * 140)))
                return {
                    "corrected_text": corrected,
                    "issues": issues,
                    "issue_count": len(issues),
                    "score": score,
                    "summary": str(parsed.get("summary") or f"Ditemukan {len(issues)} saran perbaikan."),
                    "language": lang_code,
                    "language_label": lang_label,
                    "engine": "gemini",
                    "model": model,
                }
            except Exception:
                pass

    # Built-in offline EYD V / KBBI + English Typo + Punctuation checker
    corrected = raw
    issues: list[dict[str, str]] = []
    seen_pairs: set[tuple[str, str]] = set()

    # 1. Word-level KBBI/EYD V & English typo dictionary
    lex = dict(_ID_EYD_CORRECTIONS)
    lex.update(_EN_TYPO_CORRECTIONS)

    def _word_repl(m: re.Match) -> str:
        word = m.group(0)
        entry = lex.get(word.lower())
        if not entry:
            return word
        sugg_base, reason = entry
        sugg = _match_case(word, sugg_base)
        key = (word, sugg)
        if key not in seen_pairs:
            seen_pairs.add(key)
            itype = "Grammar/Typo" if word.lower() in _EN_TYPO_CORRECTIONS else "EYD V / KBBI"
            issues.append({"original": word, "suggestion": sugg, "type": itype, "reason": reason})
        return sugg

    corrected = re.sub(r"\b[A-Za-z]+\b", _word_repl, corrected)

    # 2. Double/multiple spaces
    if re.search(r"[^\n ] {2,}[^\n ]", corrected):
        corrected = re.sub(r"[ \t]{2,}", " ", corrected)
        issues.append(
            {
                "original": "Spasi ganda",
                "suggestion": "1 spasi tunggal",
                "type": "Tanda Baca",
                "reason": "Terdapat spasi berlebih antar kata.",
            }
        )

    # 3. Space before punctuation (e.g. "kata ," or "kalimat .")
    if re.search(r"\s+([,.;:?!])", corrected):
        corrected = re.sub(r"[ \t]+([,.;:?!])", r"\1", corrected)
        issues.append(
            {
                "original": "Spasi sebelum tanda baca",
                "suggestion": "Hapus spasi sebelum , . ; :",
                "type": "Tanda Baca",
                "reason": "Tanda baca harus menempel langsung pada kata sebelumnya.",
            }
        )

    # 4. Missing space after comma/period before a letter (skip abbreviations/decimals/URLs)
    if re.search(r"(?<!\d)([,;?!])([A-Za-z])", corrected):
        corrected = re.sub(r"(?<!\d)([,;?!])([A-Za-z])", r"\1 \2", corrected)
        issues.append(
            {
                "original": "Tanpa spasi setelah tanda baca",
                "suggestion": "Tambahkan spasi setelah koma/tanda baca",
                "type": "Tanda Baca",
                "reason": "Setelah tanda baca perlu diberi 1 spasi.",
            }
        )

    # 5. Lowercase first character of a sentence
    def _cap_sent(m: re.Match) -> str:
        prefix, ch = m.group(1), m.group(2)
        if ("Huruf awal kalimat kecil", ch.upper()) not in seen_pairs:
            seen_pairs.add(("Huruf awal kalimat kecil", ch.upper()))
            issues.append(
                {
                    "original": f"...{ch}",
                    "suggestion": ch.upper(),
                    "type": "EYD V / Kapitalisasi",
                    "reason": "Awal kalimat sebaiknya diawali huruf kapital.",
                }
            )
        return prefix + ch.upper()

    corrected = re.sub(r"(^|[.!?]\s+)([a-z])", _cap_sent, corrected)

    wc = max(1, len(raw.split()))
    score = max(45, min(100, round(100 - (len(issues) / wc) * 120))) if issues else 100
    summary = (
        f"Ditemukan {len(issues)} poin perbaikan ejaan/EYD V."
        if issues
        else "Teks sudah rapi! Tidak ditemukan typo umum atau kesalahan tanda baca."
    )

    return {
        "corrected_text": corrected,
        "issues": issues[:40],
        "issue_count": len(issues),
        "score": score,
        "summary": summary,
        "language": lang_code,
        "language_label": lang_label,
        "engine": "builtin",
        "model": "builtin-eyd-proofreader",
    }
