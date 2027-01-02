@security @quality:security
Feature: Block known-bad bots by user agent at the edge

  The proxy denies a request whose User-Agent names a known-bad or suspicious bot
  (repo ADR-0029), drawing on the mitchellkrogza bad-bot blocklist and the mthcht
  suspicious-user-agent list (the collision-safe subset). The decision is the pure
  domain rule shouldBlockUserAgent (src/domain/security/user-agent-blocklist.ts). A
  verified SEO or AEO crawler is always allowed, and a missing User-Agent is never
  blocked, so search and answer-engine crawlability are preserved. A User-Agent is
  attacker-controlled, so this stops NAMED agents, not a disguised attacker; that
  residual is owned by the behavioral layer (Vercel Bot Protection / BotID).

  @audience:anonymous @usecase:ua-blocklist @category:happy @severity:high @adr:0029 @owasp:Bot_Management_and_Anti-Automation
  Scenario: A known-bad scraper is blocked at the edge
    Given a request whose user agent is "AhrefsBot/7.0 (+http://ahrefs.com/robot/)"
    Then the request is blocked at the edge

  @audience:user @usecase:ua-blocklist @category:negative @severity:critical @adr:0029 @owasp:Bot_Management_and_Anti-Automation
  Scenario: A real browser is allowed through
    Given a request whose user agent is "Mozilla/5.0 (X11; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0"
    Then the request is allowed through

  @audience:anonymous @usecase:ua-blocklist @category:boundary @severity:critical @adr:0029 @owasp:Bot_Management_and_Anti-Automation
  Scenario: A verified search crawler is allowed so SEO is never broken
    Given a request whose user agent is "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"
    Then the request is allowed through

  @audience:anonymous @usecase:ua-blocklist @category:boundary @severity:critical @adr:0029 @owasp:Bot_Management_and_Anti-Automation
  Scenario: A verified AI crawler is allowed so AEO is never broken
    Given a request whose user agent is "Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)"
    Then the request is allowed through

  @audience:anonymous @usecase:ua-blocklist @category:edge @severity:medium @adr:0029 @owasp:Bot_Management_and_Anti-Automation
  Scenario: A request with no user agent is not blocked
    Given a request with no user agent
    Then the request is allowed through
