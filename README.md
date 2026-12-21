# Active Sessions Manager

A SailPoint IdentityIQ plugin that shows **who is signed in right now** and lets an administrator **force selected users to sign out** — one at a time or in bulk — after an explicit confirmation.

| Overview | Bulk selection |
|---|---|
| ![Overview](docs/screenshots/sessions-overview.jpg) | ![Bulk selection](docs/screenshots/bulk-selection.jpg) |

![Confirmation dialog](docs/screenshots/confirm-dialog.jpg)

## Features

- **Live dashboard** – users logged in, active sessions, and visitors still on the login page.
- **Session details** – user, sign-in time, last activity, idle timeout, and a **You** badge on your own session.
- **Force sign-out** – per-row button, or tick several rows (or "select all") and use *Sign out selected*.
- **Admin confirmation** – a dialog lists exactly who will be signed out before anything happens.
- **Safe by design**
  - Your own session can never be terminated.
  - Sessions are referenced by a hash; the real session ID never reaches the browser.
  - Every sign-out is written to the IdentityIQ audit log (`forceSignOut`) and the application log.
- **Granular access** – separate rights for *viewing* and for *terminating*, bundled in two capabilities.
- **Auto-refresh** every 30 seconds (paused while the confirmation dialog is open).

## Requirements

| | |
|---|---|
| IdentityIQ | 9.0 (`jakarta.*`) or 8.4 / 8.5 (`javax.*`) |
| Application server | Apache Tomcat 11 for IIQ 9.0; Tomcat 9 for IIQ 8.4 / 8.5 |
| Java | 17 or 21 for IIQ 9.0; 11 or 17 for IIQ 8.4 / 8.5 |
| Build | Apache Ant 1.10+ and a JDK |

> IIQ 9.0 and IIQ 8.4 / 8.5 use different servlet namespaces, so each has its own zip: `ActiveSessionsManager.<version>.zip` (9.0) and `ActiveSessionsManager.<version>-iiq8.zip` (8.4 / 8.5). Install the one that matches your IdentityIQ.
> The 8.4 / 8.5 zip is compiled against IIQ 8.5 libraries. The reflection chain it uses was checked against Tomcat 9.0.67 (`ApplicationContextFacade` → `ApplicationContext` → `StandardContext`, `Manager.findSessions()`, `Session.getSession()`), but the plugin has not been run on a live IIQ 8.5 server yet.

## Install

1. Build the zip (see below) or take `releases/ActiveSessionsManager.1.0.3.zip`.
2. In IdentityIQ: **gear icon → Plugins → New**, upload the zip.
3. Grant access (see [Rights and capabilities](#rights-and-capabilities)). System Administrators have access automatically.
4. Open `https://<host>/identityiq/plugins/pluginPage.jsf?pn=ActiveSessionsManager`, or use the 👥 icon that appears in the header bar.

No restart is needed. To upgrade, increase `version` in `manifest.xml` and `build.properties`, rebuild, and upload; IIQ will not replace a plugin with the same version.

## Rights and capabilities

| Right | Allows |
|---|---|
| `ViewActiveSessions` | Open the page and see signed-in users |
| `TerminateActiveSessions` | Force users to sign out (single or bulk) |

| Capability | Rights included | Use for |
|---|---|---|
| `ActiveSessionsUser` | `ViewActiveSessions` | Help desk / auditors – view only |
| `ActiveSessionsAdmin` | `ViewActiveSessions`, `TerminateActiveSessions` | Administrators |

Users with only `ViewActiveSessions` see the list with a "View only" label; the sign-out controls are hidden **and** the REST endpoint rejects them server-side.

The rights and capabilities are imported on install from `import/install/ActiveSessionsRights.xml`.

## Build (Ant project)

```
ant clean package                  # IdentityIQ 9.0
ant -Diiq.line=8 clean package     # IdentityIQ 8.4 / 8.5
```

For `-Diiq.line=8`, point `iiq.home` at an 8.x webapp and `tomcat.lib` at a folder holding a `javax` `servlet-api.jar` (Tomcat 9 or `javax.servlet-api` 4.0). The build rewrites `jakarta.*` imports to `javax.*`, sets `minSystemVersion` to 8.4 and adds `-iiq8` to the zip name.

Output: `build/ActiveSessionsManager/dist/ActiveSessionsManager.<version>.zip`

| Target | What it does |
|---|---|
| `ant clean` | Removes `build/` |
| `ant compile` | Compiles `src/` against your IdentityIQ install |
| `ant jar` | Packages the classes into the plugin jar |
| `ant package` | Builds the installable plugin zip (default target) |

Set your paths in `build.properties`, or – better – copy `user.build.properties.example` to `user.build.properties` (gitignored) and edit it:

| Property | Meaning |
|---|---|
| `iiq.home` | Exploded IdentityIQ webapp (needs `WEB-INF/classes` and `WEB-INF/lib`) |
| `tomcat.lib` | Tomcat `lib` folder; only `servlet-api.jar` is used, at compile time, and it is **not** packaged |
| `pluginName`, `version` | Must match `manifest.xml` |

## Project layout

```
ActiveSessionsManager/
├─ build.xml                    Ant build
├─ build.properties             default paths and version
├─ manifest.xml                 plugin definition (full page, REST resource, rights, header snippet)
├─ import/install/              rights and capabilities imported on install
├─ src/com/sailpoint/plugin/sessions/rest/SessionsResource.java
├─ ui/
│  ├─ page.xhtml                full page
│  ├─ js/asm.js                 UI logic
│  ├─ js/snippets/headerInject.js   header icon
│  └─ css/asm.css
├─ docs/                        guide and screenshots
└─ releases/                    built plugin zip(s)
```

## REST API

Base: `/identityiq/plugin/rest/activeSessions`. POST requests need the IIQ CSRF header (`X-XSRF-TOKEN`); the page adds it automatically.

| Method | Path | Right | Purpose |
|---|---|---|---|
| GET | `/sessions` | `ViewActiveSessions` | Signed-in sessions, anonymous count, `canTerminate` flag |
| POST | `/terminate` | `TerminateActiveSessions` | Body `{"refs":["<ref>", …]}` – ends the sessions, returns `{"ended":n,"skipped":n}` |

`GET /sessions?debug=1` additionally lists each session's attribute names – useful if a future IIQ release stores the user under a different attribute.

## How it works

IdentityIQ keeps no usable list of HTTP sessions, so the plugin reads them from **Tomcat's session manager** (servlet context → `StandardContext` → `Manager.findSessions()`) by reflection, and takes the signed-in user from the `principal` session attribute. Terminating a session calls `HttpSession.invalidate()`. See [docs/ActiveSessionsManager-Guide.md](docs/ActiveSessionsManager-Guide.md) for details.

## Known limits

- **Tomcat only, single node.** On a cluster, run the page on each node; each shows its own sessions.
- **Relies on Tomcat internals** (private field names). Verified on Tomcat 11.0 with IIQ 9.0. The IIQ 8.4 / 8.5 build compiles against IIQ 8.5 and Tomcat 9.0.67 but has not been run on a live server; re-check after major Tomcat upgrades.
- **No IP address or browser column** – IdentityIQ does not store those in the session.
- A signed-out user is redirected to the login page on their *next* click, not instantly.

## Version history

| Version | Changes |
|---|---|
| 1.0.3 | Granular rights (`ViewActiveSessions`, `TerminateActiveSessions`) and capabilities (`ActiveSessionsUser`, `ActiveSessionsAdmin`) |
| 1.0.2 | Fixed invisible *Sign out* button in the confirmation dialog |
| 1.0.1 | Row *Sign out* buttons made solid red |
| 1.0.0 | Initial release |

## License

Released under the [MIT License](LICENSE).
