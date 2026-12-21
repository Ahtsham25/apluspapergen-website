# APlusPaperGen Website (React)

Distinct website, separate from the mobile app: React 19 + TypeScript + Vite + Framer Motion.
Light ivory/teal/coral theme, sidebar desktop layout (mobile app stays navy/gold).

Preview: https://ahtsham25.github.io/apluspapergen-website/?v=2
Repo: https://github.com/Ahtsham25/apluspapergen-website (built site at root, source under source/)
Local: ~/workspace/apluspapergen-website (npm run build)

Data is live from https://apluspapergen.online (same 65,458-question bank, past_papers.json, docs.json; CORS * verified).
Deployed to apluspapergen.online (paper-generator repo root index.html + assets/); legacy site kept unlinked at index-legacy.html, admin/legal/data/docs/past-papers untouched. Play app NOT touched.

Working: dashboard, class/subject/medium, chapters (first free, rest Premium per website rule),
question picker (MCQ/Short/Long/Quick tabs, search, own question), Auto Pick (80% MCQ exercise,
60% other, Long exercise-only, 2 Definitions, 4 Past Short for 9/11), marks tray, institute name,
long part marks, paper preview (Board/Standard/Compact) + print/PDF, Past Papers browse,
Pairing Scheme / Smart Syllabus / Model Papers / Mock Exams & Test Series as separate front
categories (sidebar + home Free Downloads cards; no single "Board Material" box), Saved Papers
(localStorage), Premium pricing + WhatsApp. Back navigation: every page/overlay pushes a history
entry, phone/browser back steps back and restores the previous scroll position.

Ported 2026-12-21: Firebase Premium login/device binding (same users/<gmail> record),
Board Pattern pairing-scheme generator (Quarter/Half/75/Full, 80% MCQ exercise, Long exercise-only,
2 Definitions, 4 Past Short 9/11), E-Sheet maker (5 free then Premium), Smart Syllabus toggle,
6 paper versions (Board/Standard/Compact Table/Spacious/Landscape Double/Board Table),
English/Urdu/Bilingual medium print, KaTeX formulas, Montserrat font, + Pick button.
Admin panel remains the existing admin.html on the domain (unlinked).

UI language rule (2026-12-21): website UI text is English only — no Roman Urdu (e.g. "New Paper", not "Naya Paper"). Urdu-medium/bilingual question content stays as-is.
