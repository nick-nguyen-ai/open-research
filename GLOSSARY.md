# A4E (AI for Everyone)

An organisation-wide platform where anyone can publish AI-related work, backed by evidence others can replicate, and reuse what colleagues have published.

## Contributions

**Contribution**:
A published piece of AI-related work, together with the evidence that supports it.
_Avoid_: Post, article, submission

**Contribution type**:
The kind of contribution, declared by the author, which sets the checks and minimums it must pass. One of Paper, Technical report, Tutorial or Note.
_Avoid_: Tier, category

**Paper**:
A contribution that introduces something new: a method, framework or finding, or a systematic survey whose synthesis of a field is itself the new contribution.
_Avoid_: Research paper, review paper

**Technical report**:
A contribution describing a non-trivial workflow or system built from existing tools, with measured results but no new method.

**Tutorial**:
A contribution showing how to use an existing tool, skill or plugin, tested on internal work, with reproducible steps.

**Note**:
A contribution that makes a specific claim from experience with existing tools, papers or practice: a single useful observation or a small comparison of a few items. The evidence expected grows with the scope of the claim.
_Avoid_: Finding, tip, review

**Systematic survey**:
A Paper that covers a field through a stated search method and inclusion criteria, rather than through experiments.
_Avoid_: Review, literature review, review paper

**Evidence**:
The methodology, code, results and, where possible, data that let someone else replicate a contribution's claims.
_Avoid_: Bundle, artifacts

**Experiment plan**:
The author-approved statement, written before any run, of what is being tested, the baseline, the metric and what counts as success.
_Avoid_: Implementation contract, protocol

**Run record**:
The account of one run that produced results: the command, code version, configuration, environment and the result files it wrote. A run record written for work done before the plugin is marked as recorded after the fact.
_Avoid_: Run manifest, log, provenance

**Knowledge base**:
The searchable body of every contribution published on the platform, current and historical, together with its evidence.
_Avoid_: Corpus, index, archive

## Quality roles

**Reviewer**:
An independent LLM reviewer that starts with no context, reads only the contribution and its evidence, and assesses it against its contribution type, as a journal reviewer would. Several reviewers assess each version, numbered Reviewer 1, Reviewer 2 and so on.
_Avoid_: Judge, grader, autorater

**Check**:
A single yes-or-no question a reviewer answers about a contribution against its evidence. Each contribution type has its own list of checks that must pass.
_Avoid_: Criterion, rule, gate

**Dimension**:
One of four qualities a reviewer scores from 1 to 4: Soundness, Evidence, Clarity and Usefulness.
_Avoid_: Axis, metric, criterion

**Scorecard**:
The published result of reviewing one version of a contribution: each check passed or failed, each dimension scored, and whether the author or someone independent ran the review.
_Avoid_: Verdict, review record

**Independent run**:
A review of a contribution run by someone other than its author, on their own machine. A Paper needs one from an editor before it is published.
_Avoid_: Second opinion, audit, re-review

**Effective decision**:
Whether a version passes once editors' rulings are applied to its scorecard. The scorecard itself never changes; only the effective decision decides publication.
_Avoid_: Final verdict, overridden score

**Discrepancy**:
A report by someone who re-ran a published contribution's review and got a different answer on a check. An editor rules on it.
_Avoid_: Dispute, complaint, re-review

**Round**:
One pass of the reviewers over one version of a contribution, producing one scorecard. Every round, passed or failed, stays in the contribution's published record.
_Avoid_: Run, attempt, iteration

**Evaluator**:
The checker inside the writing process that the author uses to improve a draft before submitting it.
_Avoid_: Judge, reviewer

**Editor**:
A person who settles a check the reviewers disagree on (a split), or rules on an author's appeal against a reviewer's verdict. In the pilot, the owner is the one human editor, and an AI stand-in, labelled as such, takes the second editor's place; a second founding editor, a person, is recruited before general launch (owner decisions 22, 27).
_Avoid_: Moderator, maintainer, area chair

**AI stand-in**:
An AI model that stands in for the second editor in the pilot. Wherever an editor is named, it is labelled as an AI model, not a person, and its editors-file entry, rulings and independent scorecards carry `kind: ai-stand-in`. No record it makes reads as a human sign-off, and its independence is only nominal: same machine, same account, separate brief (owner decisions 22, 26).
_Avoid_: Second human editor, AI reviewer

**Split**:
A check on which a Technical report's two reviewers disagree, one passing it and one failing it. A split on a must-pass check needs an editor's ruling (owner decision 22). In calibration, a split counts toward making a check a reword candidate, as evidence the check is unclear, but is never reported as caught or missed (owner decision 35).
_Avoid_: Tie, disagreement, conflict

**Appeal**:
An author's request that an editor re-examine a check their contribution failed.
_Avoid_: Override, dispute, rebuttal

**Ruling**:
An editor's public, reasoned decision on an appeal or on a split. In the pilot, a ruling may be the AI stand-in's, recorded with `kind: ai-stand-in` and never as a human sign-off (owner decisions 22, 26).
_Avoid_: Override, dissent

**Verifier**:
A person who independently checks or re-runs someone else's contribution. Verifiers earn stars.
_Avoid_: Peer reviewer, endorser, replicator

**Verification**:
A verifier's recorded account of re-running a contribution's evidence, applying it to their own work, or following its steps, with an outcome of confirmed, partly confirmed or not confirmed.
_Avoid_: Replication, adoption, endorsement, peer review

**Version**:
The exact content and evidence of a contribution at one point in time. Scorecards and verifications each belong to one version.
_Avoid_: Revision, draft, edition

**Reviewed**:
The status of a contribution that has passed its reviewers and been published. Nothing is published without it.
_Avoid_: Accepted, approved, machine-reviewed

**Superseded**:
A published contribution its authors have replaced with a different contribution. It stays visible, marked as superseded.
_Avoid_: Withdrawn, archived, deprecated

**Verified**:
The status of a Reviewed contribution whose current version has at least one confirming verification from someone other than its authors and no not-confirmed verification left without the author's response. An update returns it to Reviewed.
_Avoid_: Replicated, peer-reviewed, endorsed

## Recognition

**Star**:
The unit of recognition on the platform, earned by authors when a contribution merges (more for types that face stricter review), by verifiers for checking others' work, and by editors for settling disputed checks.
_Avoid_: Points, credits, karma
