# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
_(none yet)_

## Product decisions
_(none yet)_

## Open issues
- 2026-12-31 · Live Stripe account has no product/price catalog for this project: 0 active products with metadata shipsite_project_id=prj_95ddae79-68e and 0 archived; live coupon sgg-first-month-200 404 (test mode only). Live /api/pay/ — why: Live Stripe read-only verification 2026-12-31 for prj_95ddae79-68e: 204 active products scanned, 0 tagged for project; 12 live subscriptions scanned, 0 for project; Worker production version c5ed9400 live on domain; exact enabled unified-gateway endpoint prese (from run_5c8808a5-7b1)

## Lessons
- 2026-12-31 · tool_specs 的验收样例：非报错用例的 given 里不能出现空字符串（用纯空白如 " " 代表“没给内容”，空串只允许出现在 expectedState 为 error 的用例）；文件输入不能放进 given，必须写在 files 里以 {name, mimeType, base64} 给出。 — why: check_design 会整份丢弃不可执行的 tool_specs，报 which case and which key。 (from run_84453fa9-f93)
