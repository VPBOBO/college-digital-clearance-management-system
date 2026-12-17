package com.samplecollege.cdcms;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.CookieManager;
import java.net.CookiePolicy;
import android.os.Build;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.Socket;
import java.util.ArrayList;
import java.util.Enumeration;
import java.util.LinkedHashSet;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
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
        return ping(candidateUrl, 1800);
    }

    private boolean ping(String candidateUrl, int timeoutMs) {
        String target = normalizeUrl(candidateUrl);
        if (target.isEmpty()) return false;
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(target + "/api/health").openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(timeoutMs);
            conn.setReadTimeout(timeoutMs);
            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) return false;
            try (BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = br.readLine()) != null && sb.length() < 512) {
                    sb.append(line);
                }
                return sb.toString().contains("cdcms-api");
            }
        } catch (Exception ignored) {
            return false;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static boolean isPrivateIpv4(String ip) {
        if (ip == null) return false;
        if (ip.startsWith("192.168.") || ip.startsWith("10.")) return true;
        if (ip.startsWith("172.")) {
            String[] parts = ip.split("\\.");
            if (parts.length == 4) {
                try {
                    int second = Integer.parseInt(parts[1]);
                    return second >= 16 && second <= 31;
                } catch (NumberFormatException ignored) {}
            }
        }
        return false;
    }

    private static boolean isProbablyEmulator() {
        String fp = Build.FINGERPRINT != null ? Build.FINGERPRINT : "";
        String model = Build.MODEL != null ? Build.MODEL : "";
        String product = Build.PRODUCT != null ? Build.PRODUCT : "";
        return fp.startsWith("generic") || fp.startsWith("unknown")
            || model.contains("google_sdk") || model.contains("Emulator")
            || model.contains("Android SDK built for x86")
            || product.contains("sdk") || product.contains("emulator");
    }

    private List<InterfaceAddress> getLocalLanInterfaces() {
        List<InterfaceAddress> wifiFirst = new ArrayList<>();
        List<InterfaceAddress> others = new ArrayList<>();
        try {
            Enumeration<NetworkInterface> ifaces = NetworkInterface.getNetworkInterfaces();
            while (ifaces != null && ifaces.hasMoreElements()) {
                NetworkInterface iface = ifaces.nextElement();
                if (!iface.isUp() || iface.isLoopback()) continue;
                String name = iface.getName() != null ? iface.getName().toLowerCase(Locale.US) : "";
                for (InterfaceAddress addr : iface.getInterfaceAddresses()) {
                    InetAddress ip = addr.getAddress();
                    if (ip instanceof Inet4Address && isPrivateIpv4(ip.getHostAddress())) {
                        if (name.startsWith("wlan") || name.startsWith("wifi") || name.startsWith("ap")) {
                            wifiFirst.add(addr);
                        } else {
                            others.add(addr);
                        }
                    }
                }
            }
        } catch (Exception ignored) {}
        wifiFirst.addAll(others);
        return wifiFirst;
    }

    private String discoverLanServer(List<InterfaceAddress> lanAddrs) {
        byte[] probe = "CDCMS_DISCOVER_V1".getBytes(StandardCharsets.UTF_8);
        List<InterfaceAddress> targets = new ArrayList<>(lanAddrs);
        if (targets.isEmpty()) targets.add(null);

        for (InterfaceAddress local : targets) {
            DatagramSocket socket = null;
            try {
                socket = (local != null)
                    ? new DatagramSocket(new InetSocketAddress(local.getAddress(), 0))
                    : new DatagramSocket();
                socket.setBroadcast(true);

                for (int attempt = 0; attempt < 2; attempt++) {
                    if (local != null && local.getBroadcast() != null) {
                        try {
                            socket.send(new DatagramPacket(probe, probe.length, local.getBroadcast(), 41234));
                        } catch (Exception ignored) {}
                    }
                    try {
                        socket.send(new DatagramPacket(probe, probe.length, InetAddress.getByName("255.255.255.255"), 41234));
                    } catch (Exception ignored) {}

                    byte[] buf = new byte[512];
                    long deadline = System.currentTimeMillis() + 500;
                    while (System.currentTimeMillis() < deadline) {
                        try {
                            socket.setSoTimeout((int) Math.max(80, deadline - System.currentTimeMillis()));
                            DatagramPacket reply = new DatagramPacket(buf, buf.length);
                            socket.receive(reply);
                            String body = new String(reply.getData(), 0, reply.getLength(), StandardCharsets.UTF_8).trim();
                            JSONObject json = new JSONObject(body);
                            if ("cdcms".equals(json.optString("service"))) {
                                int port = json.optInt("port", 3000);
                                String ip = reply.getAddress() != null ? reply.getAddress().getHostAddress() : "";
                                String candidate = normalizeUrl("http://" + ip + ":" + port);
                                if (!candidate.isEmpty() && ping(candidate, 1000)) {
                                    return candidate;
                                }
                            }
                        } catch (SocketTimeoutException ignored) {
                            break;
                        } catch (Exception ignored) {}
                    }
                }
            } catch (Exception ignored) {
            } finally {
                if (socket != null) socket.close();
            }
        }
        return null;
    }

    private String scanLanSubnetForServer(List<InterfaceAddress> lanAddrs) {
        if (lanAddrs.isEmpty()) return null;
        String ownIp = lanAddrs.get(0).getAddress().getHostAddress();
        if (ownIp == null) return null;
        int lastDot = ownIp.lastIndexOf('.');
        if (lastDot <= 0) return null;
        String prefix = ownIp.substring(0, lastDot + 1);
        int ownOctet = -1;
        try { ownOctet = Integer.parseInt(ownIp.substring(lastDot + 1)); } catch (Exception ignored) {}

        ExecutorService pool = Executors.newFixedThreadPool(32);
        AtomicReference<String> found = new AtomicReference<>(null);
        CountDownLatch done = new CountDownLatch(1);
        int totalTasks = (ownOctet >= 1 && ownOctet <= 254) ? 253 : 254;
        AtomicInteger remaining = new AtomicInteger(totalTasks);

        for (int i = 1; i <= 254; i++) {
            if (i == ownOctet) continue;
            final String ip = prefix + i;
            pool.execute(() -> {
                try {
                    if (found.get() != null) return;
                    try (Socket s = new Socket()) {
                        s.connect(new InetSocketAddress(ip, 3000), 260);
                    } catch (Exception ignored) {
                        return;
                    }
                    if (found.get() != null) return;
                    String candidate = "http://" + ip + ":3000";
                    if (ping(candidate, 900) && found.compareAndSet(null, candidate)) {
                        done.countDown();
                    }
                } finally {
                    if (remaining.decrementAndGet() == 0) {
                        done.countDown();
                    }
                }
            });
        }

        try {
            done.await(3200, TimeUnit.MILLISECONDS);
        } catch (InterruptedException ignored) {
            Thread.currentThread().interrupt();
        } finally {
            pool.shutdownNow();
            try { pool.awaitTermination(200, TimeUnit.MILLISECONDS); } catch (InterruptedException ignored) {}
        }
        return found.get();
    }

    public String autoDetectServer(String preferredUrl) {
        LinkedHashSet<String> candidates = new LinkedHashSet<>();
        String pref = normalizeUrl(preferredUrl);
        if (!pref.isEmpty()) candidates.add(pref);
        candidates.add("http://localhost:3000");
        if (isProbablyEmulator()) {
            candidates.add("http://10.0.2.2:3000");
        }
        for (String norm : candidates) {
            int timeout = (norm.contains("localhost") || norm.contains("127.0.0.1")) ? 450 : 1200;
            if (ping(norm, timeout)) {
                this.baseUrl = norm;
                return norm;
            }
        }
        List<InterfaceAddress> lanAddrs = getLocalLanInterfaces();
        String discovered = discoverLanServer(lanAddrs);
        if (discovered != null) {
            this.baseUrl = discovered;
            return discovered;
        }
        String scanned = scanLanSubnetForServer(lanAddrs);
        if (scanned != null) {
            this.baseUrl = scanned;
            return scanned;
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
