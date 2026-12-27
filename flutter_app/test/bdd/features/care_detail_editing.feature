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
  Scenario: Moving this and following dates after checking the preview
    Given I am signed in as a guardian with a weekly fixed schedule
    When I move the next date two days later for this and following dates
    Then the next two dates should be shown before I save
    And undoing the change should bring the original dates back
