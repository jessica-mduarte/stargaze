# Design

## Context

- The onboarding page (`web/src/pages/onboarding.tsx`) has `ONBOARDING_FIELDS` (product and features required, six optional fields), a draft in session storage (`stargaze.onboarding`), and `onboardingText`, which writes one `## <label>` heading per filled field.
- The New change form (`web/src/components/requests.tsx`) has `PROPOSE_FIELDS`: problem and scope required, out of scope and constraints optional.
- The guide (`web/src/components/tutorial.tsx`) is a dialog of five steps, Steering first.
- The home page shows a steering offer while the steering is missing. `/api/project` already says whether there is steering and lists the active changes, so "empty project" costs nothing to know.
- The onboard request's instructions are `ONBOARD_LINE` in `src/stargaze/inbox.ts`.
- Web JavaScript is 53.6 KB of the 54 KB gzip budget.

## Goals / Non-Goals

**Goals:**
- A guided path that shows how much to write, through examples, without making any field more required than it is today.
- One list of fields and one draft for the page and the dialog, so the two never drift apart.

**Non-Goals:**
- Choices to click for stack, architecture or testing (not wanted, 2026-12-18).
- One question per screen (not wanted, 2026-12-18).
- Final visual design: the dialog uses the theme's semantic tokens and the guide dialog's look; add-visual-design restyles it with the rest.
- Writing any file: as today, the agent writes the steering and the change.

## Decisions

### D1. One dialog, opened from two places
- `GuidedSetup` is a dialog component, rendered by `app.tsx` and opened through a small context (`open()`), the same way the guide is shown.
- It is offered when `/api/project` reports no steering, no active change, no spec and no archived change (specs and archives added on 2026-12-18 at the user's question: a project with history is not empty): on the guide's Steering step ("Set up step by step", which closes the guide and opens the dialog) and in the home steering offer, beside the link to the onboarding page.
- **Alternative:** a route such as `/onboarding/guided`. Rejected: a route replaces the page behind it, while the user asked for a popup.

### D2. Fields and steps
- `ONBOARDING_FIELDS` gains an `example` per field. The first change step reuses `PROPOSE_FIELDS`, which gain examples too. The New change form does not show them; it can later if wanted.
- Steps: 1 = product, features; 2 = the six optional fields; 3 = the four first change fields; 4 = summary.
- Next checks only the current step's required fields: product and features on step 1; on step 3, problem and scope once either is filled.

### D3. The fictional project of the examples
One project for all examples, so they read as one story: **Crumb**, an order-ahead site for a neighborhood bakery.

| Field | Example |
|---|---|
| Product | Crumb lets customers of one neighborhood bakery order bread and pastries ahead and pick them up at a chosen time. The bakery staff use it to see and prepare the day's orders. |
| Features | - Menu: products with price, photo and daily availability.<br>- Order ahead: choose items and a pickup slot; slots close when full.<br>- Payment at pickup only.<br>- Staff view: today's orders by pickup time, marked ready or collected. |
| Stack | TypeScript, Node 22, PostgreSQL, deployed as one container. |
| Architecture | Modular monolith: menu, orders and staff as modules with their own tables. |
| Patterns | Validation at the HTTP boundary; no logic in route handlers. |
| Constraints | Works on a phone over a slow connection; no customer accounts. |
| Testing | Unit tests for every module; one end-to-end test per feature. |
| Artifact language | English |
| Problem | Customers queue at busy hours, and the bakery cannot tell how much to bake. |
| Scope | Order ahead for pickup: menu, cart, pickup slots and the staff's order list. |
| Out of scope | Payment online and delivery. |
| Constraints (change) | Pickup slots every 15 minutes, at most 10 orders each. |

The examples are text under the hint ("Example: …"), never placeholders: a placeholder disappears when the user types and has low contrast.

### D4. The request text and the agent's instructions
- The text is `onboardingText(answers)` as today, then, when the first change is described, `## First change` followed by `proposeText` with its headings one level down (`### Problem`, `### Scope`, …).
- `ONBOARD_LINE`'s last sentence becomes: "Then use openspec-propose for the project's first change: if the answers have a First change section, propose that change from it; otherwise use the features as its capabilities and requirements." About 30 tokens more, once per project.
- **Alternative:** a second kind of request, or a separate propose request after the onboarding. Rejected: the first change must be planned after the steering is written, which one request in order guarantees.

### D5. One draft for the page and the dialog
- Both use `stargaze.onboarding`. First change answers are stored under `change.<key>` keys.
- The page shows and sends only its own fields. Sending from the page clears the whole draft, so a first change typed in the dialog and never seen on the page is dropped. This is stated on the page when such answers exist ("The first change you described in the guided setup is not sent from this page").

### D6. The summary
- Step 4 lists the three groups with each field's label and its answer in the same input as before, so editing in place needs no extra component. Empty optional fields read "Not given" until typed in.
- Send checks all required fields again, then sends one onboard request; the dialog then shows the request number and what the agent will do, like the page.

## End to end (task 3.4)

With the real OpenSpec CLI and the dashboard session, 2026-12-18, in an empty folder: `openspec init` from the dashboard, then the guided setup's request with the example answers (product, features, stack, architecture) and a first change whose scope leaves the staff view for later.
- Done in about 2.5 minutes, 15 permission prompts, about 0.84 USD as Claude Code reported it.
- The context holds the product and the given constraints, without the feature list, plus `rules` for the modular monolith.
- The agent proposed `order-ahead-pickup` from the described problem and scope: menu, pickup slots and order placement. The staff view is listed as out of scope "for a later change", so the first change followed the description rather than every feature. It passes `openspec validate --strict`.

## Risks / Trade-offs

- **Size:** the guided setup added 1.7 KB gzip (55.3 KB). The user approved raising the web JavaScript budget from 54 KB to 57 KB on 2026-12-18.
- **Examples steer the answers:** users may copy the example's shape too closely. The examples are plainly about a bakery, so copying them is easy to spot, and the hints stay generic.
- **Two ways to fill one questionnaire:** kept consistent by D2 and D5; tests cover both producing the same text for the same answers.
