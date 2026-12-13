# UI/UX playbook for practical web apps

Second edition · 13 December 2026

**Use this file as the design brief for the current request.** Read it before choosing the layout. Apply it directly to the requested work. No companion file, setup interview or particular framework is needed.

> **To use in a new chat**  
> Attach this file and say “Build [what I need] using this playbook” or “Apply this playbook to [existing app or flow]. Keep its working behavior.” For findings only, say “Audit [scope] using this playbook.”

**When the request is simply “make it better”**, start with the most frequent task you can identify. Trace it from entry to outcome. Fix confusing structure and misleading labels before polishing typography, spacing and color. Review the rendered result on desktop and phone, then fix what the review reveals. Keep the work within the requested scope.

## Find the guidance you need

- [Design review, regression scenarios and expert sources](#the-design-review-that-comes-with-every-change)
- [Starting with the task](#1-start-with-the-job) and [organizing a screen](#2-organize-the-work-before-styling-it)
- [Visual identity, typography and spacing](#3-give-the-app-a-deliberate-visual-identity)
- [Actions, errors and recovery](#4-make-every-action-understandable-and-recoverable)
- [Data and responsive layouts](#5-treat-data-and-responsive-behavior-as-design-work) and [accessibility](#6-check-accessibility-throughout)
- [Worked examples](#7-worked-decisions-to-reuse) and [the final review](#8-review-the-rendered-result-before-handoff)

## The design review that comes with every change

Start at the place someone would actually enter the flow. Finish where they can tell the job succeeded. For a narrow fix, check the affected interaction and its nearest neighbor. For a new flow, follow one first visit and one return visit. Keep this review in the work, outside the interface.

| Decision | Check it on the product |
| --- | --- |
| What deserves attention first? | Look at the populated phone screen before reading its captions. Identify the first three things that draw the eye. Compare them with what someone came to decide. If an illustration, toolbar or account balance wins over the requested answer, change its size, position or contrast. |
| Can someone discover the action? | Use the screen with a touch input. A suggested payment that opens its bank record needs a visible link, disclosure cue or clearly labeled control. Give the same interaction a keyboard route and visible focus. Keep static rows visually distinct from interactive ones. |
| Does this information earn its place? | For each badge, subtitle, chart or card, identify the decision or action it helps. Merge repeated scope labels where the relationship stays clear. Keep the date, unit, consequence or recovery instruction needed to interpret the result. |
| Will the interface tell the truth? | Write one concrete example with known inputs and an expected result. Follow it through summary, detail and saved history. Check the underlying meaning before changing the wording, color or sign. When the evidence is insufficient to classify a value, preserve that uncertainty. |
| Can people leave and come back? | Start the slow action and immediately visit another destination. Return while it is running and again when it ends. Check the selected period, edits, scroll position where useful, last usable data and final status. Exercise a failed request and retry. |
| Does the change belong here? | Compare the result with a neighboring screen that does the same job. Reuse its vocabulary, control behavior and spacing. Where a shared component caused the problem, check another consumer after the fix. |

### Regression scenarios drawn from real product work

Use the relevant scenario to derive a test for the actual feature. Use fictional records and safe test actions.

| Situation | Try this | Passing result |
| --- | --- | --- |
| Bank sync while browsing | From a populated budget, start sync, open shopping, then return. Repeat with a delayed or failed request. Switch account or household if supported. | Shopping works immediately when its data is ready. Sync survives tab navigation. Returning shows the right account and period, with prior valid data and honest freshness. A late response cannot overwrite the current scope or expose another household’s records. Retry creates one result. |
| Loan displayed as a gain | Give a household a 100,000 kr. loan disbursement and a 2,000 kr. scheduled repayment. Inspect the cash movement, earned income, monthly expense and forecast. | The loan can increase cash and debt without inflating earned income. A booked repayment counts once where appropriate. A matching scheduled payment cannot count the same outflow a second time in a combined view. The person can inspect what contributed to the figure. |
| Comparing groceries | Compare a 400 g item for 24 kr. with a comparable 500 g item for 28 kr. Include a third item with an unknown pack size. | The first pack costs less at checkout. The second costs less per kg (56 vs 60 kr.). The heading states the basis of comparison. The unknown pack size cannot win a unit-price ranking. |
| Inspecting a detail on a phone | Open an electricity-price detail from the middle of a list. Tap the backdrop to dismiss a transient read-only overlay, then reopen and use Close or Escape. | All supported dismissal routes return to the same list context. Keyboard focus returns logically. An editor with unsaved changes protects the draft before dismissal. |
| Adding depth to a game | Start as a new ruler, hear a petition, investigate, choose a ruling and return later. | The people, their request and the ruling are intelligible in the scene. The player can find the immediate controls. Hidden motives and future consequences can remain unknown. Context appears when a new institution becomes relevant. |

### What the expert guidance changes in practice

| Practitioner or standard | How to apply the guidance |
| --- | --- |
| Don Norman on signifiers | Ask what visible cue tells a newcomer where an action is possible. Make the cue work before hover and pair it with the correct behavior. [Don Norman, *Signifiers, not affordances*](https://jnd.org/signifiers-not-affordances/) |
| Jakob Nielsen on feedback, control and recovery | Follow a slow or interrupted action across navigation. Show where the operation stands, keep independent work available, and give the person a way to recover. [Jakob Nielsen, *10 Usability Heuristics*](https://www.nngroup.com/articles/ten-usability-heuristics/) |
| Kelley Gordon on hierarchy and grouping | Rank the information a person needs. Use size, spacing and contrast so the eye encounters it in that order. Check the ranking again on the narrow layout. [Kelley Gordon, *5 Principles of Visual Design in UX*](https://www.nngroup.com/articles/principles-visual-design/) |
| Kate Moran and Maria Rosala on usability testing | Give a person a realistic goal without naming the controls. Observe their first move and where they hesitate or give up. An agent walkthrough can catch issues independently. Describe participant evidence only when someone actually took part. [Moran and Rosala, *Usability Testing 101*](https://www.nngroup.com/articles/usability-testing-101/) |
| GOV.UK Design System and W3C WAI | Link form errors to the field that needs attention. Check whether a keyboard user can find it, fix it and finish. Use the applicable WCAG criteria for measurable requirements. [GOV.UK error summary](https://design-system.service.gov.uk/components/error-summary/) · [WCAG quick reference](https://www.w3.org/WAI/WCAG22/quickref/) |

### What counts as a finding

Record the task, observed behavior, user consequence, smallest effective change and retest. Prioritize a lost draft, wrong decision or blocked flow ahead of cosmetic inconsistency. Keep a preference tied to its product unless it generalizes. Signed red expenses suit a financial ledger. A game or meal planner can express its own identity.

For a screenshot-only review, distinguish what is visible from a behavior that still needs exercising. For implementation, report the actual viewport, interaction or state checked and any material gap. If a browser or device is unavailable, complete applicable code and logic checks and say which visual or interaction results remain unverified.

## 1. Start with the job

Design for someone who opens the tool regularly, wants an answer quickly and may be using a phone. Make the first useful screen the starting point. Give attention to the actual work, keep explanations short and let people inspect the details behind an answer.

**Follow the current request and the project's established conventions.** The visual values below are adjustable defaults. Keep existing brand choices, language, useful density and familiar workflows where they work. Use available context. Make reversible design decisions independently. Ask only when an unresolved choice materially changes the outcome.

- **New build.** Identify the main job, design one complete path through it, then reuse the patterns on the other requested screens. Include the first visit and the return visit.
- **Existing app.** Inspect the running interface, routes, shared components and data flow where available. Record a baseline for the core task. Preserve calculations, permissions, saved data, deep links and working features. Make shared fixes at their source. Keep unrelated work out of scope.
- **Audit.** Reproduce the task, rank concrete problems by impact and give a fix and a retest for each. Distinguish observed failures from concerns that need testing. For a build or redesign, implement and retest the fixes within scope.

Before drawing a screen, establish five things. Use the answers to guide the layout. Keep this planning exercise out of the interface.

1. Who opens this and what are they trying to decide or finish?
2. Which item, account, period, workspace or selection does the answer cover?
3. What must be visible together to make that decision?
4. What is the next likely action, and how will the person know it worked?
5. What can go wrong, and how can they recover without starting over?

**Example.** “I need to know how much I can still spend this month.” Lead with the remaining spending budget, its period and the spending that produced it. A bank balance, a forecast and an annual chart answer different questions. Give each a precise name and a suitable home.

## 2. Organize the work before styling it

Choose the shape of the screen from the task. Use only the patterns that earn their space.

| When the person needs to… | Start with… | On a narrow screen… |
| --- | --- | --- |
| Check a result | The answer, scope, relevant comparison and a route to the underlying records | Keep the answer and scope together. Put evidence immediately below. |
| Find and compare records | A filter bar and an aligned table with meaningful sort order | Retain identifying fields and the comparison value. Open secondary details on demand. |
| Review or edit one item at a time | A list beside the selected item's details | Open one detail view with a clear way back to the same selection and scroll position. |
| Plan or schedule | A timeline or agenda with editing beside the affected item | Use an agenda. Show the selected day and any knock-on effects while editing. |
| Try a calculation | Editable assumptions next to the result, with units | Put the result near the changing input. Keep it visible without covering fields. |
| Complete a consequential process | A focused form, review of consequences and explicit confirmation | Stack related fields. Preserve progress on Back and validation failure. |

### Give each feature one predictable home

- Name destinations after familiar tasks or objects. Use links for destinations, tabs for related views within one context and filters for changing the records in view. Keep the current location unmistakable.
- Keep frequent controls visible. Put row actions on the row, selection actions with the selection count and page actions near the heading. Put infrequent configuration in settings. Keep any setting that changes the meaning of the current answer visible as context.
- Use disclosure for optional detail. Never hide a prerequisite, active filter, cost, error or irreversible consequence behind a tooltip or overflow menu. If two views must be compared, show them together.
- Preserve useful context across refresh, Back and detail views when appropriate. Keep sensitive values out of URLs. Make returning to “Today”, the current period or an unfiltered view easy.
- When adding a feature, try an existing action, row or detail view first. Add a destination when it supports a distinct recurring task. If a summary and a detail view show the same number, they must agree for the same scope.

## 3. Give the app a deliberate visual identity

**Pick one visual idea that helps the task.** A ledger can use crisp rules and aligned figures. A meal planner can use warm paper tones, a characterful heading and a strong day column. A tracker can use compact rows and a single target marker. Carry that idea through empty, populated and editing states. Keep controls familiar across all three.

### Compose the screen

1. **Set the reading order.** Decide what should be seen first, second and third. Give one element the strongest contrast or scale. A work list can be the focal point. A read-only screen may need no prominent button.
2. **Align before enclosing.** Line up title, toolbar, content and totals on shared edges. Align numbers by place value and icons to their labels. Use smaller gaps inside a group than between groups. Try spacing, then a divider, then a separate surface if the group still needs one.
3. **Choose density by frequency.** Repeated rows should be easy to scan. A complex choice needs space around its inputs and consequences. Avoid oversized welcome areas, equal-weight metric tiles, nested cards, decorative icons on every label and paragraphs repeating the heading.
4. **Edit at two scales.** At thumbnail size, check where the eye lands and whether groups are obvious. At full size, check baselines, wrapping, icon weight, spacing, text contrast and focus. Rework the layout if everything competes equally.

### When a screen feels wrong

| Symptom | First change to try |
| --- | --- |
| Everything looks important | Keep one strong visual anchor. Turn the other headline tiles into supporting text or aligned rows. |
| The screen feels crowded even with few controls | Remove repeated captions, wrappers and competing borders. Increase the gap between groups while keeping related items close. |
| The page is clean but hard to use | Restore the missing label, active filter, comparison or frequent action at the point of use. |
| The design feels generic | Make the useful object distinctive, such as a weekly agenda, a readable ledger or an annotated target bar. Let supporting controls stay quiet. |
| A new feature makes every page busier | Move it to the point where someone needs it. Keep a visible entry point if it is frequently used. |

### Starting values for a project without a design system

Use shared named styles or tokens. Map these roles to the existing system before adding new ones. Sizes are examples in CSS pixels at the default text size. Prefer scalable type and flexible heights.

| Role | Practical starting point |
| --- | --- |
| Type | One legible sans family with reliable fallbacks. Body 16/24, dense rows or metadata 14/20, section titles 20/26, page titles 28/34. Reserve 36–44 for a genuinely central result. Use regular and semibold first. |
| Rhythm | 4–8 between label and value, 12–16 between related controls, 24–32 between sections, 32–48 between major regions. Start with 16 mobile gutters and 24–32 on desktop. |
| Width | Keep explanatory prose around 55–75 characters per line. Size forms to their fields. Let comparison tables use available width. Avoid stretching small forms across wide monitors. |
| Controls | Start around 40 high for pointer use and 44–48 for frequent touch actions. Use padding to enlarge icon hit areas. Allow labels to wrap and controls to grow with text. |
| Surfaces | Start with a quiet canvas, one surface color, restrained 1px rules and 6–10px corners. Use elevation to explain overlap. Keep gradients rare and subtle. |
| Motion | For small transitions try 120–200 ms. Show cause and effect, respect reduced motion and keep frequent tasks immediate. |

**Optional color set.** Pick the relevant theme. Only add a theme switcher if the project needs one. Use a single strong action color. Reserve other hues for meaningful states or data.

| Role | Light | Dark |
| --- | --- | --- |
| Canvas / surface | `#F6F7F9` / `#FFFFFF` | `#11161E` / `#1A222E` |
| Primary / secondary text | `#18212F` / `#526176` | `#F2F5F9` / `#B4C1D2` |
| Action fill / text on fill | `#2154BA` / `#FFFFFF` | `#A9C6FF` / `#0E2146` |
| Selected surface / control outline | `#E9F0FF` / `#68788E` | `#253552` / `#8293AB` |
| Error text / focus on neutral surfaces | `#B42336` / `#2154BA` | `#FFADB6` / `#A9C6FF` |

The sample button pairs measure about 6.9:1 and 9.2:1 respectively. Check the actual rendered combinations, including overlays, hover, selection and focus. Offset the focus ring so it remains distinct on a filled control. Pair color with a label, sign, icon or shape.

## 4. Make every action understandable and recoverable

**Write the interface in the user's language.** Prefer “Save changes”, “Replace dinner” or “Retry import” over “Submit”, “Manage” or “OK”. Keep necessary units, scope and consequences. Remove copy that merely describes an obvious control. Use one term for each concept across navigation, details and exports.

- **Forms.** Keep labels visible. Show units and examples where ambiguity is likely. Choose helpful defaults and suitable keyboards. Validate at a useful point, preserve entries and state how to fix each issue. For several errors, focus a summary with links to the affected fields.
- **Controls.** Use a link to go somewhere, a button to do something, checkboxes for independent choices and radios for a short exclusive choice. Use a switch when the change applies immediately. Show the reason for an unavailable action when it matters.
- **Edits.** Use autosave for reversible changes where appropriate. Reflect pending, confirmed and failed writes accurately. For consequential changes, show what will change and ask for an explicit action. Offer Undo where reliable. Avoid repeated confirmations for routine work.
- **Dialogs.** Reserve them for a bounded decision. Give them a title, move focus inside, keep Tab within a modal, support Escape to cancel and return focus logically. Use a page or side panel for extended work.
- **Repeat use.** Support keyboard operation, convenient defaults and safe batch actions where valuable. Show whether “Select all” applies to this page or all matching results. Never make a shortcut the only route.

### Specify the states before shipping

| Situation | What the person should see or be able to do |
| --- | --- |
| First visit | A short explanation of what will appear and one useful starting action. Keep demo data clearly separate. |
| Loading or refreshing | Stable space for real content. Keep still-valid results visible during refresh, marked with their actual scope and freshness. Never flash false zeroes. |
| No matches | Show which filters are active and offer to clear them. Keep search editable. |
| Success or pending save | Update the affected item in place. Show “Saving…” until confirmed. Announce important changes without stealing focus. |
| Save failure or conflict | Keep the draft, identify the affected item and offer retry or review. Prevent duplicates and older responses overwriting newer edits. |
| Partial, stale or unavailable data | Say what is missing and which results are affected. Offer a recovery path. Distinguish no access, no records, unknown and zero. |

Use truthful wording. “Couldn't save Wednesday. Your changes are still here. Retry” works only if the draft really remains available.

## 5. Treat data and responsive behavior as design work

- **Numbers.** Define the period, source, inclusions, units, rounding and sign once. Distinguish actuals, targets and projections. Format for the app's locale. Right-align comparable figures and use tabular numerals. In a budget, use signed red outflows if appropriate and give errors their own clear wording.
- **Tables.** Use real headers and a meaningful accessible name. Keep the current sort visible and programmatically exposed. Distinguish filtered subtotals from overall totals. Make details keyboard accessible. Keep comparison columns together when comparison is the job.
- **Charts.** Write the question first. Use a line for change over time, bars for comparing categories and a table for exact values. Start magnitude bars at zero. Label units, time range and important series directly. Provide a text summary and access to equivalent values. Don't make hover essential.
- **Responsive layouts.** Resize until a label wraps badly, controls collide or a comparison breaks. Adapt there. Move secondary detail, change columns or stack controls before shrinking text. Keep meaningful order in the document. For genuinely two-dimensional data, contain scrolling within a labeled, keyboard-accessible region and make it discoverable.
- **Responsiveness to input.** Give immediate feedback. Keep typing and navigation usable during slow work. Reserve space for late content and avoid rebuilding an entire screen on each edit. For sites with field data, aim for LCP ≤ 2.5 s, INP ≤ 200 ms and CLS ≤ 0.1 at the 75th percentile, measured separately on mobile and desktop. Label lab results separately.

## 6. Check accessibility throughout

Target **WCAG 2.2 level AA** for web work. These are selected checks. Full conformance requires assessing all applicable criteria over complete pages and processes.

- Use native semantic elements, meaningful headings and landmarks, accessible names, associated labels and appropriate text alternatives. Keep visible control wording in its accessible name. Ensure important status updates reach assistive technology.
- Complete the flow with the keyboard. Keep focus visible, in a logical order and clear of sticky UI. Provide an alternative to drag-only actions. Avoid reliance on hover, color or gesture alone.
- Aim for at least **4.5:1** for ordinary text and **3:1** for qualifying large text (18 pt regular or 14 pt bold and above). Required visual cues for controls, states and meaningful graphics generally need **3:1** against adjacent colors. Check applicable exceptions in the standard.
- WCAG 2.2 AA criterion 2.5.8 uses **24 × 24 CSS px** for pointer targets, with defined exceptions including adequate spacing. The larger touch sizes in section 3 are comfort defaults.
- Check **200% text resizing** and reflow at **320 CSS px** width for vertically scrolling content. Preserve functionality and avoid page-wide sideways scrolling, subject to the standard's exceptions. Test zoom, long translations, reduced motion and the on-screen keyboard.

## 7. Worked decisions to reuse

These examples use fictional data. Borrow the reasoning and adapt the interface to the project.

| Tool | Common design failure | A better arrangement | Proof to check |
| --- | --- | --- | --- |
| Spending budget | Several equally prominent “balance” figures force the user to do arithmetic. | Show “Left to spend · December” with DKK 2,450. Put DKK 4,550 spent of DKK 7,000 directly below. Link to the spending records. | The three figures reconcile. Filtering records does not silently redefine the monthly budget. |
| Weekly meal planner | Changing one meal requires rebuilding the week or losing sight of leftovers. | Keep the week visible beside Wednesday's replacement choices. Show that Thursday uses the extra portions. Provide a targeted action and Undo. | Changing Wednesday updates the dependent meal and shopping quantities once. Other days stay intact. |
| Work tracker | Actuals and forecasts look identical. An unconfirmed entry appears in the total. | Put confirmed output beside its target and state the gap per remaining workday. Keep an unsaved entry identifiable with Retry. | 84,000 confirmed against 100,000 with 4 days left means 4,000 per day. At zero days, show the final gap without dividing. |

## 8. Review the rendered result before handoff

For builds, run the checks that fit the change. Fix issues and repeat the affected check. A successful build alone says little about usability.

- [ ] **First glance.** Without reading help, can someone name the page, its scope, the main answer or task and where to act? If unclear, remove competition or regroup before adding instructions.
- [ ] **Task.** Exercise the normal path from entry to visible result, then edit, cancel, go back and refresh. Check persisted state. Compare important values and routes with the baseline.
- [ ] **Failure.** Try an empty collection, no matches, a slow response, an invalid value and a failed save where relevant. Check rapid edits and retry. Confirm that work is recoverable and no record is duplicated.
- [ ] **Visual pass.** Inspect actual screenshots of the key views at a phone and desktop width. Sweep intermediate widths. Useful probes are 320, 390, 768 and 1440 CSS px plus a short laptop window. Check long names, large and negative values, wrapping, overlaps, clipping, excess space and sticky controls. Fix the shared cause, then inspect again.
- [ ] **Access.** Test keyboard order and focus, contrast, zoom and applicable assistive technology behavior. Pair automated scans with manual review. Report gaps honestly.
- [ ] **Usability.** If participants are available, give a realistic goal without naming controls, such as “Change Wednesday's dinner and tell me what happens to Thursday.” Observe completion, hesitation and recovery. Keep a designer's walkthrough distinct from user testing.

**Fix wrong or misleading results, lost work and blocked tasks first.** Then address repeated friction, ambiguous hierarchy and visual inconsistencies. For a handoff, briefly name the change, what was actually tested, and any remaining risk or assumption. Avoid a long design report unless requested. If rendering or a test was unavailable, say exactly what remains unverified.

**Make the next change easier.** When a design issue recurs, update the shared component, layout or formatting rule and check its other uses. Turn repeatable failures into regression tests where practical. If the project already maintains design notes, record enduring decisions there when in scope. Keep personal preferences separate from universal accessibility requirements.

## Evidence and further reading

The brief is self-contained. WCAG defines accessibility requirements. The other resources inform design judgment and testing. The sample palette, spacing, task examples and review process are project defaults.

- **Accessibility** — [W3C WCAG 2.2](https://www.w3.org/TR/WCAG22/), [target size exceptions](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html), [reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html), [ARIA patterns](https://www.w3.org/WAI/ARIA/apg/patterns/) and [evaluation](https://www.w3.org/WAI/test-evaluate/).
- **Task design and visual hierarchy** — [GOV.UK design principles](https://www.gov.uk/guidance/government-design-principles), Nielsen Norman Group on [complex applications](https://www.nngroup.com/articles/usability-heuristics-complex-applications/) and [visual design](https://www.nngroup.com/articles/principles-visual-design/).
- **Visual consistency** — [USWDS typography](https://designsystem.digital.gov/components/typography/), [Carbon spacing](https://carbondesignsystem.com/elements/spacing/overview/) and [Atlassian design tokens](https://atlassian.design/foundations/tokens/design-tokens).
- **Controls and data** — GOV.UK on [buttons](https://design-system.service.gov.uk/components/button/) and [error summaries](https://design-system.service.gov.uk/components/error-summary/), [Carbon data tables](https://carbondesignsystem.com/components/data-table/usage/) and ONS on [chart choice](https://service-manual.ons.gov.uk/data-visualisation/chart-types/choosing-a-chart-type) and [axes](https://service-manual.ons.gov.uk/data-visualisation/guidance/axes-and-gridlines).
- **Validation** — web.dev on [responsive layouts](https://web.dev/articles/responsive-web-design-basics) and [Web Vitals](https://web.dev/articles/vitals), plus [GOV.UK usability testing](https://www.gov.uk/service-manual/user-research/using-moderated-usability-testing).
