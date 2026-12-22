# Spec Delta

## MODIFIED Requirements

### Requirement: Group tags on changes
Every change page SHALL show a tag for each group the change belongs to, linking to that group's page. A change MAY belong to several groups.

#### Scenario: Change in a group
- **WHEN** `add-login` is a member of group `v1`
- **THEN** its change page shows a `v1` tag linking to the group page
