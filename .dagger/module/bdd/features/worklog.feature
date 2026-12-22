Feature: Worklog four-quadrant todos

  Scenario: Worklog panel shows four quadrants
    Given the authenticated Web GUI is open for Worklog
    When I open the Worklog panel
    Then the Worklog page shows all four quadrants
    And the Worklog page has no reports tab

  Scenario: Completing a todo moves it to completed items
    Given the authenticated Web GUI is open for Worklog
    When I open the Worklog panel
    And I add a Worklog todo "完成 Worklog 插件初版" in quadrant "q1"
    And I complete the Worklog todo "完成 Worklog 插件初版"
    And I open the Worklog completed tab
    Then the Worklog completed list contains "完成 Worklog 插件初版"

  Scenario: Another session adds a Worklog task through the agent tool
    Given the authenticated Web GUI is open for Worklog
    When I send "hello dagger" to the agent
    Then I see "aimock fixture loaded" in the conversation
    When I send "请把周报素材加入工作记录" to the agent in the current session
    And I open the Worklog panel
    Then the Worklog quadrant "q4" contains "来自会话的任务"
