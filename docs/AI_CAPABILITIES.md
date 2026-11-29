# AI capabilities — what is real, what is mocked

**Scope:** the V4 + showpiece build. This file answers four questions:
does the project have AI, does it do natural-language campus Q&A, does it
understand unstructured student requests, and does it synthesize events into a
personalized, authorized explanation?

Short answer: **yes, with a deterministic mock provider by default and an
opt-in watsonx.ai adapter.** The product works without any external model; the
LLM is an optional layer, not a dependency.

---

## 1. Where the AI lives

| Layer | File | State |
|---|---|---|
| Provider interface | `backend/app/services/ai/__init__.py` | `AIProvider` with `extract_deadline`, `explain_impact`, `answer_question`, `day_end_review` |
| Default provider | same | `MockAIProvider` — deterministic, rule/extractive, no network |
| Optional provider | same | `WatsonxProvider` — checks `WATSONX_API_KEY` / `WATSONX_PROJECT_ID`; **the methods currently delegate to the mock provider** (integration placeholder) |
| LLM abstraction for the assistant | `backend/app/services/llm/provider.py` | `call_llm()` → mock extractive answer, or `_watsonx_call()` when `AI_PROVIDER=watsonx` |
| Verifier | `backend/app/services/ai/verifier.py` | every grounded LLM sentence is checked: numbers and room/building tokens must appear in the retrieved sources |
| RAG pipeline | `backend/app/services/rag/assistant.py` | retrieve → dedupe by URL → build cited context → LLM → verifier → answer |
| Retriever | `backend/app/services/rag/retriever.py` | SQLite FTS5 per tenant; term-coverage label (`supported` / `partial` / `not_found`) |
| Personal answerer | `backend/app/services/campus/ask_personal.py` | five intent handlers over the simulated day, no LLM required |
| Ask API | `backend/app/api/v1/assistant.py` | `POST /assistant/ask`, `GET /knowledge/search` |
| Course-update extraction | `backend/app/api/v1/course_updates.py` | `AIRun` recorded per draft; mock/rule extraction, watsonx optional |
| Eval harness | `backend/evals/run.py` | deadline extraction, authorization, injection, determinism |

The config default is `AI_PROVIDER=mock` (`backend/app/core/config.py`). The
Trust & Quality screen shows `AI provider: mock` and the AI-verification diff.

---

## 2. Natural-language campus Q&A

`POST /api/v1/assistant/ask` accepts free text. The Ask screen
(`frontend/src/features/assistant/AssistantScreen.tsx`) provides suggested
chips for policies and for the student's day.

Live answers from the running demo (SBU, 12:20):

| Question | Coverage | Answer (abridged) |
|---|---|---|
| What is FERPA? | supported | “FERPA is the federal Family Educational Rights and Privacy Act. It gives students the right to inspect and review their education records…” with cited sources |
| How do I access my education records? | supported | “To access your education records, submit a written request to the Registrar…” |
| Where is the library? | supported | library hours and study-room rules, with sources |
| What changed today? | supported (personal) | six events with times: course update, CSE 214 room move, cooling fault, MAT 203 room move, Wi-Fi degradation, Career Fair move |
| Where do I need to be next? | supported (personal) | MAT 203 at 12:30 PM, CS LH2, leave by 12:18, 9-minute walk |
| Why did CSE 214 move? | supported | “CSE 214 moved to JAV LH1. Reason: Projector replacement.” |
| Can I finish the assignment tonight? | supported (personal) | 120 min needed, planned blocks, due 11:59 PM |

Unknown questions abstain instead of inventing:

> I could not verify this from the available sources. Please check the official
> Stony Brook University website for accurate information.  
> `coverage: not_found`

Every response includes `coverage`, `coverage_score`, `matched_terms`,
`sources`, `updated_at`, and a disclaimer. Public-knowledge answers cite the
knowledge documents (`pack:/<id>`); personal answers are labelled
`Answer built from your campus data for today. Not from real SBU systems.`

---

## 3. “Understanding” unstructured requests

Two layers, deliberately separated:

1. **Deterministic intent matching** (`ask_personal.py`). Five intents —
   `next_commitment`, `what_changed`, `why_moved`, `time_to_finish`,
   `room_status` — are matched with regex patterns and answered from
   `CalendarEvent`, `CanonicalEvent`, `Signal`, tasks and the scenario pack.
   This is what runs by default and in the evals: no model call, deterministic,
   testable.
2. **Optional LLM** (`llm/provider.py`). When `AI_PROVIDER=watsonx` and
   credentials exist, `_watsonx_call()` is used for public-knowledge answers.
   With the default `mock`, `call_llm()` does extractive sentence selection
   over the retrieved chunks.

So the project **understands the five demo intents and the suggested question
set without an LLM**, and can use an LLM for the open-ended policy questions
when configured. It is not a general open-domain chat model.

---

## 4. Synthesizing multiple events into a personalized explanation

`answer_what_changed` first looks for legacy feed signals; for the Connected
Campus Day it falls back to the engine's canonical events and produces, for
example:

```
Here's what changed today:
• 8:05 AM — CSE 214: new course update published
• 9:10 AM — CSE 214 moved to JAV LH1
• 10:05 AM — Cooling fault in JAV-LH1 (27.8 °C)
• 10:20 AM — Room change approved: MAT 203 moved to CS LH2
• 11:40 AM — Wi-Fi degraded in the library area
• 12:15 PM — Career Fair moved to today
```

`answer_why_moved` matches the course named in the question (CSE 214 vs MAT
203) and returns the correct reason. `answer_next_commitment` combines the
calendar, the room changed by the incident, the walking matrix and the rain
buffer. These are personalized because they read the current student's
calendar / the demo student's day and the current tenant's pack.

---

## 5. Authorization is part of the AI path

- Ask modes: `personal`, `course`, `campus`, `operations`, `service_desk`.
  `authorize()` runs **before** retrieval; denied roles get 403.
- Personal answers are **student-only**. If a staff persona asks the same
  question, the personal answerer is skipped and the public, cited retriever is
  used — a staff member cannot read a student's schedule through the assistant.
- The persona selector is explicitly **not authentication**; server-side
  policy is the enforcement point. See `docs/TENANCY_AND_AUTHORIZATION.md`.

Tests include: personal mode 403 for facilities, operations mode 403 for
faculty, service-desk 403 for students, and the “faculty cannot get student
context” regression test.

---

## 6. What is genuinely mocked / limited

| Item | Reality |
|---|---|
| Default model | `mock`; deterministic extractive text, no network |
| watsonx | adapter and env plumbing exist; the provider methods currently fall back to mock, so no live watsonx call is verified |
| Intent understanding | regex + rules, not an LLM classifier |
| Deadline extraction | regex patterns; returns `confidence 0.0` when it cannot parse (as seen for “next Tuesday at 10:00”) |
| FERPA / records answers | synthetic demo policy text, **not legal advice** |
| Retrieval | SQLite FTS5 keyword/term coverage, not embeddings |
| Conversation | single-turn; the UI keeps a local thread but the API has no session memory |
| Verification | checks numbers/room tokens against retrieved text; it does not prove semantic correctness |
| Real data | none; all campus data is synthetic |

---

## 7. How to try it

```bash
# public knowledge
curl -s -X POST http://127.0.0.1:8000/api/v1/assistant/ask \
  -H 'Content-Type: application/json' -H 'X-Demo-Actor: student_alex' \
  -d '{"question":"What is FERPA?"}'

# personal day
curl -s -X POST http://127.0.0.1:8000/api/v1/assistant/ask \
  -H 'Content-Type: application/json' -H 'X-Demo-Actor: student_alex' \
  -d '{"question":"What changed today?"}'

# staff must not see the student's schedule
curl -s -X POST http://127.0.0.1:8000/api/v1/assistant/ask \
  -H 'Content-Type: application/json' -H 'X-Demo-Actor: faculty_jordan' \
  -d '{"question":"What changed today?"}'
```

The same questions are in the Ask screen, and the Trust & Quality screen shows
the eval suites that back the AI claims (`deadline 28/30`, `authorization
330/330`, `injection 0/20`, `determinism identical`).
