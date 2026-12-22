# task-delegation Specification

## Purpose

Lets the user decide which lane, and so which agent and model, implements each section or task of a change, while the work still happens in order and one part at a time.

## Requirements

### Requirement: Assigning work to lanes
When the project has two or more lanes, the Implement form SHALL let the user delegate the work: a lane for the whole change and, optionally, another lane for any section or single task. Each lane SHALL be shown with its agent and its chosen model. Implementing without delegation SHALL stay available, be chosen at first and work as before.

#### Scenario: By section
- **WHEN** the user gives the change to lane 1 and section `2. Server` to lane 2, and sends it
- **THEN** one implement request is created in which section 2 belongs to lane 2 and the other sections to lane 1

#### Scenario: By task
- **WHEN** the user gives section `2. Server` to lane 1 and task 2.3 to lane 2
- **THEN** task 2.3 belongs to lane 2 and the other tasks of the section to lane 1

#### Scenario: Whole change to one lane
- **WHEN** the user delegates the change to lane 2 and changes no section or task
- **THEN** all of the work goes to lane 2, even when lane 1 is free

#### Scenario: One lane
- **WHEN** the project has one lane
- **THEN** the form offers no delegation

### Requirement: What can be assigned
Only sections and tasks with unfinished work SHALL be assignable. A sub-task SHALL go with its top-level task. Single tasks SHALL be assignable only in sections where every top-level task has a number that is unique in the change. When some unfinished work has neither such a number nor a section with a unique heading, the form SHALL offer no delegation and say why.

#### Scenario: Finished work
- **WHEN** section 1 is complete and task 2.1 is done
- **THEN** the form offers a lane for neither

#### Scenario: Tasks without numbers
- **WHEN** the tasks of section `3. Docs` have no numbers
- **THEN** the section can be given to a lane, and its tasks cannot be given one by one

#### Scenario: Work that cannot be named
- **WHEN** an unfinished task has no number and stands before the first section heading
- **THEN** the form offers no delegation and says that the task needs a number or a section

### Requirement: Up to a section with delegation
The choice to implement only up to a section SHALL also apply to a delegated request: tasks after that section SHALL NOT be sent.

#### Scenario: Limited delegation
- **WHEN** the user delegates `add-login` up to section `2. Server`, and the change has three sections
- **THEN** the request is done when sections 1 and 2 are complete, and nothing of section 3 is sent

### Requirement: Parts run in order
Stargaze SHALL send a delegated request as parts, in the order of the tasks file. A part SHALL be the first unfinished task and the unfinished tasks after it that belong to the same lane. A part SHALL be sent only after the previous one ended with all its tasks ticked. The request SHALL be done when no unfinished task it covers is left.

#### Scenario: Two lanes
- **WHEN** sections 1 and 3 belong to lane 1 and section 2 to lane 2
- **THEN** lane 1 gets section 1, then lane 2 gets section 2, then lane 1 gets section 3, each after the one before is finished

#### Scenario: Neighbouring sections with the same lane
- **WHEN** sections 1 and 2 belong to lane 1 and section 3 to lane 2
- **THEN** lane 1 gets sections 1 and 2 in one message

#### Scenario: Task in the middle of a section
- **WHEN** task 2.2 belongs to lane 2 and tasks 2.1 and 2.3 to lane 1
- **THEN** three parts run in the order 2.1, 2.2, 2.3

#### Scenario: More was done than asked
- **WHEN** the agent of the first part also completes the tasks of the second part
- **THEN** the second part is not sent, and the third one is next

### Requirement: Message for a part
The message for a part SHALL name the OpenSpec workflow, the change and only the sections or task numbers of that part, and SHALL ask the agent to stop after them. The user's text, if any, SHALL follow unchanged. It SHALL NOT contain the text of the tasks or of the plan.

#### Scenario: Part with single tasks
- **WHEN** tasks 2.1 and 2.2 of `add-login` are sent to lane 2
- **THEN** that lane's agent is asked to apply only tasks 2.1 and 2.2 of `add-login` and then stop

### Requirement: Only lanes with a part are messaged
Stargaze SHALL send a delegated request only to lanes that have a part of it, and to each of them only when its part starts. A lane with no part SHALL receive nothing about the change. The message SHALL name no other change.

#### Scenario: Lane without a part
- **WHEN** a project has three lanes and `add-login` is delegated to lanes 1 and 2
- **THEN** lane 3 receives no message, starts no turn and uses no tokens while the request runs

#### Scenario: Lane whose part comes later
- **WHEN** lane 1 is working on its part and the next one belongs to lane 2
- **THEN** lane 2 receives nothing until lane 1's part is finished

### Requirement: Tasks changed while it runs
Each part SHALL be worked out from the tasks file as it is when the previous part ends. A task added in the meantime SHALL belong to its section's lane, or to the lane of the whole change when its section has none.

#### Scenario: Task added
- **WHEN** section 3 belongs to lane 2 and task 3.4 is added while section 1 is being implemented
- **THEN** task 3.4 is sent to lane 2 with the rest of section 3

#### Scenario: Task removed
- **WHEN** a task that was given to a lane is removed before its part starts
- **THEN** it is skipped, and the request continues with what is left

### Requirement: Paused delegation
When a part ends with some of its tasks not ticked, or its turn is stopped or fails, the request SHALL pause and send nothing more. The dashboard SHALL say why, name the tasks left in that part and offer to continue or cancel. Continuing SHALL send the first unfinished part, whichever it is by then. Stargaze SHALL NOT continue on its own.

#### Scenario: Task left open
- **WHEN** a part with tasks 2.1 and 2.2 ends and 2.2 is not ticked
- **THEN** the request is paused, names task 2.2, and the next lane receives nothing

#### Scenario: Agent asked a question
- **WHEN** the request paused because the agent asked a question, the user answers in the conversation, the agent finishes the tasks, and the user continues the request
- **THEN** the next part is sent, not the same one again

#### Scenario: Turn stopped by the user
- **WHEN** the user stops the agent's turn during a part
- **THEN** the request is paused

#### Scenario: Dashboard server restarted
- **WHEN** the dashboard server stops while a part is running and is started again
- **THEN** the request is shown as paused, and nothing is sent until the user continues it

### Requirement: Next tasks that cannot be told
When the tasks file cannot be read, or its next unfinished task no longer has a unique number or a section with a unique heading, the request SHALL pause and send nothing. The dashboard SHALL say that the tasks file needs a look.

#### Scenario: Number removed while it runs
- **WHEN** section 2 is split between two lanes and task 2.3 loses its number before its part starts
- **THEN** the request is paused instead of the task being skipped, and continues once the task has a number again and the user continues it

### Requirement: Kind of pause
A paused request SHALL be marked "Problem found" when the agent failed or the next tasks cannot be told, and "Needs revision" when tasks are left open or the turn was interrupted. The two SHALL differ in words, icon and color, in the request list and in Notices.

#### Scenario: Agent failed
- **WHEN** the agent's process ends during a part
- **THEN** the request is marked "Problem found"

#### Scenario: Task left for the user
- **WHEN** a part ends with task 2.2 not ticked
- **THEN** the request is marked "Needs revision"

### Requirement: Other requests while paused
A paused request SHALL reserve nothing: other requests SHALL be able to start. A request that is continued SHALL take its previous place in the queue.

#### Scenario: Question about the same change
- **WHEN** the implement request for `add-login` is paused and the user sends an explore request about `add-login`
- **THEN** the explore request can start

### Requirement: Delegated work only goes to its lanes
A delegated request SHALL be delivered only to the lanes the user chose, never to a connected terminal session or a waiting agent. Stargaze SHALL NOT start a lane's session for it unless the user asks.

#### Scenario: Only a terminal session
- **WHEN** no lane has a running session, a terminal session is connected, and the user sends a delegated request
- **THEN** the terminal session receives nothing, and the request waits for its lane

### Requirement: Progress of a delegated request
The dashboard SHALL show, for a delegated request, the lane and tasks of the current or next part, and how many of the tasks it covers are done. It SHALL update within a few seconds.

#### Scenario: Second part running
- **WHEN** lane 2 is working on section 2 of a request that covers 9 tasks, 4 of them done
- **THEN** the request shows lane 2, section 2, and 4 of 9 tasks

### Requirement: Cost shown before sending
When a delegation uses more than one lane, the form SHALL say how many parts it makes and that each lane reads the plan in its own conversation, which uses more tokens than one lane doing everything.

#### Scenario: Three parts in two lanes
- **WHEN** the user's choices make three parts in two lanes
- **THEN** the form says so, with the note about tokens, before the user sends it
