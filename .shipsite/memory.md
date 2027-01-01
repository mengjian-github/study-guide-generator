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
- 2027-01-01 · 设计方向定为「荧光讲义 Highlighter Handout」：荧光黄绿 #DCEF52 只铺色场、进度条与页码签，橄榄绿 #556F00 才承担可点动作与链接；纸白 #FFFFFF 工作台、浅绿灰 #F5F7F1 阅读底、浅阶块 #EDF1E4、墨 #1A1F0B；Spectral 600 + Be Vietnam Pro；全站唯一反复图形是写着 p. N 的荧光页码签。 — why: 荧光绿对浅底对比不足 3:1 不能当 accent（构建会复检 accent≥3:1 on ground）；配色依据是已测量的 /images/exam-week-desk.png（摊开的教材与荧光笔）。 (from run_9d1364fa-e09-design)

## Open issues
- 2027-01-01 · QA keeps finding: content:search-identity:/:"study guide generator" 380/1700 distinct visible words. Check the mounted content and rendered sections. — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_14cba8e9-eff-infra-qa)
- 2027-01-01 · QA keeps finding: content:search-identity:/cheat-sheet-maker/:"cheat sheet maker" at 0.913% in 2629 visible words. Require 1-3% with no repeated phrase in a sentence. — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_14cba8e9-eff-infra-qa)
- 2026-12-31 · Live Stripe account has no product/price catalog for this project: 0 active products with metadata shipsite_project_id=prj_95ddae79-68e and 0 archived; live coupon sgg-first-month-200 404 (test mode only). Live /api/pay/ — why: Live Stripe read-only verification 2026-12-31 for prj_95ddae79-68e: 204 active products scanned, 0 tagged for project; 12 live subscriptions scanned, 0 for project; Worker production version c5ed9400 live on domain; exact enabled unified-gateway endpoint prese (from run_5c8808a5-7b1)

## Lessons
- 2027-01-01 · 设计契约的顶层 JSON 除视觉与结构字段外，还必须带 backend_mode、implementation_status、api_routes、data_stores、migrations、secret_names、blockers 七个键；缺任一项下游构建门禁整份退回。 — why: run_9d1364fa-e09-design 的第二版草稿通过 check_design 却被下游构建门禁以 contract_violation: missing keys 退回，第三轮补齐后留存契约七键齐备。 (from run_52dfcf52-660)
- 2027-01-01 · check_design 的组件规范检查读的是契约顶层的 components 字段：只把控件样子写在 design_system.variant_defaults 里不算通过，必须在顶层 components 逐项写主按钮、次按钮、未就绪（disabled）态、上传区 Dropzone、文本输入与粘贴框、下拉、滑杆及各自 hover／focus-visible／active／disabled 状态。 — why: 本站在第一稿只在 variant_defaults 里描述控件，被 check_design 报 components finding 一次。 (from run_9d1364fa-e09-design)
- 2026-12-31 · tool_specs 的验收样例：非报错用例的 given 里不能出现空字符串（用纯空白如 " " 代表“没给内容”，空串只允许出现在 expectedState 为 error 的用例）；文件输入不能放进 given，必须写在 files 里以 {name, mimeType, base64} 给出。 — why: check_design 会整份丢弃不可执行的 tool_specs，报 which case and which key。 (from run_84453fa9-f93)
