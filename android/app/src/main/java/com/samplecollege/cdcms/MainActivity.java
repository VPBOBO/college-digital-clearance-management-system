package com.samplecollege.cdcms;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import com.google.zxing.integration.android.IntentIntegrator;
import com.google.zxing.integration.android.IntentResult;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.widget.Button;
import android.widget.EditText;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Multi-role CDCMS Android client.
 * Routes signed-in users by backend-authoritative roles:
 * Student, Administrative Office Personnel, Instructor / Faculty Member, and System Administrator.
 */
public class MainActivity extends Activity {
    private static final String ROLE_STUDENT = "Student";
    private static final String ROLE_OFFICE = "Administrative Office Personnel";
    private static final String ROLE_INSTRUCTOR = "Instructor / Faculty Member";
    private static final String ROLE_ADMIN = "System Administrator";

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final ApiClient api = new ApiClient();

    private EditText apiBaseInput;
    private EditText usernameInput;
    private EditText passwordInput;
    private Button signInBtn;
    private TextView statusBanner;
    private LinearLayout workspaceBody;

    private JSONObject currentUser;
    private List<String> availableRoles = new ArrayList<>();
    private String activeRole;
    private String staffFilter = "Pending";
    private JSONObject scannedStudent;
    private static final String PREFS = "cdcms_prefs";
    private static final String KEY_SERVER = "server_url";
    private TextView serverStatusView;
    private String lastUsername = "";
    private int sessionGeneration = 0;
    private boolean isSigningIn = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        String saved = getSharedPreferences(PREFS, MODE_PRIVATE).getString(KEY_SERVER, "");
        if (!saved.isEmpty()) api.setBaseUrl(saved);
        showLogin(null);
    }

    @Override
    protected void onDestroy() {
        sessionGeneration++;
        executor.shutdownNow();
        super.onDestroy();
    }

    private void showLogin(String initialNotice) {
        sessionGeneration++;
        isSigningIn = false;
        scannedStudent = null;

        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(UiKit.BG_PAGE);
        scroll.setFillViewport(true);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(UiKit.dp(this, 20), UiKit.dp(this, 28), UiKit.dp(this, 20), UiKit.dp(this, 28));
        scroll.addView(root);
        setContentView(scroll);

        root.addView(UiKit.badge(this, "CDCMS MOBILE · ALL ROLES", UiKit.PRIMARY, UiKit.PRIMARY_SOFT), UiKit.wrapSpaced(this, 0, 0, 0, 10));
        root.addView(UiKit.text(this, "Digital Clearance", 28, true, UiKit.TEXT_DARK));
        root.addView(
            UiKit.text(this, "Sign in as a Student, Office Reviewer, Instructor, or Administrator.", 14, false, UiKit.TEXT_MUTED),
            UiKit.spaced(this, 0, 6, 0, 18)
        );

        LinearLayout card = UiKit.card(this);

        card.addView(UiKit.text(this, "Username", 12, true, UiKit.TEXT_DARK));
        usernameInput = UiKit.input(this, "e.g. student1, librarian, instructor1", false);
        usernameInput.setImeOptions(EditorInfo.IME_ACTION_NEXT);
        usernameInput.setText(lastUsername);
        card.addView(usernameInput, UiKit.spaced(this, 0, 6, 0, 14));

        card.addView(UiKit.text(this, "Password", 12, true, UiKit.TEXT_DARK));
        passwordInput = UiKit.input(this, "Enter password", true);
        passwordInput.setImeOptions(EditorInfo.IME_ACTION_DONE);
        passwordInput.setOnEditorActionListener((v, actionId, event) -> {
            boolean isSubmit = actionId == EditorInfo.IME_ACTION_DONE
                || actionId == EditorInfo.IME_ACTION_GO
                || (event != null && event.getKeyCode() == KeyEvent.KEYCODE_ENTER && event.getAction() == KeyEvent.ACTION_DOWN);
            if (isSubmit) {
                handleSignIn();
                return true;
            }
            return false;
        });
        card.addView(passwordInput, UiKit.spaced(this, 0, 6, 0, 18));

        signInBtn = UiKit.button(this, "Sign in", UiKit.PRIMARY, 0xFFFFFFFF);
        signInBtn.setOnClickListener(v -> handleSignIn());
        card.addView(signInBtn);

        statusBanner = UiKit.text(
            this,
            initialNotice == null ? "Sessions stay in memory only and clear when you close the app." : initialNotice,
            12,
            false,
            UiKit.TEXT_MUTED
        );
        card.addView(statusBanner, UiKit.spaced(this, 0, 12, 0, 0));
        card.addView(UiKit.divider(this), UiKit.spaced(this, 0, 14, 0, 12));

        // Compact server connection bar (advanced URL hidden unless tapped)
        LinearLayout connRow = new LinearLayout(this);
        connRow.setOrientation(LinearLayout.HORIZONTAL);
        connRow.setGravity(Gravity.CENTER_VERTICAL);
        serverStatusView = UiKit.text(this, "Checking campus server…", 12, true, UiKit.TEXT_MUTED);
        Button toggleServerBtn = UiKit.chip(this, "Change server", false);
        connRow.addView(serverStatusView, UiKit.weightSpaced(this, 0, 0, 8, 0, 1f));
        connRow.addView(toggleServerBtn);
        card.addView(connRow);

        LinearLayout serverPanel = UiKit.callout(this, UiKit.BG_SUBTLE, UiKit.BORDER);
        serverPanel.setVisibility(View.GONE);
        serverPanel.addView(UiKit.text(this, "Server address (no need to type http://)", 12, true, UiKit.TEXT_DARK));
        apiBaseInput = UiKit.input(this, "localhost:3000 or 192.168.1.10", false);
        apiBaseInput.setText(api.getBaseUrl());
        serverPanel.addView(apiBaseInput, UiKit.spaced(this, 0, 6, 0, 8));

        HorizontalScrollView presetScroll = new HorizontalScrollView(this);
        presetScroll.setHorizontalScrollBarEnabled(false);
        LinearLayout presets = new LinearLayout(this);
        presets.setOrientation(LinearLayout.HORIZONTAL);
        Button autoBtn = UiKit.chip(this, "Auto-Detect", true);
        Button usbPreset = UiKit.chip(this, "Local / USB", false);
        Button emuPreset = UiKit.chip(this, "Emulator", false);
        Button testBtn = UiKit.chip(this, "Test", false);
        presets.addView(autoBtn, UiKit.wrapSpaced(this, 0, 0, 6, 0));
        presets.addView(usbPreset, UiKit.wrapSpaced(this, 0, 0, 6, 0));
        presets.addView(emuPreset, UiKit.wrapSpaced(this, 0, 0, 6, 0));
        presets.addView(testBtn, UiKit.wrapSpaced(this, 0, 0, 0, 0));
        presetScroll.addView(presets);
        serverPanel.addView(presetScroll);
        card.addView(serverPanel, UiKit.spaced(this, 0, 10, 0, 0));

        toggleServerBtn.setOnClickListener(v -> {
            boolean open = serverPanel.getVisibility() == View.VISIBLE;
            serverPanel.setVisibility(open ? View.GONE : View.VISIBLE);
            toggleServerBtn.setText(open ? "Change server" : "Hide");
        });
        usbPreset.setOnClickListener(v -> { apiBaseInput.setText("http://localhost:3000"); probeServer("http://localhost:3000", false); });
        emuPreset.setOnClickListener(v -> { apiBaseInput.setText("http://10.0.2.2:3000"); probeServer("http://10.0.2.2:3000", false); });
        autoBtn.setOnClickListener(v -> probeServer(apiBaseInput.getText().toString(), true));
        testBtn.setOnClickListener(v -> probeServer(apiBaseInput.getText().toString(), false));

        root.addView(card);
        probeServer(api.getBaseUrl(), true);
    }

    private void probeServer(String preferred, boolean allowFallback) {
        final int gen = sessionGeneration;
        if (serverStatusView != null) {
            serverStatusView.setText("Connecting to server…");
            serverStatusView.setTextColor(UiKit.TEXT_MUTED);
        }
        executor.execute(() -> {
            String found = allowFallback ? api.autoDetectServer(preferred)
                : (api.ping(preferred) ? ApiClient.normalizeUrl(preferred) : null);
            runOnUiThread(() -> {
                if (isFinishing() || isDestroyed() || gen != sessionGeneration || serverStatusView == null) return;
                if (found != null) {
                    api.setBaseUrl(found);
                    if (apiBaseInput != null) apiBaseInput.setText(found);
                    getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(KEY_SERVER, found).apply();
                    serverStatusView.setText("Connected (" + found.replace("http://", "") + ")");
                    serverStatusView.setTextColor(UiKit.APPROVE);
                } else {
                    serverStatusView.setText("Server not reached — tap Change server");
                    serverStatusView.setTextColor(UiKit.REJECT);
                }
            });
        });
    }

    private void handleSignIn() {
        if (isSigningIn) return;
        final String base = ApiClient.normalizeUrl(apiBaseInput.getText().toString());
        final String username = usernameInput.getText().toString().trim();
        final String password = passwordInput.getText().toString();

        if (username.isEmpty() || password.isEmpty()) {
            setStatus("Enter your username and password.", true);
            return;
        }

        isSigningIn = true;
        if (signInBtn != null) signInBtn.setEnabled(false);
        final int gen = sessionGeneration;

        lastUsername = username;
        if (!base.isEmpty()) {
            api.setBaseUrl(base);
            apiBaseInput.setText(base);
            getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(KEY_SERVER, base).apply();
        }
        setStatus("Signing in…", false);

        executor.execute(() -> {
            try {
                JSONObject user = api.login(username, password);
                List<String> roles = extractSupportedRoles(user.optJSONArray("roles"));
                if (roles.isEmpty()) {
                    api.logout();
                    throw new Exception("No supported role is assigned to this account.");
                }
                runOnUiThread(() -> {
                    isSigningIn = false;
                    if (isFinishing() || isDestroyed() || gen != sessionGeneration) return;
                    currentUser = user;
                    availableRoles = roles;
                    activeRole = roles.get(0);
                    staffFilter = "Pending";
                    showWorkspaceShell();
                    loadActiveRoleData();
                });
            } catch (Exception e) {
                runOnUiThread(() -> {
                    isSigningIn = false;
                    if (isFinishing() || isDestroyed() || gen != sessionGeneration) return;
                    if (signInBtn != null) signInBtn.setEnabled(true);
                    setStatus("Sign-in failed: " + ApiClient.safeMessage(e), true);
                });
            }
        });
    }

    private List<String> extractSupportedRoles(JSONArray rolesJson) {
        List<String> found = new ArrayList<>();
        if (rolesJson == null) return found;
        String[] order = { ROLE_STUDENT, ROLE_OFFICE, ROLE_INSTRUCTOR, ROLE_ADMIN };
        for (String candidate : order) {
            for (int i = 0; i < rolesJson.length(); i++) {
                if (candidate.equals(rolesJson.optString(i))) {
                    found.add(candidate);
                    break;
                }
            }
        }
        return found;
    }

    private String shortRoleLabel(String role) {
        if (ROLE_STUDENT.equals(role)) return "Student";
        if (ROLE_OFFICE.equals(role)) return "Office Reviewer";
        if (ROLE_INSTRUCTOR.equals(role)) return "Instructor";
        if (ROLE_ADMIN.equals(role)) return "Admin";
        return role;
    }

    private String workspaceHeading(String role) {
        if (ROLE_STUDENT.equals(role)) return "My clearance";
        if (ROLE_OFFICE.equals(role)) return StaffReviewView.Mode.OFFICE.title;
        if (ROLE_INSTRUCTOR.equals(role)) return StaffReviewView.Mode.INSTRUCTOR.title;
        return "System overview";
    }

    private void showWorkspaceShell() {
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(UiKit.BG_PAGE);
        scroll.setFillViewport(true);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(UiKit.dp(this, 16), UiKit.dp(this, 16), UiKit.dp(this, 16), UiKit.dp(this, 24));
        scroll.addView(root);
        setContentView(scroll);

        // Compact top bar: role badge + display name + Sign out chip
        LinearLayout topRow = new LinearLayout(this);
        topRow.setOrientation(LinearLayout.HORIZONTAL);
        topRow.setGravity(Gravity.CENTER_VERTICAL);
        topRow.addView(
            UiKit.badge(this, shortRoleLabel(activeRole).toUpperCase(Locale.US), UiKit.PRIMARY, UiKit.PRIMARY_SOFT),
            UiKit.wrapSpaced(this, 0, 0, 8, 0)
        );
        TextView userLabel = UiKit.text(this, currentUser.optString("displayName", lastUsername), 13, true, UiKit.TEXT_MUTED);
        userLabel.setSingleLine(true);
        userLabel.setEllipsize(TextUtils.TruncateAt.END);
        topRow.addView(userLabel, UiKit.weightSpaced(this, 0, 0, 8, 0, 1f));
        Button signOutBtn = UiKit.outlineChip(this, "Sign out");
        topRow.addView(signOutBtn);
        root.addView(topRow);

        // Heading row with compact Refresh chip on the right
        LinearLayout headingRow = new LinearLayout(this);
        headingRow.setOrientation(LinearLayout.HORIZONTAL);
        headingRow.setGravity(Gravity.CENTER_VERTICAL);
        headingRow.addView(
            UiKit.text(this, workspaceHeading(activeRole), 24, true, UiKit.TEXT_DARK),
            UiKit.weightSpaced(this, 0, 0, 8, 0, 1f)
        );
        Button refreshBtn = UiKit.chip(this, "Refresh", true);
        headingRow.addView(refreshBtn);
        root.addView(headingRow, UiKit.spaced(this, 0, 8, 0, 10));

        // Role switcher when an account has 2+ roles
        if (availableRoles.size() > 1) {
            HorizontalScrollView roleScroll = new HorizontalScrollView(this);
            roleScroll.setHorizontalScrollBarEnabled(false);
            LinearLayout roleRow = new LinearLayout(this);
            roleRow.setOrientation(LinearLayout.HORIZONTAL);
            for (final String role : availableRoles) {
                Button chip = UiKit.chip(this, shortRoleLabel(role), role.equals(activeRole));
                chip.setOnClickListener(v -> {
                    if (!role.equals(activeRole)) {
                        activeRole = role;
                        staffFilter = "Pending";
                        showWorkspaceShell();
                        loadActiveRoleData();
                    }
                });
                roleRow.addView(chip, UiKit.wrapSpaced(this, 0, 0, 8, 0));
            }
            roleScroll.addView(roleRow);
            root.addView(roleScroll, UiKit.spaced(this, 0, 0, 0, 10));
        }

        refreshBtn.setOnClickListener(v -> loadActiveRoleData());
        signOutBtn.setOnClickListener(v -> {
            sessionGeneration++;
            signOutBtn.setEnabled(false);
            setStatus("Signing out…", false);
            executor.execute(() -> {
                api.logout();
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) return;
                    currentUser = null;
                    showLogin("Signed out. In-memory session cleared.");
                });
            });
        });

        statusBanner = UiKit.text(this, "", 12, false, UiKit.TEXT_MUTED);
        statusBanner.setVisibility(View.GONE);
        root.addView(statusBanner, UiKit.spaced(this, 2, 0, 0, 10));

        workspaceBody = new LinearLayout(this);
        workspaceBody.setOrientation(LinearLayout.VERTICAL);
        root.addView(workspaceBody, UiKit.spaced(this, 0, 0, 0, 0));
    }

    private void loadActiveRoleData() {
        final int gen = ++sessionGeneration;
        setStatus("Loading " + shortRoleLabel(activeRole).toLowerCase(Locale.US) + " workspace…", false);
        final String role = activeRole;
        final String filter = staffFilter;

        executor.execute(() -> {
            try {
                if (ROLE_STUDENT.equals(role)) {
                    JSONObject data = api.getStudentClearances();
                    runOnUiThread(() -> {
                        if (isFinishing() || isDestroyed() || gen != sessionGeneration || currentUser == null) return;
                        setStatus("", false);
                        StudentWorkspaceView.render(this, workspaceBody, data);
                    });
                } else if (ROLE_OFFICE.equals(role) || ROLE_INSTRUCTOR.equals(role)) {
                    final StaffReviewView.Mode mode = ROLE_OFFICE.equals(role)
                        ? StaffReviewView.Mode.OFFICE
                        : StaffReviewView.Mode.INSTRUCTOR;
                    JSONObject data = api.getReviewItems(mode.endpointBase, filter);
                    runOnUiThread(() -> {
                        if (isFinishing() || isDestroyed() || gen != sessionGeneration || currentUser == null) return;
                        setStatus("", false);
                        StaffReviewView.render(this, workspaceBody, mode, filter, data, scannedStudent, buildStaffActions(mode));
                    });
                } else if (ROLE_ADMIN.equals(role)) {
                    JSONObject summary = api.getAdminOverview();
                    runOnUiThread(() -> {
                        if (isFinishing() || isDestroyed() || gen != sessionGeneration || currentUser == null) return;
                        setStatus("", false);
                        AdminOverviewView.render(this, workspaceBody, summary, api.getBaseUrl(), scannedStudent, buildAdminActions());
                    });
                }
            } catch (Exception e) {
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed() || gen != sessionGeneration) return;
                    setStatus("Could not load data: " + ApiClient.safeMessage(e), true);
                });
            }
        });
    }

    private StaffReviewView.Actions buildStaffActions(StaffReviewView.Mode mode) {
        return new StaffReviewView.Actions() {
            @Override
            public void onFilterChanged(String status) {
                staffFilter = status;
                loadActiveRoleData();
            }

            @Override
            public void onSubmitDecision(String recordId, String decision, String remark) {
                submitStaffDecision(mode, recordId, decision, remark);
            }

            @Override
            public void onBulkApprove(List<String> recordIds) {
                submitBulkApprove(mode, recordIds);
            }

            @Override
            public void onScanQr() {
                launchQrScanner();
            }

            @Override
            public void onClearScannedStudent() {
                scannedStudent = null;
                staffFilter = "Pending";
                loadActiveRoleData();
            }
        };
    }

    private AdminOverviewView.Actions buildAdminActions() {
        return new AdminOverviewView.Actions() {
            @Override
            public void onScanQr() {
                launchQrScanner();
            }

            @Override
            public void onClearScannedStudent() {
                scannedStudent = null;
                loadActiveRoleData();
            }
        };
    }

    private void launchQrScanner() {
        IntentIntegrator integrator = new IntentIntegrator(this);
        integrator.setDesiredBarcodeFormats(IntentIntegrator.QR_CODE);
        integrator.setPrompt("Point camera at the student's CDCMS QR Pass");
        integrator.setBeepEnabled(true);
        integrator.setOrientationLocked(true);
        integrator.setCaptureActivity(PortraitCaptureActivity.class);
        integrator.initiateScan();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        IntentResult result = IntentIntegrator.parseActivityResult(requestCode, resultCode, data);
        if (result != null) {
            if (result.getContents() != null) {
                resolveScannedQr(result.getContents());
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    private void resolveScannedQr(String rawQr) {
        String code = ApiClient.extractVerifyCode(rawQr);
        if (code == null) {
            setStatus("Scanned QR is not a valid CDCMS student pass.", true);
            return;
        }
        final int gen = ++sessionGeneration;
        setStatus("Identifying student (" + code + ")…", false);
        executor.execute(() -> {
            try {
                JSONObject verified = api.verifyClearanceCode(code);
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed() || gen != sessionGeneration || currentUser == null) return;
                    scannedStudent = verified;
                    if (ROLE_OFFICE.equals(activeRole) || ROLE_INSTRUCTOR.equals(activeRole)) {
                        staffFilter = "All";
                    }
                    loadActiveRoleData();
                });
            } catch (Exception e) {
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed() || gen != sessionGeneration) return;
                    setStatus("QR lookup failed: " + ApiClient.safeMessage(e), true);
                });
            }
        });
    }

    private void submitStaffDecision(StaffReviewView.Mode mode, String recordId, String decision, String remark) {
        final int gen = ++sessionGeneration;
        setStatus("Submitting " + decision.toLowerCase(Locale.US) + " decision…", false);
        executor.execute(() -> {
            try {
                api.submitDecision(mode.endpointBase, recordId, decision, remark);
                JSONObject refreshed = api.getReviewItems(mode.endpointBase, staffFilter);
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed() || gen != sessionGeneration || currentUser == null) return;
                    setStatus("Decision saved: " + decision + ".", false);
                    StaffReviewView.render(this, workspaceBody, mode, staffFilter, refreshed, scannedStudent, buildStaffActions(mode));
                });
            } catch (Exception e) {
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed() || gen != sessionGeneration) return;
                    setStatus("Decision failed: " + ApiClient.safeMessage(e), true);
                });
            }
        });
    }

    private void submitBulkApprove(StaffReviewView.Mode mode, List<String> recordIds) {
        if (recordIds == null || recordIds.isEmpty()) return;
        final int gen = ++sessionGeneration;
        setStatus("Approving " + recordIds.size() + " selected item(s)…", false);
        executor.execute(() -> {
            try {
                JSONObject res = api.bulkApprove(mode.endpointBase, recordIds);
                int approved = res.optInt("approvedCount", 0);
                int skipped = res.optInt("skippedCount", 0);
                JSONObject refreshed = api.getReviewItems(mode.endpointBase, staffFilter);
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed() || gen != sessionGeneration || currentUser == null) return;
                    String note = skipped > 0 ? " (" + skipped + " already approved)" : "";
                    setStatus("Bulk approved " + approved + " requirement" + (approved == 1 ? "" : "s") + note + ".", false);
                    StaffReviewView.render(this, workspaceBody, mode, staffFilter, refreshed, scannedStudent, buildStaffActions(mode));
                });
            } catch (Exception e) {
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed() || gen != sessionGeneration) return;
                    setStatus("Bulk approval failed: " + ApiClient.safeMessage(e), true);
                });
            }
        });
    }

    private void setStatus(String message, boolean isError) {
        if (statusBanner == null) return;
        String clean = message == null ? "" : message.trim();
        statusBanner.setText(clean);
        statusBanner.setTextColor(isError ? UiKit.REJECT : UiKit.TEXT_MUTED);
        statusBanner.setVisibility(clean.isEmpty() ? View.GONE : View.VISIBLE);
    }
}
