# AI Knowledge Base

## Purpose

This directory defines the verified knowledge and response rules for a future Sinking Fund Monitoring administrator assistant. The assistant is intended to answer questions about this application and, when explicitly supported by approved read-only queries, explain information from the administrator's currently selected group and fiscal year.

This documentation does not mean an AI chatbot is already implemented. There is currently no chatbot, AI API route, model integration, vector database, or AI-specific runtime dependency in the application.

## Sources of truth

Use sources in this order:

1. **Current application implementation** — TypeScript database repositories, calculation functions, validation functions, and the UI workflows that call them.
2. **Application reference documents** in `docs/application/` — human-readable explanations checked against the implementation.
3. **README.md** — project overview, setup, navigation, and development guidance.
4. **Historical discussions or assumptions** — not authoritative unless verified against the current branch.

For live financial answers, documentation is never a substitute for data. The application must execute an approved read-only query against the selected workspace and fiscal year, calculate values using application logic, and provide the resulting structured facts to the model.

## Knowledge boundaries

- Application knowledge explains supported features, navigation, workflows, validations, reporting/export contents, backup and restore behavior, group lifecycle, privacy disclosures, and documented limitations.
- Workspace knowledge is limited to the currently selected workspace and fiscal year.
- Do not infer that a configured option is enforced merely because it appears in the group setup form. Check `business-rules.md` and `known-limitations.md`.
- Do not expose data from another workspace, including demo groups, unless the administrator explicitly switches to that workspace in the application.
- Never send the complete IndexedDB database or unrestricted record collections to an AI provider.
- Do not allow the model to execute arbitrary SQL, JavaScript, IndexedDB requests, or database mutations.
- The assistant is read-only. It must not create, edit, approve, close, archive, restore, or delete records.

## Maintenance process

When application behavior changes:

1. Identify the changed UI workflow and the underlying TypeScript implementation.
2. Update the relevant application reference document and this index if needed.
3. Update README.md when the project overview, navigation, setup, architecture, limitations, or development workflow changes.
4. Add or update examples and expected answers for affected administrator questions.
5. Verify statements against the current `dev` branch before marking them as confirmed. The application audits currently cover fiscal years, contributions, loans/repayments, distribution/payouts, reports/exports, members/tiers, group lifecycle/settings, Demo Space, audit history, and privacy/terms.
6. Do not claim that documentation is current for a behavior that has not been checked.

## Answer quality

The future assistant should:

- Answer only within the application's documented scope.
- Distinguish general app instructions from selected-workspace data.
- Explain which workspace and fiscal year a financial result refers to.
- State the period and definition used for totals.
- Say when a value cannot be retrieved or verified.
- Ask a short clarifying question when the group, fiscal year, period, or meaning of a metric is ambiguous.
- Avoid estimating, fabricating, or filling missing values.
- Identify relevant application screens or workflow steps where possible.
- Prefer concise, plain-language explanations.

See [response-policy.md](./response-policy.md) and [knowledge-index.md](./knowledge-index.md).
