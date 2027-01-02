@security @quality:security
Feature: Refuse automated traffic on the mutation endpoints
  BotID (Vercel) classifies whether a request is automated; Mission Scout's bot
  policy turns that verdict into an allow/deny decision for the two state-changing
  entry points a scripted client would hammer — beginning Google sign-in and
  creating an organization (repo ADR-0035). No legitimate bot, verified crawler or
  otherwise, submits these forms, so any detected bot is refused; and a verdict that
  BotID could not evaluate (off Vercel, or local development) never blocks, so the
  app cannot self-lock-out. These scenarios bind the decision to the pure policy that
  owns it; the checkBotId() wiring and the fetch-based forms that carry the challenge
  headers are covered by the route and client code.

  @audience:anonymous @usecase:bot-protection @category:happy @severity:high @adr:0035 @owasp:Bot_Management_and_Anti-Automation
  Scenario: A human beginning sign-in is allowed through
    Given a bot verdict that is human
    When the bot policy evaluates the request
    Then the bot policy allows the request

  @audience:anonymous @usecase:bot-protection @category:permission @severity:high @adr:0035 @owasp:Bot_Management_and_Anti-Automation
  Scenario: A detected bot is refused at the mutation endpoint
    Given a bot verdict that is an automated client
    When the bot policy evaluates the request
    Then the bot policy blocks the request

  @audience:user @usecase:bot-protection @category:adverse @severity:high @adr:0035 @owasp:Bot_Management_and_Anti-Automation
  Scenario: Even a verified crawler is refused on a mutation endpoint
    Given a bot verdict that is a verified crawler named "googlebot"
    When the bot policy evaluates the request
    Then the bot policy blocks the request

  @audience:anonymous @usecase:bot-protection @category:boundary @severity:medium @adr:0035 @owasp:Bot_Management_and_Anti-Automation
  Scenario: A verdict BotID could not evaluate does not lock real users out
    Given a bot verdict that was bypassed because BotID could not evaluate it
    When the bot policy evaluates the request
    Then the bot policy allows the request

  @audience:anonymous @usecase:bot-protection @category:negative @severity:high @adr:0035 @owasp:Bot_Management_and_Anti-Automation
  Scenario: A bot is still refused even when the verdict is also marked bypassed
    Given a bot verdict that is an automated client and also marked bypassed
    When the bot policy evaluates the request
    Then the bot policy blocks the request
