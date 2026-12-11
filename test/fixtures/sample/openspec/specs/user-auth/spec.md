# user-auth Specification

## Purpose

Sign users in.

## Requirements

### Requirement: Login
Users SHALL sign in with a password.

#### Scenario: Valid password
- **WHEN** the password is correct
- **THEN** the user is signed in

### Requirement: Logout
Users SHALL be able to sign out.

#### Scenario: Sign out
- **WHEN** the user clicks sign out
- **THEN** the session ends
