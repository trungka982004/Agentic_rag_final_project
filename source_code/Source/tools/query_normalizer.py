"""
tools/query_normalizer.py
─────────────────────────────────────────────────────────────────────────────
Vietnamese Query Normalizer — supports VNI input method + LLM typo fallback.

Pipeline:
  1. VNI Decoder (deterministic, zero-latency):
     Decodes VNI digits into Vietnamese diacritics.
     "chi tiet611" → "chi tiết"
     VNI rules: 1=acute 2=grave 3=hook 4=tilde 5=dot
                6=circumflex(â/ê/ô) 7=horn(ơ/ư) 8=breve(ă) 9=đ
     Extra/invalid digits are discarded.

  2. LLM Spellcheck (fallback, only when needed):
     Corrects spelling and missing diacritics remaining after VNI decoding.
     Strict prompt: ONLY add diacritics, DO NOT add new words.
     Guard: word count +1 max, numbers preserved.
"""

import re
import logging
from typing import Tuple

logger = logging.getLogger(__name__)

# ─── VNI mappings ─────────────────────────────────────────────────────────────

# Diacritics: key=digit, value={base_char: result_char}
_VNI_CIRCUMFLEX = {'a': 'â', 'e': 'ê', 'o': 'ô', 'A': 'Â', 'E': 'Ê', 'O': 'Ô'}
_VNI_HORN       = {'o': 'ơ', 'u': 'ư', 'O': 'Ơ', 'U': 'Ư'}
_VNI_BREVE      = {'a': 'ă', 'A': 'Ă'}

# Tone marks: (base_vowel, digit) → accented_vowel
_VNI_TONES: dict[tuple[str, str], str] = {}
_TONE_DATA = [
    # (base, acute, grave, hook, tilde, dot)
    ('a',  'á','à','ả','ã','ạ'),
    ('ă',  'ắ','ằ','ẳ','ẵ','ặ'),
    ('â',  'ấ','ầ','ẩ','ẫ','ậ'),
    ('e',  'é','è','ẻ','ẽ','ẹ'),
    ('ê',  'ế','ề','ể','ễ','ệ'),
    ('i',  'í','ì','ỉ','ĩ','ị'),
    ('o',  'ó','ò','ỏ','õ','ọ'),
    ('ô',  'ố','ồ','ổ','ỗ','ộ'),
    ('ơ',  'ớ','ờ','ở','ỡ','ợ'),
    ('u',  'ú','ù','ủ','ũ','ụ'),
    ('ư',  'ứ','ừ','ử','ữ','ự'),
    ('y',  'ý','ỳ','ỷ','ỹ','ỵ'),
]
for _base, *_accents in _TONE_DATA:
    for _digit, _accented in zip('12345', _accents):
        _VNI_TONES[(_base, _digit)] = _accented
        _VNI_TONES[(_base.upper(), _digit)] = _accented.upper()

# ─── VNI token decoder ────────────────────────────────────────────────────────

# Valid Vietnamese syllable structure (ASCII letters only, after stripping VNI digits)
_VIET_SYLLABLE_RE = re.compile(
    r"^(?:ngh|ng|nh|ch|gh|gi|kh|ph|qu|th|tr|[bcdghklmnpqrstvx])?"
    r"[aeiouy]{1,3}"
    r"(?:ng|nh|ch|[cmnpt])?$"
)

# Common chemical formulas, model/version identifiers, and technical tokens that
# must NEVER be decoded by VNI even when written in lowercase.
_NON_VNI_TECH_TOKENS = frozenset({
    "co2", "h2o", "o2", "n2", "o3", "h2", "no2", "so2", "ch4", "nh3", "co3", "po4",
    "h2so4", "c2h5oh", "nacl", "fe2o3", "na2co3", "ca2", "mg2", "he4", "c14", "u235",
    "gpt2", "gpt3", "gpt4", "gpt4o", "llama2", "llama3", "resnet18", "resnet34",
    "resnet50", "resnet101", "resnet152", "vgg16", "vgg19", "bert", "t5", "v1", "v2",
    "v3", "v4", "v5", "covid19", "sars2", "python2", "python3", "http2", "http3",
    "mp3", "mp4", "h264", "h265", "utf8", "utf16", "sha256", "md5", "base64",
    "l1", "l2", "f1", "a1", "a2", "a3", "a4", "b1", "b2", "b6", "b12", "c1", "c2",
    "d1", "d2", "d3", "s3", "ec2", "k8s", "3d", "2d", "4k", "5g", "6g",
})

# Unambiguous English function/academic words used to prevent running Vietnamese
# VNI / LLM spellcheck on English queries.
_ENGLISH_COMMON_WORDS = frozenset({
    "the", "is", "are", "was", "were", "what", "how", "why", "when", "where",
    "which", "who", "whom", "whose", "explain", "describe", "compare", "solve",
    "calculate", "compute", "define", "prove", "derive", "analyze", "analyse",
    "between", "with", "from", "into", "about", "above", "below", "under", "over",
    "this", "that", "these", "those", "and", "for", "does", "did", "can", "could",
    "would", "should", "will", "shall", "have", "has", "had", "been", "being",
    "their", "there", "they", "them", "its", "not", "but", "then", "than", "also",
    "more", "most", "using", "used", "based", "method", "model", "models",
    "mechanism", "architecture", "algorithm", "function", "equation", "differential",
    "integral", "derivative", "system", "network", "learning", "deep", "machine",
    "transformer", "attention", "analysis", "emissions", "molecule", "vaccine",
    "code", "versus", "vs", "paper", "study", "research", "results", "data",
    "quantum", "gravity", "gravitational", "circuit", "transistor", "mitosis",
    "antibiotic", "litigation", "arbitration", "inflation", "credit", "limit",
    "convergent", "sequence", "drip", "irrigation", "crop", "yield",
})

# High-confidence accentless Vietnamese words (excluding words that are also common English words)
_VIET_UNAMBIGUOUS_WORDS = frozenset({
    "cua", "cho", "voi", "nhung", "cac", "duoc", "khong", "trong", "ngoai", "giua",
    "nhu", "nao", "giai", "thich", "dinh", "luat", "bao", "toan", "nang", "luong",
    "vat", "toan", "hoc", "hoa", "sinh", "dien", "tu", "tinh", "thuat", "mang",
    "sau", "ban", "chi", "tiet", "tom", "tat", "sanh", "phan", "tich", "ung",
    "dung", "nguyen", "hoat", "dong", "cau", "truc", "hinh", "phuong", "phap",
    "ket", "qua", "tai", "sao", "khi", "thi", "roi", "hoac", "nhieu", "hon",
    "nhat", "moi", "biet", "hieu", "lam", "xem", "tim", "kiem", "tra", "loi",
    "hoi", "bai", "lieu", "chuong", "trinh", "thong", "cong", "nghe", "khoa",
    "kinh", "luat", "nong", "nghiep", "benh", "thuoc", "dieu", "tri", "cay",
    "trong", "viet", "nam", "tieng", "nguoi", "mach", "dan", "dao", "ham",
    "nhiet", "quang", "truong", "nhan", "vu", "tru", "bien", "doi", "xac", "suat",
    "ke", "ngon", "ngu", "nhien", "giac", "tue", "tao", "khoan", "phai", "khong",
    "hay", "gi", "nhe", "voi", "cung", "chua", "dang", "se", "da", "bi", "de",
})

_ENGLISH_SUFFIX_RE = re.compile(
    r"(?:tion|sion|ment|ness|able|ible|ious|eous|ical|ized|izing|ated|ship|hood|"
    r"less|self|logy|graphy|ics|ing|ed)$"
)


def _strip_edge_punct(token: str) -> Tuple[str, str, str]:
    """Splits a token into (leading_punct, core, trailing_punct)."""
    m = re.match(r"^([^\w]*)(\w[\w\-./]*|\w)?([^\w]*)$", token, flags=re.UNICODE)
    if not m or not m.group(2):
        return "", token, ""
    return m.group(1), m.group(2), m.group(3)


def _is_vni_token(token: str) -> bool:
    """
    Returns True ONLY if token genuinely looks like a VNI-encoded Vietnamese syllable.
    Rejects English words, chemical/math formulas (CO2, H2O, 2x, dy/dx), and model
    identifiers (GPT4, Llama3, ResNet50, COVID19, Python3).
    """
    _, core, _ = _strip_edge_punct(token)
    if not core:
        return False

    # Must be strictly ASCII letters + digits (no '/', '-', '_', '=', '^', etc.)
    if not re.fullmatch(r"[A-Za-z0-9]+", core):
        return False

    # VNI syllables never start with a digit (rejects '2x', '3D', '100ms')
    if core[0].isdigit():
        return False

    # VNI never uses digit '0' (rejects 'ResNet50', 'UTF8' handled below, 'C10')
    if "0" in core:
        return False

    # Must contain both letters and VNI digits 1-9
    letters = re.sub(r"\d+", "", core)
    digits = re.findall(r"[1-9]", core)
    if not letters or not digits:
        return False

    # Reject ALL-CAPS / CamelCase / internal uppercase (CO2, H2O, GPT4, ResNet50, COVID19)
    # Valid VNI is either all lowercase or Sentence-Initial Capitalized (first char upper only).
    if any(ch.isupper() for ch in letters[1:]):
        return False
    if len(letters) == 1 and letters.isupper():
        return False

    # Reject known chemical formulas, models, and technical version tokens
    core_lower = core.lower()
    if core_lower in _NON_VNI_TECH_TOKENS:
        return False

    # Vietnamese alphabet does not contain f, j, w, z
    letters_lower = letters.lower()
    if re.search(r"[fjwz]", letters_lower):
        return False

    # Special case: 'd9' / 'D9' -> 'đ' / 'Đ'
    if letters_lower == "d":
        return all(d == "9" for d in digits)

    # Letters must form a valid Vietnamese syllable phonotactically
    # (rejects 'Python3'->'python', 'Llama3'->'llama', 'ResNet50'->'resnet', 'GPT4'->'gpt')
    if not _VIET_SYLLABLE_RE.fullmatch(letters_lower):
        return False

    # Every VNI modifier digit present must have a valid preceding target character
    has_applicable_digit = False
    for idx, ch in enumerate(core):
        if not ch.isdigit():
            continue
        prefix_lower = core[:idx].lower()
        if ch == "6" and any(v in prefix_lower for v in "aeo"):
            has_applicable_digit = True
        elif ch == "7" and any(v in prefix_lower for v in "ou"):
            has_applicable_digit = True
        elif ch == "8" and "a" in prefix_lower:
            has_applicable_digit = True
        elif ch == "9" and "d" in prefix_lower:
            has_applicable_digit = True
        elif ch in "12345" and any(v in prefix_lower for v in "aeiouy"):
            has_applicable_digit = True
        else:
            # A digit that cannot apply to any preceding Vietnamese char (e.g. 'h2o' or 'x2')
            # Wait: allow repeated tone/modifier typos like 'tiet611' or 'kho7a7n5' if at least
            # one vowel/d exists in prefix, otherwise reject.
            if not any(v in prefix_lower for v in "aeiouyd"):
                return False

    if not has_applicable_digit:
        return False

    # Guard against short ambiguous 1-vowel + 1-digit codes (like 'a1', 'e2', 'o2', 'c2')
    # unless it's a clear Vietnamese modifier (6/7/8/9) or multi-digit VNI (e.g. 'a61', 'o75')
    if len(letters_lower) <= 2 and len(digits) == 1 and digits[0] in "12345":
        return False

    return True


def _decode_vni_token(token: str) -> str:
    """
    Decodes a VNI token into accented Vietnamese.
    Invalid or redundant digits are discarded.

    Examples:
      "tiet611"  → "tiết"   (6→ê, 1→acute, second 1 is discarded)
      "kho7a7n5" → "khoản"  (7→ơ, second 7→ư is invalid and discarded, 5→dot is invalid on 'n')
      "vie65t"   → "việt"   (6→ê, 5→dot)
      "d9"       → "đ"
    """
    if not _is_vni_token(token):
        return token

    lead, core, trail = _strip_edge_punct(token)
    output: list[str] = []
    tone_applied = False  # Each syllable can receive at most 1 tone mark

    for ch in core:
        if not ch.isdigit():
            output.append(ch)
            continue

        digit = ch

        if digit == '6':
            # Circumflex: find the nearest vowel from right-to-left
            for j in range(len(output) - 1, -1, -1):
                if output[j] in _VNI_CIRCUMFLEX:
                    output[j] = _VNI_CIRCUMFLEX[output[j]]
                    break

        elif digit == '7':
            # Horn
            for j in range(len(output) - 1, -1, -1):
                if output[j] in _VNI_HORN:
                    output[j] = _VNI_HORN[output[j]]
                    break

        elif digit == '8':
            # Breve
            for j in range(len(output) - 1, -1, -1):
                if output[j] in _VNI_BREVE:
                    output[j] = _VNI_BREVE[output[j]]
                    break

        elif digit == '9':
            # Stroke
            for j in range(len(output) - 1, -1, -1):
                if output[j].lower() == 'd':
                    output[j] = 'Đ' if output[j].isupper() else 'đ'
                    break

        elif digit in '12345':
            # Tone mark
            if not tone_applied:
                # Apply tone mark to the nearest vowel from right-to-left
                for j in range(len(output) - 1, -1, -1):
                    key = (output[j], digit)
                    if key in _VNI_TONES:
                        output[j] = _VNI_TONES[key]
                        tone_applied = True
                        break

        # Digit '0' (clear mark) — rarely used in chats, skipped

    return f"{lead}{''.join(output)}{trail}"


def _sentence_is_predominantly_english(text: str) -> bool:
    """Returns True when the sentence is clearly English with no Vietnamese markers."""
    if _VIET_DIACRITICS_RE.search(text):
        return False
    words = [w.lower() for w in re.findall(r"[A-Za-z]+", text)]
    if not words:
        return False
    en_hits = sum(
        1 for w in words
        if w in _ENGLISH_COMMON_WORDS
        or bool(re.search(r"[fjwz]", w))
        or (len(w) >= 5 and bool(_ENGLISH_SUFFIX_RE.search(w)))
    )
    vi_hits = sum(1 for w in words if w in _VIET_UNAMBIGUOUS_WORDS)
    return en_hits >= 1 and vi_hits == 0


def decode_vni(text: str) -> Tuple[str, bool]:
    """
    Decodes the entire sentence: splits tokens, decodes each token if it is VNI.
    Skips VNI decoding on predominantly English sentences unless unambiguous
    multi-digit Vietnamese VNI tokens are present.

    Returns:
        (decoded_text, was_changed)
    """
    tokens = text.split(' ')
    is_english = _sentence_is_predominantly_english(text)

    decoded_tokens = []
    for t in tokens:
        if is_english:
            # In an English sentence, never VNI-decode tokens (prevents corrupting
            # technical terms/formulas that happen to resemble short syllables)
            decoded_tokens.append(t)
        else:
            decoded_tokens.append(_decode_vni_token(t))

    decoded = ' '.join(decoded_tokens)
    changed = decoded != text
    if changed:
        logger.info(f"[VNI] '{text}' → '{decoded}'")
    return decoded, changed


# ─── Diacritic heuristic (for LLM fallback) ──────────────────────────────────

_VIET_DIACRITICS_RE = re.compile(
    r'[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ'
    r'ÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ]'
)


def _diacritics_ratio(text: str) -> float:
    chars = re.sub(r'\s+', '', text)
    if not chars:
        return 1.0
    return len(_VIET_DIACRITICS_RE.findall(text)) / len(chars)


def _needs_llm_spellcheck(text: str) -> bool:
    """Detects accentless Vietnamese text (not English/formulas) needing LLM diacritic restoration."""
    words = text.strip().split()
    if len(words) < 2:
        return False
    # Already has sufficient Vietnamese diacritics
    if _diacritics_ratio(text) >= 0.08:
        return False

    alpha_words = [w.lower() for w in re.findall(r"[A-Za-z]+", text)]
    if len(alpha_words) < 2:
        return False

    en_hits = sum(
        1 for w in alpha_words
        if w in _ENGLISH_COMMON_WORDS
        or bool(re.search(r"[fjwz]", w))
        or (len(w) >= 5 and bool(_ENGLISH_SUFFIX_RE.search(w)))
    )
    vi_hits = sum(1 for w in alpha_words if w in _VIET_UNAMBIGUOUS_WORDS)

    # Never spellcheck English or predominantly English queries
    if vi_hits == 0:
        return False
    if en_hits > vi_hits:
        return False

    # Require strong Vietnamese lexical + phonotactic evidence
    valid_syllables = sum(1 for w in alpha_words if _VIET_SYLLABLE_RE.fullmatch(w))
    syllable_ratio = valid_syllables / len(alpha_words)

    if vi_hits >= 2 and syllable_ratio >= 0.55:
        return True
    if vi_hits >= 1 and en_hits == 0 and syllable_ratio >= 0.85 and len(alpha_words) <= 4:
        return True
    return False


# ─── LLM spellcheck (conservative) ───────────────────────────────────────────

def _tokenize(text: str) -> list[str]:
    return re.findall(r'\S+', text)


def _validate_correction(original: str, corrected: str) -> bool:
    """Validates that LLM does not over-correct (adding words, losing numbers)."""
    orig_tokens  = _tokenize(original)
    corr_tokens  = _tokenize(corrected)
    # Word count check: max +1 (in case attached words were split)
    if len(corr_tokens) > len(orig_tokens) + 1:
        logger.warning(f"[Normalizer] Over-correction: {len(orig_tokens)}→{len(corr_tokens)} tokens. Rollback.")
        return False
    # Numbers must be preserved
    digits_in_orig = re.findall(r'\d+', original)
    digits_in_corr = re.findall(r'\d+', corrected)
    for d in digits_in_orig:
        if d not in digits_in_corr:
            logger.warning(f"[Normalizer] Number '{d}' lost in correction. Rollback.")
            return False
    # Length check
    if len(corrected) > len(original) * 2:
        logger.warning("[Normalizer] Corrected text too long. Rollback.")
        return False
    return True


def _llm_spellcheck(query: str, llm) -> Tuple[str, bool]:
    """LLM is only allowed to add diacritics, NOT add/remove words."""
    from langchain_core.prompts import ChatPromptTemplate
    from langchain_core.output_parsers import StrOutputParser

    prompt = ChatPromptTemplate.from_template(
        "Bạn là công cụ sửa lỗi chính tả tiếng Việt.\n"
        "Nhiệm vụ DUY NHẤT: thêm dấu thanh còn thiếu vào các từ đã có.\n\n"
        "QUY TẮC TUYỆT ĐỐI:\n"
        "1. KHÔNG thêm từ mới. KHÔNG xóa từ. Chỉ sửa dấu.\n"
        "2. Số, mã code, ký hiệu → GIỮ NGUYÊN hoàn toàn.\n"
        "3. Kết quả phải có đúng {word_count} từ (±1 nếu tách từ dính).\n"
        "4. CHỈ trả về câu đã sửa, KHÔNG giải thích.\n\n"
        "Ví dụ:\n"
        "  may tinh hoc sau  →  máy tính học sâu\n"
        "  ky thuat dien tu  →  kỹ thuật điện tử\n\n"
        "Câu cần sửa: {query}\n"
        "Câu đã sửa:"
    )
    chain = prompt | llm | StrOutputParser()
    try:
        corrected = chain.invoke({
            "query": query,
            "word_count": len(_tokenize(query)),
        }).strip().strip('"').strip("'")
        # Extract first line (preventing LLM from appending explanations)
        corrected = corrected.split('\n')[0].strip()
        if not corrected or not _validate_correction(query, corrected):
            return query, False
        changed = corrected.lower() != query.lower()
        return corrected, changed
    except Exception as e:
        logger.error(f"[Normalizer] LLM spellcheck failed: {e}")
        return query, False


# ─── Public API ───────────────────────────────────────────────────────────────

def normalize_query(query: str, llm, force: bool = False) -> Tuple[str, bool]:
    """
    Normalizes a query using a 2-step pipeline:
      1. VNI decode (deterministic, does not call LLM)
      2. LLM spellcheck (only if text is still missing diacritics after step 1)

    Args:
        query:  Original query from user.
        llm:    ChatOllama instance.
        force:  Skip heuristics (used for testing).

    Returns:
        (final_query, was_corrected)
    """
    original = query
    was_corrected = False

    # ── Step 1: VNI decode ──
    decoded, vni_changed = decode_vni(query)
    if vni_changed:
        query = decoded
        was_corrected = True
        logger.info(f"[Normalizer] VNI decoded: '{original}' → '{query}'")

    # ── Step 2: LLM spellcheck (if text still lacks diacritics) ──
    if force or _needs_llm_spellcheck(query):
        logger.info(f"[Normalizer] LLM spellcheck triggered for: '{query}'")
        corrected, llm_changed = _llm_spellcheck(query, llm)
        if llm_changed:
            query = corrected
            was_corrected = True
            logger.info(f"[Normalizer] LLM corrected: '{decoded}' → '{query}'")

    if was_corrected:
        logger.info(f"[Normalizer] Final: '{original}' → '{query}'")

    return query, was_corrected
