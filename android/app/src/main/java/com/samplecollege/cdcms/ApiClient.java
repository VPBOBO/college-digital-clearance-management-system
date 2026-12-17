package com.samplecollege.cdcms;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.CookieManager;
import java.net.CookiePolicy;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.util.Enumeration;
import java.net.URI;
import java.net.ConnectException;
import java.net.MalformedURLException;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.UnknownHostException;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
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

    public static String normalizeUrl(String raw) {
        String s = raw == null ? "" : raw.trim();
        if (s.isEmpty()) return "";
        if (!s.toLowerCase(Locale.US).startsWith("http://") && !s.toLowerCase(Locale.US).startsWith("https://")) {
            s = "http://" + s;
        }
        while (s.endsWith("/")) s = s.substring(0, s.length() - 1);
        try {
            URI u = new URI(s);
            String host = u.getHost();
            if (host != null && u.getPort() == -1 && "http".equalsIgnoreCase(u.getScheme())) {
                boolean isLocal = "localhost".equalsIgnoreCase(host)
                    || host.toLowerCase(Locale.US).endsWith(".local")
                    || host.startsWith("127.") || host.startsWith("10.")
                    || host.startsWith("192.168.") || host.startsWith("172.");
                if (isLocal) s = u.getScheme() + "://" + host + ":3000" + (u.getPath() == null ? "" : u.getPath());
            }
        } catch (Exception ignored) {}
        return s;
    }

    public void setBaseUrl(String raw) {
        this.baseUrl = normalizeUrl(raw);
    }

    public boolean ping(String candidateUrl) {
        String target = normalizeUrl(candidateUrl);
        if (target.isEmpty()) return false;
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(target + "/api/health").openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(1800);
            conn.setReadTimeout(1800);
            int code = conn.getResponseCode();
            return code >= 200 && code < 300;
        } catch (Exception ignored) {
            return false;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private String discoverLanServer() {
        DatagramSocket socket = null;
        try {
            socket = new DatagramSocket();
            socket.setBroadcast(true);
            byte[] probe = "CDCMS_DISCOVER_V1".getBytes(StandardCharsets.UTF_8);

            try {
                Enumeration<NetworkInterface> ifaces = NetworkInterface.getNetworkInterfaces();
                while (ifaces != null && ifaces.hasMoreElements()) {
                    NetworkInterface iface = ifaces.nextElement();
                    if (!iface.isUp() || iface.isLoopback()) continue;
                    for (InterfaceAddress addr : iface.getInterfaceAddresses()) {
                        InetAddress broadcast = addr.getBroadcast();
                        if (broadcast != null) {
                            try {
                                socket.send(new DatagramPacket(probe, probe.length, broadcast, 41234));
                            } catch (Exception ignored) {}
                        }
                    }
                }
            } catch (Exception ignored) {}

            try {
                socket.send(new DatagramPacket(probe, probe.length, InetAddress.getByName("255.255.255.255"), 41234));
            } catch (Exception ignored) {}

            byte[] buf = new byte[512];
            long deadline = System.currentTimeMillis() + 1400;
            while (System.currentTimeMillis() < deadline) {
                socket.setSoTimeout((int) Math.max(100, deadline - System.currentTimeMillis()));
                DatagramPacket reply = new DatagramPacket(buf, buf.length);
                socket.receive(reply);
                String body = new String(reply.getData(), 0, reply.getLength(), StandardCharsets.UTF_8).trim();
                try {
                    JSONObject json = new JSONObject(body);
                    if ("cdcms".equals(json.optString("service"))) {
                        int port = json.optInt("port", 3000);
                        String ip = reply.getAddress() != null ? reply.getAddress().getHostAddress() : "";
                        String candidate = normalizeUrl("http://" + ip + ":" + port);
                        if (!candidate.isEmpty() && ping(candidate)) {
                            return candidate;
                        }
                    }
                } catch (Exception ignored) {}
            }
        } catch (Exception ignored) {
        } finally {
            if (socket != null) socket.close();
        }
        return null;
    }

    public String autoDetectServer(String preferredUrl) {
        String[] candidates = { preferredUrl, "http://localhost:3000", "http://10.0.2.2:3000" };
        for (String c : candidates) {
            String norm = normalizeUrl(c);
            if (!norm.isEmpty() && ping(norm)) {
                this.baseUrl = norm;
                return norm;
            }
        }
        String discovered = discoverLanServer();
        if (discovered != null) {
            this.baseUrl = discovered;
            return discovered;
        }
        return null;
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

    public JSONObject bulkApprove(String basePath, List<String> recordIds) throws Exception {
        JSONArray arr = new JSONArray();
        for (String id : recordIds) {
            try { arr.put(Long.parseLong(id)); }
            catch (NumberFormatException ignored) { arr.put(id); }
        }
        JSONObject body = new JSONObject();
        body.put("recordIds", arr);
        return request("POST", basePath + "/bulk-approve", body);
    }

    private static final Pattern VERIFY_CODE_PATTERN =
        Pattern.compile("\\bCDCMS-(\\d+)-([A-Fa-f0-9]{10})\\b");

    public static String extractVerifyCode(String raw) {
        if (raw == null) return null;
        Matcher m = VERIFY_CODE_PATTERN.matcher(raw.trim());
        if (!m.find()) return null;
        return "CDCMS-" + m.group(1) + "-" + m.group(2).toUpperCase(Locale.US);
    }

    public JSONObject verifyClearanceCode(String rawCode) throws Exception {
        String code = extractVerifyCode(rawCode);
        if (code == null) {
            throw new Exception("QR code is not a valid CDCMS student pass.");
        }
        return request("GET", "/api/verify/" + URLEncoder.encode(code, "UTF-8"), null);
    }

    public JSONObject getAdminOverview() throws Exception {
        JSONObject summary = new JSONObject();
        summary.put("users", request("GET", "/api/admin/users", null).optJSONArray("users"));
        summary.put("clearanceRequests", request("GET", "/api/admin/clearance-requests", null).optJSONArray("clearanceRequests"));
        summary.put("auditEvents", request("GET", "/api/admin/audit-events", null).optJSONArray("auditEvents"));
        return summary;
    }

    public JSONObject request(String method, String path, JSONObject body) throws Exception {
        try {
            return rawRequest(method, path, body);
        } catch (ConnectException e) {
            throw new Exception("Cannot reach the server (" + baseUrl + "). Make sure the CDCMS server is running or tap Change server.");
        } catch (SocketTimeoutException e) {
            throw new Exception("Server timed out (" + baseUrl + "). Check your connection or tap Change server.");
        } catch (UnknownHostException e) {
            throw new Exception("Server address not found (" + baseUrl + "). Tap Change server to check the address.");
        } catch (MalformedURLException e) {
            throw new Exception("Invalid server address. Enter an IP or host like localhost:3000 or 192.168.1.10.");
        }
    }

    private JSONObject rawRequest(String method, String path, JSONObject body) throws Exception {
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
