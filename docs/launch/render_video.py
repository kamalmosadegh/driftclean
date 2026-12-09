#!/usr/bin/env python3
"""Render the DriftClean 30s launch video from REAL CLI output.

Every line of terminal text on screen is verbatim output of the real CLI
(`npx driftclean --demo` and `npx driftclean --demo --fix-plan`, run via
`npm link` while the npm registry publish is blocked on login) or verbatim
content of the real demo fixture files. Nothing is mocked: the score,
findings, fix plan and 5 -> 69 projection are the tool's own measured
output. Voiceover segments (vo-*.mp3, TTS speed 135) set the shot
boundaries; total 30.31s.

Frames: 1280x720 @ 30fps, Pillow-rendered, assembled with ffmpeg.
"""
import math
import os
import textwrap

from PIL import Image, ImageDraw, ImageFont

W, H, FPS = 1280, 720, 30
OUT = "/tmp/driftclean-video/frames"
os.makedirs(OUT, exist_ok=True)

BG = (13, 17, 23)
PANEL = (22, 27, 34)
BORDER = (48, 54, 61)
TEXT = (230, 237, 243)
DIM = (139, 148, 158)
GREEN = (63, 185, 80)
RED = (248, 81, 73)
YELLOW = (210, 153, 34)
PURPLE = (188, 140, 255)
CYAN = (57, 197, 207)
ORANGE = (218, 123, 51)

MONO = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"
MONO_B = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"
SANS = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
SANS_B = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


def font(path, size):
    return ImageFont.truetype(path, size)


def base():
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    return img, d


def privacy(d):
    f = font(MONO, 15)
    t = "Local-only · No code leaves your machine · No API key"
    tw = d.textlength(t, font=f)
    d.text(((W - tw) / 2, H - 34), t, font=f, fill=DIM)


def caption(d, text):
    """Bottom caption pill (sound-off readability)."""
    f = font(SANS_B, 26)
    tw = d.textlength(text, font=f)
    pad_x, pad_y = 22, 10
    x0 = (W - tw) / 2 - pad_x
    y0 = H - 108
    d.rounded_rectangle([x0, y0, x0 + tw + 2 * pad_x, y0 + 26 + 2 * pad_y],
                        radius=10, fill=(0, 0, 0))
    d.text(((W - tw) / 2, y0 + pad_y), text, font=f, fill=(255, 255, 255))


def term_line(d, y, parts, size=21, x=48):
    """parts: list of (text, font, color)."""
    cx = x
    for text, fnt, col in parts:
        d.text((cx, y), text, font=fnt, fill=col)
        cx += d.textlength(text, font=fnt)
    return cx


def wrap(text, width):
    return textwrap.wrap(text, width=width, break_long_words=False,
                         break_on_hyphens=False) or [""]


# ---------------------------------------------------------------- shots
# Segment durations (measured from TTS, speed 135): total 30.31s
SEG = [4.08, 6.30, 8.22, 7.78, 3.93]
BOUNDS = [0.0]
for s in SEG:
    BOUNDS.append(BOUNDS[-1] + s)
TOTAL = BOUNDS[-1]
NFRAMES = int(math.ceil(TOTAL * FPS))

# Real fixture excerpts (verbatim, truncated to fit panels)
PANELS = [
    ("src/billing.ts", [
        "// Same job as formatInvoiceRow",
        "// in invoice.ts — renamed",
        "// identifiers, different tax rate.",
        "export function formatBillingEntry(entryItem: any) {",
        '  if (!entryItem || typeof entryItem !== "object") {',
        '    throw new TypeError("Invalid billing entry payload");',
        "  }",
        "  const baseCents = Math.round(Number(entryItem.unitPrice || 0)",
        "    * Number(entryItem.quantity || 1) * 100);",
        "  const vatCents = Math.round(baseCents",
        "    * Number(entryItem.taxRate || 0.15));",
        "  ...",
    ]),
    ("src/invoice.ts", [
        "// Demo fixture — deliberately drifted,",
        "// so the demo shows a clear before/after.",
        "// Clone of formatInvoiceRow in billing.ts",
        "// (same structure, renamed identifiers).",
        "export function formatInvoiceRow(rowData: any) {",
        '  if (!rowData || typeof rowData !== "object") {',
        '    throw new TypeError("Missing invoice row object");',
        "  }",
        "  const subtotalCents = Math.round(Number(rowData.unitPrice || 0)",
        "    * Number(rowData.quantity || 1) * 100);",
        "  const taxCents = Math.round(subtotalCents",
        "    * Number(rowData.taxRate || 0.0825));",
        "  ...",
    ]),
    ("src/invoice.py", [
        '"""Python side of the demo fixture:',
        "a clone + a dead export, in Python.\"\"\"",
        "",
        "def format_invoice_row(row):",
        "    if not row or not isinstance(row, dict):",
        '        raise TypeError("Missing invoice row object")',
        "    subtotal = round(float(row.get(\"unit_price\", 0))",
        "        * float(row.get(\"quantity\", 1)) * 100)",
        "    tax = round(subtotal",
        "        * float(row.get(\"tax_rate\", 0.0825)))",
        "    discount = min(subtotal,",
        "        round(float(row.get(\"discount\", 0)) * 100))",
        "    ...",
    ]),
]

DEMO_LINES = [
    ("DriftClean v0.1.0  AI-agent drift auditor", TEXT),
    ("Local-only · no code leaves this machine · no API key · zero-config", DIM),
    ("────────────────────────────────────────────────────────────────────────", DIM),
    ("  Drift Score: 5/100 (F)   Files: 4   Functions: 5   Sessions: 1", None),  # score line, special
    ("  Clones: 1 groups (1 ≥3×, 0 2×) · Near: 0 · Semantic: 0   Dead exports: 8 · Internal-only: 2", TEXT),
    ("  Agent habits: 1/2 (50%) new functions & 1/2 (50%) writes before any search", TEXT),
    ("  Fix plan: 1 merge candidates · 6 safe deletes — see --fix-plan", TEXT),
    ("────────────────────────────────────────────────────────────────────────", DIM),
    ("Done in 0.1s · Local-only · no code leaves this machine · no API key · zero-config", DIM),
    ("Before → after (demo): Drift Score 5 → 69 if the fix plan is applied (projected, not measured).", TEXT),
]

FINDINGS = [
    ("[CRIT]", RED, " DRIFT-01  src/billing.ts  [formatBillingEntry: 3x (112 tokens)]"),
    ('         Function "formatBillingEntry" has 3 identical structural copies across 3 files', DIM),
    ("[HIGH]", YELLOW, " DRIFT-06  src/billing.ts  [export runConsumer (0 callers)]"),
    ('         Exported symbol "runConsumer" in src/billing.ts has 0 cross-file references and 0 internal calls', DIM),
    ("[HIGH]", YELLOW, " DRIFT-06  src/invoice.py  [export format_invoice_row (0 callers)]"),
    ("[HIGH]", YELLOW, " DRIFT-06  src/invoice.ts  [export formatInvoiceRow (0 callers)]"),
    ("[LOW ]", PURPLE, " DRIFT-07  src/invoice.ts  [export usedOnlyHere (internal-only)]"),
]

FIXPLAN = [
    ("MERGE", GREEN, "  formatOrderLine → keep in src/order.ts"),
    ("       Most-imported / shortest canonical home among 3 files; import it", DIM),
    ("       from here instead of copying it. — deduplicate src/billing.ts,", DIM),
    ("       src/invoice.ts (~32 lines)", DIM),
    ("DELETE", RED, "  [high] runConsumer in src/billing.ts"),
    ("DELETE", RED, "  [medium] format_invoice_row in src/invoice.py"),
    ("DELETE", RED, "  [medium] format_billing_entry in src/invoice.py"),
    ("DELETE", RED, "  [medium] orphan_helper in src/invoice.py"),
    ("DELETE", RED, "  [high] trulyDeadHelper in src/invoice.ts"),
    ("DELETE", RED, "  [high] computeSummary in src/invoice.ts"),
]


def draw_panels(d):
    pw, ph, gap = 392, 470, 20
    x0 = (W - (3 * pw + 2 * gap)) / 2
    y0 = 84
    f_head = font(MONO_B, 19)
    f_body = font(MONO, 15)
    for i, (name, lines) in enumerate(PANELS):
        x = x0 + i * (pw + gap)
        d.rounded_rectangle([x, y0, x + pw, y0 + ph], radius=8,
                            fill=PANEL, outline=BORDER, width=1)
        d.text((x + 14, y0 + 12), name, font=f_head, fill=CYAN)
        d.line([x + 14, y0 + 46, x + pw - 14, y0 + 46], fill=BORDER, width=1)
        yy = y0 + 60
        for ln in lines:
            col = YELLOW if ln.startswith("export function") or ln.startswith("def ") else TEXT
            for piece in wrap(ln, 40):
                d.text((x + 14, yy), piece, font=f_body, fill=col)
                yy += 22
    f = font(SANS_B, 30)
    t = "The same helper, written three times."
    tw = d.textlength(t, font=f)
    d.text(((W - tw) / 2, 30), t, font=f, fill=TEXT)


def render_frame(idx):
    t = idx / FPS
    img, d = base()
    fb = lambda s: font(MONO_B, s)
    fm = lambda s: font(MONO, s)

    if t < BOUNDS[1]:
        # Shot 1: three near-identical helpers (fade in)
        alpha = min(1.0, t / 0.5)
        draw_panels(d)
        caption(d, "Your agent is fast. It copies code too.")
    elif t < BOUNDS[2]:
        # Shot 2: type the command, output streams in
        st = t - BOUNDS[1]
        cmd = "npx driftclean --demo"
        typed = cmd[: max(0, int(st / 0.09))]
        term_line(d, 90, [("$ ", fb(21), GREEN), (typed, fm(21), TEXT)])
        if st > len(cmd) * 0.09 + 0.3:
            ot = st - len(cmd) * 0.09 - 0.3
            nlines = min(len(DEMO_LINES), int(ot / 0.45) + 1)
            y = 140
            for j in range(nlines):
                text, col = DEMO_LINES[j]
                if col is None:  # score line with red score
                    term_line(d, y, [
                        ("  Drift Score: ", fb(21), TEXT),
                        ("5/100 (F)", fb(21), RED),
                        ("   Files: 4   Functions: 5   Sessions: 1", fm(21), TEXT),
                    ])
                else:
                    for piece in wrap(text, 84):
                        d.text((48, y), piece, font=fm(19), fill=col)
                        y += 26
                    y -= 26
                y += 30
        caption(d, "npx driftclean .")
    elif t < BOUNDS[3]:
        st = t - BOUNDS[2]
        if st < 4.10:
            # Shot 3a: big score reveal
            p = min(1.0, st / 0.4)
            size = int(64 * (0.85 + 0.15 * p))
            f = font(MONO_B, size)
            t1 = "Drift Score: "
            t2 = "5/100"
            t3 = " (F)"
            w = d.textlength(t1 + t2 + t3, font=f)
            x = (W - w) / 2
            y = 250
            d.text((x, y), t1, font=f, fill=TEXT)
            x += d.textlength(t1, font=f)
            d.text((x, y), t2, font=f, fill=RED)
            x += d.textlength(t2, font=f)
            d.text((x, y), t3, font=f, fill=RED)
            f2 = font(SANS, 26)
            s = "4 files · 5 functions · 1 transcript"
            d.text(((W - d.textlength(s, font=f2)) / 2, y + 150), s, font=f2, fill=DIM)
            caption(d, "Drift Score: 5/100")
        else:
            # Shot 3b: findings
            ft = st - 4.10
            y = 110
            d.text((48, 60), "TOP FINDINGS", font=fb(24), fill=TEXT)
            n = min(len(FINDINGS), int(ft / 0.5) + 1)
            for j in range(n):
                entry = FINDINGS[j]
                if len(entry) == 2:
                    d.text((48, y), entry[0], font=fm(19), fill=entry[1])
                else:
                    tag, col, rest = entry
                    term_line(d, y, [(tag, fb(19), col), (rest, fm(19), TEXT)])
                y += 32
            caption(d, "1 clone · 8 dead exports · 50% blind writes")
    elif t < BOUNDS[4]:
        st = t - BOUNDS[3]
        if st < 3.90:
            # Shot 4a: fix plan
            d.text((48, 60), "Safe fix plan (proposal — nothing changed)", font=fb(24), fill=TEXT)
            n = min(len(FIXPLAN), int(st / 0.45) + 1)
            y = 120
            for j in range(n):
                entry = FIXPLAN[j]
                if len(entry) == 2:
                    d.text((48, y), entry[0], font=fm(19), fill=entry[1])
                else:
                    tag, col, rest = entry
                    term_line(d, y, [(tag, fb(19), col), (rest, fm(19), TEXT)])
                y += 32
            caption(d, "Fix plan: 1 merge · 6 safe deletes")
        else:
            # Shot 4b: before -> after
            p = min(1.0, (st - 3.90) / 0.4)
            size = int(72 * (0.85 + 0.15 * p))
            f = font(MONO_B, size)
            t1, t2, t3 = "5 ", "→ 69", " (projected)"
            w = d.textlength(t1 + t2 + t3, font=f)
            x = (W - w) / 2
            y = 250
            d.text((x, y), t1, font=f, fill=RED)
            x += d.textlength(t1, font=f)
            d.text((x, y), t2, font=f, fill=GREEN)
            x += d.textlength(t2, font=f)
            d.text((x, y), t3, font=f, fill=TEXT)
            f2 = font(SANS, 26)
            s = "Before → after, if the fix plan is applied"
            d.text(((W - d.textlength(s, font=f2)) / 2, y + 130), s, font=f2, fill=DIM)
            caption(d, "Before → after: 5 → 69 (projected)")
    else:
        # Shot 5: CTA
        st = t - BOUNDS[4]
        term_line(d, 200, [("$ ", fb(24), GREEN), ("npx driftclean .", fm(24), TEXT)])
        f = font(MONO_B, 92)
        s = "DriftClean"
        d.text(((W - d.textlength(s, font=f)) / 2, 300), s, font=f, fill=TEXT)
        f2 = font(SANS, 30)
        s2 = "Local only."
        d.text(((W - d.textlength(s2, font=f2)) / 2, 440), s2, font=f2, fill=DIM)
        caption(d, "Try it: npx driftclean . · Local only")

    privacy(d)
    img.save(f"{OUT}/f{idx:05d}.png")


for i in range(NFRAMES):
    render_frame(i)
print(f"rendered {NFRAMES} frames, {TOTAL:.2f}s @ {FPS}fps")
