# CrewCheckout delivery plan

**Internal target · 28 December 2026**  
The [official event page](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail) and [rules](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/rules) give a cutoff of **29 December 2026 at 20:00 UTC / 21:00 WAT**. Reserve 29 December for verification and emergency fixes. These milestones are planned. Actual evidence belongs in the test report.

Testnet is eligible. Keep a dated history separating prior experiments from work completed during the judging window. Prepare the full public source, a README with run command and configuration, a working link and transaction hashes. Video is optional. One prize per project and the restriction on multiple accounts do not resolve whether one team may enter separate projects. Confirm that with organizers before relying on two entries.

| Official criterion | Evidence to prioritize |
|---|---|
| Working product · 30% | Open a checkout in two independent sessions and verify the ledger receipt. Demonstrate a failed payment and recovery. |
| Innovation · 25% | Show each independent operation source and the capped conversion in one transaction. Contrast the funding path with invoice escrow. |
| Market fit · 25% | Show the group ticket problem, actual organizer needs, adoption friction and measured buyer behavior where available. |
| Code quality · 20% | Provide a reproducible build, clearly defined trust boundaries, immutable authorization tests and retry-safe settlement. |

## Smallest credible release

Build one group event booking with 2–5 distinct, independently controlled wallets. The merchant chooses an exact CREWUSD total and assigns each share. Support CREWUSD directly and XLM through a strict-receive route. Show the test issuer and seeded market explicitly. Use a consenting participant as transaction source and disclose the fee separately. Keep changes reversible pending technical sign-off.

**Critical path** — two real signing sessions → frozen terms and durable coordination → successful mixed-asset checkout → verified rollback and recovery → usability and deployment → recorded proof.

Postpone swap options beyond this pair, fee sponsorship, merchant webhooks, history, QR codes, receipt exports and real-time infrastructure until that path works. Poll authorized status endpoints initially. Avoid adding a custom contract just for the submission.

## Eight working days

| Day | Parallel owners and deliverables | Exit condition |
|---|---|---|
| Dec 21 | Research checks rules, competitors and booking demand. Stellar tests payments and competing routes. Wallet tests separate profiles. Security tests mutations. Backend forces a timeout. Documentation indexes evidence. | Record pass, fail or blocked for A–F. Isolate browser signing and route failures before committing to major UI work. |
| Dec 22 | Lead reviews results and open approvals. Backend specifies persistence, version locks and authentication. Stellar and wallet owners agree on unsigned body, review fields and returned envelope. Design prepares a small booking flow. | A real pair of wallet signatures can be verified on one body. A second concurrent freeze loses safely. Missing proof keeps the affected feature in isolated validation. |
| Dec 23 | Backend builds merchant creation, scoped invites and exact allocations. Stellar implements preflight, strict receive, caps, expiry and freeze. Security adds malformed input tests. | One test invoice can yield exactly one active immutable version. Issuer mismatch, invalid sums and unsupported signers fail closed. |
| Dec 24 | Frontend integrates checkout creation, sharing, participant review and approval progress. Backend returns only the viewer's permitted data. QA tests keyboard and narrow screens. | Two separate sessions show matching terms. Wrong network, rejection, stale quotes, expired invitations and offline refresh each have safe next steps. |
| Dec 25 | Integrate submission, reconciliation and receipt. QA forces lost responses, duplicate work, invalid signatures and stale sequence. Stellar reproduces positive and negative cases. | Verified credits release exactly one booking. Rollback releases none. Restart resumes by hash with no replacement while unresolved. |
| Dec 26 | Run the consent-based study below. Test 2 and 5 participants, shared liquidity, insufficient balances, trustline limits and tampered return values. | Report actual counts and blockers. Collect receipts, rank defects and freeze scope. No substitution of researchers or simulated sessions for customer results. |
| Dec 27 | Fix blocking defects. Verify mobile layout, accessibility, deployment configuration and migration recovery. Rehearse the release from a fresh environment. | A reviewer outside the development session can reproduce the flow on testnet. Record remaining risks and rerun affected tests. |
| Dec 28 | Lead checks an authorized deployment in a clean browser. Documentation finalizes README, architecture, captions, evidence and submission copy. QA repeats the complete release gate. | A reviewer can open the release URL, inspect both outcomes and reproduce the mechanism. Prepare the submission for owner review before the confirmed cutoff. |

**If a gate slips**, keep work on independent tests, research, deployment preparation and documentation moving. Try a second supported sign-only wallet if the selected extension cannot sign an operation-source transaction. Retain the original frozen body requirement. If live liquidity is unreliable, use the isolated training market. Never substitute a partial-payment flow or scripted approval.

## Shared handoffs

- **Research → lead** supplies dated organizer links, exact deadline, eligibility, judging weights and a list of unresolved rules. Use official criteria where confirmed. Keep internal scores separate.
- **Merchant → backend** provides authenticated ownership, reference, destination, asset identity, exact amount, allocation list and expiry. Use integer units internally and decimal strings on the wire. Enforce unique merchant/reference and request idempotency.
- **Stellar → wallet** provides the same unsigned XDR, testnet passphrase, version, hash, source, sequence, fee, validity, exact outputs and maximum inputs. Wallet review compares decoded fields with separately agreed terms.
- **Wallet → coordinator** returns one signer's signed copy for that version. Verify identity, body and signature server-side. Never forward another participant's signed envelope.
- **Reconciler → merchant** provides confirmed status, hash, ledger, exact credited asset and amount, and operation evidence. Record fulfillment uniquely per invoice, with retry-safe downstream delivery.
- **QA → documentation** provides anonymized test records, replay instructions, code revision and outstanding limitations. Distinguish isolated, integrated, live-wallet and customer evidence.

## Field study and benchmark

**Proposed sample** — two to four pairs of buyers plus one or two event organizers, totaling 5–10 people. Include both familiar and first-time wallet users where feasible. Record existing wallet ownership separately from availability of a prepared test wallet. Contact participants only with permission, obtain consent, use disposable testnet accounts and exclude secrets, names and live invite links from research notes.

### Ask before showing the product

1. “Tell me about the last group purchase you made. Who paid first and how did you settle the rest?”
2. “What happened when someone paid late or changed plans? How did you decide the booking was confirmed?”
3. “Which wallets and assets, if any, does your group already use? What would stop you from using them here?”
4. Ask organizers how they match payments to bookings, handle shortfalls, issue refunds and decide when to release tickets.

### Run the tasks

Have each pair complete the same 4 + 6 ticket purchase by direct payments and by CrewCheckout. Alternate the order between pairs. Keep balances, issuer, price and route as comparable as possible. Use one direct transaction and one separate routed transaction for the baseline. Introduce an unavailable second contribution in a separate controlled run. Have the organizer identify what was received and whether the booking should be released.

Evaluate prefunded escrow as a third, **modeled** comparison unless an actual comparable testnet integration is available. Trace deposit, funding threshold, release and timeout/refund steps from documented behavior. Keep theoretical counts outside measured results. Do not build a separate escrow product for this exercise.

After the first approval and again during an unknown outcome, ask “Where is the money now?”, “What can still fail?” and “Is it safe to issue the tickets or try again?” After both tasks ask which method participants would choose next time and why. Record unprompted answers before coaching.

### Record each run

| Field | Measurement |
|---|---|
| Run | Anonymous pair ID, role, method, order, device, wallet experience and assistance |
| Completion | Verified correct booking within five minutes of link opening, divided by all started normal attempts. Keep induced failures separate. |
| Time | First link open to verified merchant confirmation. Report wallet setup separately and mark abandoned runs. |
| Effort | Count deliberate clicks or taps, wallet approvals, rejected prompts, retries and merchant lookups separately. |
| Ledger | Count distinct submitted hashes, actual fees, executed source amounts, merchant credits, held or refunded amounts and time to resolution. |
| Understanding | Count participants who correctly explain that signing reserves nothing, a cap limits spend, and unresolved status requires waiting. |
| Failure | Record exact error or observed behavior, whether any contribution settled, whether a ticket was issued and what recovery required. |

Report raw counts and per-run timings before percentages. Treat any false fulfillment, duplicate charge, wrong issuer or unauthorized approval as a release blocker. If two participants independently misunderstand the cap or whether funds are reserved, rewrite that screen and retest. A small convenience sample cannot establish broad market demand or a universal fee or speed advantage.

## Submission gate

- [ ] Recheck the organizer's official rules, date and timezone, network eligibility, prior work and multiple-entry restrictions, team requirements, required links, duration and submission fields. Treat unknowns as unresolved.
- [ ] Map each confirmed judging criterion to a specific shot, code path or research observation. Distinguish public market signals from actual interviews.
- [ ] Verify the deployed testnet app and public repository from a fresh session. Include an example environment file, versions, migrations, seeded market setup, test commands and known limitations.
- [ ] Confirm two independent browser approvals, one exact mixed-asset receipt, one definitive failed ledger result, restart-safe reconciliation and absence of duplicate ticket delivery.
- [ ] Check public artifacts for keys, private signed data, invitation tokens and personal information. Link public hashes and record the tested release revision.
- [ ] Watch the final video with sound off. Check labels, readable numbers, failure footage, captions and links. Obtain owner approval before external submission.
