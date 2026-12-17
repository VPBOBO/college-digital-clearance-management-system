package com.samplecollege.cdcms;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.net.URI;
import java.util.Locale;

/**
 * Mobile overview for System Administrators: live system counts, recent audit events,
 * and one-tap handoff to the responsive Web Portal for full catalog and user CRUD.
 */
public final class AdminOverviewView {
    public interface Actions {
        void onScanQr();
        void onClearScannedStudent();
    }

    private AdminOverviewView() {}

    public static void render(Context ctx, LinearLayout container, JSONObject summary, String apiBaseUrl, JSONObject scannedStudent, Actions actions) {
        container.removeAllViews();

        JSONArray users = summary == null ? null : summary.optJSONArray("users");
        JSONArray requests = summary == null ? null : summary.optJSONArray("clearanceRequests");
        JSONArray audits = summary == null ? null : summary.optJSONArray("auditEvents");

        int userCount = users == null ? 0 : users.length();
        int activeUsers = 0;
        if (users != null) {
            for (int i = 0; i < users.length(); i++) {
                JSONObject u = users.optJSONObject(i);
                if (u != null && u.optBoolean("is_active", u.optBoolean("isActive", true))) {
                    activeUsers++;
                }
            }
        }
        int requestCount = requests == null ? 0 : requests.length();
        int auditCount = audits == null ? 0 : audits.length();

        // Metrics row
        LinearLayout row = new LinearLayout(ctx);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.addView(statCard(ctx, String.valueOf(userCount), "Accounts (" + activeUsers + " active)"), UiKit.weightSpaced(ctx, 0, 0, 6, 0, 1f));
        row.addView(statCard(ctx, String.valueOf(requestCount), "Clearance requests"), UiKit.weightSpaced(ctx, 6, 0, 0, 0, 1f));
        container.addView(row, UiKit.spaced(ctx, 0, 0, 0, 12));

        // Student QR Pass lookup card
        LinearLayout qrCard = UiKit.card(ctx);
        LinearLayout qrHeader = new LinearLayout(ctx);
        qrHeader.setOrientation(LinearLayout.HORIZONTAL);
        qrHeader.setGravity(Gravity.CENTER_VERTICAL);
        qrHeader.addView(UiKit.text(ctx, "Student QR Lookup", 16, true, UiKit.TEXT_DARK), UiKit.weightSpaced(ctx, 0, 0, 8, 0, 1f));
        if (scannedStudent != null) {
            Button clearQrBtn = UiKit.outlineChip(ctx, "Clear");
            clearQrBtn.setOnClickListener(v -> actions.onClearScannedStudent());
            qrHeader.addView(clearQrBtn);
        }
        qrCard.addView(qrHeader);
        qrCard.addView(
            UiKit.text(ctx, "Scan a student's clearance QR pass to inspect live clearance progress immediately.", 13, false, UiKit.TEXT_MUTED),
            UiKit.spaced(ctx, 0, 4, 0, 10)
        );
        Button scanBtn = UiKit.button(ctx, scannedStudent == null ? "Scan Student QR Pass" : "Scan Another Student QR", UiKit.PRIMARY, 0xFFFFFFFF);
        scanBtn.setOnClickListener(v -> actions.onScanQr());
        qrCard.addView(scanBtn);

        if (scannedStudent != null) {
            JSONObject st = scannedStudent.optJSONObject("student");
            JSONObject comp = scannedStudent.optJSONObject("completion");
            String vCode = UiKit.optText(scannedStudent, "verificationCode");
            String sName = st == null ? "" : UiKit.optText(st, "fullName");
            String sNum = st == null ? "" : UiKit.optText(st, "studentNumber");
            String sProg = st == null ? "" : UiKit.optText(st, "programCode", "programName");
            String sYear = st == null ? "" : UiKit.optText(st, "yearLevel");
            String period = UiKit.optText(scannedStudent, "academicPeriod");

            LinearLayout resultBox = UiKit.callout(ctx, UiKit.BG_SUBTLE, UiKit.BORDER);
            LinearLayout rHead = new LinearLayout(ctx);
            rHead.setOrientation(LinearLayout.HORIZONTAL);
            rHead.setGravity(Gravity.CENTER_VERTICAL);
            LinearLayout rInfo = new LinearLayout(ctx);
            rInfo.setOrientation(LinearLayout.VERTICAL);
            rInfo.addView(UiKit.text(ctx, sName.isEmpty() ? ("Clearance #" + scannedStudent.optString("requestId")) : sName, 15, true, UiKit.TEXT_DARK));
            StringBuilder sMeta = new StringBuilder();
            if (!sNum.isEmpty()) sMeta.append(sNum);
            if (!sProg.isEmpty()) { if (sMeta.length() > 0) sMeta.append(" · "); sMeta.append(sProg); }
            if (!sYear.isEmpty()) { if (sMeta.length() > 0) sMeta.append(" · "); sMeta.append(sYear); }
            if (sMeta.length() > 0) {
                rInfo.addView(UiKit.text(ctx, sMeta.toString(), 12, false, UiKit.TEXT_MUTED), UiKit.spaced(ctx, 0, 2, 0, 0));
            }
            rHead.addView(rInfo, UiKit.weightSpaced(ctx, 0, 0, 8, 0, 1f));
            if (comp != null) {
                rHead.addView(UiKit.statusBadge(ctx, comp.optString("displayLabel", "In Progress")));
            }
            resultBox.addView(rHead);

            if (comp != null) {
                int appCount = comp.optInt("mandatoryApproved", 0);
                int totCount = comp.optInt("mandatoryTotal", 0);
                String progLine = appCount + " / " + totCount + " mandatory cleared"
                    + (period.isEmpty() ? "" : (" · " + period));
                resultBox.addView(UiKit.text(ctx, progLine, 12, true, UiKit.PRIMARY), UiKit.spaced(ctx, 0, 6, 0, 4));
            }

            JSONArray reqs = scannedStudent.optJSONArray("requirements");
            if (reqs != null) {
                for (int i = 0; i < reqs.length(); i++) {
                    JSONObject item = reqs.optJSONObject(i);
                    if (item == null) continue;
                    resultBox.addView(UiKit.divider(ctx), UiKit.spaced(ctx, 0, 6, 0, 6));
                    LinearLayout itemRow = new LinearLayout(ctx);
                    itemRow.setOrientation(LinearLayout.HORIZONTAL);
                    itemRow.setGravity(Gravity.CENTER_VERTICAL);
                    LinearLayout itemLeft = new LinearLayout(ctx);
                    itemLeft.setOrientation(LinearLayout.VERTICAL);
                    String rTitle = UiKit.optText(item, "requirementName");
                    String rCode = UiKit.optText(item, "requirementCode");
                    String party = UiKit.optText(item, "responsibleParty");
                    itemLeft.addView(UiKit.text(ctx, rTitle.isEmpty() ? rCode : rTitle, 13, true, UiKit.TEXT_DARK));
                    String sub = rCode + (party.isEmpty() ? "" : (" · " + party));
                    if (!sub.isEmpty()) {
                        itemLeft.addView(UiKit.text(ctx, sub, 11, false, UiKit.TEXT_MUTED));
                    }
                    itemRow.addView(itemLeft, UiKit.weightSpaced(ctx, 0, 0, 8, 0, 1f));
                    String stLabel = UiKit.optText(item, "status");
                    itemRow.addView(UiKit.statusBadge(ctx, "Rejected".equalsIgnoreCase(stLabel) ? "Action Required" : stLabel));
                    resultBox.addView(itemRow);
                }
            }

            if (!vCode.isEmpty()) {
                String verifyWebUrl = deriveWebUrl(apiBaseUrl) + "/?verify=" + Uri.encode(vCode);
                Button openVerifyBtn = UiKit.button(ctx, "Open Student in Web Portal", UiKit.BG_CARD, UiKit.PRIMARY);
                openVerifyBtn.setOnClickListener(v -> {
                    try {
                        ctx.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(verifyWebUrl)));
                    } catch (Exception e) {
                        Toast.makeText(ctx, "Could not open browser.", Toast.LENGTH_SHORT).show();
                    }
                });
                resultBox.addView(openVerifyBtn, UiKit.spaced(ctx, 0, 10, 0, 0));
            }
            qrCard.addView(resultBox, UiKit.spaced(ctx, 0, 10, 0, 0));
        }
        container.addView(qrCard, UiKit.spaced(ctx, 0, 0, 0, 14));

        // Web portal handoff card (URL editor tucked behind Change URL toggle)
        LinearLayout portalCard = UiKit.card(ctx);
        LinearLayout portalHeader = new LinearLayout(ctx);
        portalHeader.setOrientation(LinearLayout.HORIZONTAL);
        portalHeader.setGravity(Gravity.CENTER_VERTICAL);
        portalHeader.addView(UiKit.text(ctx, "Full Admin Portal", 16, true, UiKit.TEXT_DARK), UiKit.weightSpaced(ctx, 0, 0, 8, 0, 1f));
        Button editUrlBtn = UiKit.outlineChip(ctx, "Change URL");
        portalHeader.addView(editUrlBtn);
        portalCard.addView(portalHeader);

        String defaultWebUrl = deriveWebUrl(apiBaseUrl);
        portalCard.addView(
            UiKit.text(ctx, "Manage catalogs, templates, users, and subject assignments in the web portal.", 13, false, UiKit.TEXT_MUTED),
            UiKit.spaced(ctx, 0, 4, 0, 6)
        );
        TextView urlCaption = UiKit.text(ctx, "Target: " + defaultWebUrl, 12, false, UiKit.TEXT_MUTED);
        portalCard.addView(urlCaption, UiKit.spaced(ctx, 0, 0, 0, 10));

        EditText webUrlInput = UiKit.input(ctx, "http://localhost:5173", false);
        webUrlInput.setText(defaultWebUrl);
        webUrlInput.setVisibility(View.GONE);
        portalCard.addView(webUrlInput, UiKit.spaced(ctx, 0, 0, 0, 10));

        editUrlBtn.setOnClickListener(v -> {
            boolean open = webUrlInput.getVisibility() == View.VISIBLE;
            webUrlInput.setVisibility(open ? View.GONE : View.VISIBLE);
            editUrlBtn.setText(open ? "Change URL" : "Hide URL");
            if (open) {
                String current = webUrlInput.getText().toString().trim();
                urlCaption.setText("Target: " + (current.isEmpty() ? defaultWebUrl : current));
            }
        });

        Button openBtn = UiKit.button(ctx, "Open Web Portal in Browser", UiKit.PRIMARY, 0xFFFFFFFF);
        openBtn.setOnClickListener(v -> {
            String target = webUrlInput.getText().toString().trim();
            if (target.isEmpty()) target = defaultWebUrl;
            String lower = target.toLowerCase(Locale.US);
            if (!lower.startsWith("http://") && !lower.startsWith("https://")) {
                target = "http://" + target;
            }
            try {
                ctx.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(target)));
            } catch (Exception e) {
                Toast.makeText(ctx, "Could not open browser for URL.", Toast.LENGTH_SHORT).show();
            }
        });
        portalCard.addView(openBtn);
        container.addView(portalCard, UiKit.spaced(ctx, 0, 0, 0, 14));

        // Recent audit log card
        LinearLayout auditCard = UiKit.card(ctx);
        auditCard.addView(UiKit.text(ctx, "Recent audit activity (" + auditCount + ")", 16, true, UiKit.TEXT_DARK));
        if (audits == null || audits.length() == 0) {
            auditCard.addView(
                UiKit.text(ctx, "No admin audit events recorded yet.", 13, false, UiKit.TEXT_MUTED),
                UiKit.spaced(ctx, 0, 8, 0, 0)
            );
        } else {
            int limit = Math.min(8, audits.length());
            for (int i = 0; i < limit; i++) {
                JSONObject ev = audits.optJSONObject(i);
                if (ev == null) continue;
                auditCard.addView(UiKit.divider(ctx), UiKit.spaced(ctx, 0, 10, 0, 10));
                String action = UiKit.optText(ev, "action_type", "action", "event_type");
                String target = UiKit.optText(ev, "target_type", "entity_type", "resource_type");
                String actor = UiKit.optText(ev, "actor_username", "actor_display_name");
                String headline = action.isEmpty() ? "Admin event" : action + (target.isEmpty() ? "" : " · " + target);
                auditCard.addView(UiKit.text(ctx, headline, 13, true, UiKit.TEXT_DARK));
                String when = UiKit.formatTimestamp(UiKit.optText(ev, "created_at"));
                String detail = (actor.isEmpty() ? "" : "By " + actor + (when.isEmpty() ? "" : " · ")) + when;
                if (!detail.isEmpty()) {
                    auditCard.addView(UiKit.text(ctx, detail, 11, false, UiKit.TEXT_MUTED), UiKit.spaced(ctx, 0, 2, 0, 0));
                }
            }
        }
        container.addView(auditCard, UiKit.spaced(ctx, 0, 0, 0, 12));
    }

    private static LinearLayout statCard(Context ctx, String value, String label) {
        LinearLayout card = UiKit.card(ctx);
        card.addView(UiKit.text(ctx, value, 24, true, UiKit.PRIMARY));
        card.addView(UiKit.text(ctx, label, 12, false, UiKit.TEXT_MUTED), UiKit.spaced(ctx, 0, 2, 0, 0));
        return card;
    }

    private static String deriveWebUrl(String apiBaseUrl) {
        try {
            URI uri = new URI(apiBaseUrl);
            String host = uri.getHost();
            if (host != null && !host.isEmpty()) {
                return (uri.getScheme() == null ? "http" : uri.getScheme()) + "://" + host + ":5173";
            }
        } catch (Exception ignored) {
        }
        return "http://localhost:5173";
    }
}
