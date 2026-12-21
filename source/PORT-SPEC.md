# APlusPaperGen — Port Spec (legacy → React)

Source of truth: `~/workspace/paper-generator-repo/index.html` (2,988 lines, single-file; no Firebase SDK). Line refs below are to that file. Copy `PAIRING`/`GENERIC_PATTERNS` verbatim into a TS module — do not re-derive counts from prose.

## 1. Board Pattern / Pairing Scheme 2027

### Data structures (where defined)
- `distObj(s)` + `rng(s)` — L2126-2127, helpers immediately before the tables.
- `const PAIRING` — L2128-2155. Key: `'<class>:<subject-key>'`, subject-key ∈ `physics|chemistry|biology|mathematics|computer|general science|islamiyat|pakistan`. 25 entries (see §1.3). Note: no `9:pakistan`, `11:pakistan`, `12:islamiyat`, `9/11/12:general science` (only `9:`+`10:general science`), no English/Urdu/Tarjuma here.
- `const GENERIC_PATTERNS` — L2157-2169. Keys: `english9, english10, urdu9, urdu10, tarjuma, english11, english12, urdu11, urdu12, science9, science11` (lesson/grammar subjects + fallback).
- Pattern tuple: `[totalMarks, timeString, sections[]]`.
- Section tuple: `[label, type, attempt, marksEach, dist?, givenCount?]` where `type ∈ mcq|short|long`. Section marks = `attempt × marksEach`; Σ sections = `totalMarks` for every entry (verified).
- `dist` grammar:
  - mcq/short: `"ch:count,ch:count"` — that many printed questions from each chapter. Σ counts = printed/given count (≥ attempt, e.g. short any 5 of 8).
  - long paired: `"a+b;a+b"` — each `;` item is ONE full long question; part (a) from chapter-expr `a`, part (b) from `b`. Printed parts = 2 × items.
  - long single: `"1;3;6|9"` — each `;` item is a whole long question from that chapter-expr (no a/b split, full `marksEach`).
  - chapter-expr: `7` single, `7|10` either, `1-3` inclusive range (`rng()` expands; part (b) excludes part (a)'s actual chapter via `excludeCh`).
  - `dist = null` (generic only): no chapter constraint; printed count = `givenCount` (6th element) if present, else `attempt` for mcq, else `ceil(attempt×1.5)`.
- `patternFor()` — L2170-2177. Resolution order (substring match on lower-cased subject, class as string): try `physics, chemistry, biology, mathematics, computer, general science, islamiyat, pakistan` in that order → `PAIRING[class:key]` if exists; else `english`→`GENERIC_PATTERNS['english'+class]`, exact `urdu`→`urdu<class>`, `tarjuma`→`tarjuma` (same all classes); else fallback `science9` (class 9/10) / `science11` (11/12). Consequences: ICT/Civics/Home Economics/etc. in 9/10 get `science9` (60 marks), in 11/12 get `science11` (85); `Computer Science & Entrepreneurship` matches `computer`; `Pakistan Studies` matches `pakistan` only in 10/12 (9/11 would fall through to science fallback — not offered there).
- `boardSections` (global, L2191): output of a generation — `{label,type,attempt,each,ids,prefixes,paired,partA,partB}[]`. Paper total when board mode = `Σ attempt×each` (not printed count). Cleared on class/subject/medium change, manual pick, Auto Pick, Smart toggle removing picks.
- `MARKS` — L598: `{mcq:1, short:2, long:4, quick_check:2}` (own-pattern only; `long` = per-part, user-editable, persisted `pgTypeMarks`). Board Pattern ignores `MARKS` and uses section `marksEach`.
- `splitFull(full)` — L623: paired-long part marks: `9→[4,5]`, `10→[5,5]`, `8→[4,4]`, else `[floor(full/2), full−floor(full/2)]`.

### Quarter / Half / 75% / Full handling
- UI: `#boardPortion` select L369-373, values `25|50|75|100` (default 100), labels Quarter Book (25%) / Half Book (50%) / 75% Book / Full Book (100%).
- `boardPortionChapters()` L2197-2204: pool = `mediumPool()` minus `Past Paper Questions`/`Model Paper Questions`; `order = chapterOrder(class,subject)` filtered to chapters present in pool (so Smart Syllabus / medium can shrink the denominator); `count = max(1, ceil(order.length × pct/100))`; `allowed = order.slice(0,count)` — always the FIRST chapters in book order, never a chapter subset picker. Label + `Chapters first–last` shown by `boardPortionInfo()`.
- `boardPattern()` L2211+: pattern (counts/marks/time) is UNCHANGED at every portion — a Quarter test is still a full-marks board paper; only the candidate pool `p` is restricted to `allowed` chapters. Chapter `dist` targets outside the portion simply fail their exact-chapter tier and fall back (see take() tiers below), so portion papers are approximate by design.
- `chapterOrder(cls,subj)` L884: sorted unique `chapter_no` from BANK for class+subject excluding Past/Model sections, cached by BANK length. Free chapter = first `CFG.freeChapters||1` of this order.

### Generation algorithm (`boardPattern()` + inner `take()`)
1. Gate first: `boardAllowed()` L905 — true iff `premiumFor(selClass)` OR `boardUnlocked` has `class|subject` (Play rewarded-ad session unlock) OR every chapter in `chapterOrder` is unlocked (free/premium/session). Else `requestBoardUnlock()` L912: website (`!PLAY_MODE`) or already-Premium-any-package → Premium page; Play non-premium → rewarded ad (`pendingBoardKey`). Re-checked in `generate()` before rendering.
2. Pool: `mediumPool()` (class+subject+medium; Smart-excluded removed; bilingual `Both` merges Urdu text onto English rows) minus Past/Model, then portion filter. Own questions (`q.own`) survive the pick reset.
3. Per section, in table order:
   - long with dist: for each `;` item, for each `+` part: `take('long', rng(part), excludeCh = part-a chapter for part b)`. Prefix `Q.<n> (a|b) [Ch <actual>] (<partMarks> marks)`; `n` = first `Q.(\d+)` in label + item index. Single (no `+`): prefix `Q.<n> [Ch <actual>] (<each> marks)`.
   - mcq/short with dist: chapters ascending; `count` × `take(type,[ch], prefer=all dist chapters)`.
   - dist null: `given` × `take(type, all chapters present in pool)`.
4. `take()` tiers (first non-empty tier wins, subject to exercise rules): exact type+chapter (≠excludeCh) → exact type+chapter → [long only: short/quick_check in chapter (≠excludeCh, then any)] → [prefer chapters] → [short only: quick_check in chapter] → type anywhere in pool → short/quick in chapter → short/quick anywhere → any type in chapter → anything. Dedup by `id` and by lower-cased trimmed question text (`used`/`seenText`); pool shuffled (`sort(()=>Math.random()-.5)`) each call.
5. Exercise preference inside a tier (`isExerciseQ/isDefinitionQ/isConceptualQ` L973-979, by `q.section` regex; `exerciseRatio` L980: long 1, mcq 0.8, other 0.85):
   - long: exercise only; if none in tier and not last tier, skip to next tier (another chapter's exercise beats this chapter's content); last tier: other → conceptual.
   - short: exactly 2 Definitions targeted at the 4th and 12th non-past short slots (`st.total==3||11`, `st.def<2`; skip tier if no definition there); else exercise → definition (if <2) → other → conceptual (max 1, only if exercise short) → skip tier / pool.
   - mcq/other: keep running exercise ratio ≤ `exerciseRatio+0.001` (`wantEx=(ex+1)/(total+1)<=ratio`), else other first.
6. Past Short rule (Class 9 & 11 only): `pastShortPool()` L1009 = shuffled `Past Paper Questions` + `type=='short'` from `mediumPool()` (medium-aware, unlocked, not picked/duplicate text). Target = `min(4, eligibleShortTotal, pool.length)` where eligible = Σ given counts of short sections passing `isPastShortSection(label)` L1015 (`/short questions/i` and NOT idiom/pair-of-words/narration/voice/comprehension/word-meanings/correction/proverb/play — so English/Urdu grammar shorts and Tarjuma word-meanings don't count; Urdu 11/12 have no Short section at all, target 0). Positions evenly spread: `floor((i+0.5)×eligible/target)`. Past picks do NOT increment definition-slot counter. Note: past pool is not portion-filtered.
7. Sets `$('time').value = pat[1]`, refreshes tray/list, jumps to setup step. `pairingInfo()` L2179 renders the same table as an alert (attempt×each, chapter dist, long pairing, a/b split).

### Special cases
- Class 12 Pakistan Studies: `12:pakistan` = 50 marks / 2:00 (vs Class 10 `10:pakistan` 100 / 3:00). MCQ 10, short 6+6 of 9+9, detailed any 2 of 3 ×8, pairing `1|5;2;6`.
- Islamiyat: 9 = 100 (MCQ 20; short 6+6+8; Ahadith any 2 of 4 ×5 all Ch1; Personalities any 2 of 4 ×5 all Ch6; Detailed any 2 of 4 ×10 `1|4;2;3;5`); 11 = 50 (MCQ 10; short 5+5; Ahadith any 2 of 4 ×2 all Ch1; Detailed any 2 of 4 ×8 `1|3;2;4|5;6|7`). No 10/12 Islamiyat.
- Computer: 9/10 = 50, long single-chapter `1;3;6|9` / `1;4;6|8` ×8 (not paired); 11/12 = 75, long `2;3;4;5;7` / `1;3;6;8;9` ×8.
- Mathematics long is two sections in 9/10 (any 2 of 3 + any 1 of 2, ×8 paired 4+4); 11/12 one section any 3 of 5 ×10 (5+5). Science 9/10 long ×9 (4+5); Inter science long ×8 (4+4).
- English/Urdu (generic): section types are nominal (`long` = essay/translation/summary etc., `short` = 1-2 mark grammar items); most have `dist=null` + explicit givenCount, except English short sections and English9 idioms which carry chapter dist. Quirk to preserve or consciously fix: `english9` Q.3 is `long` with dist `"1:1,2:1,9:1"` — board code treats long dist as `;`-items, so it prints ONE question (attempt 2×4 still counted in total) and E-Sheet `esGivenCount` also returns 1. English10 Q.8 / English11 Q.8 / Urdu11 Q.8 givenCount=1 (attempt 1, no choice).
- Tarjuma-tul-Quran: single `tarjuma` pattern all classes, 50 marks: MCQ 10×1, Short any 5 of 8 ×2, Word Meanings any 5 of 8 ×1, Ayat Translation any 3 of 5 ×5, Detailed Note any 1 of 2 ×10. No chapter dist.
- Chapter numbering is as printed in each book (e.g. 10 Physics Ch10-21, 12 Chemistry Ch17-33, 10 General Science Ch7-11) — `chapter_no` in bank must match.

### 1.3 `PAIRING` entries (exact)
#### `9:physics` — 60 marks, 2:00 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 12×1=12 | 12 | `1:1,2:1,3:2,4:2,5:1,6:2,7:1,8:1,9:1` |
| Q.2 Short Questions (any 5 of 8) | short | 5×2=10 | 8 | `1:3,2:2,3:3` |
| Q.3 Short Questions (any 5 of 8) | short | 5×2=10 | 8 | `4:3,5:3,6:2` |
| Q.4 Short Questions (any 5 of 8) | short | 5×2=10 | 8 | `7:3,8:3,9:2` |
| Q.5-Q.7 Long Questions (any 2 of 3) | long | 2×9=18 | 6 | `1-3+1-3;4-6+4-6;7-9+7-9` |

#### `9:chemistry` — 60 marks, 2:00 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 12×1=12 | 12 | `1:1,2:1,3:1,4:1,5:1,6:1,7:1,8:1,9:1,10:1,11:2` |
| Q.2 Short Questions (any 5 of 8) | short | 5×2=10 | 8 | `1:1,2:2,3:2,4:3` |
| Q.3 Short Questions (any 5 of 8) | short | 5×2=10 | 8 | `5:3,6:2,7:1,8:2` |
| Q.4 Short Questions (any 5 of 8) | short | 5×2=10 | 8 | `9:3,10:2,11:3` |
| Q.5-Q.7 Long Questions (any 2 of 3) | long | 2×9=18 | 6 | `1+2;3+7;8+10` |

#### `9:biology` — 60 marks, 2:00 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 12×1=12 | 12 | `1:1,2:1,3:1,4:1,5:1,6:1,7:1,8:1,9:2,10:2` |
| Q.2 Short Questions (any 5 of 8) | short | 5×2=10 | 8 | `1:4,2:2,3:2` |
| Q.3 Short Questions (any 5 of 8) | short | 5×2=10 | 8 | `4:2,5:2,6:2,10:2` |
| Q.4 Short Questions (any 5 of 8) | short | 5×2=10 | 8 | `7:2,8:3,9:3` |
| Q.5-Q.7 Long Questions (any 2 of 3) | long | 2×9=18 | 6 | `2+3;6+7;9+10` |

#### `9:mathematics` — 75 marks, 2:30 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 15×1=15 | 15 | `1:1,2:1,3:2,4:2,5:1,6:2,7:1,9:1,10:1,11:1,12:1,13:1` |
| Q.2 Short Questions (any 6 of 9) | short | 6×2=12 | 9 | `1:2,2:2,3:2,4:2,5:1` |
| Q.3 Short Questions (any 6 of 9) | short | 6×2=12 | 9 | `6:3,7:3,9:3` |
| Q.4 Short Questions (any 6 of 9) | short | 6×2=12 | 9 | `10:2,11:2,12:3,13:2` |
| Q.5-Q.7 Long Questions (any 2 of 3) | long | 2×8=16 | 6 | `1+2;3+4;5+6` |
| Q.8-Q.9 Long Questions (any 1 of 2) | long | 1×8=8 | 4 | `7|10+9;12+11|13` |

#### `9:computer` — 50 marks, 2:00 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 10×1=10 | 10 | `1:1,3:1,4:1,5:2,6:1,7:1,8:2,9:1` |
| Q.2 Short Questions (any 4 of 6) | short | 4×2=8 | 6 | `1:2,4:4` |
| Q.3 Short Questions (any 4 of 6) | short | 4×2=8 | 6 | `3:1,5:2,7:3` |
| Q.4 Short Questions (any 4 of 6) | short | 4×2=8 | 6 | `6:2,8:3,9:1` |
| Q.5-Q.7 Long Questions (any 2 of 3) | long | 2×8=16 | 3 | `1;3;6|9` |

#### `9:general science` — 75 marks, 2:30 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 15×1=15 | 15 | `1:2,2:2,3:3,4:2,5:4,6:2` |
| Q.2 Short Questions (any 6 of 9) | short | 6×2=12 | 9 | `1:4,2:5` |
| Q.3 Short Questions (any 6 of 9) | short | 6×2=12 | 9 | `3:4,4:5` |
| Q.4 Short Questions (any 6 of 9) | short | 6×2=12 | 9 | `5:4,6:5` |
| Q.5-Q.9 Long Questions (any 3 of 5) | long | 3×8=24 | 5 | `2;3;4;5;6` |

#### `9:islamiyat` — 100 marks, 3:00 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 20×1=20 | 20 | `1:3,2:4,3:4,4:3,5:3,6:3` |
| Q.2 Short Questions (any 6 of 9) | short | 6×2=12 | 9 | `1:5,2:4` |
| Q.3 Short Questions (any 6 of 9) | short | 6×2=12 | 9 | `3:4,4:5` |
| Q.4 Short Questions (any 8 of 12) | short | 8×2=16 | 12 | `5:6,6:6` |
| Q.5 Ahadith Translation (any 2 of 4) | long | 2×5=10 | 4 | `1;1;1;1` |
| Q.6 Personalities (any 2 of 4) | long | 2×5=10 | 4 | `6;6;6;6` |
| Q.7 Detailed Questions (any 2 of 4) | long | 2×10=20 | 4 | `1|4;2;3;5` |

#### `10:physics` — 60 marks, 2:00 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 12×1=12 | 12 | `10:1,11:1,12:1,13:1,14:1,15:1,16:1,17:1,18:1,19:1,20:1,21:1` |
| Q.2 Short Questions (any 5 of 8) | short | 5×2=10 | 8 | `10:2,11:2,12:2,13:2` |
| Q.3 Short Questions (any 5 of 8) | short | 5×2=10 | 8 | `14:2,15:2,16:2,17:2` |
| Q.4 Short Questions (any 5 of 8) | short | 5×2=10 | 8 | `18:2,19:2,20:2,21:2` |
| Q.5-Q.7 Long Questions (any 2 of 3) | long | 2×9=18 | 6 | `10-13+10-13;14-17+14-17;18-21+18-21` |

#### `10:chemistry` — 60 marks, 2:00 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 12×1=12 | 12 | `14:1,15:1,16:1,17:1,18:1,19:1,20:1,21:1,22:1,23:1,24:1,26:1` |
| Q.2 Short Questions (any 5 of 8) | short | 5×2=10 | 8 | `14:2,15:1,16:1,17:2,18:2` |
| Q.3 Short Questions (any 5 of 8) | short | 5×2=10 | 8 | `19:2,20:2,21:2,22:2` |
| Q.4 Short Questions (any 5 of 8) | short | 5×2=10 | 8 | `23:2,24:2,25:2,26:2` |
| Q.5-Q.7 Long Questions (any 2 of 3) | long | 2×9=18 | 6 | `14+15;20+22;23+25` |

#### `10:biology` — 60 marks, 2:00 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 12×1=12 | 12 | `1:1,2:1,3:1,4:2,5:1,6:1,7:1,8:1,9:1,10:2` |
| Q.2 Short Questions (any 5 of 8) | short | 5×2=10 | 8 | `1:2,2:4,5:2` |
| Q.3 Short Questions (any 5 of 8) | short | 5×2=10 | 8 | `3:2,4:3,6:1,7:2` |
| Q.4 Short Questions (any 5 of 8) | short | 5×2=10 | 8 | `8:2,9:2,10:4` |
| Q.5-Q.7 Long Questions (any 2 of 3) | long | 2×9=18 | 6 | `1+3;6+5;9+8` |

#### `10:mathematics` — 75 marks, 2:30 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 15×1=15 | 15 | `1:1,2:1,3:1,4:1,5:1,6:1,7:1,8:1,9:2,10:1,11:2,12:2` |
| Q.2 Short Questions (any 6 of 9) | short | 6×2=12 | 9 | `1:2,2:3,3:2,4:2` |
| Q.3 Short Questions (any 6 of 9) | short | 6×2=12 | 9 | `5:2,6:3,7:2,8:2` |
| Q.4 Short Questions (any 6 of 9) | short | 6×2=12 | 9 | `9:2,10:2,11:3,12:2` |
| Q.5-Q.7 Long Questions (any 2 of 3) | long | 2×8=16 | 6 | `1+2;3+4;5+7` |
| Q.8-Q.9 Long Questions (any 1 of 2) | long | 1×8=8 | 4 | `6+8|11;10+9|12` |

#### `10:computer` — 50 marks, 2:00 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 10×1=10 | 10 | `1:1,3:2,4:1,5:2,6:1,7:2,8:1` |
| Q.2 Short Questions (any 4 of 6) | short | 4×2=8 | 6 | `1:2,3:4` |
| Q.3 Short Questions (any 4 of 6) | short | 4×2=8 | 6 | `4:2,5:4` |
| Q.4 Short Questions (any 4 of 6) | short | 4×2=8 | 6 | `6:2,7:2,8:2` |
| Q.5-Q.7 Long Questions (any 2 of 3) | long | 2×8=16 | 3 | `1;4;6|8` |

#### `10:pakistan` — 100 marks, 3:00 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 20×1=20 | 20 | `1:3,2:3,3:5,5:3,6:3,8:3` |
| Q.2 Short Questions (any 8 of 12) | short | 8×2=16 | 12 | `2:7,6:5` |
| Q.3 Short Questions (any 8 of 12) | short | 8×2=16 | 12 | `5:7,8:5` |
| Q.4 Short Questions (any 9 of 13) | short | 9×2=18 | 13 | `1:6,3:7` |
| Q.5 Detailed Questions (any 3 of 5) | long | 3×10=30 | 5 | `1;2;3;5;6|8` |

#### `11:physics` — 85 marks, 3:00 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 17×1=17 | 17 | `1:1,2:1,3:1,4:1,5:2,6:1,7:2,8:1,9:2,10:2,11:1,12:2` |
| Q.2 Short Questions (any 8 of 12) | short | 8×2=16 | 12 | `1:2,2:2,3:4,4:4` |
| Q.3 Short Questions (any 8 of 12) | short | 8×2=16 | 12 | `5:4,6:2,7:4,8:2` |
| Q.4 Short Questions (any 6 of 9) | short | 6×2=12 | 9 | `9:3,10:3,11:1,12:2` |
| Q.5-Q.9 Long Questions (any 3 of 5) | long | 3×8=24 | 10 | `1-3+1-3;4-6+4-6;7-8+7-8;9-10+9-10;11-12+11-12` |

#### `11:chemistry` — 85 marks, 3:00 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 17×1=17 | 17 | `1:2,2:1,3:1,4:1,5:1,6:2,7:1,8:1,9:1,10:2,11:1,12:1,13:1,14:1` |
| Q.2 Short Questions (any 8 of 12) | short | 8×2=16 | 12 | `1:3,2:2,7:2,8:2,13:3` |
| Q.3 Short Questions (any 8 of 12) | short | 8×2=16 | 12 | `3:3,5:2,6:3,9:2,11:2` |
| Q.4 Short Questions (any 6 of 9) | short | 6×2=12 | 9 | `4:2,10:3,12:2,14:2` |
| Q.5-Q.9 Long Questions (any 3 of 5) | long | 3×8=24 | 10 | `2+5;3+7;8+9;11+14;12+13` |

#### `11:biology` — 85 marks, 3:00 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 17×1=17 | 17 | `1:2,2:1,3:1,4:2,5:1,6:2,8:2,9:1,10:1,11:2,12:2` |
| Q.2 Short Questions (any 8 of 12) | short | 8×2=16 | 12 | `1:2,3:3,8:4,11:3` |
| Q.3 Short Questions (any 8 of 12) | short | 8×2=16 | 12 | `2:2,5:3,9:3,12:4` |
| Q.4 Short Questions (any 6 of 9) | short | 6×2=12 | 9 | `4:3,6:3,10:3` |
| Q.5-Q.9 Long Questions (any 3 of 5) | long | 3×8=24 | 10 | `1+11;3+9;6+10;2+12;4+8` |

#### `11:mathematics` — 100 marks, 3:00 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 20×1=20 | 20 | `1:2,2:1,3:1,4:2,5:1,6:2,7:2,9:1,10:2,11:1,12:1,13:2,14:2` |
| Q.2 Short Questions (any 8 of 12) | short | 8×2=16 | 12 | `1:4,2:2,3:2,4:3,5:1` |
| Q.3 Short Questions (any 8 of 12) | short | 8×2=16 | 12 | `6:4,7:3,9:2,10:3` |
| Q.4 Short Questions (any 9 of 13) | short | 9×2=18 | 13 | `11:2,12:3,13:4,14:4` |
| Q.5-Q.9 Long Questions (any 3 of 5) | long | 3×10=30 | 10 | `1+2|3;4+5|9;6+7;10+12;13+14` |

#### `11:computer` — 75 marks, 2:30 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 15×1=15 | 15 | `1:3,2:1,3:1,4:1,5:2,6:1,7:2,8:2,9:2` |
| Q.2 Short Questions (any 6 of 9) | short | 6×2=12 | 9 | `1:4,2:3,8:2` |
| Q.3 Short Questions (any 6 of 9) | short | 6×2=12 | 9 | `3:3,6:4,7:2` |
| Q.4 Short Questions (any 6 of 9) | short | 6×2=12 | 9 | `4:3,5:3,9:3` |
| Q.5-Q.9 Long Questions (any 3 of 5) | long | 3×8=24 | 5 | `2;3;4;5;7` |

#### `11:islamiyat` — 50 marks, 2:00 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 10×1=10 | 10 | `1:1,2:3,3:2,4:1,5:1,6:1,7:1` |
| Q.2 Short Questions (any 5 of 8) | short | 5×2=10 | 8 | `1:3,2:3,3:2` |
| Q.3 Short Questions (any 5 of 8) | short | 5×2=10 | 8 | `4:2,5:2,6:2,7:2` |
| Q.4 Ahadith Translation (any 2 of 4) | long | 2×2=4 | 4 | `1;1;1;1` |
| Q.5 Detailed Questions (any 2 of 4) | long | 2×8=16 | 4 | `1|3;2;4|5;6|7` |

#### `12:physics` — 85 marks, 3:00 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 17×1=17 | 17 | `13:2,14:2,15:2,16:2,17:2,18:2,19:2,20:2,21:1` |
| Q.2 Short Questions (any 8 of 12) | short | 8×2=16 | 12 | `13:4,14:4,15:4` |
| Q.3 Short Questions (any 8 of 12) | short | 8×2=16 | 12 | `16:4,17:4,18:4` |
| Q.4 Short Questions (any 6 of 9) | short | 6×2=12 | 9 | `19:3,20:3,21:3` |
| Q.5-Q.9 Long Questions (any 3 of 5) | long | 3×8=24 | 10 | `13-14+13-14;15-16+15-16;17+17;18-19+18-19;20-21+20-21` |

#### `12:chemistry` — 85 marks, 3:00 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 17×1=17 | 17 | `17:1,18:1,19:1,20:1,21:1,22:1,23:1,24:1,25:1,26:1,27:1,28:1,29:1,30:1,31:1,32:1,33:1` |
| Q.2 Short Questions (any 8 of 12) | short | 8×2=16 | 12 | `17:1,18:1,19:3,20:2,24:3,25:2` |
| Q.3 Short Questions (any 8 of 12) | short | 8×2=16 | 12 | `21:1,22:1,23:2,27:2,28:3,29:3` |
| Q.4 Short Questions (any 6 of 9) | short | 6×2=12 | 9 | `26:1,30:2,31:2,32:2,33:2` |
| Q.5-Q.9 Long Questions (any 3 of 5) | long | 3×8=24 | 10 | `17+21;18+26;20+31;22+32;23+33` |

#### `12:biology` — 85 marks, 3:00 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 17×1=17 | 17 | `13:1,14:1,15:2,16:1,17:1,18:2,19:2,20:2,21:1,23:1,24:1,25:2` |
| Q.2 Short Questions (any 8 of 12) | short | 8×2=16 | 12 | `13:3,14:3,19:3,20:3` |
| Q.3 Short Questions (any 8 of 12) | short | 8×2=16 | 12 | `15:2,16:2,17:2,18:4,24:2` |
| Q.4 Short Questions (any 6 of 9) | short | 6×2=12 | 9 | `21:3,23:3,25:3` |
| Q.5-Q.9 Long Questions (any 3 of 5) | long | 3×8=24 | 10 | `13+25;14+24;15+21;16+20;17+19` |

#### `12:mathematics` — 100 marks, 3:00 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 20×1=20 | 20 | `1:2,2:3,3:3,4:1,5:2,6:2,7:2,8:1,9:1,10:2,11:1` |
| Q.2 Short Questions (any 8 of 12) | short | 8×2=16 | 12 | `1:2,2:5,4:3,7:2` |
| Q.3 Short Questions (any 8 of 12) | short | 8×2=16 | 12 | `3:5,5:3,6:4` |
| Q.4 Short Questions (any 9 of 13) | short | 9×2=18 | 13 | `8:3,9:3,10:3,11:4` |
| Q.5-Q.9 Long Questions (any 3 of 5) | long | 3×10=30 | 10 | `1+9|10;2+4;2+5;3+7;6+8` |

#### `12:computer` — 75 marks, 2:30 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 15×1=15 | 15 | `1:2,2:3,3:2,4:2,6:2,7:2,8:1,9:1` |
| Q.2 Short Questions (any 6 of 9) | short | 6×2=12 | 9 | `1:3,2:4,6:2` |
| Q.3 Short Questions (any 6 of 9) | short | 6×2=12 | 9 | `3:3,4:6` |
| Q.4 Short Questions (any 6 of 9) | short | 6×2=12 | 9 | `7:4,8:2,9:3` |
| Q.5-Q.9 Long Questions (any 3 of 5) | long | 3×8=24 | 5 | `1;3;6;8;9` |

#### `10:general science` — 75 marks, 2:30 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 15×1=15 | 15 | `7:3,8:3,9:3,10:3,11:3` |
| Q.2 Short Questions (any 6 of 9) | short | 6×2=12 | 9 | `7:5,11:4` |
| Q.3 Short Questions (any 6 of 9) | short | 6×2=12 | 9 | `8:9` |
| Q.4 Short Questions (any 6 of 9) | short | 6×2=12 | 9 | `9:5,10:4` |
| Q.5-Q.9 Long Questions (any 3 of 5) | long | 3×8=24 | 5 | `7;8;9;10;11` |

#### `12:pakistan` — 50 marks, 2:00 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 10×1=10 | 10 | `1:2,2:2,5:3,6:3` |
| Q.2 Short Questions (any 6 of 9) | short | 6×2=12 | 9 | `1:4,2:5` |
| Q.3 Short Questions (any 6 of 9) | short | 6×2=12 | 9 | `5:6,6:3` |
| Q.4-Q.6 Detailed Questions (any 2 of 3) | long | 2×8=16 | 3 | `1|5;2;6` |

### 1.4 `GENERIC_PATTERNS` entries (exact)
#### `english9` — 75 marks, 2:30 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs (Verb/Spellings/Meanings/Grammar) | mcq | 19×1=19 | 19 | — |
| Q.2A Short Questions (any 3 of 5) | short | 3×2=6 | 5 | `1:1,2:1,4:1,7:1,9:1` |
| Q.2B Play Short Questions (any 1 of 2) | short | 1×4=4 | 2 | `11:2` |
| Q.3 Translation/Rewrite (any 2 of 3) | long | 2×4=8 | 1 | `1:1,2:1,9:1` |
| Q.4 Poem Summary OR Stanza Explanation | long | 1×5=5 | 2 | — given6=2 |
| Q.5 Idioms in Sentences (any 5 of 8) | short | 5×1=5 | 8 | `1:1,2:1,3:1,7:2,9:2,11:1` |
| Q.6 Letter / Story / Dialogue | long | 1×8=8 | 3 | — given6=3 |
| Q.7 Comprehension | short | 5×2=10 | 5 | — given6=5 |
| Q.8 Urdu to English Translation | long | 1×5=5 | 2 | — given6=2 |
| Q.9 Change the Voice | short | 5×1=5 | 5 | — given6=5 |

#### `english10` — 75 marks, 2:30 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs (Verb/Spellings/Meanings/Grammar) | mcq | 19×1=19 | 19 | — |
| Q.2 Short Questions (any 5 of 8) | short | 5×2=10 | 8 | `1:1,2:1,3:1,5:1,6:2,8:1,9:1` |
| Q.3 Translation/Rewrite Paragraph (any 1 of 2) | long | 1×8=8 | 2 | — given6=2 |
| Q.4 Poem Summary OR Stanza Explanation | long | 1×5=5 | 2 | — given6=2 |
| Q.5 Essay OR Paragraph (any 1 of 3) | long | 1×15=15 | 3 | — given6=3 |
| Q.6 Indirect Narration (any 5 of 8) | short | 5×1=5 | 8 | — given6=8 |
| Q.7 Pair of Words (any 5 of 8) | short | 5×1=5 | 8 | — given6=8 |
| Q.8 Urdu to English Translation | long | 1×8=8 | 1 | — given6=1 |

#### `urdu9` — 75 marks, 2:30 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 15×1=15 | 15 | — |
| Q.2 Verse Explanation (any 5 of 7) | short | 5×2=10 | 7 | — given6=7 |
| Q.3 Prose Paragraph Explanation (any 1 of 2) | long | 1×10=10 | 2 | — given6=2 |
| Q.4 Short Questions (any 5 of 8) | short | 5×2=10 | 8 | — given6=8 |
| Q.5 Prose Summary (any 1 of 2) | long | 1×5=5 | 2 | — given6=2 |
| Q.6 Nazm Summary / Central Idea (any 1 of 2) | long | 1×5=5 | 2 | — given6=2 |
| Q.7 Application OR Letter | long | 1×10=10 | 2 | — given6=2 |
| Q.8 Story OR Dialogue | long | 1×5=5 | 2 | — given6=2 |
| Q.9 Correction / Proverbs (any 5 of 7) | short | 5×1=5 | 7 | — given6=7 |

#### `urdu10` — 75 marks, 2:30 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 15×1=15 | 15 | — |
| Q.2 Verse Explanation (any 5 of 7) | short | 5×2=10 | 7 | — given6=7 |
| Q.3 Prose Paragraph Explanation (any 1 of 2) | long | 1×10=10 | 2 | — given6=2 |
| Q.4 Short Questions (any 5 of 8) | short | 5×2=10 | 8 | — given6=8 |
| Q.5 Prose Summary (any 1 of 2) | long | 1×5=5 | 2 | — given6=2 |
| Q.6 Essay (any 1 of 3) | long | 1×15=15 | 3 | — given6=3 |
| Q.7 Comprehension (Tafheem-e-Ibarat) | short | 5×2=10 | 5 | — given6=5 |

#### `tarjuma` — 50 marks, 2:00 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 10×1=10 | 10 | — |
| Q.2 Short Questions (any 5 of 8) | short | 5×2=10 | 8 | — given6=8 |
| Q.3 Word Meanings (any 5 of 8) | short | 5×1=5 | 8 | — given6=8 |
| Q.4 Ayat Translation (any 3 of 5) | long | 3×5=15 | 5 | — given6=5 |
| Q.5 Detailed Note (any 1 of 2) | long | 1×10=10 | 2 | — given6=2 |

#### `english11` — 100 marks, 3:00 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs (Synonyms/Verb) | mcq | 20×1=20 | 20 | — |
| Q.2 Short Questions Units 1,2,5,8,10 (any 7 of 10) | short | 7×2=14 | 10 | `1:2,2:2,5:2,8:2,10:2` |
| Q.3 Short Questions Units 3,6,11,13 (any 5 of 8) | short | 5×2=10 | 8 | `3:2,6:2,11:2,13:2` |
| Q.4 Short Questions Unit 14 Play (any 3 of 5) | short | 3×2=6 | 5 | `14:5` |
| Q.5 Letter OR Application | long | 1×10=10 | 2 | — given6=2 |
| Q.6 Story (any 1 of 2) | long | 1×10=10 | 2 | — given6=2 |
| Q.7 Stanza Explanation + Punctuation + Pair of Words | long | 3×5=15 | 3 | — given6=3 |
| Q.8 English to Urdu Translation | long | 1×15=15 | 1 | — given6=1 |

#### `english12` — 100 marks, 3:00 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs (Synonyms/Antonyms/Prepositions/Grammar) | mcq | 20×1=20 | 20 | — |
| Q.2 Short Questions Units 1,4,5 (any 5 of 8) | short | 5×2=10 | 8 | `1:3,4:3,5:2` |
| Q.3 Short Questions Units 7,9,10,11 (any 5 of 8) | short | 5×2=10 | 8 | `7:2,9:2,10:2,11:2` |
| Q.4 Short Questions Unit 13 Novel (any 5 of 8) | short | 5×2=10 | 8 | `13:8` |
| Q.5 Critical Appreciation of Poem | long | 1×10=10 | 2 | — given6=2 |
| Q.6 Essay (any 1 of 4) | long | 1×15=15 | 4 | — given6=4 |
| Q.7 Idioms/Phrasal Verbs (any 5 of 8) | short | 5×2=10 | 8 | — given6=8 |
| Q.8 Urdu to English Translation | long | 1×15=15 | 1 | — given6=1 |

#### `urdu11` — 100 marks, 3:00 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 20×1=20 | 20 | — |
| Q.2 Nazm + Ghazal Explanation (1+1) | long | 2×10=20 | 4 | — given6=4 |
| Q.3 Prose Paragraph Explanation (any 1 of 2) | long | 1×15=15 | 2 | — given6=2 |
| Q.4 Prose Summary (any 1 of 2) | long | 1×10=10 | 2 | — given6=2 |
| Q.5 Nazm Summary / Central Idea (any 1 of 2) | long | 1×5=5 | 2 | — given6=2 |
| Q.6 Dialogue / Roodad / Roznamcha | long | 1×10=10 | 2 | — given6=2 |
| Q.7 Application OR Receipt | long | 1×10=10 | 2 | — given6=2 |
| Q.8 Precis (Talkhis) + Title | long | 1×10=10 | 1 | — given6=1 |

#### `urdu12` — 100 marks, 3:00 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 20×1=20 | 20 | — |
| Q.2 Nazm + Ghazal Explanation (1+1) | long | 2×10=20 | 4 | — given6=4 |
| Q.3 Prose Paragraph Explanation (any 1 of 2) | long | 1×15=15 | 2 | — given6=2 |
| Q.4 Prose Summary (any 1 of 2) | long | 1×10=10 | 2 | — given6=2 |
| Q.5 Poem Summary / Central Idea (any 1 of 2) | long | 1×5=5 | 2 | — given6=2 |
| Q.6 Essay (any 1 of 3) | long | 1×20=20 | 3 | — given6=3 |
| Q.7 Letter OR Autobiography | long | 1×10=10 | 2 | — given6=2 |

#### `science9` — 60 marks, 2:00 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 12×1=12 | 12 | — |
| Q.2 Short Questions (any 5 of 8) | short | 5×2=10 | 8 | — given6=8 |
| Q.3 Short Questions (any 5 of 8) | short | 5×2=10 | 8 | — given6=8 |
| Q.4 Short Questions (any 5 of 8) | short | 5×2=10 | 8 | — given6=8 |
| Q.5-Q.7 Long Questions (any 2 of 3) | long | 2×9=18 | 3 | — given6=3 |

#### `science11` — 85 marks, 3:00 Hours
| Section | type | attempt × each | given (printed) | dist / given6 |
|---|---|---|---|---|
| Q.1 MCQs | mcq | 17×1=17 | 17 | — |
| Q.2 Short Questions (any 8 of 12) | short | 8×2=16 | 12 | — given6=12 |
| Q.3 Short Questions (any 8 of 12) | short | 8×2=16 | 12 | — given6=12 |
| Q.4 Short Questions (any 6 of 9) | short | 6×2=12 | 9 | — given6=9 |
| Q.5-Q.9 Long Questions (any 3 of 5) | long | 3×8=24 | 5 | — given6=5 |

(`given` for paired long = printed parts; e.g. any 2 of 3 paired = 6 parts. For `dist=null`, given = givenCount or fallback rule above.)

## 2. Firebase (REST only — no SDK, no config object)

- Constants L1979: `FB_KEY` = public web apiKey (value in file at L1979; copy from there, not reproduced here), `FB_PROJ='paper-generator-c5975'`. No `authDomain/storageBucket/messagingSenderId/appId` anywhere.
- Auth (`fbAuth` L1984): `POST https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=FB_KEY` body `{email,password,returnSecureToken:true}`; on failure `gmailLogin()` retries `accounts:signUp` (auto-create), mapping `EMAIL_EXISTS` → wrong password. Then `POST accounts:lookup` `{idToken}`; if `users[0].emailVerified` false → `POST accounts:sendOobCode` `{requestType:'VERIFY_EMAIL',idToken}` and stop (Firestore rules require verified email). Forgot password: `sendOobCode` `{requestType:'PASSWORD_RESET',email}`.
- Token refresh (`refreshAuthToken`): `POST https://securetoken.googleapis.com/v1/token?key=FB_KEY`, form body `grant_type=refresh_token&refresh_token=...`; stores `id_token`/`refresh_token`. Auto-check: on load (forced), focus/visibility/pageshow/online, Premium tab, every 120s; throttled 30s; refresh if token older than 50 min or check returns auth error.
- localStorage keys: `pgGmail, pgToken, pgRefresh, pgTokenTs, pgPremium` (package string), `pgPremiumExpiry`, `pgDevice` (legacy random `dev-...`), `pgDeviceStable`.
- Firestore user doc (`checkPremium` L2024): `GET https://firestore.googleapis.com/v1/projects/<FB_PROJ>/databases/(default)/documents/users/<encodeURIComponent(lowercased gmail)>` with `Authorization: Bearer <idToken>`, `cache:'no-store'`. Fields read (all `stringValue`): **`package`, `expiry`, `device`**. (Admin may write more — plan/status etc. per privacy text — client reads only these three.) 404 = no premium; silent auto-check keeps existing premium on 401/403/5xx/offline, removes only on 404/expiry/device-mismatch.
- Device binding: `deviceId()` = native `AndroidDevice.getDeviceId()` if matches `/^and-[0-9a-f]{32,}$/` (stable Android ID, web has none), else persisted random `dev-<rand><ts>` in `pgDevice`. If doc `device` empty → `PATCH .../users/<gmail>?updateMask.fieldPaths=device` body `{fields:{device:{stringValue:id}}}` with Bearer token. If mismatch → premium denied, EXCEPT migration: current `and-...` + stored `dev-...` equal to this device's legacy `pgDevice` → re-bind via same PATCH. Otherwise user told to get Device Reset from owner.
- Expiry: `expiry` string parsed with `new Date(expiry)`; past → premium cleared. `premiumInfo()` also splits `YYYY-MM-DD` for days-left display.
- Packages: checkbox values exactly `Matric (Class 9+10)` and `Inter (Class 11+12)` (L455-456), selectable together. `premiumFor(c)` L820: lower-case package string contains `both`, or both `matric`+`inter` → all classes; `matric`→9/10, `inter`→11/12; fallback: class numbers `\b(9|10|11|12)\b` found in string. `isPremiumActive()` = any non-expired package (ads off, E-Sheet unlimited) regardless of class. Prices from `CFG` (defaults L1906: `price1:500, price3:1000, price12:4000` per package; old prices/discount text/WhatsApp number also in `CFG_DEFAULTS` — read values there). Buy = WhatsApp deep link with package+plan+total+Gmail; activation is manual by admin after payment — client never writes `package`/`expiry`.
- Remote config (`loadRemoteConfig` L1954): `GET firestore.../documents/config/app` (no auth) → fields typed via `fsVal` (`stringValue/booleanValue/integerValue/doubleValue`), keys = `CFG_DEFAULTS` keys (ad unit ids, announcement/announcementOn, maintenance/maintenanceMsg, price1/3/12, oldPrice1/3/12, discountUr/En, whatsapp, freeChapters, privacyPolicy, terms, disclaimer). Fallback: `https://raw.githubusercontent.com/Ahtsham25/paper-generator/main/app-config.json`, then 6h-TTL localStorage `pgConfig` cache (announcement/maintenance never restored from cache).

## 3. E-Sheet

- Layout source: same patterns via `esPatternFor(cls,subject)` L2710 (identical resolution to `patternFor`, incl. science fallback for Civics/Home Economics/Ikhlaqiyat/tech). `esLayoutFor` L2722: `{name,totalMarks:pat[0],time:pat[1],sections:pat[2],mcqDefault:attempt of first mcq section (else 15),award:inter,blank:inter?1:0,rough:inter?(math?2:4):3,rtl:/urdu|islamiyat|tarjuma|pakistan|ikhlaqiyat|civics|home economics/i}` where `inter = class 11|12`.
- `esGivenCount(sec)`: long+dist → `;` items; dist non-mcq → Σ dist; else `givenCount||attempt` (note: differs from board null-dist fallback — no `ceil(1.5×)`).
- `esBuildPlan(cls,subject,mcq,complete)` L2737 page plan (complete booklet):
  1. title page; 2. award page (Inter only); 3. MCQ bubble pages, 30 MCQs/page (`ceil(mcq/30)`, mcq input clamped 1-100, default = mcqDefault); 4. per non-mcq section: short → blocks/page `each<=1?5:each>=4?2:3` (lines 3/10/6); paired long → Matric: (a) page + (a) continued + (b) page + (b) continued = 4 pages/question, Inter: (a) + (b) + 1 continued = 3; long `each<=2` (11 Islamiyat Ahadith) → 1 page with block+continued; other long → `each>=15?3:each>=8?2:1` pages per given question; 5. blank page (Inter 1, Matric 0); 6. rough pages (Matric 3; Inter 4, Inter Maths 2).
  - MCQ-only mode (`complete=false`): only MCQ bubble pages (1 page at default counts; no title/award/answer/rough).
- Complete-booklet page counts at default MCQ count (computed by running legacy `esBuildPlan`):

| Class | Subject | Marks | MCQs | Complete pages | Award | Blank | Rough | Dir |
|---|---|---|---|---|---|---|---|---|
| 9 | Physics | 60 | 12 | 26 | no | 0 | 3 | LTR |
| 9 | Chemistry | 60 | 12 | 26 | no | 0 | 3 | LTR |
| 9 | Biology | 60 | 12 | 26 | no | 0 | 3 | LTR |
| 9 | Mathematics | 75 | 15 | 34 | no | 0 | 3 | LTR |
| 9 | Computer Science | 50 | 10 | 17 | no | 0 | 3 | LTR |
| 9 | English | 75 | 19 | 24 | no | 0 | 3 | LTR |
| 9 | Urdu | 75 | 15 | 27 | no | 0 | 3 | RTL |
| 9 | Islamiyat | 100 | 20 | 31 | no | 0 | 3 | RTL |
| 9 | Tarjuma-tul-Quran | 50 | 10 | 19 | no | 0 | 3 | RTL |
| 9 | ICT | 60 | 12 | 20 | no | 0 | 3 | LTR |
| 9 | General Science | 75 | 15 | 24 | no | 0 | 3 | LTR |
| 9 | Civics (generic) | 60 | 12 | 20 | no | 0 | 3 | RTL |
| 10 | Physics | 60 | 12 | 26 | no | 0 | 3 | LTR |
| 10 | Chemistry | 60 | 12 | 26 | no | 0 | 3 | LTR |
| 10 | Biology | 60 | 12 | 26 | no | 0 | 3 | LTR |
| 10 | Mathematics | 75 | 15 | 34 | no | 0 | 3 | LTR |
| 10 | Computer Science & Entrepreneurship | 50 | 10 | 17 | no | 0 | 3 | LTR |
| 10 | English | 75 | 19 | 29 | no | 0 | 3 | LTR |
| 10 | Urdu | 75 | 15 | 28 | no | 0 | 3 | RTL |
| 10 | Pakistan Studies | 100 | 20 | 28 | no | 0 | 3 | RTL |
| 10 | Tarjuma-tul-Quran | 50 | 10 | 19 | no | 0 | 3 | RTL |
| 10 | General Science | 75 | 15 | 24 | no | 0 | 3 | LTR |
| 11 | Physics | 85 | 17 | 34 | yes | 1 | 4 | LTR |
| 11 | Chemistry | 85 | 17 | 34 | yes | 1 | 4 | LTR |
| 11 | Biology | 85 | 17 | 34 | yes | 1 | 4 | LTR |
| 11 | Mathematics | 100 | 20 | 34 | yes | 1 | 2 | LTR |
| 11 | Computer Science | 75 | 15 | 27 | yes | 1 | 4 | LTR |
| 11 | English | 100 | 20 | 31 | yes | 1 | 4 | LTR |
| 11 | Urdu | 100 | 20 | 38 | yes | 1 | 4 | RTL |
| 11 | Islamiyat | 50 | 10 | 26 | yes | 1 | 4 | RTL |
| 11 | Tarjuma-tul-Quran | 50 | 10 | 22 | yes | 1 | 4 | RTL |
| 12 | Physics | 85 | 17 | 34 | yes | 1 | 4 | LTR |
| 12 | Chemistry | 85 | 17 | 34 | yes | 1 | 4 | LTR |
| 12 | Biology | 85 | 17 | 34 | yes | 1 | 4 | LTR |
| 12 | Mathematics | 100 | 20 | 34 | yes | 1 | 2 | LTR |
| 12 | Computer Science | 75 | 15 | 27 | yes | 1 | 4 | LTR |
| 12 | English | 100 | 20 | 39 | yes | 1 | 4 | LTR |
| 12 | Urdu | 100 | 20 | 41 | yes | 1 | 4 | RTL |
| 12 | Pakistan Studies | 50 | 10 | 20 | yes | 1 | 4 | RTL |
| 12 | Tarjuma-tul-Quran | 50 | 10 | 22 | yes | 1 | 4 | RTL |

  Any subject not listed resolves via fallback: Matric generic (`science9`) = 20 pages, Inter generic (`science11`) = 34 pages (Maths-named Inter generic rough=2). Changing MCQ count changes pages only via `ceil(mcq/30)`.
- 5-free gating (website): `ES_FREE_LIMIT=5` L2632; counter `localStorage pgEsFreeUsed` (per browser/device, no account, never resets in code). `generateESheet()` L2832: if `!PLAY_MODE && !isPremiumActive() && esFreeRemaining()<=0` → show `#esPremiumGate`, alert Premium, no generation. Counter incremented ONLY on successful generation render (in preview/page-count step, `!PLAY_MODE && esheetPaper && !isPremiumActive()`), not on click — so MCQ-only sheets also consume a free use. Premium (any package) = unlimited. Play mode: no free sheets, every sheet after rewarded ad (`pendingChapter=-2`), counter unused. `esUpdateFreeInfo()` shows `Free: left / 5`, Premium, or nothing (Play). `PLAY_MODE` L496 = native bridges present or Play repo path — React website is always `!PLAY_MODE`.

## 4. Smart Syllabus

- File: `~/workspace/paper-generator-repo/smart-syllabus.json` (also embedded verbatim-ish as `let SMART={...}` L680 in index.html — embedded copy has only `subjects.{key}.excluded`; fetch refreshes it). Fetch order in `loadSmart()` L682: `smart-syllabus.json` (same origin) then `RAW+'smart-syllabus.json'` (`RAW='https://raw.githubusercontent.com/Ahtsham25/paper-generator/main/'` L545), 8s timeout each; failure keeps embedded copy.
- JSON structure:
  ```json
  {
    "version": "2026-27",
    "source": "PECTAA Smart Syllabus (ALP) 2026-27 Annex-A deleted chapters/topics/questions",
    "totalExcluded": 7529,
    "subjects": {
      "9|Physics": {
        "excluded": ["AH9C-2501", "..."],
        "deletedChapters": [],
        "deletedTopics": 34,
        "deletedExerciseEntries": 43,
        "note": "Main PDF. ..."
      }
    }
  }
  ```
  `subjects` key = `"<class>|<Subject Name exactly as in bank>"`, 48 keys: Class 9 ×18 (Physics, Chemistry, Biology, Mathematics, Computer Science, English, Urdu, Islamiyat, Tarjuma-tul-Quran, ICT, General Science, Civics, Communication Skills, Fashion Design, ICT Tech Group, Home Economics, Economics, Education), Class 10 ×12 (Physics, Chemistry, Biology, Mathematics, Computer Science & Entrepreneurship, English, Urdu, Pakistan Studies, Tarjuma-tul-Quran, Civics, Computer (Tech), Home Economics), Class 11 ×9, Class 12 ×9 (core subjects only). `excluded` = question `id` strings to hide (Σ = 7,529 = `totalExcluded`; several subjects have 0, incl. all Tarjuma-tul-Quran, 9 Civics/Home Economics/Economics/Education, 10 Civics/Home Economics). `deletedChapters:number[]`, `deletedTopics:int`, `deletedExerciseEntries:int`, `note:string` are informational — client uses ONLY `excluded`.
- Behaviour: toggle persisted `localStorage pgSmartSyllabus='1'|'0'`; `smartExcludedIds` = union of all subjects' excluded (ids are globally unique, no per-subject scoping at filter time). When ON, `mediumPool()` drops excluded ids → affects Pick list, counts, Auto Pick, Board Pattern pool/portion denominator; already-picked excluded questions are removed and `boardSections` cleared. Nothing deleted from bank. UI (`syncSmartUI`): subject absent from `subjects` → `⚠️ N/A` (no filter for that subject); present with exclusions → `✅ N hidden`; present empty → `✅`. Free-chapter determination ignores Smart (full-book order).

## 5. Port checklist / gotchas
- Keep section tuples as data; render labels verbatim (attempt/given wording is in the label).
- Board total = Σ attempt×each even if fewer questions printed (fallbacks/portion/English9 Q.3 quirk).
- Do not gate Board Pattern by chapter locks alone on website: Premium-for-class (or all chapters unlocked) required; E-Sheet/Premium-any-package is a different check (`isPremiumActive` vs `premiumFor`).
- Firebase: REST + verified-email requirement + one-device PATCH binding must match existing Firestore rules/admin; package strings are free text parsed by substring — admin writes must keep `Matric`/`Inter` wording.
