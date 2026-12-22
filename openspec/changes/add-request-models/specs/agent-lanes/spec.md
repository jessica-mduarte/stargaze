# Spec Delta

## MODIFIED Requirements

### Requirement: One request per lane at a time
A lane SHALL run one request at a time. A queued request that conflicts with no other SHALL start in the first lane whose session is ready or, when the request has a model, in the first such lane whose session runs that model. A request without a model SHALL leave a lane to a queued request that needs its model when another lane is ready. When no such lane is ready, it SHALL stay queued.

#### Scenario: Two requests, two lanes
- **WHEN** two lanes are ready and the user sends explore requests about `add-login` and `add-search`
- **THEN** both requests start, one in each lane

#### Scenario: Three requests, two lanes
- **WHEN** both lanes are working and the user sends a third request
- **THEN** the third request stays queued until a lane is ready

#### Scenario: Request with a model
- **WHEN** lane 1 runs Opus, lane 2 runs Sonnet, both are ready, and the user sends an implement request with Sonnet
- **THEN** the request starts in lane 2

#### Scenario: Lane left to the request that needs it
- **WHEN** lane 1 runs Sonnet, lane 2 runs Opus, both become ready, and an explore request for any free lane is queued ahead of an implement request with Sonnet
- **THEN** the explore request starts in lane 2 and the implement request in lane 1

#### Scenario: Another request is not held back
- **WHEN** a request with Sonnet waits for a lane, lane 1 with Opus is ready, and the user sends an explore request about another change for any free lane
- **THEN** the explore request starts in lane 1
