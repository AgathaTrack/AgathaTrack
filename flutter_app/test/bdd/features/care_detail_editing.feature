Feature: Editing care on Care details
  As someone who manages a pet's care
  I want to correct details and move dates where I read them
  So that small changes don't need the full form

  @P1
  Scenario: Editing the name and notes in the Details card
    Given I am signed in as a guardian with a weekly care item that has notes
    When I change the name and clear the notes in the Details card
    Then the care item should show the new name without notes
    And its dates should be unchanged

  @P1
  Scenario: Signing in again after the session ends during an edit
    Given I am signed in as a guardian and have changed a care item's name
    When my session has ended and I save
    Then I should be asked to sign in, not to discard my changes
    And after signing in I should be back on that care item, unchanged

  @P1
  Scenario: Moving this and following dates after checking the preview
    Given I am signed in as a guardian with a weekly fixed schedule
    When I move the next date two days later for this and following dates
    Then the next two dates should be shown before I save
    And undoing the change should bring the original dates back

  @P1
  Scenario: Changing how often care repeats after checking its dates
    Given I am signed in as a guardian with a weekly fixed schedule
    When I change it to repeat every day in Edit schedule
    Then the next two dates should be shown before I save
    And the care should keep its next date, without an undo

  @P1
  Scenario: Deleting care from the Care details menu
    Given I am signed in as the owner of a care item added by mistake
    When I choose Delete care and confirm
    Then I should leave the care item and it should be gone
