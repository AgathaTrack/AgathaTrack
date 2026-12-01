Feature: Health Tracking
  As a pet owner
  I want to track my pets' health entries including medications, preventives, and vet visits
  So that I can manage their healthcare schedule effectively

  Background:
    Given the user is logged in
    And a pet "Bella" exists

  # ── Creating Health Entries ──────────────────────────────────

  @P0
  Scenario: Creating a medication entry
    When the user navigates to the health dashboard
    And the user taps the "Add Entry" button
    And the user selects type "Medication"
    And the user enters entry name "Heartworm Prevention"
    And the user selects pet "Bella"
    And the user enters dosage "1 tablet"
    And the user selects frequency "Monthly"
    And the user sets the next due date to "2025-07-01"
    And the user saves the health entry
    Then "Heartworm Prevention" should appear in the health dashboard
    And "Heartworm Prevention" should be of type "Medication"

  @P1
  Scenario: Planned care entry saves with due date only
    When the user navigates to the health dashboard
    And the user taps the "Add Entry" button
    And the user selects type "Medication"
    And the user enters entry name "Plan Only Med"
    And the user selects pet "Bella"
    And the user selects care planning "Plan this care"
    And the user sets the next due date to "2026-11-01"
    And the user saves the health entry
    Then "Plan Only Med" should appear in the health dashboard

  @P1
  Scenario: Creating a preventive entry
    When the user creates a health entry "Flea Treatment" of type "Preventive" for "Bella"
    Then "Flea Treatment" should appear under the "Preventives" tab

  @P1
  Scenario: Creating a vet visit entry
    When the user creates a health entry "Annual Checkup" of type "Vet Visit" for "Bella"
    Then "Annual Checkup" should appear under the "Vet Visits" tab

  @P1
  Scenario: Creating a procedure entry
    When the user creates a health entry "Dental Cleaning" of type "Procedure" for "Bella"
    Then "Dental Cleaning" should appear under the "Other" tab

  @P1
  Scenario: Adding a photo attachment to a health entry
    When the user creates a health entry "Vaccination" for "Bella"
    And the user attaches a photo to the entry
    And the user saves the health entry
    Then the health entry should have a photo attachment

  # ── Viewing Health Entries ───────────────────────────────────

  @P0
  Scenario: Viewing all health entries in the dashboard
    Given "Bella" has health entries "Heartworm", "Flea Treatment", and "Annual Checkup"
    When the user navigates to the health dashboard
    And the user selects the "All" tab
    Then the user should see all 3 entries listed

  @P1
  Scenario: Filtering entries by type using tabs
    Given "Bella" has a medication "Heartworm" and a preventive "Flea Treatment"
    When the user navigates to the health dashboard
    And the user selects the "Medications" tab
    Then only "Heartworm" should be displayed

  @P1
  Scenario: Grouping entries by due date
    Given "Bella" has an overdue entry and a future entry
    When the user navigates to the health dashboard
    And the user selects group by "Due Date"
    Then entries should be grouped into "Overdue", "Today", "This Week", and "Later" sections
    And future entries should show their next due date as a locale-aware calendar label with a four-digit year when needed

  @P1
  Scenario: Grouping entries by pet
    Given "Bella" and "Max" each have health entries
    When the user selects group by "Pet"
    Then entries should be grouped under "Bella" and "Max"

  @P1
  Scenario: Grouping entries by species
    Given "Bella" is a Dog and "Whiskers" is a Cat with health entries
    When the user selects group by "Species"
    Then entries should be grouped under "Dogs" and "Cats"

  @P1
  Scenario: Empty guardian due-events inbox shows all caught up
    Given "Bella" has no health entries
    When the user navigates to the health dashboard
    Then the user should see a "You're all caught up" message

  # ── Updating Health Entries ──────────────────────────────────

  @P1
  Scenario: Editing a health entry
    Given "Bella" has a health entry "Heartworm" with dosage "1 tablet"
    When the user edits "Heartworm" and changes dosage to "2 tablets"
    And the user saves the health entry
    Then "Heartworm" should have dosage "2 tablets"

  @P1
  Scenario: Unified event edit route redirects legacy paths
    Given "Bella" has a health entry "Heartworm"
    When the user opens the legacy health edit URL for "Heartworm"
    Then the unified event edit form should be shown

  # ── Deleting Health Entries ──────────────────────────────────

  @P1
  Scenario: Deleting a health entry
    Given "Bella" has a health entry "Old Treatment"
    When the user deletes "Old Treatment"
    And the user confirms the deletion
    Then "Old Treatment" should no longer appear in the dashboard

  # ── Marking Entries as Done ──────────────────────────────────

  @P0
  Scenario: Marking a health entry as taken
    Given "Bella" has a due health entry "Heartworm"
    When the user marks "Heartworm" as taken
    Then "Heartworm" should move to the "Completed" section
    And a success message "Marked as done" should appear

  @P1
  Scenario: Multi-dose daily medication records one date from the agenda
    Given "Bella" has a daily medication "Twice Daily Meds" scheduled at "06:00" and "20:00"
    When the user navigates to the health dashboard
    And the user taps "Mark as done" for "Twice Daily Meds"
    Then "Twice Daily Meds" should show a done confirmation with Undo
    And 1 open date should remain for "Twice Daily Meds"

  @P1
  Scenario: Multi-dose stack opens the care item view
    Given "Bella" has a daily medication "Stack Meds" scheduled at "08:00" and "20:00"
    When the user navigates to the health dashboard
    And the user taps "Mark as done" for "Stack Meds"
    Then the care item view should show Needs attention for "Stack Meds"

  @P1
  Scenario: Care recorded late keeps the next date
    Given "Bella" has a daily medication "Apoquel" scheduled at "08:00" and "18:00"
    And it is 15:00, so the 08:00 date is overdue
    When the user records the 08:00 date as done today
    Then the 08:00 date should be recorded
    And the 18:00 date should still be planned

  @P1
  Scenario: Undoing a completed entry
    Given "Bella" has a completed health entry "Heartworm"
    When the user undoes the completion of "Heartworm"
    Then "Heartworm" should move back to the active entries

  # ── Entry History ────────────────────────────────────────────

  @P1
  Scenario: Viewing history for a health entry
    Given "Bella" has a health entry "Heartworm" with 3 completed occurrences
    When the user views the history for "Heartworm"
    Then the user should see 3 completed occurrence records

  # ── Health Issues ────────────────────────────────────────────

  @P1
  Scenario: Creating a health issue for a pet
    Given a pet "Bella" exists
    When the user creates a health issue "Arthritis" for "Bella" with start date "2024-01-15"
    Then "Bella" should have a health issue "Arthritis"

  @P1
  Scenario: Linking a health entry to a health issue
    Given "Bella" has a health issue "Arthritis"
    When the user creates a health entry "Pain Medication" linked to "Arthritis"
    Then "Pain Medication" should display the health issue name "Arthritis"

  # ── CSV Export ───────────────────────────────────────────────

  @P2
  Scenario: Exporting health entries as CSV
    Given "Bella" has health entries
    When the user taps the CSV export button on the health dashboard
    Then a dialog should display the CSV content

  # ── PDF Export ───────────────────────────────────────────────

  @P2
  Scenario: Exporting health entries as PDF
    Given "Bella" has health entries
    When the user taps the PDF export button on the health dashboard
    Then a PDF file should be generated and downloaded

  # ── Organisation Filter ─────────────────────────────────────

  @P2
  Scenario: Filtering health entries by organisation
    Given the user has pets in "Happy Paws Clinic" and personal pets
    When the user selects the "Happy Paws Clinic" filter chip
    Then only health entries for pets in "Happy Paws Clinic" should be displayed

  # ── Care provider (People integration) ───────────────────────

  @P1
  Scenario: Pick a care provider and add a new one inline from the Care Item form
    Given I am logged in with a pet named Buddy
    And a care provider exists in Contacts
    When I pick the care provider on a new care item
    And I add another care provider inline from the picker
    Then the care item form shows the new care provider

  @P1
  Scenario: An inactive contact isn't offered in the care provider picker but stays visible on items already using it
    Given I am logged in with a pet named Buddy
    And a care item uses a contact that is then marked inactive
    When I open the care provider picker on a new care item
    Then the inactive contact is not offered in the picker
    And the existing care item still shows the inactive provider
