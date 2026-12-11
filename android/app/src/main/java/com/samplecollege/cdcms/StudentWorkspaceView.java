package com.samplecollege.cdcms;

import android.content.Context;
import android.content.Intent;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.util.Locale;

import org.json.JSONArray;
import org.json.JSONObject;

/** Renders a student's unified office and instructor clearance requests with backend-computed completion. */
public final class StudentWorkspaceView {
    private static WebView activePrintWebView;

    private StudentWorkspaceView() {}

    public static void render(Context ctx, LinearLayout container, JSONObject result) {
        container.removeAllViews();
        JSONArray requests = result == null ? null : result.optJSONArray("requests");

        if (requests == null || requests.length() == 0) {
            LinearLayout empty = UiKit.card(ctx);
            empty.addView(UiKit.text(ctx, "No clearance request assigned yet", 16, true, UiKit.TEXT_DARK));
            empty.addView(
                UiKit.text(ctx, "Ask your administrator to assign a clearance template for the current academic period.", 13, false, UiKit.TEXT_MUTED),
                UiKit.spaced(ctx, 0, 6, 0, 0)
            );
            container.addView(empty, UiKit.spaced(ctx, 0, 4, 0, 12));
            return;
        }

        for (int i = 0; i < requests.length(); i++) {
            JSONObject request = requests.optJSONObject(i);
            if (request != null) {
                container.addView(buildRequestCard(ctx, request), UiKit.spaced(ctx, 0, 0, 0, 16));
            }
        }
    }

    private static LinearLayout buildRequestCard(Context ctx, JSONObject request) {
        LinearLayout card = UiKit.card(ctx);

        LinearLayout header = new LinearLayout(ctx);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);

        LinearLayout left = new LinearLayout(ctx);
        left.setOrientation(LinearLayout.VERTICAL);
        left.addView(UiKit.text(ctx, "Clearance #" + request.optString("requestId"), 18, true, UiKit.TEXT_DARK));
        String period = UiKit.optText(request, "academicPeriod");
        if (!period.isEmpty()) {
            left.addView(UiKit.text(ctx, period, 12, false, UiKit.TEXT_MUTED), UiKit.spaced(ctx, 0, 2, 0, 0));
        }
        header.addView(left, UiKit.weightSpaced(ctx, 0, 0, 8, 0, 1f));

        JSONObject completion = request.optJSONObject("completion");
        if (completion != null) {
            header.addView(UiKit.statusBadge(ctx, completion.optString("displayLabel", "In Progress")));
        }
        card.addView(header);

        JSONObject student = request.optJSONObject("student");
        if (student != null) {
            String fullName = UiKit.optText(student, "fullName");
            String studentNo = UiKit.optText(student, "studentNumber");
            String prog = UiKit.optText(student, "programCode");
            if (prog.isEmpty()) prog = UiKit.optText(student, "programName");
            String year = UiKit.optText(student, "yearLevel");
            String contact = UiKit.optText(student, "contactNumber");

            StringBuilder info = new StringBuilder();
            if (!fullName.isEmpty()) info.append("Name: ").append(fullName);
            if (!studentNo.isEmpty()) {
                if (info.length() > 0) info.append("\n");
                info.append("ID No.: ").append(studentNo);
            }
            if (!prog.isEmpty() || !year.isEmpty()) {
                if (info.length() > 0) info.append("\n");
                info.append("Course / Year: ").append(prog);
                if (!prog.isEmpty() && !year.isEmpty()) info.append(" · ");
                info.append(year);
            }
            if (!contact.isEmpty()) {
                if (info.length() > 0) info.append("\n");
                info.append("Contact No.: ").append(contact);
            }
            if (info.length() > 0) {
                LinearLayout infoBox = UiKit.callout(ctx, UiKit.BG_SUBTLE, UiKit.BORDER);
                infoBox.addView(UiKit.text(ctx, info.toString(), 12, false, UiKit.TEXT_DARK));
                card.addView(infoBox, UiKit.spaced(ctx, 0, 10, 0, 2));
            }
        }

        if (completion != null) {
            int approved = completion.optInt("mandatoryApproved", 0);
            int total = completion.optInt("mandatoryTotal", 0);
            card.addView(
                UiKit.text(ctx, approved + " of " + total + " mandatory requirements approved", 13, true, UiKit.PRIMARY),
                UiKit.spaced(ctx, 0, 10, 0, 6)
            );
            LinearLayout.LayoutParams barParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, UiKit.dp(ctx, 8)
            );
            barParams.setMargins(0, 0, 0, UiKit.dp(ctx, 12));
            card.addView(buildProgressBar(ctx, approved, total), barParams);
        int rejectedCount = completion == null ? 0 : completion.optInt("mandatoryRejected", 0);
        if (rejectedCount > 0) {
            LinearLayout alertBox = UiKit.callout(ctx, UiKit.REJECT_BG, 0xFFF1C6C6);
            alertBox.addView(UiKit.text(ctx, "Action Required (" + rejectedCount + (rejectedCount == 1 ? " item)" : " items)"), 13, true, UiKit.REJECT));
            alertBox.addView(UiKit.text(ctx, "Settle the highlighted item(s) below with the listed office or instructor. Once resolved, they will approve it here.", 12, false, UiKit.TEXT_DARK), UiKit.spaced(ctx, 0, 3, 0, 0));
            card.addView(alertBox, UiKit.spaced(ctx, 0, 10, 0, 0));
        }
        }

        LinearLayout actionRow = new LinearLayout(ctx);
        actionRow.setOrientation(LinearLayout.HORIZONTAL);
        Button printBtn = UiKit.button(ctx, "Print / PDF", UiKit.PRIMARY, 0xFFFFFFFF);
        Button shareBtn = UiKit.button(ctx, "Share Slip", UiKit.BG_CARD, UiKit.TEXT_DARK);
        printBtn.setOnClickListener(v -> printClearanceSlip(ctx, request));
        shareBtn.setOnClickListener(v -> shareClearanceSlip(ctx, request));
        actionRow.addView(printBtn, UiKit.weightSpaced(ctx, 0, 0, 6, 0, 1f));
        actionRow.addView(shareBtn, UiKit.weightSpaced(ctx, 6, 0, 0, 0, 1f));
        card.addView(actionRow, UiKit.spaced(ctx, 0, 0, 0, 12));

        JSONArray items = request.optJSONArray("requirements");
        if (items != null) {
            for (int i = 0; i < items.length(); i++) {
                JSONObject item = items.optJSONObject(i);
                if (item == null) continue;
                card.addView(UiKit.divider(ctx), new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT, UiKit.dp(ctx, 1)
                ));
                card.addView(buildRequirementRow(ctx, item), UiKit.spaced(ctx, 0, 12, 0, 12));
            }
        }

        return card;
    }

    private static View buildProgressBar(Context ctx, int approved, int total) {
        LinearLayout track = new LinearLayout(ctx);
        track.setOrientation(LinearLayout.HORIZONTAL);
        track.setBackground(UiKit.roundedBg(ctx, UiKit.BG_SUBTLE, 0, 6));
        track.setLayoutParams(new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, UiKit.dp(ctx, 8)
        ));

        float ratio = total > 0 ? Math.min(1f, (float) approved / (float) total) : 0f;
        if (ratio > 0f) {
            View fill = new View(ctx);
            fill.setBackground(UiKit.roundedBg(ctx, ratio >= 1f ? UiKit.APPROVE : UiKit.PRIMARY, 0, 6));
            track.addView(fill, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, ratio));
        }
        if (ratio < 1f) {
            View rest = new View(ctx);
            track.addView(rest, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1f - ratio));
        }
        return track;
    }

    private static LinearLayout buildRequirementRow(Context ctx, JSONObject item) {
        LinearLayout row = new LinearLayout(ctx);
        row.setOrientation(LinearLayout.VERTICAL);

        LinearLayout top = new LinearLayout(ctx);
        top.setOrientation(LinearLayout.HORIZONTAL);
        top.setGravity(Gravity.CENTER_VERTICAL);

        String status = UiKit.optText(item, "status");
        String instructions = UiKit.optText(item, "instructions");
        boolean needsStamp = instructions.toLowerCase(java.util.Locale.US).contains("stamp");
        boolean isApproved = "Approved".equalsIgnoreCase(status);
        boolean isActionRequired = "Rejected".equalsIgnoreCase(status);
        String signMode = needsStamp ? "Signature & Stamp" : "Signature";
        String badgeLabel = (isApproved && needsStamp) ? "Cleared & Stamped" : (isActionRequired ? "Action Required" : status);

        TextView name = UiKit.text(ctx, UiKit.optText(item, "requirementName"), 15, true, UiKit.TEXT_DARK);
        top.addView(name, UiKit.weightSpaced(ctx, 0, 0, 8, 0, 1f));
        top.addView(UiKit.statusBadge(ctx, badgeLabel));
        row.addView(top);

        String responsibilityType = UiKit.optText(item, "responsibilityType");
        boolean isInstructor = "INSTRUCTOR".equalsIgnoreCase(responsibilityType);
        String code = UiKit.optText(item, "requirementCode");
        String party = UiKit.optText(item, "responsibleParty");
        String kind = item.optBoolean("isMandatory", true) ? "Mandatory" : "Optional";

        LinearLayout metaRow = new LinearLayout(ctx);
        metaRow.setOrientation(LinearLayout.HORIZONTAL);
        metaRow.setGravity(Gravity.CENTER_VERTICAL);
        metaRow.addView(
            UiKit.badge(
                ctx,
                isInstructor ? "INSTRUCTOR" : "OFFICE",
                UiKit.PRIMARY,
                UiKit.PRIMARY_SOFT
            ),
            UiKit.wrapSpaced(ctx, 0, 0, 8, 0)
        );
        StringBuilder meta = new StringBuilder();
        if (!code.isEmpty()) meta.append(code);
        if (!party.isEmpty()) {
            if (meta.length() > 0) meta.append(" · ");
            meta.append(party);
        }
        meta.append(" · ").append(kind);
        metaRow.addView(
            UiKit.text(ctx, meta.toString(), 12, false, UiKit.TEXT_MUTED),
            UiKit.weightSpaced(ctx, 0, 0, 0, 0, 1f)
        );
        row.addView(metaRow, UiKit.spaced(ctx, 0, 6, 0, 0));

        String decidedAt = UiKit.optText(item, "decidedAt");
        String decidedDate = decidedAt.length() >= 10 ? decidedAt.substring(0, 10) : decidedAt;
        StringBuilder signoff = new StringBuilder();
        signoff.append(isApproved ? "Signed (" + signMode + ")" : "Sign-off: " + signMode);
        if (!decidedDate.isEmpty()) {
            signoff.append(" · ").append(decidedDate);
        }
        row.addView(
            UiKit.text(ctx, signoff.toString(), 12, false, isApproved ? UiKit.APPROVE : UiKit.TEXT_MUTED),
            UiKit.spaced(ctx, 0, 4, 0, 0)
        );
        if (!instructions.isEmpty()) {
            LinearLayout box = UiKit.callout(ctx, UiKit.BG_SUBTLE, UiKit.BORDER);
            box.addView(UiKit.text(ctx, "Instructions: " + instructions, 12, false, UiKit.TEXT_DARK));
            row.addView(box, UiKit.spaced(ctx, 0, 8, 0, 0));
        }

        String remark = UiKit.optText(item, "remark");
        if (isActionRequired) {
            LinearLayout box = UiKit.callout(ctx, UiKit.REJECT_BG, 0xFFF1C6C6);
            String whatToSettle = remark.isEmpty()
                ? "Please coordinate with " + (party.isEmpty() ? "this office/instructor" : party) + " to settle this requirement."
                : remark;
            box.addView(UiKit.text(ctx, "What to settle: " + whatToSettle, 12, true, UiKit.REJECT));
            box.addView(
                UiKit.text(ctx, "Once settled, the office/instructor will mark this item Approved here.", 11, false, UiKit.TEXT_DARK),
                UiKit.spaced(ctx, 0, 3, 0, 0)
            );
            row.addView(box, UiKit.spaced(ctx, 0, 6, 0, 0));
        } else if (!remark.isEmpty()) {
            LinearLayout box = UiKit.callout(ctx, UiKit.BG_SUBTLE, UiKit.BORDER);
            box.addView(UiKit.text(ctx, "Reviewer note: " + remark, 12, false, UiKit.TEXT_DARK));
            row.addView(box, UiKit.spaced(ctx, 0, 6, 0, 0));
        }

        return row;
    }

    private static void printClearanceSlip(Context ctx, JSONObject request) {
        try {
            PrintManager pm = (PrintManager) ctx.getSystemService(Context.PRINT_SERVICE);
            if (pm == null) {
                Toast.makeText(ctx, "Printing is not available on this device.", Toast.LENGTH_SHORT).show();
                return;
            }
            String reqId = UiKit.optText(request, "requestId");
            String jobName = "CDCMS_Clearance_" + (reqId.isEmpty() ? "Slip" : reqId);
            WebView webView = new WebView(ctx);
            activePrintWebView = webView;
            webView.setWebViewClient(new WebViewClient() {
                @Override
                public void onPageFinished(WebView view, String url) {
                    pm.print(
                        jobName,
                        view.createPrintDocumentAdapter(jobName),
                        new PrintAttributes.Builder().build()
                    );
                    activePrintWebView = null;
                }
            });
            webView.loadDataWithBaseURL(null, buildPrintableHtml(request), "text/html", "UTF-8", null);
        } catch (Exception e) {
            Toast.makeText(ctx, "Unable to open print preview: " + e.getMessage(), Toast.LENGTH_SHORT).show();
        }
    }

    private static void shareClearanceSlip(Context ctx, JSONObject request) {
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType("text/plain");
        send.putExtra(Intent.EXTRA_SUBJECT, "Clearance #" + UiKit.optText(request, "requestId"));
        send.putExtra(Intent.EXTRA_TEXT, buildPlainTextSlip(request));
        ctx.startActivity(Intent.createChooser(send, "Share clearance slip"));
    }

    private static String esc(String s) {
        return TextUtils.htmlEncode(s == null ? "" : s);
    }

    private static String buildPrintableHtml(JSONObject request) {
        String reqId = UiKit.optText(request, "requestId");
        String period = UiKit.optText(request, "academicPeriod");
        JSONObject student = request.optJSONObject("student");
        JSONObject completion = request.optJSONObject("completion");

        String fullName = student == null ? "" : UiKit.optText(student, "fullName");
        String studentNo = student == null ? "" : UiKit.optText(student, "studentNumber");
        String prog = student == null ? "" : UiKit.optText(student, "programCode");
        if (prog.isEmpty() && student != null) prog = UiKit.optText(student, "programName");
        String year = student == null ? "" : UiKit.optText(student, "yearLevel");
        String contact = student == null ? "" : UiKit.optText(student, "contactNumber");
        String courseYear = prog + (!prog.isEmpty() && !year.isEmpty() ? " · " : "") + year;
        String statusLabel = completion == null ? "In Progress" : completion.optString("displayLabel", "In Progress");

        StringBuilder html = new StringBuilder();
        html.append("<!DOCTYPE html><html><head><meta charset='utf-8'><style>")
            .append("body{font-family:sans-serif;color:#111;margin:20px;font-size:12px;}")
            .append("h1{font-size:18px;margin:0 0 4px 0;} .sub{color:#555;margin:0 0 12px 0;}")
            .append(".meta{width:100%;border-collapse:collapse;margin-bottom:14px;}")
            .append(".meta td{border:1px solid #ccc;padding:6px 8px;width:50%;}")
            .append(".items{width:100%;border-collapse:collapse;}")
            .append(".items th,.items td{border:1px solid #ccc;padding:6px 8px;text-align:left;vertical-align:top;}")
            .append(".items th{background:#f3f4f6;font-size:11px;}")
            .append(".ok{color:#15803d;font-weight:bold;} .rej{color:#b91c1c;font-weight:bold;}")
            .append("</style></head><body>");
        html.append("<h1>Student Digital Clearance Slip #").append(esc(reqId)).append("</h1>");
        html.append("<p class='sub'>").append(esc(period)).append(" · Status: <b>").append(esc(statusLabel)).append("</b></p>");
        html.append("<table class='meta'>")
            .append("<tr><td><b>Name:</b> ").append(esc(fullName)).append("</td><td><b>ID Number:</b> ").append(esc(studentNo)).append("</td></tr>")
            .append("<tr><td><b>Course / Year Level:</b> ").append(esc(courseYear)).append("</td><td><b>Contact No.:</b> ").append(esc(contact)).append("</td></tr>")
            .append("</table>");

        html.append("<table class='items'><thead><tr>")
            .append("<th>Code / Requirement</th><th>Signatory</th><th>Sign-off</th><th>Status</th><th>Date</th><th>Remark</th>")
            .append("</tr></thead><tbody>");

        JSONArray items = request.optJSONArray("requirements");
        if (items != null) {
            for (int i = 0; i < items.length(); i++) {
                JSONObject item = items.optJSONObject(i);
                if (item == null) continue;
                String code = UiKit.optText(item, "requirementCode");
                String name = UiKit.optText(item, "requirementName");
                String party = UiKit.optText(item, "responsibleParty");
                String status = UiKit.optText(item, "status");
                String instructions = UiKit.optText(item, "instructions");
                String decidedAt = UiKit.optText(item, "decidedAt");
                String date = decidedAt.length() >= 10 ? decidedAt.substring(0, 10) : decidedAt;
                String remark = UiKit.optText(item, "remark");
                boolean needsStamp = instructions.toLowerCase(Locale.US).contains("stamp");
                boolean isApproved = "Approved".equalsIgnoreCase(status);
                String signMode = needsStamp ? "Signature & Stamp" : "Signature";
                String badge = (isApproved && needsStamp) ? "Cleared & Stamped" : ("Rejected".equalsIgnoreCase(status) ? "Action Required" : status);
                String cls = isApproved ? "ok" : ("Rejected".equalsIgnoreCase(status) ? "rej" : "");

                html.append("<tr>")
                    .append("<td><b>").append(esc(code)).append("</b><br>").append(esc(name)).append("</td>")
                    .append("<td>").append(esc(party)).append("</td>")
                    .append("<td>").append(esc(signMode)).append("</td>")
                    .append("<td class='").append(cls).append("'>").append(esc(badge)).append("</td>")
                    .append("<td>").append(esc(date.isEmpty() ? "—" : date)).append("</td>")
                    .append("<td>").append(esc(remark.isEmpty() ? "—" : remark)).append("</td>")
                    .append("</tr>");
            }
        }
        html.append("</tbody></table></body></html>");
        return html.toString();
    }

    private static String buildPlainTextSlip(JSONObject request) {
        StringBuilder sb = new StringBuilder();
        sb.append("STUDENT CLEARANCE SLIP #").append(UiKit.optText(request, "requestId")).append("\n");
        String period = UiKit.optText(request, "academicPeriod");
        if (!period.isEmpty()) sb.append("Period: ").append(period).append("\n");

        JSONObject student = request.optJSONObject("student");
        if (student != null) {
            sb.append("Name: ").append(UiKit.optText(student, "fullName")).append("\n");
            sb.append("ID No.: ").append(UiKit.optText(student, "studentNumber")).append("\n");
            String prog = UiKit.optText(student, "programCode");
            if (prog.isEmpty()) prog = UiKit.optText(student, "programName");
            String year = UiKit.optText(student, "yearLevel");
            sb.append("Course / Year: ").append(prog);
            if (!prog.isEmpty() && !year.isEmpty()) sb.append(" · ");
            sb.append(year).append("\n");
            String contact = UiKit.optText(student, "contactNumber");
            if (!contact.isEmpty()) sb.append("Contact No.: ").append(contact).append("\n");
        }

        JSONObject completion = request.optJSONObject("completion");
        if (completion != null) {
            sb.append("Status: ").append(completion.optString("displayLabel", "In Progress"))
              .append(" (").append(completion.optInt("mandatoryApproved", 0))
              .append("/").append(completion.optInt("mandatoryTotal", 0)).append(" mandatory approved)\n");
        }
        sb.append("\nSIGNATORIES:\n");

        JSONArray items = request.optJSONArray("requirements");
        if (items != null) {
            for (int i = 0; i < items.length(); i++) {
                JSONObject item = items.optJSONObject(i);
                if (item == null) continue;
                String status = UiKit.optText(item, "status");
                String instructions = UiKit.optText(item, "instructions");
                boolean needsStamp = instructions.toLowerCase(Locale.US).contains("stamp");
                boolean isApproved = "Approved".equalsIgnoreCase(status);
                String badge = (isApproved && needsStamp) ? "Cleared & Stamped" : ("Rejected".equalsIgnoreCase(status) ? "Action Required" : status);
                String decidedAt = UiKit.optText(item, "decidedAt");
                String date = decidedAt.length() >= 10 ? decidedAt.substring(0, 10) : decidedAt;

                sb.append("- [").append(badge).append("] ")
                  .append(UiKit.optText(item, "requirementCode")).append(" ")
                  .append(UiKit.optText(item, "requirementName"))
                  .append(" (").append(UiKit.optText(item, "responsibleParty")).append(")");
                if (!date.isEmpty()) sb.append(" · ").append(date);
                String remark = UiKit.optText(item, "remark");
                if (!remark.isEmpty()) sb.append(" | Remark: ").append(remark);
                sb.append("\n");
            }
        }
        return sb.toString();
    }
}
