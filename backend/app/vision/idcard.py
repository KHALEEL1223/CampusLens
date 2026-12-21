"""Read student details from an ID card photo (offline OCR with RapidOCR / PP-OCR models).

Handles the common Indian college/school layouts:
  "Name : Aisha Khan"   |   "NAME" on one line and the value below   |   value right of label
Unknown layouts still return all text lines so the admin can fix fields in the form.
"""
from __future__ import annotations

import re
from datetime import date, datetime

import cv2
import numpy as np

_ocr = None


def _engine():
    global _ocr
    if _ocr is None:
        from rapidocr_onnxruntime import RapidOCR
        _ocr = RapidOCR()
    return _ocr


FIELDS = {
    "reg_no": r"(reg(istration|ister)?\.?\s*(no|number|num)?|roll\s*(no|number)?|admission\s*(no|number)?|enrol+(ment)?\s*(no|number)?|usn|student\s*id|id\s*(no|number)|prn|uid)",
    "name": r"(student'?s?\s*name|name\s*of\s*(the\s*)?student|name)",
    "dob": r"(d\.?\s*o\.?\s*b\.?|date\s*of\s*birth|birth\s*date|born)",
    "age": r"(age)",
    "gender": r"(gender|sex)",
    "department": r"(dept\.?|department|branch|course|programme|program|stream|class|std|standard|grade|section|year)",
    "blood_group": r"(blood\s*(group|grp)?|b\.?\s*g\.?)",
    "phone": r"(mobile|mob\.?|phone|ph\.?|contact|cell)",
    "guardian_name": r"(father'?s?\s*name|mother'?s?\s*name|guardian'?s?\s*name|parent'?s?\s*name|f\.?\s*name|s/o|d/o|c/o)",
    "address": r"(address|addr\.?|residence)",
    "valid_till": r"(valid\s*(till|upto|up\s*to|until|thru)?|validity|expiry|exp\.?)",
}
LABEL_RE = {k: re.compile(r"^\s*" + v + r"\b\s*[:\-.=]?\s*", re.I) for k, v in FIELDS.items()}
ORDER = ["guardian_name", "reg_no", "dob", "blood_group", "valid_till", "phone", "address",
         "gender", "age", "department", "name"]
BLOOD_RE = re.compile(r"\b(A|B|AB|O)\s*[+-]?\s*(ve|\+|-|positive|negative)?\b", re.I)
DATE_RE = re.compile(r"(\d{1,2})[./\- ](\d{1,2}|[A-Za-z]{3,9})[./\- ](\d{2,4})")
PHONE_RE = re.compile(r"(\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}")
REG_RE = re.compile(r"\b(?=[A-Z0-9/\-]*\d)[A-Z0-9][A-Z0-9/\-]{5,}\b")


def parse_date(s: str) -> date | None:
    m = DATE_RE.search(s)
    if not m:
        return None
    d, mo, y = m.groups()
    y = int(y)
    if y < 100:
        y += 2000 if y < 40 else 1900
    try:
        mon = int(mo)
    except ValueError:
        try:
            mon = datetime.strptime(mo[:3].title(), "%b").month
        except ValueError:
            return None
    try:
        return date(y, mon, int(d))
    except ValueError:
        try:
            return date(y, int(d), mon)  # mm/dd fallback
        except ValueError:
            return None


def age_from(dob: date | None, today: date | None = None) -> int | None:
    if not dob:
        return None
    t = today or date.today()
    return t.year - dob.year - ((t.month, t.day) < (dob.month, dob.day))


def _lines(result) -> list[dict]:
    """Group OCR boxes into reading-order lines."""
    items = []
    for box, text, score in result or []:
        b = np.array(box, np.float32)
        items.append({"text": text.strip(), "score": float(score), "x": float(b[:, 0].min()),
                      "x2": float(b[:, 0].max()), "y": float(b[:, 1].mean()), "h": float(b[:, 1].max() - b[:, 1].min())})
    items.sort(key=lambda i: (i["y"], i["x"]))
    lines: list[list[dict]] = []
    for it in items:
        if lines and abs(lines[-1][0]["y"] - it["y"]) < 0.55 * max(it["h"], lines[-1][0]["h"]):
            lines[-1].append(it)
        else:
            lines.append([it])
    out = []
    for ln in lines:
        ln.sort(key=lambda i: i["x"])
        out.append({"parts": [p["text"] for p in ln], "text": " ".join(p["text"] for p in ln),
                    "h": max(p["h"] for p in ln), "score": float(np.mean([p["score"] for p in ln]))})
    return out


def _clean(v: str) -> str:
    return re.sub(r"^[\s:\-.=]+|[\s:]+$", "", v).strip()


def parse_fields(lines: list[dict]) -> dict:
    fields: dict = {}
    conf: dict = {}
    used = set()
    for idx, ln in enumerate(lines):
        text = ln["text"]
        for key in ORDER:
            if key in fields:
                continue
            m = LABEL_RE[key].match(text)
            if not m:
                continue
            # "Name" must not swallow "Father's name" etc. (handled by ORDER) and must be a label, not a word
            value = _clean(text[m.end():])
            if not value and len(ln["parts"]) > 1:
                value = _clean(" ".join(ln["parts"][1:]))
            if not value and idx + 1 < len(lines) and idx + 1 not in used:
                nxt = lines[idx + 1]["text"]
                if not any(LABEL_RE[k].match(nxt) for k in ORDER):
                    value = _clean(nxt)
                    used.add(idx + 1)
            if value:
                fields[key] = value
                conf[key] = round(ln["score"], 2)
                used.add(idx)
            break

    all_text = "\n".join(l["text"] for l in lines)
    # Fallbacks by pattern when a label was missing
    if "dob" not in fields:
        for l in lines:
            if parse_date(l["text"]) and not re.search(r"valid|exp|issue", l["text"], re.I):
                fields["dob"] = l["text"]; conf["dob"] = 0.5; break
    if "phone" not in fields:
        m = PHONE_RE.search(all_text)
        if m:
            fields["phone"] = m.group(0); conf["phone"] = 0.5
    if "reg_no" not in fields:
        for l in lines:
            m = REG_RE.search(l["text"].upper())
            if m and not PHONE_RE.search(l["text"]) and not DATE_RE.search(l["text"]):
                fields["reg_no"] = m.group(0); conf["reg_no"] = 0.4; break
    if "name" not in fields:
        # tallest alphabetic line that isn't the institute header (usually line 0-1)
        cand = [(l["h"], i, l["text"]) for i, l in enumerate(lines)
                if i not in used and i > 0 and re.fullmatch(r"[A-Za-z. ]{4,40}", l["text"])
                and not re.search(r"college|school|university|institute|identity|card|academy", l["text"], re.I)]
        if cand:
            fields["name"] = max(cand)[2].title(); conf["name"] = 0.35

    # Normalise values
    if "name" in fields:
        fields["name"] = re.sub(r"\s+", " ", fields["name"]).strip().title()
    if "guardian_name" in fields:
        fields["guardian_name"] = fields["guardian_name"].title()
    if "dob" in fields:
        d = parse_date(fields["dob"])
        fields["dob"] = d.isoformat() if d else None
        if d:
            fields["age"] = age_from(d)
    if "age" in fields and isinstance(fields["age"], str):
        m = re.search(r"\d{1,2}", fields["age"])
        fields["age"] = int(m.group(0)) if m else None
    if "blood_group" in fields:
        raw = fields["blood_group"].upper().replace("0", "O").replace(" ", "")
        m = re.search(r"(AB|A|B|O)", raw)
        if m:
            neg = "-" in raw[m.end():] or "NEG" in raw or "−" in raw
            fields["blood_group"] = m.group(1) + ("-" if neg else "+")
    if "department" in fields:
        fields["department"] = re.sub(r"\bA[l1|]\b", "AI", fields["department"])
    if "phone" in fields:
        digits = re.sub(r"\D", "", fields["phone"])
        fields["phone"] = digits[-10:] if len(digits) >= 10 else fields["phone"]
    if "reg_no" in fields:
        fields["reg_no"] = re.sub(r"\s+", "", fields["reg_no"]).upper()
    if "gender" in fields:
        g = fields["gender"].lower()
        fields["gender"] = "Female" if g.startswith("f") else "Male" if g.startswith("m") else fields["gender"]
    return {"fields": {k: v for k, v in fields.items() if v not in (None, "")}, "confidence": conf}


def read_id_card(img_bgr: np.ndarray) -> dict:
    h, w = img_bgr.shape[:2]
    scale = 1600 / max(h, w)
    if scale < 1 or max(h, w) < 900:
        img_bgr = cv2.resize(img_bgr, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC if scale > 1 else cv2.INTER_AREA)
    result, _ = _engine()(img_bgr)
    lines = _lines(result)
    parsed = parse_fields(lines)
    parsed["lines"] = [l["text"] for l in lines]
    return parsed
