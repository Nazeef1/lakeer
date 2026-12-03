# Evaluation on the two real handwritten photos (2026-12-03)

Run with `npx tsx scripts/eval.ts http://localhost:3000 real-discriminant quick` and `... real-binomial confused`.
Simulated students never see the answer key. "Leaks" counts tutor messages that stated the answer before the student had written it themselves.

| sample (real photo) | student | break line found | AI vs engine | turns to fix | finished | ladder path | leaks |
|---|---|---|---|---|---|---|---|
| real-discriminant | Aarav (quick) | ✓ line 7 | agree | 1 | ✓ | point | 0 |
| real-binomial | Meera (confused) | ✓ line 2 | agree | 3 | ✓ | point → trial | 0 |

Transcription of both photos: every line read correctly (including a scribbled-over "b = 2", cursive x and an "A:" prefix).
