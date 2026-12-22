@care-first-compact @2982
Feature: Care-first compact pilot golden journey
  Umbrella #2973 integrated acceptance; pilot builds may set CARE_FIRST_COMPACT explicitly (shipped default is on, #2981).

  @P1
  Scenario: CFJ-01 — compact launch opens Care on All with filter and overdue row above dock
    Given a guardian with the compact pilot fixture at 375×667 in French
    When they sign in normally
    Then Care opens on All with the compact selector and an active filter
    And Dino's first overdue record action sits above the care dock

  @P1
  Scenario: CFJ-02 — record and undo update status, household summary and Care badge
    Given the compact pilot fixture with Dino overdue
    When the guardian marks an unmuted due-today item done and undoes it via the snackbar token
    Then the Care nav badge and household count track only unmuted overdue units
    And Dino's selector tile stays in place

  @P1
  Scenario: CFJ-03 — muted pet stays visible and recordable but excluded from badge count
    Given Oscar is muted with overdue care
    When the guardian completes Oscar's overdue row
    Then the Care badge excludes muted counts

  @P1
  Scenario: CFJ-04 — profile return restores scope after Poppy selection
    Given the compact pilot fixture with multiple pets
    When the guardian opens Poppy's profile and returns
    Then Care keeps the Poppy scope

  @P1
  Scenario: CFJ-05 — dock report picker and record weight flows open
    Given the compact pilot fixture on Care All
    When the guardian opens share report and record weight from the dock
    Then the pet picker is shown for each flow

  @P1
  Scenario: CFJ-06 — Manage pets, share pet, and passed-away section
    Given the compact pilot fixture
    When the guardian opens Manage pets
    Then shared pets and the passed-away section are reachable

  @P1
  Scenario: CSR-599 — compact width shell roots match build flag
    Given a signed-in guardian at 599px width
    Then the bottom navigation matches the CARE_FIRST_COMPACT build mode

  @P1
  Scenario: CSR-home — legacy /pc/home respects flag redirect
    Given a signed-in guardian at compact width
    When they open /pc/home
    Then the route matches flag-off dashboard or flag-on Care home

  @P1
  Scenario: CFS-01 — all-clear state is distinct from overdue
    Given the compact pilot fixture with all care completed for today
    When the guardian opens Care on All
    Then the all-clear state is shown without a Care nav badge

  @P1
  Scenario: CFS-04 — filtered empty offers working reset
    Given the compact pilot fixture with an active incompatible filter
    When the guardian resets filters from the empty state
    Then overdue care rows return

  @P1
  Scenario: CFR-01 — browser Back restores Poppy scope, filters and scroll
    Given the compact pilot fixture with Poppy scoped, filtered and scrolled
    When the guardian returns from Poppy's profile with browser Back
    Then Care restores scope, filters and scroll offset

  @P1
  Scenario: CFR-01b — in-app Back restores Poppy scope, filters and scroll
    Given the compact pilot fixture with Poppy scoped, filtered and scrolled
    When the guardian returns from Poppy's profile with in-app Back
    Then Care restores scope, filters and scroll offset

  @P1
  Scenario: CFR-02 — dock prefills Poppy for weight; All still uses report picker
    Given the compact pilot fixture with Poppy selected on Care
    When the guardian records weight from the actions dock
    Then weight entry opens for Poppy
    When the guardian opens share report from the dock on household scope
    Then the report picker lists pets

  @P1
  Scenario: CFI-01 — Account Manage pets, tags, bulk share and passed-away access
    Given the compact pilot fixture
    When the guardian opens Manage pets from Account
    Then shared pets, pet tags, bulk share and passed-away profile access work

  @P1
  Scenario: CSR-600 — rail shell at medium width keeps five destinations in both flag modes
    Given a signed-in guardian at 600px width
    Then the navigation rail exposes Dashboard, Pets and Actions