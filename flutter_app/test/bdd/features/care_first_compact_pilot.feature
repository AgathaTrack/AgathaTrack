@care-first-compact @2982
Feature: Care-first compact pilot golden journey
  Umbrella #2973 integrated acceptance with CARE_FIRST_COMPACT compile-time flag.

  @P1
  Scenario: CFJ-01 — compact launch opens Care on All with filter and overdue row above dock
    Given a guardian with the compact pilot fixture at 375×667 in French
    When they sign in normally
    Then Care opens on All with the compact selector and an active filter
    And Dino's first overdue record action sits above the care dock

  @P1
  Scenario: CFJ-02 — record and undo update status, household summary and Care badge
    Given the compact pilot fixture with Dino overdue
    When the guardian marks Dino's overdue item done and undoes it
    Then the Care nav badge and household count track only unmuted overdue units
    And Dino's selector tile stays in place

  @P1
  Scenario: CFJ-03 — muted pet stays visible and recordable but excluded from badge count
    Given Oscar is muted with overdue care
    When the guardian completes Oscar's overdue row
    Then the Care badge excludes muted counts

  @P1
  Scenario: CSR-599 — compact width shell roots match build flag
    Given a signed-in guardian at 599px width
    Then the bottom navigation matches the CARE_FIRST_COMPACT build mode

  @P1
  Scenario: CSR-home — legacy /pc/home respects flag redirect
    Given a signed-in guardian at compact width
    When they open /pc/home
    Then the route matches flag-off dashboard or flag-on Care home