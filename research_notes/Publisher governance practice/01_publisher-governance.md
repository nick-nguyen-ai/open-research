# Publisher governance practice - submission life cycle

Research date: 2026-12-02. Purpose: ground the A4E platform's governance (spec section 9, 5.1, 6) in common practice of AI and scientific publishing venues.

Every source was fetched or attempted on 2026-12-02. The "Source log" at the end gives each page, URL and outcome (fetched, search snippet only, or failed). COPE and ACM pages returned HTTP 403 to automated fetching; statements about them are labelled "snippet only" or "UNVERIFIED". Venue names in the left-hand columns use the venues' own words (submission, accept, rebuttal, area chair, withdrawn); platform columns use the A4E glossary.

## 1. Before review

### Takeaway
All venues screen before review on format, scope, anonymity and duplicate publication, and increasingly on disclosures (LLM use, conflicts, checklists); failing a screen is a desk rejection with no reviewer involved.

### Cited Findings
- Desk rejection grounds at NeurIPS 2026: format or page-limit violations, broken double-blind rules, dual submission, inaccurate conflict declarations, and gross negligence by authors who also review. [NeurIPS 2026 Main Track Handbook](https://neurips.cc/Conferences/2026/MainTrackHandbook)
- ICLR 2026 adds undisclosed significant LLM use, placeholder abstracts and a title/abstract change that makes the paper a different work. [ICLR 2026 Author Guide](https://iclr.cc/Conferences/2026/AuthorGuide)
- JMLR's editor-in-chief can reject without review if a paper is clearly below standard, out of scope, or has no suitable action editor; over-long papers need a justification. [JMLR author info](https://www.jmlr.org/author-info.html)
- JOSS screens on four gates (six months of public history, evidence of research use, open practices, iterative development); a screen failure may be a "not yet". [JOSS submitting](https://joss.readthedocs.io/en/latest/submitting.html)
- Anonymity: NeurIPS, ICML, ICLR and TMLR are double-blind ([NeurIPS 2025 CfP](https://neurips.cc/Conferences/2025/CallForPapers), [ICML 2025 CfP](https://icml.cc/Conferences/2025/CallForPapers), [TMLR editorial policies](https://jmlr.org/tmlr/editorial-policies.html)); JOSS and Distill review openly in public GitHub issues ([JOSS](https://joss.readthedocs.io/en/latest/submitting.html), [Distill](https://distill.pub/journal/)); the ICLR Blogposts track is anonymised but only loosely, through a public pull request. [ICLR Blogposts 2025](https://iclr-blogposts.github.io/2025/submitting/)
- Dual submission: substantially similar work published or under review at another archival venue is banned everywhere studied; non-archival workshops and preprints are allowed. NeurIPS 2026 also bans thin slicing. [NeurIPS 2026 Handbook](https://neurips.cc/Conferences/2026/MainTrackHandbook); [TMLR](https://jmlr.org/tmlr/editorial-policies.html); [ICLR 2026](https://iclr.cc/Conferences/2026/AuthorGuide)
- ICML 2026 requires same-author concurrent submissions on related topics to cite each other; abuse can cascade to desk rejection of all papers by every author of the offending paper. [ICML blog, 8 Jan 2026](https://blog.icml.cc/?p=1091)
- JMLR accepts extended conference papers only if they cite, disclose and attach the earlier paper and explain substantive differences. [JMLR](https://www.jmlr.org/author-info.html)
- Conflicts of interest: TMLR counts institutions of the past three years, family, advisors and recent collaborators, and forbids false declarations ([TMLR](https://jmlr.org/tmlr/editorial-policies.html)); JMLR treats advisor ties as lifelong and collaborations within three years as conflicts ([JMLR](https://www.jmlr.org/author-info.html)); ICMJE asks reviewers to disclose and step back, and editors to recuse and publish their own disclosures. [ICMJE COI](https://www.icmje.org/recommendations/browse/roles-and-responsibilities/author-responsibilities--conflicts-of-interest.html)
- LLM-use disclosure: NeurIPS asks for it in the method when LLM use is important or non-standard, not for editing ([NeurIPS 2026 Handbook](https://neurips.cc/Conferences/2026/MainTrackHandbook)); ICLR 2026 requires a separate section for significant use ([ICLR 2026](https://iclr.cc/Conferences/2026/AuthorGuide)); JOSS requires tools, versions, where used and confirmation of human validation ([JOSS](https://joss.readthedocs.io/en/latest/submitting.html)); ICMJE requires disclosure in acknowledgements or methods ([ICMJE authorship](https://www.icmje.org/recommendations/browse/roles-and-responsibilities/defining-the-role-of-authors-and-contributors.html)). ICML encourages disclosure. [ICML 2025](https://icml.cc/Conferences/2025/CallForPapers)
- Other disclosures: NeurIPS requires a paper checklist and a funding disclosure at camera-ready, and encourages code and data. [NeurIPS 2025 CfP](https://neurips.cc/Conferences/2025/CallForPapers)

### Inferences
- The platform's deterministic CI already acts as an automated desk check, stricter and more consistent than human screening. What it lacks are the declaration-type screens: LLM use, conflicts, prior or external publication.

### Gaps
- NeurIPS 2026 checklist contents were not fetched.

## 2. During review

### Takeaway
Three reviewers is the norm for full papers; a human (area chair or action editor) recommends or decides; decisions are mostly accept/reject at conferences and accept/minor revision/reject at journals; authors respond once (conferences) or iteratively (rolling journals).

### Cited Findings
- Three or more reviewers: TMLR (at least three) ([TMLR](https://jmlr.org/tmlr/editorial-policies.html)), JMLR (three) ([JMLR](https://www.jmlr.org/author-info.html)), NeurIPS workshops (three) ([NeurIPS workshop guidance 2025](https://neurips.cc/Conferences/2025/CallForWorkshopsGuidance)); JOSS uses two or more ([JOSS](https://joss.readthedocs.io/en/latest/submitting.html)).
- Who decides: at NeurIPS the area chair recommends with senior area chairs, and program chairs decide; consensus is not required. [NeurIPS 2025 reviewer guidelines](https://neurips.cc/Conferences/2025/ReviewerGuidelines). TMLR and JMLR action editors decide ([TMLR](https://jmlr.org/tmlr/editorial-policies.html), [JMLR](https://www.jmlr.org/author-info.html)); JOSS reviewers recommend and the editor decides. [JOSS review criteria](https://joss.readthedocs.io/en/latest/review_criteria.html)
- Decision categories: TMLR uses accept as is, accept with minor revisions, reject ([TMLR](https://jmlr.org/tmlr/editorial-policies.html)); JMLR only accept or reject, with rejections marked resubmittable or not ([JMLR](https://www.jmlr.org/author-info.html)); JOSS reviewers grade accept, minor or major revisions ([JOSS](https://joss.readthedocs.io/en/latest/review_criteria.html)).
- Acceptance criteria: TMLR asks only whether claims are supported by accurate, convincing evidence and whether some readers would be interested; novelty, significance and state of the art are not required. [TMLR acceptance criteria](https://jmlr.org/tmlr/acceptance-criteria.html)
- Author response: NeurIPS gives one week, plain text, 10,000 characters per review, no revised PDF, new results allowed but the original submission is the basis. [NeurIPS 2026 Handbook](https://neurips.cc/Conferences/2026/MainTrackHandbook). ICLR allows revised PDFs during discussion, compared by diff, and over-large changes may be ignored. [ICLR 2026](https://iclr.cc/Conferences/2026/AuthorGuide). TMLR allows revisions during discussion. [TMLR](https://jmlr.org/tmlr/editorial-policies.html)
- Reviewers at NeurIPS must acknowledge the rebuttal and explain any changed score. [NeurIPS 2025 reviewer guidelines](https://neurips.cc/Conferences/2025/ReviewerGuidelines)
- Time limits: NeurIPS runs a fixed calendar (reviews about five weeks, rebuttal one week, discussion two weeks) ([NeurIPS 2025 reviewer guidelines](https://neurips.cc/Conferences/2025/ReviewerGuidelines)); JOSS expects author replies in about two weeks and fixes in four to six, and prolonged silence can lead to rejection ([JOSS](https://joss.readthedocs.io/en/latest/submitting.html)); JMLR gives no fixed timeline ([JMLR](https://www.jmlr.org/author-info.html)).
- Reviewer duties: confidentiality, no attempt to identify authors, honest bidding, no sub-reviewers, run code only in isolation, do not share submissions with LLMs. [NeurIPS 2025 reviewer guidelines](https://neurips.cc/Conferences/2025/ReviewerGuidelines); [NeurIPS LLM policy](https://neurips.cc/Conferences/2025/LLM)
- ICML 2026 let authors choose whether their paper may be reviewed with LLM assistance (Policy B) or not (Policy A). [ICML 2026 LLM policy, search snippet](https://icml.cc/Conferences/2026/LLM-Policy)

### Inferences
- The platform's 3/2/1/1 reviewer counts match the full-paper norm (3); the lighter counts go below JOSS (2) and NeurIPS workshop guidance (3), which is defensible only because Tutorial and Note verdicts are backed by Appeal and Verification. Its claims-versus-evidence checks follow TMLR's criterion closely.
- The platform's rounds resemble rolling-journal revision (TMLR, JOSS) rather than a single conference rebuttal; that is the better fit for an always-open platform.

### Gaps
- TMLR editor guide (timelines for action editors) returned 404.

## 3. If rejected

### Takeaway
Authors get the reviews and a reasoned decision; resubmission is allowed at journals as a new submission that links the old one and says what changed; no appeal against a decision is described on any ML venue page fetched.

### Cited Findings
- TMLR: a rejected paper may be revised and resubmitted only as a new submission linking the earlier one and describing changes; the action editor may say whether a significantly revised version would be considered. [TMLR](https://jmlr.org/tmlr/editorial-policies.html)
- JMLR: rejections are marked resubmittable or not; resubmission needs explicit permission from an action editor. [JMLR](https://www.jmlr.org/author-info.html)
- JOSS: a screening rejection may be "not yet"; resubmit once gaps are fixed, suggested after six months or more. [JOSS](https://joss.readthedocs.io/en/latest/submitting.html)
- ICLR: rejected papers become non-archival and may go elsewhere, but their reviews stay public on OpenReview. [ICLR 2026](https://iclr.cc/Conferences/2026/AuthorGuide)
- NeurIPS: reviews of rejected papers stay private unless authors opt in within two weeks. [NeurIPS 2026 Handbook](https://neurips.cc/Conferences/2026/MainTrackHandbook)
- Appeals: no appeal process is described by NeurIPS ([Handbook](https://neurips.cc/Conferences/2026/MainTrackHandbook)), ICML, TMLR ([TMLR](https://jmlr.org/tmlr/editorial-policies.html)) or JMLR ([JMLR](https://www.jmlr.org/author-info.html)). NeurIPS 2025 program chairs said decisions cannot be revisited after the fact; position-track chairs were only considering a public appeals process. [NeurIPS blog, search snippet](https://blog.neurips.cc/2025/09/30/reflections-on-the-2025-review-process-from-the-program-committee-chairs/)
- ACM states a decision stands if no appeal is requested, implying an appeal route for misconduct findings. [ACM claims process, search snippet](https://acm.org/publications/policies/claims-process). COPE guidance on appeals and complaints: UNVERIFIED (pages blocked); background knowledge is that COPE expects journals to have a published appeals mechanism.

### Inferences
- The platform's Appeal, heard by an Editor, is more generous than ML venues and closer to journal ethics practice. It is justified because LLM reviewers are uncalibrated early on (spec 9, honest limits).

### Gaps
- No verified cooling-off period at any ML venue other than the JOSS six-month suggestion.

## 4. If accepted

### Takeaway
Conferences allow limited camera-ready changes without re-review (one extra page, responses to reviews, non-substantial title/abstract edits); reviews and decisions are increasingly published alongside the paper; code release is encouraged, not required.

### Cited Findings
- NeurIPS 2026: one extra page; title and abstract only non-substantially changed; authors should update in response to reviews; code and data de-anonymised; minor changes allowed for a short time after the conference. [Handbook](https://neurips.cc/Conferences/2026/MainTrackHandbook)
- JMLR: minor revisions after acceptance are usually checked only by the action editor. [JMLR](https://www.jmlr.org/author-info.html)
- Published alongside: NeurIPS publishes reviews, meta-reviews and discussion for accepted papers ([Handbook](https://neurips.cc/Conferences/2026/MainTrackHandbook)); TMLR and ICLR publish everything on OpenReview ([TMLR](https://jmlr.org/tmlr/editorial-policies.html), [ICLR 2026](https://iclr.cc/Conferences/2026/AuthorGuide)); Distill publishes reviews of published work ([Distill](https://distill.pub/journal/)); JOSS reviews are public GitHub issues. [JOSS](https://joss.readthedocs.io/en/latest/submitting.html)
- Version of record: JOSS publishes against a tagged software release archived with its own DOI. [JOSS](https://joss.readthedocs.io/en/latest/submitting.html)

### Inferences
- The platform is stricter: any change after review needs a new Round on the new fingerprint. Since a Round is cheap and local, keeping this is reasonable, and an exemption would conflict with spec 6.2 item 4 (the latest Round must match the current fingerprint).

### Gaps
- None material.

## 5. After publication

### Takeaway
Common practice distinguishes a correction (honest, non-invalidating error), a new version (every change dated, earlier versions kept), an expression of concern (unresolved doubts) and a retraction (invalid results or misconduct, article kept visible and marked).

### Cited Findings
- ICMJE: errors of fact get a prompt correction notice that cites the original; a revised article lists what changed and when; earlier versions are archived and accessible; older versions flag that newer ones exist; scientific debate is not an error. [ICMJE corrections](https://www.icmje.org/recommendations/browse/publishing-and-editorial-issues/corrections-and-version-control.html)
- ICMJE: when an error invalidates results, retraction, or retraction with republication after further review, is used. [same](https://www.icmje.org/recommendations/browse/publishing-and-editorial-issues/corrections-and-version-control.html)
- ICMJE: expressions of concern and retractions are clearly labelled and linked both ways; a retraction states the reason; retracted articles stay available and marked in every format; an expression of concern may be issued while an investigation runs. [ICMJE misconduct](https://www.icmje.org/recommendations/browse/publishing-and-editorial-issues/scientific-misconduct-expressions-of-concern-and-retraction.html)
- COPE (snippet only): retraction is not appropriate when main findings remain reliable and a correction suffices; expression of concern when evidence is inconclusive or investigation pending. ICMJE refers to 2025 COPE retraction guidelines, so a newer version than the 2019 one exists. [ICMJE misconduct page](https://www.icmje.org/recommendations/browse/publishing-and-editorial-issues/scientific-misconduct-expressions-of-concern-and-retraction.html); COPE page blocked.
- arXiv: every change creates a new dated version; earlier versions stay public; the Comments field explains each replacement; withdrawal is itself a new version with a public reason and does not erase earlier versions; announced papers cannot be removed. [arXiv replace](https://info.arxiv.org/help/replace.html); [arXiv withdraw](https://info.arxiv.org/help/withdraw.html)
- NeurIPS may investigate LLM-policy compliance after publication and revoke publication status. [NeurIPS LLM policy](https://neurips.cc/Conferences/2025/LLM)
- Distill ran post-publication review in public GitHub issues; unaddressed significant issues could be shown in the article margin. [Distill](https://distill.pub/journal/)
- JOSS: co-authors must notify of needed corrections or retractions; COI discovered after publication can lead to retraction. [JOSS](https://joss.readthedocs.io/en/latest/submitting.html)

### Inferences
- The platform's Update and Discrepancy cover "new version" and part of "raise a concern". It has no retraction, no expression of concern, no lightweight correction and no visible change log between Versions on the site (git history alone is not the reader-facing record that ICMJE and arXiv expect).

### Gaps
- COPE full text on author right of reply and investigation steps not verified.

## 6. Changes in authorship or type

### Takeaway
Conferences freeze the author list at the abstract deadline; journals allow changes only with an explanation and the written agreement of all authors and the person affected; venues do not adjudicate disputes; track switching during review is banned.

### Cited Findings
- ICML: additions or removals after the abstract deadline need written justification and are approved only in exceptional cases. [ICML 2025](https://icml.cc/Conferences/2025/CallForPapers). NeurIPS 2026: only order may change after the abstract deadline; accepted papers cannot add or remove authors. [Handbook](https://neurips.cc/Conferences/2026/MainTrackHandbook). ICLR the same. [ICLR 2026](https://iclr.cc/Conferences/2026/AuthorGuide)
- ICMJE: four authorship criteria; changes need an explanation plus signed agreement from all listed authors and the person added or removed; editors do not settle disputes, the institution does; AI cannot be an author. [ICMJE authorship](https://www.icmje.org/recommendations/browse/roles-and-responsibilities/defining-the-role-of-authors-and-contributors.html)
- CRediT: 14 contributor roles, an ANSI/NISO standard since 2022, used alongside authorship, not to decide it. [CRediT](https://credit.niso.org/)
- JOSS: name changes keep the DOI, with no notice, but are visible in public commit history. [JOSS](https://joss.readthedocs.io/en/latest/submitting.html)
- Type/track: NeurIPS 2026 forbids switching tracks and simultaneous submission to multiple tracks. [NeurIPS 2026 CfP](https://neurips.cc/Conferences/2026/CallForPapers)

### Inferences
- The platform's `update` Ruling for an author or type change matches the journal model; it should also require recorded consent from every listed author and the person affected.

## 7. Misconduct

### Takeaway
Common definitions cover fabrication, falsification, plagiarism, duplicate or sliced publication, undisclosed conflicts and, newly, review manipulation (collusion, prompt injection, LLM-written reviews); sanctions are graded from removal of the work to multi-year bans, after the accused can respond.

### Cited Findings
- ICMJE: fabrication, falsification (including image manipulation), deliberately hidden relationships, plagiarism; deliberate failure to report relationships on the disclosure form is misconduct. [ICMJE misconduct](https://www.icmje.org/recommendations/browse/publishing-and-editorial-issues/scientific-misconduct-expressions-of-concern-and-retraction.html); [ICMJE COI](https://www.icmje.org/recommendations/browse/roles-and-responsibilities/author-responsibilities--conflicts-of-interest.html)
- NeurIPS 2026: collusion and plagiarism sanctions include removal from reviewing, rejection of all papers, sharing identities with sister conferences, notifying institutions and future sanctions; prompt injection or other review manipulation is prohibited; ethics violations can revoke publication status. [Handbook](https://neurips.cc/Conferences/2026/MainTrackHandbook)
- ICML 2026: cascading desk rejection for prompt injection, collusion, low-quality AI content and thin slicing. [ICML blog](https://blog.icml.cc/?p=1091). Reviewer LLM violations detected by hidden phrases, every flag checked by a human, 795 reviews removed, 497 papers desk-rejected, 51 reviewers removed; no appeal route described. [ICML blog, 18 Mar 2026](https://blog.icml.cc/2026/03/18/)
- JMLR plagiarism procedure: the accuser documents, the accused responds, the journal decides. [JMLR](https://www.jmlr.org/author-info.html)
- ACM (snippet only): penalties scale with form, intent and severity, include retraction and bans on submission or involvement, are applied at graded levels after committee investigation, highest levels referred to the Publications Board; an appeal route exists. [ACM plagiarism](https://www.acm.org/publications/policies/plagiarism); [ACM penalties](https://www.acm.org/publications/policies/penalties-for-publication-violations). Exact levels UNVERIFIED.
- TMLR: falsely declaring a conflict and duplicate accounts to evade quotas are banned. [TMLR](https://jmlr.org/tmlr/editorial-policies.html)

### Inferences
- The platform's misconduct list is specific to its own failure modes (deleted rounds, model substitution, Note splitting) but misses plagiarism, prompt injection aimed at Reviewers, undisclosed conflicts, fabricated Verifications or reciprocal star trading, and has no stated procedure (notice, response, ruling, appeal) or graded sanctions.

## 8. Recognition

### Takeaway
Venues recognise reviewers with free registration or awards and recognise papers with certifications or badges separate from acceptance.

### Cited Findings
- NeurIPS top reviewers get complimentary registration (search results only). [NeurIPS reviewer comps](https://neurips.cc/ReviewerComps/8b4e50467fa0419e90acecdf9489b42d)
- ICML 2026 gives free registration to the top 25% of reviewers. [ICML blog](https://blog.icml.cc/?p=1091)
- TMLR certifications: Outstanding, Featured, Reproducibility, Survey, Expert (papers by highly rated TMLR reviewers), J2C. [TMLR](https://jmlr.org/tmlr/editorial-policies.html)
- ACM artifact badges: page blocked (403); UNVERIFIED background: badges for artifacts available, evaluated (functional, reusable) and results reproduced or replicated, awarded by a separate evaluation committee, independent of acceptance.

### Inferences
- Stars for Verifiers and Editors parallel reviewer awards; Verified parallels TMLR's Reproducibility certification and ACM's reproduced badge. Recognition is the area where the platform already matches or exceeds practice.

## 9. Standards changes

### Takeaway
Conferences change rules between annual cycles and announce them in advance; no transition rule for in-flight papers was found at rolling venues.

### Cited Findings
- ICML announced 2026 rule changes by blog before the cycle and wrote them into the call and policy pages. [ICML blog](https://blog.icml.cc/?p=1091)
- Conferences fix rules per annual cycle (each year has its own call and handbook). [NeurIPS 2026 Handbook](https://neurips.cc/Conferences/2026/MainTrackHandbook)

### Inferences
- The venues studied change criteria between cycles, announced in advance, so in-flight papers are judged by the rules in force at submission. Rolling venues (TMLR, JMLR) publish no explicit transition rule that was found.

### Gaps
- No source found for how a rolling journal treats papers under review when its criteria change.

## 10. Lighter tracks

### Takeaway
Light formats relax length, archival status, anonymity and novelty, but keep ethics, conflict and disclosure rules and a human decision.

### Cited Findings
- Workshops: typically 4 pages, often non-archival, sometimes not anonymous, and may accept work under review or published elsewhere. [ML x OR workshop call](https://connect.informs.org/discussion/call-for-papers-neurips-2025-workshop-on-mlor-mathematical-foundations-and-operational-integration-of-machine-learning-for-uncertainty-aware-decision-making-1); [MAR workshop call](https://www.aclweb.org/portal/content/call-papers-august-31-5th-multimodal-algorithmic-reasoning-workshop-neurips-2025) (search snippets). NeurIPS asks for three reviews per workshop paper, at most three papers per reviewer, conflict management, and organizers state archival status. [NeurIPS workshop guidance 2025](https://neurips.cc/Conferences/2025/CallForWorkshopsGuidance)
- Software papers (JOSS): short paper, review centres on the artifact (install, run, docs, tests), two or more reviewers, open review, editor decides. [JOSS](https://joss.readthedocs.io/en/latest/review_criteria.html)
- Blog posts (ICLR Blogposts): Markdown via pull request, loose anonymity, review on OpenReview, accepted posts merged. [ICLR Blogposts](https://iclr-blogposts.github.io/2025/submitting/)
- Distill: editorial screen then reviewers, all in public issues; reviewer worksheet doubles as self-evaluation. [Distill](https://distill.pub/journal/)

### Inferences
- What lighter tracks relax: length, archival status, anonymity, novelty, and often rebuttal. What they keep: conflict rules, plagiarism and dual-publication rules, disclosure (JOSS AI disclosure), and a human decision.

### Gaps (sections 6 to 10)
- Desk-reject visibility on OpenReview was not answered by the pages fetched; ICLR 2026 covers only withdrawn and rejected papers.
- ICML 2026 call for papers and full LLM policy page were not fetched; ICML rules above cite the 2025 call and 2026 blog posts and a search snippet.
- ACM badging and penalty levels, and COPE guidance on appeals and right of reply, could not be fetched (403).
- No official NeurIPS top-reviewer criteria found.

## A. Common-practice baseline

| Event | Shared practice | Followed by |
|---|---|---|
| Submit | Declared track or type, fixed format, author list fixed early, required disclosures (conflicts, LLM use, funding, checklist). | NeurIPS, ICML, ICLR, TMLR, JMLR, JOSS |
| Desk check | Rejection without review for format, scope, anonymity, dual submission, missing disclosures or reviewing duty. | NeurIPS, ICML, ICLR, JMLR, JOSS |
| Review | About three independent reviewers for a full paper, fewer for light formats; confidential, conflict-free, structured form. | NeurIPS, TMLR, JMLR, NeurIPS workshops; JOSS 2+ |
| Decision | A named human (area chair, action editor, editor) decides with a written reason; accept, minor revision or reject. | NeurIPS, TMLR, JMLR, JOSS |
| Appeal | No appeal against a decision is described on the ML venue pages fetched; publishing-ethics bodies have an appeal route for misconduct findings. | not described by NeurIPS, ICML, TMLR, JMLR pages fetched; ACM (snippet); COPE (unverified) |
| Revise and resubmit | Allowed as a new submission linking the prior one and stating changes. | TMLR, JMLR, JOSS |
| Accept | Small changes without re-review; substantive changes not allowed. | NeurIPS, ICML, ICLR, JMLR |
| Publish | Paper published with reviews and decision, increasingly with code. | ICLR, TMLR, NeurIPS (accepted), JOSS, Distill |
| Correct | Dated correction notice for honest, non-invalidating errors, linked both ways. | ICMJE, COPE (snippet) |
| Update | Each change is a new dated version with a change note; earlier versions stay accessible. | arXiv, ICMJE, JOSS |
| Raise a concern | Anyone may report; editors investigate, the author responds; expression of concern while unresolved. | ICMJE, JMLR, Distill, COPE (snippet) |
| Retract or withdraw | Item stays visible, marked, with a reason; never deleted. | ICMJE, arXiv, ICLR |
| Change authors | Frozen early (conferences) or allowed with explanation and consent of all authors and the affected person (journals). | ICML, NeurIPS, ICLR, ICMJE |
| Misconduct | Defined list, accused responds, graded sanctions up to bans; review manipulation now included. | NeurIPS, ICML, JMLR, ACM (snippet), ICMJE |

## B. Mapping onto the platform

| Event | Common practice | Platform today | Compare | Paper rule (recommended) | Technical report, Tutorial, Note |
|---|---|---|---|---|---|
| Submit | Declared track, disclosures | Author declares type in frontmatter; no conflict, LLM-use or external-publication fields | Missing (disclosures) | Add required frontmatter: `llm_use` (tools, versions, role), `external_publication` (link or none), contributor roles (CRediT, optional) | Same fields; for Tutorial and Note a one-line `llm_use` is enough |
| Desk check | Human scope/format screen | Deterministic CI script checks; type file must exist | Stricter on format, missing a scope screen | Keep CI. Add a script check that disclosure fields are present | Same |
| Anonymity | Double-blind at ML venues; open at JOSS, Distill | Open (git); Reviewers are context-free LLMs | Different, for a good reason | Keep open: LLM Reviewers have no relationship to authors, and git attribution is required | Same |
| Review | 3 humans, structured form, confidential | 3 / 2 / 1 / 1 LLM Reviewers, Checks and Dimensions, isolated sandbox | Same count for Paper; review is local | Keep 3 Reviewers plus the Editor's independent run | Keep 2 / 1 / 1 |
| Decision | Human decides with reasons | Script combines verdicts; humans decide only through Rulings (splits, Appeals, updates); the Paper's independent run is the same LLM review run by an Editor, not a human merit judgement | Looser on human judgement | Keep: reproducible, published LLM verdicts plus Appeals and Verification replace a human decision-maker at internal scale | Same; Editor Ruling needed on splits for Technical report |
| Author response | One rebuttal or iterative revision | New Round after fixes, unlimited, all Rounds published | Same as rolling journals; stricter on transparency | Keep. Add: stale pull request with no activity for a stated period is closed (JOSS model) | Same |
| Appeal | None at ML venues; ethics bodies expect one | Appeal to an Editor, 5 working days, escalate to owner | More generous to authors than ML venues | Keep. Add: the Editor hearing an Appeal is not the one who did the independent run; one further Appeal to the owner | Same |
| Revise and resubmit | New submission linking prior, stating changes | Not defined; a failed pull request simply stays open or is closed | Missing | A closed, unpublished pull request may be reopened as a new pull request that links the old one and lists what changed; earlier Rounds are carried as history | Same |
| Publish | Reviews, decision, code published | Scorecards, Rulings and evidence published with the Contribution | Stricter | Keep | Keep |
| Accept changes | Small changes without re-review | Any change needs a new Round on the new fingerprint | Stricter, good reason (Rounds are cheap) | Keep: every change needs a new Round (and a new independent run). An exemption would break spec 6.2 item 4 (latest Round's fingerprint must equal the content) | Same: a new Round, which is cheap for one Reviewer |
| Update | New dated version, change note, earlier versions accessible | New Version replaces old on site; git keeps history | Looser on reader-facing record | Each Version carries a dated change note; the page lists and links earlier Versions and their Scorecards | Same |
| Correct | Correction notice for honest errors | None short of a full Update | Missing | Treat as an Update with a `correction` note shown on the page | Same |
| Raise a concern | Anyone reports, editor investigates, author replies, expression of concern | Discrepancy on a must-pass Check only; badge removed if confirmed | Partly missing | Add a general concern record (plagiarism, data, ethics, authorship) heard by an Editor; author reply recorded; an "under concern" notice while open | Same |
| Retract or withdraw | Kept visible, marked, reasoned | Only Superseded (replaced by another Contribution) | Missing | Add a Retracted lifecycle value: page stays, marked, with the Ruling's reason; stars removed. Author withdrawal of a published Contribution becomes the same, with the author's reason | Same |
| Change authors | Explanation plus consent of all | `update` Ruling by an Editor | Same, partly | Keep the Ruling and require recorded consent of every listed author and the person affected | Same |
| Change type | Track switch banned during review | `update` Ruling | Looser, acceptable | Keep; the new type's full Checks and Reviewers apply, stars adjusted to the new type | Same |
| Misconduct | Defined list, procedure, graded sanctions, appeal | List of five; Editor may remove stars; repeat cases to owner | Looser (no procedure) | Add plagiarism, prompt injection aimed at Reviewers, undisclosed conflicts, fabricated Verifications and star trading; procedure (proposal, durations not sourced): notice, 10 working days to reply, reasoned Ruling, Appeal to owner; graded sanctions from warning to Retraction to a time-limited bar from Editor or Verifier roles | Same: ethics rules do not lighten by type |
| Recognition | Reviewer awards, certifications | Stars; Verified status | Same | Keep | Keep |
| Standards change | Announced before the cycle; in-flight papers judged by old rules | New criteria version applies immediately to open pull requests; published work keeps its Scorecard | Stricter for in-flight work, good reason (re-review is cheap) | Keep, but announce each criteria version with an effective date ahead of use (one week is a proposal, not sourced) | Same |

## C. Gaps in the platform's governance

1. Withdrawal before publication and resubmission: no rule for an abandoned or closed pull request, or how a fresh attempt relates to earlier Rounds. ICLR keeps withdrawn submissions public; TMLR requires linking the prior attempt.
2. Retraction and expression of concern: the only end states are published and Superseded. The glossary lists "Withdrawn" as a word to avoid for Superseded, so a new term (for example Retracted) is needed rather than reusing it.
3. Conflict-of-interest declaration: only "an Editor never rules on their own work". Close collaborators ruling, verifying or re-running each other's work is not addressed. The spec deliberately avoids team-based rules, so a self-declared conflict with recusal fits better than an enforced one.
4. LLM-use disclosure: required at ICLR 2026, JOSS and ICMJE; the platform's own Write skill drafts text, so the absence is notable.
5. Dual publication with external venues: no rule on posting work already published elsewhere, or on later external submission. Common practice treats a non-archival internal platform as compatible but requires disclosure and linking.
6. Prompt injection aimed at Reviewers: reported as a C-R4 finding but missing from the misconduct list, while NeurIPS 2026 and ICML 2026 sanction it.
7. Misconduct procedure: no notice-and-response step, no graded sanctions, no appeal against a sanction.
8. General concerns: Discrepancy covers only a re-run disagreeing on a must-pass Check; plagiarism, data, ethics and authorship concerns have no route.
9. A labelled correction note and a reader-facing change note per Version (the correction itself still goes through a new Round).
10. Author consent for author-list changes.

## D. Proposed graded table

| Governance step | Paper | Technical report | Tutorial | Note |
|---|---|---|---|---|
| Script checks (desk check) | Full | Full | Full | Full |
| Disclosures (LLM use, conflicts, external publication) | Full | Full | Light (one line each) | Light (one line each) |
| LLM Reviewers | Full (3) | Light (2) | Light (1) | Light (1) |
| Dimension minimums | Full | Full | None (advisory) | None (advisory) |
| Editor independent run | Full | None | None | None |
| Editor Ruling on splits | None (script takes 2 of 3) | Full | None | None |
| Appeal | Full | Full | Full | Full |
| Rounds published | Full | Full | Full | Full |
| Resubmission linking prior attempt | Full | Full | Light (link only) | Light (link only) |
| Verification | Full (re-run evidence) | Full (re-run) | Light (follow steps) | Light (check the claim) |
| Update with change note | Full (new independent run) | Full | Full | Full |
| Correction without a new Round | None | None | None | None |
| Concern, expression of concern, Retraction | Full | Full | Full | Full |
| Author-list change with consent | Full | Full | Full | Full |
| Misconduct procedure | Full | Full | Full | Full |

## Source log (all fetched or attempted 2026-12-02)

- NeurIPS 2025 CfP (https://neurips.cc/Conferences/2025/CallForPapers): desk reject for format/page limit, anonymity, dual submission, missing OpenReview profile; double-blind; 9 content pages; mandatory paper checklist; funding disclosure at camera-ready; ethics reviewers cannot reject but PCs can on ethics grounds; one-week author response, no revised PDF during rebuttal; +1 page camera-ready; reviews and meta-reviews public for accepted papers, rejected papers public only if authors opt in; collusion leads to removal and rejection; all authors may be asked to review.
- NeurIPS 2026 CfP (https://neurips.cc/Conferences/2026/CallForPapers): points to Main Track Handbook for LLM, dual submission and reciprocal reviewing details (handbook not fetched); no switching tracks; duplicates and irrelevant papers risk desk rejection from all tracks.
- NeurIPS 2025 LLM policy (https://neurips.cc/Conferences/2025/LLM): any tool allowed; method-relevant LLM use described in the paper, editing use need not be; authors fully accountable; only humans can be authors; NeurIPS may investigate after acceptance and revoke publication status (example: unchecked hallucinated references); reviewers must not share submissions with any LLM.
- NeurIPS 2025 reviewer guidelines (https://neurips.cc/Conferences/2025/ReviewerGuidelines): confidentiality, no author identification, honest bidding, no sub-reviewers, run code only in isolation; form = summary, strengths/weaknesses, questions, limitations, ethics; four 1-4 ratings (quality, clarity, significance, originality), overall 1-6, confidence 1-5; AC recommends with SAC, PCs decide; reviewers must acknowledge rebuttal and explain changed scores; late or poor reviewers can lose access to reviews of their own papers.
- ICML 2025 CfP (https://icml.cc/Conferences/2025/CallForPapers): 8 pages; double-blind; dual-submission ban incl. concurrent ICML overlapping-author papers; at least one author per paper must review; negligent reviewers' own papers may be desk rejected; LLM use allowed, authors fully responsible, disclosure encouraged, LLMs cannot be authors; author list frozen after abstract deadline, additions/removals only with written justification in exceptional cases; lay summary at camera-ready.
- ICLR 2025 author guide (https://iclr.cc/Conferences/2025/AuthorGuide): reviews public on OpenReview, public comments, revisions allowed during discussion but must be flagged; author set cannot change.
- ICLR 2026 author guide (https://iclr.cc/Conferences/2026/AuthorGuide): significant LLM use must be disclosed in a section, non-disclosure can lead to desk rejection; reciprocal reviewing (authors on 3+ papers review 6); withdrawn papers after deadline stay public and de-anonymised, submissions cannot be deleted; rejected papers become non-archival but reviews remain; revisions compared via pdfdiff and over-large changes may be ignored; authors frozen after abstract deadline. (Note: the fetched summary gave mixed 2025/2026 dates for the discussion window; treat exact dates as unverified.)
- TMLR editorial policies (https://jmlr.org/tmlr/editorial-policies.html): AE decides; at least 3 reviewers; double-blind; reviews public on OpenReview; revisions during discussion; decisions accept as is, accept with minor revision, reject; AE may say whether a significantly revised version would be considered; resubmission only as new submission linking the earlier one and describing changes; certifications Outstanding, Featured, Reproducibility, Survey, Expert, J2C; COI = institutions past 3 years, family, advisor, recent collaborators, falsely declaring COI forbidden; dual submission bans archival overlap but allows workshops/preprints; LLM assistive use ok, authors responsible, LLMs not authors; per-author submission budget; no appeal process described, misconduct to EiCs.
- TMLR acceptance criteria (https://jmlr.org/tmlr/acceptance-criteria.html): two criteria - claims supported by accurate, convincing evidence; interest to some of the audience and clear communication; novelty, significance, SOTA not required; overclaiming fixed by more evidence or narrower claims; significance recognised via certifications instead.
- TMLR editor guide (https://jmlr.org/tmlr/editor-guide.html): FETCH FAILED (404).
- JMLR author info (https://www.jmlr.org/author-info.html): EiC screens and may reject without review (below standard, out of scope, no AE); AE assigns 3 reviewers, may reject after one short review; only Accept or Reject, with minor revisions checked by AE; rejections marked resubmittable or not; resubmission needs explicit AE permission; conference extensions must cite, disclose, attach prior paper and explain substantive differences; no simultaneous submission; plagiarism procedure: accuser documents, accused responds, JMLR determines; no appeals process described; COI (family, advisor lifelong, collaborators 3 years) declared in cover letter; funding and competing-interest disclosure.
- COPE retraction guidelines (https://publicationethics.org/guidance/guideline/retraction-guidelines and https://publicationethics.org/retraction-guidelines): FETCH FAILED (403).
- ICMJE authorship (https://www.icmje.org/recommendations/browse/roles-and-responsibilities/defining-the-role-of-authors-and-contributors.html): four criteria (substantial contribution; drafting or critical revision; final approval; accountability); others acknowledged; AI not authors, AI use disclosed (acknowledgements for writing, methods for analysis); author add/remove after submission needs explanation and signed agreement of all authors and the person affected; editors do not adjudicate disputes, institution investigates.
- arXiv withdrawal (https://info.arxiv.org/help/withdraw.html): announced papers cannot be removed; withdrawal is a new version marked withdrawn with public comment; earlier versions stay accessible; only owner withdraws; not for updates (use replacement) or journal publication (use journal ref); unannounced submissions can be deleted.
- ACM artifact badging (https://www.acm.org/publications/policies/artifact-review-and-badging-current): FETCH FAILED (403).
- NeurIPS 2026 Main Track Handbook (https://neurips.cc/Conferences/2026/MainTrackHandbook): authors describe LLM/agent use when it is an important or non-standard part of the method; prompt injection or manipulation of reviewing prohibited; reviewers use LLMs only where the 2026 experiment allows and only the sanctioned tool; negligent reviewer-authors lose access to their own reviews, and gross negligence can desk-reject their papers; thin slicing and parallel submission banned, non-archival workshops allowed; inaccurate conflict declarations can cause rejection; no appeal process described; authors frozen after abstract deadline and accepted papers cannot add or remove authors; no PDF revision during response, 10,000-character responses, new results allowed but original submission is the basis; reviews, meta-reviews and discussion public for accepted papers, rejected papers opt-in within two weeks and are not NeurIPS publications; camera-ready +1 page, title/abstract only non-substantial changes, authors should update per reviews, minor changes for a short period after the conference; withdrawal allowed at any point during review; collusion and plagiarism sanctions: removal from reviewing, rejection of all papers, sharing identities with sister conferences, notifying institutions, future sanctions; code-of-ethics violations may revoke publication status.
- NeurIPS 2025 PC chairs' reflections (https://blog.neurips.cc/2025/09/30/reflections-on-the-2025-review-process-from-the-program-committee-chairs/), via search snippet only: decisions not revisited after the fact; position track chairs considering a public appeals process (not confirmed as existing). 21,575 valid main-track submissions, 5,290 accepted (24.52%).
- NeurIPS top reviewers (search results only, https://neurips.cc/ReviewerComps/8b4e50467fa0419e90acecdf9489b42d and institutional announcements): top reviewers receive complimentary registration; official criteria not found.
- ICML 2026 LLM policy (search snippet, https://icml.cc/Conferences/2026/LLM-Policy): Policy A bans LLM use in reviewing; Policy B allows privacy-compliant LLMs but assessment and writing must not be delegated; authors choose whether their paper may be reviewed under B.
- ICML 2026 blog "On violations of LLM review policies" (https://blog.icml.cc/2026/03/18/): hidden-phrase watermark in PDFs; each flag checked by a human; 795 reviews by 506 reviewers flagged; flagged reviews removed; reciprocal reviewers' own submissions desk-rejected (497 papers); reviewers with more than half flagged removed from pool (51); no appeal route described.
- ICML 2026 "What's new in peer review" (https://blog.icml.cc/?p=1091, 8 Jan 2026): related same-author concurrent submissions must cite each other; cascading desk rejection of all papers by any author for review abuse (prompt injection, collusion, low-quality AI content, thin slicing); top 25% reviewers get free registration; author self-rankings flag score gaps; changes announced by blog before the cycle and written into CfP and policy pages.
- JOSS review criteria (https://joss.readthedocs.io/en/latest/review_criteria.html): reviewers install and test software; checklist (license, docs, installation, functionality, tests, scholarly effort, authorship); paper requires AI usage disclosure; reviewers recommend Accept / Minor / Major revisions, editor decides scope and significance and can desk-reject.
- JOSS submitting (https://joss.readthedocs.io/en/latest/submitting.html): four screening gates (6+ months public history, research impact evidence, open practices, iterative development) leading to desk reject that may be "not yet", resubmit after six months; editor assigns two or more reviewers; open review in a public GitHub issue; authors respond in two weeks, finish in 4-6 weeks, silence can lead to rejection; COI disclosure, non-compliance can lead to retraction; acceptance = tagged release archived with DOI; AI disclosure naming tools, versions, where used, human validation; incomplete disclosure can lead to desk rejection or post-publication withdrawal; retractions/corrections via admin; name changes keep DOI, no notice, visible in public commit history.
- JOSS editorial guide (https://joss.readthedocs.io/en/latest/editorial_guide.html): FETCH FAILED (404).
- ICLR Blogposts 2025 (https://iclr-blogposts.github.io/2025/submitting/): Markdown posts submitted as a GitHub pull request, anonymised (reviewers asked not to inspect git history), reviewed on OpenReview against a live site, accepted posts merged; PRs touching files outside allowed folders auto-closed; reviewer count, criteria and review publication not stated on that page.
- Distill journal (https://distill.pub/journal/): on indefinite hiatus; editorial screen then external reviewers; review in GitHub issues, public for published articles, author's choice for unpublished; reviewer worksheet also used for self-evaluation; post-publication review via GitHub issues, unaddressed significant issues may be shown in the article margin; ethics policy referenced COPE but was still being developed.
- CRediT (https://credit.niso.org/): 14 contributor roles, ANSI/NISO standard 2022, CC-BY; complements but does not determine authorship.
- COPE Retraction Guidelines v2, Nov 2019 (DOI 10.24318/cope.2019.1.4): page FETCH FAILED (403 on publicationethics.org, also via DOI redirect and revision nodes). Content from search snippets only: retraction not appropriate when main findings still reliable and a correction suffices; correction for small flawed parts from honest error; expression of concern when evidence is inconclusive or an investigation is pending or slow; expressions of concern clearly labelled and linked. Remaining COPE details in this file are UNVERIFIED (from background knowledge).
- ACM plagiarism / penalties / claims process (https://www.acm.org/publications/policies/plagiarism, .../penalties-for-publication-violations, .../claims-process): FETCH FAILED (403). Search snippets only: penalties scale with form, intent and severity and include retraction and bans on future submission or involvement; a graded set of penalty levels applied after investigation by the ACM Ethics and Plagiarism Committee, with the highest levels referred to the Publications Board; a decision stands if no appeal is requested (so an appeal route exists). Exact levels UNVERIFIED.
- ICMJE misconduct, expressions of concern and retraction (https://www.icmje.org/recommendations/browse/publishing-and-editorial-issues/scientific-misconduct-expressions-of-concern-and-retraction.html): fetched. Refers to 2025 COPE retraction guidelines.
- ICMJE corrections and version control (https://www.icmje.org/recommendations/browse/publishing-and-editorial-issues/corrections-and-version-control.html): fetched.
- ICMJE conflicts of interest (https://www.icmje.org/recommendations/browse/roles-and-responsibilities/author-responsibilities--conflicts-of-interest.html): fetched.
- arXiv replacement (https://info.arxiv.org/help/replace.html): fetched.
- NeurIPS 2025 workshop guidance (https://neurips.cc/Conferences/2025/CallForWorkshopsGuidance): fetched.
- NeurIPS 2025 workshop calls (ML x OR at connect.informs.org; MAR at aclweb.org portal): search snippets only.
- Not checked: whether an ICLR 2027 author guide exists; ACM artifact badging and COPE pages (blocked).
