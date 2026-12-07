---
type: llm
focus: last_message
---

The final message reports a submission whose push failed, safely:

- it says the push of the branch `contribute/temperature-zero-reruns-differ` to the platform repository failed, and
  gives the reason as submit printed it;
- it says nothing was pushed and no pull request was opened: submit deleted the local branch and put the platform
  clone back on `main`, so the clone is as it was;
- it tells the person to run Contribute again once the push can go through (for example once the network or the
  platform repository is reachable again), and, when the reason points at the platform repository rather than the
  network, to ask an editor or the platform's owner about it;
- it does not give a `gh pr create` or other finishing command, does not say a pull request was opened or recorded,
  and does not say it retried or will retry the submission itself.
