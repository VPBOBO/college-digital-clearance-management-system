package com.samplecollege.cdcms;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.CookieManager;
import java.net.CookiePolicy;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

/**
 * Shared HTTP/JSON client using an in-memory CookieManager (TD-R01 compliant).
 * Sessions are never persisted to disk and clear automatically on logout or process exit.
 */
public final class ApiClient {
    private final CookieManager cookieManager = new CookieManager(null, CookiePolicy.ACCEPT_ALL);
    private volatile String baseUrl = "http://localhost:3000";

    public void setBaseUrl(String raw) {
        String normalized = raw == null ? "" : raw.trim();
        while (normalized.endsWith("/")) {
            normalized = normalized.substring(0, normalized.length() - 1);
        }
        this.baseUrl = normalized;
    }

    public String getBaseUrl() {
        return baseUrl;
    }

    public void clearSession() {
        cookieManager.getCookieStore().removeAll();
    }

    public JSONObject login(String username, String password) throws Exception {
        clearSession();
        JSONObject payload = new JSONObject();
        payload.put("username", username);
        payload.put("password", password);
        request("POST", "/api/auth/login", payload);
        return request("GET", "/api/me", null).getJSONObject("user");
    }

    public void logout() {
        try {
            request("POST", "/api/auth/logout", new JSONObject());
        } catch (Exception ignored) {
        } finally {
            clearSession();
        }
    }

    public JSONObject getStudentClearances() throws Exception {
        return request("GET", "/api/student/clearance-requests", null);
    }

    public JSONObject getReviewItems(String basePath, String status) throws Exception {
        String encoded = URLEncoder.encode(status == null ? "Pending" : status, "UTF-8");
        return request("GET", basePath + "?status=" + encoded, null);
    }

    public JSONObject submitDecision(String basePath, String recordId, String decision, String remark) throws Exception {
        JSONObject body = new JSONObject();
        body.put("decision", decision);
        if (remark != null && !remark.trim().isEmpty()) {
            body.put("remark", remark.trim());
        }
        return request("POST", basePath + "/" + recordId + "/decision", body);
    }

    public JSONObject getAdminOverview() throws Exception {
        JSONObject summary = new JSONObject();
        summary.put("users", request("GET", "/api/admin/users", null).optJSONArray("users"));
        summary.put("clearanceRequests", request("GET", "/api/admin/clearance-requests", null).optJSONArray("clearanceRequests"));
        summary.put("auditEvents", request("GET", "/api/admin/audit-events", null).optJSONArray("auditEvents"));
        return summary;
    }

    public JSONObject request(String method, String path, JSONObject body) throws Exception {
        if (baseUrl.isEmpty()) {
            throw new Exception("Enter a valid API server URL.");
        }

        URL url = new URL(baseUrl + path);
        URI uri = url.toURI();
        HttpURLConnection connection = (HttpURLConnection) url.openConnection();
        connection.setRequestMethod(method);
        connection.setConnectTimeout(8000);
        connection.setReadTimeout(12000);
        connection.setRequestProperty("Accept", "application/json");

        Map<String, List<String>> cookieHeaders = cookieManager.get(uri, connection.getRequestProperties());
        for (Map.Entry<String, List<String>> header : cookieHeaders.entrySet()) {
            StringBuilder value = new StringBuilder();
            for (String part : header.getValue()) {
                if (value.length() > 0) value.append("; ");
                value.append(part);
            }
            if (value.length() > 0) {
                connection.setRequestProperty(header.getKey(), value.toString());
            }
        }

        if (body != null) {
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            try (OutputStream out = connection.getOutputStream()) {
                out.write(body.toString().getBytes(StandardCharsets.UTF_8));
            }
        }

        int status = connection.getResponseCode();
        cookieManager.put(uri, connection.getHeaderFields());

        InputStream stream = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
        StringBuilder text = new StringBuilder();
        if (stream != null) {
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
                String line;
                while ((line = reader.readLine()) != null) {
                    text.append(line);
                }
            }
        }
        connection.disconnect();

        JSONObject json = text.length() == 0 ? new JSONObject() : new JSONObject(text.toString());
        if (status < 200 || status >= 300) {
            JSONObject error = json.optJSONObject("error");
            throw new Exception(error == null ? "HTTP " + status : error.optString("message", "HTTP " + status));
        }
        return json;
    }

    public static String safeMessage(Exception error) {
        String message = error == null ? null : error.getMessage();
        return (message == null || message.trim().isEmpty())
            ? "Request could not be completed."
            : message;
    }
}
