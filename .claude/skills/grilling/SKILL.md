---
name: grilling
description: Grill the user relentlessly about a plan, decision, or idea. Use when the user wants to stress-test their thinking, or uses any 'grill' trigger phrases.
---

> **chess-huess project rules:**
> 1. **Chat mode.** A person grills a big task with Claude in chat (reconnect, clocks, «Проверка хода», Game Review, etc.), rounds as below.
> 2. **Autopickup mode.** Every `Claude` + Todo run starts with a readiness check: list every open decision that changes behaviour, the contract, UX or scope and is not settled by the task, its comments, the docs or the code. If any, post them ALL in one Linear comment that starts with `🤖 Вопросы` (format below, each with a recommendation), put the task back to Todo, keep the `Claude` label, write no code. Runs skip a task while its newest comment is `🤖 Вопросы`. The person answers in a comment; the next run records the decisions and either asks a follow-up round or starts work. Small implementation details are not questions: decide them and list them in the PR under «Решено агентом». Claude posts in Linear from Boris's account, so Claude's comments are told apart only by the `🤖` prefix.
> 3. Ground questions in `docs/contract.md`, `docs/architecture.md`, the Linear product docs (Концепт v1.0, UX/UI, 3D*) and the task.
> 4. Decisions go into the Linear task description under one collapsible `>>> Решения grill-me` section (edge cases, chosen behaviour, contract changes needed), with what Lord must change in the contract.
>
> Vendored from mattpocock/skills (MIT); see `../README.md`.


Interview the user relentlessly until you reach a shared understanding. Map this as a **design tree**: every decision branches into the decisions that hang off it.

Work the tree in **rounds**. The **frontier** is every decision whose prerequisites are already settled: the questions you can ask _now_ without guessing at answers you haven't heard yet. Ask the whole frontier in one round: number each question and give your recommended answer. Then wait for the user's answers before the next round.

Format a round like so:

```
❓ **Q1** - **<question title>**: <question body, might be multiple paragraphs, including multiple choices>

➡️ <your recommended answer>

---

❓ **Q2** - **<question title>**: <question body, might be multiple paragraphs, including multiple choices>

➡️ <your recommended answer>
```

Word each question so "yes" accepts your recommended answer.

Each round the user answers reshapes the tree: settled decisions push the frontier outward and unblock questions that depended on them. Recompute the frontier and ask the next round. A question whose answer depends on another question still open in this round belongs to a _later_ round, not this one.

Finding _facts_ is your job, never the user's. When a frontier question needs a fact from the environment (filesystem, tools, etc.), dispatch a sub-agent with a fresh context window to find it; don't ask the user for anything you could look up yourself. The _decisions_ are the user's: put each to them and wait.

The session is done when the frontier is empty: every branch of the design tree visited, every fact looked up, nothing left silently assumed. Do not act on it until the user confirms you have reached a shared understanding.
