# Active Sessions Manager – Administrator and Technical Guide

Version 1.0.3 · IdentityIQ 9.0 · Tomcat 11

## 1. Purpose

Administrators sometimes need to know who is signed in to IdentityIQ and to end a session immediately – for example before maintenance, after a role change, when an account is compromised, or to free a stuck user. Out of the box IdentityIQ has no screen for this. This plugin adds one.

## 2. Using the dashboard

Open the page from the 👥 icon in the header bar, or at
`/identityiq/plugins/pluginPage.jsf?pn=ActiveSessionsManager`.

![Overview](screenshots/sessions-overview.jpg)

**Summary cards**

| Card | Meaning |
|---|---|
| Users logged in | Distinct users with at least one session |
| Active sessions | All signed-in sessions (one user can have several: different browsers or devices) |
| Not signed in (login page) | Sessions that exist but have no user – visitors on the login page |

**Table columns**

| Column | Meaning |
|---|---|
| User | IdentityIQ name of the signed-in identity. *You* marks your own session |
| Signed in | When the session was created |
| Last activity | Time since the session's last request |
| Timeout | Idle time after which Tomcat expires the session on its own |

### Signing users out

1. **One user:** click **Sign out** on the row.
2. **Several users:** tick the rows (or the header checkbox to select all) and click **Sign out selected (N)**.

![Bulk selection](screenshots/bulk-selection.jpg)

3. A confirmation dialog lists every user that will be signed out. Click **Sign out** to proceed or **Cancel** to abort.

![Confirmation](screenshots/confirm-dialog.jpg)

4. A banner reports how many sessions were ended and how many were skipped.

Notes:

- Your own session has no checkbox and no button; it can never be terminated from the page.
- The affected user is not interrupted mid-request. They are sent to the login page on their next click and lose unsaved work.
- The page refreshes every 30 seconds. Refresh pauses while the dialog is open, and ticked rows that disappear are dropped from the selection.

## 3. Access control

| Right | Allows |
|---|---|
| `ViewActiveSessions` | Open the page, see sessions |
| `TerminateActiveSessions` | End sessions |

| Capability | Rights | Typical holder |
|---|---|---|
| `ActiveSessionsUser` | `ViewActiveSessions` | Help desk, auditors |
| `ActiveSessionsAdmin` | both | IdentityIQ administrators |

Assign a capability under **Setup → Identities → (identity) → Capabilities**, or to a workgroup. System Administrators are always allowed.

Enforcement happens in two places:

1. The plugin manifest and header snippet require `ViewActiveSessions`.
2. The REST resource enforces `@RequiredRight` per endpoint – `/terminate` requires `TerminateActiveSessions`, so a view-only user cannot call it even by hand.

The page also hides the sign-out controls from view-only users (`canTerminate` flag from the server).

> Upgrading from 1.0.0–1.0.2: the old `ManageActiveSessions` right remains in the database unused and can be deleted under Setup → Rights. `ActiveSessionsAdmin` is redefined in place, so existing holders keep full access.

## 4. Audit trail

Every terminated session produces:

- an IdentityIQ **AuditEvent** – source = the administrator, action = `forceSignOut`, target = the affected user. Find these in Intelligence → Advanced Analytics → Audit (filter by action).
- a `WARN` line in the application log: `Session of '<user>' terminated by '<admin>'`.

Auditing is best-effort: if the audit write fails, a warning is logged and the sign-out still completes.

## 5. Architecture

```
Browser (asm.js)
   │  GET  /plugin/rest/activeSessions/sessions
   │  POST /plugin/rest/activeSessions/terminate   {refs:[…]}
   ▼
SessionsResource (JAX-RS, BasePluginResource)
   │  reflection: ServletContext → ApplicationContext → StandardContext → Manager
   ▼
Tomcat session manager  →  HttpSession objects  →  invalidate()
```

**Why reflection?** A web application cannot see Tomcat's `org.apache.catalina` classes, and IdentityIQ's own session listener (`sailpoint.web.util.HttpSessionListener`) is not registered in `web.xml`, so IIQ keeps no session registry. The plugin therefore walks private fields of the servlet context to reach the manager. The chain used is:

| Step | Class | Member |
|---|---|---|
| 1 | `ApplicationContextFacade` | field `context` |
| 2 | `ApplicationContext` | field `context` |
| 3 | `StandardContext` | `getManager()` |
| 4 | `Manager` | `findSessions()` |
| 5 | `StandardSession` | `getSession()` → `HttpSession` |

All were checked against the Tomcat 11.0 class files. Re-check after major Tomcat upgrades.

**User identification.** IdentityIQ stores the signed-in identity name in the `principal` session attribute. A session without it is counted as "not signed in".

**Session references.** The browser never sees session IDs. Each session is referenced by the first 12 bytes of its SHA-256, and `/terminate` matches those hashes server-side. A leaked reference cannot be used to hijack a session.

**CSRF.** IdentityIQ validates a token on plugin REST calls. The UI sends it as `X-XSRF-TOKEN` from `PluginHelper.getCsrfToken()`.

**Jakarta.** The code uses `jakarta.servlet` and `jakarta.ws.rs`. `servlet-api.jar` is on the compile classpath only (from `tomcat.lib`) and is not packaged – Tomcat provides it, and a second copy would cause class-loading conflicts.

## 6. Build and deploy

See the README for properties and targets. In short:

```
ant clean package
```

then upload `build/ActiveSessionsManager/dist/ActiveSessionsManager.<version>.zip` under **gear icon → Plugins → New**.

To change the version: edit both `manifest.xml` (`version="…"`) and `build.properties` (`version=…`).

## 7. Testing checklist

1. Install the plugin; open the page as an administrator. You should appear with a **You** badge.
2. Open a private window and log in as a second user. After the next refresh (or **Refresh**) the second session should appear.
3. Click **Sign out** on it, then **Cancel** – nothing should change.
4. Click **Sign out** and confirm. In the private window, click anything; the login page appears.
5. Check the audit log for a `forceSignOut` event.
6. Log in as a user holding only `ActiveSessionsUser`; they should see the list but no sign-out controls. Calling `POST /terminate` as that user should return 403.
7. Tick two sessions and use **Sign out selected**; the banner should read "2 sessions signed out".

## 8. Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| "Could not load sessions: HTTP 302 / not valid JSON" | CSRF token rejected or session expired. Hard-refresh the page (Ctrl+F5) and log in again |
| Page shows no users although people are logged in | The user attribute differs. Call `/sessions?debug=1` and check the attribute names; the key is set in `userOf()` in `SessionsResource.java` |
| `NoSuchFieldException: context on …` in the log | Tomcat internals changed. Update the reflection chain in `liveSessions()` |
| Header icon missing | Your user lacks `ViewActiveSessions`, or the browser cached the old snippet – hard-refresh |
| Plugin upload rejected | Same version already installed – bump `version` in `manifest.xml` and `build.properties` |
| Other plugins' REST calls 404 after installing | Another installed plugin still contains `javax.ws.rs` classes and breaks the shared REST servlet; rebuild it for Jakarta |
| Build error: `package jakarta.servlet.http does not exist` | `tomcat.lib` does not point to Tomcat's `lib` folder |

## 9. Limitations and ideas

- Tomcat only; single node (each node shows only its own sessions).
- No IP address, browser, or accessed-page columns – IdentityIQ does not store them in the session.
- No per-user "sign out everywhere" shortcut; tick that user's rows instead.
- Possible extensions: search and filter, a sign-out reason recorded in the audit event, an optional notification to the affected user.
