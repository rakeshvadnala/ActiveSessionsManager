# Security Policy

## Supported versions

Only the latest release receives security fixes.

| Version | Supported |
|---|---|
| 1.0.x (latest), IIQ 9.0 and 8.4 / 8.5 builds | Yes |
| Older | No |

## Reporting a vulnerability

Please do not open a public issue for a security problem.

Report it privately through GitHub: open the repository's **Security** tab and choose **Report a vulnerability**.

Include:

- the plugin version and your IdentityIQ, Tomcat and Java versions
- a description of the issue and its impact
- steps to reproduce, or a proof of concept
- any suggested fix

You can expect an initial reply within 7 days. Once the issue is confirmed, a fix is prepared and released, and you will be credited in the release notes unless you prefer otherwise. Please allow time for a fix before disclosing the issue publicly.

## Scope

This plugin can force users to sign out, so reports about rights checks (`ViewActiveSessions`, `TerminateActiveSessions`), CSRF handling and the REST endpoints under `/plugin/rest/activeSessions` are especially welcome.

Issues in SailPoint IdentityIQ itself should go to SailPoint, not here.
