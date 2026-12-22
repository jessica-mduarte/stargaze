# Tasks

## 1. Defaults and requests

- [x] 1.1 Add a module that reads and writes `openspec/.stargaze/models.yaml` (design D1); verify unit tests for a missing file, one and two defaults, an agent's default model, an unknown key that is kept, and an unusable file that is not overwritten
- [x] 1.2 Add `GET` and `POST /api/models/defaults` and a watcher scope for the file; verify server tests for setting, clearing, an unknown agent and an unusable file, and a watcher test
- [x] 1.3 Add the optional `model` to request files and to `POST /api/requests`, with the default filled in by kind (design D2); verify server tests for absent, `null` and a chosen model for every kind, and that a later change of the defaults leaves the request alone

## 2. Lanes

- [x] 2.1 Match models in `src/stargaze/schedule.ts` and add the `model` waiting reason (design D3, D4); verify unit tests for each scenario of "Waiting for a model" and "One request per lane at a time", for a free lane left to a waiting request with a model, and that requests without a model are scheduled as before
- [x] 2.2 Pass each running lane's agent and model to the scheduler from `src/stargaze/dispatch.ts`; verify with fake agents that a revise and an implement request reach the lanes with their models, and that delivery to a terminal session and `wait` is unchanged
- [x] 2.3 Add `POST /api/requests/:id/start-lane` (design D5); verify server tests for a stopped lane with the model, a new lane, a project without a lanes file, an agent that is not installed, and two calls at once adding one lane

## 3. Dashboard

- [x] 3.1 Prototype the Models section, a form with the model list and a request waiting for a model; save screenshots in `C:\dev\stargaze-new-change`, measure the web JS size, and get the developer's approval of the look and of any budget raise before 3.2
- [x] 3.2 Add the Models section to the Project page; verify web tests for setting and clearing each default, an unusable file, and a saved model that is no longer offered
- [x] 3.3 Add the model list to `RequestForm` and the New change popup, with the note for terminal and waiting agents; verify web tests for the default shown, another model, "Any free lane", and the default shown again in the next form
- [x] 3.4 Save the model's name with its version in the request (design D7), and show it, the new waiting reason and "Start <model>" in the request list; verify a web test for each, and for the refusal shown when the agent is not installed
- [x] 3.5 Describe the defaults, the choice per request and waiting for a model in `docs/actions.md`, and `models.yaml` in `docs/privacy.md`; verify `test/docs.test.ts` passes
- [x] 3.6 Describe in `docs/actions.md` how to take a structural decision from the coding model to the planning model by hand; verify `test/docs.test.ts` passes

## 4. Check

- [x] 4.1 Run `npm run lint`, `npm test`, `npm run build` and `npm run size`, and verify all pass
- [x] 4.2 In a throwaway project with Opus for writing specs and Sonnet for writing code, propose a small change and implement it from the dashboard, starting Sonnet from the waiting request; confirm that each session reports its own model, and that an implement request with Opus chosen runs in the Opus lane

## Workflow follow-up

- Apply after `add-lane-models` is archived, and archive before `add-task-delegation` is applied.
- A default for reviewing (Verify) is a later change.
