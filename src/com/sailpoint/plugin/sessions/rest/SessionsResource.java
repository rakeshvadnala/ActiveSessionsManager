package com.sailpoint.plugin.sessions.rest;

import java.lang.reflect.Field;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import jakarta.servlet.http.HttpSession;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.MediaType;

import org.apache.commons.logging.Log;
import org.apache.commons.logging.LogFactory;

import sailpoint.authorization.RightAuthorizer;
import sailpoint.object.AuditEvent;
import sailpoint.rest.plugin.BasePluginResource;
import sailpoint.rest.plugin.RequiredRight;
import sailpoint.tools.GeneralException;

/**
 * Lists and terminates IdentityIQ HTTP sessions.
 *
 * IIQ keeps no usable session registry, so this reaches into Tomcat's session
 * manager by reflection (ServletContext -> StandardContext -> Manager).
 * shortcut: Tomcat-only and single node; on a cluster each node must be managed
 * separately. Sessions are referenced by a hash, never by the raw session id.
 */
@Path("activeSessions")
public class SessionsResource extends BasePluginResource {

    private static final Log log = LogFactory.getLog(SessionsResource.class);
    private static final String VIEW_RIGHT = "ViewActiveSessions";
    private static final String TERMINATE_RIGHT = "TerminateActiveSessions";

    @Override
    public String getPluginName() {
        return "ActiveSessionsManager";
    }

    @GET
    @Path("sessions")
    @Produces(MediaType.APPLICATION_JSON)
    @RequiredRight(VIEW_RIGHT)
    public Map<String, Object> sessions(@QueryParam("debug") String debug) throws Exception {
        String mine = getSession().getId();
        List<Map<String, Object>> users = new ArrayList<Map<String, Object>>();
        int anonymous = 0;
        long now = System.currentTimeMillis();

        for (HttpSession s : liveSessions()) {
            try {
                String user = userOf(s);
                if (user == null) {
                    anonymous++;
                    continue;
                }
                Map<String, Object> r = new LinkedHashMap<String, Object>();
                r.put("ref", ref(s.getId()));
                r.put("user", user);
                r.put("created", s.getCreationTime());
                r.put("lastAccess", s.getLastAccessedTime());
                r.put("idleSeconds", (now - s.getLastAccessedTime()) / 1000);
                r.put("timeoutSeconds", s.getMaxInactiveInterval());
                r.put("current", s.getId().equals(mine));
                if (debug != null) {
                    r.put("attributes", Collections.list((Enumeration<String>) s.getAttributeNames()));
                }
                users.add(r);
            } catch (IllegalStateException gone) {
                // session was invalidated while we iterated
            }
        }

        Map<String, Object> out = new HashMap<String, Object>();
        out.put("sessions", users);
        out.put("anonymous", anonymous);
        out.put("canTerminate", RightAuthorizer.isAuthorized(this, TERMINATE_RIGHT));
        out.put("now", now);
        return out;
    }

    /** Body: {"refs":["..."]}. Your own session is never terminated. */
    @POST
    @Path("terminate")
    @Consumes(MediaType.APPLICATION_JSON)
    @Produces(MediaType.APPLICATION_JSON)
    @RequiredRight(TERMINATE_RIGHT)
    public Map<String, Object> terminate(Map<String, Object> body) throws Exception {
        Object r = body == null ? null : body.get("refs");
        if (!(r instanceof List)) {
            throw new GeneralException("refs is required");
        }
        List<?> refs = (List<?>) r;
        String mine = getSession().getId();
        String admin = getLoggedInUserName();
        int ended = 0, skipped = 0;

        for (HttpSession s : liveSessions()) {
            try {
                if (!refs.contains(ref(s.getId()))) {
                    continue;
                }
                String user = userOf(s);
                if (user == null || s.getId().equals(mine)) {
                    skipped++;
                    continue;
                }
                s.invalidate();
                ended++;
                audit(admin, user);
            } catch (IllegalStateException gone) {
                // already gone
            }
        }

        Map<String, Object> out = new HashMap<String, Object>();
        out.put("ended", ended);
        out.put("skipped", skipped);
        return out;
    }

    /* ---------------------------------------------------------------- */

    private void audit(String admin, String target) {
        log.warn("Session of '" + target + "' terminated by '" + admin + "'");
        try {
            AuditEvent e = new AuditEvent(admin, "forceSignOut", target);
            getContext().saveObject(e);
            getContext().commitTransaction();
        } catch (Exception ex) {
            log.warn("Could not write audit event", ex);
        }
    }

    /** IIQ stores the logged-in identity name in the "principal" session attribute. */
    private String userOf(HttpSession s) {
        Object p = s.getAttribute("principal");
        return p == null ? null : p.toString();
    }

    private static String ref(String sessionId) throws Exception {
        byte[] d = MessageDigest.getInstance("SHA-256").digest(sessionId.getBytes("UTF-8"));
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < 12; i++) {
            sb.append(String.format("%02x", d[i]));
        }
        return sb.toString();
    }

    /** Tomcat's StandardManager, found by reflection because webapps cannot see catalina classes. */
    private List<HttpSession> liveSessions() throws Exception {
        Object ctx = request.getServletContext();
        Object appCtx = field(ctx, "context");
        Object stdCtx = field(appCtx, "context");
        Object mgr = stdCtx.getClass().getMethod("getManager").invoke(stdCtx);
        Object[] all = (Object[]) mgr.getClass().getMethod("findSessions").invoke(mgr);

        List<HttpSession> out = new ArrayList<HttpSession>();
        for (Object catalinaSession : all) {
            out.add((HttpSession) catalinaSession.getClass().getMethod("getSession").invoke(catalinaSession));
        }
        return out;
    }

    private static Object field(Object o, String name) throws Exception {
        for (Class<?> c = o.getClass(); c != null; c = c.getSuperclass()) {
            try {
                Field f = c.getDeclaredField(name);
                f.setAccessible(true);
                return f.get(o);
            } catch (NoSuchFieldException next) {
                // keep walking up
            }
        }
        throw new NoSuchFieldException(name + " on " + o.getClass().getName());
    }
}
